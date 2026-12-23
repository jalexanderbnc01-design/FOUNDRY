export type WorkspaceMode = "notebook" | "whiteboard" | "overlay";

export type WhiteboardTool =
  "select" | "pen" | "highlighter" | "eraser" | "rect" | "ellipse" | "line" | "arrow" | "text";

export type WhiteboardPoint = {
  x: number;
  y: number;
};

export type WhiteboardAnchor = {
  colId: string;
  blockId?: string | undefined;
  /** Offset from the anchor element's top-left at capture time */
  offsetX: number;
  offsetY: number;
  /** Recorded workspace coordinates of the anchor top-left for delta/fallback */
  baseAnchorX: number;
  baseAnchorY: number;
};

export type StrokeElement = {
  id: string;
  kind: "pen" | "highlighter";
  points: WhiteboardPoint[];
  color: string;
  thickness: number;
  anchor?: WhiteboardAnchor | undefined;
};

export type ShapeElement = {
  id: string;
  kind: "rect" | "ellipse" | "line" | "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  thickness: number;
  startAnchor?: WhiteboardAnchor | undefined;
  endAnchor?: WhiteboardAnchor | undefined;
};

export type TextAnnotationElement = {
  id: string;
  kind: "text";
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  anchor?: WhiteboardAnchor | undefined;
};

export type WhiteboardElement = StrokeElement | ShapeElement | TextAnnotationElement;

export type WhiteboardData = {
  elements: WhiteboardElement[];
  showInNotebook: boolean;
};

export type MeasuredRect = {
  x: number;
  y: number;
  width: number;
  height: number;
  colId: string;
  blockId?: string | undefined;
};

export type AnchorRectMap = {
  columns: Record<string, MeasuredRect>;
  columnBodies: Record<string, MeasuredRect>;
  blocks: Record<string, MeasuredRect>;
};

export const EMPTY_ANCHOR_RECTS: AnchorRectMap = {
  columns: {},
  columnBodies: {},
  blocks: {},
};

export const WHITEBOARD_COLORS: { value: string; label: string }[] = [
  { value: "#f3f4f6", label: "Chalk" },
  { value: "#38bdf8", label: "Sky" },
  { value: "#4ade80", label: "Mint" },
  { value: "#facc15", label: "Amber" },
  { value: "#fb7185", label: "Rose" },
  { value: "#a78bfa", label: "Violet" },
];

export const WHITEBOARD_THICKNESSES = [2, 4, 7, 12] as const;

export function createEmptyWhiteboard(): WhiteboardData {
  return {
    elements: [],
    showInNotebook: true,
  };
}

export function createAnchorAtPoint(
  x: number,
  y: number,
  rects: AnchorRectMap,
): WhiteboardAnchor | undefined {
  // Prefer block-level anchor first so annotations follow individual blocks within columns
  for (const [blockId, bRect] of Object.entries(rects.blocks)) {
    if (
      x >= bRect.x - 16 &&
      x <= bRect.x + bRect.width + 16 &&
      y >= bRect.y - 12 &&
      y <= bRect.y + bRect.height + 12
    ) {
      return {
        colId: bRect.colId,
        blockId,
        offsetX: x - bRect.x,
        offsetY: y - bRect.y,
        baseAnchorX: bRect.x,
        baseAnchorY: bRect.y,
      };
    }
  }
  // Fallback to column-level anchor
  for (const [colId, cRect] of Object.entries(rects.columns)) {
    if (
      x >= cRect.x - 12 &&
      x <= cRect.x + cRect.width + 12 &&
      y >= cRect.y - 12 &&
      y <= cRect.y + cRect.height + 12
    ) {
      return {
        colId,
        offsetX: x - cRect.x,
        offsetY: y - cRect.y,
        baseAnchorX: cRect.x,
        baseAnchorY: cRect.y,
      };
    }
  }
  return undefined;
}

export function resolveAnchorDelta(
  anchor: WhiteboardAnchor | undefined,
  rects: AnchorRectMap,
): WhiteboardPoint {
  if (!anchor) return { x: 0, y: 0 };
  if (anchor.blockId && rects.blocks[anchor.blockId]) {
    const live = rects.blocks[anchor.blockId]!;
    return {
      x: live.x - anchor.baseAnchorX,
      y: live.y - anchor.baseAnchorY,
    };
  }
  if (rects.columns[anchor.colId]) {
    const live = rects.columns[anchor.colId]!;
    return {
      x: live.x - anchor.baseAnchorX,
      y: live.y - anchor.baseAnchorY,
    };
  }
  return { x: 0, y: 0 };
}

export function resolveAnchorPoint(
  rawX: number,
  rawY: number,
  anchor: WhiteboardAnchor | undefined,
  rects: AnchorRectMap,
): WhiteboardPoint {
  if (!anchor) return { x: rawX, y: rawY };
  if (anchor.blockId && rects.blocks[anchor.blockId]) {
    const live = rects.blocks[anchor.blockId]!;
    return {
      x: live.x + anchor.offsetX,
      y: live.y + anchor.offsetY,
    };
  }
  if (rects.columns[anchor.colId]) {
    const live = rects.columns[anchor.colId]!;
    return {
      x: live.x + anchor.offsetX,
      y: live.y + anchor.offsetY,
    };
  }
  return { x: rawX, y: rawY };
}

export function resolveElementGeometry(
  el: WhiteboardElement,
  rects: AnchorRectMap,
): WhiteboardElement {
  switch (el.kind) {
    case "pen":
    case "highlighter": {
      const d = resolveAnchorDelta(el.anchor, rects);
      if (d.x === 0 && d.y === 0) return el;
      return {
        ...el,
        points: el.points.map((pt) => ({ x: pt.x + d.x, y: pt.y + d.y })),
      };
    }
    case "text": {
      const p = resolveAnchorPoint(el.x, el.y, el.anchor, rects);
      if (p.x === el.x && p.y === el.y) return el;
      return { ...el, x: p.x, y: p.y };
    }
    case "line":
    case "arrow": {
      const p1 = resolveAnchorPoint(el.x1, el.y1, el.startAnchor, rects);
      const p2 = resolveAnchorPoint(el.x2, el.y2, el.endAnchor, rects);
      return { ...el, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case "rect":
    case "ellipse": {
      const d = resolveAnchorDelta(el.startAnchor, rects);
      if (d.x === 0 && d.y === 0) return el;
      return {
        ...el,
        x1: el.x1 + d.x,
        y1: el.y1 + d.y,
        x2: el.x2 + d.x,
        y2: el.y2 + d.y,
      };
    }
  }
}

export function pointsToSmoothSvgPath(points: WhiteboardPoint[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0]!;
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.1).toFixed(1)} ${(p.y + 0.1).toFixed(1)}`;
  }
  let d = `M ${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = (curr.x + next.x) / 2;
    const midY = (curr.y + next.y) / 2;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function getElementBounds(el: WhiteboardElement, rects: AnchorRectMap): Bounds {
  const resolved = resolveElementGeometry(el, rects);
  switch (resolved.kind) {
    case "pen":
    case "highlighter": {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of resolved.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      const pad = Math.max(6, resolved.thickness);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
    case "text": {
      const lines = resolved.text.split("\n");
      const maxLen = Math.max(4, ...lines.map((l) => l.length));
      const width = Math.max(56, maxLen * (resolved.fontSize * 0.58) + 12);
      const height = Math.max(24, lines.length * (resolved.fontSize * 1.35) + 6);
      return {
        minX: resolved.x - 4,
        minY: resolved.y - resolved.fontSize - 2,
        maxX: resolved.x + width,
        maxY: resolved.y - resolved.fontSize + height,
      };
    }
    case "rect":
    case "ellipse":
    case "line":
    case "arrow": {
      const minX = Math.min(resolved.x1, resolved.x2);
      const maxX = Math.max(resolved.x1, resolved.x2);
      const minY = Math.min(resolved.y1, resolved.y2);
      const maxY = Math.max(resolved.y1, resolved.y2);
      const pad = Math.max(6, resolved.thickness);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
  }
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitTestElement(
  el: WhiteboardElement,
  px: number,
  py: number,
  rects: AnchorRectMap,
  tolerance = 10,
): boolean {
  const resolved = resolveElementGeometry(el, rects);
  switch (resolved.kind) {
    case "pen":
    case "highlighter": {
      const hitDist = Math.max(tolerance, resolved.thickness * 0.8 + 4);
      const pts = resolved.points;
      if (pts.length === 1) {
        return Math.hypot(px - pts[0]!.x, py - pts[0]!.y) <= hitDist;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        if (
          distPointToSegment(px, py, pts[i]!.x, pts[i]!.y, pts[i + 1]!.x, pts[i + 1]!.y) <= hitDist
        ) {
          return true;
        }
      }
      return false;
    }
    case "text": {
      const b = getElementBounds(el, rects);
      return px >= b.minX - 4 && px <= b.maxX + 4 && py >= b.minY - 4 && py <= b.maxY + 4;
    }
    case "line":
    case "arrow": {
      const hitDist = Math.max(tolerance, resolved.thickness + 6);
      return (
        distPointToSegment(px, py, resolved.x1, resolved.y1, resolved.x2, resolved.y2) <= hitDist
      );
    }
    case "rect":
    case "ellipse": {
      const minX = Math.min(resolved.x1, resolved.x2);
      const maxX = Math.max(resolved.x1, resolved.x2);
      const minY = Math.min(resolved.y1, resolved.y2);
      const maxY = Math.max(resolved.y1, resolved.y2);
      return (
        px >= minX - tolerance &&
        px <= maxX + tolerance &&
        py >= minY - tolerance &&
        py <= maxY + tolerance
      );
    }
  }
}

export function moveElementBy(
  el: WhiteboardElement,
  dx: number,
  dy: number,
  rects: AnchorRectMap,
): WhiteboardElement {
  const resolved = resolveElementGeometry(el, rects);
  switch (resolved.kind) {
    case "pen":
    case "highlighter": {
      const movedPoints = resolved.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy }));
      const first = movedPoints[0];
      return {
        ...resolved,
        points: movedPoints,
        anchor: first ? createAnchorAtPoint(first.x, first.y, rects) : undefined,
      };
    }
    case "text": {
      const nx = resolved.x + dx;
      const ny = resolved.y + dy;
      return {
        ...resolved,
        x: nx,
        y: ny,
        anchor: createAnchorAtPoint(nx, ny, rects),
      };
    }
    case "rect":
    case "ellipse":
    case "line":
    case "arrow": {
      const nx1 = resolved.x1 + dx;
      const ny1 = resolved.y1 + dy;
      const nx2 = resolved.x2 + dx;
      const ny2 = resolved.y2 + dy;
      return {
        ...resolved,
        x1: nx1,
        y1: ny1,
        x2: nx2,
        y2: ny2,
        startAnchor: createAnchorAtPoint(nx1, ny1, rects),
        endAnchor:
          resolved.kind === "line" || resolved.kind === "arrow"
            ? createAnchorAtPoint(nx2, ny2, rects)
            : undefined,
      };
    }
  }
}
