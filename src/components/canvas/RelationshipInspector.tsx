/**
 * Foundry Stage 5 — Compact Relationship Inspector (Phase 42.4)
 * Displays incoming, outgoing, and AI-proposed semantic relationships for selected
 * canvas objects, allowing one-click approval/rejection or manual typed linking.
 * Phase 4 — per-relationship editing (type/description/direction) and a
 * Validate Workflow pass (Section 5 and Section 8 of the Phase 4 brief).
 * Phase 5 — Document Sync information for the selected document card
 * (provider, status, revisions, board references) reusing DocumentSyncService.
 */
import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowLeftRight, Check, GitBranch, Pencil, Plus, ShieldAlert, Trash2, X, AlertTriangle, RefreshCw } from "lucide-react";
import { BoardElement, CanvasRelationship, RelationshipType } from "../../types";
import {
  ALL_RELATIONSHIP_TYPES,
  relationshipEngine,
  RelationshipSuggestionDraft,
  workflowLabelFor,
  WorkflowValidationIssue,
} from "../../services/canvas/RelationshipEngine";
import {
  documentSyncService,
  syncKeyOf,
  DocumentSyncState,
} from "../../services/slateLibrary/DocumentSyncService";
import { slateProviderLabel } from "../../services/slateLibrary/SlateLibraryService";
import { openDocumentInSlateNotes } from "../../services/slateLibrary/SlateLibraryService";
import {
  foundryKnowledgeBridge,
  FoundryDocumentContext,
  FoundryBoardReference,
} from "../../services/knowledge/FoundryKnowledgeBridge";
import { WorkflowIntelligencePanel } from "./WorkflowIntelligencePanel";
import { windowManager } from "../../services/WindowManager";
import { getFloatingPanelObstacles } from "../../utils/layout";
import { FOUNDRY_Z_LAYERS } from "../../theme";

const SYNC_STATUS_COLOR: Record<string, string> = {
  synced: "text-[var(--su-success)]",
  updated: "text-[var(--su-warning)]",
  syncing: "text-[var(--su-accent)]",
  stale: "text-[var(--su-warning)]",
  offline: "text-[var(--su-error)]",
  restricted: "text-[var(--su-error)]",
  missing: "text-[var(--su-error)]",
  error: "text-[var(--su-error)]",
};

interface RelationshipInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  boardId: string;
  elements: BoardElement[];
  selectedIds: string[];
  onNotify?: (msg: string) => void;
  /** Bumped by the host (Connect / context menu) to request a preview for targetIds. */
  suggestRequest?: { nonce: number; targetIds: string[] } | null;
}

export const RelationshipInspector: React.FC<RelationshipInspectorProps> = ({
  isOpen,
  onClose,
  boardId,
  elements,
  selectedIds,
  onNotify,
  suggestRequest,
}) => {
  const [relationships, setRelationships] = useState<CanvasRelationship[]>([]);
  const [manualType, setManualType] = useState<RelationshipType>("related_to");
  const [editingRelId, setEditingRelId] = useState<string | null>(null);
  const [editType, setEditType] = useState<RelationshipType>("related_to");
  const [editDescription, setEditDescription] = useState("");
  const [validationIssues, setValidationIssues] = useState<WorkflowValidationIssue[] | null>(null);
  // Phase 5 — synchronization state of the selected document card.
  const [syncState, setSyncState] = useState<DocumentSyncState | undefined>(undefined);
  // Phase 6 — derived document context from the Slate knowledge index.
  const [docContext, setDocContext] = useState<FoundryDocumentContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  const [boardRefs, setBoardRefs] = useState<FoundryBoardReference[]>([]);
  const [showBoardRefs, setShowBoardRefs] = useState(false);
  // Candidate links from the suggestion preview. Held only in this panel until the user adds one.
  const [previews, setPreviews] = useState<RelationshipSuggestionDraft[]>([]);
  const [committingId, setCommittingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const refresh = () => setRelationships(relationshipEngine.list(boardId));
    refresh();
    return relationshipEngine.subscribe(refresh);
  }, [isOpen, boardId]);

  // Placement. Other floating panels (for example Properties) are manual or auto-placed and must not be
  // moved by this panel. So this panel picks the first candidate corner that does not cover an open
  // floating panel, and it re-checks when the window manager reports a change.
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    const computePlacement = () => {
      const el = frameRef.current;
      if (!el) return;
      const width = el.offsetWidth || 320;
      const height = el.offsetHeight || 400;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const gap = 16;
      const top = 80;
      const clampLeft = (x: number) => Math.max(gap, Math.min(x, vw - gap - width));
      const clampTop = (y: number) => Math.max(gap, Math.min(y, vh - height - gap));
      const candidates = [
        { left: clampLeft(vw - gap - width), top: clampTop(top) }, // default: right edge
        { left: clampLeft(vw - gap - width - gap - width), top: clampTop(top) }, // beside the right column
        { left: clampLeft(120), top: clampTop(top) }, // beside the left rail
      ];
      const obstacles = getFloatingPanelObstacles(["relationship-inspector-panel"]);
      const overlapArea = (c: { left: number; top: number }) =>
        obstacles.reduce((total, o) => {
          const w = Math.max(0, Math.min(c.left + width, o.x + o.width) - Math.max(c.left, o.x));
          const h = Math.max(0, Math.min(c.top + height, o.y + o.height) - Math.max(c.top, o.y));
          return total + w * h;
        }, 0);
      let best = candidates[0];
      let bestScore = overlapArea(best);
      for (const c of candidates.slice(1)) {
        if (bestScore === 0) break;
        const score = overlapArea(c);
        if (score < bestScore) {
          best = c;
          bestScore = score;
        }
      }
      setPlacement((prev) => (prev && prev.left === best.left && prev.top === best.top ? prev : best));
    };
    // Other panels paint after the window manager notifies, so re-check again shortly after each change.
    const timers: number[] = [];
    const scheduleCheck = () => {
      computePlacement();
      timers.push(window.setTimeout(computePlacement, 60), window.setTimeout(computePlacement, 250));
    };
    scheduleCheck();
    const unsubscribe = windowManager.subscribe(scheduleCheck);
    window.addEventListener("resize", scheduleCheck);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      unsubscribe();
      window.removeEventListener("resize", scheduleCheck);
    };
  }, [isOpen]);

  // Opening the panel moves focus into it (dialog semantics), so keyboard users land in the panel.
  useEffect(() => {
    if (!isOpen) return;
    frameRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  // Closing the panel discards unsaved previews.
  useEffect(() => {
    if (!isOpen) setPreviews([]);
  }, [isOpen]);

  // A host request (Connect or context menu) previews links for its targets. Nothing is saved here.
  useEffect(() => {
    if (!isOpen || !suggestRequest) return;
    const targets = suggestRequest.targetIds.length > 0 ? suggestRequest.targetIds : selectedIds;
    setPreviews(relationshipEngine.previewRelationshipSuggestions(boardId, elements, targets));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestRequest?.nonce]);

  const addPreview = async (draft: RelationshipSuggestionDraft) => {
    if (committingId) return;
    const exists = (id: string) => elements.some((e) => e.id === id);
    if (!exists(draft.fromId) || !exists(draft.toId)) {
      setPreviews((p) => p.filter((x) => x.draftId !== draft.draftId));
      onNotify?.("That suggestion refers to objects no longer on the board.");
      return;
    }
    setCommittingId(draft.draftId);
    try {
      await relationshipEngine.commitSuggestionDraft(draft);
      setPreviews((p) => p.filter((x) => x.draftId !== draft.draftId));
      onNotify?.("Added to review as a proposed link.");
    } catch {
      onNotify?.("Could not save this link. Nothing was added.");
    } finally {
      setCommittingId(null);
    }
  };

  const primaryRef = (() => {
    const el = selectedIds.length > 0 ? elements.find((e) => e.id === selectedIds[0]) : null;
    return el?.slateDocument || null;
  })();

  useEffect(() => {
    if (!isOpen || !primaryRef) {
      setSyncState(undefined);
      setDocContext(null);
      setBoardRefs([]);
      return;
    }
    const key = syncKeyOf(primaryRef);
    setSyncState(documentSyncService.getState(primaryRef));
    const unsub = documentSyncService.subscribe(key, (s) => setSyncState(s));
    return () => { unsub(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, primaryRef?.provider, primaryRef?.documentId]);

  // Changes only when the set of links changes, not on every engine notification.
  const relationshipKey = relationships.map((r) => `${r.id}:${r.status}`).join("|");

  // Phase 6 — load the derived document context from the Slate knowledge
  // index whenever the selected document or the relationship set changes.
  useEffect(() => {
    if (!isOpen || !primaryRef) return;
    let cancelled = false;
    setContextLoading(true);
    void foundryKnowledgeBridge.getDocumentContext(primaryRef.provider, primaryRef.documentId).then((ctx) => {
      if (!cancelled) {
        setDocContext(ctx);
        setContextLoading(false);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, primaryRef?.provider, primaryRef?.documentId, relationshipKey]);

  if (!isOpen) return null;

  const byId = new Map<string, BoardElement>(elements.map((e) => [e.id, e]));
  const primaryId = selectedIds[0];
  const primaryEl = primaryId ? byId.get(primaryId) : null;

  const relevant = primaryId
    ? relationships.filter((r) => r.fromId === primaryId || r.toId === primaryId)
    : relationships;

  const proposed = relevant.filter((r) => r.status === "proposed");
  const approved = relevant.filter((r) => r.status === "approved");

  const labelFor = (id: string) => {
    const el = byId.get(id);
    return el?.title || el?.content?.slice(0, 28) || el?.type || id;
  };

  return (
    <div
      id="relationship-inspector-panel"
      ref={frameRef}
      role="dialog"
      tabIndex={-1}
      aria-label={primaryEl ? `Links for ${primaryEl.title || primaryEl.type}` : "Canvas relationships"}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
      style={placement ? { left: placement.left, top: placement.top, right: "auto", zIndex: FOUNDRY_Z_LAYERS.contextualTools + 1 } : { zIndex: FOUNDRY_Z_LAYERS.contextualTools + 1 }}
      data-fp-variant="standard"
      className="foundry-frame fixed right-4 top-20 w-80 max-h-[70vh] text-[var(--su-text-primary)] flex flex-col overflow-hidden"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="foundry-frame__header px-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch size={14} className="text-[var(--su-accent)] shrink-0" />
          <span className="text-xs font-semibold truncate">
            {primaryEl ? `Links: ${primaryEl.title || primaryEl.type}` : "Canvas Relationships"}
          </span>
        </div>
        <button
          onClick={onClose}
          aria-label="Close relationship inspector"
          title="Close"
          className="foundry-frame__control foundry-frame__control--close"
        >
          <X size={14} />
        </button>
      </div>

      <div className="foundry-frame__body p-3 foundry-scroll-area overflow-y-auto space-y-3 text-xs">
        {selectedIds.length > 1 && (
          <div className="text-[10px] text-[var(--su-text-muted)] leading-snug">
            Showing links for the first of {selectedIds.length} selected objects. Document sync and context use that object only.
          </div>
        )}
        {/* Phase 5 — Document Sync info for the selected document card. */}
        {primaryEl?.slateDocument && (
          <div className="foundry-glass-raised p-2.5 rounded-lg border border-[var(--su-border)] space-y-1">
            <div className="flex items-center justify-between pb-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">Document Sync</div>
              <button
                onClick={() => void documentSyncService.refreshDocument(primaryEl.slateDocument!)}
                className="su-btn flex items-center gap-1 px-1.5 py-0.5 text-[10px] cursor-pointer"
                title="Refresh this document"
              >
                <RefreshCw size={10} className={syncState?.status === "syncing" ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
            {[
              { label: "Provider", value: slateProviderLabel(primaryEl.slateDocument.provider) },
              { label: "Source document", value: syncState?.title || primaryEl.slateDocument.title || "Untitled" },
              {
                label: "Status",
                value: syncState ? syncState.status : "Not checked yet",
                valueClass: syncState ? SYNC_STATUS_COLOR[syncState.status] || "text-[var(--su-text-primary)]" : "text-[var(--su-text-muted)]",
              },
              {
                label: "Last modified",
                value: syncState?.lastModified || primaryEl.slateDocument.lastModified || "—",
              },
              {
                label: "Last checked",
                value: syncState?.lastCheckedAt ? new Date(syncState.lastCheckedAt).toLocaleString() : "—",
              },
              {
                label: "Source revision",
                value: syncState?.lastModified || "—",
                title: "Providers expose lastEditedTime/updatedAt as the revision identifier.",
              },
              {
                label: "Board references",
                value: String(
                  elements.filter(
                    (e) => e.slateDocument && syncKeyOf(e.slateDocument) === syncKeyOf(primaryEl.slateDocument!)
                  ).length
                ),
              },
              {
                label: "Connected documents",
                value: String(approved.filter((r) => r.fromId === primaryEl.id || r.toId === primaryEl.id).length),
              },
            ].map((row: { label: string; value: string; valueClass?: string; title?: string }) => (
              <div key={row.label} className="flex items-center justify-between gap-2" title={row.title}>
                <span className="text-[var(--su-text-muted)]">{row.label}</span>
                <span className={`font-mono text-[10px] truncate ${row.valueClass || "text-[var(--su-text-primary)]"}`}>{row.value}</span>
              </div>
            ))}
            {syncState && syncState.changeSummary.length > 0 && (
              <div className="pt-1 border-t border-[var(--su-border)] space-y-0.5">
                {syncState.changeSummary.map((c, i) => (
                  <div key={i} className="text-[10px] text-[var(--su-warning)] leading-snug">• {c}</div>
                ))}
              </div>
            )}
            {syncState?.error && (
              <div className="text-[10px] text-[var(--su-error)] leading-snug pt-0.5">{syncState.error}</div>
            )}
          </div>
        )}

        {/* Phase 6 — Document Context: verified relationships from the Slate
            knowledge index (derived from FOUNDRY boards; provenance preserved).
            Only rows backed by actual indexed data are displayed. */}
        {primaryEl?.slateDocument && (
          <div className="foundry-glass-raised p-2.5 rounded-lg border border-[var(--su-border)] space-y-1">
            <div className="flex items-center justify-between pb-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">Document Context</div>
              {contextLoading && <RefreshCw size={10} className="animate-spin text-[var(--su-text-muted)]" />}
            </div>
            <div className="text-[11px] text-[var(--su-text-primary)] truncate">
              {docContext?.document.title || primaryEl.slateDocument.title || "Untitled"}
            </div>
            <div className="text-[10px] text-[var(--su-text-muted)]">Source: {slateProviderLabel(primaryEl.slateDocument.provider)}</div>
            {docContext ? (
              <>
                {[
                  { label: "Related documents", value: String(docContext.connectedDocuments) },
                  { label: "Foundry boards", value: String(docContext.boardReferences) },
                  {
                    label: "Dependencies",
                    value: String(docContext.dependencies.outgoing.length + docContext.dependencies.incoming.length),
                  },
                  { label: "Prerequisites", value: String(docContext.prerequisites.length) },
                  { label: "Approvals", value: String(docContext.approvals.length) },
                ].map((row: { label: string; value: string }) => (
                  <div key={row.label} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--su-text-muted)]">{row.label}</span>
                    <span className="font-mono text-[10px] text-[var(--su-text-primary)] tabular-nums">{row.value}</span>
                  </div>
                ))}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    onClick={() => setShowRelated((v) => !v)}
                    className="su-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                  >
                    {showRelated ? "Hide Related" : "View Related Documents"}
                  </button>
                  <button
                    onClick={() => void openDocumentInSlateNotes(primaryEl.slateDocument!)}
                    className="su-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                  >
                    Open in Slate Notes
                  </button>
                  <button
                    onClick={() => {
                      if (!showBoardRefs) {
                        void foundryKnowledgeBridge
                          .getBoardsForDocument(primaryEl.slateDocument!.provider, primaryEl.slateDocument!.documentId)
                          .then((boards) => setBoardRefs(boards));
                      }
                      setShowBoardRefs((v) => !v);
                    }}
                    className="su-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                  >
                    {showBoardRefs ? "Hide Boards" : "Locate on Other Boards"}
                  </button>
                </div>
                {showRelated && (
                  <div className="pt-1 border-t border-[var(--su-border)] space-y-0.5 max-h-32 foundry-scroll-area overflow-y-auto">
                    {docContext.relatedDocuments.length === 0 ? (
                      <div className="text-[10px] text-[var(--su-text-muted)]">No related documents indexed yet.</div>
                    ) : (
                      docContext.relatedDocuments.map((rel) => (
                        <button
                          key={`${rel.provider}:${rel.documentId}`}
                          onClick={() =>
                            void openDocumentInSlateNotes({
                              provider: rel.provider,
                              documentId: rel.documentId,
                              title: rel.title || "Untitled",
                            })
                          }
                          className="w-full text-left px-1 py-0.5 rounded hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                        >
                          <div className="text-[10px] text-[var(--su-text-primary)] truncate">
                            {rel.title || `${rel.provider}:${rel.documentId}`}
                          </div>
                          <div className="text-[9px] text-[var(--su-text-muted)] truncate">
                            {rel.relationTypes.join(", ")}
                            {rel.boards.length > 0 ? ` · ${rel.boards.length} board(s)` : ""}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
                {showBoardRefs && (
                  <div className="pt-1 border-t border-[var(--su-border)] space-y-0.5 max-h-32 foundry-scroll-area overflow-y-auto">
                    {boardRefs.length === 0 ? (
                      <div className="text-[10px] text-[var(--su-text-muted)]">No FOUNDRY boards reference this document yet.</div>
                    ) : (
                      boardRefs.map((b) => (
                        <button
                          key={b.boardId}
                          onClick={() => {
                            window.dispatchEvent(
                              new CustomEvent("foundry:open-board-locate", {
                                detail: { boardId: b.boardId, document: primaryEl.slateDocument },
                              })
                            );
                          }}
                          className="w-full text-left px-1 py-0.5 rounded hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                        >
                          <div className="text-[10px] text-[var(--su-text-primary)] truncate">
                            {b.title} {b.cardCount > 1 ? `(${b.cardCount} cards)` : ""}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
                {docContext.note && <div className="text-[10px] text-[var(--su-warning)] pt-0.5">{docContext.note}</div>}
              </>
            ) : (
              <div className="text-[10px] text-[var(--su-text-muted)]">
                {contextLoading ? "Loading context…" : "Context index unavailable — the knowledge bridge has not pushed a snapshot yet."}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              const drafts = relationshipEngine.previewRelationshipSuggestions(boardId, elements, selectedIds);
              setPreviews(drafts);
              onNotify?.(
                drafts.length > 0
                  ? `Found ${drafts.length} candidate link(s). Nothing is saved until you add one.`
                  : "No new deterministic connections detected."
              );
            }}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--su-accent-soft)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-accent)]/35 text-[var(--su-accent)] font-medium cursor-pointer transition-colors"
          >
            Suggest Connections
          </button>
          <button
            onClick={() => {
              const issues = relationshipEngine.validateWorkflow(boardId, elements);
              setValidationIssues(issues);
              onNotify?.(
                issues.length > 0
                  ? `Validation found ${issues.length} issue(s).`
                  : "Validation found no issues."
              );
            }}
            title="Validate Workflow"
            className="su-btn px-2.5 py-1.5 font-medium cursor-pointer flex items-center gap-1"
          >
            <ShieldAlert size={12} /> Validate
          </button>
        </div>

        {validationIssues !== null && (
          <div className="foundry-glass-raised p-2 rounded-lg border border-[var(--su-border)] space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">
                Workflow Validation ({validationIssues.length})
              </div>
              <button onClick={() => setValidationIssues(null)} className="text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] cursor-pointer">
                <X size={11} />
              </button>
            </div>
            {validationIssues.length === 0 ? (
              <div className="text-[11px] text-[var(--su-success)] py-1">No issues detected.</div>
            ) : (
              validationIssues.map((issue, i) => (
                <div
                  key={i}
                  className="flex items-start gap-1.5 p-1.5 rounded bg-[var(--su-warning-soft)] border border-[var(--su-warning)]/25 text-[var(--su-warning)] text-[10px] leading-snug"
                >
                  <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                  <span>{issue.message}</span>
                </div>
              ))
            )}
          </div>
        )}

        {selectedIds.length >= 2 && (
          <div className="foundry-glass-raised p-2 rounded-lg border border-[var(--su-border)] space-y-1.5">
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Link {labelFor(selectedIds[0])} → {labelFor(selectedIds[1])}
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={manualType}
                onChange={(e) => setManualType(e.target.value as RelationshipType)}
                className="foundry-glass-input flex-1 px-2 py-1 text-[11px]"
              >
                {ALL_RELATIONSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {workflowLabelFor(t)}
                  </option>
                ))}
              </select>
              <button
                onClick={async () => {
                  await relationshipEngine.createRelationship({
                    boardId,
                    fromId: selectedIds[0],
                    toId: selectedIds[1],
                    type: manualType,
                    status: "approved",
                    createdBy: "user",
                    createVisualConnector: true,
                  });
                  onNotify?.(`Linked objects (${workflowLabelFor(manualType)})`);
                }}
                className="px-2 py-1 rounded bg-[var(--su-success-soft)] hover:opacity-90 border border-[var(--su-success)]/40 text-[var(--su-success)] flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Link
              </button>
            </div>
          </div>
        )}

        {previews.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-warning)]">
                Suggested, not saved ({previews.length})
              </div>
              <button
                onClick={() => setPreviews([])}
                className="text-[10px] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] cursor-pointer"
              >
                Dismiss all
              </button>
            </div>
            {previews.map((d) => {
              const missing = !byId.has(d.fromId) || !byId.has(d.toId);
              return (
                <div
                  key={d.draftId}
                  className="p-2 rounded-lg border border-dashed border-[var(--su-warning)]/50 bg-[var(--su-warning-soft)] space-y-1.5"
                  title="Candidate link — not saved until you add it"
                >
                  <div className="flex items-center gap-1 text-[11px] text-[var(--su-text-primary)] font-medium flex-wrap">
                    <span className="truncate max-w-[95px]">{labelFor(d.fromId)}</span>
                    <ArrowRight size={11} className="text-[var(--su-warning)] shrink-0" />
                    <span className="px-1.5 py-0.5 rounded bg-[var(--su-warning-soft)] text-[var(--su-warning)] text-[10px]">
                      {workflowLabelFor(d.type)}
                    </span>
                    <ArrowRight size={11} className="text-[var(--su-warning)] shrink-0" />
                    <span className="truncate max-w-[95px]">{labelFor(d.toId)}</span>
                  </div>
                  {d.evidence && <div className="text-[10px] text-[var(--su-text-secondary)] leading-snug">{d.evidence}</div>}
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => void addPreview(d)}
                      disabled={committingId !== null || missing}
                      className="flex-1 px-2 py-1 rounded bg-[var(--su-accent-soft)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-accent)]/35 text-[var(--su-accent)] text-[10px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {committingId === d.draftId ? "Adding…" : "Add for review"}
                    </button>
                    <button
                      onClick={() => setPreviews((p) => p.filter((x) => x.draftId !== d.draftId))}
                      className="su-btn px-2 py-1 text-[10px] cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {proposed.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-accent)]">
              Proposed Suggestions ({proposed.length})
            </div>
            {proposed.map((rel) => (
              <div
                key={rel.id}
                className="p-2 rounded-lg border border-dashed border-[var(--su-accent)]/50 bg-[var(--su-accent-soft)] space-y-1.5"
                title="Proposed connection — requires your approval"
              >
                <div className="flex items-center gap-1 text-[11px] text-[var(--su-text-primary)] font-medium flex-wrap">
                  <span className="truncate max-w-[95px]">{labelFor(rel.fromId)}</span>
                  <ArrowRight size={11} className="text-[var(--su-accent)] shrink-0" />
                  <span className="px-1.5 py-0.5 rounded bg-[var(--su-accent-soft)] text-[var(--su-accent)] text-[10px]">
                    {workflowLabelFor(rel.type)}
                  </span>
                  <ArrowRight size={11} className="text-[var(--su-accent)] shrink-0" />
                  <span className="truncate max-w-[95px]">{labelFor(rel.toId)}</span>
                </div>
                {rel.evidence && (
                  <div className="text-[10px] text-[var(--su-text-secondary)] leading-snug">{rel.evidence}</div>
                )}
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    onClick={() => relationshipEngine.rejectSuggestion(rel.id)}
                    className="su-btn px-2 py-0.5 hover:text-[var(--su-error)] text-[10px] cursor-pointer"
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => relationshipEngine.approveSuggestion(rel.id, true)}
                    className="px-2 py-0.5 rounded bg-[var(--su-success-soft)] hover:opacity-90 border border-[var(--su-success)]/40 text-[var(--su-success)] text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <Check size={10} /> Approve
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">
            Active Connections ({approved.length})
          </div>
          {approved.length === 0 ? (
            <div className="text-[11px] text-[var(--su-text-muted)] py-2">
              No confirmed semantic connections yet.
            </div>
          ) : (
            approved.map((rel) =>
              editingRelId === rel.id ? (
                // Phase 4 Section 5 — Relationship Inspector edit view
                <div key={rel.id} className="foundry-glass-raised p-2.5 rounded-lg border border-[var(--su-accent)]/40 space-y-2">
                  <div className="text-[10px] text-[var(--su-text-muted)]">Source</div>
                  <div className="text-[11px] text-[var(--su-text-primary)] truncate">{labelFor(rel.fromId)}</div>

                  <div className="text-[10px] text-[var(--su-text-muted)]">Relationship</div>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as RelationshipType)}
                    className="foundry-glass-input w-full px-2 py-1 text-[11px]"
                  >
                    {ALL_RELATIONSHIP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {workflowLabelFor(t)}
                      </option>
                    ))}
                  </select>

                  <div className="text-[10px] text-[var(--su-text-muted)]">Target</div>
                  <div className="text-[11px] text-[var(--su-text-primary)] truncate">{labelFor(rel.toId)}</div>

                  <div className="text-[10px] text-[var(--su-text-muted)]">Description</div>
                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={2}
                    placeholder="Optional notes about this connection…"
                    className="foundry-glass-input w-full px-2 py-1 text-[11px] resize-none"
                  />

                  <div className="flex items-center justify-between text-[10px] text-[var(--su-text-muted)] pt-0.5">
                    <span className="flex items-center gap-1">
                      {labelFor(rel.fromId)} <ArrowRight size={10} /> {labelFor(rel.toId)}
                    </span>
                    <button
                      onClick={async () => {
                        await relationshipEngine.reverseRelationship(rel.id);
                      }}
                      className="su-btn flex items-center gap-1 px-1.5 py-0.5 cursor-pointer"
                      title="Reverse Direction"
                    >
                      <ArrowLeftRight size={10} /> Reverse
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-1">
                    <button
                      onClick={() => {
                        relationshipEngine.removeRelationship(rel.id);
                        setEditingRelId(null);
                      }}
                      className="px-2 py-1 rounded bg-[var(--su-error-soft)] hover:opacity-90 border border-[var(--su-error)]/30 text-[var(--su-error)] flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 size={11} /> Remove Connection
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setEditingRelId(null)}
                        className="su-btn px-2 py-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={async () => {
                          await relationshipEngine.updateRelationship(rel.id, {
                            type: editType,
                            evidence: editDescription,
                          });
                          setEditingRelId(null);
                        }}
                        className="px-2 py-1 rounded bg-[var(--su-success-soft)] hover:opacity-90 border border-[var(--su-success)]/40 text-[var(--su-success)] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  key={rel.id}
                  className="foundry-glass-raised p-2 rounded-lg border border-[var(--su-border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1 text-[11px] text-[var(--su-text-primary)] truncate">
                      <span className="truncate max-w-[75px]">{labelFor(rel.fromId)}</span>
                      <span className="text-[var(--su-accent)]">· {workflowLabelFor(rel.type)} ·</span>
                      <span className="truncate max-w-[75px]">{labelFor(rel.toId)}</span>
                    </div>
                    {rel.evidence && (
                      <div className="text-[10px] text-[var(--su-text-muted)] truncate">{rel.evidence}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={() => {
                        setEditingRelId(rel.id);
                        setEditType(rel.type);
                        setEditDescription(rel.evidence || "");
                      }}
                      className="p-1 rounded hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)] hover:text-[var(--su-accent)] cursor-pointer"
                      title="Edit connection"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      onClick={() => relationshipEngine.removeRelationship(rel.id)}
                      className="p-1 rounded hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)] hover:text-[var(--su-error)] cursor-pointer"
                      title="Remove connection"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            )
          )}
        </div>

        {/* Phase 7 — Workflow Intelligence: AI document & workflow analysis
            extending this existing inspector (no separate AI window). */}
        <WorkflowIntelligencePanel
          boardId={boardId}
          elements={elements}
          selectedIds={selectedIds}
          relationships={relationships}
          onNotify={onNotify}
        />
      </div>
    </div>
  );
};
