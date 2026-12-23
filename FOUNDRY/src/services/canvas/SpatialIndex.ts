/**
 * Foundry Stage 5 — Spatial Index (Phase 37.3)
 * Uniform spatial hash grid for fast O(1) average region queries,
 * nearby-object searches, visible-object filtering, and collision checks
 * without repeated full-canvas scans during ordinary AI requests.
 */
import { BoardElement } from "../../types";

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpatialIndexStats {
  indexedCount: number;
  cellCount: number;
  cellSize: number;
  lastRebuildMs: number;
  lastQueryMs: number;
  revision: number;
}

function getElementRect(el: BoardElement): RectBox {
  if (el.type === "connector" && el.startPoint && el.endPoint) {
    const minX = Math.min(el.startPoint.x, el.endPoint.x);
    const minY = Math.min(el.startPoint.y, el.endPoint.y);
    const maxX = Math.max(el.startPoint.x, el.endPoint.x);
    const maxY = Math.max(el.startPoint.y, el.endPoint.y);
    return {
      x: minX,
      y: minY,
      width: Math.max(10, maxX - minX),
      height: Math.max(10, maxY - minY),
    };
  }
  return {
    x: el.x || 0,
    y: el.y || 0,
    width: Math.max(1, el.width || 1),
    height: Math.max(1, el.height || 1),
  };
}

export function rectsIntersect(a: RectBox, b: RectBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export class SpatialIndex {
  private readonly cellSize: number;
  private grid: Map<string, Set<string>> = new Map();
  private elementsById: Map<string, BoardElement> = new Map();
  private rectsById: Map<string, RectBox> = new Map();
  private lastRevision = -1;
  private lastSignature = "";
  private lastRebuildMs = 0;
  private lastQueryMs = 0;

  constructor(cellSize = 320) {
    this.cellSize = cellSize;
  }

  private cellKey(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private getCellsForRect(rect: RectBox): Array<{ cx: number; cy: number }> {
    const minCx = Math.floor(rect.x / this.cellSize);
    const minCy = Math.floor(rect.y / this.cellSize);
    const maxCx = Math.floor((rect.x + rect.width) / this.cellSize);
    const maxCy = Math.floor((rect.y + rect.height) / this.cellSize);
    const cells: Array<{ cx: number; cy: number }> = [];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        cells.push({ cx, cy });
      }
    }
    return cells;
  }

  private computeSignature(elements: BoardElement[]): string {
    if (elements.length === 0) return "0";
    let hash = elements.length;
    for (let i = 0; i < elements.length; i++) {
      const e = elements[i];
      hash = (hash * 31 + Math.round(e.x) + Math.round(e.y) * 7 + Math.round(e.width) * 13 + (e.revision || 0) * 17) | 0;
    }
    return `${elements.length}:${hash}`;
  }

  sync(elements: BoardElement[], revision = 0): void {
    const sig = this.computeSignature(elements);
    if (sig === this.lastSignature && revision === this.lastRevision) {
      return;
    }
    const t0 = performance.now();
    this.grid.clear();
    this.elementsById.clear();
    this.rectsById.clear();

    for (const el of elements) {
      if (!el || !el.id || el.hidden) continue;
      const rect = getElementRect(el);
      this.elementsById.set(el.id, el);
      this.rectsById.set(el.id, rect);
      const cells = this.getCellsForRect(rect);
      for (const { cx, cy } of cells) {
        const key = this.cellKey(cx, cy);
        let bucket = this.grid.get(key);
        if (!bucket) {
          bucket = new Set();
          this.grid.set(key, bucket);
        }
        bucket.add(el.id);
      }
    }

    this.lastRevision = revision;
    this.lastSignature = sig;
    this.lastRebuildMs = Number((performance.now() - t0).toFixed(3));
  }

  queryRegion(region: RectBox, excludeIds?: Set<string>): BoardElement[] {
    const t0 = performance.now();
    const candidateIds = new Set<string>();
    const cells = this.getCellsForRect(region);
    for (const { cx, cy } of cells) {
      const bucket = this.grid.get(this.cellKey(cx, cy));
      if (!bucket) continue;
      bucket.forEach((id) => {
        if (!excludeIds || !excludeIds.has(id)) {
          candidateIds.add(id);
        }
      });
    }

    const results: BoardElement[] = [];
    candidateIds.forEach((id) => {
      const rect = this.rectsById.get(id);
      const el = this.elementsById.get(id);
      if (rect && el && rectsIntersect(rect, region)) {
        results.push(el);
      }
    });

    this.lastQueryMs = Number((performance.now() - t0).toFixed(3));
    return results;
  }

  queryNearby(centerX: number, centerY: number, radius: number, excludeIds?: Set<string>): BoardElement[] {
    const region: RectBox = {
      x: centerX - radius,
      y: centerY - radius,
      width: radius * 2,
      height: radius * 2,
    };
    const candidates = this.queryRegion(region, excludeIds);
    return candidates.filter((el) => {
      const rect = this.rectsById.get(el.id);
      if (!rect) return false;
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      return Math.hypot(cx - centerX, cy - centerY) <= radius + Math.max(rect.width, rect.height) / 2;
    });
  }

  detectCollisions(rect: RectBox, excludeIds?: Set<string>): BoardElement[] {
    return this.queryRegion(rect, excludeIds).filter((el) => el.type !== "frame" && el.type !== "connector");
  }

  getRect(id: string): RectBox | undefined {
    return this.rectsById.get(id);
  }

  getStats(): SpatialIndexStats {
    return {
      indexedCount: this.elementsById.size,
      cellCount: this.grid.size,
      cellSize: this.cellSize,
      lastRebuildMs: this.lastRebuildMs,
      lastQueryMs: this.lastQueryMs,
      revision: this.lastRevision,
    };
  }
}

export const sharedSpatialIndex = new SpatialIndex(320);
