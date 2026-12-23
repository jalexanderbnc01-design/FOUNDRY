/**
 * Phase 2 — Convert SlateDocumentReference descriptors into document-card
 * BoardElements with non-overlapping grid layout. Pure helpers; the caller
 * (App) performs createElement so undo/redo and persistence stay canonical.
 */
import { BoardElement, SlateDocumentReference } from "../../types";
import { generateId } from "../../utils/canvasMath";
import { slateProviderColor } from "./SlateLibraryService";

export const SLATE_DOC_CARD_WIDTH = 300;
export const SLATE_DOC_CARD_HEIGHT = 190;
const CARD_GAP = 36;
const CARDS_PER_ROW = 3;

export interface SlateInsertRequest {
  references: SlateDocumentReference[];
  /** World-space anchor (top-left of the first card). Defaults to viewport center. */
  position?: { x: number; y: number };
  /** Optional target board — caller switches boards before inserting. */
  boardId?: string;
}

/**
 * Lay out cards in rows of CARDS_PER_ROW starting at `origin`, spacing them
 * so cards never overlap. Returns elements in insertion order.
 */
export function buildSlateDocumentElements(
  references: SlateDocumentReference[],
  origin: { x: number; y: number },
  nextZIndex: number
): BoardElement[] {
  return references
    .filter((ref) => ref && typeof ref.documentId === "string" && ref.documentId.length > 0)
    .map((ref, i) => {
      const col = i % CARDS_PER_ROW;
      const row = Math.floor(i / CARDS_PER_ROW);
      return {
        id: generateId("doc"),
        type: "document-card" as const,
        x: Math.round(origin.x + col * (SLATE_DOC_CARD_WIDTH + CARD_GAP)),
        y: Math.round(origin.y + row * (SLATE_DOC_CARD_HEIGHT + CARD_GAP)),
        width: ref.provider === "notebook" ? 360 : SLATE_DOC_CARD_WIDTH,
        height: ref.provider === "notebook" ? 300 : SLATE_DOC_CARD_HEIGHT,
        ...(ref.provider === "notebook" ? { documentDisplayMode: "preview" as const } : {}),
        title: ref.title || "Untitled document",
        content: ref.path || "",
        zIndex: nextZIndex + i,
        strokeColor: slateProviderColor(ref.provider),
        documentId: ref.documentId,
        slateDocument: { ...ref },
      } satisfies BoardElement;
    });
}
