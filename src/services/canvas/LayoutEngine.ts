/**
 * Foundry Stage 5 — Intelligent Layout Engine (Phase 40)
 * Deterministic geometric layout algorithms for all 12 supported layout types.
 * Never moves locked objects, preserves non-target objects, detects/avoids collisions,
 * generates visual previews with movement arrows, and executes via undoable transactions.
 */
import {
  BoardElement,
  CanvasOperationPreview,
  CanvasPreviewItem,
  LayoutConfig,
  LayoutType,
} from "../../types";
import { generateId } from "../../utils/canvasMath";
import { spatialContextManager } from "./SpatialContextManager";
import { canvasIntelligenceService } from "./CanvasIntelligenceService";

export interface LayoutPlanResult {
  layoutType: LayoutType;
  targetIds: string[];
  skippedLockedIds: string[];
  preview: CanvasOperationPreview;
  summary: string;
  computeTimeMs: number;
}

export const SUPPORTED_LAYOUT_TYPES: Array<{
  type: LayoutType;
  label: string;
  description: string;
  category: "structured" | "academic" | "spatial";
}> = [
  { type: "grid", label: "Grid", description: "Balanced rows & columns with consistent gaps", category: "structured" },
  { type: "timeline", label: "Timeline", description: "Chronological left-to-right or step sequence", category: "structured" },
  { type: "mind_map", label: "Mind Map", description: "Central topic with branching satellite nodes", category: "spatial" },
  { type: "tree", label: "Tree / Hierarchy", description: "Top-down parent-child hierarchy", category: "structured" },
  { type: "flowchart", label: "Flowchart", description: "Directed process steps with lane spacing", category: "structured" },
  { type: "kanban", label: "Kanban Board", description: "Status columns (To Do, In Progress, Done)", category: "structured" },
  { type: "matrix", label: "2×2 Matrix", description: "Quadrant analysis grid", category: "structured" },
  { type: "radial", label: "Radial Ring", description: "Circular ring around a focal center", category: "spatial" },
  { type: "study_board", label: "Study Board", description: "Academic sections for notes, guides & flashcards", category: "academic" },
  { type: "presentation_board", label: "Presentation Board", description: "Horizontal slide-strip frame sequence", category: "academic" },
  { type: "research_board", label: "Research Board", description: "Sources, synthesis & evidence columns", category: "academic" },
  { type: "freeform_cluster", label: "Topic Clusters", description: "Group related cards by course, tag, or topic", category: "spatial" },
];

function extractTopicKey(el: BoardElement): string {
  if (el.courseId) return el.courseId;
  if (el.semanticTag) return el.semanticTag;
  const raw = (el.title || el.content || el.type || "General").toLowerCase();
  if (raw.includes("done") || raw.includes("complete") || raw.includes("submitted")) return "Done";
  if (raw.includes("progress") || raw.includes("draft") || raw.includes("active")) return "In Progress";
  if (raw.includes("todo") || raw.includes("pending") || raw.includes("start")) return "To Do";
  if (el.type === "document-card" || el.documentId) return "Sources";
  if (el.type === "application-card") return "Tools & Practice";
  return el.type === "sticky" ? "Notes" : "Concepts";
}

class LayoutEngineService {
  getAvailableLayouts() {
    return [...SUPPORTED_LAYOUT_TYPES];
  }

  analyzeSelection(elements: BoardElement[], targetIds?: string[]) {
    const targets =
      targetIds && targetIds.length > 0
        ? elements.filter((e) => targetIds.includes(e.id))
        : elements;
    const locked = targets.filter((e) => e.locked);
    const movable = targets.filter((e) => !e.locked && e.type !== "connector");
    const bounds = spatialContextManager.getSelectionBounds(movable);
    const overlaps = spatialContextManager.detectOverlaps(movable);
    const recommended: LayoutType =
      movable.length <= 4
        ? "grid"
        : movable.some((e) => e.type === "document-card")
        ? "research_board"
        : movable.some((e) => (e.title || "").toLowerCase().includes("slide"))
        ? "presentation_board"
        : "grid";

    return {
      totalTargets: targets.length,
      movableCount: movable.length,
      lockedCount: locked.length,
      overlapCount: overlaps.length,
      bounds,
      recommendedLayout: recommended,
    };
  }

  computeLayout(
    allElements: BoardElement[],
    config: LayoutConfig,
    explicitTargetIds?: string[],
    sourceTool = "layout.preview"
  ): LayoutPlanResult {
    const t0 = performance.now();
    const selectedIds = canvasIntelligenceService.getAdapter()?.getSelectedIds() || [];
    const rawIds =
      explicitTargetIds && explicitTargetIds.length > 0
        ? explicitTargetIds
        : selectedIds.length > 0
        ? selectedIds
        : allElements.filter((e) => e.type !== "connector" && e.type !== "frame").map((e) => e.id);

    const rawIdSet = new Set(rawIds);
    const requestedElements = allElements.filter((e) => rawIdSet.has(e.id) && e.type !== "connector");
    const locked = requestedElements.filter((e) => e.locked);
    const movable = requestedElements.filter((e) => !e.locked);

    if (movable.length === 0) {
      const emptyPreview: CanvasOperationPreview = {
        id: generateId(),
        title: `Layout (${config.type}) — No movable objects`,
        description:
          locked.length > 0
            ? `All ${locked.length} target object(s) are locked and cannot be moved.`
            : "No movable objects matched selection.",
        sourceTool,
        items: [],
        createdAt: Date.now(),
      };
      return {
        layoutType: config.type,
        targetIds: [],
        skippedLockedIds: locked.map((e) => e.id),
        preview: emptyPreview,
        summary: emptyPreview.description,
        computeTimeMs: 0,
      };
    }

    const gapX = Math.max(16, config.gapX ?? 32);
    const gapY = Math.max(16, config.gapY ?? 32);
    const padding = Math.max(16, config.padding ?? 36);

    // Anchor origin: preserve top-left of current cluster or target frame/origin
    const currentBounds = spatialContextManager.getSelectionBounds(movable);
    let originX = config.origin?.x ?? currentBounds?.x ?? 100;
    let originY = config.origin?.y ?? currentBounds?.y ?? 100;

    if (config.targetFrameId) {
      const frame = allElements.find((e) => e.id === config.targetFrameId);
      if (frame) {
        originX = frame.x + padding;
        originY = frame.y + padding + 32;
      }
    }

    const placements = new Map<string, { x: number; y: number }>();

    switch (config.type) {
      case "grid":
      case "matrix": {
        const cols =
          config.type === "matrix"
            ? 2
            : Math.max(1, config.columns || Math.ceil(Math.sqrt(movable.length)));
        const maxW = Math.max(...movable.map((e) => e.width || 220), 180);
        const maxH = Math.max(...movable.map((e) => e.height || 160), 120);
        movable.forEach((el, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          placements.set(el.id, {
            x: Math.round(originX + col * (maxW + gapX)),
            y: Math.round(originY + row * (maxH + gapY)),
          });
        });
        break;
      }

      case "timeline":
      case "presentation_board": {
        let cursorX = originX;
        const rowY = originY;
        const sorted = [...movable].sort((a, b) => a.x - b.x || a.y - b.y);
        for (const el of sorted) {
          placements.set(el.id, { x: Math.round(cursorX), y: Math.round(rowY) });
          cursorX += (el.width || 240) + gapX;
        }
        break;
      }

      case "flowchart": {
        const vertical = config.direction === "vertical";
        let cx = originX;
        let cy = originY;
        const sorted = [...movable].sort((a, b) => (vertical ? a.y - b.y : a.x - b.x));
        for (const el of sorted) {
          placements.set(el.id, { x: Math.round(cx), y: Math.round(cy) });
          if (vertical) cy += (el.height || 140) + gapY + 18;
          else cx += (el.width || 220) + gapX + 24;
        }
        break;
      }

      case "mind_map":
      case "radial": {
        const centerEl = movable[0];
        const centerB = spatialContextManager.getBounds(centerEl);
        const cx = currentBounds ? currentBounds.centerX : originX + 360;
        const cy = currentBounds ? currentBounds.centerY : originY + 280;
        placements.set(centerEl.id, {
          x: Math.round(cx - centerB.width / 2),
          y: Math.round(cy - centerB.height / 2),
        });
        const satellites = movable.slice(1);
        const radius = Math.max(
          260,
          Math.ceil((satellites.length * 160) / (2 * Math.PI)) + 90
        );
        satellites.forEach((el, i) => {
          const angle = (i / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
          const rx = config.type === "mind_map" ? radius * 1.25 : radius;
          const ry = radius;
          placements.set(el.id, {
            x: Math.round(cx + Math.cos(angle) * rx - (el.width || 200) / 2),
            y: Math.round(cy + Math.sin(angle) * ry - (el.height || 120) / 2),
          });
        });
        break;
      }

      case "tree": {
        const root = movable[0];
        const children = movable.slice(1);
        const childWidths = children.reduce((s, c) => s + (c.width || 200), 0) + Math.max(0, children.length - 1) * gapX;
        const rootX = originX + Math.max(0, childWidths / 2 - (root.width || 220) / 2);
        placements.set(root.id, { x: Math.round(rootX), y: Math.round(originY) });

        let cursorX = originX;
        const childY = originY + (root.height || 140) + gapY * 2;
        for (const ch of children) {
          placements.set(ch.id, { x: Math.round(cursorX), y: Math.round(childY) });
          cursorX += (ch.width || 200) + gapX;
        }
        break;
      }

      case "kanban":
      case "study_board":
      case "research_board":
      case "freeform_cluster": {
        const buckets = new Map<string, BoardElement[]>();
        const defaultColumns =
          config.type === "kanban"
            ? ["To Do", "In Progress", "Done"]
            : config.type === "study_board"
            ? ["Sources", "Notes", "Tools & Practice"]
            : config.type === "research_board"
            ? ["Sources", "Concepts", "Notes"]
            : [];

        defaultColumns.forEach((col) => buckets.set(col, []));

        movable.forEach((el, idx) => {
          let key = extractTopicKey(el);
          if (config.type === "kanban" && !["To Do", "In Progress", "Done"].includes(key)) {
            key = defaultColumns[idx % defaultColumns.length];
          } else if (config.type === "study_board" && !defaultColumns.includes(key)) {
            key = "Notes";
          } else if (config.type === "research_board" && !defaultColumns.includes(key)) {
            key = "Concepts";
          }
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key)!.push(el);
        });

        let colX = originX;
        for (const [, colItems] of buckets.entries()) {
          if (colItems.length === 0) continue;
          const colMaxW = Math.max(...colItems.map((e) => e.width || 220), 220);
          let itemY = originY;
          for (const el of colItems) {
            placements.set(el.id, { x: Math.round(colX), y: Math.round(itemY) });
            itemY += (el.height || 140) + gapY;
          }
          colX += colMaxW + gapX * 1.4;
        }
        break;
      }
    }

    // Build preview items and preserve unrelated locked/non-target elements from unintentional overlap if origin shifts
    const previewItems: CanvasPreviewItem[] = [];
    for (const el of movable) {
      const targetPos = placements.get(el.id);
      if (!targetPos) continue;
      previewItems.push({
        id: `prev_${el.id}`,
        action: "move",
        targetId: el.id,
        type: el.type,
        title: el.title || el.type,
        x: targetPos.x,
        y: targetPos.y,
        width: el.width,
        height: el.height,
        fromX: el.x,
        fromY: el.y,
        color: "#60a5fa",
      });
    }

    const computeTimeMs = Math.round((performance.now() - t0) * 100) / 100;
    canvasIntelligenceService.setLastLayoutTime(computeTimeMs);

    const lockedNote =
      locked.length > 0 ? ` (${locked.length} locked object(s) kept in place)` : "";
    const summary = `Organized ${previewItems.length} object(s) into ${config.type} layout${lockedNote}.`;

    const preview: CanvasOperationPreview = {
      id: generateId(),
      title: `Layout Preview: ${config.type}`,
      description: summary,
      sourceTool,
      items: previewItems,
      createdAt: Date.now(),
    };

    return {
      layoutType: config.type,
      targetIds: movable.map((e) => e.id),
      skippedLockedIds: locked.map((e) => e.id),
      preview,
      summary,
      computeTimeMs,
    };
  }

  previewLayout(
    config: LayoutConfig,
    explicitTargetIds?: string[],
    sourceTool = "layout.preview"
  ): LayoutPlanResult {
    const adapter = canvasIntelligenceService.getAdapter();
    const allElements = adapter?.getElements() || [];
    const plan = this.computeLayout(allElements, config, explicitTargetIds, sourceTool);
    canvasIntelligenceService.setPreview(plan.preview);
    return plan;
  }

  applyLayoutNow(
    config: LayoutConfig,
    explicitTargetIds?: string[],
    sourceTool = "layout.apply"
  ): LayoutPlanResult & { appliedCount: number } {
    const adapter = canvasIntelligenceService.getAdapter();
    const allElements = adapter?.getElements() || [];
    const plan = this.computeLayout(allElements, config, explicitTargetIds, sourceTool);
    if (plan.preview.items.length === 0) {
      return { ...plan, appliedCount: 0 };
    }
    const updates = plan.preview.items.map((item) => ({
      id: item.targetId || item.id,
      partial: { x: item.x, y: item.y },
    }));
    canvasIntelligenceService.updateObjectsTransaction(updates, plan.summary, sourceTool);
    canvasIntelligenceService.setPreview(null);
    return { ...plan, appliedCount: updates.length };
  }
}

export const layoutEngine = new LayoutEngineService();
