import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Drag something from this (cross-origin) Notebook iframe onto the Foundry board.
 * Native HTML5 drag never reaches the parent from a cross-origin iframe, so we drive it with pointer
 * capture and report start / move / end / cancel to the parent (see Foundry notebookPageStore.ts).
 * A press that moves less than 6 px is left alone, so clicks keep working.
 */
export type FoundryDragInfo = {
  title: string;
  icon: string;
  /** `application/x-slate-notes` payload: { kind: "docs", docs: [...] } */
  payload: unknown;
};

export function startFoundryDrag(e: ReactPointerEvent<HTMLElement>, info: () => FoundryDragInfo): void {
  if (e.button !== 0) return;
  const inner = (e.target as HTMLElement).closest("button");
  if (inner && inner !== e.currentTarget) return; // e.g. a delete button inside the row
  if (typeof window === "undefined" || window.parent === window) return; // only when embedded
  const el = e.currentTarget;
  const id = e.pointerId;
  const sx = e.clientX;
  const sy = e.clientY;
  let started = false;
  let raf = 0;
  let last = { x: sx, y: sy };
  const send = (m: Record<string, unknown>) => {
    try { window.parent.postMessage({ type: "foundry:notebook-drag", ...m }, "*"); } catch { /* standalone */ }
  };
  const finish = (phase: "end" | "cancel") => {
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
    el.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    try { el.releasePointerCapture(id); } catch { /* already released */ }
    if (raf) cancelAnimationFrame(raf);
    document.body.style.cursor = "";
    if (started) {
      send({ phase, x: last.x, y: last.y });
      // swallow the click that follows a drag so the item is not also opened
      const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    }
  };
  const onMove = (ev: PointerEvent) => {
    last = { x: ev.clientX, y: ev.clientY };
    if (!started) {
      if (Math.hypot(last.x - sx, last.y - sy) < 6) return;
      started = true;
      const { title, icon, payload } = info();
      send({ phase: "start", title, icon, payload, x: last.x, y: last.y });
      document.body.style.cursor = "grabbing";
      return;
    }
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; send({ phase: "move", x: last.x, y: last.y }); });
  };
  const onUp = () => finish("end");
  const onCancel = () => finish("cancel");
  const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") finish("cancel"); };
  try { el.setPointerCapture(id); } catch { /* ignore */ }
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
}
