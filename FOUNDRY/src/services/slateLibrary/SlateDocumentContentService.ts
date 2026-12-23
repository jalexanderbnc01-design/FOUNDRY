/**
 * Phase 3 — Document content service for the Preview and Expanded
 * document-card display modes.
 *
 * Foundry still never owns document content: this service only *reads* it
 * for display, through the same proxy routes / SlateAppBridge channel the
 * Phase 2 library already uses. Nothing here writes back to a provider.
 *
 *  - Notion: FOUNDRY server proxy (/api/education/slate-library/notion/*),
 *    which forwards to the Slate host's already-cached Notion service.
 *  - Slate Notes (local): SlateAppBridge request "slate-notes.document.content",
 *    answered by the Slate shell bridge with a read-only HTML snapshot.
 *  - Obsidian / Google Docs / url-only references: no content API exists yet;
 *    reported honestly as "unavailable" rather than fabricated.
 *
 * A module-level cache + in-flight de-dupe map means two document-cards
 * referencing the same document never issue duplicate network/bridge
 * requests, and canvas pan/zoom/resize never re-fetches.
 */
import { SlateDocumentReference } from "../../types";
import { getFoundryEducationBridge } from "../../lib/foundryEducationRuntime";
import { getNotebookPage, notebookPageToBlocks } from "./notebookPageStore";

export type DocumentContentStatus =
  | "loading"
  | "available"
  | "stale"
  | "offline"
  | "unauthorized"
  | "unavailable";

export interface NotionBlockLite {
  id: string;
  type: string;
  text?: string;
  checked?: boolean;
  language?: string;
  icon?: any;
  cells?: string[];
  divider?: boolean;
  url?: string;
  mediaType?: string;
  unsupported?: boolean;
  hasChildren?: boolean;
  children?: NotionBlockLite[];
}

export interface DocumentContentResult {
  status: DocumentContentStatus;
  /** Notion (and future block-based providers) */
  blocks?: NotionBlockLite[];
  properties?: Record<string, any>;
  /** HTML-based providers (local Slate Notes documents) */
  html?: string;
  title?: string;
  updatedAt?: string | null;
  /** Short plain-text excerpt for Preview mode. */
  excerpt?: string;
  /** "n/m" checklist completion, if the document contains to_do blocks. */
  taskSummary?: { done: number; total: number } | null;
  error?: string;
  fetchedAt: number;
}

const CACHE_TTL_MS = 60_000; // matches the Slate host's own Notion cache window
const cache = new Map<string, DocumentContentResult>();
const inFlight = new Map<string, Promise<DocumentContentResult>>();

function cacheKey(ref: SlateDocumentReference): string {
  return `${ref.provider || "unknown"}:${ref.documentId}`;
}

function plainText(blocks: NotionBlockLite[] | undefined, maxLen = 220): string {
  if (!blocks || blocks.length === 0) return "";
  const parts: string[] = [];
  const walk = (list: NotionBlockLite[]) => {
    for (const b of list) {
      if (parts.join(" ").length >= maxLen) return;
      if (b.text && !b.divider) parts.push(b.text);
      if (b.cells?.length) parts.push(b.cells.join(" "));
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  const joined = parts.join(" ").replace(/\s+/g, " ").trim();
  return joined.length > maxLen ? joined.slice(0, maxLen).trimEnd() + "…" : joined;
}

function countTasks(blocks: NotionBlockLite[] | undefined): { done: number; total: number } | null {
  if (!blocks) return null;
  let done = 0;
  let total = 0;
  const walk = (list: NotionBlockLite[]) => {
    for (const b of list) {
      if (b.type === "to_do") {
        total += 1;
        if (b.checked) done += 1;
      }
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return total > 0 ? { done, total } : null;
}

async function fetchNotionContent(ref: SlateDocumentReference): Promise<DocumentContentResult> {
  const now = Date.now();
  try {
    const [pageRes, blocksRes] = await Promise.all([
      fetch(`/api/education/slate-library/notion/page/${encodeURIComponent(ref.documentId)}`, {
        headers: { Accept: "application/json" },
      }).then((r) => r.json().catch(() => null)),
      fetch(`/api/education/slate-library/notion/blocks/${encodeURIComponent(ref.documentId)}`, {
        headers: { Accept: "application/json" },
      }).then((r) => r.json().catch(() => null)),
    ]);

    const hostStatus = String(blocksRes?.status || pageRes?.status || "");
    if (hostStatus === "NO_TOKEN" || hostStatus === "NO_ACCESS") {
      return { status: "unauthorized", error: blocksRes?.message || pageRes?.message || "Access limited.", fetchedAt: now };
    }
    if (hostStatus === "OFFLINE") {
      return { status: "offline", error: blocksRes?.message || pageRes?.message || "Slate host offline.", fetchedAt: now };
    }

    const blocks: NotionBlockLite[] = Array.isArray(blocksRes?.blocks) ? blocksRes.blocks : [];
    const properties = pageRes?.page?.properties || undefined;
    if (blocks.length === 0 && !properties) {
      return { status: "unavailable", error: "No content returned.", fetchedAt: now };
    }
    return {
      status: hostStatus === "RATE_LIMITED" ? "stale" : "available",
      blocks,
      properties,
      title: pageRes?.page?.title || ref.title,
      updatedAt: pageRes?.page?.lastEditedTime || ref.lastModified || null,
      excerpt: plainText(blocks),
      taskSummary: countTasks(blocks),
      fetchedAt: now,
    };
  } catch (err) {
    return { status: "offline", error: err instanceof Error ? err.message : "NETWORK_ERROR", fetchedAt: now };
  }
}

async function fetchSlateNotesContent(ref: SlateDocumentReference): Promise<DocumentContentResult> {
  const now = Date.now();
  const bridge = getFoundryEducationBridge();
  if (!bridge) return { status: "offline", error: "BRIDGE_UNAVAILABLE", fetchedAt: now };
  try {
    const res = await bridge.request("slate-notes.document.content", { documentId: ref.documentId }, "slate-notes", 8000);
    if (!res.ok) return { status: "offline", error: res.error || "SLATE_NOTES_UNAVAILABLE", fetchedAt: now };
    const result = (res.result || {}) as { ok?: boolean; content?: string; title?: string; updatedAt?: string | null; error?: string };
    if (result.ok === false) {
      return {
        status: result.error === "DOCUMENT_NOT_FOUND" ? "unavailable" : "offline",
        error: result.error || "CONTENT_UNAVAILABLE",
        fetchedAt: now,
      };
    }
    const html = result.content || "";
    const excerpt = html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220);
    return {
      status: html ? "available" : "unavailable",
      html,
      title: result.title || ref.title,
      updatedAt: result.updatedAt || ref.lastModified || null,
      excerpt,
      taskSummary: null,
      fetchedAt: now,
    };
  } catch (err) {
    return { status: "offline", error: err instanceof Error ? err.message : "BRIDGE_ERROR", fetchedAt: now };
  }
}

function fetchNotebookContent(ref: SlateDocumentReference): DocumentContentResult {
  const page = getNotebookPage(ref.documentId);
  const now = Date.now();
  if (!page) {
    return { status: "unavailable", error: "Open the Lesson Notebook once so this page can sync.", fetchedAt: now };
  }
  const blocks = notebookPageToBlocks(page) as NotionBlockLite[];
  return {
    status: "available",
    blocks,
    title: page.title,
    updatedAt: page.updated ? new Date(page.updated).toISOString() : null,
    excerpt: plainText(blocks),
    taskSummary: countTasks(blocks),
    fetchedAt: now,
  };
}

function unavailableResult(reason: string): DocumentContentResult {
  return { status: "unavailable", error: reason, fetchedAt: Date.now() };
}

/** Fetch (or return cached) content for a document reference. Never throws. */
export async function getDocumentContent(
  ref: SlateDocumentReference,
  opts: { force?: boolean } = {}
): Promise<DocumentContentResult> {
  const key = cacheKey(ref);
  if (!opts.force) {
    const cached = cache.get(key);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached;
    const pending = inFlight.get(key);
    if (pending) return pending;
  }

  const promise = (async () => {
    let result: DocumentContentResult;
    switch (ref.provider) {
      case "notion":
        result = await fetchNotionContent(ref);
        break;
      case "slate-notes":
        result = await fetchSlateNotesContent(ref);
        break;
      case "notebook":
        result = fetchNotebookContent(ref);
        break;
      default:
        result = unavailableResult("NO_CONTENT_API");
    }
    cache.set(key, result);
    inFlight.delete(key);
    return result;
  })();

  inFlight.set(key, promise);
  return promise;
}

/** Drop a cached entry so the next getDocumentContent() call re-fetches. */
export function invalidateDocumentContent(ref: SlateDocumentReference): void {
  cache.delete(cacheKey(ref));
}

/** Synchronous cache peek — used to render instantly from a warm cache. */
export function peekDocumentContent(ref: SlateDocumentReference): DocumentContentResult | null {
  const cached = cache.get(cacheKey(ref));
  if (!cached) return null;
  return Date.now() - cached.fetchedAt < CACHE_TTL_MS ? cached : { ...cached, status: "stale" };
}
