import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, ExternalLink, RefreshCw } from "lucide-react";
import { windowManager } from "../services/WindowManager";
import { StateMessage } from "./ui/StateMessage";
import { FloatingPanelFrame, useFloatingWindow } from "./FloatingPanelFrame";
import { NOTEBOOK_OPEN_PAGE_EVENT } from "../services/slateLibrary/notebookPageStore";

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
  const winState = useFloatingWindow({
    windowId: LESSON_NOTEBOOK_WINDOW_ID,
    appId: "lesson-notebook",
    title: "Lesson Notebook",
    defaultPosition: () => ({ x: Math.max(20, window.innerWidth - 560), y: 70 }),
    defaultSize: () => ({ width: 520, height: Math.min(680, Math.max(420, window.innerHeight - 110)) }),
    zOffset: 4,
  });
  const [load, setLoad] = useState<LoadState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const originRef = useRef<string>("");
  const pendingRef = useRef<LessonNotebookRef | null>(null);
  const loadedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    panelMounted = true;
    return () => {
      panelMounted = false;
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

  const openWithRef = useRef(openWith);
  openWithRef.current = openWith;

  // A notebook card on the canvas asks for its page: open the panel, then tell the Notebook which page.
  useEffect(() => {
    const onOpenPage = (e: Event) => {
      const pageId = String(((e as CustomEvent).detail || {}).pageId || "");
      if (!pageId) return;
      if (!loadedRef.current) openWithRef.current({} as LessonNotebookRef);
      else {
        if (windowManager.getWindow(LESSON_NOTEBOOK_WINDOW_ID)?.state === "minimized") windowManager.restore(LESSON_NOTEBOOK_WINDOW_ID);
        windowManager.open(LESSON_NOTEBOOK_WINDOW_ID);
        windowManager.focus(LESSON_NOTEBOOK_WINDOW_ID);
      }
      [0, 800, 2500, 5000].forEach((d) =>
        window.setTimeout(() => {
          const win = iframeRef.current?.contentWindow;
          if (win) { try { win.postMessage({ type: "foundry:notebook-open-page", pageId }, "*"); } catch { /* frame gone */ } }
        }, d),
      );
    };
    window.addEventListener(NOTEBOOK_OPEN_PAGE_EVENT, onOpenPage);
    return () => window.removeEventListener(NOTEBOOK_OPEN_PAGE_EVENT, onOpenPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  if (!winState) return null;
  const isMinimized = winState.state === "minimized";

  return (
    <FloatingPanelFrame
      id="lesson-notebook-panel"
      windowId={LESSON_NOTEBOOK_WINDOW_ID}
      winState={winState}
      title="Lesson Notebook"
      icon={<BookOpen size={15} className="text-[#9ecbff]" />}
      minWidth={360}
      minHeight={360}
      expandedMaxWidth={900}
      keepMounted
      bodyClassName="relative flex-1 min-h-0 bg-[#0B0D0F] rounded-b-lg overflow-hidden"
      actions={
        <button
          className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
          onClick={openInSlateWindow}
          title="Open in a Slate window instead"
          aria-label="Open in a Slate window instead"
        >
          <ExternalLink size={13} />
        </button>
      }
    >
      {!isMinimized && src && (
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
        <div className="absolute inset-0 flex items-center justify-center p-4 bg-[#0B0D0F]/80 pointer-events-none">
          <StateMessage kind="loading" title={load === "starting" ? "Starting Notebook…" : "Loading Notebook…"} />
        </div>
      )}
      {load === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#0B0D0F]">
          <StateMessage
            kind="error"
            title="Notebook isn't available right now"
            message={error || undefined}
            actionLabel="Retry"
            onAction={retry}
          />
          <button className="su-btn" onClick={openInSlateWindow}>
            <ExternalLink size={12} /> Open in Slate window
          </button>
        </div>
      )}
    </FloatingPanelFrame>
  );
};

export default LessonNotebookPanel;
