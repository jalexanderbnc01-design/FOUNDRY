/**
 * UI-only workspace preferences persisted in localStorage.
 * Stores favorites, user-defined project labels, and board-to-project assignments
 * without duplicating board records or altering the SQLite board store.
 */

const FAVORITES_KEY = "foundry.workspace.favorites.v1";
const PROJECTS_KEY = "foundry.workspace.projects.v1";
const BOARD_PROJECTS_KEY = "foundry.workspace.boardProjects.v1";
export const WORKSPACE_PREFS_EVENT = "foundry:workspace-prefs-changed";

export const DEFAULT_PROJECTS: string[] = ["VIREHOLD", "Slate UI", "Research"];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === "undefined") return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent(WORKSPACE_PREFS_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

export function loadFavoriteBoardIds(): string[] {
  const parsed = safeReadJson<unknown>(FAVORITES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
}

export function saveFavoriteBoardIds(ids: string[]): void {
  safeWriteJson(FAVORITES_KEY, Array.from(new Set(ids)));
}

export function loadWorkspaceProjects(): string[] {
  const parsed = safeReadJson<unknown>(PROJECTS_KEY, null);
  if (!Array.isArray(parsed)) return [...DEFAULT_PROJECTS];
  const valid = parsed.filter((p): p is string => typeof p === "string" && p.trim().length > 0);
  return valid.length > 0 ? Array.from(new Set(valid)) : [...DEFAULT_PROJECTS];
}

export function saveWorkspaceProjects(projects: string[]): void {
  safeWriteJson(PROJECTS_KEY, Array.from(new Set(projects.map((p) => p.trim()).filter(Boolean))));
}

export function loadBoardProjectMap(): Record<string, string> {
  const parsed = safeReadJson<unknown>(BOARD_PROJECTS_KEY, {});
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof k === "string" && typeof v === "string" && v.trim()) {
      out[k] = v.trim();
    }
  }
  return out;
}

export function saveBoardProjectMap(map: Record<string, string>): void {
  safeWriteJson(BOARD_PROJECTS_KEY, map);
}
