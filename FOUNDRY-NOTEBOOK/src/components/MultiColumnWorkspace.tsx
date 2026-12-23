import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  Lock,
  Unlock,
  Plus,
  Trash2,
} from "lucide-react";
import { createBlock, type Block, type BlockType, type WorkspaceColumn } from "@/lib/blocks";
import {
  EMPTY_ANCHOR_RECTS,
  type AnchorRectMap,
  type MeasuredRect,
  type WhiteboardData,
  type WhiteboardElement,
  type WhiteboardTool,
  type WorkspaceMode,
} from "@/lib/whiteboard";
import { type ReadingMode, type SavedHighlight } from "@/lib/reading";
import { type ActiveSpeechRange } from "@/lib/speechEngine";
import { DocumentColumnEditor } from "@/components/DocumentColumnEditor";
import { WorkspaceWhiteboardLayer } from "@/components/WorkspaceWhiteboardLayer";

export function MultiColumnWorkspace({
  columns,
  onChange,
  onAddColumn,
  onDeleteColumn,
  onDuplicateColumn,
  onToggleLockColumn,
  kbImageFileIds,
  workspaceMode,
  whiteboard,
  onCommitWhiteboardElements,
  activeTool,
  strokeColor,
  strokeWidth,
  selectedWbId,
  onSelectWbId,
  readingMode = "normal",
  highlights = [],
  activeSpeechRange = null,
  flashBlockId = null,
  activeColumnId = null,
  onSelectActiveColumn,
  onInspectHighlight,
  onDropHighlight,
}: {
  columns: WorkspaceColumn[];
  onChange: (nextColumns: WorkspaceColumn[]) => void;
  onAddColumn: () => void;
  onDeleteColumn: (id: string) => void;
  onDuplicateColumn: (id: string) => void;
  onToggleLockColumn: (id: string) => void;
  kbImageFileIds?: Set<string>;
  workspaceMode: WorkspaceMode;
  whiteboard: WhiteboardData;
  onCommitWhiteboardElements: (nextElements: WhiteboardElement[]) => void;
  activeTool: WhiteboardTool;
  strokeColor: string;
  strokeWidth: number;
  selectedWbId: string | null;
  onSelectWbId: (id: string | null) => void;
  readingMode?: ReadingMode;
  highlights?: SavedHighlight[];
  activeSpeechRange?: ActiveSpeechRange | null;
  flashBlockId?: string | null;
  activeColumnId?: string | null;
  onSelectActiveColumn?: (columnId: string) => void;
  onInspectHighlight?: (highlight: SavedHighlight, rect: DOMRect) => void;
  onDropHighlight?: (
    columnId: string,
    highlightId: string,
    targetBlockId: string | null,
    position: "above" | "below",
  ) => void;
}) {
  const [focusedColId, setFocusedColId] = useState<string | null>(null);
  const [anchorRects, setAnchorRects] = useState<AnchorRectMap>(EMPTY_ANCHOR_RECTS);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const measureAnchorRects = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const surface = surfaceRef.current;
      if (!surface) return;
      const sRect = surface.getBoundingClientRect();
      const nextCols: Record<string, MeasuredRect> = {};
      const nextBodies: Record<string, MeasuredRect> = {};
      const nextBlocks: Record<string, MeasuredRect> = {};

      const colEls = surface.querySelectorAll<HTMLElement>("[data-column-id]");
      for (const colEl of colEls) {
        const colId = colEl.dataset["columnId"];
        if (!colId) continue;
        const r = colEl.getBoundingClientRect();
        nextCols[colId] = {
          x: r.left - sRect.left,
          y: r.top - sRect.top,
          width: r.width,
          height: r.height,
          colId,
        };

        const bodyEl = colEl.querySelector<HTMLElement>("[data-column-scroll]");
        if (bodyEl) {
          const br = bodyEl.getBoundingClientRect();
          nextBodies[colId] = {
            x: br.left - sRect.left,
            y: br.top - sRect.top,
            width: br.width,
            height: br.height,
            colId,
          };
        }

        const blockEls = colEl.querySelectorAll<HTMLElement>("[data-block-id]");
        for (const blockEl of blockEls) {
          const blockId = blockEl.dataset["blockId"];
          if (!blockId) continue;
          const bRect = blockEl.getBoundingClientRect();
          nextBlocks[blockId] = {
            x: bRect.left - sRect.left,
            y: bRect.top - sRect.top,
            width: bRect.width,
            height: bRect.height,
            colId,
            blockId,
          };
        }
      }

      setAnchorRects({
        columns: nextCols,
        columnBodies: nextBodies,
        blocks: nextBlocks,
      });
    });
  }, []);

  useEffect(() => {
    measureAnchorRects();
  }, [columns, focusedColId, workspaceMode, measureAnchorRects]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measureAnchorRects();
    });
    ro.observe(surface);
    const colEls = surface.querySelectorAll<HTMLElement>("[data-column-id]");
    for (const el of colEls) ro.observe(el);

    const onColScroll = () => measureAnchorRects();
    surface.addEventListener("scroll", onColScroll, true);
    window.addEventListener("resize", onColScroll);

    return () => {
      ro.disconnect();
      surface.removeEventListener("scroll", onColScroll, true);
      window.removeEventListener("resize", onColScroll);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [columns, focusedColId, measureAnchorRects]);

  const startResize = (
    e: React.PointerEvent<HTMLDivElement>,
    leftColId: string,
    rightColId: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const leftCol = columns.find((c) => c.id === leftColId);
    const rightCol = columns.find((c) => c.id === rightColId);
    if (!leftCol || !rightCol) return;

    const startX = e.clientX;
    const startLeftW = leftCol.width;
    const startRightW = rightCol.width;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const nextLeft = Math.max(260, Math.min(800, startLeftW + dx));
      const nextRight = Math.max(260, Math.min(800, startRightW - dx));

      onChange(
        columns.map((c) => {
          if (c.id === leftColId) return { ...c, width: nextLeft };
          if (c.id === rightColId) return { ...c, width: nextRight };
          return c;
        }),
      );
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const moveColumnOrder = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= columns.length) return;
    const next = [...columns];
    const temp = next[index]!;
    next[index] = next[targetIdx]!;
    next[targetIdx] = temp;
    onChange(next);
  };

  const updateColumnTitle = (id: string, title: string) => {
    onChange(columns.map((c) => (c.id === id ? { ...c, title } : c)));
  };

  const handleMoveBlock = (
    blockId: string,
    fromColId: string,
    toColId: string,
    targetBlockId: string | null,
    position: "above" | "below",
  ) => {
    let movedBlock: Block | null = null;

    const stripped = columns.map((col) => {
      if (col.id === fromColId) {
        const nextBlocks: Block[] = [];
        for (const b of col.blocks) {
          if (b.id === blockId) {
            movedBlock = b;
          } else {
            nextBlocks.push(b);
          }
        }
        return { ...col, blocks: nextBlocks.length ? nextBlocks : [createPlaceholderText()] };
      }
      return col;
    });

    if (!movedBlock) return;
    const blockToInsert: Block = movedBlock;

    const finalized = stripped.map((col) => {
      if (col.id === toColId) {
        if (targetBlockId === null) {
          return { ...col, blocks: [...col.blocks, blockToInsert] };
        }
        const nextBlocks: Block[] = [];
        for (const b of col.blocks) {
          if (b.id === targetBlockId) {
            if (position === "above") {
              nextBlocks.push(blockToInsert, b);
            } else {
              nextBlocks.push(b, blockToInsert);
            }
          } else {
            nextBlocks.push(b);
          }
        }
        return { ...col, blocks: nextBlocks };
      }
      return col;
    });

    onChange(finalized);
  };

  const handleDropNewBlock = (
    columnId: string,
    blockType: BlockType,
    targetBlockId: string | null,
    position: "above" | "below",
  ) => {
    const newB = createBlock(blockType);
    const finalized = columns.map((col) => {
      if (col.id === columnId) {
        if (targetBlockId === null) {
          return { ...col, blocks: [...col.blocks, newB] };
        }
        const nextBlocks: Block[] = [];
        for (const b of col.blocks) {
          if (b.id === targetBlockId) {
            if (position === "above") {
              nextBlocks.push(newB, b);
            } else {
              nextBlocks.push(b, newB);
            }
          } else {
            nextBlocks.push(b);
          }
        }
        return { ...col, blocks: nextBlocks };
      }
      return col;
    });
    onChange(finalized);
  };

  const handleDropKbFile = (
    columnId: string,
    fileId: string,
    targetBlockId: string | null,
    position: "above" | "below",
  ) => {
    const isImg = kbImageFileIds?.has(fileId);
    const newB = createBlock("reference", {
      kbFileId: fileId,
      displayMode: isImg ? "preview" : "card",
    });
    const finalized = columns.map((col) => {
      if (col.id === columnId) {
        if (targetBlockId === null) {
          return { ...col, blocks: [...col.blocks, newB] };
        }
        const nextBlocks: Block[] = [];
        for (const b of col.blocks) {
          if (b.id === targetBlockId) {
            if (position === "above") {
              nextBlocks.push(newB, b);
            } else {
              nextBlocks.push(b, newB);
            }
          } else {
            nextBlocks.push(b);
          }
        }
        return { ...col, blocks: nextBlocks };
      }
      return col;
    });
    onChange(finalized);
  };

  const activeColumns = focusedColId ? columns.filter((c) => c.id === focusedColId) : columns;
  const isWhiteboardOnly = workspaceMode === "whiteboard";
  const isOverlayMode = workspaceMode === "overlay";

  return (
    <div
      ref={scrollRef}
      className={`relative flex h-full w-full bg-background ${
        isWhiteboardOnly ? "overflow-auto" : "overflow-x-auto overflow-y-hidden"
      }`}
    >
      {/* Unified Workspace Coordinate Surface (HTML Layer + Shared SVG Layer + Interaction Layer) */}
      <div
        ref={surfaceRef}
        className={`relative flex items-stretch gap-0 px-6 py-6 ${
          isWhiteboardOnly
            ? "min-h-[max(100%,860px)] min-w-[max(100%,1440px)] pr-40 pb-36"
            : "h-full min-h-full min-w-full w-max pr-28"
        }`}
      >
        {/* Dedicated OpenBoard subtle dot-grid backdrop when in Whiteboard mode */}
        {isWhiteboardOnly && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-45"
          >
            <defs>
              <pattern id="openboard-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle
                  cx="12"
                  cy="12"
                  r="1"
                  fill="currentColor"
                  className="text-muted-foreground/40"
                />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#openboard-dot-grid)" />
          </svg>
        )}

        {/* Layer 1: HTML Document Columns Layer */}
        <div
          className={`flex h-full min-w-max items-stretch gap-0 transition-opacity duration-150 ${
            isWhiteboardOnly
              ? "pointer-events-none opacity-0 select-none"
              : isOverlayMode
                ? "opacity-95"
                : "opacity-100"
          }`}
        >
          {activeColumns.map((col, idx) => {
            const globalIdx = columns.findIndex((c) => c.id === col.id);
            const isFocused = focusedColId === col.id;
            const isFocusReading = readingMode === "focus";
            const isSelectedColumn = activeColumnId === col.id;
            const colHighlights = highlights.filter((h) => h.columnId === col.id);

            return (
              <div key={col.id} className="flex h-full shrink-0">
                {/* Independent vertical document column */}
                <div
                  data-column-id={col.id}
                  onMouseDown={() => onSelectActiveColumn?.(col.id)}
                  style={{ width: `${col.width}px` }}
                  className={`flex h-full flex-col rounded-xl transition-[border-color,box-shadow] ${
                    isFocusReading
                      ? "border border-transparent bg-transparent shadow-none"
                      : `border bg-card/40 shadow-sm hover:border-ring/40 ${
                          isSelectedColumn ? "border-primary/45" : "border-border/70"
                        }`
                  } ${col.locked ? "bg-card/20 opacity-95" : ""}`}
                >
                  {/* Column Top Header bar */}
                  <div
                    className={`flex h-11 shrink-0 items-center justify-between rounded-t-xl px-3 transition-opacity ${
                      isFocusReading
                        ? "border-b border-border/30 bg-transparent opacity-70 hover:opacity-100"
                        : "border-b border-border/60 bg-secondary/30"
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                        #{globalIdx + 1}
                      </span>
                      <input
                        value={col.title}
                        disabled={col.locked || isFocusReading}
                        onChange={(e) => updateColumnTitle(col.id, e.target.value)}
                        placeholder="Column title..."
                        className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-foreground outline-none placeholder:text-muted-foreground/60"
                      />
                    </div>

                    {!isFocusReading && (
                      <div className="flex items-center gap-0.5 text-muted-foreground">
                        {globalIdx > 0 && !focusedColId && (
                          <button
                            type="button"
                            onClick={() => moveColumnOrder(globalIdx, -1)}
                            className="rounded p-1 hover:bg-accent hover:text-foreground"
                            title="Move left"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {globalIdx < columns.length - 1 && !focusedColId && (
                          <button
                            type="button"
                            onClick={() => moveColumnOrder(globalIdx, 1)}
                            className="rounded p-1 hover:bg-accent hover:text-foreground"
                            title="Move right"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDuplicateColumn(col.id)}
                          className="rounded p-1 hover:bg-accent hover:text-foreground"
                          title="Duplicate column"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLockColumn(col.id)}
                          className={`rounded p-1 hover:bg-accent ${
                            col.locked ? "text-primary" : "hover:text-foreground"
                          }`}
                          title={col.locked ? "Unlock column" : "Lock column"}
                        >
                          {col.locked ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setFocusedColId(isFocused ? null : col.id)}
                          className={`rounded p-1 hover:bg-accent ${
                            isFocused ? "bg-primary/20 text-primary" : "hover:text-foreground"
                          }`}
                          title={isFocused ? "Exit focus mode" : "Focus column"}
                        >
                          {isFocused ? (
                            <Minimize2 className="h-3.5 w-3.5" />
                          ) : (
                            <Maximize2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {columns.length > 1 && !focusedColId && (
                          <button
                            type="button"
                            onClick={() => onDeleteColumn(col.id)}
                            className="rounded p-1 hover:bg-accent hover:text-destructive"
                            title="Delete column"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Independent vertical scroll body */}
                  <div data-column-scroll={col.id} className="flex-1 overflow-y-auto px-4 py-3">
                    <DocumentColumnEditor
                      columnId={col.id}
                      blocks={col.blocks}
                      locked={col.locked}
                      readingMode={readingMode}
                      highlights={colHighlights}
                      activeSpeechRange={activeSpeechRange}
                      flashBlockId={flashBlockId}
                      onInspectHighlight={onInspectHighlight}
                      onChange={(nextBlocks) =>
                        onChange(
                          columns.map((c) => (c.id === col.id ? { ...c, blocks: nextBlocks } : c)),
                        )
                      }
                      onMoveBlock={handleMoveBlock}
                      onDropNewBlock={handleDropNewBlock}
                      onDropKbFile={handleDropKbFile}
                      onDropHighlight={onDropHighlight}
                    />
                  </div>
                </div>

                {/* Resizable vertical divider between columns */}
                {idx < activeColumns.length - 1 && !focusedColId && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    title="Drag to resize columns"
                    onPointerDown={(e) => startResize(e, col.id, activeColumns[idx + 1]!.id)}
                    className="group/div relative flex w-3 shrink-0 cursor-col-resize items-center justify-center select-none"
                  >
                    <div className="h-full w-px bg-border/80 transition-colors group-hover/div:w-1 group-hover/div:bg-primary" />
                  </div>
                )}
              </div>
            );
          })}

          {!focusedColId && readingMode !== "focus" && (
            <div className="flex items-start pl-4">
              <button
                type="button"
                onClick={onAddColumn}
                className="flex items-center gap-1.5 rounded-lg border border-dashed border-border/80 bg-card/20 px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:bg-accent/40 hover:text-foreground"
              >
                <Plus className="h-4 w-4" /> Add Column
              </button>
            </div>
          )}
        </div>

        {/* Layer 2 (Shared SVG Drawing Layer) & Layer 3 (Selection & Interaction Layer) */}
        <WorkspaceWhiteboardLayer
          mode={workspaceMode}
          whiteboard={whiteboard}
          onCommitElements={onCommitWhiteboardElements}
          activeTool={activeTool}
          strokeColor={strokeColor}
          strokeWidth={strokeWidth}
          selectedId={selectedWbId}
          onSelectId={onSelectWbId}
          anchorRects={anchorRects}
          surfaceRef={surfaceRef}
        />
      </div>
    </div>
  );
}

function createPlaceholderText(): Block {
  return {
    id: Math.random().toString(36).slice(2, 10),
    type: "text",
    text: "",
  };
}
