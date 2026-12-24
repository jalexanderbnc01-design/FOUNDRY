/**
 * Foundry 1.1 — Research Controller (Phase 64)
 * Manages the Research Studio controller window using the UI-10 Unified Panel Frame System:
 * glass title bar, solid readable body, focus accent border + elevated shadow,
 * drag, 8-edge invisible resize hit zones + subtle corner grip, minimize/expand/close,
 * and reduced-transparency fallback.
 */

export function mountResearchController(options: { zIndex?: number; topInset?: number; onClose?: () => void } = {}) {
  const host = document.createElement("div");
  host.setAttribute("data-foundry-research-controller", "");
  host.style.setProperty("--foundry-controller-z", String(options.zIndex ?? 100));
  const root = host.attachShadow({ mode: "open" });

  const minW = 360;
  const minH = 280;
  const topInset = options.topInset ?? 58;

  root.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      :host {
        position: fixed;
        inset: 0;
        z-index: var(--foundry-controller-z, 100);
        pointer-events: none;
        display: block;
      }
      .controller {
        position: absolute;
        z-index: 5;
        display: flex;
        flex-direction: column;
        min-width: ${minW}px;
        min-height: 44px;
        border-radius: 18px;
        border: 1px solid rgba(255, 255, 255, 0.11);
        background: var(--su-bg-panel, #1C1F24);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32), 0 1px 0 rgba(255, 255, 255, 0.05) inset;
        overflow: hidden;
        pointer-events: auto;
        transition: border-color 150ms ease, box-shadow 150ms ease;
      }
      .controller[data-focused="true"],
      .controller:focus-within {
        border-color: rgba(188, 229, 248, 0.46);
        box-shadow: 0 20px 52px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(188, 229, 248, 0.28), 0 1px 0 rgba(255, 255, 255, 0.1) inset;
      }
      .controller[data-minimized="true"] {
        min-height: 44px;
        height: 44px !important;
      }
      .controller[data-minimized="true"] .viewport,
      .controller[data-minimized="true"] .resize-handle {
        display: none;
      }
      .controller[data-expanded="true"] .resize-handle {
        display: none;
      }
      .titlebar {
        height: 44px;
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 10px 0 12px;
        background: rgba(22, 24, 29, 0.8);
        backdrop-filter: blur(16px) saturate(1.35);
        -webkit-backdrop-filter: blur(16px) saturate(1.35);
        border-bottom: 1px solid rgba(255, 255, 255, 0.09);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
        cursor: grab;
        color: #F1F3F6;
        font: 600 12px/1 "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        user-select: none;
        touch-action: none;
      }
      .titlebar:active { cursor: grabbing; }
      .controller[data-minimized="true"] .titlebar { border-bottom-color: transparent; }
      .title-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
        pointer-events: none;
      }
      .title-icon {
        width: 16px;
        height: 16px;
        color: #BCE5F8;
        flex-shrink: 0;
      }
      .title-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        letter-spacing: -0.01em;
      }
      .win-actions {
        display: flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
      }
      .win-btn {
        width: 28px;
        height: 26px;
        border-radius: 7px;
        border: 1px solid transparent;
        background: transparent;
        color: #B0B7C2;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        transition: background-color 140ms ease, color 140ms ease;
      }
      .win-btn:hover {
        background: rgba(255, 255, 255, 0.09);
        color: #F1F3F6;
      }
      .win-btn:focus-visible {
        outline: 2px solid #BCE5F8;
        outline-offset: 1px;
      }
      .win-btn--close:hover {
        background: rgba(239, 68, 68, 0.85);
        color: #fff;
      }
      .viewport {
        position: relative;
        flex: 1;
        min-height: 0;
        overflow: hidden;
        background: var(--su-bg-panel, #1C1F24);
      }
      .shield {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: none;
        background: transparent;
        pointer-events: auto;
      }
      .shield.active { display: block; }
      iframe {
        border: 0;
        width: 100%;
        height: 100%;
        display: block;
        background: #0b0d0f;
      }
      .resize-handle {
        position: absolute;
        z-index: 10;
        touch-action: none;
      }
      .rh-n { top: -3px; left: 14px; right: 14px; height: 8px; cursor: ns-resize; }
      .rh-s { bottom: -3px; left: 14px; right: 14px; height: 8px; cursor: ns-resize; }
      .rh-w { left: -3px; top: 14px; bottom: 14px; width: 8px; cursor: ew-resize; }
      .rh-e { right: -3px; top: 14px; bottom: 14px; width: 8px; cursor: ew-resize; }
      .rh-nw { top: -3px; left: -3px; width: 16px; height: 16px; cursor: nwse-resize; }
      .rh-ne { top: -3px; right: -3px; width: 16px; height: 16px; cursor: nesw-resize; }
      .rh-sw { bottom: -3px; left: -3px; width: 16px; height: 16px; cursor: nesw-resize; }
      .rh-se { bottom: -3px; right: -3px; width: 20px; height: 20px; cursor: nwse-resize; }
      .grip {
        position: absolute;
        right: 6px;
        bottom: 6px;
        width: 12px;
        height: 12px;
        pointer-events: none;
        opacity: 0.45;
        background: linear-gradient(135deg, transparent 45%, #8A93A2 45%, #8A93A2 55%, transparent 55%, transparent 70%, #8A93A2 70%, #8A93A2 80%, transparent 80%);
        transition: opacity 140ms ease;
      }
      .rh-se:hover .grip,
      .rh-se:focus-visible .grip { opacity: 0.95; }
      .rh-se:focus-visible { outline: 2px solid #BCE5F8; outline-offset: -2px; border-radius: 4px; }
      @media (prefers-reduced-transparency: reduce) {
        .titlebar {
          background: #16181D !important;
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
        }
      }
      :host([data-reduce-transparency="true"]) .titlebar {
        background: #16181D !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        .controller, .win-btn, .grip { transition: none !important; }
      }
    </style>
    <div class="shield" id="shield"></div>
    <section class="controller" id="controller" role="dialog" aria-label="Research Studio" data-focused="true" data-minimized="false" data-expanded="false" style="left: 100px; top: 100px; width: 720px; height: 520px;">
      <div class="titlebar" id="bar">
        <div class="title-left">
          <svg class="title-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span class="title-text">Research Studio — Evidence &amp; Investigations</span>
        </div>
        <div class="win-actions">
          <button type="button" class="win-btn" id="btnMin" title="Minimize" aria-label="Minimize Research Studio">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
          <button type="button" class="win-btn" id="btnMax" title="Expand" aria-label="Expand Research Studio">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
          <button type="button" class="win-btn win-btn--close" id="btnClose" title="Close" aria-label="Close Research Studio">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>
      <div class="viewport" id="viewport">
        <iframe id="researchFrame" title="Foundry Research Studio"></iframe>
      </div>
      <div class="resize-handle rh-n" data-edge="n"></div>
      <div class="resize-handle rh-s" data-edge="s"></div>
      <div class="resize-handle rh-w" data-edge="w"></div>
      <div class="resize-handle rh-e" data-edge="e"></div>
      <div class="resize-handle rh-nw" data-edge="nw"></div>
      <div class="resize-handle rh-ne" data-edge="ne"></div>
      <div class="resize-handle rh-sw" data-edge="sw"></div>
      <div class="resize-handle rh-se" data-edge="se" role="separator" tabindex="0" aria-label="Resize Research Studio (arrow keys)"><div class="grip"></div></div>
    </section>
  `;

  document.body.append(host);

  const syncReduceTransparency = () => {
    const attr = document.documentElement.getAttribute("data-sg-reduce-transparency");
    if (attr === "true" || attr === "") host.setAttribute("data-reduce-transparency", "true");
    else host.removeAttribute("data-reduce-transparency");
  };
  syncReduceTransparency();
  const rtObs = new MutationObserver(syncReduceTransparency);
  rtObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sg-reduce-transparency"] });

  const win = root.getElementById("controller") as HTMLElement;
  const bar = root.getElementById("bar") as HTMLElement;
  const shield = root.getElementById("shield") as HTMLElement;
  const btnMin = root.getElementById("btnMin") as HTMLButtonElement;
  const btnMax = root.getElementById("btnMax") as HTMLButtonElement;
  const btnClose = root.getElementById("btnClose") as HTMLButtonElement;
  const seHandle = root.querySelector(".rh-se") as HTMLElement;

  let left = 100;
  let top = Math.max(topInset, 100);
  let width = 720;
  let height = 520;
  let minimized = false;
  let expanded = false;
  let savedRect = { left, top, width, height };

  const clampRect = (nx: number, ny: number, nw: number, nh: number) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = Math.max(minW, Math.min(nw, Math.max(minW, vw - 16)));
    const ch = Math.max(minH, Math.min(nh, Math.max(minH, vh - topInset - 12)));
    const cx = Math.max(8, Math.min(nx, Math.max(8, vw - cw - 8)));
    const cy = Math.max(topInset, Math.min(ny, Math.max(topInset, vh - 56)));
    return { left: cx, top: cy, width: cw, height: ch };
  };

  const applyRect = () => {
    if (expanded) {
      win.style.left = "12px";
      win.style.top = `${topInset}px`;
      win.style.width = `${Math.max(minW, window.innerWidth - 24)}px`;
      win.style.height = `${Math.max(minH, window.innerHeight - topInset - 12)}px`;
    } else {
      win.style.left = `${left}px`;
      win.style.top = `${top}px`;
      win.style.width = `${width}px`;
      if (!minimized) win.style.height = `${height}px`;
    }
  };
  applyRect();

  const onWindowPointerDown = (e: PointerEvent) => {
    const path = e.composedPath();
    win.setAttribute("data-focused", path.includes(host) ? "true" : "false");
  };
  window.addEventListener("pointerdown", onWindowPointerDown, true);

  const toggleMinimize = () => {
    if (expanded) {
      expanded = false;
      win.setAttribute("data-expanded", "false");
      ({ left, top, width, height } = clampRect(savedRect.left, savedRect.top, savedRect.width, savedRect.height));
    }
    minimized = !minimized;
    win.setAttribute("data-minimized", minimized ? "true" : "false");
    btnMin.title = minimized ? "Restore" : "Minimize";
    btnMin.setAttribute("aria-label", minimized ? "Restore Research Studio" : "Minimize Research Studio");
    applyRect();
  };

  const toggleExpand = () => {
    if (minimized) {
      minimized = false;
      win.setAttribute("data-minimized", "false");
    }
    if (!expanded) {
      savedRect = { left, top, width, height };
      expanded = true;
    } else {
      expanded = false;
      ({ left, top, width, height } = clampRect(savedRect.left, savedRect.top, savedRect.width, savedRect.height));
    }
    win.setAttribute("data-expanded", expanded ? "true" : "false");
    btnMax.title = expanded ? "Restore size" : "Expand";
    btnMax.setAttribute("aria-label", expanded ? "Restore Research Studio size" : "Expand Research Studio");
    applyRect();
  };

  btnMin.addEventListener("click", toggleMinimize);
  btnMax.addEventListener("click", toggleExpand);
  btnClose.addEventListener("click", () => {
    options.onClose?.();
    destroy();
  });

  bar.addEventListener("dblclick", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    toggleExpand();
  });

  const startPointerSession = (
    e: PointerEvent,
    cursor: string,
    onMove: (dx: number, dy: number) => void,
    onCancel: () => void,
  ) => {
    const target = e.currentTarget as HTMLElement;
    const sx = e.clientX;
    const sy = e.clientY;
    const pid = e.pointerId;
    try { target.setPointerCapture(pid); } catch { /* ignore */ }
    shield.style.cursor = cursor;
    shield.classList.add("active");
    const move = (ev: PointerEvent) => { if (ev.pointerId === pid) onMove(ev.clientX - sx, ev.clientY - sy); };
    const finish = () => {
      try { target.releasePointerCapture(pid); } catch { /* ignore */ }
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", finish);
      target.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", onKey, true);
      shield.classList.remove("active");
    };
    const cancel = () => { onCancel(); finish(); };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); cancel(); } };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", finish);
    target.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", onKey, true);
    e.preventDefault();
  };

  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || expanded) return;
    if ((e.target as HTMLElement).closest("button")) return;
    const start = { left, top };
    startPointerSession(
      e,
      "grabbing",
      (dx, dy) => {
        ({ left, top } = clampRect(start.left + dx, start.top + dy, width, height));
        applyRect();
      },
      () => {
        left = start.left;
        top = start.top;
        applyRect();
      },
    );
  });

  root.querySelectorAll<HTMLElement>(".resize-handle").forEach((rh) => {
    const edge = rh.dataset.edge || "se";
    rh.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || expanded || minimized) return;
      e.stopPropagation();
      const s0 = { left, top, width, height };
      const rightEdge = s0.left + s0.width;
      const bottomEdge = s0.top + s0.height;
      const cursor = getComputedStyle(rh).cursor;
      startPointerSession(
        e,
        cursor,
        (dx, dy) => {
          let w = s0.width;
          let h = s0.height;
          let l = s0.left;
          let t = s0.top;
          if (edge.includes("e")) w = s0.width + dx;
          if (edge.includes("s")) h = s0.height + dy;
          if (edge.includes("w")) w = s0.width - dx;
          if (edge.includes("n")) h = s0.height - dy;
          w = Math.max(minW, w);
          h = Math.max(minH, h);
          if (edge.includes("w")) l = rightEdge - w;
          if (edge.includes("n")) t = bottomEdge - h;
          ({ left, top, width, height } = clampRect(l, t, w, h));
          applyRect();
        },
        () => {
          ({ left, top, width, height } = s0);
          applyRect();
        },
      );
    });
  });

  seHandle.addEventListener("keydown", (e) => {
    if (expanded || minimized) return;
    const step = e.shiftKey ? 50 : 10;
    let nw = width;
    let nh = height;
    if (e.key === "ArrowLeft") nw -= step;
    else if (e.key === "ArrowRight") nw += step;
    else if (e.key === "ArrowUp") nh -= step;
    else if (e.key === "ArrowDown") nh += step;
    else return;
    e.preventDefault();
    ({ left, top, width, height } = clampRect(left, top, nw, nh));
    applyRect();
  });

  const onWindowResize = () => {
    if (!expanded) ({ left, top, width, height } = clampRect(left, top, width, height));
    applyRect();
  };
  window.addEventListener("resize", onWindowResize);

  const frame = root.getElementById("researchFrame") as HTMLIFrameElement;
  if (frame) {
    frame.srcdoc = `<!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8"/>
      <title>Research Studio</title>
      <script src="https://cdn.tailwindcss.com"></script>
    </head>
    <body class="bg-[#0b0d0f] text-[#f5f5f5] p-6 font-sans">
      <div class="max-w-4xl mx-auto">
        <div class="flex items-center justify-between mb-6 border-b border-[#292c30] pb-4">
          <div>
            <h1 class="text-xl font-bold text-[#b8a5f5]">Research Studio</h1>
            <p class="text-xs text-[#969da6]">Investigations, evidence mapping, source library, and citations</p>
          </div>
          <span class="px-3 py-1 bg-[#b8a5f5]/15 text-[#b8a5f5] border border-[#b8a5f5]/30 rounded-full text-xs font-semibold">Active Studio</span>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Research Projects</h3>
            <p class="text-xs text-[#969da6] mb-3">Manage primary investigations, research questions, and hypotheses.</p>
            <span class="text-xs text-[#b8a5f5] font-medium">3 Active Projects</span>
          </div>
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Source Library &amp; RAG</h3>
            <p class="text-xs text-[#969da6] mb-3">Extracted documents, citations, and evidence notes indexed for search.</p>
            <span class="text-xs text-[#39e58c] font-medium">12 Sources Indexed</span>
          </div>
          <div class="p-4 bg-[#17191c] border border-[#292c30] rounded-xl">
            <h3 class="text-sm font-semibold text-[#f5f5f5] mb-2">Research Notebook</h3>
            <p class="text-xs text-[#969da6] mb-3">Synthesized findings, conclusions, and generated draft reports.</p>
            <span class="text-xs text-[#b8a5f5] font-medium">Ready</span>
          </div>
        </div>
      </div>
    </body>
    </html>`;
  }

  const destroy = () => {
    window.removeEventListener("pointerdown", onWindowPointerDown, true);
    window.removeEventListener("resize", onWindowResize);
    rtObs.disconnect();
    host.remove();
  };

  return { destroy };
}
