/**
 * FOUNDRY Phase 6 — Foundry Knowledge Bridge (client side).
 *
 * Pushes the authoritative FOUNDRY relationship/document-reference snapshot to
 * the Slate host (which indexes it into the EXISTING Slate Notes Knowledge
 * Graph) and reads derived context back through the FOUNDRY server proxy.
 *
 * Change propagation: every relationship mutation (create / update / reverse /
 * remove / approve / reject / undo-redo sync) and every board document-reference
 * change schedules a debounced snapshot push. Pushes never modify source
 * documents and never trigger agents, bots, tasks or workflow execution — the
 * Slate-side index update is the only effect.
 */
import { relationshipEngine } from "../canvas/RelationshipEngine";

export interface FoundryDocumentContext {
  ok: boolean;
  document: { provider: string; documentId: string; title: string | null; sourceUrl: string | null };
  relatedDocuments: Array<{
    provider: string;
    documentId: string;
    title: string | null;
    relationTypes: string[];
    boards: string[];
  }>;
  boards: Array<{ boardId: string; title: string; cardCount: number }>;
  boardReferences: number;
  dependencies: {
    outgoing: Array<Record<string, any>>;
    incoming: Array<Record<string, any>>;
  };
  prerequisites: Array<Record<string, any>>;
  approvals: Array<Record<string, any>>;
  connectedDocuments: number;
  indexedAt: string | null;
  provenance: string;
  note?: string;
}

export interface FoundryBoardReference {
  boardId: string;
  title: string;
  cardCount: number;
  cards: Array<{ elementId: string; title: string }>;
}

const PUSH_DEBOUNCE_MS = 1500;

class FoundryKnowledgeBridgeService {
  private pushTimer: number | null = null;
  private pushing = false;
  private pushQueued = false;
  private lastPushAt: number | null = null;
  private lastPushOk: boolean | null = null;
  private attached = false;

  /** Subscribe to relationship-engine changes and schedule snapshot pushes. */
  attach(): void {
    if (this.attached) return;
    this.attached = true;
    relationshipEngine.subscribe(() => this.schedulePush());
  }

  /** Schedule a debounced snapshot push (relationship/card/board changes). */
  schedulePush(): void {
    if (this.pushTimer !== null) window.clearTimeout(this.pushTimer);
    this.pushTimer = window.setTimeout(() => {
      this.pushTimer = null;
      void this.pushSnapshot();
    }, PUSH_DEBOUNCE_MS);
  }

  /** Push the current authoritative snapshot to the Slate host knowledge index. */
  async pushSnapshot(): Promise<boolean> {
    if (this.pushing) {
      this.pushQueued = true;
      return this.lastPushOk === true;
    }
    this.pushing = true;
    try {
      const res = await fetch("/api/education/foundry-knowledge/push", { method: "POST" });
      const body = await res.json().catch(() => null);
      this.lastPushOk = res.ok && body?.ok !== false;
      this.lastPushAt = Date.now();
      if (this.pushQueued) {
        this.pushQueued = false;
        // Re-push once the in-flight push settles so no change is lost.
        window.setTimeout(() => void this.pushSnapshot(), 250);
      }
      return this.lastPushOk;
    } catch {
      this.lastPushOk = false;
      return false;
    } finally {
      this.pushing = false;
    }
  }

  getLastPushStatus(): { at: number | null; ok: boolean | null } {
    return { at: this.lastPushAt, ok: this.lastPushOk };
  }

  // ---- derived index queries (via FOUNDRY server proxy -> Slate host) ------

  private async getJson<T>(path: string): Promise<T | null> {
    try {
      const res = await fetch(path, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }

  async getDocumentContext(provider: string, documentId: string): Promise<FoundryDocumentContext | null> {
    return this.getJson<FoundryDocumentContext>(
      `/api/education/foundry-knowledge/context?provider=${encodeURIComponent(provider)}&documentId=${encodeURIComponent(documentId)}`
    );
  }

  async getBoardsForDocument(provider: string, documentId: string): Promise<FoundryBoardReference[]> {
    const body = await this.getJson<{ boards?: FoundryBoardReference[] }>(
      `/api/education/foundry-knowledge/boards?provider=${encodeURIComponent(provider)}&documentId=${encodeURIComponent(documentId)}`
    );
    return body?.boards || [];
  }

  async getGraph(): Promise<Record<string, any> | null> {
    return this.getJson<Record<string, any>>("/api/education/foundry-knowledge/graph");
  }
}

export const foundryKnowledgeBridge = new FoundryKnowledgeBridgeService();
