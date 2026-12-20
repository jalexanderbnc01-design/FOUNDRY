/**
 * Foundry Stage 5 — Compact Contextual AI Selection Toolbar (Phase 44.3)
 * Appears cleanly above selected canvas objects without visual clutter:
 * [ Ask AI ] [ Organize ] [ Connect ] [ Generate ] [ More ]
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  GitBranch,
  Layers,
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
import { CANVAS_SUPPORTED_APPS, applicationObjectManager } from "../../services/canvas/ApplicationObjectManager";
import { BUILTIN_WORKSPACE_TEMPLATES, workspaceBuilderService } from "../../services/workspaces/WorkspaceBuilderService";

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
    return {
      placement: placeContextualControls(
        screenBounds,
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
      className="fixed z-[70] select-none foundry-scroll-area overflow-y-auto flex flex-wrap"
      style={{
        left: screenPos.placement.x,
        top: screenPos.placement.y,
        maxWidth: `${Math.max(240, screenPos.workspace.width - 16)}px`,
        maxHeight: `${Math.max(120, screenPos.workspace.height - 16)}px`,
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap max-w-full items-center gap-1 px-1.5 py-1 rounded-xl border border-slate-700/80 bg-[#12161e]/95 backdrop-blur-md shadow-2xl text-slate-100 text-xs">
        <button
          onClick={() => askAI("Explain and analyze the selected canvas objects.")}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/35 font-medium cursor-pointer whitespace-nowrap"
        >
          <Sparkles size={12} /> Ask AI
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "organize" ? null : "organize"))}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap ${
            openMenu === "organize" ? "bg-slate-800 text-sky-300" : "text-slate-200"
          }`}
        >
          <LayoutGrid size={12} /> Organize
        </button>

        <button
          onClick={async () => {
            setOpenMenu(null);
            const res = await relationshipEngine.suggestRelationships(boardId, elements, selectedIds);
            onOpenRelationships();
            onNotify?.(
              res.length > 0
                ? `Found ${res.length} suggested connection(s) to review.`
                : "Opened Relationship Inspector."
            );
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800 text-slate-200 cursor-pointer whitespace-nowrap"
        >
          <GitBranch size={12} /> Connect
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "generate" ? null : "generate"))}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap ${
            openMenu === "generate" ? "bg-slate-800 text-sky-300" : "text-slate-200"
          }`}
        >
          <Wand2 size={12} /> Generate
        </button>

        <button
          onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
          className={`p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer ${
            openMenu === "more" ? "bg-slate-800 text-sky-300" : "text-slate-300"
          }`}
          title="Apps & Workspace Templates"
        >
          <MoreHorizontal size={13} />
        </button>
      </div>

      {/* Organize Popover (12 Layouts with Preview) */}
      {openMenu === "organize" && (
        <div className="mt-1.5 w-72 rounded-xl border border-slate-700 bg-[#141923] shadow-2xl p-2 text-xs text-slate-100">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Preview Intelligent Layout ({selectedIds.length} selected)
          </div>
          <div className="grid grid-cols-2 gap-1 max-h-60 overflow-y-auto mt-1">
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
                className="px-2 py-1.5 rounded-lg bg-slate-900/80 hover:bg-sky-500/20 border border-slate-800 hover:border-sky-500/40 text-left cursor-pointer"
              >
                <div className="font-medium text-slate-100 text-[11px]">{lt.label}</div>
                <div className="text-[9px] text-slate-400 truncate">{lt.description}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Generate Popover */}
      {openMenu === "generate" && (
        <div className="mt-1.5 w-64 rounded-xl border border-slate-700 bg-[#141923] shadow-2xl p-1.5 text-xs text-slate-100 space-y-1">
          <button
            onClick={() =>
              askAI("Summarize the selected canvas objects into a structured summary sticky note on the canvas.")
            }
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-left cursor-pointer"
          >
            Summarize Selected Objects
          </button>
          <button
            onClick={() =>
              askAI("Generate flashcards or key exam review questions from the selected canvas objects.")
            }
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-left cursor-pointer"
          >
            Generate Flashcards
          </button>
          <button
            onClick={() =>
              askAI("Generate a structured study guide note based on the selected objects and active course.")
            }
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-left cursor-pointer"
          >
            Generate Study Guide
          </button>
          <button
            onClick={() =>
              askAI("Create a structured presentation outline or slide cards from the selected objects.")
            }
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-left cursor-pointer"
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
            className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-left text-emerald-300 cursor-pointer"
          >
            Save Selection as Template
          </button>
        </div>
      )}

      {/* More Popover: Embed App Card or Build Workspace Template */}
      {openMenu === "more" && (
        <div className="mt-1.5 w-72 rounded-xl border border-slate-700 bg-[#141923] shadow-2xl p-2 text-xs text-slate-100 space-y-2 max-h-72 overflow-y-auto">
          <div>
            <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Layers size={10} /> Embed Interactive App Card
            </div>
            <div className="grid grid-cols-2 gap-1">
              {CANVAS_SUPPORTED_APPS.map((app) => (
                <button
                  key={app.appId}
                  onClick={() => {
                    setOpenMenu(null);
                    const bounds = spatialContextManager.getSelectionBounds(selectedElements);
                    const card = applicationObjectManager.createApplicationCardElement({
                      appId: app.appId,
                      x: (bounds?.right || 160) + 48,
                      y: bounds?.y || 120,
                      expanded: false,
                    });
                    canvasIntelligenceService.createObjectsTransaction(
                      [card],
                      `Embed ${app.name} card`,
                      "canvas.create_application_card"
                    );
                    onNotify?.(`Embedded ${app.name} on canvas.`);
                  }}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left truncate text-[11px] cursor-pointer"
                >
                  {app.name}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 pt-1.5">
            <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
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
                  className="w-full px-2 py-1 rounded bg-slate-900 hover:bg-sky-500/15 border border-slate-800 text-left text-[11px] flex items-center justify-between cursor-pointer"
                >
                  <span className="truncate">{tpl.name}</span>
                  <span className="text-[9px] text-slate-400 uppercase ml-1">{tpl.category}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
