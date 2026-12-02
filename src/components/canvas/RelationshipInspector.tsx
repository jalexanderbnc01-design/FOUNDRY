/**
 * Foundry Stage 5 — Compact Relationship Inspector (Phase 42.4)
 * Displays incoming, outgoing, and AI-proposed semantic relationships for selected
 * canvas objects, allowing one-click approval/rejection or manual typed linking.
 */
import React, { useEffect, useState } from "react";
import { ArrowRight, Check, GitBranch, Plus, Trash2, X } from "lucide-react";
import { BoardElement, CanvasRelationship, RelationshipType } from "../../types";
import { ALL_RELATIONSHIP_TYPES, relationshipEngine } from "../../services/canvas/RelationshipEngine";

interface RelationshipInspectorProps {
  isOpen: boolean;
  onClose: () => void;
  boardId: string;
  elements: BoardElement[];
  selectedIds: string[];
  onNotify?: (msg: string) => void;
}

export const RelationshipInspector: React.FC<RelationshipInspectorProps> = ({
  isOpen,
  onClose,
  boardId,
  elements,
  selectedIds,
  onNotify,
}) => {
  const [relationships, setRelationships] = useState<CanvasRelationship[]>([]);
  const [manualType, setManualType] = useState<RelationshipType>("related_to");

  useEffect(() => {
    if (!isOpen) return;
    const refresh = () => setRelationships(relationshipEngine.list(boardId));
    refresh();
    return relationshipEngine.subscribe(refresh);
  }, [isOpen, boardId]);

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
      className="fixed right-4 top-20 z-[72] w-80 max-h-[70vh] rounded-xl border border-slate-700/80 bg-[#12161e]/95 backdrop-blur-md shadow-2xl text-slate-100 flex flex-col overflow-hidden"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="h-10 px-3 border-b border-slate-800 flex items-center justify-between shrink-0 bg-[#171c25]">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch size={14} className="text-sky-400 shrink-0" />
          <span className="text-xs font-semibold truncate">
            {primaryEl ? `Links: ${primaryEl.title || primaryEl.type}` : "Canvas Relationships"}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="p-3 overflow-y-auto space-y-3 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            onClick={async () => {
              const res = await relationshipEngine.suggestRelationships(
                boardId,
                elements,
                selectedIds
              );
              onNotify?.(
                res.length > 0
                  ? `Proposed ${res.length} semantic link(s) for review.`
                  : "No new deterministic connections detected."
              );
            }}
            className="flex-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-medium cursor-pointer"
          >
            Suggest Connections
          </button>
        </div>

        {selectedIds.length >= 2 && (
          <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1.5">
            <div className="text-[11px] text-slate-400">
              Link {labelFor(selectedIds[0])} → {labelFor(selectedIds[1])}
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={manualType}
                onChange={(e) => setManualType(e.target.value as RelationshipType)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
              >
                {ALL_RELATIONSHIP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, " ")}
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
                  onNotify?.(`Linked objects (${manualType.replace(/_/g, " ")})`);
                }}
                className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Link
              </button>
            </div>
          </div>
        )}

        {proposed.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              Proposed Suggestions ({proposed.length})
            </div>
            {proposed.map((rel) => (
              <div
                key={rel.id}
                className="p-2 rounded-lg border border-sky-500/30 bg-sky-950/20 space-y-1.5"
              >
                <div className="flex items-center gap-1 text-[11px] text-slate-100 font-medium flex-wrap">
                  <span className="truncate max-w-[95px]">{labelFor(rel.fromId)}</span>
                  <ArrowRight size={11} className="text-sky-400 shrink-0" />
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                    {rel.type.replace(/_/g, " ")}
                  </span>
                  <ArrowRight size={11} className="text-sky-400 shrink-0" />
                  <span className="truncate max-w-[95px]">{labelFor(rel.toId)}</span>
                </div>
                {rel.evidence && (
                  <div className="text-[10px] text-slate-400 leading-snug">{rel.evidence}</div>
                )}
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    onClick={() => relationshipEngine.rejectSuggestion(rel.id)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-200 text-[10px] cursor-pointer"
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => relationshipEngine.approveSuggestion(rel.id, true)}
                    className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <Check size={10} /> Approve
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Active Connections ({approved.length})
          </div>
          {approved.length === 0 ? (
            <div className="text-[11px] text-slate-500 py-2">
              No confirmed semantic connections yet.
            </div>
          ) : (
            approved.map((rel) => (
              <div
                key={rel.id}
                className="p-2 rounded-lg border border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1 text-[11px] text-slate-200 truncate">
                    <span className="truncate max-w-[85px]">{labelFor(rel.fromId)}</span>
                    <span className="text-sky-400">· {rel.type.replace(/_/g, " ")} ·</span>
                    <span className="truncate max-w-[85px]">{labelFor(rel.toId)}</span>
                  </div>
                  {rel.evidence && (
                    <div className="text-[10px] text-slate-500 truncate">{rel.evidence}</div>
                  )}
                </div>
                <button
                  onClick={() => relationshipEngine.removeRelationship(rel.id)}
                  className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                  title="Remove connection"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
