/**
 * Foundry Stage 5 — Semantic Relationship Engine (Phase 42)
 * Discovers, validates, persists, and renders semantic relationships between canvas objects,
 * documents, and applications without fabricating evidence.
 */
import {
  BoardElement,
  CanvasRelationship,
  RelationshipType,
} from "../../types";
import { generateId } from "../../utils/canvasMath";
import { spatialContextManager } from "./SpatialContextManager";
import { canvasIntelligenceService } from "./CanvasIntelligenceService";

export const ALL_RELATIONSHIP_TYPES: RelationshipType[] = [
  "related_to",
  "supports",
  "contradicts",
  "depends_on",
  "derived_from",
  "summarizes",
  "expands",
  "part_of",
  "precedes",
  "answers",
  "references",
];

function tokenizeKeywords(text: string): Set<string> {
  const stop = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "notes", "card", "study"]);
  const words = (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  return new Set(words);
}

class RelationshipEngineService {
  private relationships: Map<string, CanvasRelationship> = new Map();
  private loadedBoards: Set<string> = new Set();
  private listeners: Set<() => void> = new Set();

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

  async syncFromBackend(boardId = "default"): Promise<CanvasRelationship[]> {
    try {
      const res = await fetch(`/api/canvas/relationships?boardId=${encodeURIComponent(boardId)}`);
      if (!res.ok) return this.list(boardId);
      const data = await res.json();
      if (data.ok && Array.isArray(data.relationships)) {
        for (const r of data.relationships as CanvasRelationship[]) {
          this.relationships.set(r.id, r);
        }
        this.loadedBoards.add(boardId);
        this.notify();
      }
    } catch {
      // Offline / local fallback keeps in-memory map
    }
    return this.list(boardId);
  }

  list(boardId?: string, statusFilter?: "approved" | "proposed" | "rejected"): CanvasRelationship[] {
    const all = Array.from(this.relationships.values()).filter((r) => {
      if (boardId && r.boardId !== boardId) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      return r.status !== "rejected" || statusFilter === "rejected";
    });
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  getForObject(objectId: string, boardId?: string): {
    incoming: CanvasRelationship[];
    outgoing: CanvasRelationship[];
    proposed: CanvasRelationship[];
  } {
    const all = this.list(boardId);
    return {
      incoming: all.filter((r) => r.toId === objectId && r.status === "approved"),
      outgoing: all.filter((r) => r.fromId === objectId && r.status === "approved"),
      proposed: all.filter(
        (r) => r.status === "proposed" && (r.fromId === objectId || r.toId === objectId)
      ),
    };
  }

  async createRelationship(params: {
    boardId?: string;
    fromId: string;
    toId: string;
    type: RelationshipType;
    label?: string;
    strength?: number;
    evidence?: string;
    sourceDocumentIds?: string[];
    status?: "approved" | "proposed";
    createdBy?: "user" | "ai";
    createVisualConnector?: boolean;
  }): Promise<CanvasRelationship> {
    const boardId = params.boardId || canvasIntelligenceService.getAdapter()?.getBoardId() || "default";
    const now = Date.now();
    const rel: CanvasRelationship = {
      id: `rel_${now}_${Math.random().toString(36).slice(2, 6)}`,
      boardId,
      fromId: params.fromId,
      toId: params.toId,
      type: ALL_RELATIONSHIP_TYPES.includes(params.type) ? params.type : "related_to",
      label: params.label || params.type.replace(/_/g, " "),
      strength: typeof params.strength === "number" ? Math.max(0, Math.min(1, params.strength)) : 0.8,
      evidence: params.evidence,
      sourceDocumentIds: params.sourceDocumentIds || [],
      status: params.status || "approved",
      createdBy: params.createdBy || "user",
      createdAt: now,
      updatedAt: now,
    };

    this.relationships.set(rel.id, rel);
    this.notify();

    // Persist to SQLite
    try {
      await fetch("/api/canvas/relationships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rel),
      });
    } catch {}

    // Create visual connector if approved and requested
    if (rel.status === "approved" && params.createVisualConnector !== false) {
      this.createCanvasConnectorForRelationship(rel);
    }

    return rel;
  }

  private createCanvasConnectorForRelationship(rel: CanvasRelationship) {
    const adapter = canvasIntelligenceService.getAdapter();
    if (!adapter) return;
    const els = adapter.getElements();
    const fromEl = els.find((e) => e.id === rel.fromId);
    const toEl = els.find((e) => e.id === rel.toId);
    if (!fromEl || !toEl) return;

    const alreadyExists = els.some(
      (e) =>
        e.type === "connector" &&
        ((e.startElementId === rel.fromId && e.endElementId === rel.toId) ||
          (e.startElementId === rel.toId && e.endElementId === rel.fromId))
    );
    if (alreadyExists) return;

    const fb = spatialContextManager.getBounds(fromEl);
    const tb = spatialContextManager.getBounds(toEl);

    const connector: BoardElement = {
      id: generateId(),
      type: "connector",
      x: Math.min(fb.centerX, tb.centerX),
      y: Math.min(fb.centerY, tb.centerY),
      width: Math.max(20, Math.abs(tb.centerX - fb.centerX)),
      height: Math.max(20, Math.abs(tb.centerY - fb.centerY)),
      startElementId: rel.fromId,
      endElementId: rel.toId,
      startBinding: { elementId: rel.fromId, anchor: "center" },
      endBinding: { elementId: rel.toId, anchor: "center" },
      startPoint: { x: fb.centerX, y: fb.centerY },
      endPoint: { x: tb.centerX, y: tb.centerY },
      strokeColor: "#60a5fa",
      strokeWidth: 2,
      arrowEnd: true,
      endArrow: "arrow",
      content: rel.label || rel.type.replace(/_/g, " "),
      label: rel.label || rel.type.replace(/_/g, " "),
      semanticTag: rel.type,
      createdByAI: rel.createdBy === "ai",
      aiToolOrigin: "connections.create",
      zIndex: 5,
    };
    canvasIntelligenceService.createObjectsTransaction(
      [connector],
      `Connect "${fromEl.title || fromEl.type}" → "${toEl.title || toEl.type}" (${rel.type})`,
      "connections.create"
    );
  }

  async approveSuggestion(relId: string, createVisualConnector = true): Promise<CanvasRelationship | null> {
    const existing = this.relationships.get(relId);
    if (!existing) return null;
    const updated: CanvasRelationship = {
      ...existing,
      status: "approved",
      updatedAt: Date.now(),
    };
    this.relationships.set(relId, updated);
    this.notify();

    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
    } catch {}

    if (createVisualConnector) {
      this.createCanvasConnectorForRelationship(updated);
    }
    return updated;
  }

  async rejectSuggestion(relId: string): Promise<boolean> {
    const existing = this.relationships.get(relId);
    if (!existing) return false;
    this.relationships.delete(relId);
    this.notify();
    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "DELETE",
      });
    } catch {}
    return true;
  }

  async removeRelationship(relId: string): Promise<boolean> {
    const existed = this.relationships.delete(relId);
    this.notify();
    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "DELETE",
      });
    } catch {}
    return existed;
  }

  /**
   * Deterministically suggest truthful semantic relationships based strictly on
   * shared course, shared sourceDocumentIds, containment, or meaningful keyword overlap.
   * Never fabricates claims or citations.
   */
  async suggestRelationships(
    boardId: string,
    elements: BoardElement[],
    targetIds?: string[]
  ): Promise<CanvasRelationship[]> {
    const candidates = elements.filter((e) => e.type !== "connector");
    const focusSet = targetIds && targetIds.length > 0 ? new Set(targetIds) : null;
    const existingPairs = new Set<string>();
    for (const r of this.relationships.values()) {
      if (r.boardId === boardId) {
        existingPairs.add(`${r.fromId}->${r.toId}`);
        existingPairs.add(`${r.toId}->${r.fromId}`);
      }
    }
    for (const el of elements) {
      if (el.type === "connector" && el.startElementId && el.endElementId) {
        existingPairs.add(`${el.startElementId}->${el.endElementId}`);
        existingPairs.add(`${el.endElementId}->${el.startElementId}`);
      }
    }

    const suggestions: CanvasRelationship[] = [];
    const tokensMap = new Map<string, Set<string>>();
    for (const el of candidates) {
      tokensMap.set(el.id, tokenizeKeywords(`${el.title || ""} ${el.content || ""}`));
    }

    for (let i = 0; i < candidates.length && suggestions.length < 15; i++) {
      const a = candidates[i];
      for (let j = i + 1; j < candidates.length && suggestions.length < 15; j++) {
        const b = candidates[j];
        if (focusSet && !focusSet.has(a.id) && !focusSet.has(b.id)) continue;
        if (existingPairs.has(`${a.id}->${b.id}`)) continue;

        let inferredType: RelationshipType | null = null;
        let evidence = "";
        let strength = 0;
        const sharedDocs: string[] = [];

        const docsA = new Set([...(a.sourceDocumentIds || []), ...(a.documentId ? [a.documentId] : [])]);
        const docsB = new Set([...(b.sourceDocumentIds || []), ...(b.documentId ? [b.documentId] : [])]);
        docsA.forEach((d) => {
          if (docsB.has(d)) sharedDocs.push(d);
        });

        if (sharedDocs.length > 0) {
          inferredType = a.type === "document-card" || b.type === "document-card" ? "references" : "derived_from";
          strength = 0.92;
          evidence = `Both reference shared source document (${sharedDocs.join(", ")}).`;
        } else if (a.type === "frame" && spatialContextManager.isInside(b, a)) {
          inferredType = "part_of";
          strength = 0.88;
          evidence = `"${b.title || b.type}" is positioned inside frame "${a.title || a.id}".`;
        } else if (b.type === "frame" && spatialContextManager.isInside(a, b)) {
          inferredType = "part_of";
          strength = 0.88;
          evidence = `"${a.title || a.type}" is positioned inside frame "${b.title || b.id}".`;
        } else {
          const tokA = tokensMap.get(a.id)!;
          const tokB = tokensMap.get(b.id)!;
          const shared: string[] = [];
          tokA.forEach((t) => {
            if (tokB.has(t)) shared.push(t);
          });
          if (shared.length >= 2) {
            inferredType =
              (a.title || "").toLowerCase().includes("summary") ||
              (b.title || "").toLowerCase().includes("summary")
                ? "summarizes"
                : "related_to";
            strength = Math.min(0.86, 0.55 + shared.length * 0.08);
            evidence = `Shared concepts: ${shared.slice(0, 5).join(", ")}${a.courseId && a.courseId === b.courseId ? ` (Course ${a.courseId})` : ""}.`;
          } else if (a.courseId && b.courseId && a.courseId === b.courseId && a.type !== b.type) {
            inferredType = a.type === "application-card" || b.type === "application-card" ? "expands" : "related_to";
            strength = 0.65;
            evidence = `Both belong to course ${a.courseId}.`;
          }
        }

        if (inferredType) {
          const fromEl = a.type === "document-card" ? b : a;
          const toEl = fromEl === a ? b : a;
          const created = await this.createRelationship({
            boardId,
            fromId: fromEl.id,
            toId: toEl.id,
            type: inferredType,
            label: inferredType.replace(/_/g, " "),
            strength,
            evidence,
            sourceDocumentIds: sharedDocs,
            status: "proposed",
            createdBy: "ai",
            createVisualConnector: false,
          });
          suggestions.push(created);
          existingPairs.add(`${a.id}->${b.id}`);
        }
      }
    }

    return suggestions;
  }

  findRelated(objectId: string, boardId = "default"): Array<{ relationship: CanvasRelationship; otherId: string }> {
    return this.list(boardId)
      .filter((r) => r.fromId === objectId || r.toId === objectId)
      .map((r) => ({
        relationship: r,
        otherId: r.fromId === objectId ? r.toId : r.fromId,
      }));
  }

  getDependencies(objectId: string, boardId = "default"): {
    dependsOn: CanvasRelationship[];
    dependedBy: CanvasRelationship[];
  } {
    const all = this.list(boardId, "approved");
    return {
      dependsOn: all.filter((r) => r.fromId === objectId && (r.type === "depends_on" || r.type === "derived_from")),
      dependedBy: all.filter((r) => r.toId === objectId && (r.type === "depends_on" || r.type === "derived_from")),
    };
  }

  tracePath(fromId: string, toId: string, boardId = "default"): CanvasRelationship[] {
    if (fromId === toId) return [];
    const edges = this.list(boardId);
    const queue: Array<{ nodeId: string; path: CanvasRelationship[] }> = [{ nodeId: fromId, path: [] }];
    const visited = new Set<string>([fromId]);

    while (queue.length > 0) {
      const { nodeId, path } = queue.shift()!;
      for (const edge of edges) {
        const nextId =
          edge.fromId === nodeId ? edge.toId : edge.toId === nodeId ? edge.fromId : null;
        if (!nextId || visited.has(nextId)) continue;
        const nextPath = [...path, edge];
        if (nextId === toId) return nextPath;
        visited.add(nextId);
        queue.push({ nodeId: nextId, path: nextPath });
      }
    }
    return [];
  }
}

export const relationshipEngine = new RelationshipEngineService();
