/**
 * Foundry Stage 5 — Canvas Intelligence Service (Phase 36 & Phase 38)
 * Centralizes Canvas State Model extraction, AI Context Scope filtering,
 * validated transactional mutations, preview overlays, undo/redo commits,
 * and spatial query instrumentation.
 */
import {
  BoardElement,
  BoardOperation,
  CanvasContextScope,
  CanvasObjectManifest,
  CanvasOperationPreview,
  CanvasStateModel,
  SpatialRelationRecord,
  Viewport,
} from "../../types";
import { createOperationId, createTransactionId } from "../../utils/undoManager";
import { generateId } from "../../utils/canvasMath";
import { sharedContextManager } from "../SharedContextManager";
import { eventBus } from "../EventBus";
import { sharedSpatialIndex } from "./SpatialIndex";
import { spatialContextManager } from "./SpatialContextManager";
import { objectResolver } from "./ObjectResolver";

export interface CanvasBridgeAdapter {
  getBoardId: () => string;
  getBoardName: () => string;
  getConnectionStatus?: () => string;
  getPerspectiveMode?: () => "2d" | "3d";
  getElements: () => BoardElement[];
  getSelectedIds: () => string[];
  setSelectedIds: (ids: string[]) => void;
  getViewport: () => Viewport;
  setViewport: (vp: Viewport) => void;
  getContainerSize?: () => { width: number; height: number };
  createElement: (el: BoardElement) => void;
  updateElement: (id: string, partial: Partial<BoardElement>, recordHistory?: boolean) => void;
  batchUpdateElements: (updated: BoardElement[], recordHistory?: boolean) => void;
  deleteElements: (ids: string[]) => void;
  commitOperation?: (op: BoardOperation) => void;
  undo?: () => void;
  redo?: () => void;
  openAppCard?: (appId: string, artifactId?: string, courseId?: string) => void;
  openSourceDocument?: (documentId: string) => void;
  askAIForSelection?: (prompt: string, scope?: CanvasContextScope) => void;
  openLayoutMenu?: () => void;
}

export interface CanvasOperationRecord {
  id: string;
  boardId: string;
  toolName: string;
  status: "executed" | "previewed" | "cancelled" | "failed" | "rolled_back";
  affectedIds: string[];
  durationMs: number;
  summary: string;
  timestamp: number;
}

const MAX_COORD = 250000;
const MIN_DIM = 8;
const MAX_DIM = 20000;

function stripHtmlPreview(raw: string): string {
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class CanvasIntelligenceError extends Error {
  constructor(
    public code:
      | "INVALID_COORDINATES"
      | "LOCKED_OBJECT"
      | "STALE_REVISION"
      | "OBJECT_NOT_FOUND"
      | "TRANSACTION_FAILED"
      | "NO_ADAPTER",
    message: string
  ) {
    super(message);
    this.name = "CanvasIntelligenceError";
  }
}

class CanvasIntelligenceServiceImpl {
  private adapter: CanvasBridgeAdapter | null = null;
  private activePreview: CanvasOperationPreview | null = null;
  private activeScope: CanvasContextScope | "auto" = "auto";
  private recentOperations: CanvasOperationRecord[] = [];
  private listeners: Set<() => void> = new Set();
  private lastSpatialQueryMs = 0;
  private lastLayoutComputeMs = 0;
  private lastIndexSyncMs = 0;

  setAdapter(adapter: CanvasBridgeAdapter | null) {
    this.adapter = adapter;
    this.notify();
  }

  getAdapter(): CanvasBridgeAdapter | null {
    return this.adapter;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {}
    });
  }

  // ---- Scope Management ----

  getActiveScope(): CanvasContextScope | "auto" {
    return this.activeScope;
  }

  setActiveScope(scope: CanvasContextScope | "auto") {
    this.activeScope = scope;
    this.notify();
  }

  resolveEffectiveScope(requested?: CanvasContextScope | "auto"): CanvasContextScope {
    const scope = requested && requested !== "auto" ? requested : this.activeScope;
    if (scope !== "auto") return scope;
    const selected = this.adapter?.getSelectedIds() || [];
    return selected.length > 0 ? "selection" : "visible";
  }

  // ---- Validation Guards ----

  assertValidRect(x: number, y: number, width: number, height: number): void {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height)
    ) {
      throw new CanvasIntelligenceError(
        "INVALID_COORDINATES",
        "Coordinates and dimensions must be finite numbers."
      );
    }
    if (Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD) {
      throw new CanvasIntelligenceError(
        "INVALID_COORDINATES",
        `Coordinates (${Math.round(x)}, ${Math.round(y)}) exceed safe workspace bounds.`
      );
    }
    if (width < MIN_DIM || height < MIN_DIM || width > MAX_DIM || height > MAX_DIM) {
      throw new CanvasIntelligenceError(
        "INVALID_COORDINATES",
        `Dimensions ${Math.round(width)}x${Math.round(height)} are outside valid range (${MIN_DIM}..${MAX_DIM}).`
      );
    }
  }

  assertUnlocked(elements: BoardElement[]): void {
    const locked = elements.filter((el) => el.locked);
    if (locked.length > 0) {
      const names = locked.slice(0, 3).map((e) => e.title || e.id).join(", ");
      throw new CanvasIntelligenceError(
        "LOCKED_OBJECT",
        `Cannot modify locked object(s): ${names}`
      );
    }
  }

  assertRevision(el: BoardElement, expectedRevision?: number): void {
    if (typeof expectedRevision === "number" && (el.revision || 1) !== expectedRevision) {
      throw new CanvasIntelligenceError(
        "STALE_REVISION",
        `Object "${el.title || el.id}" changed concurrently (expected rev ${expectedRevision}, actual ${el.revision || 1}).`
      );
    }
  }

  // ---- Manifest & State Model Extraction ----

  toManifest(el: BoardElement, allElements: BoardElement[]): CanvasObjectManifest {
    const bounds = spatialContextManager.getBounds(el);
    const parentFrame =
      el.frameId ||
      allElements.find(
        (cand) =>
          cand.id !== el.id &&
          cand.type === "frame" &&
          spatialContextManager.isInside(el, cand)
      )?.id;

    let textSummary: string | undefined;
    if (el.content) {
      const clean = el.type === "html" ? stripHtmlPreview(el.content) : el.content;
      textSummary = clean.slice(0, 280) || undefined;
    } else if (el.tableData) {
      textSummary = `Table (${el.tableData.headers.length} cols, ${el.tableData.rows.length} rows)`;
    } else if (el.appId) {
      textSummary = `App card: ${el.appId}`;
    }

    return {
      id: el.id,
      type: el.type,
      title: el.title || el.shapeType || el.type,
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
      zIndex: el.zIndex || 0,
      locked: Boolean(el.locked),
      groupId: el.groupId,
      frameId: parentFrame,
      courseId: el.courseId,
      documentId: el.documentId,
      sourceDocumentIds: el.sourceDocumentIds,
      appId: el.appId,
      artifactId: el.artifactId,
      semanticTag: el.semanticTag,
      textSummary,
      revision: el.revision || 1,
    };
  }

  getScopedElements(
    scopeArg?: CanvasContextScope | "auto",
    options?: { frameId?: string; groupId?: string; courseId?: string; limit?: number }
  ): { scope: CanvasContextScope; elements: BoardElement[]; allElements: BoardElement[] } {
    const t0 = performance.now();
    const allElements = this.adapter?.getElements() || [];
    const selectedIds = new Set(this.adapter?.getSelectedIds() || []);
    const viewport = this.adapter?.getViewport() || { x: 0, y: 0, zoom: 1 };
    const size = this.adapter?.getContainerSize?.() || {
      width: typeof window !== "undefined" ? window.innerWidth : 1440,
      height: typeof window !== "undefined" ? window.innerHeight : 900,
    };

    const syncT0 = performance.now();
    sharedSpatialIndex.sync(allElements);
    this.lastIndexSyncMs = Math.round((performance.now() - syncT0) * 100) / 100;

    const scope = this.resolveEffectiveScope(scopeArg);
    let scoped: BoardElement[] = [];

    switch (scope) {
      case "selection": {
        scoped = allElements.filter((e) => selectedIds.has(e.id));
        if (scoped.length === 0) {
          scoped = spatialContextManager.getVisibleObjects(allElements, viewport, size.width, size.height);
        }
        break;
      }
      case "visible": {
        scoped = spatialContextManager.getVisibleObjects(allElements, viewport, size.width, size.height);
        break;
      }
      case "frame": {
        let targetFrameId = options?.frameId;
        if (!targetFrameId) {
          const selectedFrame = allElements.find((e) => selectedIds.has(e.id) && e.type === "frame");
          const selectedWithFrame = allElements.find((e) => selectedIds.has(e.id) && e.frameId);
          targetFrameId = selectedFrame?.id || selectedWithFrame?.frameId;
        }
        if (targetFrameId) {
          const frameEl = allElements.find((e) => e.id === targetFrameId);
          scoped = allElements.filter(
            (e) =>
              e.id === targetFrameId ||
              e.frameId === targetFrameId ||
              (frameEl ? spatialContextManager.isInside(e, frameEl) : false)
          );
        } else {
          scoped = spatialContextManager.getVisibleObjects(allElements, viewport, size.width, size.height);
        }
        break;
      }
      case "group": {
        let targetGroupId = options?.groupId;
        if (!targetGroupId) {
          const selectedGrouped = allElements.find((e) => selectedIds.has(e.id) && e.groupId);
          targetGroupId = selectedGrouped?.groupId;
        }
        scoped = targetGroupId
          ? allElements.filter((e) => e.groupId === targetGroupId)
          : allElements.filter((e) => selectedIds.has(e.id));
        break;
      }
      case "course": {
        const courseId = options?.courseId || sharedContextManager.getContext().activeCourseId;
        scoped = courseId
          ? allElements.filter((e) => e.courseId === courseId)
          : allElements;
        break;
      }
      case "workspace":
      case "all": {
        const maxItems = options?.limit || (scope === "workspace" ? 250 : 500);
        scoped = allElements.slice(0, maxItems);
        break;
      }
    }

    this.lastSpatialQueryMs = Math.round((performance.now() - t0) * 100) / 100;
    return { scope, elements: scoped, allElements };
  }

  getCanvasStateModel(
    scopeArg?: CanvasContextScope | "auto",
    options?: { frameId?: string; groupId?: string; courseId?: string; includeRelations?: boolean }
  ): CanvasStateModel {
    const adapter = this.adapter;
    const viewport = adapter?.getViewport() || { x: 0, y: 0, zoom: 1 };
    const size = adapter?.getContainerSize?.() || {
      width: typeof window !== "undefined" ? window.innerWidth : 1440,
      height: typeof window !== "undefined" ? window.innerHeight : 900,
    };
    const visibleBounds = spatialContextManager.getVisibleWorldRegion(viewport, size.width, size.height);
    const selectedIds = adapter?.getSelectedIds() || [];
    const { scope, elements: scoped, allElements } = this.getScopedElements(scopeArg, options);
    const shared = sharedContextManager.getContext();

    const groupsMap = new Map<string, string[]>();
    const frames: Array<{ id: string; title: string; childIds: string[] }> = [];

    for (const el of allElements) {
      if (el.groupId) {
        const arr = groupsMap.get(el.groupId) || [];
        arr.push(el.id);
        groupsMap.set(el.groupId, arr);
      }
      if (el.type === "frame") {
        const children = allElements
          .filter((c) => c.id !== el.id && (c.frameId === el.id || spatialContextManager.isInside(c, el)))
          .map((c) => c.id);
        frames.push({ id: el.id, title: el.title || "Frame", childIds: children });
      }
    }

    const manifests = scoped.map((el) => this.toManifest(el, allElements));
    const connections = allElements
      .filter((e) => e.type === "connector")
      .map((e) => ({
        id: e.id,
        fromId: e.startElementId,
        toId: e.endElementId,
        label: e.label,
      }));

    return {
      workspaceId: adapter?.getBoardId() || shared.workspaceId || "default",
      workspaceName: adapter?.getBoardName() || shared.workspaceName || "Foundry Workspace",
      scope,
      activeCourseId: shared.activeCourseId,
      activeAppId: shared.activeApplicationId,
      perspectiveMode: adapter?.getPerspectiveMode?.() || "2d",
      viewport,
      visibleBounds,
      totalObjectCount: allElements.length,
      selectedIds,
      lockedObjectCount: allElements.filter((e) => e.locked).length,
      objects: manifests,
      groups: Array.from(groupsMap.entries()).map(([groupId, objectIds]) => ({ groupId, objectIds })),
      frames,
      connections,
      spatialRelationships:
        options?.includeRelations !== false && scoped.length <= 60
          ? spatialContextManager.calculateWorkspaceRelationships(scoped, 25)
          : [],
      lastUpdated: Date.now(),
    };
  }

  getSpatialRelationshipsForScope(
    scopeArg?: CanvasContextScope | "auto"
  ): SpatialRelationRecord[] {
    const { elements } = this.getScopedElements(scopeArg);
    return spatialContextManager.calculateWorkspaceRelationships(elements.slice(0, 80), 40);
  }

  resolveObjectQuery(query: string) {
    const allElements = this.adapter?.getElements() || [];
    const selectedIds = this.adapter?.getSelectedIds() || [];
    return objectResolver.resolve(allElements, selectedIds, { query });
  }

  // ---- Transactional Mutations with Undo/Redo & Rollback ----

  createObjectsTransaction(
    newElements: BoardElement[],
    description: string,
    toolName = "canvas.batch_create"
  ): BoardElement[] {
    const adapter = this.adapter;
    if (!adapter) {
      throw new CanvasIntelligenceError("NO_ADAPTER", "Canvas adapter is not attached.");
    }
    const t0 = performance.now();
    const snapshot = [...adapter.getElements()];
    const created: BoardElement[] = [];

    try {
      for (const el of newElements) {
        this.assertValidRect(el.x, el.y, el.width, el.height);
        const prepared: BoardElement = {
          ...el,
          id: el.id || generateId(),
          revision: el.revision || 1,
          createdByAI: el.createdByAI ?? true,
          aiToolOrigin: el.aiToolOrigin || toolName,
        };
        created.push(prepared);
      }

      if (adapter.commitOperation && created.length > 0) {
        const boardId = adapter.getBoardId();
        const op: BoardOperation =
          created.length === 1
            ? {
                operationId: createOperationId(),
                transactionId: createTransactionId(),
                boardId,
                actorId: "ai-assistant",
                actorName: "Foundry AI",
                type: "create",
                element: created[0],
                description,
                timestamp: Date.now(),
              }
            : {
                operationId: createOperationId(),
                transactionId: createTransactionId(),
                boardId,
                actorId: "ai-assistant",
                actorName: "Foundry AI",
                type: "batch_create",
                elements: created,
                description,
                timestamp: Date.now(),
              };
        adapter.commitOperation(op);
      } else {
        created.forEach((el) => adapter.createElement(el));
      }

      const dur = Math.round((performance.now() - t0) * 100) / 100;
      this.recordOperation({
        boardId: adapter.getBoardId(),
        toolName,
        status: "executed",
        affectedIds: created.map((e) => e.id),
        durationMs: dur,
        summary: description,
      });
      this.notify();
      return created;
    } catch (err) {
      // Transactional rollback safety
      adapter.batchUpdateElements(snapshot, false);
      const dur = Math.round((performance.now() - t0) * 100) / 100;
      this.recordOperation({
        boardId: adapter.getBoardId(),
        toolName,
        status: "rolled_back",
        affectedIds: [],
        durationMs: dur,
        summary: `Rolled back "${description}": ${err instanceof Error ? err.message : String(err)}`,
      });
      throw err;
    }
  }

  updateObjectsTransaction(
    updates: Array<{ id: string; partial: Partial<BoardElement>; expectedRevision?: number }>,
    description: string,
    toolName = "canvas.batch_update"
  ): BoardElement[] {
    const adapter = this.adapter;
    if (!adapter) {
      throw new CanvasIntelligenceError("NO_ADAPTER", "Canvas adapter is not attached.");
    }
    const t0 = performance.now();
    const currentElements = adapter.getElements();
    const byId = new Map(currentElements.map((e) => [e.id, e]));
    const updatedList: BoardElement[] = [];
    const opUpdates: Array<{ id: string; before: BoardElement; after: BoardElement; baseRevision?: number }> = [];

    try {
      for (const item of updates) {
        const before = byId.get(item.id);
        if (!before) {
          throw new CanvasIntelligenceError("OBJECT_NOT_FOUND", `Object "${item.id}" not found.`);
        }
        this.assertUnlocked([before]);
        this.assertRevision(before, item.expectedRevision);

        const after: BoardElement = {
          ...before,
          ...item.partial,
          id: before.id,
          revision: (before.revision || 1) + 1,
        };
        this.assertValidRect(after.x, after.y, after.width, after.height);
        updatedList.push(after);
        opUpdates.push({ id: before.id, before, after, baseRevision: before.revision });
      }

      if (updatedList.length === 0) return [];

      if (adapter.commitOperation) {
        const boardId = adapter.getBoardId();
        const op: BoardOperation =
          opUpdates.length === 1
            ? {
                operationId: createOperationId(),
                transactionId: createTransactionId(),
                boardId,
                actorId: "ai-assistant",
                actorName: "Foundry AI",
                type: "update",
                elementId: opUpdates[0].id,
                before: opUpdates[0].before,
                after: opUpdates[0].after,
                baseRevision: opUpdates[0].baseRevision,
                description,
                timestamp: Date.now(),
              }
            : {
                operationId: createOperationId(),
                transactionId: createTransactionId(),
                boardId,
                actorId: "ai-assistant",
                actorName: "Foundry AI",
                type: "batch_update",
                updates: opUpdates,
                description,
                timestamp: Date.now(),
              };
        adapter.commitOperation(op);
      } else {
        adapter.batchUpdateElements(updatedList, true);
      }

      const dur = Math.round((performance.now() - t0) * 100) / 100;
      this.recordOperation({
        boardId: adapter.getBoardId(),
        toolName,
        status: "executed",
        affectedIds: updatedList.map((e) => e.id),
        durationMs: dur,
        summary: description,
      });
      this.notify();
      return updatedList;
    } catch (err) {
      const dur = Math.round((performance.now() - t0) * 100) / 100;
      this.recordOperation({
        boardId: adapter.getBoardId(),
        toolName,
        status: "failed",
        affectedIds: [],
        durationMs: dur,
        summary: `Failed "${description}": ${err instanceof Error ? err.message : String(err)}`,
      });
      throw err;
    }
  }

  deleteObjectsTransaction(ids: string[], description: string, toolName = "canvas.delete"): string[] {
    const adapter = this.adapter;
    if (!adapter) {
      throw new CanvasIntelligenceError("NO_ADAPTER", "Canvas adapter is not attached.");
    }
    const current = adapter.getElements();
    const targets = current.filter((e) => ids.includes(e.id));
    if (targets.length === 0) return [];
    this.assertUnlocked(targets);

    const t0 = performance.now();
    if (adapter.commitOperation) {
      const boardId = adapter.getBoardId();
      const op: BoardOperation =
        targets.length === 1
          ? {
              operationId: createOperationId(),
              transactionId: createTransactionId(),
              boardId,
              actorId: "ai-assistant",
              actorName: "Foundry AI",
              type: "delete",
              elementId: targets[0].id,
              before: targets[0],
              baseRevision: targets[0].revision,
              description,
              timestamp: Date.now(),
            }
          : {
              operationId: createOperationId(),
              transactionId: createTransactionId(),
              boardId,
              actorId: "ai-assistant",
              actorName: "Foundry AI",
              type: "batch_delete",
              elements: targets,
              description,
              timestamp: Date.now(),
            };
      adapter.commitOperation(op);
    } else {
      adapter.deleteElements(targets.map((t) => t.id));
    }

    const dur = Math.round((performance.now() - t0) * 100) / 100;
    this.recordOperation({
      boardId: adapter.getBoardId(),
      toolName,
      status: "executed",
      affectedIds: targets.map((t) => t.id),
      durationMs: dur,
      summary: description,
    });
    this.notify();
    return targets.map((t) => t.id);
  }

  // ---- Navigation & Viewport Helpers ----

  focusElements(ids: string[], padding = 100): { focused: boolean; bounds: any } {
    const adapter = this.adapter;
    if (!adapter) return { focused: false, bounds: null };
    const targets = adapter.getElements().filter((e) => ids.includes(e.id));
    if (targets.length === 0) return { focused: false, bounds: null };

    const bounds = spatialContextManager.getSelectionBounds(targets);
    if (!bounds) return { focused: false, bounds: null };

    const size = adapter.getContainerSize?.() || {
      width: typeof window !== "undefined" ? window.innerWidth : 1280,
      height: typeof window !== "undefined" ? window.innerHeight : 800,
    };

    const availW = Math.max(240, size.width - padding * 2);
    const availH = Math.max(200, size.height - padding * 2);
    const zoom = Math.max(0.15, Math.min(2.0, Math.min(availW / bounds.width, availH / bounds.height)));
    const x = size.width / 2 - bounds.centerX * zoom;
    const y = size.height / 2 - bounds.centerY * zoom;

    adapter.setViewport({ x, y, zoom });
    adapter.setSelectedIds(targets.map((t) => t.id));
    return { focused: true, bounds };
  }

  zoomToRegion(region: { x: number; y: number; width: number; height: number }, padding = 80) {
    const adapter = this.adapter;
    if (!adapter) return false;
    this.assertValidRect(region.x, region.y, region.width, region.height);
    const size = adapter.getContainerSize?.() || {
      width: typeof window !== "undefined" ? window.innerWidth : 1280,
      height: typeof window !== "undefined" ? window.innerHeight : 800,
    };
    const zoom = Math.max(
      0.1,
      Math.min(
        3.0,
        Math.min((size.width - padding * 2) / region.width, (size.height - padding * 2) / region.height)
      )
    );
    const cx = region.x + region.width / 2;
    const cy = region.y + region.height / 2;
    adapter.setViewport({
      x: size.width / 2 - cx * zoom,
      y: size.height / 2 - cy * zoom,
      zoom,
    });
    return true;
  }

  undoLastOperation(): boolean {
    if (!this.adapter?.undo) return false;
    this.adapter.undo();
    return true;
  }

  redoLastOperation(): boolean {
    if (!this.adapter?.redo) return false;
    this.adapter.redo();
    return true;
  }

  // ---- Preview State (Phase 38.4) ----

  getActivePreview(): CanvasOperationPreview | null {
    return this.activePreview;
  }

  setPreview(preview: CanvasOperationPreview | null) {
    this.activePreview = preview;
    if (preview) {
      this.recordOperation({
        boardId: this.adapter?.getBoardId() || "default",
        toolName: preview.sourceTool,
        status: "previewed",
        affectedIds: preview.items.map((i) => i.targetId || i.id),
        durationMs: 0,
        summary: preview.title,
      });
    }
    this.notify();
    eventBus.emit("canvas:preview-updated", { preview }, "canvas-intelligence");
  }

  applyActivePreview(): { applied: boolean; createdIds: string[]; updatedIds: string[]; summary: string } {
    const preview = this.activePreview;
    if (!preview) {
      return { applied: false, createdIds: [], updatedIds: [], summary: "No active preview." };
    }

    const toCreate: BoardElement[] = [];
    const toUpdate: Array<{ id: string; partial: Partial<BoardElement> }> = [];

    for (const item of preview.items) {
      if (item.action === "create" && item.element) {
        toCreate.push(item.element);
      } else if (item.action === "move" || item.action === "resize") {
        const targetId = item.targetId || item.id;
        toUpdate.push({
          id: targetId,
          partial: {
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
          },
        });
      }
    }

    const created =
      toCreate.length > 0
        ? this.createObjectsTransaction(toCreate, preview.title, preview.sourceTool)
        : [];
    const updated =
      toUpdate.length > 0
        ? this.updateObjectsTransaction(toUpdate, preview.title, preview.sourceTool)
        : [];

    this.activePreview = null;
    this.notify();
    eventBus.emit("canvas:preview-applied", { previewId: preview.id }, "canvas-intelligence");

    return {
      applied: true,
      createdIds: created.map((e) => e.id),
      updatedIds: updated.map((e) => e.id),
      summary: `Applied "${preview.title}" (${created.length} created, ${updated.length} updated).`,
    };
  }

  cancelActivePreview(): boolean {
    if (!this.activePreview) return false;
    const prev = this.activePreview;
    this.activePreview = null;
    this.recordOperation({
      boardId: this.adapter?.getBoardId() || "default",
      toolName: prev.sourceTool,
      status: "cancelled",
      affectedIds: [],
      durationMs: 0,
      summary: `Cancelled preview: ${prev.title}`,
    });
    this.notify();
    eventBus.emit("canvas:preview-cancelled", { previewId: prev.id }, "canvas-intelligence");
    return true;
  }

  // ---- Telemetry & Diagnostics ----

  setLastLayoutTime(ms: number) {
    this.lastLayoutComputeMs = Math.round(ms * 100) / 100;
  }

  recordOperation(op: Omit<CanvasOperationRecord, "id" | "timestamp">) {
    const full: CanvasOperationRecord = {
      ...op,
      id: `cop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    };
    this.recentOperations.unshift(full);
    if (this.recentOperations.length > 50) {
      this.recentOperations = this.recentOperations.slice(0, 50);
    }

    // Best-effort persist to SQLite audit table
    if (typeof fetch !== "undefined") {
      fetch("/api/canvas/ai-operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: full.id,
          boardId: full.boardId,
          toolName: full.toolName,
          status: full.status,
          affectedIds: full.affectedIds,
          durationMs: full.durationMs,
          details: { summary: full.summary },
        }),
      }).catch(() => {});
    }
  }

  getRecentOperations(): CanvasOperationRecord[] {
    return [...this.recentOperations];
  }

  getDiagnostics() {
    const elements = this.adapter?.getElements() || [];
    sharedSpatialIndex.sync(elements);
    return {
      adapterConnected: Boolean(this.adapter),
      boardId: this.adapter?.getBoardId() || "default",
      totalObjects: elements.length,
      selectedCount: this.adapter?.getSelectedIds().length || 0,
      lockedCount: elements.filter((e) => e.locked).length,
      activeScope: this.activeScope,
      effectiveScope: this.resolveEffectiveScope(),
      hasActivePreview: Boolean(this.activePreview),
      spatialIndex: sharedSpatialIndex.getStats(),
      performance: {
        lastIndexSyncMs: this.lastIndexSyncMs,
        lastSpatialQueryMs: this.lastSpatialQueryMs,
        lastLayoutComputeMs: this.lastLayoutComputeMs,
      },
      recentOperations: this.recentOperations.slice(0, 15),
    };
  }
}

export const canvasIntelligenceService = new CanvasIntelligenceServiceImpl();
