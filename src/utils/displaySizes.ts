/**
 * UI-STD-001 Phase 7 — display-mode dimension tracking and layout recovery
 * helpers. Pure functions only: they build element patches; persistence still
 * flows through the existing board operation/commit paths.
 */
import type { BoardElement, DocumentDisplayMode } from "../types";
import type { Viewport } from "../types";
import { settingsManager } from "../services/SettingsManager";

function displaySizesRemembered(): boolean {
  try {
    return settingsManager.getSettings().windowManagement.rememberDisplaySizes !== false;
  } catch {
    return true;
  }
}

export const DOCUMENT_DISPLAY_MODES: DocumentDisplayMode[] = ["compact", "preview", "expanded", "workflow"];

export function getElementDisplayMode(el: BoardElement): DocumentDisplayMode {
  return el.documentDisplayMode ?? "compact";
}

/**
 * Build the patch for switching a document card's display mode while keeping
 * independent dimensions per mode:
 * - the outgoing mode's current size is recorded under its key;
 * - the incoming mode's stored size is applied when present;
 * - when no stored size exists the current dimensions are kept (existing
 *   boards are never overwritten with suggested defaults).
 */
export function buildDisplayModeSwitchPatch(
  el: BoardElement,
  next: DocumentDisplayMode,
): Partial<BoardElement> {
  const current = getElementDisplayMode(el);
  if (current === next || !displaySizesRemembered()) return { documentDisplayMode: next };
  const displaySizes = { ...(el.displaySizes ?? {}) };
  displaySizes[current] = { width: el.width, height: el.height };
  const patch: Partial<BoardElement> = { documentDisplayMode: next, displaySizes };
  const stored = displaySizes[next];
  if (stored && stored.width > 0 && stored.height > 0) {
    patch.width = stored.width;
    patch.height = stored.height;
  }
  return patch;
}

/** Record an element's size under its active display mode (used on resize commit). */
export function withDisplaySizeRecord(
  el: BoardElement,
  width: number,
  height: number,
): Partial<BoardElement> {
  if (!displaySizesRemembered()) return { width, height };
  const mode = getElementDisplayMode(el);
  return {
    width,
    height,
    displaySizes: { ...(el.displaySizes ?? {}), [mode]: { width, height } },
  };
}

/**
 * Validate a saved viewport for recovery. Returns null for corrupted or
 * out-of-range data so callers can fall back to the default viewport instead
 * of restoring invalid coordinates.
 */
export function sanitizeViewport(v: unknown): Viewport | null {
  if (!v || typeof v !== "object") return null;
  const { x, y, zoom } = v as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || typeof zoom !== "number") return null;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom)) return null;
  if (zoom <= 0 || zoom > 8) return null;
  return { x, y, zoom };
}

/** Storage key for the per-board persisted viewport. */
export function viewportStorageKey(boardId: string): string {
  return `foundry.viewport.${boardId}`;
}
