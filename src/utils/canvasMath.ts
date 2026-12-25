import { Point, BoardElement, AnchorPosition, Viewport } from "../types";

export function screenToWorld(screenX: number, screenY: number, viewport: Viewport): Point {
  return {
    x: (screenX - viewport.x) / viewport.zoom,
    y: (screenY - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(worldX: number, worldY: number, viewport: Viewport): Point {
  return {
    x: worldX * viewport.zoom + viewport.x,
    y: worldY * viewport.zoom + viewport.y,
  };
}

/** `offset` slides the point along the edge (x for top/bottom, y for left/right) so several
 *  connectors sharing an edge do not stack on one point. */
export function getAnchorPoint(element: BoardElement, anchor: AnchorPosition, offset = 0): Point {
  const { x, y, width, height, rotation } = element;
  let p: Point;
  switch (anchor) {
    case "top":
      p = { x: x + width / 2 + offset, y };
      break;
    case "bottom":
      p = { x: x + width / 2 + offset, y: y + height };
      break;
    case "left":
      p = { x, y: y + height / 2 + offset };
      break;
    case "right":
      p = { x: x + width, y: y + height / 2 + offset };
      break;
    case "center":
    default:
      p = { x: x + width / 2, y: y + height / 2 };
      break;
  }

  if (rotation && rotation !== 0 && anchor !== "center") {
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = p.x - cx;
    const dy = p.y - cy;
    return {
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    };
  }

  return p;
}

export function getNearestAnchor(
  element: BoardElement,
  point: Point
): { anchor: AnchorPosition; point: Point; distance: number } {
  const anchors: AnchorPosition[] = ["top", "bottom", "left", "right", "center"];
  let nearestAnchor = anchors[0];
  let minDistance = Infinity;
  let nearestPoint = getAnchorPoint(element, nearestAnchor);

  for (const anchor of anchors) {
    const p = getAnchorPoint(element, anchor);
    const dist = Math.hypot(p.x - point.x, p.y - point.y);
    if (dist < minDistance) {
      minDistance = dist;
      nearestAnchor = anchor;
      nearestPoint = p;
    }
  }

  return { anchor: nearestAnchor, point: nearestPoint, distance: minDistance };
}

export type EdgeSide = "top" | "bottom" | "left" | "right";

/** "Smart" anchors: auto, center (legacy default for new connectors) and unset all attach to the
 *  edge that faces the other end; explicit top/bottom/left/right stay fixed. */
export function isSmartAnchor(anchor: AnchorPosition | undefined): boolean {
  return !anchor || anchor === "auto" || anchor === "center";
}

/** Which edge a connector end leaves/enters on. */
export function resolveEndpointSide(element: BoardElement, anchor: AnchorPosition | undefined, toward: Point): EdgeSide {
  if (anchor === "top" || anchor === "bottom" || anchor === "left" || anchor === "right") return anchor;
  return resolveAutoAnchor(element, toward) as EdgeSide;
}

export interface EdgeSlot { index: number; count: number }

/** Offset along the edge for slot `index` of `count` connectors sharing that edge. */
export function slotOffset(element: BoardElement, side: EdgeSide, slot?: EdgeSlot): number {
  if (!slot || slot.count < 2) return 0;
  const edgeLen = side === "top" || side === "bottom" ? element.width : element.height;
  const step = Math.min(28, edgeLen / (slot.count + 1));
  return (slot.index - (slot.count - 1) / 2) * step;
}

/** Resolve a connector endpoint on the boundary of a bound element.
 *  Smart anchors pick the edge that faces `toward` (the connected element) and spread across the
 *  edge when `slot` says several connectors share it; explicit edges are used as stored. */
export function getConnectorEndpoint(element: BoardElement, anchor: AnchorPosition, toward: Point, slot?: EdgeSlot): Point {
  const side = resolveEndpointSide(element, anchor, toward);
  return getAnchorPoint(element, side, isSmartAnchor(anchor) ? slotOffset(element, side, slot) : 0);
}

/** Dominant-axis edge choice, normalised by the card's own half-size so wide cards prefer
 *  top/bottom and tall cards prefer left/right (centre-delta alone picks poorly for wide cards). */
export function resolveAutoAnchor(element: BoardElement, toward: Point): AnchorPosition {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  const nx = Math.abs(dx) / Math.max(1, element.width / 2);
  const ny = Math.abs(dy) / Math.max(1, element.height / 2);
  if (nx >= ny) {
    return dx >= 0 ? "right" : "left";
  }
  return dy >= 0 ? "bottom" : "top";
}

/** Center point of an element (used to resolve automatic attachments). */
export function getElementCenter(element: BoardElement): Point {
  return { x: element.x + element.width / 2, y: element.y + element.height / 2 };
}

/** UI-STD-001 Phase 3: resolve both endpoints of a connector against the current
 *  element map. "auto" anchors face the opposite bound element and update as
 *  elements move or resize; explicit anchors stay fixed. */
export function resolveConnectorEndpoints(
  element: BoardElement,
  elementsById: Map<string, BoardElement>,
  slots?: ConnectorSlots
): { startPoint: Point; endPoint: Point; startSide?: EdgeSide; endSide?: EdgeSide } {
  const startBinding = element.startBinding;
  const endBinding = element.endBinding;
  const boundStart = startBinding?.elementId ? elementsById.get(startBinding.elementId) : undefined;
  const boundEnd = endBinding?.elementId ? elementsById.get(endBinding.elementId) : undefined;
  let startPoint: Point = element.startPoint || { x: element.x, y: element.y };
  let endPoint: Point = element.endPoint || { x: element.x + element.width, y: element.y + element.height };
  let startSide: EdgeSide | undefined;
  let endSide: EdgeSide | undefined;
  if (boundStart) {
    const toward = boundEnd ? getElementCenter(boundEnd) : endPoint;
    startSide = resolveEndpointSide(boundStart, startBinding?.anchor, toward);
    startPoint = getConnectorEndpoint(boundStart, startBinding?.anchor || "auto", toward, slots?.start);
  }
  if (boundEnd) {
    const toward = boundStart ? getElementCenter(boundStart) : startPoint;
    endSide = resolveEndpointSide(boundEnd, endBinding?.anchor, toward);
    endPoint = getConnectorEndpoint(boundEnd, endBinding?.anchor || "auto", toward, slots?.end);
  }
  return { startPoint, endPoint, startSide, endSide };
}

/** UI-STD-001 Phase 4: obstacle for route computation. `connected` marks the two
 *  elements the connector attaches to — they are tested slightly shrunk so the
 *  attachment point on their edge does not self-block the route. */
export interface RouteObstacle {
  x: number;
  y: number;
  width: number;
  height: number;
  connected?: boolean;
}

/** Axis-aligned segment vs padded rect intersection test (grid paths are axis-aligned). */
function segHitsRect(a: Point, b: Point, r: RouteObstacle, pad: number): boolean {
  const x0 = r.x - pad;
  const x1 = r.x + r.width + pad;
  const y0 = r.y - pad;
  const y1 = r.y + r.height + pad;
  if (a.y === b.y) {
    if (a.y < y0 || a.y > y1) return false;
    return Math.max(Math.min(a.x, b.x), x0) <= Math.min(Math.max(a.x, b.x), x1);
  }
  if (a.x === b.x) {
    if (a.x < x0 || a.x > x1) return false;
    return Math.max(Math.min(a.y, b.y), y0) <= Math.min(Math.max(a.y, b.y), y1);
  }
  return true; // diagonal — conservatively blocked (grid paths never produce these)
}

function pathHitsObstacle(points: Point[], obstacles: RouteObstacle[], clearance: number): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    for (const o of obstacles) {
      if (segHitsRect(points[i], points[i + 1], o, o.connected ? -2 : clearance)) return true;
    }
  }
  return false;
}

function simplifyCollinear(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const collinear =
      (prev.x === curr.x && curr.x === next.x) || (prev.y === curr.y && curr.y === next.y);
    if (!collinear) out.push(curr);
  }
  out.push(points[points.length - 1]);
  return out;
}

/** UI-STD-001 Phase 4: obstacle-aware orthogonal routing.
 *  Returns waypoints [start, …turns, end], or null when no clear route exists
 *  (caller falls back to a direct path so the connector stays visible/editable).
 *  1) Try direct L/dogleg candidates that avoid all obstacles (with clearance).
 *  2) Otherwise A* over a coarse grid; blocked cells are inside obstacles.
 *  Connected elements are included as slightly-shrunk obstacles so routes never
 *  cross through them while their edge attachment points stay reachable. */
export function routeOrthogonalAvoid(
  start: Point,
  end: Point,
  obstacles: RouteObstacle[],
  clearance = 14
): Point[] | null {
  const directCandidates: Point[][] = [
    [start, { x: end.x, y: start.y }, end],
    [start, { x: start.x, y: end.y }, end],
    [
      start,
      { x: (start.x + end.x) / 2, y: start.y },
      { x: (start.x + end.x) / 2, y: end.y },
      end,
    ],
  ];
  for (const cand of directCandidates) {
    if (!pathHitsObstacle(cand, obstacles, clearance)) return simplifyCollinear(cand);
  }

  // ── Grid A* ─────────────────────────────────────────────────────────────
  let minX = Math.min(start.x, end.x);
  let maxX = Math.max(start.x, end.x);
  let minY = Math.min(start.y, end.y);
  let maxY = Math.max(start.y, end.y);
  for (const o of obstacles) {
    minX = Math.min(minX, o.x);
    maxX = Math.max(maxX, o.x + o.width);
    minY = Math.min(minY, o.y);
    maxY = Math.max(maxY, o.y + o.height);
  }
  let cell = 32;
  minX -= clearance + cell * 2;
  maxX += clearance + cell * 2;
  minY -= clearance + cell * 2;
  maxY += clearance + cell * 2;
  const MAX_CELLS = 110;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX / cell > MAX_CELLS || spanY / cell > MAX_CELLS) {
    cell = Math.max(spanX / MAX_CELLS, spanY / MAX_CELLS, 16);
  }
  const cols = Math.max(2, Math.ceil(spanX / cell) + 1);
  const rows = Math.max(2, Math.ceil(spanY / cell) + 1);
  const cx = (col: number) => minX + (col + 0.5) * cell;
  const cy = (row: number) => minY + (row + 0.5) * cell;
  const colOf = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - minX) / cell)));
  const rowOf = (y: number) => Math.max(0, Math.min(rows - 1, Math.floor((y - minY) / cell)));

  const blocked = (col: number, row: number): boolean => {
    // Block a cell if its whole square overlaps any padded obstacle, so segments
    // between adjacent free cells can never clip an obstacle.
    const x0 = cx(col) - cell / 2;
    const x1 = cx(col) + cell / 2;
    const y0 = cy(row) - cell / 2;
    const y1 = cy(row) + cell / 2;
    for (const o of obstacles) {
      const pad = o.connected ? -2 : clearance;
      const ox0 = o.x - pad;
      const ox1 = o.x + o.width + pad;
      const oy0 = o.y - pad;
      const oy1 = o.y + o.height + pad;
      if (x0 <= ox1 && x1 >= ox0 && y0 <= oy1 && y1 >= oy0) return true;
    }
    return false;
  };

  const startCol = colOf(start.x);
  const startRow = rowOf(start.y);
  const endCol = colOf(end.x);
  const endRow = rowOf(end.y);
  const key = (c: number, r: number) => r * cols + c;
  const isFree = (c: number, r: number) =>
    c >= 0 && c < cols && r >= 0 && r < rows &&
    ((c === startCol && r === startRow) || (c === endCol && r === endRow) || !blocked(c, r));

  // A* (4-directional, Manhattan heuristic)
  const open: { c: number; r: number; g: number; f: number }[] = [
    { c: startCol, r: startRow, g: 0, f: Math.abs(startCol - endCol) + Math.abs(startRow - endRow) },
  ];
  const gScore = new Map<number, number>([[key(startCol, startRow), 0]]);
  const cameFrom = new Map<number, number>();
  const closed = new Set<number>();
  let found = false;
  let guard = 0;
  while (open.length > 0 && guard++ < 20000) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bestIdx].f) bestIdx = i;
    const current = open.splice(bestIdx, 1)[0];
    const ck = key(current.c, current.r);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (current.c === endCol && current.r === endRow) {
      found = true;
      break;
    }
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dc, dr] of dirs) {
      const nc = current.c + dc;
      const nr = current.r + dr;
      if (!isFree(nc, nr)) continue;
      const nk = key(nc, nr);
      if (closed.has(nk)) continue;
      const tentative = current.g + 1;
      if (tentative < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, ck);
        gScore.set(nk, tentative);
        open.push({ c: nc, r: nr, g: tentative, f: tentative + Math.abs(nc - endCol) + Math.abs(nr - endRow) });
      }
    }
  }
  if (!found) return null;

  // Reconstruct cell path → world points
  const cells: Point[] = [];
  let cur = key(endCol, endRow);
  const startKey = key(startCol, startRow);
  let safety = 0;
  while (cur !== startKey && safety++ < 5000) {
    cells.unshift({ x: cx(cur % cols), y: cy(Math.floor(cur / cols)) });
    const prev = cameFrom.get(cur);
    if (prev === undefined) break;
    cur = prev;
  }

  // Connect start/end to the cell path with validated axis-aligned segments
  // (inserting a corner when the direct connection would be diagonal or blocked).
  const hitsAny = (a: Point, b: Point): boolean =>
    obstacles.some((o) => segHitsRect(a, b, o, o.connected ? -2 : clearance));
  const connect = (p: Point, q: Point): Point[] => {
    if (p.x === q.x || p.y === q.y) return hitsAny(p, q) ? [p, q] : [p, q];
    const cornerA = { x: p.x, y: q.y };
    const cornerB = { x: q.x, y: p.y };
    if (!hitsAny(p, cornerA) && !hitsAny(cornerA, q)) return [p, cornerA, q];
    if (!hitsAny(p, cornerB) && !hitsAny(cornerB, q)) return [p, cornerB, q];
    return [p, q]; // predictable fallback
  };

  let raw: Point[];
  if (cells.length === 0) {
    raw = connect(start, end);
  } else {
    raw = [
      ...connect(start, cells[0]),
      ...cells.slice(1),
      ...connect(cells[cells.length - 1], end).slice(1),
    ];
  }
  return simplifyCollinear(raw);
}

/** UI-STD-001 Phase 4: SVG path through orthogonal waypoints with rounded corners. */
export function roundedOrthogonalPath(points: Point[], radius = 8): string {
  if (points.length < 2) return "";
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dPrev = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const dNext = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, dPrev / 2, dNext / 2);
    if (r <= 0.5 || dPrev === 0 || dNext === 0) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const p1 = {
      x: curr.x + ((prev.x - curr.x) / dPrev) * r,
      y: curr.y + ((prev.y - curr.y) / dPrev) * r,
    };
    const p2 = {
      x: curr.x + ((next.x - curr.x) / dNext) * r,
      y: curr.y + ((next.y - curr.y) / dNext) * r,
    };
    d += ` L ${p1.x} ${p1.y} Q ${curr.x} ${curr.y} ${p2.x} ${p2.y}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}
export function getElementRenderBounds(
  element: BoardElement,
  resolveBoundPoint?: (element: BoardElement, side: "start" | "end") => Point | null
): { x: number; y: number; width: number; height: number } {
  if (element.type === "connector") {
    const start = resolveBoundPoint?.(element, "start") || element.startPoint || { x: element.x, y: element.y };
    const end = resolveBoundPoint?.(element, "end") || element.endPoint || { x: element.x + element.width, y: element.y + element.height };
    const padding = Math.max(12, element.strokeWidth || 2) + 8;
    return { x: Math.min(start.x, end.x) - padding, y: Math.min(start.y, end.y) - padding, width: Math.max(1, Math.abs(end.x - start.x) + padding * 2), height: Math.max(1, Math.abs(end.y - start.y) + padding * 2) };
  }
  const width = Math.max(1, element.width || 1);
  const height = Math.max(1, element.height || 1);
  const rotation = ((element.rotation || 0) * Math.PI) / 180;
  if (!rotation) return { x: element.x, y: element.y, width, height };
  const rotatedWidth = width * Math.abs(Math.cos(rotation)) + height * Math.abs(Math.sin(rotation));
  const rotatedHeight = width * Math.abs(Math.sin(rotation)) + height * Math.abs(Math.cos(rotation));
  return { x: element.x + width / 2 - rotatedWidth / 2, y: element.y + height / 2 - rotatedHeight / 2, width: rotatedWidth, height: rotatedHeight };
}

export interface ConnectorSlots { start?: EdgeSlot; end?: EdgeSlot }

/** For every connector with smart anchors, work out its position among the connectors that share
 *  the same card edge, so they fan out along the edge instead of piling onto one point. Ordered by
 *  where the far end sits, which keeps the fanned arrows from crossing each other. */
export function computeConnectorSlots(
  elements: BoardElement[],
  elementsById: Map<string, BoardElement>
): Map<string, ConnectorSlots> {
  type Use = { id: string; end: "start" | "end"; key: number };
  const groups = new Map<string, Use[]>();
  for (const c of elements) {
    if (c.type !== "connector") continue;
    const sb = c.startBinding?.elementId ? elementsById.get(c.startBinding.elementId) : undefined;
    const eb = c.endBinding?.elementId ? elementsById.get(c.endBinding.elementId) : undefined;
    const sCenter = sb ? getElementCenter(sb) : c.startPoint || { x: c.x, y: c.y };
    const eCenter = eb ? getElementCenter(eb) : c.endPoint || { x: c.x + c.width, y: c.y + c.height };
    const add = (el: BoardElement | undefined, anchor: AnchorPosition | undefined, toward: Point, which: "start" | "end") => {
      if (!el || !isSmartAnchor(anchor)) return;
      const side = resolveEndpointSide(el, anchor, toward);
      const key = side === "top" || side === "bottom" ? toward.x : toward.y;
      const gk = `${el.id}|${side}`;
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk)!.push({ id: c.id, end: which, key });
    };
    add(sb, c.startBinding?.anchor, eCenter, "start");
    add(eb, c.endBinding?.anchor, sCenter, "end");
  }
  const out = new Map<string, ConnectorSlots>();
  groups.forEach((uses) => {
    if (uses.length < 2) return;
    uses.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
    uses.forEach((u, index) => {
      const cur = out.get(u.id) || {};
      cur[u.end] = { index, count: uses.length };
      out.set(u.id, cur);
    });
  });
  return out;
}

const SIDE_NORMAL: Record<EdgeSide, Point> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** Bezier control points. With known sides each end leaves perpendicular to its card edge (so the
 *  arrowhead lands square on the edge); strength scales with distance and is capped, which avoids the
 *  huge S-bends of the old always-horizontal curve. */
export function getConnectorCurveControls(
  start: Point,
  end: Point,
  startSide?: EdgeSide,
  endSide?: EdgeSide,
  controlOffset = 0
): [Point, Point] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  if (!startSide && !endSide) {
    return [
      { x: start.x + dx * 0.5 + nx * controlOffset, y: start.y + ny * controlOffset },
      { x: start.x + dx * 0.5 + nx * controlOffset, y: end.y + ny * controlOffset },
    ];
  }
  const k = Math.min(160, Math.max(24, Math.hypot(dx, dy) * 0.45));
  const sn = startSide ? SIDE_NORMAL[startSide] : Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
  const en = endSide ? SIDE_NORMAL[endSide] : Math.abs(dx) >= Math.abs(dy) ? { x: -(Math.sign(dx) || 1), y: 0 } : { x: 0, y: -(Math.sign(dy) || 1) };
  return [
    { x: start.x + sn.x * k + nx * controlOffset, y: start.y + sn.y * k + ny * controlOffset },
    { x: end.x + en.x * k + nx * controlOffset, y: end.y + en.y * k + ny * controlOffset },
  ];
}

/** True when the smart curve passes through any of `obstacles` (used to switch a connector to the
 *  obstacle-avoiding router only when it actually needs to detour). */
export function curveHitsObstacles(
  start: Point,
  end: Point,
  startSide: EdgeSide | undefined,
  endSide: EdgeSide | undefined,
  obstacles: { x: number; y: number; width: number; height: number }[]
): boolean {
  const [c1, c2] = getConnectorCurveControls(start, end, startSide, endSide);
  const N = 24;
  for (let i = 1; i < N; i++) {
    const t = i / N;
    const u = 1 - t;
    const x = u * u * u * start.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * end.x;
    const y = u * u * u * start.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * end.y;
    for (const o of obstacles) {
      if (x > o.x + 6 && x < o.x + o.width - 6 && y > o.y + 6 && y < o.y + o.height - 6) return true;
    }
  }
  return false;
}

export function getConnectorPath(
  start: Point,
  end: Point,
  style: "straight" | "curved" | "orthogonal" = "curved",
  startSide?: EdgeSide,
  endSide?: EdgeSide,
  controlOffset?: number
): string {
  if (style === "straight") {
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }

  if (style === "orthogonal") {
    const midX = (start.x + end.x) / 2 + (controlOffset || 0);
    return `M ${start.x} ${start.y} L ${midX} ${start.y} L ${midX} ${end.y} L ${end.x} ${end.y}`;
  }

  // Curved (smooth Bezier) — edge-aware when the sides are known, shifted by optional controlOffset.
  const [c1, c2] = getConnectorCurveControls(start, end, startSide, endSide, controlOffset || 0);
  return `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`;
}

export function getSvgPathFromPoints(points: Point[]): string {
  if (!points || points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x} ${points[0].y}`;

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    path += ` Q ${points[i].x} ${points[i].y}, ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  path += ` L ${last.x} ${last.y}`;
  return path;
}

export function isElementInBox(
  el: BoardElement,
  box: { x: number; y: number; width: number; height: number }
): boolean {
  const boxRight = box.x + box.width;
  const boxBottom = box.y + box.height;
  const elRight = el.x + el.width;
  const elBottom = el.y + el.height;

  return (
    el.x < boxRight &&
    elRight > box.x &&
    el.y < boxBottom &&
    elBottom > box.y
  );
}

export function computeSelectionBounds(elements: BoardElement[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  elements.forEach((el) => {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  });

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function generateId(prefix = "el"): string {
  return prefix + "-" + Math.random().toString(36).substring(2, 9) + "-" + Date.now().toString(36);
}
