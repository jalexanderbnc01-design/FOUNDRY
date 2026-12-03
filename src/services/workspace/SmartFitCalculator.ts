/**
 * Foundry Intelligent Spatial Workspace — SmartFitCalculator
 * Seven deterministic camera-fitting modes that account for the 3D perspective
 * transform, fixed chrome (nav/toolbar/statusbar), minimum readable zoom, and
 * floating window positions.  Uses the CanvasBridgeAdapter's setViewport to
 * update the canvas without touching React state directly.
 */
import { BoardElement, Viewport } from "../../types";
import type { CanvasBridgeAdapter } from "../canvas/CanvasIntelligenceService";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { windowManager } from "../WindowManager";

export type FitMode =
  | "fit_all"
  | "fit_selection"
  | "fit_windows"
  | "fit_content"
  | "fit_active"
  | "smart_fit"
  | "restore_previous";

export const FIT_MODE_LABELS: Record<FitMode, string> = {
  fit_all: "Fit All",
  fit_selection: "Fit Selection",
  fit_windows: "Fit Windows",
  fit_content: "Fit Content",
  fit_active: "Fit Active",
  smart_fit: "Smart Fit",
  restore_previous: "Restore Previous View",
};

// Reserved screen space (pixels)
const TOP_INSET = 48;    // navigation bar
const LEFT_INSET = 56;   // toolbar rail
const BOTTOM_INSET = 56; // status bar + margin
const FIT_PADDING = 48;  // inner padding around fitted content
const MIN_ZOOM = 0.08;
const MAX_ZOOM = 2.0;
const MIN_READABLE_ZOOM = 0.15; // text becomes unreadable below this

class SmartFitCalculatorService {
  private previousViewport: Viewport | null = null;

  private getUsableArea() {
    const vw = typeof window !== "undefined" ? Math.max(640, window.innerWidth) : 1440;
    const vh = typeof window !== "undefined" ? Math.max(480, window.innerHeight) : 900;
    return {
      x: LEFT_INSET,
      y: TOP_INSET,
      width: vw - LEFT_INSET,
      height: vh - TOP_INSET - BOTTOM_INSET,
      vw,
      vh,
    };
  }

  private calcViewportForBounds(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    padding = FIT_PADDING
  ): Viewport {
    const area = this.getUsableArea();
    const contentW = maxX - minX;
    const contentH = maxY - minY;

    if (contentW <= 0 || contentH <= 0) {
      return { x: area.x + area.width / 2, y: area.y + area.height / 2, zoom: 1 };
    }

    const availW = Math.max(1, area.width - padding * 2);
    const availH = Math.max(1, area.height - padding * 2);
    const rawZoom = Math.min(availW / contentW, availH / contentH);
    const zoom = Math.max(MIN_READABLE_ZOOM, Math.min(MAX_ZOOM, rawZoom));

    // Center the content in the usable area
    const centerX = area.x + area.width / 2;
    const centerY = area.y + area.height / 2;
    const contentCX = (minX + contentW / 2) * zoom;
    const contentCY = (minY + contentH / 2) * zoom;
    const x = centerX - contentCX;
    const y = centerY - contentCY;

    return {
      x: Math.round(x),
      y: Math.round(y),
      zoom: Math.round(zoom * 1000) / 1000,
    };
  }

  private getCanvasBounds(elements: BoardElement[], is3D: boolean) {
    if (elements.length === 0) return null;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    for (const e of elements) {
      const x = e.x ?? 0;
      const y = e.y ?? 0;
      const w = Math.max(1, e.width ?? 220);
      const h = Math.max(1, e.height ?? 160);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w);
      maxY = Math.max(maxY, y + h);
    }

    if (is3D && typeof document !== "undefined") {
      // Conservative vertical expansion to account for perspective foreshortening.
      // With pitch ≈ 24° the top of the canvas tilts away; content spans more screen height.
      const pitch = parseFloat(
        document.documentElement.style.getPropertyValue("--foundry-tilt-pitch") || "24"
      );
      const sinP = Math.abs(Math.sin((pitch * Math.PI) / 180));
      // Add ~25% extra vertical range as a safety margin
      const extra = (maxY - minY) * sinP * 0.25;
      maxY += extra;
    }

    return { minX, minY, maxX, maxY };
  }

  private bringWindowsIntoView() {
    const area = this.getUsableArea();
    const windows = windowManager.getWindows().filter((w) => w.visible && w.state !== "minimized");
    for (const win of windows) {
      const needsMove =
        win.position.x < LEFT_INSET ||
        win.position.y < TOP_INSET ||
        win.position.x + win.size.width > area.vw ||
        win.position.y + win.size.height > area.vh - BOTTOM_INSET;

      if (needsMove) {
        const x = Math.max(LEFT_INSET, Math.min(win.position.x, area.vw - win.size.width));
        const y = Math.max(TOP_INSET, Math.min(win.position.y, area.vh - BOTTOM_INSET - win.size.height));
        windowManager.arrangeWindow(win.windowId, { x, y }, win.size);
      }
    }
  }

  private getFocusedWindow() {
    const wins = windowManager.getWindows().filter((w) => w.visible && w.focused);
    return wins[0] ?? null;
  }

  private async computeFit(mode: FitMode, adapter: CanvasBridgeAdapter): Promise<Viewport | null> {
    const elements = adapter.getElements().filter((e) => e.type !== "connector");
    const selectedIds = adapter.getSelectedIds();
    const is3D = adapter.getPerspectiveMode?.() === "3d";

    switch (mode) {
      case "fit_content":
      case "fit_all": {
        const bounds = this.getCanvasBounds(elements, is3D);
        if (!bounds) return null;
        return this.calcViewportForBounds(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
      }

      case "fit_selection": {
        const selected = elements.filter((e) => selectedIds.includes(e.id));
        if (selected.length === 0) return this.computeFit("fit_content", adapter);
        const bounds = this.getCanvasBounds(selected, is3D);
        if (!bounds) return null;
        // Use tighter padding for selection fit
        return this.calcViewportForBounds(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, 24);
      }

      case "fit_windows": {
        this.bringWindowsIntoView();
        return null; // viewport is unchanged; windows moved into view
      }

      case "fit_active": {
        const focused = this.getFocusedWindow();
        if (focused) {
          const vp = adapter.getViewport();
          // Convert window screen position to canvas space to find nearby elements
          const winCanvasX = (focused.position.x - vp.x) / vp.zoom;
          const winCanvasY = (focused.position.y - vp.y) / vp.zoom;
          const nearby = elements.filter((e) => {
            const ex = e.x ?? 0;
            const ey = e.y ?? 0;
            const ew = e.width ?? 220;
            const eh = e.height ?? 160;
            // Within roughly half the viewport of the focused window's canvas projection
            const dist = 1000 / vp.zoom;
            return (
              ex + ew > winCanvasX - dist &&
              ex < winCanvasX + dist &&
              ey + eh > winCanvasY - dist &&
              ey < winCanvasY + dist
            );
          });
          if (nearby.length > 0) {
            const bounds = this.getCanvasBounds(nearby, is3D);
            if (bounds) return this.calcViewportForBounds(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
          }
        }
        return this.computeFit("fit_content", adapter);
      }

      case "smart_fit": {
        if (selectedIds.length > 0) return this.computeFit("fit_selection", adapter);
        const focused = this.getFocusedWindow();
        if (focused) return this.computeFit("fit_active", adapter);
        return this.computeFit("fit_content", adapter);
      }

      default:
        return null;
    }
  }

  async fit(mode: FitMode): Promise<void> {
    const adapter = canvasIntelligenceService.getAdapter();
    if (!adapter) return;

    if (mode === "restore_previous") {
      if (this.previousViewport) {
        const temp = { ...adapter.getViewport() };
        adapter.setViewport({ ...this.previousViewport });
        this.previousViewport = temp;
      }
      return;
    }

    this.previousViewport = { ...adapter.getViewport() };
    const viewport = await this.computeFit(mode, adapter);
    if (viewport) {
      adapter.setViewport(viewport);
    }
  }

  hasPreviousView(): boolean {
    return this.previousViewport !== null;
  }
}

export const smartFitCalculator = new SmartFitCalculatorService();
