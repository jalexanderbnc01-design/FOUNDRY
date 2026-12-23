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
import type { PortType, PermissionClassification } from "./ConnectedDataflow";

export const ALL_RELATIONSHIP_TYPES: RelationshipType[] = [
  "related_to",
  "supports",
  "contradicts",
  "explains",
  "depends_on",
  "derived_from",
  "summarizes",
  "expands",
  "leads_to",
  "part_of",
  "precedes",
  "answers",
  "reviews",
  "references",
  "assesses",
  "input",
  "output",
  "approval",
  "automation",
  "feedback",
  "conditional",
];

/**
 * Phase 4 — the 12 workflow-planning relationships from the brief's Section 2/4,
 * mapped onto existing identifiers wherever one already carries that meaning
 * (Sequence→precedes, Dependency→depends_on, Reference→references, Parent/Child→
 * part_of, Review→reviews, Related→related_to); only input/output/approval/
 * automation/feedback/conditional have no prior equivalent. This is the list
 * shown in the Workflow-mode "Create Connection" menu and the per-relationship
 * editor's type picker.
 */
export const WORKFLOW_RELATIONSHIP_TYPES: Array<{ type: RelationshipType; label: string }> = [
  { type: "precedes", label: "Sequence" },
  { type: "depends_on", label: "Dependency" },
  { type: "references", label: "Reference" },
  { type: "input", label: "Input" },
  { type: "output", label: "Output" },
  { type: "part_of", label: "Parent / Child" },
  { type: "reviews", label: "Review" },
  { type: "approval", label: "Approval" },
  { type: "automation", label: "Automation" },
  { type: "related_to", label: "Related" },
  { type: "feedback", label: "Feedback" },
  { type: "conditional", label: "Conditional" },
];

export function workflowLabelFor(type: RelationshipType): string {
  return WORKFLOW_RELATIONSHIP_TYPES.find((t) => t.type === type)?.label || type.replace(/_/g, " ");
}

/**
 * Phase 4 Section 3 — restrained, graphite-consistent connector styling per
 * relationship category. Labels still render on every connector (ElementView),
 * so color is never the only way a relationship is identifiable.
 */
export function relationshipVisualStyle(type: RelationshipType): { color: string; dashed?: boolean } {
  switch (type) {
    case "references":
    case "related_to":
      return { color: "#94a3b8" }; // gray
    case "precedes":
    case "leads_to":
      return { color: "#60a5fa" }; // blue
    case "depends_on":
      return { color: "#fb923c" }; // orange
    case "approval":
      return { color: "#c084fc" }; // purple
    case "automation":
      return { color: "#22d3ee" }; // cyan
    case "feedback":
      return { color: "#4ade80" }; // green
    case "conditional":
      return { color: "#a3a3a3", dashed: true };
    case "input":
      return { color: "#2dd4bf" }; // teal
    case "output":
      return { color: "#14b8a6" }; // darker teal
    case "part_of":
      return { color: "#94a3b8" };
    case "reviews":
      return { color: "#facc15" }; // amber
    case "contradicts":
      return { color: "#f87171" };
    default:
      return { color: "#64748b" };
  }
}

/** Ordering relationships that imply a required execution sequence. */
const ORDERING_TYPES = new Set<RelationshipType>(["depends_on", "precedes"]);

function tokenizeKeywords(text: string): Set<string> {
  const stop = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "notes", "card", "study"]);
  const words = (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
  return new Set(words);
}

/** A candidate link from the suggestion engine. Not stored until committed. */
export interface RelationshipSuggestionDraft {
  draftId: string;
  boardId: string;
  fromId: string;
  toId: string;
  type: RelationshipType;
  label: string;
  strength: number;
  evidence: string;
  sourceDocumentIds: string[];
}

class RelationshipEngineService {
  private relationships: Map<string, CanvasRelationship> = new Map();
  private loadedBoards: Set<string> = new Set();
  private listeners: Set<() => void> = new Set();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Publish a bounded, typed snapshot through an existing approved edge. */
  async publishTypedData(params: {
    workspaceId?: string;
    connectionId: string;
    sourcePanelId: string;
    sourcePort: string;
    sourcePortType: PortType;
    destinationPanelId: string;
    destinationPort: string;
    destinationPortType: PortType;
    dataType: PortType;
    inlinePayload?: unknown;
    payloadReference?: string;
    packageId?: string;
    packageRevision?: number;
    courseId?: string;
    lessonId?: string;
    sourceRecordRefs: string[];
    permissionClassification: PermissionClassification;
  }): Promise<any> {
    const response = await fetch("/api/canvas/dataflow/transfers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.envelope) throw new Error(data.error || data.code || "CONNECTED_TRANSFER_FAILED");
    window.postMessage({ type: "foundry:connected-data", envelopes: [data.envelope] }, "*");
    return data.envelope;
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
     sourcePort?: string;
     destinationPort?: string;
     sourcePortType?: PortType;
     destinationPortType?: PortType;
     connectionStatus?: CanvasRelationship["connectionStatus"];
    /** When true, a rejected or failed save throws and the in-memory row is rolled back. */
    persistStrict?: boolean;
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
      sourcePort: params.sourcePort,
      destinationPort: params.destinationPort,
      sourcePortType: params.sourcePortType,
      destinationPortType: params.destinationPortType,
      connectionStatus: params.connectionStatus || "idle",
    };

    // Create visual connector if approved and requested, BEFORE persisting the
    // relationship row, so its connectorId can be saved in the same POST.
    if (rel.status === "approved" && params.createVisualConnector !== false) {
      const connectorId = this.createCanvasConnectorForRelationship(rel);
      if (connectorId) rel.connectorId = connectorId;
    }

    this.relationships.set(rel.id, rel);
    this.notify();

    // Persist to SQLite. Strict callers get a rejection and the row is rolled back;
    // other callers keep the original best-effort behaviour.
    try {
      const res = await fetch("/api/canvas/relationships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rel),
      });
      if (!res.ok && params.persistStrict) {
        throw new Error(`Relationship save failed (HTTP ${res.status})`);
      }
    } catch (err) {
      if (params.persistStrict) {
        this.relationships.delete(rel.id);
        this.notify();
        throw err;
      }
    }

    return rel;
  }

  /** Returns the created (or pre-existing) connector element id, or null if none could be made. */
  private createCanvasConnectorForRelationship(rel: CanvasRelationship): string | null {
    const adapter = canvasIntelligenceService.getAdapter();
    if (!adapter) return null;
    const els = adapter.getElements();
    const fromEl = els.find((e) => e.id === rel.fromId);
    const toEl = els.find((e) => e.id === rel.toId);
    if (!fromEl || !toEl) return null;

    const existing = els.find(
      (e) =>
        e.type === "connector" &&
        ((e.startElementId === rel.fromId && e.endElementId === rel.toId) ||
          (e.startElementId === rel.toId && e.endElementId === rel.fromId))
    );
    // Known limitation (documented in BUG_LOG for Phase 5): if ANY connector already exists
    // between these two elements — including an older/unrelated one — it is reused as-is rather
    // than restyled for the new relationship, to avoid two parallel lines for the same pair (see
    // Section 8's "unintended duplicate" check). A restyle-on-reuse was prototyped here but the
    // server's undo-conflict reconciliation (src/utils/undoManager.ts) rejected the persisted
    // write in live testing, leaving the canvas showing a style that reverted on reload — worse
    // than the current, merely-stale behavior — so it was backed out rather than shipped broken.
    if (existing) return existing.id;

    const fb = spatialContextManager.getBounds(fromEl);
    const tb = spatialContextManager.getBounds(toEl);
    const style = relationshipVisualStyle(rel.type);
    const label = rel.label || workflowLabelFor(rel.type);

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
      strokeColor: style.color,
      strokeStyle: style.dashed ? "dashed" : "solid",
      strokeWidth: 2,
      arrowEnd: true,
      endArrow: "arrow",
      lineStyle: "curved",
      // UI-STD-001 Phase 4: new workflow connectors default to obstacle-aware
      // rounded orthogonal routing; existing connectors keep their saved style.
      routing: "avoid",
      content: label,
      label,
      semanticTag: rel.type,
      createdByAI: rel.createdBy === "ai",
      aiToolOrigin: "connections.create",
      zIndex: 5,
    };
    canvasIntelligenceService.createObjectsTransaction(
      [connector],
      `Connect "${fromEl.title || fromEl.type}" → "${toEl.title || toEl.type}" (${workflowLabelFor(rel.type)})`,
      "connections.create"
    );
    return connector.id;
  }

  /** Edit an existing relationship's type, label or description without recreating the cards. */
  async updateRelationship(
    relId: string,
    updates: { type?: RelationshipType; label?: string; evidence?: string }
  ): Promise<CanvasRelationship | null> {
    const existing = this.relationships.get(relId);
    if (!existing) return null;
    // The Inspector's edit form only sends a new `type`, never a `label` (there is no label
    // input) — so if the type changed and the old label was never customized by the user (it
    // still matches the auto-generated label for the old type), regenerate it for the new type.
    // Otherwise a type change leaves a stale label like "approval" on a "Sequence" relationship.
    let nextLabel = updates.label;
    if (nextLabel === undefined && updates.type && updates.type !== existing.type) {
      const autoOldLabel = workflowLabelFor(existing.type);
      const autoOldLabelLegacy = existing.type.replace(/_/g, " ");
      if (existing.label === autoOldLabel || existing.label === autoOldLabelLegacy) {
        nextLabel = workflowLabelFor(updates.type);
      }
    }
    const updated: CanvasRelationship = {
      ...existing,
      ...updates,
      ...(nextLabel !== undefined ? { label: nextLabel } : {}),
      updatedAt: Date.now(),
    };
    this.relationships.set(relId, updated);
    this.notify();

    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: updated.type, label: updated.label, evidence: updated.evidence }),
      });
    } catch {}

    if (updated.connectorId && (updates.type || updates.label)) {
      const adapter = canvasIntelligenceService.getAdapter();
      const connector = adapter?.getElements().find((e) => e.id === updated.connectorId);
      if (connector) {
        const style = relationshipVisualStyle(updated.type);
        const label = updated.label || workflowLabelFor(updated.type);
        canvasIntelligenceService.updateObjectsTransaction(
          [{ id: connector.id, partial: { strokeColor: style.color, strokeStyle: style.dashed ? "dashed" : "solid", semanticTag: updated.type, content: label, label } }],
          `Edit connection (${workflowLabelFor(updated.type)})`,
          "connections.update"
        );
      }
    }

    return updated;
  }

  /** Reverse a relationship's direction, keeping the same connector element (no recreate). */
  async reverseRelationship(relId: string): Promise<CanvasRelationship | null> {
    const existing = this.relationships.get(relId);
    if (!existing) return null;
    const updated: CanvasRelationship = {
      ...existing,
      fromId: existing.toId,
      toId: existing.fromId,
      updatedAt: Date.now(),
    };
    this.relationships.set(relId, updated);
    this.notify();

    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromId: updated.fromId, toId: updated.toId }),
      });
    } catch {}

    if (updated.connectorId) {
      const adapter = canvasIntelligenceService.getAdapter();
      const connector = adapter?.getElements().find((e) => e.id === updated.connectorId);
      if (connector) {
        canvasIntelligenceService.updateObjectsTransaction(
          [
            {
              id: connector.id,
              partial: {
                startElementId: updated.fromId,
                endElementId: updated.toId,
                startBinding: connector.endBinding
                  ? { elementId: updated.fromId, anchor: connector.endBinding.anchor }
                  : { elementId: updated.fromId, anchor: "center" },
                endBinding: connector.startBinding
                  ? { elementId: updated.toId, anchor: connector.startBinding.anchor }
                  : { elementId: updated.toId, anchor: "center" },
              },
            },
          ],
          "Reverse connection direction",
          "connections.update"
        );
      }
    }

    return updated;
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
    const existing = this.relationships.get(relId);
    const existed = this.relationships.delete(relId);
    this.notify();
    try {
      await fetch(`/api/canvas/relationships/${encodeURIComponent(relId)}`, {
        method: "DELETE",
      });
    } catch {}

    // Section 4 — removing a semantic connection also removes its visual
    // connector (never the documents it pointed at).
    if (existing) {
      const adapter = canvasIntelligenceService.getAdapter();
      if (adapter) {
        const els = adapter.getElements();
        const connectorId =
          existing.connectorId ||
          els.find(
            (e) =>
              e.type === "connector" &&
              e.semanticTag === existing.type &&
              ((e.startElementId === existing.fromId && e.endElementId === existing.toId) ||
                (e.startElementId === existing.toId && e.endElementId === existing.fromId))
          )?.id;
        // Don't delete a connector that another still-active relationship also points
        // at (connectors are reused across relationships for the same element pair —
        // see createCanvasConnectorForRelationship's dedup) — only drop it once nothing
        // else references it, otherwise that other relationship is left pointing at a
        // connector that no longer exists.
        const stillReferenced = Array.from(this.relationships.values()).some(
          (r) => r.connectorId === connectorId
        );
        if (connectorId && !stillReferenced && els.some((e) => e.id === connectorId)) {
          canvasIntelligenceService.deleteObjectsTransaction(
            [connectorId],
            `Remove connection (${workflowLabelFor(existing.type)})`,
            "connections.remove"
          );
        }
      }
    }

    return existed;
  }

  /**
   * Deterministically suggest truthful semantic relationships based strictly on
   * shared course, shared sourceDocumentIds, containment, or meaningful keyword overlap.
   * Never fabricates claims or citations.
   */
  /**
   * Pure preview: computes candidate links and writes nothing (no store change,
   * no server call). Persist a candidate with commitSuggestionDraft().
   */
  previewRelationshipSuggestions(
    boardId: string,
    elements: BoardElement[],
    targetIds?: string[]
  ): RelationshipSuggestionDraft[] {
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

    const suggestions: RelationshipSuggestionDraft[] = [];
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
          suggestions.push({
            draftId: `draft_${a.id}_${b.id}`,
            boardId,
            fromId: fromEl.id,
            toId: toEl.id,
            type: inferredType,
            label: inferredType.replace(/_/g, " "),
            strength,
            evidence,
            sourceDocumentIds: sharedDocs,
          });
          existingPairs.add(`${a.id}->${b.id}`);
        }
      }
    }

    return suggestions;
  }

  /**
   * Persists previewed candidates as "proposed" links. Used by the AI tool path,
   * which keeps its original best-effort persistence.
   */
  async suggestRelationships(
    boardId: string,
    elements: BoardElement[],
    targetIds?: string[]
  ): Promise<CanvasRelationship[]> {
    const drafts = this.previewRelationshipSuggestions(boardId, elements, targetIds);
    const created: CanvasRelationship[] = [];
    for (const draft of drafts) {
      created.push(await this.createRelationship({ ...this.proposalParams(draft), persistStrict: false }));
    }
    return created;
  }

  /**
   * Writes one previewed candidate as a "proposed" link for review. Throws if the
   * server rejects the save; the in-memory row is removed so nothing looks saved.
   */
  async commitSuggestionDraft(draft: RelationshipSuggestionDraft): Promise<CanvasRelationship> {
    return this.createRelationship({ ...this.proposalParams(draft), persistStrict: true });
  }

  private proposalParams(draft: RelationshipSuggestionDraft) {
    return {
      boardId: draft.boardId,
      fromId: draft.fromId,
      toId: draft.toId,
      type: draft.type,
      label: draft.label,
      strength: draft.strength,
      evidence: draft.evidence,
      sourceDocumentIds: draft.sourceDocumentIds,
      status: "proposed" as const,
      createdBy: "ai" as const,
      createVisualConnector: false,
    };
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

  /**
   * Phase 4 Section 8 — basic graph validation over the current, in-memory
   * relationship + element state. Never fabricates evidence: every issue
   * points at relationship/element ids that exist right now. Feedback and
   * conditional edges are excluded from cycle detection on purpose — only a
   * cycle made entirely of ordering edges (Sequence/Dependency) blocks a valid
   * execution order.
   */
  validateWorkflow(boardId: string, elements: BoardElement[]): WorkflowValidationIssue[] {
    const issues: WorkflowValidationIssue[] = [];
    const elementsById = new Map(elements.map((e) => [e.id, e]));
    const titleFor = (id: string) => elementsById.get(id)?.title || elementsById.get(id)?.content?.slice(0, 24) || id;
    const approved = this.list(boardId, "approved");

    // Broken document references (relationship endpoints that no longer exist)
    for (const r of approved) {
      if (!elementsById.has(r.fromId) || !elementsById.has(r.toId)) {
        issues.push({
          kind: "broken_reference",
          message: `"${workflowLabelFor(r.type)}" relationship references a document that no longer exists on this board.`,
          relationshipIds: [r.id],
        });
      }
    }

    // Missing connector endpoints
    for (const el of elements) {
      if (el.type !== "connector") continue;
      const startId = el.startBinding?.elementId || el.startElementId;
      const endId = el.endBinding?.elementId || el.endElementId;
      if ((startId && !elementsById.has(startId)) || (endId && !elementsById.has(endId))) {
        issues.push({
          kind: "broken_reference",
          message: `Connector "${el.label || el.content || el.id}" has an endpoint that no longer exists.`,
          elementIds: [el.id],
        });
      }
    }

    // Missing connector endpoints, the other direction: a relationship still points at a
    // connectorId that no longer exists as an element (e.g. a shared connector was deleted
    // while another relationship was still relying on it — see the removeRelationship note
    // about connectors reused across more than one relationship).
    const connectorIds = new Set(elements.filter((e) => e.type === "connector").map((e) => e.id));
    for (const r of approved) {
      if (r.connectorId && !connectorIds.has(r.connectorId)) {
        issues.push({
          kind: "broken_reference",
          message: `"${workflowLabelFor(r.type)}" relationship between "${titleFor(r.fromId)}" and "${titleFor(r.toId)}" has lost its visual connector.`,
          relationshipIds: [r.id],
        });
      }
    }

    // Invalid direction: a relationship pointing an element at itself
    for (const r of approved) {
      if (r.fromId === r.toId) {
        issues.push({
          kind: "invalid_direction",
          message: `"${titleFor(r.fromId)}" has a relationship pointing to itself.`,
          relationshipIds: [r.id],
        });
      }
    }

    // Unintended duplicate semantic relationships (same pair, same direction, same type)
    const byKey = new Map<string, CanvasRelationship[]>();
    for (const r of approved) {
      const key = `${r.fromId}=>${r.toId}::${r.type}`;
      const arr = byKey.get(key) || [];
      arr.push(r);
      byKey.set(key, arr);
    }
    byKey.forEach((group, key) => {
      if (group.length > 1) {
        const [fromId, rest] = key.split("=>");
        const type = rest.split("::")[1] as RelationshipType;
        issues.push({
          kind: "duplicate",
          message: `${group.length} duplicate "${workflowLabelFor(type)}" relationships between "${titleFor(fromId)}" and "${titleFor(group[0].toId)}".`,
          relationshipIds: group.map((r) => r.id),
        });
      }
    });

    // Circular prerequisite dependencies (ordering edges only: Sequence/Dependency)
    const orderingEdges = approved.filter(
      (r) => ORDERING_TYPES.has(r.type) && elementsById.has(r.fromId) && elementsById.has(r.toId) && r.fromId !== r.toId
    );
    const adjacency = new Map<string, Array<{ toId: string; rel: CanvasRelationship }>>();
    for (const r of orderingEdges) {
      const arr = adjacency.get(r.fromId) || [];
      arr.push({ toId: r.toId, rel: r });
      adjacency.set(r.fromId, arr);
    }
    const visited = new Set<string>();
    const stack = new Set<string>();
    const reportedCycles = new Set<string>();
    const dfs = (nodeId: string, path: CanvasRelationship[]) => {
      visited.add(nodeId);
      stack.add(nodeId);
      for (const { toId, rel } of adjacency.get(nodeId) || []) {
        const nextPath = [...path, rel];
        if (stack.has(toId)) {
          const cycleStart = nextPath.findIndex((r) => r.fromId === toId);
          const cycle = cycleStart >= 0 ? nextPath.slice(cycleStart) : nextPath;
          const sig = cycle.map((r) => r.id).sort().join(",");
          if (!reportedCycles.has(sig)) {
            reportedCycles.add(sig);
            const names = [...cycle.map((r) => titleFor(r.fromId)), titleFor(cycle[0].fromId)];
            issues.push({
              kind: "circular_dependency",
              message: `Circular dependency prevents a valid execution order: ${names.join(" → ")}.`,
              relationshipIds: cycle.map((r) => r.id),
            });
          }
        } else if (!visited.has(toId)) {
          dfs(toId, nextPath);
        }
      }
      stack.delete(nodeId);
    };
    for (const el of elements) {
      if (!visited.has(el.id) && adjacency.has(el.id)) dfs(el.id, []);
    }

    // Disconnected workflow stages: document-cards with no relationship at all
    const connectedIds = new Set<string>();
    for (const r of approved) {
      connectedIds.add(r.fromId);
      connectedIds.add(r.toId);
    }
    const isolated = elements.filter((e) => e.type === "document-card" && !connectedIds.has(e.id));
    if (isolated.length > 0) {
      issues.push({
        kind: "disconnected",
        message: `${isolated.length} document card(s) have no workflow connections: ${isolated.map((e) => titleFor(e.id)).join(", ")}.`,
        elementIds: isolated.map((e) => e.id),
      });
    }

    return issues;
  }
}

export interface WorkflowValidationIssue {
  kind: "broken_reference" | "duplicate" | "circular_dependency" | "disconnected" | "invalid_direction";
  message: string;
  relationshipIds?: string[];
  elementIds?: string[];
}

export const relationshipEngine = new RelationshipEngineService();
