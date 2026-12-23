/**
 * Foundry Stage 5 — Spatial Context Manager (Phase 37.1 & 37.2)
 * Performs deterministic geometric calculations for object coordinates,
 * boundaries, centers, distances, overlaps, alignment, containment,
 * connected objects, and available empty space detection.
 */
import {
  BoardElement,
  SpatialRelationRecord,
  SpatialRelationshipType,
  Viewport,
} from "../../types";
import { RectBox, rectsIntersect, sharedSpatialIndex } from "./SpatialIndex";

export interface SpatialBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  right: number;
  bottom: number;
}

export interface OverlapPair {
  aId: string;
  bId: string;
  intersectionArea: number;
}

export class SpatialContextManagerService {
  getBounds(el: BoardElement): SpatialBounds {
    let x = el.x || 0;
    let y = el.y || 0;
    let width = Math.max(1, el.width || 1);
    let height = Math.max(1, el.height || 1);

    if (el.type === "connector" && el.startPoint && el.endPoint) {
      const minX = Math.min(el.startPoint.x, el.endPoint.x);
      const minY = Math.min(el.startPoint.y, el.endPoint.y);
      const maxX = Math.max(el.startPoint.x, el.endPoint.x);
      const maxY = Math.max(el.startPoint.y, el.endPoint.y);
      x = minX;
      y = minY;
      width = Math.max(1, maxX - minX);
      height = Math.max(1, maxY - minY);
    }

    return {
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
      right: x + width,
      bottom: y + height,
    };
  }

  getSelectionBounds(elements: BoardElement[]): SpatialBounds | null {
    if (!elements || elements.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const el of elements) {
      const b = this.getBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.right);
      maxY = Math.max(maxY, b.bottom);
    }

    const width = Math.max(1, maxX - minX);
    const height = Math.max(1, maxY - minY);
    return {
      x: minX,
      y: minY,
      width,
      height,
      centerX: minX + width / 2,
      centerY: minY + height / 2,
      right: maxX,
      bottom: maxY,
    };
  }

  getVisibleWorldRegion(viewport: Viewport, screenWidth = 1440, screenHeight = 900): RectBox {
    const zoom = Math.max(0.05, viewport.zoom || 1);
    return {
      x: -viewport.x / zoom,
      y: -viewport.y / zoom,
      width: screenWidth / zoom,
      height: screenHeight / zoom,
    };
  }

  getVisibleObjects(elements: BoardElement[], viewport: Viewport, screenWidth?: number, screenHeight?: number): BoardElement[] {
    const w = screenWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1440);
    const h = screenHeight ?? (typeof window !== "undefined" ? window.innerHeight : 900);
    const region = this.getVisibleWorldRegion(viewport, w, h);
    sharedSpatialIndex.sync(elements);
    return sharedSpatialIndex.queryRegion(region);
  }

  edgeDistance(a: SpatialBounds, b: SpatialBounds): number {
    const dx = Math.max(0, a.x - b.right, b.x - a.right);
    const dy = Math.max(0, a.y - b.bottom, b.y - a.bottom);
    return Math.round(Math.hypot(dx, dy));
  }

  centerDistance(a: SpatialBounds, b: SpatialBounds): number {
    return Math.round(Math.hypot(a.centerX - b.centerX, a.centerY - b.centerY));
  }

  isInside(inner: BoardElement, outer: BoardElement): boolean {
    const a = this.getBounds(inner);
    const b = this.getBounds(outer);
    return a.centerX >= b.x && a.centerX <= b.right && a.centerY >= b.y && a.centerY <= b.bottom;
  }

  detectOverlaps(elements: BoardElement[]): OverlapPair[] {
    sharedSpatialIndex.sync(elements);
    const pairs: OverlapPair[] = [];
    const seen = new Set<string>();

    for (const el of elements) {
      if (el.type === "frame" || el.type === "connector" || el.hidden) continue;
      const a = this.getBounds(el);
      const hits = sharedSpatialIndex.queryRegion(a, new Set([el.id]));
      for (const other of hits) {
        if (other.type === "frame" || other.type === "connector" || other.hidden) continue;
        const pairKey = el.id < other.id ? `${el.id}::${other.id}` : `${other.id}::${el.id}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);

        const b = this.getBounds(other);
        const overlapX = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
        const overlapY = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
        const area = Math.round(overlapX * overlapY);
        if (area > 4) {
          pairs.push({ aId: el.id, bId: other.id, intersectionArea: area });
        }
      }
    }
    return pairs;
  }

  getConnectedObjectIds(elements: BoardElement[], objectId: string): string[] {
    const connected = new Set<string>();
    for (const el of elements) {
      if (el.type === "connector") {
        const fromId = el.startBinding?.elementId || el.startElementId;
        const toId = el.endBinding?.elementId || el.endElementId;
        if (fromId === objectId && toId) connected.add(toId);
        if (toId === objectId && fromId) connected.add(fromId);
      }
    }
    return Array.from(connected);
  }

  calculateRelationships(
    elements: BoardElement[],
    sourceId: string,
    nearThreshold = 180
  ): SpatialRelationRecord[] {
    const source = elements.find((e) => e.id === sourceId);
    if (!source) return [];

    const a = this.getBounds(source);
    const connectedIds = new Set(this.getConnectedObjectIds(elements, sourceId));
    const records: SpatialRelationRecord[] = [];
    const alignTol = 18;

    for (const target of elements) {
      if (target.id === sourceId || target.type === "connector" || target.hidden) continue;
      const b = this.getBounds(target);
      const dist = this.edgeDistance(a, b);
      const rels: SpatialRelationshipType[] = [];

      if (target.type === "frame" && this.isInside(source, target)) {
        rels.push("inside");
      } else if (source.type === "frame" && this.isInside(target, source)) {
        // source contains target -> target is inside source, so from source's perspective we note outside only when needed
      }

      if (source.groupId && source.groupId === target.groupId) {
        rels.push("grouped_with");
      }

      if (connectedIds.has(target.id)) {
        rels.push("connected_to");
      }

      if (source.type !== "frame" && target.type !== "frame" && rectsIntersect(a, b)) {
        rels.push("overlapping");
      }

      if (a.bottom <= b.y + 4) rels.push("above");
      if (a.y >= b.bottom - 4) rels.push("below");
      if (a.right <= b.x + 4) rels.push("left_of");
      if (a.x >= b.right - 4) rels.push("right_of");

      if (dist <= 32 && source.type !== "frame" && target.type !== "frame") {
        rels.push("adjacent_to");
      } else if (dist <= nearThreshold) {
        rels.push("near");
      }

      if (
        Math.abs(a.x - b.x) <= alignTol ||
        Math.abs(a.y - b.y) <= alignTol ||
        Math.abs(a.centerX - b.centerX) <= alignTol ||
        Math.abs(a.centerY - b.centerY) <= alignTol
      ) {
        rels.push("aligned_with");
      }

      for (const relationship of rels) {
        records.push({
          sourceId,
          targetId: target.id,
          relationship,
          distance: dist,
        });
      }
    }

    return records;
  }

  calculateWorkspaceRelationships(
    elements: BoardElement[],
    maxRecords = 40
  ): SpatialRelationRecord[] {
    const out: SpatialRelationRecord[] = [];
    const seen = new Set<string>();
    for (const el of elements) {
      if (el.type === "connector" || el.hidden) continue;
      const rels = this.calculateRelationships(elements, el.id);
      for (const rel of rels) {
        const key = `${rel.sourceId}:${rel.relationship}:${rel.targetId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(rel);
        if (out.length >= maxRecords) return out;
      }
    }
    return out;
  }

  /**
   * Deterministically locate non-overlapping empty space on the canvas.
   */
  findAvailableSpace(
    elements: BoardElement[],
    width: number,
    height: number,
    options?: {
      nearElementId?: string;
      direction?: "below" | "above" | "right" | "left";
      padding?: number;
      anchorPoint?: { x: number; y: number };
    }
  ): { x: number; y: number; width: number; height: number } {
    sharedSpatialIndex.sync(elements);
    const pad = options?.padding ?? 32;
    const reqW = Math.max(40, width);
    const reqH = Math.max(40, height);

    let baseX = options?.anchorPoint?.x ?? 120;
    let baseY = options?.anchorPoint?.y ?? 120;

    if (options?.nearElementId) {
      const refEl = elements.find((e) => e.id === options.nearElementId);
      if (refEl) {
        const rb = this.getBounds(refEl);
        switch (options.direction || "below") {
          case "below":
            baseX = rb.centerX - reqW / 2;
            baseY = rb.bottom + pad;
            break;
          case "above":
            baseX = rb.centerX - reqW / 2;
            baseY = rb.y - reqH - pad;
            break;
          case "right":
            baseX = rb.right + pad;
            baseY = rb.centerY - reqH / 2;
            break;
          case "left":
            baseX = rb.x - reqW - pad;
            baseY = rb.centerY - reqH / 2;
            break;
        }
      }
    } else if (elements.length > 0 && !options?.anchorPoint) {
      const nonConn = elements.filter((e) => e.type !== "connector");
      const bounds = this.getSelectionBounds(nonConn);
      if (bounds) {
        baseX = bounds.right + pad * 2;
        baseY = bounds.y;
      }
    }

    // Spiral / directional search for collision-free rectangle
    const dir = options?.direction;
    for (let step = 0; step < 36; step++) {
      let cx = baseX;
      let cy = baseY;
      if (step > 0) {
        if (dir === "below") {
          const row = Math.floor(step / 3);
          const col = (step % 3) - 1;
          cx = baseX + col * (reqW + pad);
          cy = baseY + row * (reqH + pad);
        } else if (dir === "right") {
          const col = Math.floor(step / 3);
          const row = (step % 3) - 1;
          cx = baseX + col * (reqW + pad);
          cy = baseY + row * (reqH + pad);
        } else {
          const ring = Math.ceil(step / 4);
          const side = step % 4;
          const stepX = reqW + pad;
          const stepY = reqH + pad;
          if (side === 0) cx += ring * stepX;
          if (side === 1) cy += ring * stepY;
          if (side === 2) cx -= ring * stepX;
          if (side === 3) cy -= ring * stepY;
        }
      }

      const candidate: RectBox = {
        x: Math.round(cx),
        y: Math.round(cy),
        width: reqW,
        height: reqH,
      };
      const paddedCandidate: RectBox = {
        x: candidate.x - 10,
        y: candidate.y - 10,
        width: candidate.width + 20,
        height: candidate.height + 20,
      };

      const collisions = sharedSpatialIndex.detectCollisions(paddedCandidate);
      if (collisions.length === 0) {
        return candidate;
      }
    }

    // Fallback to clear space to the far right of all elements
    const allBounds = this.getSelectionBounds(elements.filter((e) => e.type !== "connector"));
    return {
      x: Math.round((allBounds ? allBounds.right : baseX) + pad * 2),
      y: Math.round(allBounds ? allBounds.y : baseY),
      width: reqW,
      height: reqH,
    };
  }

  /**
   * Compute position for moving a group/selection relative to a reference element
   * (e.g., "Move these flashcards underneath my study guide").
   */
  computeRelativePlacement(
    elements: BoardElement[],
    movingIds: string[],
    referenceId: string,
    placement: "below" | "above" | "left_of" | "right_of" | "inside",
    spacing = 32
  ): Array<{ id: string; x: number; y: number }> {
    const refEl = elements.find((e) => e.id === referenceId);
    const movingEls = elements.filter((e) => movingIds.includes(e.id) && !e.locked);
    if (!refEl || movingEls.length === 0) return [];

    const refBounds = this.getBounds(refEl);
    const groupBounds = this.getSelectionBounds(movingEls);
    if (!groupBounds) return [];

    let targetX = groupBounds.x;
    let targetY = groupBounds.y;

    switch (placement) {
      case "below":
        targetX = refBounds.centerX - groupBounds.width / 2;
        targetY = refBounds.bottom + spacing;
        break;
      case "above":
        targetX = refBounds.centerX - groupBounds.width / 2;
        targetY = refBounds.y - groupBounds.height - spacing;
        break;
      case "left_of":
        targetX = refBounds.x - groupBounds.width - spacing;
        targetY = refBounds.centerY - groupBounds.height / 2;
        break;
      case "right_of":
        targetX = refBounds.right + spacing;
        targetY = refBounds.centerY - groupBounds.height / 2;
        break;
      case "inside":
        targetX = refBounds.x + spacing;
        targetY = refBounds.y + spacing + 24;
        break;
    }

    const dx = Math.round(targetX - groupBounds.x);
    const dy = Math.round(targetY - groupBounds.y);
    return movingEls.map((el) => ({
      id: el.id,
      x: Math.round(el.x + dx),
      y: Math.round(el.y + dy),
    }));
  }
}

export const spatialContextManager = new SpatialContextManagerService();
