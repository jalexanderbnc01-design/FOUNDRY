/**
 * Foundry Stage 5 — Compact Contextual AI Selection Toolbar (Phase 44.3)
 * Appears cleanly above selected canvas objects without visual clutter:
 * [ Ask AI ] [ Organize ] [ Connect ] [ Generate ] [ More ]
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  GitBranch,
  LayoutGrid,
  MoreHorizontal,
  Sparkles,
  Wand2,
} from "lucide-react";
import { BoardElement, LayoutType, Viewport } from "../../types";
import { spatialContextManager } from "../../services/canvas/SpatialContextManager";
import { worldToScreen } from "../../utils/canvasMath";
import { getFloatingPanelObstacles, getInterfaceInsets, getWorkspaceRect, placeContextualControls, CONTEXTUAL_GAP } from "../../utils/layout";
import { layoutEngine, SUPPORTED_LAYOUT_TYPES } from "../../services/canvas/LayoutEngine";
import { relationshipEngine } from "../../services/canvas/RelationshipEngine";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { BUILTIN_WORKSPACE_TEMPLATES, workspaceBuilderService } from "../../services/workspaces/WorkspaceBuilderService";
import { FOUNDRY_Z_LAYERS } from "../../theme";

interface AISelectionToolbarProps {
  boardId: string;
  elements: BoardElement[];
  selectedIds: string[];
  viewport: Viewport;
  editingId: string | null;
  onOpenRelationships: () => void;
  onNotify?: (msg: string) => void;
}

export const AISelectionToolbar: React.FC<AISelectionToolbarProps> = ({
  boardId,
  elements,
  selectedIds,
  viewport,
  editingId,
  onOpenRelationships,
  onNotify,
}) => {
  const [openMenu, setOpenMenu] = useState<"organize" | "generate" | "more" | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarSize, setToolbarSize] = useState({ width: 420, height: 32 });
  const [, setLayoutRevision] = useState(0);
  useEffect(() => {
    const update = () => setLayoutRevision((revision) => revision + 1);
    window.addEventListener("foundry:interface-layout-changed", update);
    return () => window.removeEventListener("foundry:interface-layout-changed", update);
  }, []);
  useEffect(() => {
    const relevant = (record: MutationRecord) => {
      const target = record.target as Element;
      if (target.id === "canvas-property-bar" || target.hasAttribute("data-foundry-floating-panel")) return true;
      return Array.from(record.addedNodes).some((node) => node instanceof Element && (
        node.id === "canvas-property-bar" || node.hasAttribute("data-foundry-floating-panel")
      ));
    };
    const observer = new MutationObserver((records) => {
      if (records.some(relevant)) setLayoutRevision((revision) => revision + 1);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const element = toolbarRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && (Math.abs(rect.width - toolbarSize.width) > 1 || Math.abs(rect.height - toolbarSize.height) > 1)) {
      setToolbarSize({ width: rect.width, height: rect.height });
    }
  });

  const selectedElements = useMemo(
    () => elements.filter((e) => selectedIds.includes(e.id)),
    [elements, selectedIds]
  );

  const screenPos = (() => {
    if (selectedElements.length === 0) return null;
    const bounds = spatialContextManager.getSelectionBounds(selectedElements);
    if (!bounds) return null;
    const topLeft = worldToScreen(bounds.x, bounds.y, viewport);
    const bottomRight = worldToScreen(bounds.x + bounds.width, bounds.y + bounds.height, viewport);
    const screenBounds = {
      x: topLeft.x,
      y: topLeft.y,
      width: Math.max(1, bottomRight.x - topLeft.x),
      height: Math.max(1, bottomRight.y - topLeft.y),
    };
    const selectedIdSet = new Set(selectedElements.map((element) => element.id));
    const obstacles = elements
      .filter((element) => !selectedIdSet.has(element.id))
      .map((element) => {
        const elementTopLeft = worldToScreen(element.x, element.y, viewport);
        const elementBottomRight = worldToScreen(element.x + element.width, element.y + element.height, viewport);
        return {
          x: elementTopLeft.x,
          y: elementTopLeft.y,
          width: Math.max(1, elementBottomRight.x - elementTopLeft.x),
          height: Math.max(1, elementBottomRight.y - elementTopLeft.y),
        };
      });
    const propertyBar = typeof document !== "undefined"
      ? document.getElementById("canvas-property-bar")?.getBoundingClientRect()
      : null;
    if (propertyBar && propertyBar.width > 0 && propertyBar.height > 0) {
      obstacles.push({ x: propertyBar.left, y: propertyBar.top, width: propertyBar.width, height: propertyBar.height });
    }
    const insets = getInterfaceInsets();
    const reserveRotateHandle =
      selectedElements.length === 1 &&
      !selectedElements[0].locked &&
      selectedElements[0].type !== "connector";
    const targetBounds = reserveRotateHandle
      ? {
          ...screenBounds,
          y: screenBounds.y - 34,
          height: screenBounds.height + 34,
        }
      : screenBounds;
    return {
      placement: placeContextualControls(
        targetBounds,
        toolbarSize,
        insets,
        [...obstacles, ...getFloatingPanelObstacles(["ai-selection-toolbar"])],
        CONTEXTUAL_GAP,
      ),
      workspace: getWorkspaceRect(insets),
    };
  })();

  if (selectedIds.length === 0 || editingId || !screenPos) return null;

  const askAI = (prompt: string) => {
    setOpenMenu(null);
    canvasIntelligenceService.getAdapter()?.askAIForSelection?.(prompt, "selection");
  };

  return (
    <div
      id="ai-selection-toolbar"
      ref={toolbarRef}
      className="fixed select-none foundry-scroll-area overflow-y-auto flex flex-wrap"
      style={{
        zIndex: FOUNDRY_Z_LAYERS.contextualTools,
        left: screenPos.placement.x,
        top: screenPos.placement.y,
        maxWidth: `${Math.max(240, screenPos.workspace.width - 16)}px`,
        maxHeight: `${Math.max(120, screenPos.workspace.height - 16)}px`,
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="foundry-panel sg-surface sg-layer-floating flex flex-wrap max-w-full items-center gap-1 px-1.5 py-1 rounded-xl border border-[var(--su-border)] text-[var(--su-text-primary)] text-xs">
        <button
          onClick={() => askAI("Explain and analyze the selected canvas objects.")}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--su-accent-soft)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-accent)] border border-[var(--su-accent)]/35 font-medium cursor-pointer whitespace-nowrap transition-colors"
        >
          <Sparkles size={12} /> Ask AI
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "organize" ? null : "organize"))}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer whitespace-nowrap transition-colors ${
            openMenu === "organize" ? "bg-[var(--su-glass-bg-control)] text-[var(--su-accent)]" : "text-[var(--su-text-primary)]"
          }`}
        >
          <LayoutGrid size={12} /> Organize
        </button>

        <button
          onClick={() => {
            setOpenMenu(null);
            onOpenRelationships();
            onNotify?.("Opened Relationship Inspector. Suggestions are not saved until you add them.");
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] cursor-pointer whitespace-nowrap transition-colors"
        >
          <GitBranch size={12} /> Connect
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "generate" ? null : "generate"))}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer whitespace-nowrap transition-colors ${
            openMenu === "generate" ? "bg-[var(--su-glass-bg-control)] text-[var(--su-accent)]" : "text-[var(--su-text-primary)]"
          }`}
        >
          <Wand2 size={12} /> Generate
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
          className={`p-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer transition-colors ${
            openMenu === "more" ? "bg-[var(--su-glass-bg-control)] text-[var(--su-accent)]" : "text-[var(--su-text-secondary)]"
          }`}
          title="Apps & Workspace Templates"
        >
          <MoreHorizontal size={13} />
        </button>
      </div>

      {/* Organize Popover (12 Layouts with Preview) */}
      {openMenu === "organize" && (
        <div className="foundry-menu sg-surface sg-layer-popover mt-1.5 w-72 rounded-xl border border-[var(--su-border)] p-2 text-xs text-[var(--su-text-primary)]">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">
            Preview Intelligent Layout ({selectedIds.length} selected)
          </div>
          <div className="foundry-scroll-area grid grid-cols-2 gap-1 max-h-60 overflow-y-auto mt-1">
            {SUPPORTED_LAYOUT_TYPES.map((lt) => (
              <button
                key={lt.type}
                onClick={() => {
                  setOpenMenu(null);
                  const plan = layoutEngine.previewLayout(
                    { type: lt.type as LayoutType },
                    selectedIds,
                    "layout.preview"
                  );
                  onNotify?.(plan.summary);
                }}
                className="px-2 py-1.5 rounded-lg bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-accent-soft)] border border-[var(--su-border)] hover:border-[var(--su-accent)]/40 text-left cursor-pointer transition-colors"
              >
                <div className="font-medium text-[var(--su-text-primary)] text-[11px]">{lt.label}</div>
                <div className="text-[9px] text-[var(--su-text-muted)] truncate">{lt.description}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Generate Popover */}
      {openMenu === "generate" && (
        <div className="foundry-menu sg-surface sg-layer-popover mt-1.5 w-64 rounded-xl border border-[var(--su-border)] p-1.5 text-xs text-[var(--su-text-primary)] space-y-1">
          <button
            onClick={() =>
              askAI("Summarize the selected canvas objects into a structured summary sticky note on the canvas.")
            }
            className="foundry-menu-item w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-left cursor-pointer"
          >
            Summarize Selected Objects
          </button>
          <button
            onClick={() =>
              askAI("Generate flashcards or key exam review questions from the selected canvas objects.")
            }
            className="foundry-menu-item w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-left cursor-pointer"
          >
            Generate Flashcards
          </button>
          <button
            onClick={() =>
              askAI("Generate a structured study guide note based on the selected objects and active course.")
            }
            className="foundry-menu-item w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-left cursor-pointer"
          >
            Generate Study Guide
          </button>
          <button
            onClick={() =>
              askAI("Create a structured presentation outline or slide cards from the selected objects.")
            }
            className="foundry-menu-item w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-left cursor-pointer"
          >
            Create Presentation Outline
          </button>
          <button
            onClick={async () => {
              setOpenMenu(null);
              const tpl = await workspaceBuilderService.saveSelectionAsTemplate({
                name: `Selection Template (${selectedIds.length} items)`,
                category: "general",
              });
              onNotify?.(`Saved template "${tpl.name}".`);
            }}
            className="foundry-menu-item w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--su-glass-bg-control-hover)] text-left text-[var(--su-success)] cursor-pointer"
          >
            Save Selection as Template
          </button>
        </div>
      )}

      {/* More Popover: Embed App Card or Build Workspace Template */}
      {openMenu === "more" && (
        <div className="foundry-menu sg-surface sg-layer-popover foundry-scroll-area mt-1.5 w-72 rounded-xl border border-[var(--su-border)] p-2 text-xs text-[var(--su-text-primary)] space-y-2 max-h-72 overflow-y-auto">
          <div>
            <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">
              Preview Workspace Template
            </div>
            <div className="space-y-1">
              {BUILTIN_WORKSPACE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => {
                    setOpenMenu(null);
                    const plan = workspaceBuilderService.generatePlan({ templateType: tpl.id });
                    workspaceBuilderService.previewPlan(plan.id);
                    onNotify?.(`Previewing "${plan.title}" — click Apply to build.`);
                  }}
                  className="w-full px-2 py-1 rounded bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-accent-soft)] border border-[var(--su-border)] text-left text-[11px] flex items-center justify-between cursor-pointer transition-colors"
                >
                  <span className="truncate">{tpl.name}</span>
                  <span className="text-[9px] text-[var(--su-text-muted)] uppercase ml-1">{tpl.category}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
