/**
 * Phase 2 — Slate Notes Library panel.
 *
 * Dockable/floating Foundry window that surfaces the canonical Slate Notes
 * document library (Slate Notes local docs, Notion, Obsidian, Google Docs
 * references) for browsing, searching and placing document-card elements
 * onto the active board. Read-only: Foundry never owns document content.
 */
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Search,
  RefreshCw,
  Plus,
  ExternalLink,
  Check,
  ChevronRight,
  ChevronDown,
  Folder,
  FileText,
  Link2,
  AlertTriangle,
  Loader2,
  X,
  Minimize2,
  Maximize2,
  BookOpen,
} from "lucide-react";
import { windowManager, FoundryWindow } from "../services/WindowManager";
import { FOUNDRY_Z_LAYERS } from "../theme";
import {
  getProviders,
  getNotionTree,
  searchNotion,
  getObsidianRoots,
  listObsidianDirectory,
  resolveDocumentUrl,
  listSlateNotesDocuments,
  searchSlateNotes,
  openDocumentInSlateNotes,
  slateProviderLabel,
  slateProviderColor,
  SlateLibraryDocument,
  SlateLibraryProvider,
} from "../services/slateLibrary/SlateLibraryService";
import { SlateDocumentReference } from "../types";

export const SLATE_LIBRARY_WINDOW_ID = "slate-notes-library";
const DRAG_MIME = "application/x-slate-notes";
const RECENTS_KEY = "foundry:slate-library-recents";

type ProviderTab = "all" | "slate-notes" | "notion" | "obsidian" | "google-docs";

interface NotionNode {
  id: string;
  title: string;
  url?: string;
  icon?: { type?: string; value?: string } | null;
  parentId: string | null;
  lastEditedTime?: string | null;
  object?: string;
  depth: number;
}

function refKey(ref: Pick<SlateDocumentReference, "provider" | "documentId">): string {
  return `${ref.provider || ""}:${ref.documentId}`;
}

function toReference(doc: SlateLibraryDocument): SlateDocumentReference {
  return {
    documentId: doc.documentId,
    provider: doc.provider,
    title: doc.title,
    sourceUrl: doc.sourceUrl,
    icon: doc.icon,
    lastModified: doc.lastModified,
    path: doc.path,
    status: doc.status,
  };
}

function loadRecents(): SlateDocumentReference[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((r) => r && r.documentId) : [];
  } catch {
    return [];
  }
}

function pushRecent(ref: SlateDocumentReference) {
  try {
    const list = loadRecents().filter((r) => refKey(r) !== refKey(ref));
    list.unshift(ref);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
}

export function SlateNotesLibraryPanel() {
  const [winState, setWinState] = useState<FoundryWindow | null>(() =>
    windowManager.getWindow(SLATE_LIBRARY_WINDOW_ID)
  );

  const [providers, setProviders] = useState<Record<string, SlateLibraryProvider>>({});
  const [mode, setMode] = useState<string>("standalone");
  const [activeTab, setActiveTab] = useState<ProviderTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [localDocs, setLocalDocs] = useState<SlateLibraryDocument[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localLoading, setLocalLoading] = useState(false);

  const [notionItems, setNotionItems] = useState<NotionNode[]>([]);
  const [notionStatus, setNotionStatus] = useState<string | null>(null);
  const [notionLoading, setNotionLoading] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const [obsidianPath, setObsidianPath] = useState<string>("");
  const [obsidianEntries, setObsidianEntries] = useState<any[]>([]);
  const [obsidianParent, setObsidianParent] = useState<string | null>(null);
  const [obsidianError, setObsidianError] = useState<string | null>(null);
  const [obsidianLoading, setObsidianLoading] = useState(false);

  const [searchResults, setSearchResults] = useState<SlateLibraryDocument[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const [urlInput, setUrlInput] = useState("");
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [selected, setSelected] = useState<Map<string, SlateDocumentReference>>(new Map());
  const [recents, setRecents] = useState<SlateDocumentReference[]>([]);
  const [boardRefs, setBoardRefs] = useState<Set<string>>(new Set());
  const [toast, setToastMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const resizeStartRef = useRef({ w: 0, h: 0, x: 0, y: 0 });
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  // ---- windowManager registration (same pattern as StickyNotesPanel) ----
  useEffect(() => {
    if (!windowManager.getWindow(SLATE_LIBRARY_WINDOW_ID)) {
      const savedBounds = windowManager.getSavedLayout()?.windows?.[SLATE_LIBRARY_WINDOW_ID];
      windowManager.register({
        windowId: SLATE_LIBRARY_WINDOW_ID,
        appId: "slate-notes-library",
        title: "Slate Notes Library",
        displayMode: "floating",
        position: savedBounds?.position ?? { x: Math.max(20, window.innerWidth - 480), y: 80 },
        size: savedBounds?.size ?? { width: 420, height: 660 },
        state: savedBounds?.state === "minimized" ? "minimized" : "normal",
        visible: false,
        zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + 3,
        resizable: true,
        draggable: true,
        metadata: { autoPlacement: savedBounds?.autoPlacement ?? true },
      });
    }

    const syncState = () => {
      const w = windowManager.getWindow(SLATE_LIBRARY_WINDOW_ID);
      setWinState(w ? { ...w } : null);
    };
    windowManager.mount(SLATE_LIBRARY_WINDOW_ID, {
      onShow: syncState,
      onHide: syncState,
      onFocus: syncState,
      onMove: syncState,
      onResize: syncState,
      onMinimize: syncState,
      onRestore: syncState,
      onExpand: syncState,
      onClose: syncState,
    });
    const unsub = windowManager.subscribe(syncState);
    syncState();
    return () => {
      unsub();
      windowManager.unmount(SLATE_LIBRARY_WINDOW_ID);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Notify contextual controls only after this panel's new bounds have been
  // committed and measured. WindowManager events can otherwise arrive while
  // React is still rendering the previous rectangle.
  useEffect(() => {
    if (!winState?.visible) return;
    const frame = window.requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent("foundry:interface-layout-changed"));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [winState?.visible, winState?.position.x, winState?.position.y, winState?.size.width, winState?.size.height]);

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => windowManager.refreshAutoPlacement());
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // ---- data loading ----
  const refreshProviders = useCallback(async () => {
    const res = await getProviders();
    if (res.ok && res.data?.providers) {
      setProviders(res.data.providers);
      setMode(res.data.mode || "standalone");
    } else {
      setProviders({});
      setMode("standalone");
    }
  }, []);

  const refreshLocal = useCallback(async () => {
    setLocalLoading(true);
    setLocalError(null);
    const res = await listSlateNotesDocuments();
    setLocalLoading(false);
    if (res.ok && res.data) {
      setLocalDocs(res.data.documents || []);
      if (res.data.statuses) {
        // Surface provider statuses inside the slate-notes section header.
        const n = res.data.statuses["notion"];
        if (n) setNotionStatus(n.status || null);
      }
    } else {
      setLocalDocs([]);
      setLocalError(res.error || "Slate Notes unavailable");
    }
  }, []);

  const refreshNotion = useCallback(async (query?: string) => {
    const q = (query ?? debouncedQuery).trim();
    if (q) {
      setSearchLoading(true);
      const res = await searchNotion(q);
      setSearchLoading(false);
      if (res.ok && res.data) {
        const items = Array.isArray(res.data.results) ? res.data.results : Array.isArray(res.data.items) ? res.data.items : [];
        setSearchResults(items.map((it: any) => normalizeNotionResult(it)));
      } else {
        setSearchResults([]);
      }
      return;
    }
    setNotionLoading(true);
    const res = await getNotionTree();
    setNotionLoading(false);
    if (res.ok && res.data) {
      const items = Array.isArray(res.data.items) ? res.data.items : [];
      const status = res.data.status || res.data.mode;
      setNotionStatus(typeof status === "string" ? status : null);
      setNotionItems(buildNotionNodes(items));
      // Auto-expand top-level nodes (no parent or parent not in set)
      const ids = new Set(items.map((i: any) => String(i.id)));
      const roots = items.filter((i: any) => !i.parent?.pageId || !ids.has(i.parent.pageId));
      setExpanded(new Set(roots.slice(0, 12).map((i: any) => String(i.id))));
    } else {
      setNotionItems([]);
      setNotionStatus(res.data?.status || "OFFLINE");
    }
  }, [debouncedQuery]);

  const refreshObsidian = useCallback(async (path?: string) => {
    setObsidianLoading(true);
    setObsidianError(null);
    const target = path ?? obsidianPath;
    const res = await listObsidianDirectory(target);
    setObsidianLoading(false);
    if (res.ok && res.data) {
      setObsidianPath(res.data.path || target);
      setObsidianParent(res.data.parent ?? null);
      setObsidianEntries(Array.isArray(res.data.entries) ? res.data.entries : []);
    } else {
      setObsidianEntries([]);
      setObsidianError(res.error || "Obsidian vault unavailable");
    }
  }, [obsidianPath]);

  // Initial + visibility-triggered load
  const loadAll = useCallback(async () => {
    setRecents(loadRecents());
    await refreshProviders();
    await Promise.allSettled([refreshLocal(), refreshNotion()]);
    // Obsidian bootstrap happens in the providers effect below (needs roots).
  }, [refreshProviders, refreshLocal, refreshNotion]);

  useEffect(() => {
    if (winState?.visible) {
      void loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winState?.visible]);

  // Debounce search → provider searches + local filter happens client-side too
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    if (!winState?.visible) return;
    if (debouncedQuery.trim()) {
      void refreshNotion();
      // Slate Notes search via bridge (best effort)
      void searchSlateNotes(debouncedQuery).then((res) => {
        if (res.ok && res.data?.documents) {
          setLocalDocs((prev) => {
            const map = new Map(prev.map((d) => [refKey(d), d]));
            res.data!.documents!.forEach((d) => map.set(refKey(d), d));
            return Array.from(map.values());
          });
        }
      });
    } else {
      setSearchResults(null);
      void refreshNotion("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, winState?.visible]);

  // Obsidian bootstrap: when the provider reports connected and we have not
  // loaded a directory yet, resolve the first configured vault root.
  useEffect(() => {
    if (!winState?.visible) return;
    const obs = providers["obsidian"];
    const connected = obs && (obs.status === "connected" || obs.status === "CONNECTED" || obs.status === "READY");
    if (!connected || obsidianPath || obsidianEntries.length > 0 || obsidianLoading) return;
    let cancelled = false;
    void (async () => {
      const rootsRes = await getObsidianRoots();
      if (cancelled) return;
      const roots = Array.isArray(rootsRes.data?.roots) ? rootsRes.data.roots : [];
      const first = roots.find((r: any) => r?.path) || roots[0];
      if (first?.path) {
        await refreshObsidian(first.path);
      } else {
        setObsidianError("No Obsidian vault roots configured on the Slate host.");
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers, winState?.visible]);

  // Track which documents are already on the active board (dispatched by App)
  useEffect(() => {
    const onRefs = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as { refs?: string[] } | undefined;
      setBoardRefs(new Set(detail?.refs || []));
    };
    window.addEventListener("foundry:slate-board-refs", onRefs);
    return () => window.removeEventListener("foundry:slate-board-refs", onRefs);
  }, []);

  // Open requests from menus / context menu / bridge packets
  useEffect(() => {
    const open = () => {
      windowManager.open(SLATE_LIBRARY_WINDOW_ID);
      void loadAll();
    };
    window.addEventListener("foundry:open-slate-library", open);
    return () => window.removeEventListener("foundry:open-slate-library", open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAll]);

  // ---- selection helpers ----
  const toggleSelect = (ref: SlateDocumentReference) => {
    setSelected((prev) => {
      const next = new Map(prev);
      const key = refKey(ref);
      if (next.has(key)) next.delete(key);
      else next.set(key, ref);
      return next;
    });
  };

  const isSelected = (ref: SlateDocumentReference) => selected.has(refKey(ref));
  const isOnBoard = (ref: SlateDocumentReference) => boardRefs.has(refKey(ref));

  const insertReferences = useCallback(
    (refs: SlateDocumentReference[], position?: { x: number; y: number }) => {
      if (refs.length === 0) return;
      refs.forEach(pushRecent);
      setRecents(loadRecents());
      window.dispatchEvent(
        new CustomEvent("foundry:insert-slate-documents", {
          detail: { references: refs, position },
        })
      );
      setSelected(new Map());
      showToast(`Added ${refs.length} document${refs.length === 1 ? "" : "s"} to board`);
    },
    [showToast]
  );

  const handleAddSelected = () => {
    insertReferences(Array.from(selected.values()));
  };

  const handleInsertUrl = async () => {
    const url = urlInput.trim();
    if (!url || urlBusy) return;
    setUrlBusy(true);
    setUrlError(null);
    const res = await resolveDocumentUrl(url);
    setUrlBusy(false);
    if (res.ok && res.data?.reference) {
      setUrlInput("");
      insertReferences([res.data.reference]);
      if (res.data.degraded) showToast("Document placed — live lookup degraded");
    } else {
      setUrlError(res.error || "Could not resolve this URL");
    }
  };

  const handleOpenInSlateNotes = async (ref: SlateDocumentReference) => {
    const ok = await openDocumentInSlateNotes(ref);
    if (!ok) showToast("Slate Notes is not reachable — open it from the Slate shell");
  };

  // ---- drag & drop payload (shared MIME with Slate Notes navigator) ----
  const docDragProps = (ref: SlateDocumentReference) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      const payload = {
        kind: "docs",
        docs: [
          {
            source: ref.provider === "slate-notes" ? "local" : ref.provider,
            documentId: ref.documentId,
            title: ref.title,
            provider: ref.provider,
            sourceUrl: ref.sourceUrl,
            path: ref.path,
          },
        ],
      };
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
      e.dataTransfer.setData("text/plain", ref.title);
      e.dataTransfer.effectAllowed = "copy";
    },
  });

  // ---- window chrome drag/resize ----
  const isExpanded = winState?.state === "expanded";
  const renderLeft = isExpanded ? 12 : (winState?.position.x ?? 100);
  const renderTop = isExpanded ? 58 : (winState?.position.y ?? 70);
  const renderWidth = isExpanded ? Math.min(560, window.innerWidth - 24) : (winState?.size.width ?? 420);
  const renderHeight = isExpanded ? Math.max(420, window.innerHeight - 70) : (winState?.size.height ?? 660);

  const handleTitlebarMouseDown = (e: React.MouseEvent) => {
    if (!winState || winState.state === "expanded" || e.button !== 0) return;
    const win = windowManager.getWindow(SLATE_LIBRARY_WINDOW_ID);
    if (!win) return;
    setIsDragging(true);
    dragOffsetRef.current = { x: e.clientX - win.position.x, y: e.clientY - win.position.y };
    const onMove = (ev: MouseEvent) => {
      windowManager.move(SLATE_LIBRARY_WINDOW_ID, {
        x: ev.clientX - dragOffsetRef.current.x,
        y: ev.clientY - dragOffsetRef.current.y,
      });
    };
    const onUp = () => {
      setIsDragging(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    if (!winState || e.button !== 0) return;
    e.stopPropagation();
    const win = windowManager.getWindow(SLATE_LIBRARY_WINDOW_ID);
    if (!win) return;
    setIsResizing(true);
    resizeStartRef.current = { w: win.size.width, h: win.size.height, x: e.clientX, y: e.clientY };
    const onMove = (ev: MouseEvent) => {
      const nw = Math.max(320, resizeStartRef.current.w + (ev.clientX - resizeStartRef.current.x));
      const nh = Math.max(360, resizeStartRef.current.h + (ev.clientY - resizeStartRef.current.y));
      windowManager.resize(SLATE_LIBRARY_WINDOW_ID, { width: nw, height: nh });
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // ---- derived lists ----
  const q = debouncedQuery.trim().toLowerCase();

  const filteredLocal = useMemo(() => {
    if (!q) return localDocs;
    return localDocs.filter(
      (d) => d.title?.toLowerCase().includes(q) || d.path?.toLowerCase().includes(q)
    );
  }, [localDocs, q]);

  const notionChildren = useMemo(() => {
    const map = new Map<string | null, NotionNode[]>();
    notionItems.forEach((n) => {
      const list = map.get(n.parentId) || [];
      list.push(n);
      map.set(n.parentId, list);
    });
    return map;
  }, [notionItems]);

  const visibleNotion = useMemo(() => {
    if (searchResults) return searchResults.map((d) => ({ doc: d, node: null as NotionNode | null }));
    const out: { doc: SlateLibraryDocument | null; node: NotionNode }[] = [];
    const walk = (parentId: string | null, depth: number) => {
      (notionChildren.get(parentId) || []).forEach((node) => {
        out.push({ doc: null, node });
        if (expanded.has(node.id)) walk(node.id, depth + 1);
      });
    };
    walk(null, 0);
    return out;
  }, [notionChildren, expanded, searchResults]);

  const providerEnabled = (id: ProviderTab) => {
    if (id === "all") return true;
    const p = providers[id];
    if (!p) return id === "slate-notes"; // local docs may still work via bridge
    return p.status !== "disconnected" && p.status !== "unavailable" && p.status !== "NO_TOKEN" && p.status !== "OFFLINE";
  };

  const notionToRef = (node: NotionNode): SlateDocumentReference => ({
    documentId: node.id,
    provider: "notion",
    title: node.title || "Untitled",
    sourceUrl: node.url,
    icon: node.icon?.type === "emoji" ? node.icon.value : undefined,
    lastModified: node.lastEditedTime || undefined,
  });

  const obsidianToRef = (entry: any): SlateDocumentReference => ({
    documentId: String(entry.id || entry.path || entry.name || ""),
    provider: "obsidian",
    title: entry.name || entry.title || "Untitled",
    path: entry.path || undefined,
    sourceUrl: entry.path ? `obsidian://${entry.path}` : undefined,
    lastModified: entry.modifiedAt ? new Date(entry.modifiedAt).toISOString() : undefined,
  });

  const docToRef = (d: SlateLibraryDocument): SlateDocumentReference => toReference(d);

  if (!winState || !winState.visible) return null;
  const isMinimized = winState.state === "minimized";

  const renderDocRow = (ref: SlateDocumentReference, opts?: { indent?: number; trailing?: React.ReactNode }) => {
    const onBoard = isOnBoard(ref);
    const sel = isSelected(ref);
    return (
      <div
        key={refKey(ref)}
        {...docDragProps(ref)}
        className={`group flex items-center gap-2 px-2 py-1.5 rounded-md cursor-grab active:cursor-grabbing transition-colors ${
          sel ? "bg-[#667B63]/25" : "hover:bg-white/5"
        }`}
        style={{ paddingLeft: `${8 + (opts?.indent || 0) * 14}px` }}
        onClick={() => toggleSelect(ref)}
        title={`${ref.title} — drag to canvas or click to select`}
      >
        <input
          type="checkbox"
          checked={sel}
          onChange={() => toggleSelect(ref)}
          onClick={(e) => e.stopPropagation()}
          className="accent-[#667B63] shrink-0"
        />
        <span className="text-[13px] shrink-0 w-4 text-center">
          {ref.icon || (ref.provider === "notion" ? "N" : ref.provider === "obsidian" ? "O" : "≡")}
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-gray-100 truncate flex items-center gap-1.5">
            {ref.title}
            {onBoard && (
              <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300 shrink-0">on board</span>
            )}
          </div>
          <div className="text-[10px] text-gray-500 truncate">
            {slateProviderLabel(ref.provider)}
            {ref.path ? ` · ${ref.path}` : ""}
          </div>
        </div>
        <button
          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-white/10 text-gray-400 hover:text-white transition-opacity shrink-0"
          title="Open in Slate Notes"
          onClick={(e) => {
            e.stopPropagation();
            void handleOpenInSlateNotes(ref);
          }}
        >
          <ExternalLink size={12} />
        </button>
        {opts?.trailing}
      </div>
    );
  };

  return (
    <>
      {(isDragging || isResizing) && (
        <div
          className="fixed inset-0 bg-transparent select-none"
          style={{ zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 1, cursor: isResizing ? "nwse-resize" : "grabbing" }}
          onMouseUp={() => { setIsDragging(false); setIsResizing(false); }}
        />
      )}

      <div
        id="slate-notes-library-panel"
        data-foundry-floating-panel="true"
        data-foundry-window-id={SLATE_LIBRARY_WINDOW_ID}
        className="foundry-panel fixed flex flex-col bg-[#222427] text-gray-200 border border-[#35383C] rounded-lg shadow-2xl overflow-hidden select-none"
        style={{
          left: `${renderLeft}px`,
          top: `${renderTop}px`,
          width: `${renderWidth}px`,
          height: isMinimized ? "44px" : `${renderHeight}px`,
          zIndex: winState.zIndex,
        }}
        onMouseDown={() => windowManager.focus(SLATE_LIBRARY_WINDOW_ID)}
      >
        {/* Title bar */}
        <div
          className="foundry-panel-header h-11 px-3 flex items-center justify-between bg-[#292C30] border-b border-white/5 cursor-grab active:cursor-grabbing shrink-0"
          onMouseDown={handleTitlebarMouseDown}
        >
          <div className="flex items-center gap-2.5 pointer-events-none">
            <BookOpen size={15} className="text-[#9ecbff]" />
            <span className="text-xs font-medium text-gray-200 tracking-tight">Slate Notes Library</span>
            {mode === "standalone" && (
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">standalone</span>
            )}
          </div>
          <div className="flex items-center gap-1" onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            <div className="w-[1px] h-4 bg-[#383838] mx-0.5" />
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => (winState.state === "minimized" ? windowManager.restore(SLATE_LIBRARY_WINDOW_ID) : windowManager.minimize(SLATE_LIBRARY_WINDOW_ID))}
              title={isMinimized ? "Restore" : "Minimize"}
            >
              <Minimize2 size={13} />
            </button>
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => (winState.state === "expanded" ? windowManager.restore(SLATE_LIBRARY_WINDOW_ID) : windowManager.expand?.(SLATE_LIBRARY_WINDOW_ID))}
              title="Expand / Reset"
            >
              <Maximize2 size={13} />
            </button>
            <div className="w-[1px] h-4 bg-[#383838] mx-0.5" />
            <button
              className="w-8 h-7 rounded flex items-center justify-center text-gray-300 hover:bg-red-600 hover:text-white transition-colors"
              onClick={() => windowManager.close(SLATE_LIBRARY_WINDOW_ID)}
              title="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {!isMinimized && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Search + URL insert */}
            <div className="p-2.5 border-b border-white/5 space-y-2 shrink-0">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/10">
                {searchLoading || notionLoading || localLoading ? (
                  <Loader2 size={13} className="animate-spin text-gray-400 shrink-0" />
                ) : (
                  <Search size={13} className="text-gray-400 shrink-0" />
                )}
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Slate Notes library…"
                  className="bg-transparent border-none outline-none w-full text-xs text-gray-200 placeholder:text-gray-500"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery("")} className="text-gray-500 hover:text-gray-300">
                    <X size={12} />
                  </button>
                )}
                <button
                  onClick={() => void loadAll()}
                  className="p-0.5 rounded hover:bg-white/10 text-gray-400 hover:text-white"
                  title="Refresh library"
                >
                  <RefreshCw size={12} />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1.5 flex-1 px-2 py-1 rounded-lg bg-black/20 border border-white/10">
                  <Link2 size={12} className="text-gray-500 shrink-0" />
                  <input
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void handleInsertUrl()}
                    placeholder="Paste Notion / Google Docs URL…"
                    className="bg-transparent border-none outline-none w-full text-[11px] text-gray-300 placeholder:text-gray-600"
                  />
                </div>
                <button
                  onClick={() => void handleInsertUrl()}
                  disabled={urlBusy || !urlInput.trim()}
                  className="px-2 py-1 rounded-md bg-[#667B63] text-white text-[11px] font-semibold hover:brightness-110 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {urlBusy ? "…" : "Add"}
                </button>
              </div>
              {urlError && <div className="text-[10px] text-red-300 px-1">{urlError}</div>}
            </div>

            {/* Provider tabs */}
            <div className="flex items-center gap-1 px-2.5 py-1.5 border-b border-white/5 shrink-0 overflow-x-auto">
              {(["all", "slate-notes", "notion", "obsidian", "google-docs"] as ProviderTab[]).map((tab) => {
                const p = tab === "all" ? null : providers[tab];
                const enabled = providerEnabled(tab);
                return (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === tab ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200 hover:bg-white/5"
                    } ${enabled ? "" : "opacity-50"}`}
                    title={p?.detail || tab}
                  >
                    {tab === "all" ? "All" : p?.label || slateProviderLabel(tab)}
                    {p && !enabled ? " ·" : ""}
                  </button>
                );
              })}
            </div>

            {/* Recents */}
            {!q && recents.length > 0 && activeTab === "all" && (
              <div className="px-2.5 pt-2 shrink-0">
                <div className="text-[9px] font-bold uppercase tracking-wider text-gray-500 px-1 pb-1">Recent</div>
                <div className="space-y-0.5 max-h-28 foundry-scroll-area overflow-y-auto">
                  {recents.slice(0, 6).map((ref) => renderDocRow(ref))}
                </div>
              </div>
            )}

            {/* Document list */}
            <div className="flex-1 foundry-scroll-area overflow-y-auto px-2 py-1.5 space-y-2">
              {(activeTab === "all" || activeTab === "slate-notes") && providerEnabled("slate-notes") && (
                <section>
                  <div className="flex items-center justify-between px-1 pb-1">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                      Slate Notes{localDocs.length ? ` · ${filteredLocal.length}` : ""}
                    </div>
                    {localError && (
                      <span className="text-[9px] text-amber-400 flex items-center gap-1">
                        <AlertTriangle size={9} /> {localError}
                      </span>
                    )}
                  </div>
                  {localLoading && localDocs.length === 0 ? (
                    <div className="text-[11px] text-gray-500 px-2 py-3 flex items-center gap-2">
                      <Loader2 size={12} className="animate-spin" /> Loading Slate Notes…
                    </div>
                  ) : filteredLocal.length === 0 ? (
                    <div className="text-[11px] text-gray-600 px-2 py-2">
                      {localError ? "Slate Notes unavailable — open Slate Notes to create local documents." : "No local documents."}
                    </div>
                  ) : (
                    filteredLocal.map((d) => renderDocRow(docToRef(d)))
                  )}
                </section>
              )}

              {(activeTab === "all" || activeTab === "notion") && providerEnabled("notion") && (
                <section>
                  <div className="flex items-center justify-between px-1 pb-1">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                      Notion{notionStatus ? ` · ${notionStatus}` : ""}
                    </div>
                    {notionLoading && <Loader2 size={11} className="animate-spin text-gray-500" />}
                  </div>
                  {notionStatus === "NO_TOKEN" || notionStatus === "OFFLINE" ? (
                    <div className="text-[11px] text-gray-600 px-2 py-2">
                      Notion is not connected on the Slate host.
                    </div>
                  ) : visibleNotion.length === 0 ? (
                    <div className="text-[11px] text-gray-600 px-2 py-2">
                      {q ? "No matching Notion pages." : "No Notion pages indexed yet."}
                    </div>
                  ) : searchResults ? (
                    searchResults.map((d) => renderDocRow(docToRef(d)))
                  ) : (
                    visibleNotion.map(({ node }) => {
                      const hasChildren = (notionChildren.get(node.id) || []).length > 0;
                      const isOpen = expanded.has(node.id);
                      const ref = notionToRef(node);
                      return (
                        <div key={node.id} className="flex items-center">
                          <button
                            className={`p-0.5 rounded hover:bg-white/10 text-gray-500 shrink-0 ${hasChildren ? "" : "invisible"}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpanded((prev) => {
                                const next = new Set(prev);
                                if (next.has(node.id)) next.delete(node.id);
                                else next.add(node.id);
                                return next;
                              });
                            }}
                          >
                            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                          </button>
                          <div className="flex-1 min-w-0">
                            {renderDocRow(ref, { indent: 0 })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </section>
              )}

              {(activeTab === "all" || activeTab === "obsidian") && providerEnabled("obsidian") && (
                <section>
                  <div className="flex items-center justify-between px-1 pb-1">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
                      Obsidian{obsidianPath ? ` · ${obsidianPath}` : ""}
                    </div>
                    {obsidianLoading && <Loader2 size={11} className="animate-spin text-gray-500" />}
                  </div>
                  {obsidianError ? (
                    <div className="text-[11px] text-gray-600 px-2 py-2 flex items-center gap-1.5">
                      <AlertTriangle size={11} className="text-amber-400" /> {obsidianError}
                    </div>
                  ) : (
                    <>
                      {obsidianParent !== null && (
                        <button
                          className="w-full text-left text-[11px] text-gray-400 hover:text-white px-2 py-1 rounded hover:bg-white/5 flex items-center gap-1.5"
                          onClick={() => void refreshObsidian(obsidianParent || "")}
                        >
                          <ChevronRight size={11} className="rotate-180" /> Parent folder
                        </button>
                      )}
                      {obsidianEntries.length === 0 && !obsidianLoading ? (
                        <div className="text-[11px] text-gray-600 px-2 py-2">Vault is empty or path unavailable.</div>
                      ) : (
                        obsidianEntries.map((entry: any, i: number) => {
                          const isDir = entry.isDirectory || entry.kind === "directory" || entry.type === "directory";
                          if (isDir) {
                            return (
                              <button
                                key={entry.id || entry.path || i}
                                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-white/5 text-left"
                                onClick={() => void refreshObsidian(entry.path || entry.id)}
                              >
                                <Folder size={13} className="text-amber-300/80 shrink-0" />
                                <span className="text-xs text-gray-300 truncate flex-1">{entry.name}</span>
                                <ChevronRight size={12} className="text-gray-600" />
                              </button>
                            );
                          }
                          return renderDocRow(obsidianToRef(entry));
                        })
                      )}
                    </>
                  )}
                </section>
              )}

              {activeTab === "google-docs" && (
                <section>
                  <div className="text-[11px] text-gray-500 px-2 py-3 leading-relaxed">
                    Google Docs are placed by URL. Paste a docs.google.com link above, or drag a document
                    reference from another provider — Foundry stores a reference card only.
                  </div>
                </section>
              )}

              {!q && activeTab === "all" && filteredLocal.length === 0 && notionItems.length === 0 && obsidianEntries.length === 0 && (
                <div className="text-[11px] text-gray-600 px-2 py-6 text-center">
                  No documents found. Connect providers in Slate Settings → APIs, or open Slate Notes.
                </div>
              )}
            </div>

            {/* Footer: selection actions */}
            <div className="border-t border-white/5 p-2 flex items-center justify-between shrink-0">
              <div className="text-[10px] text-gray-500 px-1">
                {selected.size > 0 ? `${selected.size} selected` : "Click rows to select · drag to canvas"}
              </div>
              <button
                onClick={handleAddSelected}
                disabled={selected.size === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#667B63] text-white text-xs font-semibold hover:brightness-110 disabled:opacity-40 cursor-pointer"
              >
                <Plus size={13} /> Add to Board
              </button>
            </div>
          </div>
        )}

        {/* Resize handle */}
        {!isMinimized && (
          <div
            className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
            onMouseDown={handleResizeMouseDown}
            title="Resize"
          />
        )}

        {toast && (
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#2a2f36] border border-white/10 text-[11px] text-gray-200 shadow-xl pointer-events-none">
            {toast}
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Notion payload normalization (mirrors server normalizeSearchResult fields)
// ---------------------------------------------------------------------------
function normalizeNotionResult(item: any): SlateLibraryDocument {
  return {
    documentId: String(item.id || ""),
    provider: "notion",
    title: item.title || "Untitled",
    sourceUrl: item.url || undefined,
    icon: item.icon?.type === "emoji" ? item.icon.value : undefined,
    lastModified: item.lastEditedTime || item.last_edited_time || undefined,
    parentId: item.parent?.pageId || item.parent?.page_id || null,
    object: item.object,
  };
}

function buildNotionNodes(items: any[]): NotionNode[] {
  const idSet = new Set(items.map((i) => String(i.id)));
  return items
    .filter((i) => i && i.id && !i.archived && !i.inTrash)
    .map((i) => {
      const parentId = i.parent?.pageId || i.parent?.page_id || null;
      return {
        id: String(i.id),
        title: i.title || "Untitled",
        url: i.url,
        icon: i.icon,
        parentId: parentId && idSet.has(String(parentId)) ? String(parentId) : null,
        lastEditedTime: i.lastEditedTime || i.last_edited_time || null,
        object: i.object,
        depth: 0,
      };
    });
}
