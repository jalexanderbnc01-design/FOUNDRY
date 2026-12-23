/**
 * Foundry Stage 5 — AI Tool Registry Extensions (Phases 38, 40, 41, 42, 43)
 * Registers comprehensive Canvas, Layout, Vision, Connections, and Workspace tools
 * backed by CanvasIntelligenceService, SpatialContextManager, LayoutEngine,
 * VisualContextService, RelationshipEngine, ApplicationObjectManager, and WorkspaceBuilderService.
 */
import { BoardElement, CanvasContextScope, LayoutType, RelationshipType } from "../../types";
import { generateId } from "../../utils/canvasMath";
import { AIToolDefinition } from "./types";
import { canvasIntelligenceService, CanvasIntelligenceError } from "../canvas/CanvasIntelligenceService";
import { spatialContextManager } from "../canvas/SpatialContextManager";
import { layoutEngine } from "../canvas/LayoutEngine";
import { ALL_RELATIONSHIP_TYPES, relationshipEngine } from "../canvas/RelationshipEngine";
import { applicationObjectManager } from "../canvas/ApplicationObjectManager";
import { visualContextService } from "../vision/VisualContextService";
import { workspaceBuilderService } from "../workspaces/WorkspaceBuilderService";
import { registerWorkspaceTools } from "./WorkspaceToolRegistrations";

function wrapTool<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err: any) {
    if (err instanceof CanvasIntelligenceError) {
      throw new Error(`${err.code}: ${err.message}`);
    }
    throw err;
  }
}

function getLiveElements(): {
  elements: BoardElement[];
  selectedIds: string[];
  boardId: string;
} {
  const adapter = canvasIntelligenceService.getAdapter();
  if (!adapter) {
    throw new Error("Canvas adapter is not attached.");
  }
  return {
    elements: adapter.getElements(),
    selectedIds: adapter.getSelectedIds(),
    boardId: adapter.getBoardId(),
  };
}

export function registerStage5Tools(tools: Map<string, AIToolDefinition>) {
  const reg = (def: AIToolDefinition) => {
    tools.set(def.name, def);
  };

  // =========================================================================
  // 1. CANVAS READING TOOLS
  // =========================================================================
  reg({
    name: "canvas.get_state",
    namespace: "canvas",
    description: "Inspect full Canvas State Model for the active scope (selection, visible, frame, group, course, workspace, all).",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          enum: ["selection", "visible", "frame", "group", "course", "workspace", "all"],
        },
        frameId: { type: "string" },
        groupId: { type: "string" },
        courseId: { type: "string" },
      },
    },
    handler: (args) =>
      wrapTool(() =>
        canvasIntelligenceService.getCanvasStateModel(args.scope as CanvasContextScope | undefined, {
          frameId: args.frameId,
          groupId: args.groupId,
          courseId: args.courseId,
        })
      ),
  });

  reg({
    name: "canvas.get_object",
    namespace: "canvas",
    description: "Inspect a single canvas object by ID or title query (returns ambiguity if multiple match).",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        idOrQuery: { type: "string" },
      },
      required: ["idOrQuery"],
    },
    handler: (args) =>
      wrapTool(() => {
        const res = canvasIntelligenceService.resolveObjectQuery(String(args.idOrQuery));
        const { elements } = getLiveElements();
        if (res.status === "exact") {
          return {
            status: "exact",
            object: canvasIntelligenceService.toManifest(res.matches[0], elements),
          };
        }
        return {
          status: res.status,
          reason: res.reason,
          candidates: res.candidates,
        };
      }),
  });

  reg({
    name: "canvas.get_visible_objects",
    namespace: "canvas",
    description: "Return all canvas objects intersecting the current viewport.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        const { elements, allElements } = canvasIntelligenceService.getScopedElements("visible");
        return {
          count: elements.length,
          objects: elements.map((el) => canvasIntelligenceService.toManifest(el, allElements)),
        };
      }),
  });

  reg({
    name: "canvas.get_frame",
    namespace: "canvas",
    description: "Inspect a frame and all objects contained inside it.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { frameId: { type: "string" } },
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements, allElements } = canvasIntelligenceService.getScopedElements("frame", {
          frameId: args.frameId,
        });
        return {
          count: elements.length,
          objects: elements.map((el) => canvasIntelligenceService.toManifest(el, allElements)),
        };
      }),
  });

  reg({
    name: "canvas.get_group",
    namespace: "canvas",
    description: "Inspect all objects belonging to a group.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { groupId: { type: "string" } },
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements, allElements } = canvasIntelligenceService.getScopedElements("group", {
          groupId: args.groupId,
        });
        return {
          count: elements.length,
          objects: elements.map((el) => canvasIntelligenceService.toManifest(el, allElements)),
        };
      }),
  });

  reg({
    name: "canvas.get_connections",
    namespace: "canvas",
    description: "List visual connectors and semantic relationships on the active board.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        const { elements, boardId } = getLiveElements();
        return {
          connectors: elements
            .filter((e) => e.type === "connector")
            .map((e) => ({
              id: e.id,
              fromId: e.startElementId,
              toId: e.endElementId,
              label: e.label,
            })),
          semanticRelationships: relationshipEngine.list(boardId),
        };
      }),
  });

  reg({
    name: "canvas.get_viewport",
    namespace: "canvas",
    description: "Get the current viewport position, zoom level, and visible world rectangle.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        const adapter = canvasIntelligenceService.getAdapter();
        if (!adapter) throw new Error("Canvas adapter not attached.");
        const vp = adapter.getViewport();
        const size = adapter.getContainerSize?.() || { width: 1280, height: 800 };
        return {
          viewport: vp,
          visibleRegion: spatialContextManager.getVisibleWorldRegion(vp, size.width, size.height),
        };
      }),
  });

  reg({
    name: "canvas.find_objects",
    namespace: "canvas",
    description: "Search canvas objects by title, content, type, appId, courseId, or spatial cue.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements, selectedIds } = getLiveElements();
        const res = canvasIntelligenceService.resolveObjectQuery(String(args.query));
        return {
          status: res.status,
          reason: res.reason,
          selectedCount: selectedIds.length,
          matches: res.matches.map((m) => canvasIntelligenceService.toManifest(m, elements)),
          candidates: res.candidates,
        };
      }),
  });

  reg({
    name: "canvas.find_nearby",
    namespace: "canvas",
    description: "Find objects spatially near a given object ID or world point.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        objectId: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        radius: { type: "number", minimum: 20, maximum: 5000 },
      },
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        let cx = typeof args.x === "number" ? args.x : 0;
        let cy = typeof args.y === "number" ? args.y : 0;
        if (args.objectId) {
          const target = elements.find((e) => e.id === args.objectId);
          if (!target) throw new Error(`Object "${args.objectId}" not found.`);
          const b = spatialContextManager.getBounds(target);
          cx = b.centerX;
          cy = b.centerY;
        }
        const radius = typeof args.radius === "number" ? args.radius : 450;
        const nearby = elements
          .filter((e) => e.id !== args.objectId)
          .map((e) => ({
            el: e,
            distance: spatialContextManager.centerDistance(
              { x: cx, y: cy, width: 1, height: 1, centerX: cx, centerY: cy, right: cx + 1, bottom: cy + 1 },
              spatialContextManager.getBounds(e)
            ),
          }))
          .filter((item) => item.distance <= radius)
          .sort((a, b) => a.distance - b.distance)
          .slice(0, 30);
        return {
          count: nearby.length,
          objects: nearby.map((n) => ({
            ...canvasIntelligenceService.toManifest(n.el, elements),
            distance: n.distance,
          })),
        };
      }),
  });

  reg({
    name: "canvas.inspect_region",
    namespace: "canvas",
    description: "Inspect all objects inside a world coordinate bounding box.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number", minimum: 10 },
        height: { type: "number", minimum: 10 },
      },
      required: ["x", "y", "width", "height"],
    },
    handler: (args) =>
      wrapTool(() => {
        canvasIntelligenceService.assertValidRect(args.x, args.y, args.width, args.height);
        const { elements } = getLiveElements();
        const inside = elements.filter((el) => {
          const b = spatialContextManager.getBounds(el);
          return !(
            b.right < args.x ||
            b.x > args.x + args.width ||
            b.bottom < args.y ||
            b.y > args.y + args.height
          );
        });
        return {
          count: inside.length,
          objects: inside.map((el) => canvasIntelligenceService.toManifest(el, elements)),
        };
      }),
  });

  reg({
    name: "canvas.get_bounds",
    namespace: "canvas",
    description: "Compute exact combined bounding box for object IDs or current selection.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements, selectedIds } = getLiveElements();
        const ids = Array.isArray(args.objectIds) && args.objectIds.length > 0 ? args.objectIds : selectedIds;
        const targets = elements.filter((e) => ids.includes(e.id));
        return {
          count: targets.length,
          bounds: spatialContextManager.getSelectionBounds(targets),
        };
      }),
  });

  // =========================================================================
  // 2. CANVAS CREATION TOOLS (Stage 5 Additions)
  // =========================================================================
  reg({
    name: "canvas.create_group",
    namespace: "canvas",
    description: "Group multiple canvas objects together under a shared groupId.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
      required: ["objectIds"],
    },
    handler: (args) =>
      wrapTool(() => {
        const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const updates = (args.objectIds as string[]).map((id) => ({
          id: String(id),
          partial: { groupId },
        }));
        const updated = canvasIntelligenceService.updateObjectsTransaction(
          updates,
          `Group ${updates.length} objects`,
          "canvas.create_group"
        );
        return { groupId, updatedIds: updated.map((e) => e.id) };
      }),
  });

  reg({
    name: "canvas.create_connector",
    namespace: "canvas",
    description: "Create a visual connector arrow between two objects with an optional semantic label.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        fromId: { type: "string" },
        toId: { type: "string" },
        label: { type: "string" },
        color: { type: "string" },
      },
      required: ["fromId", "toId"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const fromEl = elements.find((e) => e.id === args.fromId);
        const toEl = elements.find((e) => e.id === args.toId);
        if (!fromEl || !toEl) throw new Error("Source or target object not found.");
        const fb = spatialContextManager.getBounds(fromEl);
        const tb = spatialContextManager.getBounds(toEl);
        const conn: BoardElement = {
          id: generateId(),
          type: "connector",
          x: Math.min(fb.centerX, tb.centerX),
          y: Math.min(fb.centerY, tb.centerY),
          width: Math.max(20, Math.abs(tb.centerX - fb.centerX)),
          height: Math.max(20, Math.abs(tb.centerY - fb.centerY)),
          startElementId: fromEl.id,
          endElementId: toEl.id,
          startBinding: { elementId: fromEl.id, anchor: "center" },
          endBinding: { elementId: toEl.id, anchor: "center" },
          startPoint: { x: fb.centerX, y: fb.centerY },
          endPoint: { x: tb.centerX, y: tb.centerY },
          strokeColor: args.color || "#60a5fa",
          strokeWidth: 2,
          arrowEnd: true,
          endArrow: "arrow",
          content: args.label,
          label: args.label,
          zIndex: 5,
        };
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [conn],
          `Connect ${fromEl.title || fromEl.id} → ${toEl.title || toEl.id}`,
          "canvas.create_connector"
        );
        return { id: created.id, fromId: created.startElementId, toId: created.endElementId };
      }),
  });

  reg({
    name: "canvas.create_document_card",
    namespace: "canvas",
    description: "Place a structured Document Reference Card on the canvas linked to a knowledge document.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        documentId: { type: "string" },
        courseId: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
      },
      required: ["title"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const pos =
          typeof args.x === "number" && typeof args.y === "number"
            ? { x: args.x, y: args.y }
            : spatialContextManager.findAvailableSpace(elements, 270, 150, { anchorPoint: { x: 120, y: 120 } });
        const card: BoardElement = {
          id: generateId(),
          type: "document-card",
          title: String(args.title),
          content: String(args.summary || "Referenced knowledge source"),
          documentId: args.documentId,
          sourceDocumentIds: args.documentId ? [String(args.documentId)] : [],
          courseId: args.courseId,
          x: pos.x,
          y: pos.y,
          width: 270,
          height: 150,
          backgroundColor: "#171c24",
          strokeColor: "#60a5fa",
          zIndex: 7,
        };
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [card],
          `Create document card: ${card.title}`,
          "canvas.create_document_card"
        );
        return { id: created.id, title: created.title };
      }),
  });

  reg({
    name: "canvas.create_application_card",
    namespace: "canvas",
    description: "Embed an interactive Foundry educational application card onto the canvas.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        appId: { type: "string" },
        title: { type: "string" },
        courseId: { type: "string" },
        artifactId: { type: "string" },
        expanded: { type: "boolean" },
        x: { type: "number" },
        y: { type: "number" },
      },
      required: ["appId"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const pos =
          typeof args.x === "number" && typeof args.y === "number"
            ? { x: args.x, y: args.y }
            : spatialContextManager.findAvailableSpace(elements, 340, 220, { anchorPoint: { x: 140, y: 140 } });
        const card = applicationObjectManager.createApplicationCardElement({
          appId: String(args.appId),
          title: args.title,
          courseId: args.courseId,
          artifactId: args.artifactId,
          expanded: Boolean(args.expanded),
          x: pos.x,
          y: pos.y,
        });
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [card],
          `Create app card: ${card.title}`,
          "canvas.create_application_card"
        );
        return { id: created.id, appId: created.appId, title: created.title };
      }),
  });

  reg({
    name: "canvas.create_image",
    namespace: "canvas",
    description: "Place an image object on the canvas from a safe HTTP/HTTPS or data URL.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        imageUrl: { type: "string" },
        title: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number", minimum: 32 },
        height: { type: "number", minimum: 32 },
      },
      required: ["imageUrl"],
    },
    handler: (args) =>
      wrapTool(() => {
        const url = String(args.imageUrl || "");
        if (!/^(https?:\/\/|data:image\/|\/)/i.test(url)) {
          throw new Error("Invalid image URL scheme.");
        }
        const { elements } = getLiveElements();
        const w = args.width || 320;
        const h = args.height || 220;
        const pos =
          typeof args.x === "number" && typeof args.y === "number"
            ? { x: args.x, y: args.y }
            : spatialContextManager.findAvailableSpace(elements, w, h, { anchorPoint: { x: 120, y: 120 } });
        const img: BoardElement = {
          id: generateId(),
          type: "image",
          title: args.title || "Image",
          imageUrl: url,
          x: pos.x,
          y: pos.y,
          width: w,
          height: h,
          zIndex: 6,
        };
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [img],
          `Create image: ${img.title}`,
          "canvas.create_image"
        );
        return { id: created.id };
      }),
  });

  reg({
    name: "canvas.create_table",
    namespace: "canvas",
    description: "Create a structured table element on the canvas with headers and rows.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        headers: { type: "array", items: { type: "string" } },
        rows: { type: "array" },
        x: { type: "number" },
        y: { type: "number" },
      },
      required: ["headers", "rows"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const headers = Array.isArray(args.headers) ? args.headers.map(String) : ["Column 1", "Column 2"];
        const rows = Array.isArray(args.rows)
          ? args.rows.map((r: any) => (Array.isArray(r) ? r.map(String) : [String(r)]))
          : [];
        const w = Math.max(280, Math.min(820, headers.length * 140));
        const h = Math.max(140, Math.min(640, (rows.length + 2) * 38 + 36));
        const pos =
          typeof args.x === "number" && typeof args.y === "number"
            ? { x: args.x, y: args.y }
            : spatialContextManager.findAvailableSpace(elements, w, h, { anchorPoint: { x: 120, y: 120 } });
        const table: BoardElement = {
          id: generateId(),
          type: "table",
          title: args.title || "Structured Table",
          tableData: { headers, rows },
          x: pos.x,
          y: pos.y,
          width: w,
          height: h,
          backgroundColor: "#14181e",
          strokeColor: "#334155",
          zIndex: 7,
        };
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [table],
          `Create table: ${table.title}`,
          "canvas.create_table"
        );
        return { id: created.id, title: created.title };
      }),
  });

  // =========================================================================
  // 3. CANVAS MODIFICATION TOOLS (Locked-safe, Revision-safe, Undoable)
  // =========================================================================
  reg({
    name: "canvas.move_object",
    namespace: "canvas",
    description: "Move an unlocked canvas object to new coordinates.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        expectedRevision: { type: "integer" },
      },
      required: ["id", "x", "y"],
    },
    handler: (args) =>
      wrapTool(() => {
        const [updated] = canvasIntelligenceService.updateObjectsTransaction(
          [{ id: String(args.id), partial: { x: args.x, y: args.y }, expectedRevision: args.expectedRevision }],
          `Move object ${args.id}`,
          "canvas.move_object"
        );
        return { id: updated.id, x: updated.x, y: updated.y, revision: updated.revision };
      }),
  });

  reg({
    name: "canvas.resize_object",
    namespace: "canvas",
    description: "Resize an unlocked canvas object cleanly within valid bounds.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        width: { type: "number", minimum: 16, maximum: 10000 },
        height: { type: "number", minimum: 16, maximum: 10000 },
      },
      required: ["id", "width", "height"],
    },
    handler: (args) =>
      wrapTool(() => {
        const [updated] = canvasIntelligenceService.updateObjectsTransaction(
          [{ id: String(args.id), partial: { width: args.width, height: args.height } }],
          `Resize object ${args.id}`,
          "canvas.resize_object"
        );
        return { id: updated.id, width: updated.width, height: updated.height };
      }),
  });

  reg({
    name: "canvas.rotate_object",
    namespace: "canvas",
    description: "Rotate an unlocked canvas object (degrees).",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        rotation: { type: "number", minimum: -360, maximum: 360 },
      },
      required: ["id", "rotation"],
    },
    handler: (args) =>
      wrapTool(() => {
        const [updated] = canvasIntelligenceService.updateObjectsTransaction(
          [{ id: String(args.id), partial: { rotation: args.rotation } }],
          `Rotate object ${args.id}`,
          "canvas.rotate_object"
        );
        return { id: updated.id, rotation: updated.rotation };
      }),
  });

  reg({
    name: "canvas.update_content",
    namespace: "canvas",
    description: "Update the title or text content of an unlocked canvas object.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
      },
      required: ["id"],
    },
    handler: (args) =>
      wrapTool(() => {
        const partial: Partial<BoardElement> = {};
        if (typeof args.title === "string") partial.title = args.title;
        if (typeof args.content === "string") partial.content = args.content;
        const [updated] = canvasIntelligenceService.updateObjectsTransaction(
          [{ id: String(args.id), partial }],
          `Update content of ${args.id}`,
          "canvas.update_content"
        );
        return { id: updated.id, title: updated.title };
      }),
  });

  reg({
    name: "canvas.update_style",
    namespace: "canvas",
    description: "Update backgroundColor, strokeColor, textColor, or opacity of an unlocked object.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        backgroundColor: { type: "string" },
        strokeColor: { type: "string" },
        textColor: { type: "string" },
        opacity: { type: "number", minimum: 0.1, maximum: 1 },
      },
      required: ["id"],
    },
    handler: (args) =>
      wrapTool(() => {
        const partial: Partial<BoardElement> = {};
        if (args.backgroundColor) partial.backgroundColor = args.backgroundColor;
        if (args.strokeColor) partial.strokeColor = args.strokeColor;
        if (args.textColor) partial.textColor = args.textColor;
        if (typeof args.opacity === "number") partial.opacity = args.opacity;
        const [updated] = canvasIntelligenceService.updateObjectsTransaction(
          [{ id: String(args.id), partial }],
          `Restyle ${args.id}`,
          "canvas.update_style"
        );
        return { id: updated.id };
      }),
  });

  reg({
    name: "canvas.align_objects",
    namespace: "canvas",
    description: "Align multiple unlocked objects along left, center, right, top, middle, or bottom.",
    category: "move_multiple",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        objectIds: { type: "array", items: { type: "string" } },
        alignment: { type: "string", enum: ["left", "center", "right", "top", "middle", "bottom"] },
      },
      required: ["objectIds", "alignment"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const targets = elements.filter((e) => args.objectIds.includes(e.id));
        canvasIntelligenceService.assertUnlocked(targets);
        const bounds = spatialContextManager.getSelectionBounds(targets);
        if (!bounds) return { updatedCount: 0 };

        const updates = targets.map((el) => {
          let nx = el.x;
          let ny = el.y;
          if (args.alignment === "left") nx = bounds.x;
          else if (args.alignment === "center") nx = bounds.centerX - el.width / 2;
          else if (args.alignment === "right") nx = bounds.right - el.width;
          else if (args.alignment === "top") ny = bounds.y;
          else if (args.alignment === "middle") ny = bounds.centerY - el.height / 2;
          else if (args.alignment === "bottom") ny = bounds.bottom - el.height;
          return { id: el.id, partial: { x: Math.round(nx), y: Math.round(ny) } };
        });

        const updated = canvasIntelligenceService.updateObjectsTransaction(
          updates,
          `Align ${targets.length} objects (${args.alignment})`,
          "canvas.align_objects"
        );
        return { updatedCount: updated.length };
      }),
  });

  reg({
    name: "canvas.distribute_objects",
    namespace: "canvas",
    description: "Evenly distribute unlocked objects horizontally or vertically.",
    category: "move_multiple",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        objectIds: { type: "array", items: { type: "string" } },
        axis: { type: "string", enum: ["horizontal", "vertical"] },
        gap: { type: "number", minimum: 12, maximum: 400 },
      },
      required: ["objectIds", "axis"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const targets = elements.filter((e) => args.objectIds.includes(e.id));
        canvasIntelligenceService.assertUnlocked(targets);
        if (targets.length < 2) return { updatedCount: 0 };
        const gap = typeof args.gap === "number" ? args.gap : 32;
        const sorted = [...targets].sort((a, b) => (args.axis === "horizontal" ? a.x - b.x : a.y - b.y));
        let cursor = args.axis === "horizontal" ? sorted[0].x : sorted[0].y;
        const updates = sorted.map((el) => {
          const partial =
            args.axis === "horizontal" ? { x: Math.round(cursor) } : { y: Math.round(cursor) };
          cursor += (args.axis === "horizontal" ? el.width : el.height) + gap;
          return { id: el.id, partial };
        });
        const updated = canvasIntelligenceService.updateObjectsTransaction(
          updates,
          `Distribute ${targets.length} objects (${args.axis})`,
          "canvas.distribute_objects"
        );
        return { updatedCount: updated.length };
      }),
  });

  reg({
    name: "canvas.group_objects",
    namespace: "canvas",
    description: "Assign a common groupId to the specified object IDs.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
      required: ["objectIds"],
    },
    handler: (args) => tools.get("canvas.create_group")!.handler!(args),
  });

  reg({
    name: "canvas.ungroup_objects",
    namespace: "canvas",
    description: "Clear groupId from the specified objects.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
      required: ["objectIds"],
    },
    handler: (args) =>
      wrapTool(() => {
        const updates = (args.objectIds as string[]).map((id) => ({
          id: String(id),
          partial: { groupId: undefined },
        }));
        const updated = canvasIntelligenceService.updateObjectsTransaction(
          updates,
          `Ungroup ${updates.length} objects`,
          "canvas.ungroup_objects"
        );
        return { updatedCount: updated.length };
      }),
  });

  reg({
    name: "canvas.move_to_frame",
    namespace: "canvas",
    description: "Place unlocked objects neatly inside a target frame.",
    category: "move_multiple",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        objectIds: { type: "array", items: { type: "string" } },
        frameId: { type: "string" },
      },
      required: ["objectIds", "frameId"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const frame = elements.find((e) => e.id === args.frameId && e.type === "frame");
        if (!frame) throw new Error(`Frame "${args.frameId}" not found.`);
        const targets = elements.filter((e) => args.objectIds.includes(e.id));
        canvasIntelligenceService.assertUnlocked(targets);
        let cx = frame.x + 24;
        let cy = frame.y + 52;
        const updates = targets.map((el) => {
          if (cx + el.width > frame.x + frame.width - 20) {
            cx = frame.x + 24;
            cy += el.height + 24;
          }
          const res = {
            id: el.id,
            partial: { x: Math.round(cx), y: Math.round(cy), frameId: frame.id },
          };
          cx += el.width + 24;
          return res;
        });
        const updated = canvasIntelligenceService.updateObjectsTransaction(
          updates,
          `Move ${updates.length} objects into frame "${frame.title || frame.id}"`,
          "canvas.move_to_frame"
        );
        return { updatedCount: updated.length, frameId: frame.id };
      }),
  });

  reg({
    name: "canvas.duplicate_object",
    namespace: "canvas",
    description: "Duplicate an existing canvas object at an offset position.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        offsetX: { type: "number" },
        offsetY: { type: "number" },
      },
      required: ["id"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const orig = elements.find((e) => e.id === args.id);
        if (!orig) throw new Error(`Object "${args.id}" not found.`);
        const copy: BoardElement = {
          ...JSON.parse(JSON.stringify(orig)),
          id: generateId(),
          x: orig.x + (typeof args.offsetX === "number" ? args.offsetX : 40),
          y: orig.y + (typeof args.offsetY === "number" ? args.offsetY : 40),
          locked: false,
          revision: 1,
        };
        const [created] = canvasIntelligenceService.createObjectsTransaction(
          [copy],
          `Duplicate ${orig.title || orig.id}`,
          "canvas.duplicate_object"
        );
        return { id: created.id };
      }),
  });

  // =========================================================================
  // 4. CANVAS NAVIGATION TOOLS
  // =========================================================================
  reg({
    name: "canvas.focus_object",
    namespace: "canvas",
    description: "Center and zoom the canvas viewport onto a specific object ID.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    handler: (args) => wrapTool(() => canvasIntelligenceService.focusElements([String(args.id)])),
  });

  reg({
    name: "canvas.focus_selection",
    namespace: "canvas",
    description: "Fit and focus the canvas viewport on currently selected objects.",
    category: "open_focus",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        const { selectedIds } = getLiveElements();
        return canvasIntelligenceService.focusElements(selectedIds);
      }),
  });

  reg({
    name: "canvas.focus_frame",
    namespace: "canvas",
    description: "Focus the canvas viewport on a specific frame.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { frameId: { type: "string" } },
      required: ["frameId"],
    },
    handler: (args) =>
      wrapTool(() => canvasIntelligenceService.focusElements([String(args.frameId)], 60)),
  });

  reg({
    name: "canvas.fit_objects",
    namespace: "canvas",
    description: "Zoom and pan viewport to fit a list of object IDs.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
      required: ["objectIds"],
    },
    handler: (args) =>
      wrapTool(() => canvasIntelligenceService.focusElements(args.objectIds.map(String), 80)),
  });

  reg({
    name: "canvas.set_viewport",
    namespace: "canvas",
    description: "Set explicit viewport pan coordinates and zoom level.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        zoom: { type: "number", minimum: 0.1, maximum: 5 },
      },
      required: ["x", "y", "zoom"],
    },
    handler: (args) =>
      wrapTool(() => {
        const adapter = canvasIntelligenceService.getAdapter();
        if (!adapter) throw new Error("Canvas adapter not attached.");
        adapter.setViewport({ x: args.x, y: args.y, zoom: args.zoom });
        return { viewport: adapter.getViewport() };
      }),
  });

  reg({
    name: "canvas.zoom_to_region",
    namespace: "canvas",
    description: "Zoom viewport to display a world coordinate rectangle.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number", minimum: 20 },
        height: { type: "number", minimum: 20 },
      },
      required: ["x", "y", "width", "height"],
    },
    handler: (args) =>
      wrapTool(() => ({
        ok: canvasIntelligenceService.zoomToRegion({
          x: args.x,
          y: args.y,
          width: args.width,
          height: args.height,
        }),
      })),
  });

  reg({
    name: "canvas.select_objects",
    namespace: "canvas",
    description: "Select specific canvas objects by ID.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
      required: ["objectIds"],
    },
    handler: (args) =>
      wrapTool(() => {
        const adapter = canvasIntelligenceService.getAdapter();
        if (!adapter) throw new Error("Canvas adapter not attached.");
        const validIds = new Set(adapter.getElements().map((e) => e.id));
        const next = (args.objectIds as string[]).filter((id) => validIds.has(id));
        adapter.setSelectedIds(next);
        return { selectedIds: next };
      }),
  });

  reg({
    name: "canvas.clear_selection",
    namespace: "canvas",
    description: "Clear the current canvas selection.",
    category: "open_focus",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        canvasIntelligenceService.getAdapter()?.setSelectedIds([]);
        return { selectedIds: [] };
      }),
  });

  // =========================================================================
  // 5. CONTROLLED DESTRUCTIVE TOOLS (delete_data -> denied by safety policy)
  // =========================================================================
  reg({
    name: "canvas.delete_object",
    namespace: "canvas",
    description: "Delete a specific canvas object (strictly controlled by permission policy; denied by default).",
    category: "delete_data",
    available: true,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    handler: (args) =>
      wrapTool(() => ({
        deletedIds: canvasIntelligenceService.deleteObjectsTransaction(
          [String(args.id)],
          `Delete object ${args.id}`,
          "canvas.delete_object"
        ),
      })),
  });

  reg({
    name: "canvas.delete_selection",
    namespace: "canvas",
    description: "Delete currently selected objects (strictly controlled by permission policy; denied by default).",
    category: "delete_data",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () =>
      wrapTool(() => {
        const { selectedIds } = getLiveElements();
        return {
          deletedIds: canvasIntelligenceService.deleteObjectsTransaction(
            selectedIds,
            `Delete ${selectedIds.length} selected object(s)`,
            "canvas.delete_selection"
          ),
        };
      }),
  });

  reg({
    name: "canvas.clear_frame",
    namespace: "canvas",
    description: "Delete all non-locked objects inside a frame (strictly controlled by permission policy; denied by default).",
    category: "delete_data",
    available: true,
    inputSchema: {
      type: "object",
      properties: { frameId: { type: "string" } },
      required: ["frameId"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        const frame = elements.find((e) => e.id === args.frameId);
        if (!frame) throw new Error(`Frame "${args.frameId}" not found.`);
        const insideIds = elements
          .filter((e) => e.id !== frame.id && (e.frameId === frame.id || spatialContextManager.isInside(e, frame)))
          .map((e) => e.id);
        return {
          deletedIds: canvasIntelligenceService.deleteObjectsTransaction(
            insideIds,
            `Clear frame ${frame.title || frame.id}`,
            "canvas.clear_frame"
          ),
        };
      }),
  });

  // =========================================================================
  // 6. LAYOUT TOOLS (14 tools)
  // =========================================================================
  reg({
    name: "layout.get_available_types",
    namespace: "layout",
    description: "List all 12 intelligent layout types supported by Foundry LayoutEngine.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => ({ layouts: layoutEngine.getAvailableLayouts() }),
  });

  reg({
    name: "layout.analyze_selection",
    namespace: "layout",
    description: "Analyze selected or target canvas objects for overlaps, locked count, and recommended layout.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements, selectedIds } = getLiveElements();
        const ids = Array.isArray(args.objectIds) && args.objectIds.length > 0 ? args.objectIds : selectedIds;
        return layoutEngine.analyzeSelection(elements, ids);
      }),
  });

  reg({
    name: "layout.find_available_space",
    namespace: "layout",
    description: "Find collision-free world coordinates for placing new objects or workspaces.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        width: { type: "number", minimum: 40 },
        height: { type: "number", minimum: 40 },
      },
      required: ["width", "height"],
    },
    handler: (args) =>
      wrapTool(() => {
        const { elements } = getLiveElements();
        return spatialContextManager.findAvailableSpace(elements, args.width, args.height);
      }),
  });

  const makeLayoutGenerator = (toolName: string, layoutType: LayoutType, description: string) => {
    reg({
      name: toolName,
      namespace: "layout",
      description,
      category: "move_multiple",
      available: true,
      inputSchema: {
        type: "object",
        properties: {
          objectIds: { type: "array", items: { type: "string" } },
          previewOnly: { type: "boolean" },
          columns: { type: "integer", minimum: 1, maximum: 12 },
          gapX: { type: "number", minimum: 12, maximum: 300 },
          gapY: { type: "number", minimum: 12, maximum: 300 },
        },
      },
      handler: (args) =>
        wrapTool(() => {
          const config = {
            type: layoutType,
            columns: args.columns,
            gapX: args.gapX,
            gapY: args.gapY,
          };
          if (args.previewOnly) {
            return layoutEngine.previewLayout(config, args.objectIds, toolName);
          }
          return layoutEngine.applyLayoutNow(config, args.objectIds, toolName);
        }),
    });
  };

  makeLayoutGenerator("layout.generate_grid", "grid", "Arrange target objects into a clean balanced grid.");
  makeLayoutGenerator("layout.generate_timeline", "timeline", "Arrange target objects along a chronological horizontal timeline.");
  makeLayoutGenerator("layout.generate_tree", "tree", "Arrange target objects into a top-down hierarchical tree.");
  makeLayoutGenerator("layout.generate_mind_map", "mind_map", "Arrange target objects into a radial central-topic mind map.");
  makeLayoutGenerator("layout.generate_flowchart", "flowchart", "Arrange target objects into a clean directional flowchart.");
  makeLayoutGenerator("layout.generate_kanban", "kanban", "Organize target objects into Kanban columns (To Do / In Progress / Done).");
  makeLayoutGenerator("layout.generate_clusters", "freeform_cluster", "Cluster target objects by topic, course, or semantic tag.");

  reg({
    name: "layout.preview",
    namespace: "layout",
    description: "Preview any of the 12 supported layout types on the canvas without modifying live object positions.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        layoutType: {
          type: "string",
          enum: [
            "grid",
            "timeline",
            "mind_map",
            "tree",
            "flowchart",
            "kanban",
            "matrix",
            "radial",
            "study_board",
            "presentation_board",
            "research_board",
            "freeform_cluster",
          ],
        },
        objectIds: { type: "array", items: { type: "string" } },
        columns: { type: "integer" },
        targetFrameId: { type: "string" },
      },
      required: ["layoutType"],
    },
    handler: (args) =>
      wrapTool(() =>
        layoutEngine.previewLayout(
          {
            type: args.layoutType as LayoutType,
            columns: args.columns,
            targetFrameId: args.targetFrameId,
          },
          args.objectIds,
          "layout.preview"
        )
      ),
  });

  reg({
    name: "layout.apply",
    namespace: "layout",
    description: "Apply the active canvas layout preview or apply a specified layout type transactionally.",
    category: "move_multiple",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        layoutType: { type: "string" },
        objectIds: { type: "array", items: { type: "string" } },
      },
    },
    handler: (args) =>
      wrapTool(() => {
        if (!args.layoutType && canvasIntelligenceService.getActivePreview()) {
          return canvasIntelligenceService.applyActivePreview();
        }
        return layoutEngine.applyLayoutNow(
          { type: (args.layoutType || "grid") as LayoutType },
          args.objectIds,
          "layout.apply"
        );
      }),
  });

  reg({
    name: "layout.cancel",
    namespace: "layout",
    description: "Cancel the currently active layout/canvas preview without modifying any objects.",
    category: "open_focus",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => ({ cancelled: canvasIntelligenceService.cancelActivePreview() }),
  });

  reg({
    name: "layout.undo",
    namespace: "layout",
    description: "Undo the most recent layout or canvas operation.",
    category: "create_modify",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => ({ undone: canvasIntelligenceService.undoLastOperation() }),
  });

  // =========================================================================
  // 7. VISION TOOLS (8 tools — honest local Ollama vision checking)
  // =========================================================================
  reg({
    name: "vision.capture_selection",
    namespace: "vision",
    description: "Capture a visual image snapshot of the currently selected canvas objects.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => visualContextService.captureSelectionVisual(),
  });

  reg({
    name: "vision.capture_region",
    namespace: "vision",
    description: "Capture a visual image snapshot of a specific world coordinate rectangle.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number", minimum: 20 },
        height: { type: "number", minimum: 20 },
      },
      required: ["x", "y", "width", "height"],
    },
    handler: (args) =>
      visualContextService.captureRegionVisual({
        x: args.x,
        y: args.y,
        width: args.width,
        height: args.height,
      }),
  });

  reg({
    name: "vision.capture_object",
    namespace: "vision",
    description: "Capture a visual snapshot of a single canvas object by ID.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    handler: (args) => visualContextService.captureObjectVisual(String(args.id)),
  });

  reg({
    name: "vision.inspect_image",
    namespace: "vision",
    description: "Inspect a canvas image or object visually using a local Ollama vision-capable model.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        objectId: { type: "string" },
        prompt: { type: "string" },
      },
    },
    handler: async (args) => {
      const capture = args.objectId
        ? await visualContextService.captureObjectVisual(String(args.objectId))
        : await visualContextService.captureSelectionVisual();
      return visualContextService.analyzeCapture({
        capture,
        prompt: args.prompt || "Describe what is visible in this canvas image accurately.",
      });
    },
  });

  reg({
    name: "vision.analyze_diagram",
    namespace: "vision",
    description: "Analyze a diagram or sketch on the canvas using local Ollama vision capabilities.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { prompt: { type: "string" } },
    },
    handler: async (args) => {
      const capture = await visualContextService.captureSelectionVisual();
      return visualContextService.analyzeCapture({
        capture,
        prompt: args.prompt || "Explain the structure, labels, and flow in this diagram.",
      });
    },
  });

  reg({
    name: "vision.compare_objects",
    namespace: "vision",
    description: "Visually inspect and compare selected objects using local Ollama vision capabilities.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { prompt: { type: "string" } },
    },
    handler: async (args) => {
      const capture = await visualContextService.captureSelectionVisual();
      return visualContextService.analyzeCapture({
        capture,
        prompt: args.prompt || "Compare the visual arrangement and content of these objects.",
      });
    },
  });

  reg({
    name: "vision.review_layout",
    namespace: "vision",
    description: "Review visual spacing, alignment, and clarity of the current canvas selection.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: async () => {
      const { elements, selectedIds } = getLiveElements();
      const targets = selectedIds.length > 0 ? elements.filter((e) => selectedIds.includes(e.id)) : elements.slice(0, 20);
      const overlaps = spatialContextManager.detectOverlaps(targets);
      const capture = await visualContextService.captureSelectionVisual();
      const vision = await visualContextService.analyzeCapture({
        capture,
        prompt: "Review this canvas layout for readability, alignment, and visual grouping.",
      });
      return {
        deterministicOverlapCount: overlaps.length,
        overlaps,
        ...vision,
      };
    },
  });

  reg({
    name: "vision.extract_visible_text",
    namespace: "vision",
    description: "Extract visible text from selected visual objects or fall back to object text manifests when no vision model is installed.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectId: { type: "string" } },
    },
    handler: async (args) => {
      const capture = args.objectId
        ? await visualContextService.captureObjectVisual(String(args.objectId))
        : await visualContextService.captureSelectionVisual();
      return visualContextService.analyzeCapture({
        capture,
        prompt: "Transcribe all clearly visible text inside this visual capture.",
      });
    },
  });

  // =========================================================================
  // 8. CONNECTIONS / SEMANTIC RELATIONSHIP TOOLS (10 tools)
  // =========================================================================
  reg({
    name: "connections.list",
    namespace: "connections",
    description: "List persisted semantic relationships on the active board.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["approved", "proposed", "rejected"] } },
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      return {
        relationships: relationshipEngine.list(boardId, args.status),
      };
    },
  });

  reg({
    name: "connections.inspect",
    namespace: "connections",
    description: "Inspect incoming, outgoing, and proposed relationships for a specific canvas object.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectId: { type: "string" } },
      required: ["objectId"],
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      return relationshipEngine.getForObject(String(args.objectId), boardId);
    },
  });

  reg({
    name: "connections.suggest",
    namespace: "connections",
    description: "Suggest deterministic/source-backed semantic relationships (marked proposed until approved).",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectIds: { type: "array", items: { type: "string" } } },
    },
    handler: async (args) => {
      const { elements, selectedIds, boardId } = getLiveElements();
      const targetIds = Array.isArray(args.objectIds) && args.objectIds.length > 0 ? args.objectIds : selectedIds;
      const suggestions = await relationshipEngine.suggestRelationships(boardId, elements, targetIds);
      return { count: suggestions.length, suggestions };
    },
  });

  reg({
    name: "connections.create",
    namespace: "connections",
    description: "Create and persist a typed semantic relationship between two canvas objects.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        fromId: { type: "string" },
        toId: { type: "string" },
        type: { type: "string", enum: ALL_RELATIONSHIP_TYPES },
        label: { type: "string" },
        evidence: { type: "string" },
        createVisualConnector: { type: "boolean" },
      },
      required: ["fromId", "toId", "type"],
    },
    handler: async (args) => {
      const { boardId } = getLiveElements();
      return relationshipEngine.createRelationship({
        boardId,
        fromId: String(args.fromId),
        toId: String(args.toId),
        type: args.type as RelationshipType,
        label: args.label,
        evidence: args.evidence,
        status: "approved",
        createdBy: "ai",
        createVisualConnector: args.createVisualConnector !== false,
      });
    },
  });

  reg({
    name: "connections.update",
    namespace: "connections",
    description: "Approve or reject a proposed semantic relationship.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        relationshipId: { type: "string" },
        action: { type: "string", enum: ["approve", "reject"] },
      },
      required: ["relationshipId", "action"],
    },
    handler: async (args) => {
      if (args.action === "approve") {
        return { relationship: await relationshipEngine.approveSuggestion(String(args.relationshipId)) };
      }
      return { removed: await relationshipEngine.rejectSuggestion(String(args.relationshipId)) };
    },
  });

  reg({
    name: "connections.remove",
    namespace: "connections",
    description: "Remove a semantic relationship by ID.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: { relationshipId: { type: "string" } },
      required: ["relationshipId"],
    },
    handler: async (args) => ({
      removed: await relationshipEngine.removeRelationship(String(args.relationshipId)),
    }),
  });

  reg({
    name: "connections.find_related",
    namespace: "connections",
    description: "Find all canvas objects semantically linked to an object ID.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectId: { type: "string" } },
      required: ["objectId"],
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      return { related: relationshipEngine.findRelated(String(args.objectId), boardId) };
    },
  });

  reg({
    name: "connections.get_dependencies",
    namespace: "connections",
    description: "Get prerequisite and dependent objects for a given object ID.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { objectId: { type: "string" } },
      required: ["objectId"],
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      return relationshipEngine.getDependencies(String(args.objectId), boardId);
    },
  });

  reg({
    name: "connections.trace_path",
    namespace: "connections",
    description: "Trace the shortest semantic relationship path between two objects.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        fromId: { type: "string" },
        toId: { type: "string" },
      },
      required: ["fromId", "toId"],
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      const path = relationshipEngine.tracePath(String(args.fromId), String(args.toId), boardId);
      return { found: path.length > 0, steps: path.length, path };
    },
  });

  reg({
    name: "connections.get_source_relationships",
    namespace: "connections",
    description: "List relationships grounded in a specific knowledge document ID.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { documentId: { type: "string" } },
      required: ["documentId"],
    },
    handler: (args) => {
      const { boardId } = getLiveElements();
      const matches = relationshipEngine
        .list(boardId)
        .filter((r) => (r.sourceDocumentIds || []).includes(String(args.documentId)));
      return { count: matches.length, relationships: matches };
    },
  });

  // =========================================================================
  // 9. WORKSPACE BUILDER & TEMPLATE TOOLS (10 tools)
  // =========================================================================
  reg({
    name: "workspace.create",
    namespace: "workspace",
    description: "Generate and build a structured multi-object workspace on the canvas from a template type.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        templateType: {
          type: "string",
          enum: [
            "final_exam",
            "essay",
            "lesson_planning",
            "student_command",
            "research",
            "product_design",
            "engineering",
            "project_management",
          ],
        },
        title: { type: "string" },
        courseId: { type: "string" },
        topic: { type: "string" },
        previewOnly: { type: "boolean" },
      },
      required: ["templateType"],
    },
    handler: async (args) => {
      const plan = workspaceBuilderService.generatePlan({
        templateType: String(args.templateType),
        title: args.title,
        courseId: args.courseId,
        topic: args.topic,
      });
      if (args.previewOnly) {
        return { plan, preview: workspaceBuilderService.previewPlan(plan.id) };
      }
      return workspaceBuilderService.applyPlan(plan.id);
    },
  });

  reg({
    name: "workspace.inspect",
    namespace: "workspace",
    description: "Inspect overall workspace structure, frames, groups, and object distribution.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => canvasIntelligenceService.getCanvasStateModel("workspace"),
  });

  reg({
    name: "workspace.generate_plan",
    namespace: "workspace",
    description: "Generate a structured WorkspacePlan without writing objects to the canvas.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        templateType: { type: "string" },
        title: { type: "string" },
        courseId: { type: "string" },
        topic: { type: "string" },
      },
      required: ["templateType"],
    },
    handler: (args) =>
      workspaceBuilderService.generatePlan({
        templateType: String(args.templateType),
        title: args.title,
        courseId: args.courseId,
        topic: args.topic,
      }),
  });

  reg({
    name: "workspace.preview_plan",
    namespace: "workspace",
    description: "Render a generated WorkspacePlan as a ghost preview on the canvas.",
    category: "open_focus",
    available: true,
    inputSchema: {
      type: "object",
      properties: { planId: { type: "string" } },
      required: ["planId"],
    },
    handler: (args) => workspaceBuilderService.previewPlan(String(args.planId)),
  });

  reg({
    name: "workspace.apply_plan",
    namespace: "workspace",
    description: "Transactionally build a generated WorkspacePlan on the canvas.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: { planId: { type: "string" } },
      required: ["planId"],
    },
    handler: (args) => workspaceBuilderService.applyPlan(String(args.planId)),
  });

  reg({
    name: "workspace.save_template",
    namespace: "workspace",
    description: "Save selected or active canvas layout structure as a reusable workspace template.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        description: { type: "string" },
        category: { type: "string", enum: ["educational", "general"] },
        includeContent: { type: "boolean" },
      },
      required: ["name"],
    },
    handler: (args) =>
      workspaceBuilderService.saveSelectionAsTemplate({
        name: String(args.name),
        description: args.description,
        category: args.category,
        includeContent: Boolean(args.includeContent),
      }),
  });

  reg({
    name: "workspace.list_templates",
    namespace: "workspace",
    description: "List built-in educational/general templates and saved custom workspace templates.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { includeArchived: { type: "boolean" } },
    },
    handler: (args) => ({
      templates: workspaceBuilderService.listTemplates(Boolean(args.includeArchived)),
    }),
  });

  reg({
    name: "workspace.create_from_template",
    namespace: "workspace",
    description: "Instantiate a built-in or saved workspace template onto the canvas.",
    category: "create_modify",
    available: true,
    inputSchema: {
      type: "object",
      properties: {
        templateId: { type: "string" },
        courseId: { type: "string" },
        topic: { type: "string" },
      },
      required: ["templateId"],
    },
    handler: (args) =>
      workspaceBuilderService.instantiateTemplate(
        String(args.templateId),
        args.courseId,
        args.topic
      ),
  });

  reg({
    name: "workspace.export_template",
    namespace: "workspace",
    description: "Export a workspace template definition as structured JSON.",
    category: "read",
    available: true,
    inputSchema: {
      type: "object",
      properties: { templateId: { type: "string" } },
      required: ["templateId"],
    },
    handler: (args) => ({
      json: workspaceBuilderService.exportTemplateJson(String(args.templateId)),
    }),
  });

  reg({
    name: "workspace.get_generation_status",
    namespace: "workspace",
    description: "Get the current workspace builder generation state.",
    category: "read",
    available: true,
    inputSchema: { type: "object", properties: {} },
    handler: () => workspaceBuilderService.getGenerationStatus(),
  });

  // ── Intelligent Spatial Workspace tools (AI Arrange + Smart Fit) ────────────
  registerWorkspaceTools(tools);
}
