/**
 * UI-STD-001 Phase 8 — Save State Manager.
 *
 * This service coordinates the existing persistence owners; it does not store
 * a second authoritative copy of board content. Board/geometry/relationship
 * data remains in SQLite BoardStore, interface layout in WindowManager,
 * viewport in the Phase 7 per-board key, and preferences in SettingsManager.
 */
import { settingsManager } from "./SettingsManager";
import type { BoardElement, Viewport } from "../types";

export type SaveStatus =
  | "saved"
  | "unsaved"
  | "pending"
  | "saving"
  | "offline"
  | "failed"
  | "recovering"
  | "conflict";

export interface PendingSaveOperation {
  id: string;
  boardId: string;
  kind: string;
  message: Record<string, unknown>;
  createdAt: number;
  retryCount: number;
  lastError?: string;
}

export interface SaveCategoryOwner {
  category: "board" | "geometry" | "relationships" | "interface" | "viewport" | "preferences" | "session";
  owner: string;
}

export interface RecoveryDraftSummary {
  draftId: string;
  boardId: string;
  sessionId: string;
  status: string;
  baseRevision: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  elementCount: number;
  relationshipCount: number;
  pendingCount: number;
}

const SESSION_KEY = "foundry.session.v1";
const SESSION_ID_KEY = "foundry.session-id.v1";
const LOCAL_DRAFTS_KEY = "foundry.recovery-drafts.v1";

interface LocalRecoveryDraft {
  draftId: string;
  boardId: string;
  sessionId: string;
  status: "pending";
  baseRevision: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
  elements: BoardElement[];
  pendingOperations: unknown[];
}

const CATEGORY_OWNERS: SaveCategoryOwner[] = [
  { category: "board", owner: "SQLite BoardStore (boards + elements)" },
  { category: "geometry", owner: "BoardElement x/y/width/height/rotation in SQLite BoardStore" },
  { category: "relationships", owner: "BoardElement connector bindings/routing in SQLite BoardStore" },
  { category: "interface", owner: "WindowManager persisted layout + System Console controller storage" },
  { category: "viewport", owner: "Phase 7 foundry.viewport.<boardId> localStorage key" },
  { category: "preferences", owner: "SettingsManager foundry_settings" },
  { category: "session", owner: "foundry.session.v1 + existing WindowManager/controller state" },
];

function errorWithData(message: string, data: any, status: number): Error {
  const error = new Error(message) as Error & { code?: string; status?: number; data?: any };
  error.code = data?.code || "SAVE_REQUEST_FAILED";
  error.status = status;
  error.data = data;
  return error;
}

export class SaveStateManager {
  private draftIds = new Map<string, string>();

  private readLocalDrafts(): LocalRecoveryDraft[] {
    try {
      const value = JSON.parse(localStorage.getItem(LOCAL_DRAFTS_KEY) || "[]");
      return Array.isArray(value) ? value.filter((draft) => draft && typeof draft.draftId === "string") : [];
    } catch {
      return [];
    }
  }

  private writeLocalDrafts(drafts: LocalRecoveryDraft[]): void {
    try {
      localStorage.setItem(LOCAL_DRAFTS_KEY, JSON.stringify(drafts));
    } catch { /* storage can be unavailable in private browsing */ }
  }

  private localSummary(draft: LocalRecoveryDraft): RecoveryDraftSummary {
    return {
      draftId: draft.draftId,
      boardId: draft.boardId,
      sessionId: draft.sessionId,
      status: draft.status,
      baseRevision: draft.baseRevision,
      revision: draft.revision,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
      elementCount: draft.elements.length,
      relationshipCount: draft.elements.filter((element) => element.type === "connector" && (element.startBinding || element.endBinding)).length,
      pendingCount: Array.isArray(draft.pendingOperations) ? draft.pendingOperations.length : 0,
    };
  }

  getCategoryOwners(): SaveCategoryOwner[] {
    return CATEGORY_OWNERS.map((entry) => ({ ...entry }));
  }

  getSessionId(): string {
    try {
      const existing = localStorage.getItem(SESSION_ID_KEY);
      if (existing) return existing;
      const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(SESSION_ID_KEY, id);
      return id;
    } catch {
      return `session_${Date.now()}`;
    }
  }

  saveSession(boardId: string, viewport?: Viewport): void {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ boardId, viewport: viewport || null, savedAt: Date.now() }));
    } catch { /* session metadata is best-effort; board data is authoritative in SQLite */ }
  }

  getLastSessionBoardId(): string | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return typeof value?.boardId === "string" ? value.boardId : null;
    } catch {
      return null;
    }
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw errorWithData(data?.error || `Request failed (${response.status})`, data, response.status);
    return data as T;
  }

  async saveRecoveryDraft(input: {
    boardId: string;
    elements: BoardElement[];
    pendingOperations: unknown[];
    baseRevision: number;
    revision: number;
    draftId?: string;
  }): Promise<{ draftId: string; boardId: string; revision: number; updatedAt: number }> {
    const sessionId = this.getSessionId();
    const previousLocal = this.readLocalDrafts().find((draft) => draft.draftId === input.draftId);
    const payload = {
      draftId: input.draftId?.startsWith("local_") ? undefined : input.draftId,
      sessionId,
      baseRevision: input.baseRevision,
      revision: input.revision,
      elements: input.elements,
      pendingOperations: input.pendingOperations,
    };
    try {
      const result = await this.request<{ draft: { draftId: string; boardId: string; revision: number; updatedAt: number } }>(
        `/api/boards/${encodeURIComponent(input.boardId)}/recovery-drafts`,
        { method: "PUT", keepalive: true, body: JSON.stringify(payload) },
      );
      if (previousLocal) {
        this.writeLocalDrafts(this.readLocalDrafts().filter((draft) => draft.draftId !== previousLocal.draftId));
      }
      this.draftIds.set(input.boardId, result.draft.draftId);
      return result.draft;
    } catch (error: any) {
      // Validation responses are not network outages and must not be hidden by
      // a local fallback. Fetch failures and server/network failures retain a
      // durable browser-local draft instead of losing unconfirmed work.
      if (error?.status && error.status < 500) throw error;
      const now = Date.now();
      const draft: LocalRecoveryDraft = {
        draftId: previousLocal?.draftId || input.draftId || `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        boardId: input.boardId,
        sessionId,
        status: "pending",
        baseRevision: input.baseRevision,
        revision: input.revision,
        createdAt: previousLocal?.createdAt || now,
        updatedAt: now,
        elements: structuredClone(input.elements),
        pendingOperations: structuredClone(input.pendingOperations),
      };
      this.writeLocalDrafts([...this.readLocalDrafts().filter((entry) => entry.draftId !== draft.draftId), draft]);
      this.draftIds.set(input.boardId, draft.draftId);
      return { draftId: draft.draftId, boardId: draft.boardId, revision: draft.revision, updatedAt: draft.updatedAt };
    }
  }

  async listRecoveryDrafts(boardId: string): Promise<RecoveryDraftSummary[]> {
    const local = this.readLocalDrafts().filter((draft) => draft.boardId === boardId).map((draft) => this.localSummary(draft));
    try {
      const result = await this.request<{ drafts: RecoveryDraftSummary[] }>(
        `/api/boards/${encodeURIComponent(boardId)}/recovery-drafts?sessionId=${encodeURIComponent(this.getSessionId())}`,
      );
      result.drafts.forEach((draft) => this.draftIds.set(boardId, draft.draftId));
      const serverIds = new Set(result.drafts.map((draft) => draft.draftId));
      return [...result.drafts, ...local.filter((draft) => !serverIds.has(draft.draftId))];
    } catch {
      return local;
    }
  }

  async getRecoveryDraft(boardId: string, draftId: string): Promise<any> {
    const local = this.readLocalDrafts().find((draft) => draft.boardId === boardId && draft.draftId === draftId);
    if (local) return { draft: local };
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/recovery-drafts/${encodeURIComponent(draftId)}`);
  }

  async recoverRecoveryDraft(boardId: string, draftId: string): Promise<any> {
    const local = this.readLocalDrafts().find((draft) => draft.boardId === boardId && draft.draftId === draftId);
    if (!local) {
      return this.request(`/api/boards/${encodeURIComponent(boardId)}/recovery-drafts/${encodeURIComponent(draftId)}/recover`, { method: "POST" });
    }
    // Upload first so the server can enforce its revision conflict check. The
    // local draft is removed only after a confirmed recovery.
    const uploaded = await this.request<{ draft: { draftId: string } }>(
      `/api/boards/${encodeURIComponent(boardId)}/recovery-drafts`,
      {
        method: "PUT",
        body: JSON.stringify({
          sessionId: local.sessionId,
          baseRevision: local.baseRevision,
          revision: local.revision,
          elements: local.elements,
          pendingOperations: local.pendingOperations,
        }),
      },
    );
    const result = await this.request(
      `/api/boards/${encodeURIComponent(boardId)}/recovery-drafts/${encodeURIComponent(uploaded.draft.draftId)}/recover`,
      { method: "POST" },
    );
    this.writeLocalDrafts(this.readLocalDrafts().filter((draft) => draft.draftId !== local.draftId));
    return result;
  }

  async discardRecoveryDraft(boardId: string, draftId: string): Promise<void> {
    const local = this.readLocalDrafts().find((draft) => draft.boardId === boardId && draft.draftId === draftId);
    if (local) {
      this.writeLocalDrafts(this.readLocalDrafts().filter((draft) => draft.draftId !== local.draftId));
    } else {
      await this.request(`/api/boards/${encodeURIComponent(boardId)}/recovery-drafts/${encodeURIComponent(draftId)}`, { method: "DELETE" });
    }
    if (this.draftIds.get(boardId) === draftId) this.draftIds.delete(boardId);
  }

  async clearRecoveryDrafts(boardId: string): Promise<void> {
    const drafts = await this.listRecoveryDrafts(boardId);
    await Promise.all(drafts.filter((draft) => draft.status === "pending").map((draft) => this.discardRecoveryDraft(boardId, draft.draftId)));
  }

  async saveSnapshot(input: {
    boardId: string;
    elements: BoardElement[];
    baseRevision: number;
    operationId?: string;
    reason?: string;
  }): Promise<any> {
    const operationId = input.operationId || `save_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    return this.request(`/api/boards/${encodeURIComponent(input.boardId)}/save`, {
      method: "POST",
      body: JSON.stringify({
        operationId,
        baseRevision: input.baseRevision,
        elements: input.elements,
        reason: input.reason || "manual",
      }),
    });
  }

  async createCheckpoint(boardId: string, name = "", reason = "manual", retention = 20): Promise<any> {
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/checkpoints`, {
      method: "POST",
      body: JSON.stringify({ name, reason, retention }),
    });
  }

  async listCheckpoints(boardId: string): Promise<any[]> {
    const result = await this.request<{ checkpoints: any[] }>(`/api/boards/${encodeURIComponent(boardId)}/checkpoints`);
    return result.checkpoints;
  }

  async getCheckpoint(boardId: string, checkpointId: string): Promise<any> {
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/checkpoints/${encodeURIComponent(checkpointId)}`);
  }

  async restoreCheckpoint(boardId: string, checkpointId: string): Promise<any> {
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/checkpoints/${encodeURIComponent(checkpointId)}/restore`, { method: "POST" });
  }

  async saveCheckpointAs(boardId: string, checkpointId: string): Promise<any> {
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/checkpoints/${encodeURIComponent(checkpointId)}/save-as`, { method: "POST" });
  }

  async getDiagnostics(boardId: string): Promise<any> {
    return this.request(`/api/boards/${encodeURIComponent(boardId)}/save-state`);
  }

  getAutosavePreferences() {
    return settingsManager.getSettings().saveRecovery;
  }
}

export const saveStateManager = new SaveStateManager();
