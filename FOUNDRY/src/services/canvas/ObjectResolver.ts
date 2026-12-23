/**
 * Foundry Stage 5 — Canvas Object Resolver (Phase 37.4)
 * Resolves AI object references by ID, title, selection, type, course,
 * source document, relative position, or existing connections.
 * Flags ambiguous multi-match targets instead of mutating an arbitrary object.
 */
import { BoardElement } from "../../types";
import { spatialContextManager } from "./SpatialContextManager";

export interface ObjectResolutionQuery {
  id?: string;
  title?: string;
  query?: string;
  type?: string;
  courseId?: string;
  sourceDocumentId?: string;
  selectedOnly?: boolean;
  appId?: string;
  relativeToId?: string;
  relationship?: "above" | "below" | "left_of" | "right_of" | "inside" | "connected_to" | "near";
}

export interface ObjectResolutionResult {
  status: "exact" | "ambiguous" | "none";
  matches: BoardElement[];
  candidates: Array<{
    id: string;
    type: string;
    title: string;
    snippet: string;
    x: number;
    y: number;
  }>;
  reason?: string;
}

function summarizeCandidate(el: BoardElement) {
  return {
    id: el.id,
    type: el.type,
    title: el.title || el.linkTitle || el.fileName || el.appId || el.type,
    snippet: (el.content || el.title || "").slice(0, 80),
    x: Math.round(el.x),
    y: Math.round(el.y),
  };
}

export class ObjectResolverService {
  resolve(
    elements: BoardElement[],
    selectedIds: string[],
    query: ObjectResolutionQuery
  ): ObjectResolutionResult {
    const selectedSet = new Set(selectedIds);

    // 1. Exact ID match
    if (query.id) {
      const exact = elements.find((e) => e.id === query.id);
      if (!exact) {
        return {
          status: "none",
          matches: [],
          candidates: [],
          reason: `No object found with ID "${query.id}".`,
        };
      }
      return {
        status: "exact",
        matches: [exact],
        candidates: [summarizeCandidate(exact)],
      };
    }

    let pool = elements.filter((e) => !e.hidden);

    if (query.selectedOnly) {
      pool = pool.filter((e) => selectedSet.has(e.id));
    }
    if (query.type) {
      const normType = query.type.toLowerCase().trim();
      pool = pool.filter(
        (e) =>
          e.type.toLowerCase() === normType ||
          (e.appId && e.appId.toLowerCase().includes(normType))
      );
    }
    if (query.appId) {
      pool = pool.filter((e) => e.appId === query.appId);
    }
    if (query.courseId) {
      pool = pool.filter((e) => e.courseId === query.courseId);
    }
    if (query.sourceDocumentId) {
      pool = pool.filter(
        (e) =>
          e.documentId === query.sourceDocumentId ||
          (e.sourceDocumentIds && e.sourceDocumentIds.includes(query.sourceDocumentId!))
      );
    }
    if (query.relativeToId && query.relationship) {
      const rels = spatialContextManager.calculateRelationships(elements, query.relativeToId);
      const allowedIds = new Set(
        rels.filter((r) => r.relationship === query.relationship).map((r) => r.targetId)
      );
      pool = pool.filter((e) => allowedIds.has(e.id));
    }

    const term = (query.title || query.query || "").trim().toLowerCase();
    if (term) {
      // Exact title / appId match first
      const exactTitle = pool.filter(
        (e) =>
          (e.title || "").trim().toLowerCase() === term ||
          (e.linkTitle || "").trim().toLowerCase() === term ||
          (e.fileName || "").trim().toLowerCase() === term
      );
      if (exactTitle.length === 1) {
        return {
          status: "exact",
          matches: exactTitle,
          candidates: exactTitle.map(summarizeCandidate),
        };
      }
      if (exactTitle.length > 1) {
        return {
          status: "ambiguous",
          matches: exactTitle,
          candidates: exactTitle.map(summarizeCandidate),
          reason: `Multiple objects (${exactTitle.length}) share title "${query.title || query.query}".`,
        };
      }

      // Substring match across title, content, appId, semanticTag
      const partial = pool.filter((e) => {
        const haystack = [
          e.title,
          e.content,
          e.appId,
          e.fileName,
          e.linkTitle,
          e.semanticTag,
          e.type,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(term);
      });

      if (partial.length === 0) {
        return {
          status: "none",
          matches: [],
          candidates: [],
          reason: `No canvas objects matched "${query.title || query.query}".`,
        };
      }
      if (partial.length === 1) {
        return {
          status: "exact",
          matches: partial,
          candidates: partial.map(summarizeCandidate),
        };
      }
      return {
        status: "ambiguous",
        matches: partial,
        candidates: partial.map(summarizeCandidate),
        reason: `Multiple objects (${partial.length}) matched "${query.title || query.query}". Clarify which object to target.`,
      };
    }

    if (pool.length === 0) {
      return {
        status: "none",
        matches: [],
        candidates: [],
        reason: "No matching objects found on canvas.",
      };
    }
    if (pool.length === 1) {
      return {
        status: "exact",
        matches: pool,
        candidates: pool.map(summarizeCandidate),
      };
    }
    return {
      status: "ambiguous",
      matches: pool,
      candidates: pool.map(summarizeCandidate),
      reason: `Multiple objects (${pool.length}) matched filter criteria.`,
    };
  }
}

export const objectResolver = new ObjectResolverService();
