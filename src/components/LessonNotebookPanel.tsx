import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, ExternalLink, Maximize2, Minimize2, RefreshCw, X } from "lucide-react";
import { windowManager } from "../services/WindowManager";
import type { FoundryWindow } from "../services/WindowManager";
import { FOUNDRY_Z_LAYERS } from "../theme";

/**
 * Lesson Notebook panel — one floating workspace panel that embeds the real
 * FOUNDRY Notebook app (no second editor). Both "Open lesson notebook" and
 * "Open assignment notebook" in the Education Apps menu open this panel and hand
 * it a lesson/assignment reference using the existing SLATE_EDU_OPEN_NOTEBOOK
 * packet. Position/size are persisted by windowManager's layout snapshot.
 */

export const LESSON_NOTEBOOK_WINDOW_ID = "lesson-notebook";
export const LESSON_NOTEBOOK_OPEN_EVENT = "foundry:open-lesson-notebook";
const LAST_REF_KEY = "foundry.lessonNotebook.lastRef";

export interface LessonNotebookRef {
  courseId?: string | null;
  lessonId?: string | null;
  assignmentId?: string | null;
}

let panelMounted = false;

/** True once the panel component is mounted and can handle open requests. */
export function isLessonNotebookPanelAvailable(): boolean {
  return panelMounted;
}

/** Ask the workspace to open the Lesson Notebook panel for a lesson/assignment. */
export function openLessonNotebookPanel(ref: LessonNotebookRef): boolean {
  if (!panelMounted || typeof window === "undefined") return false;
  window.dispatchEvent(new CustomEvent(LESSON_NOTEBOOK_OPEN_EVENT, { detail: ref }));
  return true;
}

/** Candidate Slate host origins, most specific first. */
function slateHostCandidates(): string[] {
  const out: string[] = [];
  try {
    const anc = (window.location as unknown as { ancestorOrigins?: DOMStringList }).ancestorOrigins;
    if (anc && anc.length) out.push(anc[anc.length - 1]);
  } catch { /* ignore */ }
  try {
    if (document.referrer) out.push(new URL(document.referrer).origin);
  } catch { /* ignore */ }
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    if (env?.["VITE_SLATE_API_BASE"]) out.push(env["VITE_SLATE_API_BASE"]!.replace(/\/+$/, ""));
  } catch { /* ignore */ }
  out.push("http://127.0.0.1:3002");
  return Array.from(new Set(out.filter((o) => /^https?:\/\//.test(o) && o !== window.location.origin)));
}

interface NotebookStatus { running?: boolean; url?: string | null; status?: string; error?: string | null }

async function resolveNotebookUrl(): Promise<{ url: string; host: string }> {
  let lastErr = "Slate host not reachable";
  for (const host of slateHostCandidates()) {
    try {
      const sres = await fetch(`${host}/api/foundry-notebook/status`, { signal: AbortSignal.timeout(4000) });
      if (!sres.ok) { lastErr = `Slate host answered ${sres.status}`; continue; }
      let st = (await sres.json()) as NotebookStatus;
      if (!(st.running && st.url)) {
        const start = await fetch(`${host}/api/foundry-notebook/start`, { method: "POST", signal: AbortSignal.timeout(45000) });
        st = (await start.json().catch(() => ({}))) as NotebookStatus;
        if (!start.ok) { lastErr = st.error || `Notebook start failed (${start.status})`; continue; }
      }
      if (st.url) return { url: st.url, host };
      lastErr = st.error || "Notebook did not report an address";
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastErr);
}

type LoadState = "idle" | "starting" | "loading" | "ready" | "error";

export const LessonNotebookPanel: React.FC = () => {
  const [winState, setWinState] = useState<FoundryWindow | null>(null);
  const [load, setLoad] = useState<LoadState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const originRef = useRef<string>("");
  const pendingRef = useRef<LessonNotebookRef | null>(null);
  const loadedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const resizeStartRef = useRef({ w: 0, h: 0, x: 0, y: 0 });

  // ---- windowManager registration (same pattern as StickyNotesPanel) ----
  useEffect(() => {
    panelMounted = true;
    if (!windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID)) {
      const saved = windowManager.getSavedLayout()?.windows?.[LESSON_NOTEBOOK_WINDOW_ID];
      windowManager.register({
        windowId: LESSON_NOTEBOOK_WINDOW_ID,
        appId: "lesson-notebook",
        title: "Lesson Notebook",
        displayMode: "floating",
        position: saved?.position ?? { x: Math.max(20, window.innerWidth - 560), y: 70 },
        size: saved?.size ?? { width: 520, height: Math.min(680, Math.max(420, window.innerHeight - 110)) },
        state: saved?.state === "minimized" ? "minimized" : "normal",
        visible: false,
        zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + 4,
        resizable: true,
        draggable: true,
      });
    }
    const syncState = () => {
      const w = windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID);
      setWinState(w ? { ...w } : null);
    };
    windowManager.mount(LESSON_NOTEBOOK_WINDOW_ID, {
      onShow: syncState, onHide: syncState, onFocus: syncState, onMove: syncState,
      onResize: syncState, onMinimize: syncState, onRestore: syncState, onExpand: syncState, onClose: syncState,
    });
    const unsub = windowManager.subscribe(syncState);
    syncState();
    return () => {
      panelMounted = false;
      unsub();
      windowManager.unmount(LESSON_NOTEBOOK_WINDOW_ID);
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const postRef = useCallback((ref: LessonNotebookRef) => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !originRef.current) return;
    const payload = {
      type: "SLATE_EDU_OPEN_NOTEBOOK",
      sourceAppId: "foundry-studio",
      payload: { ref: { ...ref } },
    };
    // Same retry cadence as the Slate-window path: the Notebook may still be hydrating.
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [0, 1500, 4000].map((d) =>
      window.setTimeout(() => {
        try { win.postMessage(payload, originRef.current); } catch { /* frame gone */ }
      }, d),
    );
  }, []);

  const ensureLoaded = useCallback(async () => {
    if (src) return;
    setLoad("starting");
    setError(null);
    try {
      const { url } = await resolveNotebookUrl();
      originRef.current = new URL(url).origin;
      loadedRef.current = false;
      setSrc(url);
      setLoad("loading");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoad("error");
    }
  }, [src]);

  const openWith = useCallback((ref: LessonNotebookRef) => {
    pendingRef.current = ref;
    try { sessionStorage.setItem(LAST_REF_KEY, JSON.stringify(ref)); } catch { /* ignore */ }
    const w = windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID);
    if (w?.state === "minimized") windowManager.restore(LESSON_NOTEBOOK_WINDOW_ID);
    windowManager.open(LESSON_NOTEBOOK_WINDOW_ID);
    windowManager.focus(LESSON_NOTEBOOK_WINDOW_ID);
    if (src && loadedRef.current) postRef(ref);
    else void ensureLoaded();
  }, [src, ensureLoaded, postRef]);

  useEffect(() => {
    const onOpen = (e: Event) => openWith(((e as CustomEvent).detail || {}) as LessonNotebookRef);
    window.addEventListener(LESSON_NOTEBOOK_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(LESSON_NOTEBOOK_OPEN_EVENT, onOpen);
  }, [openWith]);

  // Re-open at the saved position: if the panel is restored visible after reload with no pending
  // request, resume the last reference so the iframe is not blank.
  useEffect(() => {
    if (winState?.visible && !src && load === "idle") {
      try {
        const raw = sessionStorage.getItem(LAST_REF_KEY);
        pendingRef.current = raw ? (JSON.parse(raw) as LessonNotebookRef) : null;
      } catch { /* ignore */ }
      void ensureLoaded();
    }
  }, [winState?.visible, src, load, ensureLoaded]);

  const onFrameLoad = () => {
    loadedRef.current = true;
    setLoad("ready");
    if (pendingRef.current) postRef(pendingRef.current);
  };

  const openInSlateWindow = () => {
    const ref = pendingRef.current || {};
    const b = (window as unknown as {
      __slateEduBridge?: {
        openApp?: (id: string, ctx?: Record<string, unknown>) => void;
        send?: (t: string, p?: Record<string, unknown>, target?: string | null) => void;
      };
    }).__slateEduBridge;
    b?.openApp?.("foundry-notebook", { courseId: ref.courseId });
    [0, 1500, 4000].forEach((d) =>
      window.setTimeout(() => { try { b?.send?.("SLATE_EDU_OPEN_NOTEBOOK", { ref }, "foundry-notebook"); } catch { /* ignore */ } }, d),
    );
  };

  const retry = () => { setSrc(null); setLoad("idle"); void ensureLoaded(); };

  const onTitleMouseDown = (e: React.MouseEvent) => {
    if (!winState || winState.state === "expanded" || e.button !== 0) return;
    const win = windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID);
    if (!win) return;
    setIsDragging(true);
    dragOffsetRef.current = { x: e.clientX - win.position.x, y: e.clientY - win.position.y };
    const onMove = (ev: MouseEvent) =>
      windowManager.move(LESSON_NOTEBOOK_WINDOW_ID, {
        x: Math.max(0, ev.clientX - dragOffsetRef.current.x),
        y: Math.max(0, ev.clientY - dragOffsetRef.current.y),
      });
    const onUp = () => {
      setIsDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const onResizeMouseDown = (e: React.MouseEvent) => {
    if (!winState || e.button !== 0) return;
    e.stopPropagation();
    const win = windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID);
    if (!win) return;
    setIsResizing(true);
    resizeStartRef.current = { w: win.size.width, h: win.size.height, x: e.clientX, y: e.clientY };
    const onMove = (ev: MouseEvent) =>
      windowManager.resize(LESSON_NOTEBOOK_WINDOW_ID, {
        width: Math.max(360, resizeStartRef.current.w + (ev.clientX - resizeStartRef.current.x)),
        height: Math.max(360, resizeStartRef.current.h + (ev.clientY - resizeStartRef.current.y)),
      });
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  if (!winState) return null;
  const visible = winState.visible;
  const isMinimized = winState.state === "minimized";
  const isExpanded = winState.state === "expanded";
  const left = isExpanded ? 12 : winState.position.x;
  const top = isExpanded ? 58 : winState.position.y;
  const width = isExpanded ? Math.min(900, window.innerWidth - 24) : winState.size.width;
  const height = isExpanded ? Math.max(420, window.innerHeight - 70) : winState.size.height;

  return (
    <>
      {visible && (isDragging || isResizing) && (
        <div
          className="fixed inset-0 bg-transparent select-none"
          style={{ zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 1, cursor: isResizing ? "nwse-resize" : "grabbing" }}
        />
      )}
      {/* Always mounted (hidden, not unmounted) so the Notebook keeps its state between opens. */}
      <div
        id="lesson-notebook-panel"
        data-foundry-floating-panel="true"
        data-foundry-window-id={LESSON_NOTEBOOK_WINDOW_ID}
        className="foundry-panel fixed flex flex-col bg-[#222427] text-gray-200 border border-[#35383C] rounded-lg shadow-2xl overflow-hidden select-none"
        style={{
          left: `${left}px`, top: `${top}px`, width: `${width}px`,
          height: isMinimized ? "44px" : `${height}px`,
          zIndex: winState.zIndex,
          display: visible ? "flex" : "none",
        }}
        onMouseDown={() => windowManager.focus(LESSON_NOTEBOOK_WINDOW_ID)}
      >
        <div
          className="foundry-panel-header h-11 px-3 flex items-center justify-between bg-[#292C30] border-b border-white/5 cursor-grab active:cursor-grabbing shrink-0"
          onMouseDown={onTitleMouseDown}
        >
          <div className="flex items-center gap-2.5 pointer-events-none">
            <BookOpen size={15} className="text-[#9ecbff]" />
            <span className="text-xs font-medium text-gray-200 tracking-tight">Lesson Notebook</span>
          </div>
          <div className="flex items-center gap-1" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={openInSlateWindow}
              title="Open in a Slate window instead"
            >
              <ExternalLink size={13} />
            </button>
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => (isMinimized ? windowManager.restore(LESSON_NOTEBOOK_WINDOW_ID) : windowManager.minimize(LESSON_NOTEBOOK_WINDOW_ID))}
              title={isMinimized ? "Restore" : "Minimize"}
            >
              <Minimize2 size={13} />
            </button>
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => (isExpanded ? windowManager.restore(LESSON_NOTEBOOK_WINDOW_ID) : windowManager.expand?.(LESSON_NOTEBOOK_WINDOW_ID))}
              title="Expand / Reset"
            >
              <Maximize2 size={13} />
            </button>
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-red-600 hover:text-white transition-colors"
              onClick={() => windowManager.close(LESSON_NOTEBOOK_WINDOW_ID)}
              title="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {!isMinimized && (
          <div className="relative flex-1 min-h-0 bg-[#0B0D0F]">
            {src && (
              <iframe
                ref={iframeRef}
                title="FOUNDRY Notebook"
                src={src}
                onLoad={onFrameLoad}
                className="absolute inset-0 w-full h-full border-0"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
                allow="clipboard-read; clipboard-write"
              />
            )}
            {(load === "starting" || load === "loading") && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-400 bg-[#0B0D0F]/80 pointer-events-none">
                {load === "starting" ? "Starting Notebook…" : "Loading Notebook…"}
              </div>
            )}
            {load === "error" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#0B0D0F]">
                <div className="text-sm text-gray-200">Notebook isn't available right now</div>
                <div className="text-[11px] text-gray-500 max-w-xs break-words">{error}</div>
                <div className="flex gap-2">
                  <button
                    className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs flex items-center gap-1.5"
                    onClick={retry}
                  >
                    <RefreshCw size={12} /> Retry
                  </button>
                  <button
                    className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs flex items-center gap-1.5"
                    onClick={openInSlateWindow}
                  >
                    <ExternalLink size={12} /> Open in Slate window
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!isMinimized && !isExpanded && (
          <div
            className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize"
            style={{ background: "linear-gradient(135deg, transparent 50%, rgba(255,255,255,0.25) 50%)" }}
            onMouseDown={onResizeMouseDown}
            title="Resize"
          />
        )}
      </div>
    </>
  );
};

export default LessonNotebookPanel;
