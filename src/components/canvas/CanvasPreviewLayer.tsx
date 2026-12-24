/**
 * Foundry Stage 5 — Canvas Operation Preview & Suggested Relationship Layer (Phases 38.4, 40.3, 42.3)
 * Renders non-destructive ghost objects, movement vectors, temporary dashed relationship
 * suggestions inside the SVG world, and an Apply / Cancel / Inspect HUD bar.
 */
import React, { useEffect, useState } from "react";
import { Check, Eye, Layers, Sparkles, X } from "lucide-react";
import { BoardElement, CanvasOperationPreview, CanvasRelationship, LayoutType } from "../../types";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { layoutEngine, SUPPORTED_LAYOUT_TYPES } from "../../services/canvas/LayoutEngine";
import { relationshipEngine } from "../../services/canvas/RelationshipEngine";
import { spatialContextManager } from "../../services/canvas/SpatialContextManager";
import { FOUNDRY_Z_LAYERS } from "../../theme";

export const CanvasWorldPreviewSvg: React.FC<{
  boardId: string;
  elements: BoardElement[];
}> = ({ boardId, elements }) => {
  const [preview, setPreview] = useState<CanvasOperationPreview | null>(() =>
    canvasIntelligenceService.getActivePreview()
  );
  const [proposedRels, setProposedRels] = useState<CanvasRelationship[]>([]);

  useEffect(() => {
    const syncPreview = () => setPreview(canvasIntelligenceService.getActivePreview());
    const syncRels = () =>
      setProposedRels(relationshipEngine.list(boardId, "proposed"));
    syncRels();
    const u1 = canvasIntelligenceService.subscribe(syncPreview);
    const u2 = relationshipEngine.subscribe(syncRels);
    return () => {
      u1();
      u2();
    };
  }, [boardId]);

  const byId = new Map<string, BoardElement>(elements.map((e) => [e.id, e]));

  return (
    <g className="pointer-events-none">
      {/* Temporary dashed proposed semantic connections */}
      {proposedRels.map((rel) => {
        const fromEl = byId.get(rel.fromId);
        const toEl = byId.get(rel.toId);
        if (!fromEl || !toEl) return null;
        const fb = spatialContextManager.getBounds(fromEl);
        const tb = spatialContextManager.getBounds(toEl);
        const mx = (fb.centerX + tb.centerX) / 2;
        const my = (fb.centerY + tb.centerY) / 2;
        return (
          <g key={rel.id}>
            <line
              x1={fb.centerX}
              y1={fb.centerY}
              x2={tb.centerX}
              y2={tb.centerY}
              stroke="#38bdf8"
              strokeWidth={2}
              strokeDasharray="6 6"
              strokeOpacity={0.75}
            />
            <rect
              x={mx - 48}
              y={my - 11}
              width={96}
              height={22}
              rx={6}
              fill="#0f172a"
              fillOpacity={0.92}
              stroke="#38bdf8"
              strokeWidth={1}
            />
            <text
              x={mx}
              y={my + 4}
              textAnchor="middle"
              fill="#7dd3fc"
              fontSize={10}
              fontFamily="sans-serif"
            >
              {rel.type.replace(/_/g, " ")}?
            </text>
          </g>
        );
      })}

      {/* Ghost outlines & movement arrows for active AI preview */}
      {preview?.items.map((item) => {
        const stroke = item.color || (item.action === "create" ? "#34d399" : "#60a5fa");
        return (
          <g key={item.id}>
            {typeof item.fromX === "number" && typeof item.fromY === "number" && (
              <>
                <line
                  x1={item.fromX + item.width / 2}
                  y1={item.fromY + item.height / 2}
                  x2={item.x + item.width / 2}
                  y2={item.y + item.height / 2}
                  stroke="#93c5fd"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  strokeOpacity={0.85}
                />
                <circle
                  cx={item.x + item.width / 2}
                  cy={item.y + item.height / 2}
                  r={4}
                  fill="#60a5fa"
                />
              </>
            )}
            <rect
              x={item.x}
              y={item.y}
              width={item.width}
              height={item.height}
              rx={8}
              fill={stroke}
              fillOpacity={0.14}
              stroke={stroke}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <text
              x={item.x + 10}
              y={item.y + 18}
              fill="#e2e8f0"
              fontSize={11}
              fontWeight={600}
              fontFamily="sans-serif"
            >
              {item.action === "create" ? "+ " : "→ "}
              {(item.title || item.type).slice(0, 34)}
            </text>
          </g>
        );
      })}
    </g>
  );
};

export const CanvasPreviewHudBar: React.FC<{
  onNotify?: (msg: string) => void;
}> = ({ onNotify }) => {
  const [preview, setPreview] = useState<CanvasOperationPreview | null>(() =>
    canvasIntelligenceService.getActivePreview()
  );
  const [inspectOpen, setInspectOpen] = useState(false);

  useEffect(() => {
    return canvasIntelligenceService.subscribe(() => {
      setPreview(canvasIntelligenceService.getActivePreview());
    });
  }, []);

  if (!preview) return null;

  const isLayoutPreview = preview.sourceTool.startsWith("layout.");
  const targetIds = preview.items
    .map((i) => i.targetId)
    .filter((id): id is string => Boolean(id));

  return (
    <div
      className="foundry-panel sg-surface sg-layer-floating fixed bottom-20 left-1/2 -translate-x-1/2 max-w-xl w-[92vw] rounded-xl border border-[var(--su-accent)]/40 text-[var(--su-text-primary)] p-3 space-y-2.5"
      style={{ zIndex: FOUNDRY_Z_LAYERS.contextualTools + 2 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={15} className="text-[var(--su-accent)] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{preview.title}</div>
            <div className="text-[11px] text-[var(--su-text-muted)] truncate">{preview.description}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setInspectOpen((v) => !v)}
            className="su-btn px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Eye size={12} /> Inspect
          </button>
          <button
            onClick={() => {
              canvasIntelligenceService.cancelActivePreview();
              onNotify?.("Preview cancelled — no objects modified.");
            }}
            className="su-btn px-2.5 py-1.5 text-xs font-medium hover:text-[var(--su-error)] flex items-center gap-1 cursor-pointer"
          >
            <X size={12} /> Cancel
          </button>
          <button
            onClick={() => {
              const res = canvasIntelligenceService.applyActivePreview();
              onNotify?.(res.summary);
            }}
            className="su-btn su-btn-primary px-3 py-1.5 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Check size={12} /> Apply
          </button>
        </div>
      </div>

      {isLayoutPreview && targetIds.length > 0 && (
        <div className="foundry-scroll-area flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Layers size={12} className="text-[var(--su-text-muted)] shrink-0" />
          <span className="text-[10px] text-[var(--su-text-muted)] shrink-0">Switch:</span>
          {SUPPORTED_LAYOUT_TYPES.slice(0, 8).map((lt) => (
            <button
              key={lt.type}
              onClick={() =>
                layoutEngine.previewLayout({ type: lt.type as LayoutType }, targetIds, "layout.preview")
              }
              className="px-2 py-0.5 rounded text-[10px] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-secondary)] border border-[var(--su-border)] shrink-0 cursor-pointer transition-colors"
            >
              {lt.label}
            </button>
          ))}
        </div>
      )}

      {inspectOpen && (
        <div className="foundry-glass-raised foundry-scroll-area max-h-36 overflow-y-auto rounded-lg border border-[var(--su-border)] p-2 space-y-1 text-[11px]">
          {preview.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 text-[var(--su-text-secondary)]">
              <span className="truncate">
                <span className="font-mono text-[var(--su-accent)] uppercase mr-1.5">{item.action}</span>
                {item.title || item.type}
              </span>
              <span className="font-mono text-[10px] text-[var(--su-text-muted)] shrink-0 tabular-nums">
                ({Math.round(item.x)}, {Math.round(item.y)}) {Math.round(item.width)}×{Math.round(item.height)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
