import { windowManager } from "./WindowManager";
import { FOUNDRY_Z_LAYERS } from "../theme";

/**
 * Vanilla-DOM counterpart of `FloatingPanelFrame` for floating UI that is not React (the AI Chat
 * pop-out). The element becomes a real `windowManager` window, so it shares the same workspace
 * clamp, z-order / focus, saved bounds ("remember positions") and 8-edge pointer resize as the
 * React panels.
 */
export interface FloatingDomOptions {
  el: HTMLElement;
  /** Drag handle (title bar). */
  handle: HTMLElement;
  windowId: string;
  appId: string;
  title: string;
  defaultRect: () => { x: number; y: number; width: number; height: number };
  minWidth?: number;
  minHeight?: number;
  zOffset?: number;
}

export interface FloatingDomHandle {
  destroy: () => void;
  focus: () => void;
}

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const EDGES: { edge: Edge; css: string; cursor: string }[] = [
  { edge: "n", css: "top:0;left:12px;right:12px;height:6px", cursor: "ns-resize" },
  { edge: "s", css: "bottom:0;left:12px;right:12px;height:6px", cursor: "ns-resize" },
  { edge: "w", css: "left:0;top:12px;bottom:12px;width:6px", cursor: "ew-resize" },
  { edge: "e", css: "right:0;top:12px;bottom:12px;width:6px", cursor: "ew-resize" },
  { edge: "nw", css: "top:0;left:0;width:14px;height:14px", cursor: "nwse-resize" },
  { edge: "ne", css: "top:0;right:0;width:14px;height:14px", cursor: "nesw-resize" },
  { edge: "sw", css: "bottom:0;left:0;width:14px;height:14px", cursor: "nesw-resize" },
  { edge: "se", css: "bottom:0;right:0;width:16px;height:16px", cursor: "nwse-resize" },
];

export function attachFloatingDom(opts: FloatingDomOptions): FloatingDomHandle {
  const { el, handle, windowId } = opts;
  const minW = opts.minWidth ?? 320;
  const minH = opts.minHeight ?? 320;

  const apply = () => {
    const w = windowManager.getWindow(windowId);
    if (!w) return;
    el.style.left = `${w.position.x}px`;
    el.style.top = `${w.position.y}px`;
    el.style.width = `${w.size.width}px`;
    el.style.height = `${w.size.height}px`;
    el.style.zIndex = String(w.zIndex);
  };

  if (!windowManager.getWindow(windowId)) {
    const saved = windowManager.getSavedLayout()?.windows?.[windowId] as
      | { position?: { x: number; y: number }; size?: { width: number; height: number } }
      | undefined;
    const d = opts.defaultRect();
    windowManager.register({
      windowId,
      appId: opts.appId,
      title: opts.title,
      displayMode: "floating",
      position: saved?.position ?? { x: d.x, y: d.y },
      size: saved?.size ?? { width: d.width, height: d.height },
      state: "normal",
      visible: false,
      zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + (opts.zOffset ?? 5),
      resizable: true,
      draggable: true,
      metadata: { autoPlacement: false },
    });
  }
  windowManager.mount(windowId, {
    onMove: apply, onResize: apply, onFocus: apply, onShow: apply,
    onRestore: apply, onExpand: apply,
  });
  windowManager.open(windowId);
  apply();

  let active: (() => void) | null = null;
  // Window-level listeners + a full-screen shield instead of relying on pointer capture alone:
  // the pointer would otherwise be swallowed by the AI iframe under the cursor, and capture can be
  // lost when the host re-renders around a focus change.
  const session = (e: PointerEvent, _target: HTMLElement, onMove: (dx: number, dy: number) => void, onCancel: () => void, cursor = "grabbing") => {
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    const shield = document.createElement("div");
    shield.style.cssText = `position:fixed;inset:0;z-index:${FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 10};background:transparent;cursor:${cursor};touch-action:none`;
    document.body.append(shield);
    try { shield.setPointerCapture(pid); } catch { /* best effort */ }
    const move = (ev: PointerEvent) => { if (ev.pointerId === pid) onMove(ev.clientX - sx, ev.clientY - sy); };
    const finish = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, true);
      shield.remove();
      active = null;
    };
    const cancel = () => { onCancel(); finish(); };
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); cancel(); } };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key, true);
    active = cancel;
    e.preventDefault();
  };

  const onHandleDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    const w = windowManager.getWindow(windowId);
    if (!w) return;
    const start = { ...w.position };
    session(
      e, handle,
      (dx, dy) => windowManager.move(windowId, { x: start.x + dx, y: start.y + dy }),
      () => windowManager.move(windowId, start),
    );
  };
  handle.addEventListener("pointerdown", onHandleDown);
  handle.style.touchAction = "none";

  const onElDown = () => windowManager.focus(windowId);
  el.addEventListener("pointerdown", onElDown, true);

  const handles: HTMLElement[] = EDGES.map(({ edge, css, cursor }) => {
    const h = document.createElement("div");
    h.setAttribute("data-resize-edge", edge);
    h.style.cssText = `position:absolute;z-index:5;touch-action:none;cursor:${cursor};${css}`;
    h.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const w = windowManager.getWindow(windowId);
      if (!w) return;
      const p0 = { ...w.position }, s0 = { ...w.size };
      const right = p0.x + s0.width, bottom = p0.y + s0.height;
      session(
        e, h,
        (dx, dy) => {
          let nw = s0.width, nh = s0.height, x = p0.x, y = p0.y;
          if (edge.includes("e")) nw = s0.width + dx;
          if (edge.includes("s")) nh = s0.height + dy;
          if (edge.includes("w")) nw = s0.width - dx;
          if (edge.includes("n")) nh = s0.height - dy;
          nw = Math.max(minW, nw);
          nh = Math.max(minH, nh);
          if (edge.includes("w")) x = right - nw;
          if (edge.includes("n")) y = bottom - nh;
          windowManager.move(windowId, { x, y });
          windowManager.resize(windowId, { width: nw, height: nh });
          windowManager.move(windowId, { x, y });
        },
        () => { windowManager.resize(windowId, s0); windowManager.move(windowId, p0); },
        cursor,
      );
    });
    el.append(h);
    return h;
  });

  // Re-fit when the browser window changes size.
  let raf = 0;
  const refit = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      windowManager.refit(windowId);
    });
  };
  window.addEventListener("resize", refit);

  return {
    focus: () => { windowManager.focus(windowId); },
    destroy: () => {
      active?.();
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", refit);
      handle.removeEventListener("pointerdown", onHandleDown);
      el.removeEventListener("pointerdown", onElDown, true);
      handles.forEach((h) => h.remove());
      windowManager.unmount(windowId);
      windowManager.close(windowId); // hides; bounds stay saved for the next pop-out
    },
  };
}
