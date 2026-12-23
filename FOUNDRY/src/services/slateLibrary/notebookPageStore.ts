/**
 * Lesson Notebook pages as canvas documents.
 *
 * The Notebook keeps its pages in its own app. Foundry never edits them: this store only keeps a
 * read-only copy of the text of each page so a "notebook" document card can show it. The copy is
 * refreshed (a) when a page is dragged onto the canvas, and (b) whenever the embedded Notebook
 * panel reports a change (`foundry:notebook-pages`), so open cards stay current.
 */
export interface NotebookPageSnapshot {
  id: string;
  title: string;
  icon?: string;
  updated?: number;
  blocks: Array<{ id: string; type: string; text: string; checked?: boolean }>;
}

export const NOTEBOOK_PAGES_EVENT = "foundry:notebook-pages-updated";
export const NOTEBOOK_OPEN_PAGE_EVENT = "foundry:open-notebook-page";
const KEY = "foundry.notebookPages.v1";

let pages: Record<string, NotebookPageSnapshot> = {};
try {
  pages = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
} catch {
  pages = {};
}

function persist(changed: string[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(pages)); } catch { /* quota */ }
  window.dispatchEvent(new CustomEvent(NOTEBOOK_PAGES_EVENT, { detail: { ids: changed } }));
}

function clean(p: unknown): NotebookPageSnapshot | null {
  const o = p as Partial<NotebookPageSnapshot> | null;
  if (!o || typeof o.id !== "string" || !o.id) return null;
  const blocks = Array.isArray(o.blocks)
    ? o.blocks
        .filter((b) => b && typeof b.text === "string")
        .slice(0, 400)
        .map((b) => ({ id: String(b.id), type: String(b.type), text: String(b.text).slice(0, 4000), ...(b.checked !== undefined ? { checked: !!b.checked } : {}) }))
    : [];
  return { id: o.id, title: String(o.title || "Untitled"), icon: o.icon, updated: o.updated, blocks };
}

export function putNotebookPages(list: unknown[]): void {
  const changed: string[] = [];
  for (const raw of list) {
    const p = clean(raw);
    if (!p) continue;
    const prev = pages[p.id];
    if (!prev || JSON.stringify(prev) !== JSON.stringify(p)) {
      pages[p.id] = p;
      changed.push(p.id);
    }
  }
  if (changed.length) persist(changed);
}

export function getNotebookPage(id: string): NotebookPageSnapshot | null {
  return pages[id] || null;
}

/** Only trust page updates that come from the Lesson Notebook panel's own iframe. */
function fromNotebookPanel(source: MessageEventSource | null): boolean {
  if (!source) return false;
  const frames = document.querySelectorAll<HTMLIFrameElement>('[data-foundry-window-id="lesson-notebook"] iframe');
  return Array.from(frames).some((f) => f.contentWindow === source);
}

if (typeof window !== "undefined") {
  window.addEventListener("message", (ev) => {
    const d = ev.data as { type?: string; pages?: unknown[] } | null;
    if (!d || d.type !== "foundry:notebook-pages" || !Array.isArray(d.pages)) return;
    if (!fromNotebookPanel(ev.source)) return;
    putNotebookPages(d.pages);
  });
}

/**
 * Notebook page -> board drag.
 *
 * Browsers do not deliver a native HTML5 drag from the cross-origin Notebook iframe to this page
 * (the board shows a "no drop" cursor), so the Notebook reports a pointer drag instead:
 * start (payload), move (pointer position inside the iframe) and end/cancel. We draw a ghost under
 * the pointer and, on release over the board, replay the payload as a normal drop on the canvas so
 * the existing handleDrop code inserts the card. Positions are frame-relative and converted with the
 * iframe's rect (and scale, if the panel is zoomed).
 */
let dragPayload: string | null = null;
let dragFrame: HTMLIFrameElement | null = null;
let ghost: HTMLDivElement | null = null;

function notebookFrames(): HTMLIFrameElement[] {
  return Array.from(document.querySelectorAll<HTMLIFrameElement>('[data-foundry-window-id="lesson-notebook"] iframe'));
}

function toPage(frame: HTMLIFrameElement, x: number, y: number): { x: number; y: number } {
  const r = frame.getBoundingClientRect();
  const sx = frame.offsetWidth ? r.width / frame.offsetWidth : 1;
  const sy = frame.offsetHeight ? r.height / frame.offsetHeight : 1;
  return { x: r.left + x * sx, y: r.top + y * sy };
}

/** "board" = a spot the card can be dropped, "panel" = over another floating panel, "off" = elsewhere. */
function dropTargetAt(x: number, y: number): "board" | "panel" | "off" {
  const canvas = document.getElementById("infinite-canvas-viewport");
  const hit = document.elementFromPoint(x, y);
  if (!canvas || !hit) return "off";
  if (hit.closest("[data-foundry-floating-panel]")) return "panel";
  return canvas.contains(hit) ? "board" : "off";
}

function note(msg: string): void {
  const el = document.createElement("div");
  el.textContent = msg;
  el.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483000;background:#17191C;color:#E8EAED;border:1px solid #35383C;border-radius:8px;padding:8px 12px;font:12px system-ui;pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.4)";
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 2600);
}

function removeGhost(): void {
  ghost?.remove();
  ghost = null;
}

function placeGhost(x: number, y: number): void {
  if (!ghost) return;
  ghost.style.transform = `translate(${Math.round(x + 14)}px, ${Math.round(y + 10)}px)`;
  const where = dropTargetAt(x, y);
  ghost.dataset.target = where;
  ghost.style.borderColor = where === "board" ? "#9ECBFF" : "#35383C";
  ghost.style.opacity = where === "board" ? "1" : "0.75";
  const hint = ghost.querySelector<HTMLElement>("[data-hint]");
  if (hint) hint.textContent = where === "board" ? "Release to add to the board" : where === "panel" ? "Drop on an empty part of the board" : "Drag onto the board";
}

if (typeof window !== "undefined") {
  window.addEventListener("message", (ev) => {
    const d = ev.data as {
      type?: string; phase?: string; payload?: unknown; x?: number; y?: number; title?: string; icon?: string;
    } | null;
    if (!d || d.type !== "foundry:notebook-drag" || typeof d.phase !== "string") return;
    const frame = notebookFrames().find((f) => f.contentWindow === ev.source);
    if (!frame) return;
    const pos = typeof d.x === "number" && typeof d.y === "number" ? toPage(frame, d.x, d.y) : null;

    if (d.phase === "start") {
      removeGhost();
      dragPayload = JSON.stringify(d.payload);
      dragFrame = frame;
      ghost = document.createElement("div");
      ghost.style.cssText = "position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;display:flex;flex-direction:column;gap:2px;max-width:260px;padding:6px 10px;border-radius:8px;border:1px solid #35383C;background:#17191C;color:#E8EAED;font:12px system-ui;box-shadow:0 8px 28px rgba(0,0,0,.45)";
      const t = document.createElement("div");
      t.textContent = `${d.icon || "📄"} ${d.title || "Notebook page"}`;
      t.style.cssText = "font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
      const h = document.createElement("div");
      h.setAttribute("data-hint", "");
      h.style.cssText = "font-size:10px;opacity:.7";
      ghost.append(t, h);
      document.body.appendChild(ghost);
      if (pos) placeGhost(pos.x, pos.y);
      return;
    }
    if (!dragPayload || dragFrame !== frame) return;
    if (d.phase === "move") { if (pos) placeGhost(pos.x, pos.y); return; }

    const payload = dragPayload;
    dragPayload = null;
    dragFrame = null;
    removeGhost();
    if (d.phase !== "end" || !pos) return; // cancel
    const where = dropTargetAt(pos.x, pos.y);
    if (where === "panel") { note("Drop it on an empty part of the board"); return; }
    if (where !== "board") { note("Drop it on the board to add a card"); return; }
    const canvas = document.getElementById("infinite-canvas-viewport");
    if (!canvas) return;
    const dt = new DataTransfer();
    dt.setData("application/x-slate-notes", payload);
    canvas.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, clientX: pos.x, clientY: pos.y, dataTransfer: dt }));
  });
}

const TYPE_MAP: Record<string, string> = {
  h1: "heading_1", h2: "heading_2", h3: "heading_3", todo: "to_do",
  bullet: "bulleted_list_item", quote: "quote", text: "paragraph",
};

export function notebookPageToBlocks(p: NotebookPageSnapshot) {
  return p.blocks.map((b) => ({
    id: b.id,
    type: TYPE_MAP[b.type] || "paragraph",
    text: b.text,
    ...(b.checked !== undefined ? { checked: b.checked } : {}),
  }));
}
