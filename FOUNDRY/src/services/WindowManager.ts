/**
 * Foundry Unified Window Manager (Phase 03)
 * Coordinates viewport-level floating windows, parent-child companion relationships,
 * z-index layering, viewport clamping, and layout persistence without duplicating controller handlers.
 */
import { eventBus, FOUNDRY_EVENTS } from "./EventBus";
import { persistenceManager, STORAGE_KEYS } from "./PersistenceManager";
import { sharedContextManager } from "./SharedContextManager";
import { settingsManager } from "./SettingsManager";
import { FOUNDRY_Z_LAYERS } from "../theme";
import {
  getFixedInterfaceInsets,
  getFloatingPanelObstacles,
  getInterfaceInsets,
  getWorkspaceRect,
  type LayoutBounds,
} from "../utils/layout";

export type WindowDisplayMode =
  | "controller"
  | "floating"
  | "companion"
  | "canvas_object"
  | "docked"
  | "embedded";

export type WindowRuntimeState =
  | "normal"
  | "minimized"
  | "expanded"
  | "docked"
  | "hidden";

export type DockPosition = "left" | "right" | "top" | "bottom" | null;

export interface FoundryWindow {
  windowId: string;
  appId: string;
  title: string;
  parentWindowId: string | null;
  displayMode: WindowDisplayMode;
  position: { x: number; y: number };
  size: { width: number; height: number };
  state: WindowRuntimeState;
  visible: boolean;
  focused: boolean;
  zIndex: number;
  resizable: boolean;
  draggable: boolean;
  dockPosition?: DockPosition;
  normalBounds?: { x: number; y: number; width: number; height: number } | null;
  wasVisibleBeforeParentMinimize?: boolean;
  metadata?: Record<string, any>;
}

export interface WindowRegistrationConfig {
  windowId: string;
  appId: string;
  title?: string;
  parentWindowId?: string | null;
  displayMode?: WindowDisplayMode;
  position?: { x: number; y: number };
  size?: { width: number; height: number };
  state?: WindowRuntimeState;
  visible?: boolean;
  focused?: boolean;
  zIndex?: number;
  resizable?: boolean;
  draggable?: boolean;
  dockPosition?: DockPosition;
  metadata?: Record<string, any>;
}

export interface WindowAdapterHooks {
  onShow?: () => void;
  onHide?: () => void;
  onFocus?: (zIndex: number) => void;
  onMove?: (position: { x: number; y: number }) => void;
  onResize?: (size: { width: number; height: number }) => void;
  onMinimize?: () => void;
  onRestore?: () => void;
  onExpand?: () => void;
  onResetLayout?: () => void;
  onClose?: () => void;
}

// UI-STD-001 Phase 7: exported so workspace layout presets can reuse the
// exact same snapshot shape as the built-in window layout persistence.
export interface PersistedLayoutSnapshot {
  version: 1;
  savedAt: number;
  openApplicationIds: string[];
  windows: Record<
    string,
    {
      position: { x: number; y: number };
      size: { width: number; height: number };
      state: WindowRuntimeState;
      visible: boolean;
      dockPosition?: DockPosition;
      normalBounds?: { x: number; y: number; width: number; height: number } | null;
      autoPlacement?: boolean;
    }
  >;
}

// Legacy alias kept for compatibility
export interface FloatingWindow {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
  componentKey: string;
  state?: Record<string, any>;
}

class WindowManagerService {
  private windows: Map<string, FoundryWindow> = new Map();
  private adapters: Map<string, WindowAdapterHooks> = new Map();
  private listeners: Set<() => void> = new Set();
  private topZIndex: number = FOUNDRY_Z_LAYERS.floatingWorkspaceMin;
  private resizeListenerAttached = false;
  private saveTimer: number | null = null;
  private initialized = false;

  constructor() {
    this.attachViewportResizeListener();
  }

  private attachViewportResizeListener() {
    if (this.resizeListenerAttached || typeof window === "undefined") return;
    this.resizeListenerAttached = true;
    window.addEventListener("resize", this.handleViewportResize);
  }

  private handleViewportResize = () => {
    let changed = false;
    this.windows.forEach((win) => {
      if (win.displayMode === "companion" || !win.visible) return;
      const clamped = this.clampToViewport(win.position, win.size, win.state === "minimized");
      if (
        clamped.position.x !== win.position.x ||
        clamped.position.y !== win.position.y ||
        clamped.size.width !== win.size.width ||
        clamped.size.height !== win.size.height
      ) {
        win.position = clamped.position;
        win.size = clamped.size;
        changed = true;
      }
    });
    if (changed) {
      this.notify();
      this.scheduleSave();
    }
    this.refreshAutoPlacement();
  };

  private clampToViewport(
    pos: { x: number; y: number },
    size: { width: number; height: number },
    minimized: boolean = false
  ): { position: { x: number; y: number }; size: { width: number; height: number } } {
    // Keep manual windows inside the fixed chrome (header, left rail and bottom
    // status bar), but do not use open panels as hard insets: users may still
    // deliberately overlap floating windows. Automatic placement handles those
    // obstacles separately in autoPlaceWindow.
    const fixed = getFixedInterfaceInsets();
    const insets = { ...fixed, top: Math.max(48, fixed.top) };
    const ws = getWorkspaceRect(insets);
    const margin = 8;
    const availableWidth = Math.max(120, ws.width - margin * 2);
    const availableHeight = Math.max(120, ws.height - margin * 2);
    const width = Math.max(120, Math.min(size.width, availableWidth));
    const height = Math.max(120, Math.min(size.height, availableHeight));
    const activeW = minimized ? Math.min(52, width) : width;
    const activeH = minimized ? Math.min(44, height) : height;
    const minX = ws.x + margin;
    const minY = ws.y + margin;
    const maxX = Math.max(minX, ws.x + ws.width - activeW - margin);
    const maxY = Math.max(minY, ws.y + ws.height - activeH - margin);
    const x = Math.max(minX, Math.min(pos.x, maxX));
    const y = Math.max(minY, Math.min(pos.y, maxY));
    return {
      position: { x: Math.round(x), y: Math.round(y) },
      size: { width: Math.round(width), height: Math.round(height) },
    };
  }

  /**
   * Place only windows that have not been manually positioned. Saved/manual
   * layouts remain authoritative; automatic placement is re-evaluated when a
   * panel opens or the viewport changes.
   */
  private autoPlaceWindow(windowId: string): boolean {
    const win = this.windows.get(windowId);
    if (!win || win.displayMode !== "floating" || !win.visible || win.metadata?.autoPlacement !== true) {
      return false;
    }
    const clamped = this.clampToViewport(win.position, win.size, win.state === "minimized");
    const insets = getInterfaceInsets();
    const ws = getWorkspaceRect(insets);
    const margin = 12;
    const width = clamped.size.width;
    let height = clamped.size.height;
    if (ws.width <= 0 || ws.height <= 0) return false;
    // Automatic panels reserve a band below them for contextual controls and
    // the status bar. Manual resizing remains unrestricted by this policy.
    const automaticHeight = Math.min(height, Math.max(180, ws.height - 120));
    const sizeChanged = automaticHeight !== clamped.size.height;
    if (automaticHeight !== win.size.height) {
      win.size = { ...win.size, height: automaticHeight };
      this.adapters.get(windowId)?.onResize?.(win.size);
      height = automaticHeight;
    }
    const obstacles = getFloatingPanelObstacles([windowId]);
    const overlapArea = (bounds: LayoutBounds) => obstacles.reduce((total, obstacle) => {
      const overlapWidth = Math.max(0, Math.min(bounds.x + bounds.width, obstacle.x + obstacle.width) - Math.max(bounds.x, obstacle.x));
      const overlapHeight = Math.max(0, Math.min(bounds.y + bounds.height, obstacle.y + obstacle.height) - Math.max(bounds.y, obstacle.y));
      return total + overlapWidth * overlapHeight;
    }, 0);
    const current = {
      x: clamped.position.x,
      y: clamped.position.y,
      width,
      height,
    };
    const currentInside = current.x >= ws.x && current.y >= ws.y
      && current.x + current.width <= ws.x + ws.width
      && current.y + current.height <= ws.y + ws.height;
    if (currentInside && overlapArea(current) === 0) {
      const positionChanged = current.x !== win.position.x || current.y !== win.position.y;
      if (sizeChanged || positionChanged) {
        win.position = { x: current.x, y: current.y };
        this.adapters.get(windowId)?.onMove?.(win.position);
        return true;
      }
      return false;
    }
    const candidates: LayoutBounds[] = [
      { x: ws.x + ws.width - width - margin, y: ws.y + margin, width, height },
      { x: ws.x + margin, y: ws.y + margin, width, height },
      { x: ws.x + (ws.width - width) / 2, y: ws.y + margin, width, height },
      { x: ws.x + ws.width - width - margin, y: ws.y + ws.height - height - margin, width, height },
      { x: ws.x + margin, y: ws.y + ws.height - height - margin, width, height },
    ].map((candidate) => ({
      ...candidate,
      x: Math.max(ws.x + margin, Math.min(candidate.x, Math.max(ws.x + margin, ws.x + ws.width - width - margin))),
      y: Math.max(ws.y + margin, Math.min(candidate.y, Math.max(ws.y + margin, ws.y + ws.height - height - margin))),
    }));
    let best = candidates[0];
    let bestScore = overlapArea(best);
    for (const candidate of candidates.slice(1)) {
      const score = overlapArea(candidate);
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    const changed = sizeChanged || best.x !== win.position.x || best.y !== win.position.y;
    if (changed) {
      win.position = { x: Math.round(best.x), y: Math.round(best.y) };
      this.adapters.get(windowId)?.onMove?.(win.position);
    }
    return changed;
  }

  /** Re-evaluate automatic placements after fixed panels or viewport change. */
  refreshAutoPlacement(): void {
    let changed = false;
    this.windows.forEach((win) => {
      if (win.visible && win.metadata?.autoPlacement === true) {
        changed = this.autoPlaceWindow(win.windowId) || changed;
      }
    });
    if (changed) {
      this.notify();
      this.scheduleSave();
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("foundry:interface-layout-changed"));
      window.requestAnimationFrame(() => {
        window.dispatchEvent(new CustomEvent("foundry:interface-layout-changed"));
      });
    }
  }

  private isFocusing = false;

  private allocateZIndex(): number {
    this.topZIndex += 1;
    if (this.topZIndex > FOUNDRY_Z_LAYERS.floatingWorkspaceMax) {
      // Renormalize floating windows cleanly inside [floatingWorkspaceMin .. floatingWorkspaceMax]
      const ordered = Array.from(this.windows.values()).sort((a, b) => a.zIndex - b.zIndex);
      let cursor: number = FOUNDRY_Z_LAYERS.floatingWorkspaceMin;
      ordered.forEach((w) => {
        w.zIndex = cursor;
        cursor = Math.min(FOUNDRY_Z_LAYERS.floatingWorkspaceMax - 5, cursor + 1);
      });
      this.topZIndex = cursor + 1;
      ordered.forEach((w) => {
        if (w.displayMode === "controller") {
          this.adapters.get(w.windowId)?.onFocus?.(w.zIndex);
        }
      });
    }
    return this.topZIndex;
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch (err) {
        console.error("WindowManager listener error:", err);
      }
    });
  }

  private scheduleSave() {
    const remember = settingsManager.getSettings().windowManagement.rememberPositions;
    if (!remember || typeof window === "undefined") return;
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.persistLayout();
    }, 150);
  }

  persistLayout(): boolean {
    const snapshot: PersistedLayoutSnapshot = {
      version: 1,
      savedAt: Date.now(),
      openApplicationIds: Array.from(
        new Set(
          Array.from(this.windows.values())
            .filter((w) => w.visible)
            .map((w) => w.appId)
        )
      ),
      windows: {},
    };
    this.windows.forEach((win) => {
      snapshot.windows[win.windowId] = {
        position: { ...win.position },
        size: { ...win.size },
        state: win.state,
        visible: win.visible,
        dockPosition: win.dockPosition ?? null,
        normalBounds: win.normalBounds ? { ...win.normalBounds } : null,
        autoPlacement: win.metadata?.autoPlacement === true,
      };
    });
    return persistenceManager.setJson(STORAGE_KEYS.WINDOW_LAYOUT, snapshot);
  }

  getSavedLayout(): PersistedLayoutSnapshot | null {
    const saved = persistenceManager.getJson<PersistedLayoutSnapshot>(STORAGE_KEYS.WINDOW_LAYOUT);
    if (!saved || saved.version !== 1 || typeof saved.windows !== "object") return null;
    return saved;
  }

  // UI-STD-001 Phase 7 — workspace layout presets: replace the stored snapshot
  // so the next startup registration restores it through the normal path.
  replaceSavedLayout(snapshot: PersistedLayoutSnapshot): boolean {
    if (!snapshot || snapshot.version !== 1 || typeof snapshot.windows !== "object") return false;
    return persistenceManager.setJson(STORAGE_KEYS.WINDOW_LAYOUT, snapshot);
  }

  registerListener(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribe(listener: () => void): () => void {
    return this.registerListener(listener);
  }

  mount(windowId: string, hooks: WindowAdapterHooks): void {
    this.adapters.set(windowId, hooks);
    this.initialized = true;
  }

  unmount(windowId: string): void {
    this.adapters.delete(windowId);
  }

  register(config: WindowRegistrationConfig): FoundryWindow {
    this.initialized = true;
    const existing = this.windows.get(config.windowId);
    const savedLayout = settingsManager.getSettings().windowManagement.rememberPositions
      ? this.getSavedLayout()?.windows?.[config.windowId]
      : undefined;

    const basePos = config.position ?? savedLayout?.position ?? { x: 12, y: 58 };
    const baseSize = config.size ?? savedLayout?.size ?? { width: 600, height: 330 };
    const clamped =
      config.displayMode === "companion"
        ? { position: basePos, size: baseSize }
        : this.clampToViewport(basePos, baseSize, (config.state ?? savedLayout?.state) === "minimized");

    const win: FoundryWindow = existing
      ? {
          ...existing,
          ...config,
          position: clamped.position,
          size: clamped.size,
        }
      : {
          windowId: config.windowId,
          appId: config.appId,
          title: config.title || config.appId,
          parentWindowId: config.parentWindowId ?? null,
          displayMode: config.displayMode ?? "floating",
          position: clamped.position,
          size: clamped.size,
          state: config.state ?? savedLayout?.state ?? "normal",
          visible: config.visible ?? savedLayout?.visible ?? true,
          focused: config.focused ?? false,
          zIndex: config.zIndex ?? FOUNDRY_Z_LAYERS.floatingWorkspaceMin,
          resizable: config.resizable ?? true,
          draggable: config.draggable ?? true,
          dockPosition: config.dockPosition ?? savedLayout?.dockPosition ?? null,
          normalBounds: savedLayout?.normalBounds ?? null,
          metadata: config.metadata,
        };

    if (win.zIndex > this.topZIndex) {
      this.topZIndex = Math.min(win.zIndex, FOUNDRY_Z_LAYERS.floatingWorkspaceMax);
    }
    this.windows.set(win.windowId, win);
    this.notify();
    return { ...win };
  }

  /**
   * Synchronizes WindowManager metadata from an external native/shadow DOM controller
   * (such as mountEducationController) without invoking adapter callbacks back into it.
   */
  syncFromHost(windowId: string, patch: Partial<FoundryWindow>): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;

    const prevState = win.state;
    const prevPos = { ...win.position };
    const prevSize = { ...win.size };
    const prevVisible = win.visible;

    const posChanged = Boolean(
      patch.position && (patch.position.x !== prevPos.x || patch.position.y !== prevPos.y)
    );
    const sizeChanged = Boolean(
      patch.size && (patch.size.width !== prevSize.width || patch.size.height !== prevSize.height)
    );
    const stateChanged = patch.state !== undefined && patch.state !== prevState;
    const visibleChanged = patch.visible !== undefined && patch.visible !== prevVisible;
    const scalarChanged = Boolean(
      (patch.focused !== undefined && patch.focused !== win.focused) ||
        (patch.zIndex !== undefined && patch.zIndex !== win.zIndex) ||
        (patch.title !== undefined && patch.title !== win.title) ||
        (patch.dockPosition !== undefined && patch.dockPosition !== win.dockPosition) ||
        (patch.wasVisibleBeforeParentMinimize !== undefined &&
          patch.wasVisibleBeforeParentMinimize !== win.wasVisibleBeforeParentMinimize)
    );

    if (!posChanged && !sizeChanged && !stateChanged && !visibleChanged && !scalarChanged) {
      return { ...win };
    }

    Object.assign(win, patch);

    if (posChanged) {
      eventBus.emitThrottled(
        FOUNDRY_EVENTS.WINDOW_MOVED,
        { windowId: win.windowId, appId: win.appId, position: { ...win.position } },
        "window-manager",
        150
      );
    }

    if (sizeChanged) {
      eventBus.emitThrottled(
        FOUNDRY_EVENTS.WINDOW_RESIZED,
        { windowId: win.windowId, appId: win.appId, size: { ...win.size } },
        "window-manager",
        150
      );
    }

    if (prevState !== "minimized" && win.state === "minimized") {
      this.hideChildrenForMinimize(windowId);
      eventBus.emit(
        FOUNDRY_EVENTS.WINDOW_MINIMIZED,
        { windowId: win.windowId, appId: win.appId },
        "window-manager"
      );
    } else if (prevState === "minimized" && win.state !== "minimized") {
      this.restoreChildrenAfterParentRestore(windowId);
      eventBus.emit(
        FOUNDRY_EVENTS.WINDOW_RESTORED,
        { windowId: win.windowId, appId: win.appId },
        "window-manager"
      );
    }

    if (prevVisible !== win.visible && win.windowId === "education-controller-main") {
      eventBus.emit(
        FOUNDRY_EVENTS.CONTROLLER_VISIBILITY_CHANGED,
        { windowId: win.windowId, visible: win.visible, state: win.state },
        "window-manager"
      );
    }

    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  private hideChildrenForMinimize(parentWindowId: string) {
    this.windows.forEach((child) => {
      if (child.parentWindowId === parentWindowId) {
        if (child.visible) {
          child.wasVisibleBeforeParentMinimize = true;
          child.visible = false;
          child.state = "hidden";
        }
      }
    });
  }

  private restoreChildrenAfterParentRestore(parentWindowId: string) {
    this.windows.forEach((child) => {
      if (child.parentWindowId === parentWindowId && child.wasVisibleBeforeParentMinimize) {
        child.visible = true;
        child.state = "normal";
        child.wasVisibleBeforeParentMinimize = false;
      }
    });
  }

  open(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;

    if (win.state === "minimized") {
      return this.restore(windowId);
    }

    win.visible = true;
    if (win.state === "hidden") win.state = "normal";
    this.autoPlaceWindow(windowId);
    this.adapters.get(windowId)?.onShow?.();
    this.focus(windowId);
    this.notify();
    this.scheduleSave();
    this.refreshAutoPlacement();
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => this.refreshAutoPlacement());
    }
    return { ...win };
  }

  close(windowId: string): boolean {
    const win = this.windows.get(windowId);
    if (!win) return false;
    win.visible = false;
    win.focused = false;
    win.state = "hidden";
    this.adapters.get(windowId)?.onClose?.();
    this.adapters.get(windowId)?.onHide?.();

    if (sharedContextManager.getContext().focusedWindowId === windowId) {
      sharedContextManager.updateContext({ focusedWindowId: null });
    }

    if (windowId === "education-controller-main") {
      this.hideChildrenForMinimize(windowId);
      eventBus.emit(
        FOUNDRY_EVENTS.CONTROLLER_VISIBILITY_CHANGED,
        { windowId, visible: false, state: win.state },
        "window-manager"
      );
    }

    this.notify();
    this.scheduleSave();
    this.refreshAutoPlacement();
    return true;
  }

  focus(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    if (this.isFocusing) return { ...win };
    if (win.visible && win.focused && win.zIndex === this.topZIndex) {
      return { ...win };
    }

    this.isFocusing = true;
    try {
      this.windows.forEach((w) => {
        w.focused = w.windowId === windowId;
      });

      if (!win.visible) {
        win.visible = true;
        if (win.state === "hidden") win.state = "normal";
        this.adapters.get(windowId)?.onShow?.();
      }

      const z = this.allocateZIndex();
      win.zIndex = z;
      this.adapters.get(windowId)?.onFocus?.(z);

      sharedContextManager.updateContext({
        focusedWindowId: win.windowId,
        activeApplicationId: win.appId,
      });

      eventBus.emit(
        FOUNDRY_EVENTS.WINDOW_FOCUSED,
        { windowId: win.windowId, appId: win.appId, zIndex: z },
        "window-manager"
      );

      this.notify();
      return { ...win };
    } finally {
      this.isFocusing = false;
    }
  }

  blur(windowId: string): boolean {
    const win = this.windows.get(windowId);
    if (!win) return false;
    win.focused = false;
    if (sharedContextManager.getContext().focusedWindowId === windowId) {
      sharedContextManager.updateContext({ focusedWindowId: null });
    }
    this.notify();
    return true;
  }

  /** Shared workspace clamp (inside header, left rail and bottom bar) without touching any window —
   *  lets non-React floating UI (Teacher window, AI pop-out) obey the same bounds as every panel. */
  clampRect(
    position: { x: number; y: number },
    size: { width: number; height: number }
  ): { position: { x: number; y: number }; size: { width: number; height: number } } {
    return this.clampToViewport(position, size, false);
  }

  /** Pull a floating window back inside the workspace (window resized, saved bounds off-screen)
   *  WITHOUT counting as a manual move/resize, so auto-placed panels stay auto-placed. */
  refit(windowId: string): boolean {
    const win = this.windows.get(windowId);
    if (!win || win.displayMode !== "floating" || !win.visible || win.state === "expanded") return false;
    const vw = typeof window !== "undefined" ? Math.max(320, window.innerWidth) : 1440;
    const vh = typeof window !== "undefined" ? Math.max(320, window.innerHeight) : 900;
    const bounded = {
      width: Math.min(win.size.width, Math.max(220, vw - win.position.x - 8)),
      height: Math.min(win.size.height, Math.max(180, vh - win.position.y - 8)),
    };
    const clamped = this.clampToViewport(win.position, bounded, win.state === "minimized");
    const sizeChanged = clamped.size.width !== win.size.width || clamped.size.height !== win.size.height;
    const posChanged = clamped.position.x !== win.position.x || clamped.position.y !== win.position.y;
    if (!sizeChanged && !posChanged) return false;
    win.size = clamped.size;
    win.position = clamped.position;
    if (sizeChanged) this.adapters.get(windowId)?.onResize?.(win.size);
    if (posChanged) this.adapters.get(windowId)?.onMove?.(win.position);
    this.notify();
    this.scheduleSave();
    return true;
  }

  move(windowId: string, position: { x: number; y: number }): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win || !win.draggable) return null;
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;

    const clamped = this.clampToViewport(position, win.size, win.state === "minimized");
    win.position = clamped.position;
    win.metadata = { ...win.metadata, autoPlacement: false };
    if (win.state === "expanded" || win.state === "docked") {
      win.state = "normal";
      win.dockPosition = null;
    }
    this.adapters.get(windowId)?.onMove?.(win.position);
    eventBus.emitThrottled(
      FOUNDRY_EVENTS.WINDOW_MOVED,
      { windowId: win.windowId, appId: win.appId, position: { ...win.position } },
      "window-manager",
      120
    );
    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  resize(windowId: string, size: { width: number; height: number }): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win || !win.resizable) return null;
    if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) return null;

    const vw = typeof window !== "undefined" ? Math.max(320, window.innerWidth) : 1440;
    const vh = typeof window !== "undefined" ? Math.max(320, window.innerHeight) : 900;
    const boundedSize =
      win.displayMode === "floating"
        ? {
            width: Math.min(size.width, Math.max(220, vw - win.position.x - 8)),
            height: Math.min(size.height, Math.max(180, vh - win.position.y - 8)),
          }
        : size;

    const clamped = this.clampToViewport(win.position, boundedSize, win.state === "minimized");
    win.size = clamped.size;
    win.metadata = { ...win.metadata, autoPlacement: false };
    if (win.state === "expanded") {
      win.state = "normal";
    }
    this.adapters.get(windowId)?.onResize?.(win.size);
    eventBus.emitThrottled(
      FOUNDRY_EVENTS.WINDOW_RESIZED,
      { windowId: win.windowId, appId: win.appId, size: { ...win.size } },
      "window-manager",
      120
    );
    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  minimize(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    win.state = "minimized";
    win.focused = false;
    this.hideChildrenForMinimize(windowId);
    this.adapters.get(windowId)?.onMinimize?.();
    eventBus.emit(
      FOUNDRY_EVENTS.WINDOW_MINIMIZED,
      { windowId: win.windowId, appId: win.appId },
      "window-manager"
    );
    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  restore(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    const prevState = win.state;
    win.visible = true;
    win.state = "normal";
    if (prevState === "expanded" && win.normalBounds) {
      win.position = { x: win.normalBounds.x, y: win.normalBounds.y };
      win.size = { width: win.normalBounds.width, height: win.normalBounds.height };
      win.normalBounds = null;
    }
    win.dockPosition = null;
    this.restoreChildrenAfterParentRestore(windowId);
    this.adapters.get(windowId)?.onRestore?.();
    this.focus(windowId);
    eventBus.emit(
      FOUNDRY_EVENTS.WINDOW_RESTORED,
      { windowId: win.windowId, appId: win.appId },
      "window-manager"
    );
    this.scheduleSave();
    return { ...win };
  }

  expand(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    if (win.state !== "expanded") {
      win.normalBounds = {
        x: win.position.x,
        y: win.position.y,
        width: win.size.width,
        height: win.size.height,
      };
    }
    win.visible = true;
    win.state = "expanded";
    this.restoreChildrenAfterParentRestore(windowId);
    this.adapters.get(windowId)?.onExpand?.();
    this.focus(windowId);
    this.scheduleSave();
    return { ...win };
  }

  dock(windowId: string, dockPosition: Exclude<DockPosition, null>): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const vh = typeof window !== "undefined" ? window.innerHeight : 900;
    const topInset = 48;

    win.normalBounds = {
      x: win.position.x,
      y: win.position.y,
      width: win.size.width,
      height: win.size.height,
    };
    win.dockPosition = dockPosition;
    win.state = "docked";
    win.visible = true;

    let targetPos = { ...win.position };
    let targetSize = { ...win.size };
    if (dockPosition === "left") {
      targetPos = { x: 12, y: topInset + 10 };
      targetSize = { width: Math.min(620, Math.round(vw * 0.42)), height: vh - topInset - 26 };
    } else if (dockPosition === "right") {
      const w = Math.min(620, Math.round(vw * 0.42));
      targetPos = { x: vw - w - 12, y: topInset + 10 };
      targetSize = { width: w, height: vh - topInset - 26 };
    } else if (dockPosition === "top") {
      targetPos = { x: 12, y: topInset + 10 };
      targetSize = { width: vw - 24, height: Math.round((vh - topInset) * 0.45) };
    } else if (dockPosition === "bottom") {
      const h = Math.round((vh - topInset) * 0.45);
      targetPos = { x: 12, y: vh - h - 12 };
      targetSize = { width: vw - 24, height: h };
    }

    win.position = targetPos;
    win.size = targetSize;
    this.adapters.get(windowId)?.onMove?.(targetPos);
    this.adapters.get(windowId)?.onResize?.(targetSize);
    this.focus(windowId);
    this.scheduleSave();
    return { ...win };
  }

  undock(windowId: string): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    win.dockPosition = null;
    win.state = "normal";
    if (win.normalBounds) {
      win.position = { x: win.normalBounds.x, y: win.normalBounds.y };
      win.size = { width: win.normalBounds.width, height: win.normalBounds.height };
      win.normalBounds = null;
      this.adapters.get(windowId)?.onMove?.(win.position);
      this.adapters.get(windowId)?.onResize?.(win.size);
    }
    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  getWindow(windowId: string): FoundryWindow | undefined {
    const win = this.windows.get(windowId);
    return win ? { ...win, position: { ...win.position }, size: { ...win.size } } : undefined;
  }

  getWindows(parentWindowId?: string | null): FoundryWindow[] {
    const all = Array.from(this.windows.values()).sort((a, b) => a.zIndex - b.zIndex);
    if (parentWindowId !== undefined) {
      return all.filter((w) => w.parentWindowId === parentWindowId).map((w) => ({ ...w }));
    }
    return all.map((w) => ({ ...w }));
  }

  /**
   * Programmatic arrangement move — bypasses draggable/resizable guards so
   * WorkspaceArrangementEngine can reposition any registered window.
   * Still clamps to viewport and fires adapter hooks.
   */
  arrangeWindow(
    windowId: string,
    position: { x: number; y: number },
    size: { width: number; height: number }
  ): FoundryWindow | null {
    const win = this.windows.get(windowId);
    if (!win) return null;
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) return null;

    const clamped = this.clampToViewport(position, size, win.state === "minimized");
    if (
      clamped.position.x !== win.position.x ||
      clamped.position.y !== win.position.y
    ) {
      win.position = clamped.position;
      this.adapters.get(windowId)?.onMove?.(win.position);
    }
    if (
      clamped.size.width !== win.size.width ||
      clamped.size.height !== win.size.height
    ) {
      win.size = clamped.size;
      this.adapters.get(windowId)?.onResize?.(win.size);
    }
    this.notify();
    this.scheduleSave();
    return { ...win };
  }

  getChildWindows(parentWindowId: string): FoundryWindow[] {
    return this.getWindows(parentWindowId);
  }

  resetLayout(windowId?: string): void {
    if (windowId) {
      const win = this.windows.get(windowId);
      if (win) {
        this.adapters.get(windowId)?.onResetLayout?.();
        win.state = "normal";
        win.dockPosition = null;
        win.normalBounds = null;
        win.visible = true;
        this.notify();
        this.scheduleSave();
      }
      return;
    }
    persistenceManager.remove(STORAGE_KEYS.WINDOW_LAYOUT);
    this.windows.forEach((win) => {
      this.adapters.get(win.windowId)?.onResetLayout?.();
      if (!win.parentWindowId) {
        win.state = "normal";
        win.dockPosition = null;
        win.normalBounds = null;
        win.visible = true;
      }
    });
    this.notify();
    this.scheduleSave();
  }

  destroy(windowId?: string): void {
    if (windowId) {
      this.windows.delete(windowId);
      this.adapters.delete(windowId);
      this.notify();
      return;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.handleViewportResize);
      this.resizeListenerAttached = false;
    }
    if (this.saveTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.windows.clear();
    this.adapters.clear();
    this.initialized = false;
    this.notify();
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  // ---- Backward-compatible helpers ----
  openWindow(config: Omit<FloatingWindow, "zIndex" | "isMinimized" | "isMaximized">): string {
    this.register({
      windowId: config.id,
      appId: config.componentKey,
      title: config.title,
      position: { x: config.x, y: config.y },
      size: { width: config.width, height: config.height },
      visible: true,
    });
    this.focus(config.id);
    return config.id;
  }

  closeWindow(id: string) {
    this.close(id);
  }

  focusWindow(id: string) {
    this.focus(id);
  }

  updateWindow(id: string, updates: Partial<FloatingWindow>) {
    const win = this.windows.get(id);
    if (!win) return;
    if (typeof updates.x === "number" || typeof updates.y === "number") {
      this.move(id, {
        x: typeof updates.x === "number" ? updates.x : win.position.x,
        y: typeof updates.y === "number" ? updates.y : win.position.y,
      });
    }
    if (typeof updates.width === "number" || typeof updates.height === "number") {
      this.resize(id, {
        width: typeof updates.width === "number" ? updates.width : win.size.width,
        height: typeof updates.height === "number" ? updates.height : win.size.height,
      });
    }
    if (typeof updates.isMinimized === "boolean") {
      if (updates.isMinimized) this.minimize(id);
      else this.restore(id);
    }
  }

  toggleMinimize(id: string) {
    const win = this.windows.get(id);
    if (!win) return;
    if (win.state === "minimized") this.restore(id);
    else this.minimize(id);
  }

  toggleMaximize(id: string) {
    const win = this.windows.get(id);
    if (!win) return;
    if (win.state === "expanded") this.restore(id);
    else this.expand(id);
  }
}

export const windowManager = new WindowManagerService();
