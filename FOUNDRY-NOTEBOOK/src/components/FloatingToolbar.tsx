import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  Circle,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Highlighter,
  Layers,
  Minus,
  MousePointer2,
  PanelRight,
  Pause,
  Pen,
  PenTool,
  Play,
  Plus,
  Redo2,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  SplitSquareVertical,
  Square,
  Square as StopIcon,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  WHITEBOARD_COLORS,
  WHITEBOARD_THICKNESSES,
  type WhiteboardTool,
  type WorkspaceMode,
} from "@/lib/whiteboard";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_STYLES,
  type HighlightCategory,
  type HighlightColorId,
  type ReadingMode,
} from "@/lib/reading";
import type { SpeechSnapshot } from "@/lib/speechEngine";

const SHAPE_TOOLS: { id: "rect" | "ellipse" | "line"; label: string; icon: typeof Square }[] = [
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Ellipse", icon: Circle },
  { id: "line", label: "Line", icon: Minus },
];

export function FloatingToolbar({
  blockCount,
  columnCount,
  bayOpen,
  onToggleBay,
  onAddColumn,
  onEqualizeWidths,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  aiOpen,
  onToggleAi,
  viewerOpen,
  onToggleViewer,
  workspaceMode,
  onChangeMode,
  activeTool,
  onChangeTool,
  strokeColor,
  onChangeColor,
  strokeWidth,
  onChangeStrokeWidth,
  drawingCount,
  showInNotebook,
  onToggleShowInNotebook,
  onClearWhiteboard,
  readingMode,
  onChangeReadingMode,
  activeHighlightColor,
  onChangeHighlightColor,
  activeHighlightCategoryId,
  onChangeHighlightCategory,
  categories,
  onCreateCategory,
  highlightCount,
  onOpenHighlightsLibrary,
  speechSnapshot,
  speechScope,
  onChangeSpeechScope,
  speechRate,
  onChangeSpeechRate,
  speechVolume,
  onChangeSpeechVolume,
  speechVoiceURI,
  onChangeSpeechVoice,
  onSpeechPlayPause,
  onSpeechStop,
  onSpeechPrev,
  onSpeechNext,
}: {
  blockCount: number;
  columnCount: number;
  bayOpen: boolean;
  onToggleBay: () => void;
  onAddColumn: () => void;
  onEqualizeWidths: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  aiOpen: boolean;
  onToggleAi: () => void;
  viewerOpen?: boolean;
  onToggleViewer?: () => void;
  workspaceMode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  activeTool: WhiteboardTool;
  onChangeTool: (tool: WhiteboardTool) => void;
  strokeColor: string;
  onChangeColor: (color: string) => void;
  strokeWidth: number;
  onChangeStrokeWidth: (width: number) => void;
  drawingCount: number;
  showInNotebook: boolean;
  onToggleShowInNotebook: () => void;
  onClearWhiteboard: () => void;
  readingMode: ReadingMode;
  onChangeReadingMode: (mode: ReadingMode) => void;
  activeHighlightColor: HighlightColorId;
  onChangeHighlightColor: (color: HighlightColorId) => void;
  activeHighlightCategoryId: string;
  onChangeHighlightCategory: (categoryId: string) => void;
  categories: HighlightCategory[];
  onCreateCategory: (label: string, color: HighlightColorId) => void;
  highlightCount: number;
  onOpenHighlightsLibrary: () => void;
  speechSnapshot: SpeechSnapshot;
  speechScope: "column" | "page" | "document";
  onChangeSpeechScope: (scope: "column" | "page" | "document") => void;
  speechRate: number;
  onChangeSpeechRate: (rate: number) => void;
  speechVolume: number;
  onChangeSpeechVolume: (volume: number) => void;
  speechVoiceURI: string;
  onChangeSpeechVoice: (uri: string) => void;
  onSpeechPlayPause: () => void;
  onSpeechStop: () => void;
  onSpeechPrev: () => void;
  onSpeechNext: () => void;
}) {
  const [shapesOpen, setShapesOpen] = useState(false);
  // Presentation only: publish how much bottom space this toolbar occupies so the floating
  // "Slate connected" badge (a body-level element) can sit above it instead of covering controls.
  const toolbarRootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = toolbarRootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const publish = () => {
      const inner = el.firstElementChild as HTMLElement | null;
      const r = (inner ?? el).getBoundingClientRect();
      root.style.setProperty("--su-toolbar-clear", `${Math.max(0, Math.round(window.innerHeight - r.top))}px`);
    };
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    window.addEventListener("resize", publish);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", publish);
      root.style.removeProperty("--su-toolbar-clear");
    };
  }, []);
  const [confirmClear, setConfirmClear] = useState(false);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState("");

  const isDrawingMode = workspaceMode === "whiteboard" || workspaceMode === "overlay";
  const showHighlightStrip = workspaceMode === "notebook" && readingMode === "highlight";
  const showSpeechStrip =
    workspaceMode === "notebook" &&
    (readingMode === "read-along" || speechSnapshot.status !== "idle");
  const activeShapeMeta = SHAPE_TOOLS.find((s) => s.id === activeTool);
  const ActiveShapeIcon = activeShapeMeta?.icon ?? Square;

  const modes: { id: WorkspaceMode; label: string; icon: typeof FileText; title: string }[] = [
    {
      id: "notebook",
      label: "Notebook",
      icon: FileText,
      title: "Normal HTML document editing",
    },
    {
      id: "whiteboard",
      label: "Whiteboard",
      icon: PenTool,
      title: "Dedicated OpenBoard drawing canvas",
    },
    {
      id: "overlay",
      label: "Overlay",
      icon: Layers,
      title: "Draw directly over notebook columns",
    },
  ];

  return (
    <div ref={toolbarRootRef} className="pointer-events-none absolute right-0 bottom-4 left-0 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full flex-col items-center text-xs text-popover-foreground sg-surface sg-layer-floating">
        {/* Contextual Highlight Controls Strip (Highlight Mode in Notebook) */}
        {showHighlightStrip && (
          <div
            data-highlight-strip="true"
            className="flex flex-wrap items-center justify-center gap-1.5 border-b border-border/70 px-3 py-1.5"
          >
            <span className="font-medium text-amber-300">Highlight Mode</span>
            <div className="mx-0.5 h-4 w-px bg-border" />

            <div className="flex items-center gap-1" role="group" aria-label="Highlight color">
              {HIGHLIGHT_COLORS.map((cid) => {
                const selected = activeHighlightColor === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onChangeHighlightColor(cid)}
                    aria-label={`Highlight color ${HIGHLIGHT_COLOR_STYLES[cid].label}`}
                    aria-pressed={selected}
                    title={HIGHLIGHT_COLOR_STYLES[cid].label}
                    className={`flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                      selected
                        ? "scale-110 ring-2 ring-primary ring-offset-1 ring-offset-popover"
                        : "hover:scale-105"
                    }`}
                  >
                    <span
                      style={{ backgroundColor: HIGHLIGHT_COLOR_STYLES[cid].swatch }}
                      className="h-3.5 w-3.5 rounded-full"
                    />
                  </button>
                );
              })}
            </div>

            <div className="mx-0.5 h-4 w-px bg-border" />

            <select
              value={activeHighlightCategoryId}
              onChange={(e) => {
                const id = e.target.value;
                onChangeHighlightCategory(id);
                const cat = categories.find((c) => c.id === id);
                if (cat) onChangeHighlightColor(cat.color);
              }}
              aria-label="Highlight category"
              className="rounded border border-border bg-background px-2 py-0.5 text-[11px] text-foreground outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            {addingCat ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newCatLabel.trim()) return;
                  onCreateCategory(newCatLabel.trim(), activeHighlightColor);
                  setNewCatLabel("");
                  setAddingCat(false);
                }}
                className="flex items-center gap-1"
              >
                <input
                  autoFocus
                  value={newCatLabel}
                  onChange={(e) => setNewCatLabel(e.target.value)}
                  placeholder="Category name..."
                  className="w-28 rounded border border-input bg-background px-2 py-0.5 text-[11px] text-foreground outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setAddingCat(false)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAddingCat(true)}
                className="flex items-center gap-0.5 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Create custom highlight category"
              >
                <Plus className="h-3 w-3" />
                <span>Category</span>
              </button>
            )}

            <div className="mx-0.5 h-4 w-px bg-border" />

            <button
              type="button"
              onClick={onOpenHighlightsLibrary}
              className="flex items-center gap-1 rounded bg-secondary/70 px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-accent tabular-nums"
              title="Open Highlights Library"
            >
              <span>Highlights ({highlightCount})</span>
            </button>
          </div>
        )}

        {/* Contextual Text-to-Speech Player Strip */}
        {showSpeechStrip && (
          <div
            data-speech-player="true"
            className="flex flex-wrap items-center justify-center gap-1.5 border-b border-border/70 px-3 py-1.5"
          >
            <button
              type="button"
              onClick={onSpeechPrev}
              disabled={speechSnapshot.units.length === 0}
              className="rounded p-1 text-foreground hover:bg-accent disabled:opacity-40"
              title="Previous paragraph"
              aria-label="Previous paragraph"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onSpeechPlayPause}
              className="flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90"
              title={
                speechSnapshot.status === "playing"
                  ? "Pause reading"
                  : speechSnapshot.status === "paused"
                    ? "Resume reading"
                    : "Play read-along"
              }
            >
              {speechSnapshot.status === "playing" ? (
                <>
                  <Pause className="h-3 w-3" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  <span>{speechSnapshot.status === "paused" ? "Resume" : "Play"}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onSpeechStop}
              disabled={speechSnapshot.status === "idle"}
              className="rounded p-1 text-foreground hover:bg-accent disabled:opacity-40"
              title="Stop reading"
              aria-label="Stop reading"
            >
              <StopIcon className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onSpeechNext}
              disabled={speechSnapshot.units.length === 0}
              className="rounded p-1 text-foreground hover:bg-accent disabled:opacity-40"
              title="Next paragraph"
              aria-label="Next paragraph"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-4 w-px bg-border" />

            <select
              value={speechScope}
              onChange={(e) => onChangeSpeechScope(e.target.value as typeof speechScope)}
              aria-label="Reading scope"
              className="rounded border border-border bg-background px-2 py-0.5 text-[11px] text-foreground outline-none"
            >
              <option value="column">Active Column</option>
              <option value="page">Entire Page</option>
              <option value="document">Open Document</option>
            </select>

            <select
              value={speechVoiceURI}
              onChange={(e) => onChangeSpeechVoice(e.target.value)}
              aria-label="Speech voice"
              className="max-w-[140px] rounded border border-border bg-background px-2 py-0.5 text-[11px] text-foreground outline-none"
            >
              <option value="">Default Voice</option>
              {speechSnapshot.voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>

            <select
              value={String(speechRate)}
              onChange={(e) => onChangeSpeechRate(Number(e.target.value))}
              aria-label="Reading speed"
              className="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-foreground outline-none tabular-nums"
            >
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => (
                <option key={r} value={String(r)}>
                  {r}x
                </option>
              ))}
            </select>

            <div
              className="flex items-center gap-1"
              title={`Volume ${Math.round(speechVolume * 100)}%`}
            >
              <button
                type="button"
                onClick={() => onChangeSpeechVolume(speechVolume === 0 ? 1 : 0)}
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={speechVolume === 0 ? "Unmute speech" : "Mute speech"}
              >
                {speechVolume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={speechVolume}
                onChange={(e) => onChangeSpeechVolume(Number(e.target.value))}
                aria-label="Speech volume"
                className="w-14 accent-primary"
              />
            </div>

            {speechSnapshot.units.length > 0 && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {speechSnapshot.currentIndex + 1}/{speechSnapshot.units.length}
              </span>
            )}

            {speechSnapshot.error && (
              <span className="text-[11px] text-amber-400">{speechSnapshot.error}</span>
            )}
          </div>
        )}

        {/* Contextual OpenBoard Drawing Controls Strip (integrated cleanly when Whiteboard or Overlay mode is active) */}
        {isDrawingMode && (
          <div className="relative flex flex-wrap items-center justify-center gap-1 border-b border-border/70 px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("select");
              }}
              aria-pressed={activeTool === "select"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "select"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Select & Move"
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Select</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("pen");
              }}
              aria-pressed={activeTool === "pen"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "pen"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Pen"
            >
              <Pen className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Pen</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("highlighter");
              }}
              aria-pressed={activeTool === "highlighter"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "highlighter"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Highlighter"
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Highlight</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("eraser");
              }}
              aria-pressed={activeTool === "eraser"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "eraser"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Eraser"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Eraser</span>
            </button>

            {/* Shapes selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShapesOpen((o) => !o)}
                aria-pressed={Boolean(activeShapeMeta)}
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                  activeShapeMeta
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
                title="Shapes (Rectangle, Ellipse, Line)"
              >
                <ActiveShapeIcon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{activeShapeMeta?.label ?? "Shapes"}</span>
                <ChevronDown className="h-3 w-3 opacity-75" />
              </button>

              {shapesOpen && (
                <div className="absolute bottom-full left-0 z-40 mb-2 flex items-center gap-1 rounded-lg border border-border bg-popover p-1 shadow-xl">
                  {SHAPE_TOOLS.map((shape) => {
                    const Icon = shape.icon;
                    const active = activeTool === shape.id;
                    return (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => {
                          onChangeTool(shape.id);
                          setShapesOpen(false);
                        }}
                        aria-pressed={active}
                        className={`flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-xs transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:bg-accent hover:text-foreground"
                        }`}
                        title={shape.label}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{shape.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("arrow");
              }}
              aria-pressed={activeTool === "arrow"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "arrow"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Arrow connector"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Arrow</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShapesOpen(false);
                onChangeTool("text");
              }}
              aria-pressed={activeTool === "text"}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                activeTool === "text"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Text annotation"
            >
              <Type className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Text</span>
            </button>

            <div className="mx-1 h-4 w-px bg-border" />

            {/* Stroke Color Swatches */}
            <div className="flex items-center gap-1 px-0.5" role="group" aria-label="Stroke color">
              {WHITEBOARD_COLORS.map((c) => {
                const selected = strokeColor === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => onChangeColor(c.value)}
                    aria-label={`Color ${c.label}`}
                    aria-pressed={selected}
                    title={c.label}
                    className={`flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                      selected
                        ? "scale-110 ring-2 ring-primary ring-offset-1 ring-offset-popover"
                        : "hover:scale-105"
                    }`}
                  >
                    <span
                      style={{ backgroundColor: c.value }}
                      className="h-3.5 w-3.5 rounded-full border border-white/20"
                    />
                  </button>
                );
              })}
            </div>

            <div className="mx-1 h-4 w-px bg-border" />

            {/* Stroke Thickness Presets */}
            <div
              className="flex items-center gap-0.5 px-0.5"
              role="group"
              aria-label="Stroke thickness"
            >
              {WHITEBOARD_THICKNESSES.map((w) => {
                const selected = strokeWidth === w;
                const dotPx = w === 2 ? 4 : w === 4 ? 6 : w === 7 ? 9 : 12;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeStrokeWidth(w)}
                    aria-label={`Thickness ${w}px`}
                    aria-pressed={selected}
                    title={`Thickness ${w}px`}
                    className={`flex h-6 w-6 items-center justify-center rounded transition-colors ${
                      selected
                        ? "bg-primary/25 text-primary ring-1 ring-primary/60"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    }`}
                  >
                    <span
                      style={{ width: `${dotPx}px`, height: `${dotPx}px` }}
                      className="rounded-full bg-current"
                    />
                  </button>
                );
              })}
            </div>

            {drawingCount > 0 && (
              <>
                <div className="mx-1 h-4 w-px bg-border" />
                {confirmClear ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClearWhiteboard();
                        setConfirmClear(false);
                      }}
                      className="whitespace-nowrap rounded bg-destructive px-2 py-0.5 text-[11px] font-medium text-destructive-foreground hover:opacity-90"
                    >
                      Clear all
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-destructive"
                    title="Clear board drawings"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* Primary Fixed Bottom Bar Row */}
        <div className="flex flex-wrap items-center justify-center gap-1 px-2.5 py-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={`rounded p-1.5 transition-colors ${
              canUndo
                ? "text-foreground hover:bg-accent"
                : "cursor-not-allowed text-muted-foreground/40"
            }`}
            title={isDrawingMode ? "Undo drawing" : "Undo"}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className={`rounded p-1.5 transition-colors ${
              canRedo
                ? "text-foreground hover:bg-accent"
                : "cursor-not-allowed text-muted-foreground/40"
            }`}
            title={isDrawingMode ? "Redo drawing" : "Redo"}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-border" />

          {/* Workspace Mode Switcher */}
          <div
            className="flex items-center gap-0.5 rounded-md bg-secondary/70 p-0.5"
            role="group"
            aria-label="Workspace mode"
          >
            {modes.map((m) => {
              const Icon = m.icon;
              const active = workspaceMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setShapesOpen(false);
                    setConfirmClear(false);
                    onChangeMode(m.id);
                  }}
                  aria-pressed={active}
                  title={m.title}
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {workspaceMode === "notebook" && drawingCount > 0 && (
            <button
              type="button"
              onClick={onToggleShowInNotebook}
              aria-pressed={showInNotebook}
              className={`rounded p-1.5 transition-colors ${
                showInNotebook
                  ? "text-primary hover:bg-accent"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title={
                showInNotebook
                  ? `Hide ${drawingCount} whiteboard annotations`
                  : `Show ${drawingCount} whiteboard annotations`
              }
            >
              {showInNotebook ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          <div className="mx-1 h-4 w-px bg-border" />

          <button
            type="button"
            onClick={onToggleAi}
            aria-pressed={aiOpen}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors ${
              aiOpen ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-accent"
            }`}
            title="Toggle AI Assistant"
          >
            <Sparkles
              className={`h-3.5 w-3.5 ${aiOpen ? "text-primary-foreground" : "text-primary"}`}
            />
            <span>AI Assistant</span>
          </button>

          {workspaceMode === "notebook" && (
            <>
              <div className="mx-1 h-4 w-px bg-border" />

              {/* Dedicated Highlight Mode Toggle Button */}
              <button
                type="button"
                onClick={() =>
                  onChangeReadingMode(readingMode === "highlight" ? "normal" : "highlight")
                }
                aria-pressed={readingMode === "highlight"}
                className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-medium transition-colors ${
                  readingMode === "highlight"
                    ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/50"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
                title="Highlight Mode — select text to highlight"
              >
                <Highlighter className="h-3.5 w-3.5" />
                <span>Highlight Mode</span>
              </button>

              {/* Reading Mode Quick Switcher */}
              <div
                className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5"
                role="group"
                aria-label="Reading modes"
              >
                <button
                  type="button"
                  onClick={() => onChangeReadingMode(readingMode === "focus" ? "normal" : "focus")}
                  aria-pressed={readingMode === "focus"}
                  title="Focus reading mode"
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                    readingMode === "focus"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <BookOpenCheck className="h-3 w-3" />
                  <span className="hidden xl:inline">Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeReadingMode(readingMode === "read-along" ? "normal" : "read-along")
                  }
                  aria-pressed={readingMode === "read-along"}
                  title="Read-along speech mode"
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                    readingMode === "read-along"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <Volume2 className="h-3 w-3" />
                  <span className="hidden xl:inline">Read-Along</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeReadingMode(readingMode === "research" ? "normal" : "research")
                  }
                  aria-pressed={readingMode === "research"}
                  title="Research mode"
                  className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                    readingMode === "research"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <Search className="h-3 w-3" />
                  <span className="hidden xl:inline">Research</span>
                </button>
              </div>
            </>
          )}

          {workspaceMode !== "whiteboard" && (
            <>
              <div className="mx-1 h-4 w-px bg-border" />

              <button
                type="button"
                onClick={onAddColumn}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                title="Add vertical column document"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Add Column</span>
              </button>

              <button
                type="button"
                onClick={onEqualizeWidths}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                title="Equalize column widths"
              >
                <SplitSquareVertical className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Equalize</span>
              </button>
            </>
          )}

          {onToggleViewer && (
            <button
              type="button"
              onClick={onToggleViewer}
              aria-pressed={Boolean(viewerOpen)}
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 transition-colors ${
                viewerOpen
                  ? "bg-primary/20 font-medium text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              title="Toggle Document Viewer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Viewer</span>
            </button>
          )}

          <div className="mx-1 h-4 w-px bg-border" />

          <span className="hidden shrink-0 items-center gap-1 whitespace-nowrap px-1.5 text-[11px] text-muted-foreground tabular-nums xl:flex">
            <FileText className="h-3 w-3" />
            {blockCount} blocks · {columnCount} cols
            {drawingCount > 0 ? ` · ${drawingCount} ink` : ""}
          </span>

          <button
            type="button"
            onClick={onToggleBay}
            aria-pressed={bayOpen}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1 font-medium transition-colors ${
              bayOpen ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-accent"
            }`}
            title="Toggle Component Bay"
          >
            <PanelRight className="h-3.5 w-3.5" />
            <span>Components</span>
          </button>
        </div>
      </div>
    </div>
  );
}
