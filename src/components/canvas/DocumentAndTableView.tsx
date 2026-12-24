/**
 * Foundry Stage 5 — Document Card & Table Element Renderers
 * Phase 2 — document-card elements carrying a SlateDocumentReference render
 * provider-aware layout (provider badge, status, open-in-Slate-Notes).
 * Phase 3 — four display modes (Compact/Preview/Expanded/Workflow), header
 * controls (display-mode menu, refresh, duplicate, remove), and read-only
 * document content rendering reusing the Slate host's existing Notion block
 * service and the HtmlCardView DOMPurify sanitizer.
 * Phase 5 — synchronization status indicator on every display mode, driven by
 * DocumentSyncService (metadata-only change detection + deduplicated refresh).
 * Refreshing a card never recreates it or resets position/connections.
 */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  ExternalLink,
  FileText,
  Table as TableIcon,
  BookOpen,
  MoreHorizontal,
  Check,
  RefreshCw,
  Copy,
  Trash2,
  Loader2,
  WifiOff,
  ShieldAlert,
  LayoutGrid,
  Rows,
  BookOpenCheck,
  GitBranch,
} from "lucide-react";
import { BoardElement, DocumentDisplayMode } from "../../types";
import { buildDisplayModeSwitchPatch } from "../../utils/displaySizes";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { NOTEBOOK_PAGES_EVENT, NOTEBOOK_OPEN_PAGE_EVENT } from "../../services/slateLibrary/notebookPageStore";
import { openDocumentInSlateNotes, slateProviderLabel, slateProviderColor } from "../../services/slateLibrary/SlateLibraryService";
import {
  getDocumentContent,
  peekDocumentContent,
  DocumentContentResult,
} from "../../services/slateLibrary/SlateDocumentContentService";
import {
  documentSyncService,
  syncKeyOf,
  DocumentSyncState,
  DocumentSyncStatus,
} from "../../services/slateLibrary/DocumentSyncService";
import { DocumentBlocksView, DocumentHtmlView } from "./DocumentContentRenderer";
import { FOUNDRY_Z_LAYERS } from "../../theme";

const PROVIDER_STATUS_COLOR: Record<string, string> = {
  connected: "#4ade80",
  live: "#4ade80",
  ready: "#4ade80",
  degraded: "#fbbf24",
  offline: "#f87171",
  unavailable: "#f87171",
  disconnected: "#f87171",
  "no_token": "#f87171",
  "url-only": "#7FB5FF",
  local: "#9ecbff",
};

function statusColor(status?: string): string {
  if (!status) return "#8b949e";
  return PROVIDER_STATUS_COLOR[status.toLowerCase()] || "#8b949e";
}

const CONTENT_CAPABLE_PROVIDERS = new Set(["notion", "slate-notes", "notebook"]);

// Phase 5 — synchronization status presentation. Only statuses backed by
// actual provider information are ever produced by DocumentSyncService.
const SYNC_STATUS_META: Record<DocumentSyncStatus, { label: string; color: string }> = {
  synced: { label: "Synced", color: "#4ade80" },
  updated: { label: "Updated", color: "#fbbf24" },
  syncing: { label: "Syncing", color: "#7FB5FF" },
  stale: { label: "Stale", color: "#fbbf24" },
  offline: { label: "Offline", color: "#f87171" },
  restricted: { label: "Restricted", color: "#f87171" },
  missing: { label: "Missing", color: "#f87171" },
  error: { label: "Error", color: "#f87171" },
};

function timeAgo(ts: number, now: number): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} second${s === 1 ? "" : "s"} ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

const DISPLAY_MODES: Array<{ id: DocumentDisplayMode; label: string; icon: React.ComponentType<{ size?: number }> }> = [
  { id: "compact", label: "Compact", icon: Rows },
  { id: "preview", label: "Preview", icon: LayoutGrid },
  { id: "expanded", label: "Expanded", icon: BookOpenCheck },
  { id: "workflow", label: "Workflow", icon: GitBranch },
];

function StatusBanner({ status, isDarkMode, onRefresh }: { status: "stale" | "offline" | "unauthorized"; isDarkMode: boolean; onRefresh: () => void }) {
  const copy: Record<string, { icon: React.ReactNode; text: string }> = {
    stale: { icon: <RefreshCw size={10} />, text: "Content may be out of date" },
    offline: { icon: <WifiOff size={10} />, text: "Slate host offline — showing reference only" },
    unauthorized: { icon: <ShieldAlert size={10} />, text: "Access limited — open source to view" },
  };
  const c = copy[status];
  return (
    <div
      className="flex items-center justify-between gap-2 text-[9px] px-2 py-1 border-b shrink-0 bg-[var(--su-warning-soft)] text-[var(--su-warning)] border-[var(--su-warning)]/25"
    >
      <span className="flex items-center gap-1 truncate">{c.icon} {c.text}</span>
      {status !== "unauthorized" && (
        <button onMouseDown={(e) => e.stopPropagation()} onClick={onRefresh} className="underline hover:no-underline shrink-0">
          Refresh
        </button>
      )}
    </div>
  );
}

export const DocumentCardView: React.FC<{
  element: BoardElement;
  isDarkMode?: boolean;
  isSelected?: boolean;
  onUpdateElement?: (id: string, partial: Partial<BoardElement>) => void;
  onDeleteElement?: (id: string) => void;
  onDuplicateElement?: (id: string) => void;
  onBeginWorkflowConnection?: (elementId: string, anchor: "top" | "bottom" | "left" | "right") => void;
}> = ({ element, isDarkMode = true, isSelected = false, onUpdateElement, onDeleteElement, onDuplicateElement, onBeginWorkflowConnection }) => {
  const [openState, setOpenState] = useState<"idle" | "opening" | "failed">("idle");
  const [menuOpen, setMenuOpen] = useState(false);
  // The options menu is drawn through a portal at a screen position, so the card's overflow:hidden cannot clip it.
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const menuAnchorRef = useRef<HTMLButtonElement | null>(null);
  const [content, setContent] = useState<DocumentContentResult | null>(null);
  const ref = element.slateDocument;
  const mode: DocumentDisplayMode = element.documentDisplayMode || "compact";
  const needsContent = mode === "preview" || mode === "expanded";
  const contentCapable = !!ref && CONTENT_CAPABLE_PROVIDERS.has(ref.provider);

  // Phase 5 — synchronization state for this card's document. Cards
  // referencing the same document share one canonical sync state, so a single
  // refresh updates every applicable card without redundant requests.
  const [syncState, setSyncState] = useState<DocumentSyncState | undefined>(() =>
    ref ? documentSyncService.getState(ref) : undefined
  );
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!ref) return;
    documentSyncService.watch(ref);
    const key = syncKeyOf(ref);
    setSyncState(documentSyncService.getState(ref));
    const unsub = documentSyncService.subscribe(key, (s) => setSyncState(s));
    return () => {
      unsub();
      documentSyncService.unwatch(ref);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.provider, ref?.documentId]);

  // Re-render "last checked … ago" periodically while a sync state exists.
  useEffect(() => {
    if (!syncState) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!syncState]);

  // Content delivered by a sync-service refresh (single shared request) —
  // updates every card referencing this document.
  useEffect(() => {
    const lc = syncState?.lastContent;
    if (lc?.fetchedAt) setContent(lc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState?.lastContent?.fetchedAt]);

  // When the source changed and this card displays content, pull the fresh
  // content once (deduplicated across cards by DocumentSyncService).
  useEffect(() => {
    if (!ref || !contentCapable || !needsContent) return;
    if (syncState?.status === "updated") void documentSyncService.refreshContent(ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState?.status, needsContent, contentCapable, ref?.provider, ref?.documentId]);

  // Source title rename: adopt it only when the card title was not
  // user-customized (empty, or still equal to the previously known title).
  // Position, dimensions, connections and grouping are never touched.
  useEffect(() => {
    if (!ref || !syncState?.title) return;
    const current = element.title || "";
    const adoptable = !current || (!!syncState.previousTitle && current === syncState.previousTitle);
    if (adoptable && current !== syncState.title) {
      onUpdateElement?.(element.id, { title: syncState.title });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState?.title, syncState?.previousTitle]);

  const openSource = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (ref?.provider === "notebook") {
        // Lesson Notebook pages open in the Lesson Notebook panel, on that page.
        window.dispatchEvent(new CustomEvent(NOTEBOOK_OPEN_PAGE_EVENT, { detail: { pageId: ref.documentId } }));
        return;
      }
      if (ref) {
        setOpenState("opening");
        void openDocumentInSlateNotes(ref).then((ok) => {
          setOpenState(ok ? "idle" : "failed");
          if (!ok && ref.sourceUrl) {
            try { window.open(ref.sourceUrl, "_blank", "noopener"); } catch {}
          }
        });
        return;
      }
      const docId = element.documentId || element.sourceDocumentIds?.[0];
      if (docId) {
        canvasIntelligenceService.getAdapter()?.openSourceDocument?.(docId);
      }
    },
    [ref, element.documentId, element.sourceDocumentIds]
  );

  const openOriginalSource = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (ref?.sourceUrl) {
      try { window.open(ref.sourceUrl, "_blank", "noopener"); } catch {}
    }
  }, [ref]);

  // Lazy-load content only for Preview/Expanded modes, reusing a warm cache
  // instantly and never re-fetching on pan/zoom/resize (no zoom/position
  // dependency in this effect).
  useEffect(() => {
    if (!ref || !needsContent || !contentCapable) return;
    const warm = peekDocumentContent(ref);
    if (warm) setContent(warm);
    else setContent({ status: "loading", fetchedAt: Date.now() });
    let cancelled = false;
    void getDocumentContent(ref).then((res) => {
      if (!cancelled) setContent(res);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.provider, ref?.documentId, needsContent, contentCapable]);

  // Notebook pages change inside the Notebook panel; follow those edits live.
  useEffect(() => {
    if (!ref || ref.provider !== "notebook") return;
    const onUpdate = (ev: Event) => {
      const ids = ((ev as CustomEvent).detail?.ids || []) as string[];
      if (ids.length && !ids.includes(ref.documentId)) return;
      void getDocumentContent(ref, { force: true }).then((res) => setContent(res));
    };
    window.addEventListener(NOTEBOOK_PAGES_EVENT, onUpdate);
    return () => window.removeEventListener(NOTEBOOK_PAGES_EVENT, onUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.provider, ref?.documentId]);

  // Phase 5 — refresh routes through DocumentSyncService so all cards
  // referencing the same document update from one deduplicated request.
  const refresh = useCallback(() => {
    if (!ref) return;
    setContent({ status: "loading", fetchedAt: Date.now() });
    void documentSyncService.refreshDocument(ref).then((res) => {
      if (res) setContent(res);
    });
  }, [ref]);

  // UI-STD-001 Phase 7: switching modes records the outgoing mode's size and
  // restores the incoming mode's stored size (independent dimensions per mode).
  const setMode = (next: DocumentDisplayMode) => {
    onUpdateElement?.(element.id, buildDisplayModeSwitchPatch(element, next));
    setMenuOpen(false);
  };

  // Stop the canvas from panning/zooming while the user interacts with
  // content scrolled *inside* an Expanded card.
  const stopCanvasGesture = (e: React.SyntheticEvent) => e.stopPropagation();

  // Phase 5 — shared card footer for all display modes: synchronization
  // status chip (only when the provider exposes metadata change detection),
  // last-checked time, deduplicated refresh action, and open-source action.
  const renderCardFooter = (providerStatus: string | undefined, openLabel: string) => {
    const meta = syncState ? SYNC_STATUS_META[syncState.status] : null;
    const dotColor = meta ? meta.color : statusColor(providerStatus);
    return (
      <div className="pt-1 border-t border-[var(--su-border)] shrink-0">
        <div className="flex items-center justify-between text-[10px]">
          <span className="flex items-center gap-2" style={{ color: dotColor }} title={syncState?.error || providerStatus || ""}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
            {meta ? meta.label.toUpperCase() : providerStatus ? providerStatus.toUpperCase() : "REFERENCE"}
          </span>
          <span className="flex items-center gap-2 shrink-0">
            {contentCapable && (
              <button
                onClick={refresh}
                onMouseDown={(e) => e.stopPropagation()}
                className="flex items-center gap-1 text-[var(--su-accent)] hover:underline cursor-pointer"
                title="Refresh document"
              >
                <RefreshCw size={10} className={syncState?.status === "syncing" ? "animate-spin" : ""} />
                Refresh
              </button>
            )}
            <button onClick={openSource} onMouseDown={(e) => e.stopPropagation()} className="text-[var(--su-accent)] hover:underline cursor-pointer">
              {openLabel}
            </button>
          </span>
        </div>
        {meta && syncState && (
          <div className="text-[9px] text-[var(--su-text-muted)] mt-0.5 truncate">
            Last checked: {timeAgo(syncState.lastCheckedAt, nowTick)}
            {syncState.changeSummary.length > 0 && (
              <span className="text-[var(--su-warning)]"> · {syncState.changeSummary[0]}</span>
            )}
          </div>
        )}
      </div>
    );
  };

  // ---- Phase 2/3: Slate Notes library document card ----
  if (ref) {
    const provider = slateProviderLabel(ref.provider);
    const accent = slateProviderColor(ref.provider);
    const status = ref.status || (ref.provider === "slate-notes" ? "local" : undefined);

    const headerControls = (
      <div className="flex items-center gap-1 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: statusColor(status) }} title={status || "unknown"} />
        <button
          onClick={openSource}
          disabled={openState === "opening"}
          className="p-1 rounded hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-accent)] cursor-pointer shrink-0 disabled:opacity-50 transition-colors"
          title={openState === "failed" ? "Open original source" : "Open Document in Slate Notes"}
        >
          <ExternalLink size={16} />
        </button>
        <div className="relative">
          <button
            ref={menuAnchorRef}
            onClick={() => {
              if (menuOpen) { setMenuOpen(false); return; }
              const r = menuAnchorRef.current?.getBoundingClientRect();
              if (r) setMenuPos({ top: r.bottom + 4, right: Math.max(0, window.innerWidth - r.right) });
              setMenuOpen(true);
            }}
            className="p-1 rounded hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] cursor-pointer shrink-0 transition-colors"
            title="Document options"
          >
            <MoreHorizontal size={16} />
          </button>
          {menuOpen && menuPos && createPortal(
            <>
              <div className="fixed inset-0" style={{ zIndex: FOUNDRY_Z_LAYERS.dialog }} onClick={() => setMenuOpen(false)} />
              <div
                className="foundry-menu sg-surface sg-layer-popover w-44 rounded-lg border border-[var(--su-border)] text-[var(--su-text-primary)] py-1 text-[11px]"
                style={{ position: "fixed", top: menuPos.top, right: menuPos.right, zIndex: FOUNDRY_Z_LAYERS.dialog + 1 }}
              >
                <div className="px-3 py-1 text-[9px] font-bold uppercase tracking-wider text-[var(--su-text-muted)]">Display Mode</div>
                {DISPLAY_MODES.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMode(m.id)}
                    className="foundry-menu-item w-full flex items-center justify-between gap-2 px-3 py-1 hover:bg-[var(--su-glass-bg-control-hover)] text-left"
                  >
                    <span className="flex items-center gap-2"><m.icon size={16} /> {m.label}</span>
                    {mode === m.id && <Check size={16} className="text-[var(--su-success)]" />}
                  </button>
                ))}
                <div className="my-1 border-t border-[var(--su-border)]" />
                <button onClick={openSource} className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1 hover:bg-[var(--su-glass-bg-control-hover)] text-left">
                  <ExternalLink size={16} /> Open in Slate Notes
                </button>
                {ref.sourceUrl && (
                  <button onClick={openOriginalSource} className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1 hover:bg-[var(--su-glass-bg-control-hover)] text-left">
                    <BookOpen size={16} /> Open Original Source
                  </button>
                )}
                {contentCapable && (
                  <button onClick={() => { refresh(); setMenuOpen(false); }} className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1 hover:bg-[var(--su-glass-bg-control-hover)] text-left">
                    <RefreshCw size={16} /> Refresh Document
                  </button>
                )}
                <button
                  onClick={() => { onDuplicateElement?.(element.id); setMenuOpen(false); }}
                  className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1 hover:bg-[var(--su-glass-bg-control-hover)] text-left"
                >
                  <Copy size={16} /> Duplicate Card
                </button>
                <div className="my-1 border-t border-[var(--su-border)]" />
                <button
                  onClick={() => { onDeleteElement?.(element.id); setMenuOpen(false); }}
                  className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1 hover:bg-[var(--su-error-soft)] text-[var(--su-error)] text-left"
                >
                  <Trash2 size={16} /> Remove from Board
                </button>
              </div>
            </>,
            document.body
          )}
        </div>
      </div>
    );

    return (
      <div
        className="foundry-document-card foundry-glass-content w-full h-full rounded-lg border border-[var(--su-border)] text-[var(--su-text-primary)] flex flex-col overflow-hidden shadow-lg select-none relative"
        style={{ borderLeftWidth: "4px", borderLeftColor: accent }}
      >
        {/* Workflow mode: draggable connection handles at edge midpoints.
            Phase 4 — dragging one onto another document opens the Create
            Connection menu (Canvas.tsx handleBeginWorkflowConnection). */}
        {mode === "workflow" && (
          <>
            {([
              { anchor: "top" as const, style: { left: "50%", top: "-6px", transform: "translateX(-50%)" } },
              { anchor: "bottom" as const, style: { left: "50%", top: "calc(100% - 6px)", transform: "translateX(-50%)" } },
              { anchor: "left" as const, style: { top: "50%", left: "-6px", transform: "translateY(-50%)" } },
              { anchor: "right" as const, style: { top: "50%", left: "calc(100% - 6px)", transform: "translateY(-50%)" } },
            ]).map(({ anchor, style }) => (
              <span
                key={anchor}
                className="absolute w-3 h-3 rounded-full border-2 cursor-crosshair hover:scale-125 transition-transform"
                style={{ ...style, borderColor: accent, backgroundColor: "var(--su-bg-panel)", zIndex: 5 }}
                title="Drag to connect"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onBeginWorkflowConnection?.(element.id, anchor);
                }}
              />
            ))}
          </>
        )}

        {/* Header: provider badge */}
        <div className="foundry-card-header h-8 px-3 border-b border-[var(--su-border)] bg-[var(--su-bg-surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen size={16} style={{ color: accent }} className="shrink-0" />
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: accent }}>
              {provider}
            </span>
          </div>
          {headerControls}
        </div>

        {/* Status banner for stale/offline/unauthorized content states. */}
        {needsContent && content && (content.status === "stale" || content.status === "offline" || content.status === "unauthorized") && (
          <StatusBanner status={content.status} isDarkMode={isDarkMode} onRefresh={refresh} />
        )}

        {/* ---- Compact / Workflow body (identical layout) ---- */}
        {(mode === "compact" || mode === "workflow") && (
          <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-hidden">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{element.title || ref.title || "Untitled document"}</div>
              {(ref.path || element.content) && (
                <div className="text-[10px] text-slate-500 truncate mt-0.5">{ref.path || element.content}</div>
              )}
            </div>
            {renderCardFooter(status, openState === "failed" ? "Open Source ↗" : "Open Document ↗")}
          </div>
        )}

        {/* ---- Preview body: excerpt + task summary ---- */}
        {mode === "preview" && (
          <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-hidden">
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate mb-1">{element.title || ref.title || "Untitled document"}</div>
              {!contentCapable ? (
                <p className="text-[11px] text-slate-500 italic">No content preview available for this provider.</p>
              ) : !content || content.status === "loading" ? (
                <div className="flex items-center gap-2 text-[10px] text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading document…</div>
              ) : content.status === "unavailable" ? (
                <p className="text-[11px] text-slate-500 italic">Content unavailable — reference preserved.</p>
              ) : (
                <>
                  <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-3">{content.excerpt || "No preview text."}</p>
                  {content.taskSummary && (
                    <p className="text-[10px] text-emerald-400 mt-1">Tasks: {content.taskSummary.done}/{content.taskSummary.total} completed</p>
                  )}
                </>
              )}
            </div>
            {renderCardFooter(status, "Open Document ↗")}
          </div>
        )}

        {/* ---- Expanded body: scrollable full content ---- */}
        {mode === "expanded" && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-3 pt-2 pb-1 shrink-0">
              <div className="text-xs font-semibold truncate">{element.title || ref.title || "Untitled document"}</div>
            </div>
            <div
              className="foundry-scroll-area flex-1 overflow-y-auto px-3 pb-2 cursor-auto"
              onWheel={stopCanvasGesture}
              onPointerDown={stopCanvasGesture}
              onMouseDown={stopCanvasGesture}
              onTouchStart={stopCanvasGesture}
            >
              {!contentCapable ? (
                <p className="text-[11px] text-slate-500 italic">No content rendering available for this provider — open the original source.</p>
              ) : !content || content.status === "loading" ? (
                <div className="flex items-center gap-2 text-[11px] text-slate-500 py-3"><Loader2 size={16} className="animate-spin" /> Loading document…</div>
              ) : content.status === "unavailable" ? (
                <p className="text-[11px] text-slate-500 italic">Content unavailable — reference and connections preserved.</p>
              ) : content.blocks ? (
                <DocumentBlocksView blocks={content.blocks} isDarkMode={isDarkMode} />
              ) : content.html ? (
                <DocumentHtmlView html={content.html} isDarkMode={isDarkMode} />
              ) : (
                <p className="text-[11px] text-slate-500 italic">No content.</p>
              )}
            </div>
            <div className="px-3 pb-1.5 shrink-0">
              {renderCardFooter(status, "Open in Slate Notes ↗")}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Legacy document card (no Slate reference) ----
  return (
    <div
      className="foundry-document-card foundry-glass-content w-full h-full rounded-lg border border-[var(--su-border)] text-[var(--su-text-primary)] flex flex-col overflow-hidden shadow-lg select-none"
      style={{ borderLeftWidth: "4px", borderLeftColor: element.strokeColor || "var(--su-accent)" }}
    >
      <div className="foundry-card-header h-8 px-3 border-b border-[var(--su-border)] bg-[var(--su-bg-surface)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={16} className="text-[var(--su-accent)] shrink-0" />
          <span className="text-xs font-semibold truncate">{element.title || "Source Document"}</span>
        </div>
        {(element.documentId || element.sourceDocumentIds?.length) && (
          <button
            onClick={openSource}
            onMouseDown={(e) => e.stopPropagation()}
            className="p-1 rounded hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-accent)] cursor-pointer shrink-0 transition-colors"
            title="Open Source Document"
          >
            <ExternalLink size={16} />
          </button>
        )}
      </div>
      <div className="flex-1 p-3 flex flex-col justify-between gap-2 overflow-hidden">
        <p className="text-[11px] text-[var(--su-text-secondary)] line-clamp-4 leading-relaxed">
          {element.content || "Linked academic or workspace reference document."}
        </p>
        <div className="flex items-center justify-between text-[10px] text-[var(--su-text-muted)] pt-1 border-t border-[var(--su-border)]">
          <span>{element.courseId || "Workspace Source"}</span>
          <span className="font-mono truncate max-w-[120px]">
            {element.documentId || "reference"}
          </span>
        </div>
      </div>
    </div>
  );
};

export const TableElementView: React.FC<{
  element: BoardElement;
  isDarkMode?: boolean;
}> = ({ element }) => {
  const headers = element.tableData?.headers || ["Column 1", "Column 2"];
  const rows = element.tableData?.rows || [];

  return (
    <div className="foundry-table-card foundry-glass-content w-full h-full rounded-lg border border-[var(--su-border)] text-[var(--su-text-primary)] flex flex-col overflow-hidden shadow-lg select-none">
      <div className="foundry-card-header h-8 px-3 border-b border-[var(--su-border)] bg-[var(--su-bg-surface)] flex items-center gap-2 shrink-0">
        <TableIcon size={16} className="text-[var(--su-success)] shrink-0" />
        <span className="text-xs font-semibold truncate">{element.title || "Structured Table"}</span>
      </div>
      <div className="foundry-scroll-area flex-1 overflow-auto p-1.5">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th
                  key={i}
                  className="px-2 py-1.5 font-semibold border-b border-[var(--su-border)] text-[var(--su-accent)] bg-[var(--su-bg-surface)]"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={headers.length} className="px-2 py-3 text-center text-[var(--su-text-muted)]">
                  No rows
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-[var(--su-border)] hover:bg-[var(--su-glass-bg-control)]">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-2 py-1 text-[var(--su-text-primary)]">
                      {row[cIdx] ?? ""}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
