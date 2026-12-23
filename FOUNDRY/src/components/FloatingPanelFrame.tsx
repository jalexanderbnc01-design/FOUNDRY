import React, { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import { windowManager } from "../services/WindowManager";
import type { FoundryWindow } from "../services/WindowManager";
import { FOUNDRY_Z_LAYERS } from "../theme";

/**
 * Shared floating-panel system (phase 1 of the panel interaction audit).
 *
 *  - `useFloatingWindow` registers a window with `windowManager`, mounts adapters and returns its
 *    live state (replaces the register/mount/subscribe block copy-pasted in each panel).
 *  - `FloatingPanelFrame` renders the chrome: title bar drag, 8 resize handles, minimize / expand /
 *    close, keyboard resize, Esc-cancel, blur/pointercancel safety, an iframe shield while
 *    interacting, window-resize re-fit, and the data attributes the layout code looks for.
 *
 * Interaction uses pointer events with pointer capture, so mouse, touch and pen behave the same.
 */

export interface FloatingWindowConfig {
  windowId: string;
  appId: string;
  title: string;
  /** Default top-left when the user has no saved position. */
  defaultPosition: () => { x: number; y: number };
  defaultSize: () => { width: number; height: number };
  /** Added to `FOUNDRY_Z_LAYERS.floatingWorkspaceMin`. */
  zOffset: number;
  metadata?: (saved: { autoPlacement?: boolean } | undefined) => Record<string, unknown> | undefined;
}

export function useFloatingWindow(cfg: FloatingWindowConfig): FoundryWindow | null {
  const [winState, setWinState] = useState<FoundryWindow | null>(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  useEffect(() => {
    const c = cfgRef.current;
    if (!windowManager.getWindow(c.windowId)) {
      const saved = windowManager.getSavedLayout()?.windows?.[c.windowId] as
        | { position?: { x: number; y: number }; size?: { width: number; height: number }; state?: string; autoPlacement?: boolean }
        | undefined;
      windowManager.register({
        windowId: c.windowId,
        appId: c.appId,
        title: c.title,
        displayMode: "floating",
        position: saved?.position ?? c.defaultPosition(),
        size: saved?.size ?? c.defaultSize(),
        state: saved?.state === "minimized" ? "minimized" : "normal",
        visible: false,
        zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + c.zOffset,
        resizable: true,
        draggable: true,
        ...(c.metadata ? { metadata: c.metadata(saved) } : {}),
      });
    }
    const sync = () => {
      const w = windowManager.getWindow(c.windowId);
      setWinState(w ? { ...w } : null);
    };
    windowManager.mount(c.windowId, {
      onShow: sync, onHide: sync, onFocus: sync, onMove: sync, onResize: sync,
      onMinimize: sync, onRestore: sync, onExpand: sync, onClose: sync,
    });
    const unsub = windowManager.subscribe(sync);
    sync();
    return () => {
      unsub();
      windowManager.unmount(c.windowId);
    };
  }, []);

  return winState;
}

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const HANDLES: { edge: Edge; style: React.CSSProperties; cursor: string }[] = [
  { edge: "n", style: { top: -3, left: 12, right: 12, height: 8 }, cursor: "ns-resize" },
  { edge: "s", style: { bottom: -3, left: 12, right: 12, height: 8 }, cursor: "ns-resize" },
  { edge: "w", style: { left: -3, top: 12, bottom: 12, width: 8 }, cursor: "ew-resize" },
  { edge: "e", style: { right: -3, top: 12, bottom: 12, width: 8 }, cursor: "ew-resize" },
  { edge: "nw", style: { top: -3, left: -3, width: 16, height: 16 }, cursor: "nwse-resize" },
  { edge: "ne", style: { top: -3, right: -3, width: 16, height: 16 }, cursor: "nesw-resize" },
  { edge: "sw", style: { bottom: -3, left: -3, width: 16, height: 16 }, cursor: "nesw-resize" },
  { edge: "se", style: { bottom: -3, right: -3, width: 20, height: 20 }, cursor: "nwse-resize" },
];

export interface FloatingPanelFrameProps {
  windowId: string;
  winState: FoundryWindow | null;
  title: string;
  icon?: React.ReactNode;
  /** Extra node next to the title (badges). */
  titleExtra?: React.ReactNode;
  /** Extra header buttons placed before minimize/expand/close. */
  actions?: React.ReactNode;
  minWidth?: number;
  minHeight?: number;
  /** Max width when "expanded". */
  expandedMaxWidth?: number;
  /** Optional cap on the normal-state width (e.g. a compact mode). */
  maxWidth?: number;
  /** Runs before the window closes (flush state, tear down players). */
  onClose?: () => void;
  /** Keep children mounted (display:none) while hidden — needed for iframe panels. */
  keepMounted?: boolean;
  id?: string;
  className?: string;
  /** Panel background + border classes (default: workspace graphite). */
  surfaceClassName?: string;
  /** Title-bar background class. */
  headerClassName?: string;
  radius?: "lg" | "xl";
  /** Text colour class for the whole panel + title (default light-on-dark). */
  textClassName?: string;
  /** Title-bar button classes (default light-on-dark). */
  buttonClassName?: string;
  /** Body padding/overflow classes. */
  bodyClassName?: string;
  children: React.ReactNode;
}

const DEFAULT_BTN = "w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors";

export const FloatingPanelFrame: React.FC<FloatingPanelFrameProps> = ({
  windowId, winState, title, icon, titleExtra, actions,
  minWidth = 320, minHeight = 300, expandedMaxWidth = 720, maxWidth, onClose, keepMounted = false,
  id, className = "", surfaceClassName = "bg-[#222427] border-[#35383C]", headerClassName = "bg-[#292C30]", radius = "lg", textClassName = "text-gray-200", buttonClassName, bodyClassName = "flex-1 min-h-0 flex flex-col overflow-hidden", children,
}) => {
  const BTN = buttonClassName ?? DEFAULT_BTN;
  const [interaction, setInteraction] = useState<null | "drag" | Edge>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Always end an in-flight interaction if the component goes away or the window loses focus.
  useEffect(() => () => cancelRef.current?.(), []);

  // Re-fit when the browser window changes size so a saved panel never ends up off-screen / pinned.
  useEffect(() => {
    if (!winState?.visible) return;
    let raf = 0;
    const refit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        windowManager.refit(windowId);
      });
    };
    window.addEventListener("resize", refit);
    refit();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", refit); };
  }, [windowId, winState?.visible]);

  // Clicks inside a (cross-origin) iframe never reach this document, so pointerdown cannot raise the
  // panel. Focus moving into the iframe blurs the window: raise the panel that now holds focus.
  useEffect(() => {
    const onBlur = () => {
      window.setTimeout(() => {
        const a = document.activeElement;
        if (a && a.tagName === "IFRAME" && panelRef.current?.contains(a)) {
          const w = windowManager.getWindow(windowId);
          if (w && !w.focused) windowManager.focus(windowId);
        }
      }, 0);
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [windowId]);

  /** Shared pointer session: capture on `target`, cancel on Esc / blur / pointercancel. */
  const beginSession = useCallback(
    (e: React.PointerEvent, kind: "drag" | Edge, onMove: (dx: number, dy: number) => void, onCancel: () => void) => {
      const target = e.currentTarget as HTMLElement;
      const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
      try { target.setPointerCapture(pid); } catch { /* ignore */ }
      setInteraction(kind);
      const move = (ev: PointerEvent) => { if (ev.pointerId === pid) onMove(ev.clientX - sx, ev.clientY - sy); };
      const finish = () => {
        try { target.releasePointerCapture(pid); } catch { /* ignore */ }
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", finish);
        target.removeEventListener("pointercancel", cancel);
        window.removeEventListener("blur", cancel);
        window.removeEventListener("keydown", key, true);
        cancelRef.current = null;
        setInteraction(null);
      };
      const cancel = () => { onCancel(); finish(); };
      const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); cancel(); } };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", finish);
      target.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", cancel);
      window.addEventListener("keydown", key, true);
      cancelRef.current = cancel;
      e.preventDefault();
    },
    [],
  );

  const onTitlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !winState || winState.state === "expanded") return;
    if ((e.target as HTMLElement).closest("button,input,textarea,select,a,[data-no-drag]")) return;
    const start = { ...winState.position };
    beginSession(
      e, "drag",
      (dx, dy) => windowManager.move(windowId, { x: start.x + dx, y: start.y + dy }),
      () => windowManager.move(windowId, start),
    );
  };

  const onHandlePointerDown = (edge: Edge) => (e: React.PointerEvent) => {
    if (e.button !== 0 || !winState || winState.state === "minimized") return;
    e.stopPropagation();
    const p0 = { ...winState.position }, s0 = { ...winState.size };
    const right = p0.x + s0.width, bottom = p0.y + s0.height;
    beginSession(
      e, edge,
      (dx, dy) => {
        let w = s0.width, h = s0.height, x = p0.x, y = p0.y;
        if (edge.includes("e")) w = s0.width + dx;
        if (edge.includes("s")) h = s0.height + dy;
        if (edge.includes("w")) w = s0.width - dx;
        if (edge.includes("n")) h = s0.height - dy;
        w = Math.max(minWidth, w);
        h = Math.max(minHeight, h);
        if (edge.includes("w")) x = right - w;
        if (edge.includes("n")) y = bottom - h;
        // move → resize → move: windowManager clamps each call against the previous geometry.
        windowManager.move(windowId, { x, y });
        windowManager.resize(windowId, { width: w, height: h });
        windowManager.move(windowId, { x, y });
      },
      () => {
        windowManager.resize(windowId, s0);
        windowManager.move(windowId, p0);
      },
    );
  };

  const onResizeKey = (e: React.KeyboardEvent) => {
    if (!winState) return;
    const n = e.shiftKey ? 50 : 10;
    let { width, height } = winState.size;
    if (e.key === "ArrowLeft") width -= n;
    else if (e.key === "ArrowRight") width += n;
    else if (e.key === "ArrowUp") height -= n;
    else if (e.key === "ArrowDown") height += n;
    else return;
    e.preventDefault();
    windowManager.resize(windowId, { width: Math.max(minWidth, width), height: Math.max(minHeight, height) });
  };

  if (!winState) return null;
  const visible = winState.visible;
  if (!visible && !keepMounted) return null;
  const isMinimized = winState.state === "minimized";
  const isExpanded = winState.state === "expanded";
  const left = isExpanded ? 12 : winState.position.x;
  const top = isExpanded ? 58 : winState.position.y;
  const width = isExpanded ? Math.min(expandedMaxWidth, window.innerWidth - 24) : Math.min(winState.size.width, maxWidth ?? Infinity);
  const height = isExpanded ? Math.max(420, window.innerHeight - 70) : winState.size.height;
  const cursorFor = interaction && interaction !== "drag" ? HANDLES.find((h) => h.edge === interaction)!.cursor : "grabbing";

  return (
    <>
      {visible && interaction && (
        <div
          className="fixed inset-0 bg-transparent select-none"
          style={{ zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 1, cursor: cursorFor, touchAction: "none" }}
        />
      )}
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-label={title}
        data-foundry-floating-panel="true"
        data-foundry-window-id={windowId}
        className={`foundry-panel fixed flex flex-col ${surfaceClassName} ${textClassName} border ${radius === "xl" ? "rounded-xl" : "rounded-lg"} shadow-2xl select-none ${className}`}
        style={{
          left: `${left}px`, top: `${top}px`, width: `${width}px`,
          height: isMinimized ? "44px" : `${height}px`,
          zIndex: winState.zIndex,
          display: visible ? "flex" : "none",
        }}
        onPointerDownCapture={() => { if (!winState.focused) windowManager.focus(windowId); }}
      >
        <div
          className={`foundry-panel-header h-11 px-3 flex items-center justify-between ${headerClassName} border-b border-white/5 ${radius === "xl" ? "rounded-t-xl" : "rounded-t-lg"} cursor-grab active:cursor-grabbing shrink-0`}
          style={{ touchAction: "none" }}
          onPointerDown={onTitlePointerDown}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("button,[data-no-drag]")) return;
            if (isExpanded) windowManager.restore(windowId); else windowManager.expand?.(windowId);
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0 pointer-events-none">
            {icon}
            <span className="text-xs font-medium tracking-tight truncate">{title}</span>
            {titleExtra}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {actions}
            <button className={BTN} onClick={() => (isMinimized ? windowManager.restore(windowId) : windowManager.minimize(windowId))} title={isMinimized ? "Restore" : "Minimize"} aria-label={isMinimized ? "Restore panel" : "Minimize panel"}>
              <Minimize2 size={13} />
            </button>
            <button className={BTN} onClick={() => (isExpanded ? windowManager.restore(windowId) : windowManager.expand?.(windowId))} title={isExpanded ? "Restore size" : "Expand"} aria-label={isExpanded ? "Restore panel size" : "Expand panel"}>
              <Maximize2 size={13} />
            </button>
            <button className={`${BTN} hover:!bg-red-600`} onClick={() => { onClose?.(); windowManager.close(windowId); }} title="Close" aria-label="Close panel">
              <X size={14} />
            </button>
          </div>
        </div>

        <div className={`${bodyClassName} ${radius === "xl" ? "rounded-b-xl" : "rounded-b-lg"}`} style={isMinimized ? { display: "none" } : undefined}>{children}</div>

        {!isMinimized && !isExpanded && HANDLES.map((h) => (
          <div
            key={h.edge}
            role={h.edge === "se" ? "separator" : undefined}
            aria-label={h.edge === "se" ? "Resize panel (arrow keys)" : undefined}
            tabIndex={h.edge === "se" ? 0 : undefined}
            onKeyDown={h.edge === "se" ? onResizeKey : undefined}
            onPointerDown={onHandlePointerDown(h.edge)}
            className="absolute z-10"
            style={{ ...h.style, cursor: h.cursor, touchAction: "none" }}
          >
            {h.edge === "se" && (
              <div className="absolute right-0.5 bottom-0.5 w-3 h-3 opacity-50 hover:opacity-100 pointer-events-none"
                   style={{ background: "linear-gradient(135deg, transparent 55%, rgba(255,255,255,0.6) 55%, rgba(255,255,255,0.6) 65%, transparent 65%, transparent 78%, rgba(255,255,255,0.6) 78%)" }} />
            )}
          </div>
        ))}
      </div>
    </>
  );
};

export default FloatingPanelFrame;
