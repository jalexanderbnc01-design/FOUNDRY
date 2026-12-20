/**
 * Phase 5 — Document Synchronization Service.
 *
 * Keeps Foundry document cards synchronized with their original documents
 * through the EXISTING Slate Notes services only:
 *  - Notion change detection reuses the same-origin proxy route
 *    /api/education/slate-library/notion/page/:id, which returns page
 *    METADATA ONLY (title, lastEditedTime, archived, inTrash, icon) — no
 *    block content is downloaded to detect changes.
 *  - Slate Notes (local) change detection reuses the existing SlateAppBridge
 *    "slate-notes.documents.list" request, which already reports each
 *    document's lastModified timestamp.
 *  - Full content refreshes reuse SlateDocumentContentService
 *    (getDocumentContent / invalidateDocumentContent) and its cache.
 *
 * Data ownership (unchanged from Phases 2-4):
 *  - Original document content  -> original provider
 *  - Document identity + access -> Slate Notes / provider
 *  - Document cache             -> existing Slate services (notion-cache,
 *                                  SlateDocumentContentService cache)
 *  - Card position/dimensions, workflow relationships, board organization
 *                               -> Foundry (this service never touches them)
 *
 * Performance rules implemented here:
 *  - Requests are deduplicated by canonical identity (provider:documentId)
 *    — one refresh updates every card referencing the same document without
 *    redundant provider requests.
 *  - Change detection is metadata-only; full content is fetched only for
 *    cards actually displaying content (preview/expanded) or on explicit
 *    refresh.
 *  - Temporary failures (offline / rate-limited) get one retry with backoff.
 *  - Auto-refresh can be suspended while the canvas is moving/resizing
 *    cards (setSuspended) and while the tab is hidden.
 *
 * Events are emitted on the existing Foundry eventBus (see EventBus.ts).
 * They are informational only — nothing in Phase 5 subscribes to them to
 * trigger agents, bots or workflow execution.
 */
import { SlateDocumentReference } from "../../types";
import { eventBus, FOUNDRY_EVENTS } from "../EventBus";
import { getFoundryEducationBridge } from "../../lib/foundryEducationRuntime";
import {
  getDocumentContent,
  invalidateDocumentContent,
  DocumentContentResult,
} from "./SlateDocumentContentService";

export type DocumentSyncStatus =
  | "synced"
  | "updated"
  | "syncing"
  | "stale"
  | "offline"
  | "restricted"
  | "missing"
  | "error";

export interface DocumentSyncState {
  /** Canonical identity: "<provider>:<documentId>" (same scheme as the content cache). */
  key: string;
  provider: string;
  documentId: string;
  /** Last known source title (from provider metadata). */
  title: string;
  status: DocumentSyncStatus;
  /** Most recent metadata check or content refresh (epoch ms). */
  lastCheckedAt: number;
  /** Provider revision timestamp (Notion lastEditedTime / Slate Notes updatedAt). */
  lastModified: string | null;
  /** Previous known values, kept only to produce honest change summaries. */
  previousTitle?: string | null;
  previousLastModified?: string | null;
  /** Metadata-derived change descriptions. Empty when no previous data exists. */
  changeSummary: string[];
  /** Content snapshot from the last full refresh (for checklist comparisons). */
  lastContent?: DocumentContentResult;
  error?: string;
}

export function syncKeyOf(ref: SlateDocumentReference): string {
  return `${ref.provider || "unknown"}:${ref.documentId}`;
}

/** Providers that expose a lightweight metadata/change-detection API. */
const METADATA_CAPABLE_PROVIDERS = new Set(["notion", "slate-notes"]);

/** True when the provider can report changes without downloading content. */
export function hasMetadataChangeDetection(provider: string | undefined): boolean {
  return !!provider && METADATA_CAPABLE_PROVIDERS.has(provider);
}

const MAX_CONCURRENT_CHECKS = 4; // respects provider rate limits
const RETRY_DELAYS_MS = [5_000, 30_000]; // backoff for temporary failures

type StateListener = (state: DocumentSyncState) => void;

class DocumentSyncService {
  private states = new Map<string, DocumentSyncState>();
  private listeners = new Map<string, Set<StateListener>>();
  private anyListeners = new Set<StateListener>();
  /** Refs currently referenced by mounted cards (auto-refresh scope). */
  private watched = new Map<string, SlateDocumentReference>();
  private inFlightChecks = new Map<string, Promise<DocumentSyncState>>();
  private inFlightContent = new Map<string, Promise<DocumentContentResult>>();
  private retryTimers = new Map<string, number>();
  private retryCounts = new Map<string, number>();
  private suspended = false;
  /** Last observed provider reachability, for provider:connected/disconnected events. */
  private providerReachable = new Map<string, boolean>();

  // ---- registry -----------------------------------------------------------

  private emit(state: DocumentSyncState): void {
    this.states.set(state.key, state);
    this.listeners.get(state.key)?.forEach((l) => {
      try { l(state); } catch (e) { console.error("[DocumentSync] listener error", e); }
    });
    this.anyListeners.forEach((l) => {
      try { l(state); } catch (e) { console.error("[DocumentSync] listener error", e); }
    });
  }

  private patch(key: string, partial: Partial<DocumentSyncState>): DocumentSyncState {
    const prev = this.states.get(key);
    const base: DocumentSyncState = prev || {
      key,
      provider: key.split(":")[0],
      documentId: key.slice(key.indexOf(":") + 1),
      title: "",
      status: "stale",
      lastCheckedAt: 0,
      lastModified: null,
      changeSummary: [],
    };
    const next = { ...base, ...partial };
    this.emit(next);
    return next;
  }

  getState(ref: SlateDocumentReference): DocumentSyncState | undefined {
    return this.states.get(syncKeyOf(ref));
  }

  getAllStates(): DocumentSyncState[] {
    return Array.from(this.states.values());
  }

  subscribe(key: string, listener: StateListener): () => void {
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key)!.add(listener);
    return () => {
      this.listeners.get(key)?.delete(listener);
    };
  }

  subscribeAll(listener: StateListener): () => void {
    this.anyListeners.add(listener);
    return () => { this.anyListeners.delete(listener); };
  }

  // ---- watching (auto-refresh scope) --------------------------------------

  watch(ref: SlateDocumentReference): void {
    if (!hasMetadataChangeDetection(ref.provider)) return;
    this.watched.set(syncKeyOf(ref), ref);
  }

  unwatch(ref: SlateDocumentReference): void {
    this.watched.delete(syncKeyOf(ref));
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }

  // ---- provider reachability events ---------------------------------------

  private noteProviderReachability(provider: string, reachable: boolean): void {
    const was = this.providerReachable.get(provider);
    if (was === undefined || was === reachable) {
      this.providerReachable.set(provider, reachable);
      return;
    }
    this.providerReachable.set(provider, reachable);
    eventBus.emit(
      reachable ? FOUNDRY_EVENTS.PROVIDER_CONNECTED : FOUNDRY_EVENTS.PROVIDER_DISCONNECTED,
      { provider },
      "document-sync-service"
    );
  }

  // ---- metadata-only change detection --------------------------------------

  /**
   * Check a document for changes using provider metadata only.
   * Never downloads block content. Deduplicated per canonical identity.
   */
  async checkDocument(ref: SlateDocumentReference, opts: { force?: boolean } = {}): Promise<DocumentSyncState | undefined> {
    if (!hasMetadataChangeDetection(ref.provider)) return this.getState(ref);
    const key = syncKeyOf(ref);
    const pending = this.inFlightChecks.get(key);
    if (pending && !opts.force) return pending;

    const promise = this.doCheck(ref, opts).finally(() => {
      // Only clear the entry if it still belongs to this promise (a forced
      // re-check may have replaced it while this one was running).
      if (this.inFlightChecks.get(key) === promise) this.inFlightChecks.delete(key);
    });
    this.inFlightChecks.set(key, promise);
    return promise;
  }

  private async doCheck(ref: SlateDocumentReference, opts: { force?: boolean }): Promise<DocumentSyncState> {
    const key = syncKeyOf(ref);
    const prev = this.states.get(key);
    this.patch(key, { status: "syncing", title: prev?.title || ref.title });

    try {
      if (ref.provider === "notion") return await this.checkNotion(ref, prev, opts);
      if (ref.provider === "slate-notes") return await this.checkSlateNotes(ref, prev);
      return this.patch(key, { status: prev?.status || "stale", lastCheckedAt: Date.now() });
    } catch (err) {
      const message = err instanceof Error ? err.message : "CHECK_FAILED";
      this.noteProviderReachability(ref.provider, false);
      const state = this.patch(key, { status: "offline", error: message, lastCheckedAt: Date.now() });
      this.scheduleRetry(ref);
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_UNAVAILABLE, { key, provider: ref.provider, documentId: ref.documentId, error: message }, "document-sync-service");
      return state;
    }
  }

  private async checkNotion(
    ref: SlateDocumentReference,
    prev: DocumentSyncState | undefined,
    opts: { force?: boolean }
  ): Promise<DocumentSyncState> {
    const key = syncKeyOf(ref);
    const force = opts.force ? "?force=1" : "";
    let body: any = null;
    try {
      const res = await fetch(`/api/education/slate-library/notion/page/${encodeURIComponent(ref.documentId)}${force}`, {
        headers: { Accept: "application/json" },
      });
      body = await res.json().catch(() => null);
    } catch (err) {
      this.noteProviderReachability("notion", false);
      return this.patch(key, { status: "offline", error: err instanceof Error ? err.message : "NETWORK_ERROR", lastCheckedAt: Date.now() });
    }

    const status = String(body?.status || "");
    const ok = body?.ok === true || status === "LIVE" || status === "DEGRADED";

    if (status === "NO_TOKEN" || status === "NO_ACCESS") {
      this.noteProviderReachability("notion", status !== "NO_TOKEN");
      const state = this.patch(key, {
        status: "restricted",
        error: body?.message || "Document access unavailable.",
        lastCheckedAt: Date.now(),
      });
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_ACCESS_CHANGED, { key, provider: "notion", documentId: ref.documentId, status: "restricted" }, "document-sync-service");
      return state;
    }
    if (status === "OFFLINE") {
      this.noteProviderReachability("notion", false);
      return this.patch(key, { status: "offline", error: body?.message || "Slate host offline.", lastCheckedAt: Date.now() });
    }
    if (status === "RATE_LIMITED") {
      this.noteProviderReachability("notion", true);
      const state = this.patch(key, { status: "stale", error: body?.message || "Rate limited.", lastCheckedAt: Date.now() });
      this.scheduleRetry(ref);
      return state;
    }
    if (!ok || !body?.page) {
      return this.patch(key, { status: "error", error: body?.message || "Unexpected provider response.", lastCheckedAt: Date.now() });
    }

    this.noteProviderReachability("notion", true);
    this.clearRetry(key);
    const page = body.page;
    if (page.archived || page.inTrash) {
      const state = this.patch(key, {
        status: "missing",
        title: page.title || prev?.title || ref.title,
        lastModified: page.lastEditedTime || null,
        lastCheckedAt: Date.now(),
        error: "Document was archived or moved to trash.",
      });
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_ARCHIVED, { key, provider: "notion", documentId: ref.documentId }, "document-sync-service");
      return state;
    }

    const lastModified: string | null = page.lastEditedTime || null;
    const title: string = page.title || ref.title;
    const changed =
      (!!prev && !!prev.lastModified && !!lastModified && lastModified !== prev.lastModified) ||
      (!!prev && prev.title && title !== prev.title);

    const changeSummary: string[] = [];
    if (prev?.title && title !== prev.title) {
      changeSummary.push(`Title changed: "${prev.title}" → "${title}"`);
    }
    if (prev?.lastModified && lastModified && lastModified !== prev.lastModified) {
      changeSummary.push(`Source revised at ${lastModified}`);
    }

    const state = this.patch(key, {
      status: changed ? "updated" : "synced",
      title,
      lastModified,
      previousTitle: prev?.title || null,
      previousLastModified: prev?.lastModified || null,
      changeSummary,
      error: undefined,
      lastCheckedAt: Date.now(),
    });

    if (changed) {
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_UPDATED, { key, provider: "notion", documentId: ref.documentId, changeSummary }, "document-sync-service");
    }
    return state;
  }

  private async checkSlateNotes(ref: SlateDocumentReference, prev: DocumentSyncState | undefined): Promise<DocumentSyncState> {
    const key = syncKeyOf(ref);
    const bridge = getFoundryEducationBridge();
    if (!bridge) {
      this.noteProviderReachability("slate-notes", false);
      return this.patch(key, { status: "offline", error: "BRIDGE_UNAVAILABLE", lastCheckedAt: Date.now() });
    }
    let res;
    try {
      res = await bridge.request("slate-notes.documents.list", {}, "slate-notes", 10000);
    } catch (err) {
      this.noteProviderReachability("slate-notes", false);
      return this.patch(key, { status: "offline", error: err instanceof Error ? err.message : "BRIDGE_ERROR", lastCheckedAt: Date.now() });
    }
    if (!res.ok) {
      this.noteProviderReachability("slate-notes", false);
      return this.patch(key, { status: "offline", error: res.error || "SLATE_NOTES_UNAVAILABLE", lastCheckedAt: Date.now() });
    }
    this.noteProviderReachability("slate-notes", true);
    this.clearRetry(key);

    const result = (res.result || {}) as { documents?: SlateDocumentReference[] };
    const doc = (result.documents || []).find((d) => String(d.documentId) === String(ref.documentId));
    if (!doc) {
      const state = this.patch(key, {
        status: "missing",
        lastCheckedAt: Date.now(),
        error: "Document no longer exists in Slate Notes.",
      });
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_UNAVAILABLE, { key, provider: "slate-notes", documentId: ref.documentId, reason: "not_found" }, "document-sync-service");
      return state;
    }

    const lastModified: string | null = doc.lastModified || null;
    const title: string = doc.title || ref.title;
    const changed =
      (!!prev && !!prev.lastModified && !!lastModified && lastModified !== prev.lastModified) ||
      (!!prev && prev.title && title !== prev.title);

    const changeSummary: string[] = [];
    if (prev?.title && title !== prev.title) {
      changeSummary.push(`Title changed: "${prev.title}" → "${title}"`);
    }
    if (prev?.lastModified && lastModified && lastModified !== prev.lastModified) {
      changeSummary.push(`Source revised at ${lastModified}`);
    }

    const state = this.patch(key, {
      status: changed ? "updated" : "synced",
      title,
      lastModified,
      previousTitle: prev?.title || null,
      previousLastModified: prev?.lastModified || null,
      changeSummary,
      error: undefined,
      lastCheckedAt: Date.now(),
    });
    if (changed) {
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_UPDATED, { key, provider: "slate-notes", documentId: ref.documentId, changeSummary }, "document-sync-service");
    }
    return state;
  }

  // ---- full content refresh -------------------------------------------------

  /**
   * Full refresh: re-fetch content through the existing content service and
   * update the sync state. Deduplicated per canonical identity — concurrent
   * refreshes of the same document share one provider request, so every card
   * referencing it updates from the single result.
   */
  async refreshDocument(ref: SlateDocumentReference): Promise<DocumentContentResult | undefined> {
    if (!hasMetadataChangeDetection(ref.provider)) return undefined;
    const key = syncKeyOf(ref);
    const pending = this.inFlightContent.get(key);
    if (pending) return pending;

    this.patch(key, { status: "syncing", title: this.states.get(key)?.title || ref.title });
    const promise = (async () => {
      try {
        invalidateDocumentContent(ref);
        const result = await getDocumentContent(ref, { force: true });
        this.applyContentResult(ref, result);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : "REFRESH_FAILED";
        this.patch(key, { status: "error", error: message, lastCheckedAt: Date.now() });
        this.scheduleRetry(ref);
        return undefined;
      } finally {
        if (this.inFlightContent.get(key) === promise) this.inFlightContent.delete(key);
      }
    })();
    this.inFlightContent.set(key, promise);
    return promise;
  }

  /** Content refresh only (used when a card detects "updated" and displays content). Deduplicated. */
  async refreshContent(ref: SlateDocumentReference): Promise<DocumentContentResult | undefined> {
    if (!hasMetadataChangeDetection(ref.provider)) return undefined;
    const key = syncKeyOf(ref);
    const pending = this.inFlightContent.get(key);
    if (pending) return pending;
    const promise = (async () => {
      try {
        invalidateDocumentContent(ref);
        const result = await getDocumentContent(ref, { force: true });
        this.applyContentResult(ref, result);
        return result;
      } finally {
        if (this.inFlightContent.get(key) === promise) this.inFlightContent.delete(key);
      }
    })();
    this.inFlightContent.set(key, promise);
    return promise;
  }

  private applyContentResult(ref: SlateDocumentReference, result: DocumentContentResult): void {
    const key = syncKeyOf(ref);
    const prev = this.states.get(key);
    const prevContent = prev?.lastContent;

    // Honest change summary: only when both previous and current data exist.
    const changeSummary: string[] = [...(prev?.changeSummary || [])];
    if (prevContent && result.taskSummary && prevContent.taskSummary) {
      const a = prevContent.taskSummary;
      const b = result.taskSummary;
      if (a.done !== b.done || a.total !== b.total) {
        changeSummary.push(`Checklist: ${a.done}/${a.total} → ${b.done}/${b.total} completed`);
      }
    }
    if (prevContent?.title && result.title && prevContent.title !== result.title) {
      changeSummary.push(`Title changed: "${prevContent.title}" → "${result.title}"`);
    }

    const status: DocumentSyncStatus =
      result.status === "available"
        ? prev?.status === "updated" || changeSummary.length > 0
          ? "updated"
          : "synced"
        : result.status === "unauthorized"
        ? "restricted"
        : result.status === "offline"
        ? "offline"
        : result.status === "unavailable"
        ? "missing"
        : result.status === "stale"
        ? "stale"
        : "error";

    const state = this.patch(key, {
      status,
      title: result.title || prev?.title || ref.title,
      lastModified: result.updatedAt || prev?.lastModified || ref.lastModified || null,
      lastContent: result,
      changeSummary,
      error: result.error,
      lastCheckedAt: Date.now(),
    });
    if (status === "synced" || status === "updated") this.clearRetry(key);

    eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_REFRESHED, { key, provider: ref.provider, documentId: ref.documentId, status: state.status }, "document-sync-service");
    if (status === "restricted") {
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_ACCESS_CHANGED, { key, provider: ref.provider, documentId: ref.documentId, status: "restricted" }, "document-sync-service");
    }
    if (status === "missing" || status === "offline") {
      eventBus.emit(FOUNDRY_EVENTS.DOCUMENT_UNAVAILABLE, { key, provider: ref.provider, documentId: ref.documentId, status }, "document-sync-service");
    }
    if (status === "offline" || status === "stale") this.scheduleRetry(ref);
  }

  // ---- batch operations ------------------------------------------------------

  /** Refresh/check many documents with bounded concurrency and per-key dedupe. */
  async refreshDocuments(refs: SlateDocumentReference[], opts: { content?: boolean } = {}): Promise<void> {
    // Dedupe by canonical identity before doing any work.
    const unique = new Map<string, SlateDocumentReference>();
    for (const ref of refs) {
      if (!hasMetadataChangeDetection(ref.provider)) continue;
      unique.set(syncKeyOf(ref), ref);
    }
    const list = Array.from(unique.values());
    for (let i = 0; i < list.length; i += MAX_CONCURRENT_CHECKS) {
      const chunk = list.slice(i, i + MAX_CONCURRENT_CHECKS);
      await Promise.all(
        chunk.map((ref) => (opts.content ? this.refreshDocument(ref) : this.checkDocument(ref)))
      );
    }
  }

  /** Check every watched (mounted-card) document. Skipped while suspended/hidden. */
  async checkWatched(): Promise<void> {
    if (this.suspended || (typeof document !== "undefined" && document.hidden)) return;
    await this.refreshDocuments(Array.from(this.watched.values()));
  }

  // ---- retry with backoff -----------------------------------------------------

  private scheduleRetry(ref: SlateDocumentReference): void {
    const key = syncKeyOf(ref);
    const count = this.retryCounts.get(key) || 0;
    if (count >= RETRY_DELAYS_MS.length) return;
    const existing = this.retryTimers.get(key);
    if (existing !== undefined) window.clearTimeout(existing);
    this.retryCounts.set(key, count + 1);
    const timer = window.setTimeout(() => {
      this.retryTimers.delete(key);
      if (this.suspended) {
        // Reschedule once interaction ends; do not fire during canvas drags.
        this.scheduleRetry(ref);
        return;
      }
      void this.checkDocument(ref, { force: true });
    }, RETRY_DELAYS_MS[count]);
    this.retryTimers.set(key, timer);
  }

  clearRetry(key: string): void {
    const existing = this.retryTimers.get(key);
    if (existing !== undefined) window.clearTimeout(existing);
    this.retryTimers.delete(key);
    this.retryCounts.delete(key);
  }
}

export const documentSyncService = new DocumentSyncService();
