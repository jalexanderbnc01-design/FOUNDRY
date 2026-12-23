import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Trash2 } from "lucide-react";
import { newId } from "@/lib/blocks";
import {
  createAnchorAtPoint,
  getElementBounds,
  hitTestElement,
  moveElementBy,
  pointsToSmoothSvgPath,
  resolveElementGeometry,
  type AnchorRectMap,
  type ShapeElement,
  type StrokeElement,
  type TextAnnotationElement,
  type WhiteboardData,
  type WhiteboardElement,
  type WhiteboardPoint,
  type WhiteboardTool,
  type WorkspaceMode,
} from "@/lib/whiteboard";

type DraftStroke = {
  kind: "pen" | "highlighter";
  points: WhiteboardPoint[];
  color: string;
  thickness: number;
};

type DraftShape = {
  kind: "rect" | "ellipse" | "line" | "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  thickness: number;
};

type TextEditorState = {
  editingId?: string | undefined;
  x: number;
  y: number;
  value: string;
  color: string;
  fontSize: number;
};

type DragSelectState =
  | {
      kind: "move";
      id: string;
      startX: number;
      startY: number;
      dx: number;
      dy: number;
    }
  | {
      kind: "endpoint";
      id: string;
      handle: "start" | "end";
      x: number;
      y: number;
    };

function renderArrowGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
): { shaftEndX: number; shaftEndY: number; headPoints: string } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) {
    return { shaftEndX: x2, shaftEndY: y2, headPoints: "" };
  }
  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(len * 0.65, Math.max(11, thickness * 3.1));
  const spread = 0.44;
  const p1x = x2 - headLen * Math.cos(angle - spread);
  const p1y = y2 - headLen * Math.sin(angle - spread);
  const p2x = x2 - headLen * Math.cos(angle + spread);
  const p2y = y2 - headLen * Math.sin(angle + spread);
  const shaftEndX = x2 - headLen * 0.72 * Math.cos(angle);
  const shaftEndY = y2 - headLen * 0.72 * Math.sin(angle);
  return {
    shaftEndX,
    shaftEndY,
    headPoints: `${x2.toFixed(1)},${y2.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`,
  };
}

function SvgElementRenderer({ el }: { el: WhiteboardElement }) {
  if (el.kind === "pen" || el.kind === "highlighter") {
    const isHighlighter = el.kind === "highlighter";
    const strokeWidth = isHighlighter ? Math.max(12, el.thickness * 3) : el.thickness;
    return (
      <path
        d={pointsToSmoothSvgPath(el.points)}
        fill="none"
        stroke={el.color}
        strokeWidth={strokeWidth}
        strokeOpacity={isHighlighter ? 0.36 : 0.96}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  if (el.kind === "text") {
    const lines = el.text.split("\n");
    return (
      <text
        x={el.x}
        y={el.y}
        fill={el.color}
        fontSize={el.fontSize}
        fontWeight={500}
        fontFamily="ui-sans-serif, -apple-system, Segoe UI, Helvetica, Arial, sans-serif"
      >
        {lines.map((line, i) => (
          <tspan key={i} x={el.x} dy={i === 0 ? 0 : el.fontSize * 1.35}>
            {line || " "}
          </tspan>
        ))}
      </text>
    );
  }

  if (el.kind === "rect") {
    const x = Math.min(el.x1, el.x2);
    const y = Math.min(el.y1, el.y2);
    const width = Math.max(1, Math.abs(el.x2 - el.x1));
    const height = Math.max(1, Math.abs(el.y2 - el.y1));
    return (
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={4}
        fill={el.color}
        fillOpacity={0.06}
        stroke={el.color}
        strokeWidth={el.thickness}
      />
    );
  }

  if (el.kind === "ellipse") {
    const cx = (el.x1 + el.x2) / 2;
    const cy = (el.y1 + el.y2) / 2;
    const rx = Math.max(1, Math.abs(el.x2 - el.x1) / 2);
    const ry = Math.max(1, Math.abs(el.y2 - el.y1) / 2);
    return (
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={el.color}
        fillOpacity={0.06}
        stroke={el.color}
        strokeWidth={el.thickness}
      />
    );
  }

  if (el.kind === "line") {
    return (
      <line
        x1={el.x1}
        y1={el.y1}
        x2={el.x2}
        y2={el.y2}
        stroke={el.color}
        strokeWidth={el.thickness}
        strokeLinecap="round"
      />
    );
  }

  if (el.kind === "arrow") {
    const { shaftEndX, shaftEndY, headPoints } = renderArrowGeometry(
      el.x1,
      el.y1,
      el.x2,
      el.y2,
      el.thickness,
    );
    return (
      <g>
        <line
          x1={el.x1}
          y1={el.y1}
          x2={shaftEndX}
          y2={shaftEndY}
          stroke={el.color}
          strokeWidth={el.thickness}
          strokeLinecap="round"
        />
        {headPoints && <polygon points={headPoints} fill={el.color} />}
      </g>
    );
  }

  return null;
}

export function WorkspaceWhiteboardLayer({
  mode,
  whiteboard,
  onCommitElements,
  activeTool,
  strokeColor,
  strokeWidth,
  selectedId,
  onSelectId,
  anchorRects,
  surfaceRef,
}: {
  mode: WorkspaceMode;
  whiteboard: WhiteboardData;
  onCommitElements: (nextElements: WhiteboardElement[]) => void;
  activeTool: WhiteboardTool;
  strokeColor: string;
  strokeWidth: number;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  anchorRects: AnchorRectMap;
  surfaceRef: RefObject<HTMLDivElement | null>;
}) {
  const [draftStroke, setDraftStroke] = useState<DraftStroke | null>(null);
  const [draftShape, setDraftShape] = useState<DraftShape | null>(null);
  const [textEditor, setTextEditor] = useState<TextEditorState | null>(null);
  const [dragSelect, setDragSelect] = useState<DragSelectState | null>(null);
  const [erasingIds, setErasingIds] = useState<Set<string>>(() => new Set());
  const draftStrokeRef = useRef<DraftStroke | null>(null);
  const draftShapeRef = useRef<DraftShape | null>(null);
  const dragSelectRef = useRef<DragSelectState | null>(null);
  const isErasingRef = useRef(false);
  const erasingSetRef = useRef<Set<string>>(new Set());
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const isInteractive = mode === "whiteboard" || mode === "overlay";
  const showDrawings = isInteractive || whiteboard.showInNotebook;

  // Focus text editor when opened
  useEffect(() => {
    if (textEditor && textAreaRef.current) {
      textAreaRef.current.focus();
    }
  }, [textEditor]);

  // Clear selection/draft state when switching back to notebook editing
  useEffect(() => {
    if (!isInteractive) {
      draftStrokeRef.current = null;
      draftShapeRef.current = null;
      dragSelectRef.current = null;
      setDraftStroke(null);
      setDraftShape(null);
      setTextEditor(null);
      setDragSelect(null);
      setErasingIds(new Set());
      onSelectId(null);
    }
  }, [isInteractive, onSelectId]);

  // Delete selected element on Delete / Backspace when in interactive mode
  useEffect(() => {
    if (!isInteractive || !selectedId || textEditor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        onCommitElements(whiteboard.elements.filter((el) => el.id !== selectedId));
        onSelectId(null);
      } else if (e.key === "Escape") {
        onSelectId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isInteractive, selectedId, textEditor, whiteboard.elements, onCommitElements, onSelectId]);

  const toCanvasPoint = (clientX: number, clientY: number): WhiteboardPoint => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  // Resolve all elements against live column/block anchors + any active drag preview
  const resolvedElements = useMemo(() => {
    return whiteboard.elements
      .filter((el) => !erasingIds.has(el.id))
      .map((el): WhiteboardElement => {
        const base = resolveElementGeometry(el, anchorRects);
        if (dragSelect && dragSelect.id === el.id) {
          if (dragSelect.kind === "move") {
            switch (base.kind) {
              case "pen":
              case "highlighter":
                return {
                  ...base,
                  points: base.points.map((pt) => ({
                    x: pt.x + dragSelect.dx,
                    y: pt.y + dragSelect.dy,
                  })),
                };
              case "text":
                return { ...base, x: base.x + dragSelect.dx, y: base.y + dragSelect.dy };
              case "rect":
              case "ellipse":
              case "line":
              case "arrow":
                return {
                  ...base,
                  x1: base.x1 + dragSelect.dx,
                  y1: base.y1 + dragSelect.dy,
                  x2: base.x2 + dragSelect.dx,
                  y2: base.y2 + dragSelect.dy,
                };
            }
          }
          if (dragSelect.kind === "endpoint" && (base.kind === "line" || base.kind === "arrow")) {
            return dragSelect.handle === "start"
              ? { ...base, x1: dragSelect.x, y1: dragSelect.y }
              : { ...base, x2: dragSelect.x, y2: dragSelect.y };
          }
        }
        return base;
      });
  }, [whiteboard.elements, anchorRects, dragSelect, erasingIds]);

  const selectedResolved = useMemo(
    () => (selectedId ? (resolvedElements.find((e) => e.id === selectedId) ?? null) : null),
    [resolvedElements, selectedId],
  );

  const selectedBounds = useMemo(() => {
    if (!selectedResolved) return null;
    switch (selectedResolved.kind) {
      case "pen":
      case "highlighter": {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const pt of selectedResolved.points) {
          if (pt.x < minX) minX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y > maxY) maxY = pt.y;
        }
        const pad = Math.max(8, selectedResolved.thickness);
        return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
      }
      case "text":
        return getElementBounds(selectedResolved, anchorRects);
      case "rect":
      case "ellipse":
      case "line":
      case "arrow": {
        const pad = Math.max(8, selectedResolved.thickness);
        return {
          minX: Math.min(selectedResolved.x1, selectedResolved.x2) - pad,
          minY: Math.min(selectedResolved.y1, selectedResolved.y2) - pad,
          maxX: Math.max(selectedResolved.x1, selectedResolved.x2) + pad,
          maxY: Math.max(selectedResolved.y1, selectedResolved.y2) + pad,
        };
      }
    }
  }, [selectedResolved, anchorRects]);

  const commitTextEditor = () => {
    if (!textEditor) return;
    const trimmed = textEditor.value.trim();
    if (!trimmed) {
      setTextEditor(null);
      return;
    }
    if (textEditor.editingId) {
      onCommitElements(
        whiteboard.elements.map((el) =>
          el.id === textEditor.editingId && el.kind === "text" ? { ...el, text: trimmed } : el,
        ),
      );
      onSelectId(textEditor.editingId);
    } else {
      const anchor = createAnchorAtPoint(textEditor.x, textEditor.y, anchorRects);
      const nextText: TextAnnotationElement = {
        id: newId(),
        kind: "text",
        x: textEditor.x,
        y: textEditor.y,
        text: trimmed,
        color: textEditor.color,
        fontSize: textEditor.fontSize,
        anchor,
      };
      onCommitElements([...whiteboard.elements, nextText]);
      onSelectId(nextText.id);
    }
    setTextEditor(null);
  };

  const eraseAt = (px: number, py: number) => {
    for (let i = whiteboard.elements.length - 1; i >= 0; i--) {
      const el = whiteboard.elements[i]!;
      if (erasingSetRef.current.has(el.id)) continue;
      if (hitTestElement(el, px, py, anchorRects, 14)) {
        erasingSetRef.current.add(el.id);
        setErasingIds(new Set(erasingSetRef.current));
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive || e.button !== 0) return;
    if (textEditor) {
      commitTextEditor();
      return;
    }

    const pt = toCanvasPoint(e.clientX, e.clientY);

    if (activeTool === "text") {
      e.preventDefault();
      e.stopPropagation();
      setTextEditor({
        x: pt.x,
        y: pt.y + 14,
        value: "",
        color: strokeColor,
        fontSize: Math.max(14, 12 + strokeWidth),
      });
      return;
    }

    if (activeTool === "eraser") {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      isErasingRef.current = true;
      erasingSetRef.current = new Set();
      eraseAt(pt.x, pt.y);
      return;
    }

    if (activeTool === "select") {
      e.preventDefault();
      e.stopPropagation();
      // Check endpoint handle hit if a line/arrow is currently selected
      if (
        selectedResolved &&
        (selectedResolved.kind === "line" || selectedResolved.kind === "arrow")
      ) {
        if (Math.hypot(pt.x - selectedResolved.x1, pt.y - selectedResolved.y1) <= 12) {
          e.currentTarget.setPointerCapture(e.pointerId);
          const nextDrag: DragSelectState = {
            kind: "endpoint",
            id: selectedResolved.id,
            handle: "start",
            x: selectedResolved.x1,
            y: selectedResolved.y1,
          };
          dragSelectRef.current = nextDrag;
          setDragSelect(nextDrag);
          return;
        }
        if (Math.hypot(pt.x - selectedResolved.x2, pt.y - selectedResolved.y2) <= 12) {
          e.currentTarget.setPointerCapture(e.pointerId);
          const nextDrag: DragSelectState = {
            kind: "endpoint",
            id: selectedResolved.id,
            handle: "end",
            x: selectedResolved.x2,
            y: selectedResolved.y2,
          };
          dragSelectRef.current = nextDrag;
          setDragSelect(nextDrag);
          return;
        }
      }

      // Hit-test topmost element
      let hitEl: WhiteboardElement | null = null;
      for (let i = whiteboard.elements.length - 1; i >= 0; i--) {
        const el = whiteboard.elements[i]!;
        if (hitTestElement(el, pt.x, pt.y, anchorRects, 11)) {
          hitEl = el;
          break;
        }
      }

      if (hitEl) {
        onSelectId(hitEl.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        const nextDrag: DragSelectState = {
          kind: "move",
          id: hitEl.id,
          startX: pt.x,
          startY: pt.y,
          dx: 0,
          dy: 0,
        };
        dragSelectRef.current = nextDrag;
        setDragSelect(nextDrag);
      } else {
        onSelectId(null);
      }
      return;
    }

    if (activeTool === "pen" || activeTool === "highlighter") {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onSelectId(null);
      const nextStroke: DraftStroke = {
        kind: activeTool,
        points: [pt],
        color: strokeColor,
        thickness: strokeWidth,
      };
      draftStrokeRef.current = nextStroke;
      setDraftStroke(nextStroke);
      return;
    }

    if (
      activeTool === "rect" ||
      activeTool === "ellipse" ||
      activeTool === "line" ||
      activeTool === "arrow"
    ) {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onSelectId(null);
      const nextShape: DraftShape = {
        kind: activeTool,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color: strokeColor,
        thickness: strokeWidth,
      };
      draftShapeRef.current = nextShape;
      setDraftShape(nextShape);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    const pt = toCanvasPoint(e.clientX, e.clientY);

    if (isErasingRef.current && activeTool === "eraser") {
      eraseAt(pt.x, pt.y);
      return;
    }

    const activeDrag = dragSelectRef.current;
    if (activeDrag) {
      const updated: DragSelectState =
        activeDrag.kind === "move"
          ? {
              ...activeDrag,
              dx: pt.x - activeDrag.startX,
              dy: pt.y - activeDrag.startY,
            }
          : { ...activeDrag, x: pt.x, y: pt.y };
      dragSelectRef.current = updated;
      setDragSelect(updated);
      return;
    }

    const activeStroke = draftStrokeRef.current;
    if (activeStroke) {
      const last = activeStroke.points[activeStroke.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
        const updated: DraftStroke = {
          ...activeStroke,
          points: [...activeStroke.points, pt],
        };
        draftStrokeRef.current = updated;
        setDraftStroke(updated);
      }
      return;
    }

    const activeShape = draftShapeRef.current;
    if (activeShape) {
      const updated: DraftShape = { ...activeShape, x2: pt.x, y2: pt.y };
      draftShapeRef.current = updated;
      setDraftShape(updated);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (isErasingRef.current) {
      isErasingRef.current = false;
      if (erasingSetRef.current.size > 0) {
        const deleted = erasingSetRef.current;
        onCommitElements(whiteboard.elements.filter((el) => !deleted.has(el.id)));
        if (selectedId && deleted.has(selectedId)) {
          onSelectId(null);
        }
      }
      erasingSetRef.current = new Set();
      setErasingIds(new Set());
      return;
    }

    const activeDrag = dragSelectRef.current;
    if (activeDrag) {
      if (
        activeDrag.kind === "move" &&
        (Math.abs(activeDrag.dx) > 1 || Math.abs(activeDrag.dy) > 1)
      ) {
        onCommitElements(
          whiteboard.elements.map((el) =>
            el.id === activeDrag.id
              ? moveElementBy(el, activeDrag.dx, activeDrag.dy, anchorRects)
              : el,
          ),
        );
      } else if (activeDrag.kind === "endpoint") {
        onCommitElements(
          whiteboard.elements.map((el) => {
            if (el.id !== activeDrag.id || (el.kind !== "line" && el.kind !== "arrow")) return el;
            const resolved = resolveElementGeometry(el, anchorRects) as ShapeElement;
            const newAnchor = createAnchorAtPoint(activeDrag.x, activeDrag.y, anchorRects);
            if (activeDrag.handle === "start") {
              return {
                ...resolved,
                x1: activeDrag.x,
                y1: activeDrag.y,
                startAnchor: newAnchor,
              };
            }
            return {
              ...resolved,
              x2: activeDrag.x,
              y2: activeDrag.y,
              endAnchor: newAnchor,
            };
          }),
        );
      }
      dragSelectRef.current = null;
      setDragSelect(null);
      return;
    }

    const activeStroke = draftStrokeRef.current;
    if (activeStroke) {
      const firstPt = activeStroke.points[0];
      if (firstPt) {
        const anchor = createAnchorAtPoint(firstPt.x, firstPt.y, anchorRects);
        const newEl: StrokeElement = {
          id: newId(),
          kind: activeStroke.kind,
          points: activeStroke.points,
          color: activeStroke.color,
          thickness: activeStroke.thickness,
          anchor,
        };
        onCommitElements([...whiteboard.elements, newEl]);
      }
      draftStrokeRef.current = null;
      setDraftStroke(null);
      return;
    }

    const activeShape = draftShapeRef.current;
    if (activeShape) {
      const dist = Math.hypot(activeShape.x2 - activeShape.x1, activeShape.y2 - activeShape.y1);
      if (dist >= 5) {
        const startAnchor = createAnchorAtPoint(activeShape.x1, activeShape.y1, anchorRects);
        const endAnchor =
          activeShape.kind === "line" || activeShape.kind === "arrow"
            ? createAnchorAtPoint(activeShape.x2, activeShape.y2, anchorRects)
            : undefined;
        const newEl: ShapeElement = {
          id: newId(),
          kind: activeShape.kind,
          x1: activeShape.x1,
          y1: activeShape.y1,
          x2: activeShape.x2,
          y2: activeShape.y2,
          color: activeShape.color,
          thickness: activeShape.thickness,
          startAnchor,
          endAnchor,
        };
        onCommitElements([...whiteboard.elements, newEl]);
      }
      draftShapeRef.current = null;
      setDraftShape(null);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isInteractive || activeTool !== "select") return;
    const pt = toCanvasPoint(e.clientX, e.clientY);
    for (let i = whiteboard.elements.length - 1; i >= 0; i--) {
      const el = whiteboard.elements[i]!;
      if (el.kind === "text" && hitTestElement(el, pt.x, pt.y, anchorRects, 8)) {
        const resolved = resolveElementGeometry(el, anchorRects) as TextAnnotationElement;
        setTextEditor({
          editingId: el.id,
          x: resolved.x,
          y: resolved.y,
          value: resolved.text,
          color: resolved.color,
          fontSize: resolved.fontSize,
        });
        return;
      }
    }
  };

  // Allow wheel scrolling of underlying column vertical bodies when drawing in Overlay mode
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (mode !== "overlay" || !surfaceRef.current) return;
    if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const scrollContainers =
      surfaceRef.current.querySelectorAll<HTMLElement>("[data-column-scroll]");
    for (const container of scrollContainers) {
      const rect = container.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const maxScroll = container.scrollHeight - container.clientHeight;
        if (maxScroll > 0) {
          container.scrollTop += e.deltaY;
        }
        break;
      }
    }
  };

  const cursorClass = !isInteractive
    ? "pointer-events-none"
    : activeTool === "select"
      ? dragSelect
        ? "cursor-grabbing"
        : "cursor-default"
      : activeTool === "text"
        ? "cursor-text"
        : activeTool === "eraser"
          ? "cursor-cell"
          : "cursor-crosshair";

  return (
    <>
      {/* Layer 2: Continuous Shared SVG Drawing Layer */}
      {showDrawings && (
        <svg
          aria-hidden="true"
          data-whiteboard-svg="true"
          className={`pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible ${
            mode === "notebook" ? "opacity-85" : "opacity-100"
          }`}
        >
          {resolvedElements.map((el) => (
            <SvgElementRenderer key={el.id} el={el} />
          ))}

          {draftStroke && (
            <SvgElementRenderer
              el={{
                id: "__draft-stroke__",
                kind: draftStroke.kind,
                points: draftStroke.points,
                color: draftStroke.color,
                thickness: draftStroke.thickness,
              }}
            />
          )}

          {draftShape && (
            <SvgElementRenderer
              el={{
                id: "__draft-shape__",
                kind: draftShape.kind,
                x1: draftShape.x1,
                y1: draftShape.y1,
                x2: draftShape.x2,
                y2: draftShape.y2,
                color: draftShape.color,
                thickness: draftShape.thickness,
              }}
            />
          )}
        </svg>
      )}

      {/* Layer 3: Selection & Interaction Layer */}
      <div
        data-whiteboard-interaction="true"
        data-wb-mode={mode}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        className={`absolute inset-0 z-20 ${
          isInteractive ? "pointer-events-auto touch-none" : "pointer-events-none"
        } ${cursorClass}`}
      >
        {/* Selection bounding box + quick delete + arrow/line endpoint handles */}
        {isInteractive && selectedResolved && selectedBounds && !textEditor && (
          <div
            style={{
              left: `${selectedBounds.minX}px`,
              top: `${selectedBounds.minY}px`,
              width: `${Math.max(20, selectedBounds.maxX - selectedBounds.minX)}px`,
              height: `${Math.max(20, selectedBounds.maxY - selectedBounds.minY)}px`,
            }}
            className="pointer-events-none absolute rounded border border-dashed border-sky-400/90 bg-sky-400/5"
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onCommitElements(whiteboard.elements.filter((el) => el.id !== selectedResolved.id));
                onSelectId(null);
              }}
              className="pointer-events-auto absolute -top-7 right-0 flex items-center gap-1 rounded border border-border bg-popover px-1.5 py-0.5 text-[11px] font-medium text-destructive shadow-md hover:bg-accent"
              title="Delete selected annotation"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          </div>
        )}

        {isInteractive &&
          selectedResolved &&
          (selectedResolved.kind === "line" || selectedResolved.kind === "arrow") && (
            <>
              <div
                style={{
                  left: `${selectedResolved.x1 - 5}px`,
                  top: `${selectedResolved.y1 - 5}px`,
                }}
                className="pointer-events-none absolute h-2.5 w-2.5 rounded-full border border-sky-400 bg-background shadow"
              />
              <div
                style={{
                  left: `${selectedResolved.x2 - 5}px`,
                  top: `${selectedResolved.y2 - 5}px`,
                }}
                className="pointer-events-none absolute h-2.5 w-2.5 rounded-full border border-sky-400 bg-background shadow"
              />
            </>
          )}

        {/* Inline text annotation composer */}
        {isInteractive && textEditor && (
          <div
            style={{
              left: `${textEditor.x}px`,
              top: `${Math.max(8, textEditor.y - textEditor.fontSize - 6)}px`,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-30 min-w-44 rounded-md border border-primary/70 bg-popover/95 p-1.5 shadow-xl backdrop-blur"
          >
            <textarea
              ref={textAreaRef}
              value={textEditor.value}
              onChange={(e) => setTextEditor({ ...textEditor, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  commitTextEditor();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setTextEditor(null);
                }
              }}
              onBlur={commitTextEditor}
              rows={2}
              placeholder="Type annotation..."
              style={{ color: textEditor.color, fontSize: `${textEditor.fontSize}px` }}
              className="w-56 resize bg-transparent font-medium leading-snug outline-none placeholder:text-muted-foreground/60"
            />
            <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>Enter to place</span>
              <span>Esc to cancel</span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
