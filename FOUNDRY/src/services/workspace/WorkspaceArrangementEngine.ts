/**
 * Foundry Intelligent Spatial Workspace — WorkspaceArrangementEngine
 * Thin coordination layer that positions application windows (via WindowManager)
 * and canvas objects (via CanvasIntelligenceService + LayoutEngine) together
 * across 8 arrangement modes and 3 scopes without replacing existing engines.
 *
 * All arrangement ops record a WorkspaceLayoutTransaction before mutating state
 * so the full workspace (windows + canvas + viewport) can be undone in one step.
 */
import { BoardElement, Viewport } from "../../types";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { windowManager, FoundryWindow } from "../WindowManager";
import { layoutEngine } from "../canvas/LayoutEngine";
import { spatialContextManager } from "../canvas/SpatialContextManager";
import { workspaceLayoutTransaction } from "./WorkspaceLayoutTransaction";
import { smartFitCalculator } from "./SmartFitCalculator";

export type ArrangementMode =
  | "auto"
  | "focus"
  | "classroom"
  | "research"
  | "presentation"
  | "balanced"
  | "spatial"
  | "custom";

export type ArrangementScope = "canvas_only" | "windows_only" | "workspace";

export const ARRANGEMENT_MODE_LABELS: Record<ArrangementMode, string> = {
  auto: "Auto",
  focus: "Focus",
  classroom: "Classroom",
  research: "Research",
  presentation: "Presentation",
  balanced: "Balanced",
  spatial: "Spatial",
  custom: "Custom",
};

export const ARRANGEMENT_MODE_DESCRIPTIONS: Record<ArrangementMode, string> = {
  auto: "Analyze workspace and pick the best layout",
  focus: "Expand active window, move others aside",
  classroom: "Education controller prominent, learning content alongside",
  research: "Wide canvas, reference windows on the right",
  presentation: "Clean canvas center, windows minimized",
  balanced: "Even grid distribution with no overlaps",
  spatial: "Distribute windows by depth in 3D space",
  custom: "Describe the arrangement you want",
};

export const ARRANGEMENT_SCOPE_LABELS: Record<ArrangementScope, string> = {
  canvas_only: "Canvas Objects",
  windows_only: "App Windows",
  workspace: "Entire Workspace",
};

export interface WindowPlacement {
  windowId: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
}

export interface ArrangementResult {
  mode: ArrangementMode;
  scope: ArrangementScope;
  windowPlacements: WindowPlacement[];
  skippedLocked: string[];
  viewportApplied: boolean;
  summary: string;
  computeMs: number;
}

export interface SavedArrangement {
  id: string;
  name: string;
  savedAt: number;
  snapshot: ReturnType<typeof workspaceLayoutTransaction.captureSnapshot>;
}

const SAVED_ARRANGEMENTS_KEY = "foundry:saved_arrangements";
const TOP_INSET = 48;
const LEFT_INSET = 56;
const BOTTOM_INSET = 56;
const WIN_MIN_W = 320;
const WIN_MIN_H = 240;
const GAP = 10;

class WorkspaceArrangementEngineService {
  private getUsableArea() {
    const vw = typeof window !== "undefined" ? Math.max(640, window.innerWidth) : 1440;
    const vh = typeof window !== "undefined" ? Math.max(480, window.innerHeight) : 900;
    return {
      x: LEFT_INSET + GAP,
      y: TOP_INSET + GAP,
      width: vw - LEFT_INSET - GAP * 2,
      height: vh - TOP_INSET - BOTTOM_INSET - GAP * 2,
      vw,
      vh,
    };
  }

  private visibleFloatingWindows(): FoundryWindow[] {
    return windowManager
      .getWindows()
      .filter(
        (w) =>
          w.visible &&
          w.state !== "hidden" &&
          w.displayMode === "floating" &&
          !w.metadata?.["locked"]
      );
  }

  private detectWindowAppRole(win: FoundryWindow): string {
    const id = win.windowId.toLowerCase();
    if (id.includes("education") || id.includes("teacher")) return "teacher";
    if (id.includes("youtube") || id.includes("video")) return "video";
    if (id.includes("sticky") || id.includes("note")) return "notes";
    if (id.includes("ai") || id.includes("chat")) return "ai";
    if (id.includes("graph") || id.includes("science")) return "science";
    if (id.includes("library") || id.includes("app-lib")) return "library";
    return "general";
  }

  // ─── Balanced ───────────────────────────────────────────────────────────────
  private computeBalanced(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      const cols = Math.max(1, Math.ceil(Math.sqrt(windows.length)));
      const rows = Math.ceil(windows.length / cols);
      const cellW = Math.floor(area.width / cols);
      const cellH = Math.floor(area.height / rows);

      windows.forEach((win, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const w = Math.max(WIN_MIN_W, cellW - GAP * 2);
        const h = Math.max(WIN_MIN_H, cellH - GAP * 2);
        placements.push({
          windowId: win.windowId,
          position: {
            x: Math.round(area.x + col * cellW + GAP),
            y: Math.round(area.y + row * cellH + GAP),
          },
          size: { width: Math.round(w), height: Math.round(h) },
        });
      });
    }

    return {
      mode: "balanced",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: false,
      summary: `Balanced: ${cols(windows.length)} cols × ${Math.ceil(windows.length / cols(windows.length))} rows`,
      computeMs: performance.now() - t0,
    };
  }

  // ─── Focus ──────────────────────────────────────────────────────────────────
  private computeFocus(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      // Find focused window; fall back to highest zIndex
      const focused =
        windows.find((w) => w.focused) ??
        windows.reduce((a, b) => (a.zIndex > b.zIndex ? a : b));

      const focusW = Math.min(Math.round(area.width * 0.6), 900);
      const focusH = Math.min(Math.round(area.height * 0.85), 760);
      const focusX = Math.round(area.x + (area.width - focusW) / 2);
      const focusY = Math.round(area.y + (area.height - focusH) / 2);

      placements.push({
        windowId: focused.windowId,
        position: { x: focusX, y: focusY },
        size: { width: focusW, height: focusH },
      });

      // Other windows: compact strip on the right edge
      const others = windows.filter((w) => w.windowId !== focused.windowId);
      const stripW = Math.min(260, Math.round(area.width * 0.22));
      const stripX = area.x + area.width - stripW;
      const slotH = Math.min(180, Math.floor(area.height / Math.max(1, others.length)));

      others.forEach((win, idx) => {
        placements.push({
          windowId: win.windowId,
          position: { x: stripX, y: Math.round(area.y + idx * (slotH + GAP)) },
          size: { width: stripW - GAP, height: Math.max(WIN_MIN_H, slotH - GAP) },
        });
      });
    }

    return {
      mode: "focus",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: false,
      summary: "Focus: active window prominent, others on right strip",
      computeMs: performance.now() - t0,
    };
  }

  // ─── Classroom ──────────────────────────────────────────────────────────────
  private computeClassroom(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      const teacherWin = windows.find((w) => this.detectWindowAppRole(w) === "teacher");
      const others = windows.filter((w) => w !== teacherWin);

      // Teacher: tall left column
      const teacherW = Math.min(360, Math.round(area.width * 0.3));
      if (teacherWin) {
        placements.push({
          windowId: teacherWin.windowId,
          position: { x: area.x, y: area.y },
          size: { width: teacherW, height: area.height },
        });
      }

      // Others: right area, stacked vertically in up to 2 columns
      const rightX = area.x + (teacherWin ? teacherW + GAP : 0);
      const rightW = area.width - (teacherWin ? teacherW + GAP : 0);
      const cols2 = others.length > 3 ? 2 : 1;
      const colW = Math.floor((rightW - GAP * (cols2 - 1)) / cols2);
      const rows = Math.ceil(others.length / cols2);
      const rowH = Math.floor(area.height / Math.max(1, rows));

      others.forEach((win, idx) => {
        const col = idx % cols2;
        const row = Math.floor(idx / cols2);
        placements.push({
          windowId: win.windowId,
          position: {
            x: Math.round(rightX + col * (colW + GAP)),
            y: Math.round(area.y + row * (rowH + GAP)),
          },
          size: {
            width: Math.max(WIN_MIN_W, colW),
            height: Math.max(WIN_MIN_H, rowH - GAP),
          },
        });
      });
    }

    return {
      mode: "classroom",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: false,
      summary: "Classroom: teacher left, learning content right",
      computeMs: performance.now() - t0,
    };
  }

  // ─── Research ───────────────────────────────────────────────────────────────
  private computeResearch(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      // Right sidebar: stack windows
      const sideW = Math.min(320, Math.round(area.width * 0.28));
      const sideX = area.x + area.width - sideW;
      const slotH = Math.floor(area.height / Math.max(1, windows.length));

      windows.forEach((win, idx) => {
        placements.push({
          windowId: win.windowId,
          position: { x: sideX, y: Math.round(area.y + idx * (slotH + GAP)) },
          size: {
            width: sideW,
            height: Math.max(WIN_MIN_H, slotH - GAP),
          },
        });
      });

      // Fit canvas to left portion (60% of screen minus sidebar)
      const leftW = area.width - sideW - GAP * 2;
      const adapter = canvasIntelligenceService.getAdapter();
      if (scope !== "windows_only" && adapter) {
        const elements = adapter.getElements().filter((e) => e.type !== "connector");
        if (elements.length > 0) {
          const bounds = spatialContextManager.getSelectionBounds(elements);
          if (bounds) {
            const zoom = Math.min(0.9, leftW / (bounds.width + 96));
            adapter.setViewport({
              x: area.x + leftW / 2 - (bounds.x + bounds.width / 2) * zoom,
              y: area.y + area.height / 2 - (bounds.y + bounds.height / 2) * zoom,
              zoom: Math.max(0.1, zoom),
            });
          }
        }
      }
    }

    return {
      mode: "research",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: scope !== "windows_only",
      summary: "Research: canvas left 70%, reference windows right sidebar",
      computeMs: performance.now() - t0,
    };
  }

  // ─── Presentation ───────────────────────────────────────────────────────────
  private computePresentation(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      // Compact bar along bottom
      const barH = Math.max(WIN_MIN_H, 180);
      const barY = area.y + area.height - barH;
      const slotW = Math.floor((area.width - GAP) / Math.max(1, windows.length)) - GAP;

      windows.forEach((win, idx) => {
        placements.push({
          windowId: win.windowId,
          position: {
            x: Math.round(area.x + idx * (slotW + GAP)),
            y: Math.round(barY),
          },
          size: { width: Math.max(WIN_MIN_W, slotW), height: barH },
        });
      });
    }

    // Fit canvas to full available area above the bar
    const adapter = canvasIntelligenceService.getAdapter();
    if (scope !== "windows_only" && adapter) {
      void smartFitCalculator.fit("fit_content");
    }

    return {
      mode: "presentation",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: scope !== "windows_only",
      summary: "Presentation: canvas maximized, windows in bottom strip",
      computeMs: performance.now() - t0,
    };
  }

  // ─── Spatial ────────────────────────────────────────────────────────────────
  private computeSpatial(scope: ArrangementScope): ArrangementResult {
    const t0 = performance.now();
    const area = this.getUsableArea();
    const windows = this.visibleFloatingWindows();
    const placements: WindowPlacement[] = [];

    if (scope !== "canvas_only" && windows.length > 0) {
      // Distribute in a diagonal cascade (depth-layer visual)
      const stepX = 40;
      const stepY = 36;
      const baseW = Math.min(520, Math.round(area.width * 0.45));
      const baseH = Math.min(400, Math.round(area.height * 0.55));
      const startX = Math.round(area.x + (area.width - baseW) / 2 - (windows.length - 1) * stepX / 2);
      const startY = Math.round(area.y + (area.height - baseH) / 2 - (windows.length - 1) * stepY / 2);

      windows.forEach((win, idx) => {
        placements.push({
          windowId: win.windowId,
          position: { x: startX + idx * stepX, y: startY + idx * stepY },
          size: { width: baseW, height: baseH },
        });
      });
    }

    return {
      mode: "spatial",
      scope,
      windowPlacements: placements,
      skippedLocked: [],
      viewportApplied: false,
      summary: "Spatial: diagonal cascade for depth perception",
      computeMs: performance.now() - t0,
    };
  }

  // ─── Auto ───────────────────────────────────────────────────────────────────
  private computeAuto(scope: ArrangementScope): ArrangementResult {
    const windows = this.visibleFloatingWindows();
    const hasTeacher = windows.some((w) => this.detectWindowAppRole(w) === "teacher");
    const hasVideo = windows.some((w) => this.detectWindowAppRole(w) === "video");
    const adapter = canvasIntelligenceService.getAdapter();
    const elements = adapter?.getElements() ?? [];
    const hasDocuments = elements.some(
      (e) => e.type === "document-card" || e.type === "html"
    );

    // Pick best mode heuristically
    if (hasTeacher && windows.length >= 2) return this.computeClassroom(scope);
    if (hasDocuments) return this.computeResearch(scope);
    if (hasVideo) return this.computeFocus(scope);
    if (windows.length === 1) return this.computeFocus(scope);
    return this.computeBalanced(scope);
  }

  // ─── Custom (placeholder, AI-driven) ────────────────────────────────────────
  private computeCustom(scope: ArrangementScope, intent = ""): ArrangementResult {
    // Falls back to balanced; WorkspaceToolRegistrations.ts wires Ollama intent
    // parsing before calling arrange() so actual AI suggestions are pre-resolved.
    const result = this.computeBalanced(scope);
    return {
      ...result,
      mode: "custom",
      summary: intent ? `Custom: "${intent}" → balanced fallback` : "Custom: balanced fallback",
    };
  }

  // ─── Core arrange ────────────────────────────────────────────────────────────
  private computeArrangement(
    mode: ArrangementMode,
    scope: ArrangementScope,
    intent?: string
  ): ArrangementResult {
    switch (mode) {
      case "auto":
        return this.computeAuto(scope);
      case "focus":
        return this.computeFocus(scope);
      case "classroom":
        return this.computeClassroom(scope);
      case "research":
        return this.computeResearch(scope);
      case "presentation":
        return this.computePresentation(scope);
      case "balanced":
        return this.computeBalanced(scope);
      case "spatial":
        return this.computeSpatial(scope);
      case "custom":
        return this.computeCustom(scope, intent);
    }
  }

  private applyArrangement(result: ArrangementResult): void {
    if (result.scope !== "canvas_only") {
      for (const p of result.windowPlacements) {
        windowManager.arrangeWindow(p.windowId, p.position, p.size);
      }
    }
  }

  async arrange(
    mode: ArrangementMode,
    scope: ArrangementScope,
    intent?: string
  ): Promise<ArrangementResult> {
    workspaceLayoutTransaction.beginTransaction(`arrange:${mode}`);
    try {
      const result = this.computeArrangement(mode, scope, intent);
      this.applyArrangement(result);
      return result;
    } catch (err) {
      await workspaceLayoutTransaction.undo();
      throw err;
    }
  }

  /**
   * Tidy canvas objects into a grid. Uses the current selection (all unlocked objects when nothing
   * is selected). Every object keeps its own size; grouped objects move together as one unit.
   * Recorded as one workspace transaction so the ARRANGE undo button reverts it.
   */
  gridArrangeSelected(): { moved: number; cols: number; rows: number; usedSelection: boolean } {
    const adapter = canvasIntelligenceService.getAdapter();
    if (!adapter) return { moved: 0, cols: 0, rows: 0, usedSelection: false };
    const all = adapter.getElements();
    const selectedIds = new Set(adapter.getSelectedIds());
    const usedSelection = selectedIds.size > 0;
    const pool = all.filter(
      (e) => e.type !== "connector" && !e.locked && (!usedSelection || selectedIds.has(e.id))
    );
    if (pool.length < 2) return { moved: 0, cols: 0, rows: 0, usedSelection };

    // Units: a group moves as one block, everything else on its own.
    const unitMap = new Map<string, BoardElement[]>();
    for (const el of pool) {
      const key = el.groupId ? `g:${el.groupId}` : `e:${el.id}`;
      const list = unitMap.get(key);
      if (list) list.push(el);
      else unitMap.set(key, [el]);
    }
    const units = Array.from(unitMap.values()).map((members) => {
      const b = spatialContextManager.getSelectionBounds(members)!;
      return { members, x: b.x, y: b.y, w: b.width, h: b.height };
    });

    const origin = {
      x: Math.min(...units.map((u) => u.x)),
      y: Math.min(...units.map((u) => u.y)),
    };
    const avgH = units.reduce((a, u) => a + u.h, 0) / units.length;
    // Reading order: bands of similar height first, then left to right.
    units.sort((a, b) => {
      const band = Math.abs(a.y - b.y) < avgH * 0.5 ? 0 : a.y - b.y;
      return band !== 0 ? band : a.x - b.x;
    });

    const cols = Math.max(1, Math.ceil(Math.sqrt(units.length)));
    const rows = Math.ceil(units.length / cols);
    const colW = new Array<number>(cols).fill(0);
    const rowH = new Array<number>(rows).fill(0);
    units.forEach((u, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      colW[c] = Math.max(colW[c], u.w);
      rowH[r] = Math.max(rowH[r], u.h);
    });
    const CANVAS_GAP = 48;
    const colX: number[] = [];
    const rowY: number[] = [];
    let cx = origin.x;
    colW.forEach((w) => { colX.push(cx); cx += w + CANVAS_GAP; });
    let cy = origin.y;
    rowH.forEach((h) => { rowY.push(cy); cy += h + CANVAS_GAP; });

    workspaceLayoutTransaction.beginTransaction("arrange:grid");
    const updated: BoardElement[] = [];
    units.forEach((u, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      // Centre each object inside its cell so mixed sizes still look tidy.
      const targetX = colX[c] + (colW[c] - u.w) / 2;
      const targetY = rowY[r] + (rowH[r] - u.h) / 2;
      const dx = Math.round(targetX - u.x);
      const dy = Math.round(targetY - u.y);
      if (dx === 0 && dy === 0) return;
      for (const m of u.members) updated.push({ ...m, x: m.x + dx, y: m.y + dy });
    });
    if (updated.length) adapter.batchUpdateElements(updated, true);
    return { moved: updated.length, cols, rows, usedSelection };
  }

  preview(mode: ArrangementMode, scope: ArrangementScope, intent?: string): ArrangementResult {
    return this.computeArrangement(mode, scope, intent);
  }

  // ─── Saved arrangements ──────────────────────────────────────────────────────
  saveCurrentArrangement(name: string): SavedArrangement {
    const snap = workspaceLayoutTransaction.captureSnapshot(name);
    const entry: SavedArrangement = {
      id: snap.id,
      name,
      savedAt: Date.now(),
      snapshot: snap,
    };
    const saved = this.loadSavedArrangements();
    saved.push(entry);
    // Keep only 10 most recent
    const trimmed = saved.slice(-10);
    try {
      localStorage.setItem(SAVED_ARRANGEMENTS_KEY, JSON.stringify(trimmed));
    } catch {}
    return entry;
  }

  loadSavedArrangements(): SavedArrangement[] {
    try {
      const raw = localStorage.getItem(SAVED_ARRANGEMENTS_KEY);
      return raw ? (JSON.parse(raw) as SavedArrangement[]) : [];
    } catch {
      return [];
    }
  }

  async restoreSavedArrangement(id: string): Promise<boolean> {
    const saved = this.loadSavedArrangements();
    const entry = saved.find((s) => s.id === id);
    if (!entry) return false;
    workspaceLayoutTransaction.beginTransaction(`restore:${entry.name}`);
    await workspaceLayoutTransaction.restoreSnapshot(entry.snapshot);
    return true;
  }
}

function cols(n: number) {
  return Math.max(1, Math.ceil(Math.sqrt(n)));
}

export const workspaceArrangementEngine = new WorkspaceArrangementEngineService();
