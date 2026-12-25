import { BoardElement, LineStyle, Point, VectorNode } from "../types";
import type { EdgeSide } from "./canvasMath";

export interface AlignmentGuide {
  axis: "x" | "y";
  position: number;
  start: number;
  end: number;
  label?: string;
}

export interface SnapCandidateResult {
  x: number;
  y: number;
  dx: number;
  dy: number;
  guides: AlignmentGuide[];
}

export interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Squared distance between two points. */
export function distSq(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/** Perpendicular distance from point `p` to line segment `ab`. */
export function pointToSegmentDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Evaluate a cubic Bézier curve at parameter `t ∈ [0, 1]`. */
export function evalCubicBezier(p0: Point, cp1: Point, cp2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  return {
    x: uu * u * p0.x + 3 * uu * t * cp1.x + 3 * u * tt * cp2.x + tt * t * p3.x,
    y: uu * u * p0.y + 3 * uu * t * cp1.y + 3 * u * tt * cp2.y + tt * t * p3.y,
  };
}

/** True when a freehand stroke polyline passes within `threshold` of `worldPos`. */
export function hitTestFreehandStroke(el: BoardElement, worldPos: Point, threshold: number): boolean {
  const pts = el.strokePoints || el.points || [];
  if (pts.length === 0) return false;
  const r = Math.max(threshold, (el.strokeWidth || 3) * 0.75 + 6);
  if (pts.length === 1) return Math.hypot(pts[0].x - worldPos.x, pts[0].y - worldPos.y) <= r;
  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentDist(worldPos, pts[i], pts[i + 1]) <= r) return true;
  }
  return false;
}

/**
 * True when a vectorPath stroke (line or cubic Bézier, open or closed) passes
 * within `threshold` of `worldPos`.
 */
export function hitTestVectorPath(el: BoardElement, worldPos: Point, threshold: number): boolean {
  const nodes = el.nodes;
  if (!nodes || nodes.length === 0) return false;
  const strokeW = el.vectorStyle?.strokeWidth || el.strokeWidth || 2;
  const r = Math.max(threshold, strokeW * 0.75 + 6);

  if (nodes.length === 1) return Math.hypot(nodes[0].x - worldPos.x, nodes[0].y - worldPos.y) <= r;

  const segCount = el.closed && nodes.length > 2 ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasCurves =
      (a.out && (a.out.x !== 0 || a.out.y !== 0)) ||
      (b.in && (b.in.x !== 0 || b.in.y !== 0));
    if (!hasCurves) {
      if (pointToSegmentDist(worldPos, a, b) <= r) return true;
    } else {
      const cp1 = { x: a.x + (a.out?.x || 0), y: a.y + (a.out?.y || 0) };
      const cp2 = { x: b.x + (b.in?.x || 0), y: b.y + (b.in?.y || 0) };
      let prev = { x: a.x, y: a.y };
      const steps = 16;
      for (let s = 1; s <= steps; s++) {
        const curr = evalCubicBezier(a, cp1, cp2, b, s / steps);
        if (pointToSegmentDist(worldPos, prev, curr) <= r) return true;
        prev = curr;
      }
    }
  }
  return false;
}

export interface ClosestSegmentHit {
  segIndex: number;
  t: number;
  point: Point;
  distance: number;
}

/**
 * Finds the closest segment (line or cubic Bézier) on a vectorPath within `maxDist`.
 * Used for node insertion hover preview and click-to-insert.
 */
export function findClosestVectorSegment(
  nodes: VectorNode[],
  closed: boolean,
  worldPos: Point,
  maxDist: number
): ClosestSegmentHit | null {
  if (!nodes || nodes.length < 2) return null;
  const segCount = closed && nodes.length > 2 ? nodes.length : nodes.length - 1;
  let best: ClosestSegmentHit | null = null;

  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const hasCurves =
      (a.out && (a.out.x !== 0 || a.out.y !== 0)) ||
      (b.in && (b.in.x !== 0 || b.in.y !== 0));

    if (!hasCurves) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;
      let t = ((worldPos.x - a.x) * dx + (worldPos.y - a.y) * dy) / lenSq;
      if (t < 0.06 || t > 0.94) continue;
      const pt = { x: a.x + dx * t, y: a.y + dy * t };
      const dist = Math.hypot(worldPos.x - pt.x, worldPos.y - pt.y);
      if (dist <= maxDist && (!best || dist < best.distance)) {
        best = { segIndex: i, t, point: pt, distance: dist };
      }
    } else {
      const cp1 = { x: a.x + (a.out?.x || 0), y: a.y + (a.out?.y || 0) };
      const cp2 = { x: b.x + (b.in?.x || 0), y: b.y + (b.in?.y || 0) };
      const steps = 24;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        if (t < 0.06 || t > 0.94) continue;
        const pt = evalCubicBezier(a, cp1, cp2, b, t);
        const dist = Math.hypot(worldPos.x - pt.x, worldPos.y - pt.y);
        if (dist <= maxDist && (!best || dist < best.distance)) {
          best = { segIndex: i, t, point: pt, distance: dist };
        }
      }
    }
  }
  return best;
}

/**
 * Exact de Casteljau subdivision: inserts a node on segment `segIndex` at `t`
 * without altering the geometric shape of straight or cubic Bézier curves.
 */
export function insertVectorNodeAt(
  nodes: VectorNode[],
  closed: boolean,
  segIndex: number,
  t: number
): { nodes: VectorNode[]; insertedIndex: number } {
  const n = nodes.length;
  if (n < 2) return { nodes, insertedIndex: 0 };
  const nextIndex = (segIndex + 1) % n;
  const p0 = nodes[segIndex];
  const p3 = nodes[nextIndex];
  const clampedT = Math.max(0.05, Math.min(0.95, t));

  const hasCurves =
    (p0.out && (p0.out.x !== 0 || p0.out.y !== 0)) ||
    (p3.in && (p3.in.x !== 0 || p3.in.y !== 0));

  const outNodes: VectorNode[] = nodes.map((nd) => ({
    ...nd,
    in: nd.in ? { ...nd.in } : { x: 0, y: 0 },
    out: nd.out ? { ...nd.out } : { x: 0, y: 0 },
  }));

  if (!hasCurves) {
    const newNode: VectorNode = {
      x: Math.round(p0.x + (p3.x - p0.x) * clampedT),
      y: Math.round(p0.y + (p3.y - p0.y) * clampedT),
      in: { x: 0, y: 0 },
      out: { x: 0, y: 0 },
      nodeType: "corner",
    };
    const insertAt = segIndex + 1;
    outNodes.splice(insertAt, 0, newNode);
    return { nodes: outNodes, insertedIndex: insertAt };
  }

  const lerp = (a: Point, b: Point, k: number): Point => ({
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
  });

  const c1 = { x: p0.x + (p0.out?.x || 0), y: p0.y + (p0.out?.y || 0) };
  const c2 = { x: p3.x + (p3.in?.x || 0), y: p3.y + (p3.in?.y || 0) };
  const p01 = lerp(p0, c1, clampedT);
  const p12 = lerp(c1, c2, clampedT);
  const p23 = lerp(c2, p3, clampedT);
  const p012 = lerp(p01, p12, clampedT);
  const p123 = lerp(p12, p23, clampedT);
  const mid = lerp(p012, p123, clampedT);

  outNodes[segIndex].out = {
    x: Math.round((p01.x - p0.x) * 10) / 10,
    y: Math.round((p01.y - p0.y) * 10) / 10,
  };
  outNodes[nextIndex].in = {
    x: Math.round((p23.x - p3.x) * 10) / 10,
    y: Math.round((p23.y - p3.y) * 10) / 10,
  };

  const newNode: VectorNode = {
    x: Math.round(mid.x * 10) / 10,
    y: Math.round(mid.y * 10) / 10,
    in: {
      x: Math.round((p012.x - mid.x) * 10) / 10,
      y: Math.round((p012.y - mid.y) * 10) / 10,
    },
    out: {
      x: Math.round((p123.x - mid.x) * 10) / 10,
      y: Math.round((p123.y - mid.y) * 10) / 10,
    },
    nodeType: "smooth",
  };

  const insertAt = closed && segIndex === n - 1 ? n : segIndex + 1;
  outNodes.splice(insertAt, 0, newNode);
  return { nodes: outNodes, insertedIndex: insertAt };
}

/** Snap a single world point to the grid when enabled. */
export function snapPointToGrid(p: Point, gridSize: number, enabled: boolean): Point {
  if (!enabled || gridSize <= 1) return p;
  return {
    x: Math.round(p.x / gridSize) * gridSize,
    y: Math.round(p.y / gridSize) * gridSize,
  };
}

/**
 * Compute grid + object edge/center snapping and visual alignment guides for a
 * moving bounding box. Screen-constant threshold keeps feel consistent across zooms.
 */
export function computeSnapResult(
  movingBox: BoxRect,
  others: BoardElement[],
  options: {
    snapEnabled: boolean;
    gridEnabled: boolean;
    guidesEnabled: boolean;
    gridSize: number;
    zoom: number;
  }
): SnapCandidateResult {
  if (!options.snapEnabled) {
    return { x: movingBox.x, y: movingBox.y, dx: 0, dy: 0, guides: [] };
  }

  const threshold = 6 / Math.max(0.1, options.zoom);
  let bestDx: number | null = null;
  let bestDistX = threshold + 1e-3;
  let guideX: AlignmentGuide | null = null;

  let bestDy: number | null = null;
  let bestDistY = threshold + 1e-3;
  let guideY: AlignmentGuide | null = null;

  const mLeft = movingBox.x;
  const mCenterX = movingBox.x + movingBox.width / 2;
  const mRight = movingBox.x + movingBox.width;
  const mTop = movingBox.y;
  const mCenterY = movingBox.y + movingBox.height / 2;
  const mBottom = movingBox.y + movingBox.height;

  const mXs = [mLeft, mCenterX, mRight];
  const mYs = [mTop, mCenterY, mBottom];

  // Object edge & center alignment snapping
  for (const el of others) {
    if (el.type === "connector" || el.type === "freehand" || el.type === "draw") continue;
    const oXs = [el.x, el.x + el.width / 2, el.x + el.width];
    const oYs = [el.y, el.y + el.height / 2, el.y + el.height];

    for (const mx of mXs) {
      for (const ox of oXs) {
        const d = Math.abs(ox - mx);
        if (d < bestDistX) {
          bestDistX = d;
          bestDx = ox - mx;
          guideX = {
            axis: "x",
            position: ox,
            start: Math.min(mTop, el.y) - 24,
            end: Math.max(mBottom, el.y + el.height) + 24,
          };
        }
      }
    }

    for (const my of mYs) {
      for (const oy of oYs) {
        const d = Math.abs(oy - my);
        if (d < bestDistY) {
          bestDistY = d;
          bestDy = oy - my;
          guideY = {
            axis: "y",
            position: oy,
            start: Math.min(mLeft, el.x) - 24,
            end: Math.max(mRight, el.x + el.width) + 24,
          };
        }
      }
    }
  }

  // Fallback to grid snap on any axis without an object guide
  const g = Math.max(4, options.gridSize || 28);
  if (bestDx === null && options.gridEnabled) {
    const snappedX = Math.round(movingBox.x / g) * g;
    const d = Math.abs(snappedX - movingBox.x);
    if (d <= threshold) bestDx = snappedX - movingBox.x;
  }
  if (bestDy === null && options.gridEnabled) {
    const snappedY = Math.round(movingBox.y / g) * g;
    const d = Math.abs(snappedY - movingBox.y);
    if (d <= threshold) bestDy = snappedY - movingBox.y;
  }

  const dx = bestDx ?? 0;
  const dy = bestDy ?? 0;
  const guides: AlignmentGuide[] = [];
  if (options.guidesEnabled) {
    if (guideX) guides.push(guideX);
    if (guideY) guides.push(guideY);
  }

  return {
    x: movingBox.x + dx,
    y: movingBox.y + dy,
    dx,
    dy,
    guides,
  };
}

/** Constrained box builder for shape, frame, text, and vector primitive drags. */
export function computeConstrainedBox(
  start: Point,
  current: Point,
  preserveAspect: boolean
): BoxRect {
  let dx = current.x - start.x;
  let dy = current.y - start.y;

  if (preserveAspect) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx >= 0 ? size : -size;
    dy = dy >= 0 ? size : -size;
  }

  const x = Math.min(start.x, start.x + dx);
  const y = Math.min(start.y, start.y + dy);
  const width = Math.abs(dx);
  const height = Math.abs(dy);
  return { x, y, width, height };
}

/**
 * Local-axis resize math for single rotated elements.
 * Keeps the opposite corner/edge anchored in world space so resizing feels
 * identical to Figma and Illustrator even at arbitrary angles.
 */
export function computeRotatedResize(
  initial: BoxRect,
  rotationDeg: number,
  handle: "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w",
  startWorld: Point,
  currentWorld: Point,
  lockAspect: boolean,
  minSize = 24
): BoxRect {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const wDx = currentWorld.x - startWorld.x;
  const wDy = currentWorld.y - startWorld.y;

  // World delta projected into element's local rotated frame
  const localDx = wDx * cos + wDy * sin;
  const localDy = -wDx * sin + wDy * cos;

  let newW = initial.width;
  let newH = initial.height;
  let localLeftShift = 0;
  let localTopShift = 0;

  if (handle.includes("e")) newW = Math.max(minSize, initial.width + localDx);
  if (handle.includes("s")) newH = Math.max(minSize, initial.height + localDy);
  if (handle.includes("w")) {
    const candidateW = initial.width - localDx;
    newW = Math.max(minSize, candidateW);
    localLeftShift = initial.width - newW;
  }
  if (handle.includes("n")) {
    const candidateH = initial.height - localDy;
    newH = Math.max(minSize, candidateH);
    localTopShift = initial.height - newH;
  }

  if (lockAspect && initial.width > 0 && initial.height > 0) {
    const aspect = initial.width / initial.height;
    const hasX = handle.includes("e") || handle.includes("w");
    const hasY = handle.includes("n") || handle.includes("s");
    const widthDriven =
      (hasX && !hasY) ||
      (hasX && hasY && Math.abs(newW - initial.width) / initial.width >= Math.abs(newH - initial.height) / initial.height);

    if (widthDriven) {
      const targetH = Math.max(minSize, newW / aspect);
      if (handle.includes("n")) localTopShift = initial.height - targetH;
      else if (!hasY) localTopShift = (initial.height - targetH) / 2;
      newH = targetH;
    } else {
      const targetW = Math.max(minSize, newH * aspect);
      if (handle.includes("w")) localLeftShift = initial.width - targetW;
      else if (!hasX) localLeftShift = (initial.width - targetW) / 2;
      newW = targetW;
    }
  }

  // Keep the opposite edge/corner stationary in world space
  const initCx = initial.x + initial.width / 2;
  const initCy = initial.y + initial.height / 2;
  const localCenterDeltaX = localLeftShift + newW / 2 - initial.width / 2;
  const localCenterDeltaY = localTopShift + newH / 2 - initial.height / 2;

  const newCx = initCx + localCenterDeltaX * cos - localCenterDeltaY * sin;
  const newCy = initCy + localCenterDeltaX * sin + localCenterDeltaY * cos;

  return {
    x: newCx - newW / 2,
    y: newCy - newH / 2,
    width: newW,
    height: newH,
  };
}

/** Perpendicular unit normal for a connector segment (used for curve bow offset). */
export function getConnectorNormal(start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return { x: 0, y: -1 };
  return { x: -dy / len, y: dx / len };
}

/** Compute the interactive midpoint handle location for a curved or elbow connector. */
export function getConnectorMidpointHandle(
  start: Point,
  end: Point,
  lineStyle: LineStyle,
  controlOffset: number | undefined,
  startSide?: EdgeSide,
  endSide?: EdgeSide
): { point: Point; kind: "curve" | "elbow" } | null {
  if (lineStyle === "straight") return null;
  const offset = controlOffset || 0;

  if (lineStyle === "orthogonal") {
    const midX = (start.x + end.x) / 2 + offset;
    const midY = (start.y + end.y) / 2;
    return { point: { x: midX, y: midY }, kind: "elbow" };
  }

  // Curved: approximate midpoint on cubic Bézier when t = 0.5 with applied offset
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const n = getConnectorNormal(start, end);
  let c1: Point;
  let c2: Point;
  if (!startSide && !endSide) {
    c1 = { x: start.x + dx * 0.5 + n.x * offset, y: start.y + n.y * offset };
    c2 = { x: start.x + dx * 0.5 + n.x * offset, y: end.y + n.y * offset };
  } else {
    const k = Math.min(160, Math.max(24, Math.hypot(dx, dy) * 0.45));
    const SIDE_N: Record<EdgeSide, Point> = {
      top: { x: 0, y: -1 },
      bottom: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
    };
    const sn = startSide ? SIDE_N[startSide] : Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
    const en = endSide ? SIDE_N[endSide] : Math.abs(dx) >= Math.abs(dy) ? { x: -(Math.sign(dx) || 1), y: 0 } : { x: 0, y: -(Math.sign(dy) || 1) };
    c1 = { x: start.x + sn.x * k + n.x * offset, y: start.y + sn.y * k + n.y * offset };
    c2 = { x: end.x + en.x * k + n.x * offset, y: end.y + en.y * k + n.y * offset };
  }
  const mid = evalCubicBezier(start, c1, c2, end, 0.5);
  return { point: mid, kind: "curve" };
}

/** Project a dragged world pointer back to a scalar `controlOffset`. */
export function computeControlOffsetFromDrag(
  start: Point,
  end: Point,
  dragPoint: Point,
  lineStyle: LineStyle,
  startSide?: EdgeSide,
  endSide?: EdgeSide
): number {
  if (lineStyle === "orthogonal") {
    return Math.round(dragPoint.x - (start.x + end.x) / 2);
  }
  // Curved: solve perpendicular offset so t=0.5 point shifts toward dragPoint.
  // Because B(0.5) shifts by 0.75 * offset along normal n, multiply projection by 4/3.
  const baseHandle = getConnectorMidpointHandle(start, end, "curved", 0, startSide, endSide);
  const baseMid = baseHandle ? baseHandle.point : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const n = getConnectorNormal(start, end);
  const proj = (dragPoint.x - baseMid.x) * n.x + (dragPoint.y - baseMid.y) * n.y;
  return Math.round((proj * 4) / 3);
}
