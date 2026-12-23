/**
 * Foundry Intelligent Spatial Workspace — WorkspaceLayoutTransaction
 * Joint undo/redo for AI Arrange operations: captures and restores canvas element
 * positions, window positions/sizes, and camera viewport in one atomic step.
 * Operates independently of the canvas-only undoManager — existing Ctrl+Z canvas
 * operations are unaffected; workspace undo/redo surfaces in the AI Arrange UI.
 */
import { BoardElement, Viewport } from "../../types";
import type { WindowRuntimeState } from "../WindowManager";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { windowManager } from "../WindowManager";

export interface WindowArrangementState {
  windowId: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  state: WindowRuntimeState;
  zIndex: number;
}

export interface ElementArrangementState {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkspaceSnapshot {
  id: string;
  capturedAt: number;
  label: string;
  viewport: Viewport;
  windows: WindowArrangementState[];
  elementPositions: ElementArrangementState[];
}

class WorkspaceLayoutTransactionService {
  private undoStack: WorkspaceSnapshot[] = [];
  private redoStack: WorkspaceSnapshot[] = [];
  private readonly maxHistory = 20;
  private listeners: Set<() => void> = new Set();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {}
    });
  }

  captureSnapshot(label = "workspace"): WorkspaceSnapshot {
    const adapter = canvasIntelligenceService.getAdapter();
    const elements = adapter?.getElements() ?? [];
    const viewport = adapter?.getViewport() ?? { x: 0, y: 0, zoom: 1 };
    const windows = windowManager.getWindows();

    return {
      id: `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      capturedAt: Date.now(),
      label,
      viewport: { ...viewport },
      windows: windows.map((w) => ({
        windowId: w.windowId,
        position: { ...w.position },
        size: { ...w.size },
        state: w.state,
        zIndex: w.zIndex,
      })),
      elementPositions: elements
        .filter((e) => e.type !== "connector")
        .map((e) => ({
          id: e.id,
          x: e.x ?? 0,
          y: e.y ?? 0,
          width: e.width ?? 220,
          height: e.height ?? 160,
        })),
    };
  }

  beginTransaction(label: string): WorkspaceSnapshot {
    const before = this.captureSnapshot(label);
    this.undoStack.push(before);
    if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
    this.redoStack = [];
    this.notify();
    return before;
  }

  async restoreSnapshot(snapshot: WorkspaceSnapshot): Promise<void> {
    const adapter = canvasIntelligenceService.getAdapter();

    if (adapter && snapshot.viewport) {
      adapter.setViewport({ ...snapshot.viewport });
    }

    if (adapter && snapshot.elementPositions.length > 0) {
      const currentElements = adapter.getElements();
      const idToSaved = new Map(snapshot.elementPositions.map((e) => [e.id, e]));
      const updates: BoardElement[] = [];
      for (const el of currentElements) {
        const saved = idToSaved.get(el.id);
        if (
          saved &&
          (el.x !== saved.x ||
            el.y !== saved.y ||
            el.width !== saved.width ||
            el.height !== saved.height)
        ) {
          updates.push({
            ...el,
            x: saved.x,
            y: saved.y,
            width: saved.width,
            height: saved.height,
          });
        }
      }
      if (updates.length > 0) {
        adapter.batchUpdateElements(updates, false);
      }
    }

    for (const ws of snapshot.windows) {
      windowManager.arrangeWindow(ws.windowId, ws.position, ws.size);
    }
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  async undo(): Promise<boolean> {
    if (!this.canUndo()) return false;
    const before = this.undoStack.pop()!;
    const current = this.captureSnapshot("redo");
    this.redoStack.push(current);
    this.notify();
    await this.restoreSnapshot(before);
    return true;
  }

  async redo(): Promise<boolean> {
    if (!this.canRedo()) return false;
    const after = this.redoStack.pop()!;
    const current = this.captureSnapshot("undo");
    this.undoStack.push(current);
    this.notify();
    await this.restoreSnapshot(after);
    return true;
  }

  getUndoLabel(): string | null {
    return this.undoStack.length > 0
      ? this.undoStack[this.undoStack.length - 1].label
      : null;
  }

  getRedoLabel(): string | null {
    return this.redoStack.length > 0
      ? this.redoStack[this.redoStack.length - 1].label
      : null;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
    this.notify();
  }
}

export const workspaceLayoutTransaction = new WorkspaceLayoutTransactionService();
