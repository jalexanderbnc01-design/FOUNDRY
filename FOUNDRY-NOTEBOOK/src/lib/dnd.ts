import type { BlockType } from "@/lib/blocks";

export type DragPayload =
  | { source: "bay"; blockType: BlockType }
  | { source: "editor"; blockId: string; sourceColumnId: string }
  | { source: "kb-file"; fileId: string }
  | { source: "kb-folder"; folderId: string }
  | { source: "highlight"; highlightId: string };

let currentDrag: DragPayload | null = null;
const listeners = new Set<(drag: DragPayload | null) => void>();

export function setActiveDrag(payload: DragPayload | null) {
  currentDrag = payload;
  for (const fn of listeners) {
    fn(payload);
  }
}

export function getActiveDrag(): DragPayload | null {
  return currentDrag;
}

export function subscribeActiveDrag(fn: (drag: DragPayload | null) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
