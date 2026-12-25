import React, { useState, useEffect, useCallback } from "react";
import {
  ToolType,
  ShapeType,
  EditorRailMode,
  BrushType,
  BooleanOperation,
  SelectionMode,
  ArrowHeadStyle,
  StickyStyle,
  StickySizePreset,
  FontFamilyPreset,
  LineStyle,
} from "../types";
import {
  MousePointer,
  MousePointerClick,
  BoxSelect,
  Hand,
  StickyNote,
  Square,
  Type,
  Heading,
  ArrowUpRight,
  PenTool,
  Layout,
  Sparkles,
  Circle,
  Diamond,
  Triangle,
  Hexagon,
  Star,
  Cloud,
  Database,
  Check,
  Code2,
  Wand2,
  Paintbrush,
  Compass,
  MessageSquare,
  Pipette,
  Pen,
  Pencil,
  Highlighter,
  Eraser,
  Combine,
  Scissors,
  Layers,
  Split,
  Minus,
  Zap,
  Smile,
  Terminal,
  ChevronRight,
  Spline,
  CornerDownRight,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "lucide-react";

import { CANVAS_SUPPORTED_APPS } from "../services/canvas/ApplicationObjectManager";
import {
  EARTH_STICKY_COLORS,
  EARTH_BRUSH_COLORS,
  EARTH_VECTOR_COLORS,
} from "../theme";
import { ToolbarFlyout } from "./ToolbarFlyout";

type FlyoutId =
  | "select"
  | "sticky"
  | "shape"
  | "connector"
  | "text"
  | "reactions"
  | "apps"
  | "draw"
  | "vector";

interface ToolbarProps {
  railMode?: EditorRailMode;
  setRailMode?: (mode: EditorRailMode) => void;
  activeTool: ToolType;
  setActiveTool: (tool: ToolType) => void;

  // Selection mode (UI-06)
  selectionMode?: SelectionMode;
  setSelectionMode?: (mode: SelectionMode) => void;

  // Shape tool options
  selectedShapeType: ShapeType;
  setSelectedShapeType: (shape: ShapeType) => void;

  // Sticky note tool options (UI-06)
  selectedStickyColor: string;
  setSelectedStickyColor: (color: string) => void;
  selectedStickySize?: StickySizePreset;
  setSelectedStickySize?: (size: StickySizePreset) => void;
  selectedStickyStyle?: StickyStyle;
  setSelectedStickyStyle?: (style: StickyStyle) => void;

  // Lines & connectors tool options (UI-06)
  selectedConnectorLineStyle?: LineStyle;
  setSelectedConnectorLineStyle?: (style: LineStyle) => void;
  selectedConnectorStrokeStyle?: "solid" | "dashed" | "dotted";
  setSelectedConnectorStrokeStyle?: (style: "solid" | "dashed" | "dotted") => void;
  selectedConnectorStrokeWidth?: number;
  setSelectedConnectorStrokeWidth?: (width: number) => void;
  selectedConnectorArrowStart?: boolean;
  setSelectedConnectorArrowStart?: (val: boolean) => void;
  selectedConnectorArrowEnd?: boolean;
  setSelectedConnectorArrowEnd?: (val: boolean) => void;
  selectedConnectorArrowHead?: ArrowHeadStyle;
  setSelectedConnectorArrowHead?: (head: ArrowHeadStyle) => void;
  selectedConnectorColor?: string;
  setSelectedConnectorColor?: (color: string) => void;

  // Text tool options (UI-06)
  selectedTextRole?: "body" | "heading";
  setSelectedTextRole?: (role: "body" | "heading") => void;
  selectedTextFontFamily?: FontFamilyPreset;
  setSelectedTextFontFamily?: (family: FontFamilyPreset) => void;
  selectedTextFontSize?: number;
  setSelectedTextFontSize?: (size: number) => void;
  selectedTextBold?: boolean;
  setSelectedTextBold?: (val: boolean) => void;
  selectedTextItalic?: boolean;
  setSelectedTextItalic?: (val: boolean) => void;
  selectedTextUnderline?: boolean;
  setSelectedTextUnderline?: (val: boolean) => void;
  selectedTextAlign?: "left" | "center" | "right";
  setSelectedTextAlign?: (align: "left" | "center" | "right") => void;
  selectedTextColor?: string;
  setSelectedTextColor?: (color: string) => void;

  onOpenTemplates: () => void;
  onOpenHtmlUpload?: () => void;
  /** Embed an interactive application card (appId) at the viewport centre */
  onInsertApplicationCard?: (appId: string) => void;
  onOpenAiAssistant?: () => void;
  onOpenHistory?: () => void;
  onOpenComments?: () => void;
  unresolvedCommentsCount?: number;
  onSendReactionBurst?: (emoji: string) => void;

  // Drawing mode properties
  brush?: BrushType;
  setBrush?: (brush: BrushType) => void;
  brushSize?: number;
  setBrushSize?: (size: number) => void;
  brushOpacity?: number;
  setBrushOpacity?: (opacity: number) => void;
  brushSmooth?: number;
  setBrushSmooth?: (smooth: number) => void;
  brushColor?: string;
  setBrushColor?: (color: string) => void;
  brushPressure?: boolean;
  setBrushPressure?: (val: boolean | ((prev: boolean) => boolean)) => void;
  brushStabilize?: boolean;
  setBrushStabilize?: (val: boolean | ((prev: boolean) => boolean)) => void;

  // Vector mode properties
  vectorFillColor?: string | null;
  setVectorFillColor?: (color: string | null) => void;
  vectorStrokeColor?: string;
  setVectorStrokeColor?: (color: string) => void;
  vectorStrokeWidth?: number;
  setVectorStrokeWidth?: (width: number) => void;
  vectorStrokeCap?: "round" | "butt" | "square";
  setVectorStrokeCap?: (cap: "round" | "butt" | "square") => void;
  vectorStrokeJoin?: "round" | "miter" | "bevel";
  setVectorStrokeJoin?: (join: "round" | "miter" | "bevel") => void;
  onBooleanOp?: (op: BooleanOperation) => void;
  onConvertToPath?: () => void;
  canConvertToPath?: boolean;
  canPerformBoolean?: boolean;

  onToggleDrawingToolbar?: () => void;
  onToggleVectorToolbar?: () => void;
  showDrawingToolbar?: boolean;
  showVectorToolbar?: boolean;

  /** UI-STD-001: System Console toolbar toggle (opens/collapses the existing console) */
  onToggleSystemConsole?: () => void;
  isSystemConsoleOpen?: boolean;

  isDarkMode?: boolean;
}

const STICKY_COLORS = EARTH_STICKY_COLORS;

const SHAPES: { type: ShapeType; label: string; icon: React.ReactNode }[] = [
  { type: "rect", label: "Rectangle", icon: <Square size={15} /> },
  { type: "rounded-rect", label: "Rounded", icon: <Square size={15} className="rounded-xs" /> },
  { type: "circle", label: "Ellipse", icon: <Circle size={15} /> },
  { type: "triangle", label: "Triangle", icon: <Triangle size={15} /> },
  { type: "diamond", label: "Diamond", icon: <Diamond size={15} /> },
  { type: "polygon", label: "Polygon", icon: <Hexagon size={15} /> },
  { type: "cylinder", label: "Database", icon: <Database size={15} /> },
  { type: "star", label: "Star", icon: <Star size={15} /> },
  { type: "cloud", label: "Cloud", icon: <Cloud size={15} /> },
];

const BRUSH_COLORS = EARTH_BRUSH_COLORS;
const VECTOR_COLORS = EARTH_VECTOR_COLORS;
const CONNECTOR_COLORS = ["#64748b", "#3b82f6", "#39E58C", "#C4934B", "#A55445", "#557C7B", "#F5F5F5", "#0f172a"];
const TEXT_COLORS = ["#f1f5f9", "#0f172a", "#3b82f6", "#39E58C", "#C4934B", "#A55445", "#557C7B", "#8B929C"];

const STICKY_SIZES: { id: StickySizePreset; label: string; dims: string }[] = [
  { id: "compact", label: "Compact", dims: "140×140" },
  { id: "standard", label: "Standard", dims: "180×180" },
  { id: "wide", label: "Wide", dims: "260×180" },
];

const STICKY_STYLES: { id: StickyStyle; label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "lined", label: "Lined" },
  { id: "minimal", label: "Minimal" },
  { id: "bordered", label: "Bordered" },
];

const FONT_FAMILIES: { id: FontFamilyPreset; label: string }[] = [
  { id: "sans", label: "Sans" },
  { id: "serif", label: "Serif" },
  { id: "mono", label: "Mono" },
  { id: "display", label: "Display" },
];

const FONT_SIZES = [12, 16, 20, 28, 36];

const ARROW_HEAD_OPTIONS: { id: ArrowHeadStyle; label: string }[] = [
  { id: "arrow", label: "Arrow" },
  { id: "triangle", label: "Triangle" },
  { id: "diamond", label: "Diamond" },
  { id: "circle", label: "Circle" },
  { id: "none", label: "None" },
];

const SectionLabel: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">
    <span>{children}</span>
    {right && <span className="font-mono tabular-nums normal-case tracking-normal">{right}</span>}
  </div>
);

interface ToolTriggerProps {
  toolId?: string;
  flyoutId: FlyoutId;
  activeFlyout: FlyoutId | null;
  isActive: boolean;
  className: string;
  title: string;
  ariaLabel: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  accentChevron?: string;
  onPrimaryClick: (anchor: HTMLElement) => void;
  onChevronClick: (anchor: HTMLElement) => void;
}

/**
 * Compact toolbar button with unobtrusive corner chevron for opening its
 * contextual flyout panel on second click or direct chevron click (UI-06).
 */
const ToolTrigger: React.FC<ToolTriggerProps> = ({
  toolId,
  flyoutId,
  activeFlyout,
  isActive,
  className,
  title,
  ariaLabel,
  icon,
  badge,
  accentChevron,
  onPrimaryClick,
  onChevronClick,
}) => {
  const isOpen = activeFlyout === flyoutId;
  return (
    <div className="relative group w-8 h-8 flex items-center justify-center shrink-0">
      <button
        id={toolId}
        type="button"
        onClick={(e) => onPrimaryClick(e.currentTarget)}
        aria-label={ariaLabel}
        aria-pressed={isActive}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        title={title}
        className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer relative ${className} ${
          isOpen ? "ring-1 ring-[var(--su-accent)]/60" : ""
        }`}
      >
        {icon}
        {badge}
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Open ${ariaLabel} options`}
        title={`${ariaLabel} options`}
        onClick={(e) => {
          e.stopPropagation();
          const btn = e.currentTarget.previousElementSibling as HTMLElement | null;
          onChevronClick(btn || e.currentTarget);
        }}
        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full flex items-center justify-center transition-all cursor-pointer border border-[var(--su-border)] shadow-2xs ${
          isOpen
            ? accentChevron || "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] opacity-100"
            : isActive
            ? "bg-[var(--su-bg-elevated)] text-[var(--su-text-primary)] opacity-90 hover:opacity-100"
            : "bg-[var(--su-bg-elevated)] text-[var(--su-text-muted)] opacity-0 group-hover:opacity-90 group-focus-within:opacity-90 hover:text-[var(--su-text-primary)]"
        }`}
      >
        <ChevronRight size={9} strokeWidth={2.5} className={isOpen ? "rotate-90 transition-transform" : "transition-transform"} />
      </button>
    </div>
  );
};

export const Toolbar: React.FC<ToolbarProps> = ({
  railMode: propRailMode,
  setRailMode: propSetRailMode,
  activeTool,
  setActiveTool,
  selectionMode = "single",
  setSelectionMode = (_m: SelectionMode) => {},
  selectedShapeType,
  setSelectedShapeType,
  selectedStickyColor,
  setSelectedStickyColor,
  selectedStickySize = "standard",
  setSelectedStickySize = (_s: StickySizePreset) => {},
  selectedStickyStyle = "classic",
  setSelectedStickyStyle = (_s: StickyStyle) => {},
  selectedConnectorLineStyle = "curved",
  setSelectedConnectorLineStyle = (_s: LineStyle) => {},
  selectedConnectorStrokeStyle = "solid",
  setSelectedConnectorStrokeStyle = (_s: "solid" | "dashed" | "dotted") => {},
  selectedConnectorStrokeWidth = 2,
  setSelectedConnectorStrokeWidth = (_w: number) => {},
  selectedConnectorArrowStart = false,
  setSelectedConnectorArrowStart = (_v: boolean) => {},
  selectedConnectorArrowEnd = true,
  setSelectedConnectorArrowEnd = (_v: boolean) => {},
  selectedConnectorArrowHead = "triangle",
  setSelectedConnectorArrowHead = (_h: ArrowHeadStyle) => {},
  selectedConnectorColor = "#64748b",
  setSelectedConnectorColor = (_c: string) => {},
  selectedTextRole = "body",
  setSelectedTextRole = (_r: "body" | "heading") => {},
  selectedTextFontFamily = "sans",
  setSelectedTextFontFamily = (_f: FontFamilyPreset) => {},
  selectedTextFontSize = 16,
  setSelectedTextFontSize = (_s: number) => {},
  selectedTextBold = false,
  setSelectedTextBold = (_v: boolean) => {},
  selectedTextItalic = false,
  setSelectedTextItalic = (_v: boolean) => {},
  selectedTextUnderline = false,
  setSelectedTextUnderline = (_v: boolean) => {},
  selectedTextAlign = "left",
  setSelectedTextAlign = (_a: "left" | "center" | "right") => {},
  selectedTextColor,
  setSelectedTextColor = (_c: string) => {},
  onOpenTemplates,
  onOpenHtmlUpload,
  onInsertApplicationCard,
  onOpenAiAssistant,
  onOpenComments,
  unresolvedCommentsCount = 0,
  brush = "pen",
  setBrush = (_b: BrushType) => {},
  brushSize = 4,
  setBrushSize = (_s: number) => {},
  brushOpacity = 1,
  setBrushOpacity = (_o: number) => {},
  brushSmooth = 2,
  setBrushSmooth = (_s: number) => {},
  brushColor = "#0f172a",
  setBrushColor = (_c: string) => {},
  brushPressure = true,
  setBrushPressure = (_p: boolean | ((prev: boolean) => boolean)) => {},
  brushStabilize = true,
  setBrushStabilize = (_s: boolean | ((prev: boolean) => boolean)) => {},
  vectorFillColor = null,
  setVectorFillColor = (_c: string | null) => {},
  vectorStrokeColor = "#0f172a",
  setVectorStrokeColor = (_c: string) => {},
  vectorStrokeWidth = 2,
  setVectorStrokeWidth = (_w: number) => {},
  vectorStrokeCap = "round",
  setVectorStrokeCap = (_c: "round" | "butt" | "square") => {},
  vectorStrokeJoin = "round",
  setVectorStrokeJoin = (_j: "round" | "miter" | "bevel") => {},
  onBooleanOp,
  onConvertToPath,
  canConvertToPath = false,
  canPerformBoolean = false,
  isDarkMode = false,
  onSendReactionBurst,
  onToggleSystemConsole,
  isSystemConsoleOpen = false,
}) => {
  const [internalRailMode, setInternalRailMode] = useState<EditorRailMode>(() => {
    if (activeTool === "draw" || activeTool === "eraser") return "draw";
    if (activeTool.startsWith("vector")) return "vector";
    return "select";
  });

  // Phase 8A-H-A: below 768px the left rail is collapsed behind a toggle so it does not cover the content.
  const [narrowViewport, setNarrowViewport] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches
  );
  const [narrowRailOpen, setNarrowRailOpen] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(max-width: 767px)");
    const onChange = () => setNarrowViewport(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  const railCollapsed = narrowViewport && !narrowRailOpen;

  // Shared single-active-flyout controller (UI-06)
  const [activeFlyout, setActiveFlyout] = useState<FlyoutId | null>(null);
  const [flyoutAnchorEl, setFlyoutAnchorEl] = useState<HTMLElement | null>(null);

  const closeFlyout = useCallback(() => {
    setActiveFlyout(null);
  }, []);

  const toggleFlyout = useCallback((id: FlyoutId, anchor: HTMLElement) => {
    setActiveFlyout((prev) => {
      if (prev === id) return null;
      setFlyoutAnchorEl(anchor);
      return id;
    });
  }, []);

  const openFlyout = useCallback((id: FlyoutId, anchor: HTMLElement) => {
    setFlyoutAnchorEl(anchor);
    setActiveFlyout(id);
  }, []);

  useEffect(() => {
    if (railCollapsed) closeFlyout();
  }, [railCollapsed, closeFlyout]);

  const railMode = propRailMode ?? internalRailMode;
  const setRailMode = (mode: EditorRailMode) => {
    closeFlyout();
    if (typeof propSetRailMode === "function") {
      propSetRailMode(mode);
    } else {
      setInternalRailMode(mode);
    }
  };

  useEffect(() => {
    if (activeTool === "draw" || activeTool === "eraser") {
      if (railMode !== "draw") {
        setRailMode("draw");
      }
    } else if (activeTool.startsWith("vector")) {
      if (railMode !== "vector") {
        setRailMode("vector");
      }
    }
  }, [activeTool]);

  const handleToolSelect = (tool: ToolType) => {
    setActiveTool(tool);
    closeFlyout();
  };

  const handleExpandableToolPrimary = (tool: ToolType, flyoutId: FlyoutId, anchor: HTMLElement) => {
    if (activeTool === tool) {
      toggleFlyout(flyoutId, anchor);
    } else {
      setActiveTool(tool);
      closeFlyout();
    }
  };

  const handleExpandableToolChevron = (tool: ToolType, flyoutId: FlyoutId, anchor: HTMLElement) => {
    if (activeTool !== tool) {
      setActiveTool(tool);
    }
    toggleFlyout(flyoutId, anchor);
  };

  const handleBrushPrimary = (b: BrushType, anchor: HTMLElement) => {
    const targetTool: ToolType = b === "eraser" ? "eraser" : "draw";
    const isAlreadyActive = (b === "eraser" && activeTool === "eraser") || (b !== "eraser" && activeTool === "draw" && brush === b);
    if (isAlreadyActive) {
      toggleFlyout("draw", anchor);
    } else {
      setBrush(b);
      setActiveTool(targetTool);
      closeFlyout();
    }
  };

  const handleBrushChevron = (b: BrushType, anchor: HTMLElement) => {
    setBrush(b);
    setActiveTool(b === "eraser" ? "eraser" : "draw");
    toggleFlyout("draw", anchor);
  };

  const getToolBtnClass = (tool: ToolType) => {
    if (activeTool === tool) {
      if (railMode === "draw") {
        return "bg-[#B87557] text-white shadow-xs";
      }
      if (railMode === "vector") {
        return "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs";
      }
      return "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] font-bold shadow-xs";
    }
    return "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]";
  };

  const effectiveTextColor = selectedTextColor || (isDarkMode ? "#f1f5f9" : "#0f172a");

  const activeSelectIcon =
    selectionMode === "multi" ? (
      <MousePointerClick size={18} />
    ) : selectionMode === "area" ? (
      <BoxSelect size={18} />
    ) : (
      <MousePointer size={18} />
    );

  const activeShapeIcon =
    SHAPES.find((s) => s.type === selectedShapeType)?.icon || <Square size={18} />;

  const activeConnectorIcon =
    selectedConnectorLineStyle === "orthogonal" ? (
      <CornerDownRight size={18} />
    ) : selectedConnectorLineStyle === "curved" ? (
      <Spline size={18} />
    ) : (
      <ArrowUpRight size={18} />
    );

  const segBtn = (active: boolean, activeClass = "bg-[var(--su-accent-soft)] text-[var(--su-text-primary)] border-[var(--su-accent)]/45 font-semibold") =>
    `foundry-control px-2 py-1.5 rounded-[8px] border text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? activeClass
        : "border-[var(--su-border)] bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
    }`;

  return (
    <div className="fixed left-5 top-1/2 -translate-y-1/2 z-40 flex items-start gap-2.5 pointer-events-none select-none">
      {narrowViewport && (
        <button
          type="button"
          onClick={() => setNarrowRailOpen((open) => !open)}
          aria-expanded={narrowRailOpen}
          aria-controls="main-canvas-toolbar"
          className="pointer-events-auto foundry-glass foundry-control h-9 min-w-[44px] rounded-[8px] border px-2.5 text-xs font-semibold text-[var(--su-text-primary)]"
        >
          {narrowRailOpen ? "Hide tools" : "Tools"}
        </button>
      )}

      {/* Primary Left Rail with Top Mode Switcher (SELECT | DRAW | VECTOR) */}
      <div
        id="main-canvas-toolbar"
        className={`${railCollapsed ? "!hidden " : ""}foundry-panel foundry-scroll-area sg-surface sg-layer-floating sg-float-offset pointer-events-auto flex max-h-[calc(100vh-12.5rem)] flex-col items-center gap-2 overflow-y-auto p-2 rounded-[14px] text-[var(--su-text-primary)] transition-colors duration-150`}
      >
        {/* UI-STD-001: System Console toggle */}
        {onToggleSystemConsole && (
          <button
            id="system-console-toolbar-button"
            type="button"
            onClick={onToggleSystemConsole}
            aria-pressed={isSystemConsoleOpen}
            title={isSystemConsoleOpen ? "System Console — collapse" : "System Console — open"}
            className={`foundry-control w-full h-8 py-1.5 px-1.5 rounded-[8px] flex items-center justify-center transition-colors cursor-pointer border mb-1 ${
              isSystemConsoleOpen
                ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-transparent shadow-xs"
                : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)]"
            }`}
          >
            <Terminal size={14} />
          </button>
        )}

        {/* Top 3-Way Mode Switcher: SELECT | DRAW | VECTOR */}
        <div className="flex flex-col items-center gap-1 p-1 mb-1 rounded-[10px] bg-[var(--su-glass-bg-control)] w-full border border-[var(--su-border)]">
          <button
            type="button"
            onClick={(e) => {
              if (railMode === "select") {
                toggleFlyout("select", e.currentTarget);
              } else {
                setRailMode("select");
                if (activeTool === "draw" || activeTool.startsWith("vector")) {
                  setActiveTool("select");
                }
              }
            }}
            className={`foundry-control w-full h-8 py-1 px-1.5 rounded-[8px] text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
              railMode === "select"
                ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
            title="Selection & Organization Mode (click again for options)"
          >
            Select
          </button>
          <button
            type="button"
            onClick={(e) => {
              if (railMode === "draw") {
                toggleFlyout("draw", e.currentTarget);
              } else {
                setRailMode("draw");
                setActiveTool("draw");
              }
            }}
            className={`foundry-control w-full h-8 py-1 px-1.5 rounded-[8px] text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
              railMode === "draw"
                ? "bg-[#B87557] text-white shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
            title="Freehand Drawing Mode (B) — click again for options"
          >
            Draw
          </button>
          <button
            type="button"
            onClick={(e) => {
              if (railMode === "vector") {
                toggleFlyout("vector", e.currentTarget);
              } else {
                setRailMode("vector");
                setActiveTool("vector-node");
              }
            }}
            className={`foundry-control w-full h-8 py-1 px-1.5 rounded-[8px] text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
              railMode === "vector"
                ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
            title="Precision Vector Mode (P / A) — click again for options"
          >
            Vector
          </button>
        </div>

        <div className="w-8 h-px mb-0.5 bg-[var(--su-border)]" />

        {/* MODE 1: SELECT (Whiteboard Layout & Notes) */}
        {railMode === "select" && (
          <>
            {/* Selection Tool + Flyout */}
            <ToolTrigger
              toolId="tool-btn-select"
              flyoutId="select"
              activeFlyout={activeFlyout}
              isActive={activeTool === "select"}
              className={getToolBtnClass("select")}
              title={`Selection (${selectionMode === "multi" ? "Multi-select" : selectionMode === "area" ? "Area select" : "Select"}) (V) — click again or chevron for modes`}
              ariaLabel="Selection"
              icon={activeSelectIcon}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("select", "select", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("select", "select", anchor)}
            />

            {/* Hand Tool (Pan) */}
            <button
              type="button"
              onClick={() => handleToolSelect("hand")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${getToolBtnClass("hand")}`}
              title="Pan Canvas (H or Space + Drag)"
              aria-label="Pan Canvas"
              aria-pressed={activeTool === "hand"}
            >
              <Hand size={18} />
            </button>

            {/* Sticky Note Tool + Flyout */}
            <ToolTrigger
              toolId="tool-btn-sticky"
              flyoutId="sticky"
              activeFlyout={activeFlyout}
              isActive={activeTool === "sticky"}
              className={getToolBtnClass("sticky")}
              title="Sticky Note (S) — click again or chevron for colour, size & style"
              ariaLabel="Sticky Note"
              icon={<StickyNote size={18} />}
              badge={
                <span
                  className="absolute bottom-1 left-1 w-2 h-2 rounded-full border border-black/25 pointer-events-none"
                  style={{ backgroundColor: selectedStickyColor }}
                />
              }
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("sticky", "sticky", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("sticky", "sticky", anchor)}
            />

            {/* Shape Tool + Flyout */}
            <ToolTrigger
              toolId="tool-btn-shape"
              flyoutId="shape"
              activeFlyout={activeFlyout}
              isActive={activeTool === "shape"}
              className={getToolBtnClass("shape")}
              title="Shapes (R) — click again or chevron for shape types"
              ariaLabel="Shapes"
              icon={activeShapeIcon}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("shape", "shape", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("shape", "shape", anchor)}
            />

            {/* Connector Line / Arrow + Flyout */}
            <ToolTrigger
              toolId="tool-btn-connector"
              flyoutId="connector"
              activeFlyout={activeFlyout}
              isActive={activeTool === "connector"}
              className={getToolBtnClass("connector")}
              title="Lines & Connectors (L) — click again or chevron for styles & arrowheads"
              ariaLabel="Lines and Connectors"
              icon={activeConnectorIcon}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("connector", "connector", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("connector", "connector", anchor)}
            />

            {/* Text Box + Flyout */}
            <ToolTrigger
              toolId="tool-btn-text"
              flyoutId="text"
              activeFlyout={activeFlyout}
              isActive={activeTool === "text"}
              className={getToolBtnClass("text")}
              title="Text (T) — click again or chevron for heading, font & formatting"
              ariaLabel="Text"
              icon={selectedTextRole === "heading" ? <Heading size={18} /> : <Type size={18} />}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("text", "text", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("text", "text", anchor)}
            />

            {/* Frame Tool */}
            <button
              type="button"
              onClick={() => handleToolSelect("frame")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${getToolBtnClass("frame")}`}
              title="Frame Container (F)"
              aria-label="Frame Container"
              aria-pressed={activeTool === "frame"}
            >
              <Layout size={18} />
            </button>

            {/* Comments Tool */}
            <div className="relative">
              <button
                type="button"
                onClick={() => handleToolSelect("comment")}
                onContextMenu={(e) => {
                  if (onOpenComments) {
                    e.preventDefault();
                    onOpenComments();
                  }
                }}
                className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${getToolBtnClass("comment")}`}
                title="Add Collaborative Comment Pin (C) · Right-click to open Comments Panel"
                aria-label="Add Comment"
                aria-pressed={activeTool === "comment"}
              >
                <MessageSquare size={18} />
              </button>
              {unresolvedCommentsCount > 0 && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenComments) onOpenComments();
                  }}
                  className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4 text-center rounded-full bg-blue-500 text-white text-[9px] font-bold shadow-xs cursor-pointer hover:bg-blue-600 transition-colors tabular-nums"
                  title={`${unresolvedCommentsCount} open comments - click to view`}
                >
                  {unresolvedCommentsCount}
                </span>
              )}
            </div>

            {/* Laser Pointer Tool */}
            <button
              type="button"
              onClick={() => handleToolSelect(activeTool === "laser" ? "select" : "laser")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "laser"
                  ? "bg-red-500/20 text-red-500 ring-1 ring-red-500/40"
                  : getToolBtnClass("laser")
              }`}
              title="Laser Pointer (K) - Draw live fading trails for collaborators"
              aria-label="Laser Pointer"
              aria-pressed={activeTool === "laser"}
            >
              <Zap size={18} />
            </button>

            {/* Live Emoji Reaction Burst */}
            {onSendReactionBurst && (
              <button
                type="button"
                onClick={(e) => toggleFlyout("reactions", e.currentTarget)}
                aria-expanded={activeFlyout === "reactions"}
                aria-haspopup="dialog"
                className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  activeFlyout === "reactions"
                    ? "bg-amber-500/20 text-amber-500"
                    : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                }`}
                title="Send Live Emoji Reaction"
                aria-label="Send Live Emoji Reaction"
              >
                <Smile size={18} />
              </button>
            )}

            {/* HTML Card Upload */}
            {onOpenHtmlUpload && (
              <button
                type="button"
                onClick={onOpenHtmlUpload}
                className="foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                title="Embed HTML Card"
                aria-label="Embed HTML Card"
              >
                <Code2 size={18} />
              </button>
            )}

            {/* Embed Interactive App Card */}
            {onInsertApplicationCard && (
              <button
                id="tool-btn-apps"
                type="button"
                onClick={(e) => toggleFlyout("apps", e.currentTarget)}
                aria-expanded={activeFlyout === "apps"}
                aria-haspopup="dialog"
                className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  activeFlyout === "apps"
                    ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)]"
                    : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                }`}
                title="Embed Interactive App Card"
                aria-label="Embed Interactive App Card"
              >
                <Layers size={18} />
              </button>
            )}

            {/* AI Assistant */}
            {onOpenAiAssistant && (
              <button
                type="button"
                onClick={onOpenAiAssistant}
                className="foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer text-[var(--su-accent)] hover:bg-[var(--su-glass-bg-control-hover)]"
                title="Open Foundry AI Chat"
                aria-label="Open Foundry AI Chat"
              >
                <Wand2 size={18} />
              </button>
            )}

            {/* Workspace Templates */}
            <button
              type="button"
              onClick={onOpenTemplates}
              className="foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer text-[#C4934B] hover:bg-[var(--su-glass-bg-control-hover)]"
              title="Explore Workspace Templates"
              aria-label="Explore Workspace Templates"
            >
              <Sparkles size={18} />
            </button>
          </>
        )}

        {/* MODE 2: DRAW (Freehand Whiteboard) */}
        {railMode === "draw" && (
          <>
            <ToolTrigger
              toolId="tool-btn-pen"
              flyoutId="draw"
              activeFlyout={activeFlyout}
              isActive={activeTool === "draw" && brush === "pen"}
              accentChevron="bg-[#B87557] text-white opacity-100"
              className={
                activeTool === "draw" && brush === "pen"
                  ? "bg-[#B87557] text-white shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Whiteboard Pen (B) — click again or chevron for options"
              ariaLabel="Pen"
              icon={<Pen size={18} />}
              onPrimaryClick={(anchor) => handleBrushPrimary("pen", anchor)}
              onChevronClick={(anchor) => handleBrushChevron("pen", anchor)}
            />

            <ToolTrigger
              toolId="tool-btn-pencil"
              flyoutId="draw"
              activeFlyout={activeFlyout}
              isActive={activeTool === "draw" && brush === "pencil"}
              accentChevron="bg-[#B87557] text-white opacity-100"
              className={
                activeTool === "draw" && brush === "pencil"
                  ? "bg-[#B87557] text-white shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Textured Pencil — click again or chevron for options"
              ariaLabel="Pencil"
              icon={<Pencil size={18} />}
              onPrimaryClick={(anchor) => handleBrushPrimary("pencil", anchor)}
              onChevronClick={(anchor) => handleBrushChevron("pencil", anchor)}
            />

            <ToolTrigger
              toolId="tool-btn-marker"
              flyoutId="draw"
              activeFlyout={activeFlyout}
              isActive={activeTool === "draw" && brush === "marker"}
              accentChevron="bg-[#B87557] text-white opacity-100"
              className={
                activeTool === "draw" && brush === "marker"
                  ? "bg-[#B87557] text-white shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Bold Marker — click again or chevron for options"
              ariaLabel="Marker"
              icon={<Paintbrush size={18} />}
              onPrimaryClick={(anchor) => handleBrushPrimary("marker", anchor)}
              onChevronClick={(anchor) => handleBrushChevron("marker", anchor)}
            />

            <ToolTrigger
              toolId="tool-btn-highlighter"
              flyoutId="draw"
              activeFlyout={activeFlyout}
              isActive={activeTool === "draw" && brush === "highlighter"}
              accentChevron="bg-[#B87557] text-white opacity-100"
              className={
                activeTool === "draw" && brush === "highlighter"
                  ? "bg-[#B87557] text-white shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Semi-transparent Highlighter — click again or chevron for options"
              ariaLabel="Highlighter"
              icon={<Highlighter size={18} />}
              onPrimaryClick={(anchor) => handleBrushPrimary("highlighter", anchor)}
              onChevronClick={(anchor) => handleBrushChevron("highlighter", anchor)}
            />

            <ToolTrigger
              toolId="tool-btn-eraser"
              flyoutId="draw"
              activeFlyout={activeFlyout}
              isActive={activeTool === "eraser"}
              accentChevron="bg-[#B87557] text-white opacity-100"
              className={
                activeTool === "eraser"
                  ? "bg-[#B87557] text-white shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Eraser (E) — click again or chevron for options"
              ariaLabel="Eraser"
              icon={<Eraser size={18} />}
              onPrimaryClick={(anchor) => handleBrushPrimary("eraser", anchor)}
              onChevronClick={(anchor) => handleBrushChevron("eraser", anchor)}
            />

            <button
              type="button"
              onClick={() => handleToolSelect("eyedropper")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${getToolBtnClass("eyedropper")}`}
              title="Sample Color from Element (I)"
              aria-label="Eyedropper"
              aria-pressed={activeTool === "eyedropper"}
            >
              <Pipette size={18} />
            </button>
          </>
        )}

        {/* MODE 3: VECTOR (Paths, Nodes & Bézier Curves) */}
        {railMode === "vector" && (
          <>
            <button
              type="button"
              onClick={() => handleToolSelect("select")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${getToolBtnClass("select")}`}
              title="Select Objects (V)"
              aria-label="Select Objects"
              aria-pressed={activeTool === "select"}
            >
              <MousePointer size={18} />
            </button>

            <ToolTrigger
              toolId="tool-btn-vector-node"
              flyoutId="vector"
              activeFlyout={activeFlyout}
              isActive={activeTool === "vector-node"}
              accentChevron="bg-[#39E58C] text-[#0B0D0F] opacity-100"
              className={
                activeTool === "vector-node"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Node Edit / Direct Selection (A) — click again or chevron for options"
              ariaLabel="Node Edit"
              icon={<PenTool size={18} />}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("vector-node", "vector", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("vector-node", "vector", anchor)}
            />

            <ToolTrigger
              toolId="tool-btn-vector-pen"
              flyoutId="vector"
              activeFlyout={activeFlyout}
              isActive={activeTool === "vector-pen"}
              accentChevron="bg-[#39E58C] text-[#0B0D0F] opacity-100"
              className={
                activeTool === "vector-pen"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }
              title="Bézier Pen Path (P) — click again or chevron for options"
              ariaLabel="Bézier Pen"
              icon={<Compass size={18} />}
              onPrimaryClick={(anchor) => handleExpandableToolPrimary("vector-pen", "vector", anchor)}
              onChevronClick={(anchor) => handleExpandableToolChevron("vector-pen", "vector", anchor)}
            />

            <button
              type="button"
              onClick={() => handleToolSelect("vector-line")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "vector-line"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }`}
              title="Vector Line (L)"
              aria-label="Vector Line"
              aria-pressed={activeTool === "vector-line"}
            >
              <Minus size={18} />
            </button>

            <button
              type="button"
              onClick={() => handleToolSelect("vector-rect")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "vector-rect"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }`}
              title="Vector Rectangle (R)"
              aria-label="Vector Rectangle"
              aria-pressed={activeTool === "vector-rect"}
            >
              <Square size={18} />
            </button>

            <button
              type="button"
              onClick={() => handleToolSelect("vector-ellipse")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "vector-ellipse"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }`}
              title="Vector Ellipse (O)"
              aria-label="Vector Ellipse"
              aria-pressed={activeTool === "vector-ellipse"}
            >
              <Circle size={18} />
            </button>

            <button
              type="button"
              onClick={() => handleToolSelect("vector-polygon")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "vector-polygon"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }`}
              title="Vector Regular Polygon"
              aria-label="Vector Polygon"
              aria-pressed={activeTool === "vector-polygon"}
            >
              <Hexagon size={18} />
            </button>

            <button
              type="button"
              onClick={() => handleToolSelect("vector-star")}
              className={`foundry-icon-button w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                activeTool === "vector-star"
                  ? "bg-[#39E58C] text-[#0B0D0F] font-bold shadow-xs"
                  : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
              }`}
              title="Vector Star"
              aria-label="Vector Star"
              aria-pressed={activeTool === "vector-star"}
            >
              <Star size={18} />
            </button>
          </>
        )}
      </div>

      {/* ────────────────── SHARED PORTALED FLYOUT PANELS (UI-06) ────────────────── */}

      {/* 1. SELECTION FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-select"
        open={activeFlyout === "select"}
        anchorEl={flyoutAnchorEl}
        title="Selection"
        icon={activeSelectIcon}
        widthClassName="w-64"
        onClose={closeFlyout}
      >
        <div className="flex flex-col gap-1.5">
          {[
            { id: "single" as SelectionMode, label: "Select", hint: "Click items or drag canvas", icon: <MousePointer size={14} /> },
            { id: "multi" as SelectionMode, label: "Multi-select", hint: "Click items to add or remove", icon: <MousePointerClick size={14} /> },
            { id: "area" as SelectionMode, label: "Area selection", hint: "Drag box over any items", icon: <BoxSelect size={14} /> },
          ].map((opt) => {
            const active = selectionMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSelectionMode(opt.id);
                  setActiveTool("select");
                  closeFlyout();
                }}
                aria-pressed={active}
                className={`w-full px-2.5 py-2 rounded-[8px] border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--su-accent-soft)] border-[var(--su-accent)]/45 text-[var(--su-text-primary)]"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                }`}
              >
                <span className={active ? "text-[var(--su-accent)] shrink-0" : "shrink-0"}>{opt.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold leading-tight">{opt.label}</span>
                  <span className="block text-[10px] text-[var(--su-text-muted)] truncate mt-0.5">{opt.hint}</span>
                </span>
                {active && <Check size={13} className="text-[var(--su-accent)] shrink-0" />}
              </button>
            );
          })}
        </div>
      </ToolbarFlyout>

      {/* 2. DRAWING FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-draw"
        open={activeFlyout === "draw"}
        anchorEl={flyoutAnchorEl}
        title="Drawing"
        icon={<Paintbrush size={14} />}
        accentClassName="text-[#B87557]"
        headerMeta={`${brushSize}px`}
        widthClassName="w-64"
        onClose={closeFlyout}
      >
        <div className="space-y-1.5">
          <SectionLabel>Brush</SectionLabel>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: "pen" as BrushType, label: "Pen", icon: <Pen size={14} /> },
              { id: "pencil" as BrushType, label: "Pencil", icon: <Pencil size={14} /> },
              { id: "marker" as BrushType, label: "Marker", icon: <Paintbrush size={14} /> },
              { id: "highlighter" as BrushType, label: "Highlighter", icon: <Highlighter size={14} /> },
              { id: "eraser" as BrushType, label: "Eraser", icon: <Eraser size={14} /> },
            ]).map((b) => {
              const active = b.id === "eraser" ? activeTool === "eraser" : activeTool === "draw" && brush === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  title={b.label}
                  onClick={() => {
                    setBrush(b.id);
                    setActiveTool(b.id === "eraser" ? "eraser" : "draw");
                  }}
                  aria-pressed={active}
                  className={`py-1.5 px-1.5 rounded-[8px] border flex flex-col items-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#B87557] text-white border-transparent shadow-xs"
                      : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                  }`}
                >
                  {b.icon}
                  <span className="whitespace-nowrap">{b.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel right={`${brushSize}px`}>Thickness</SectionLabel>
          <div className="flex items-center gap-1">
            {[2, 4, 8, 16, 24].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setBrushSize(s)}
                className={`flex-1 py-1 rounded-[6px] text-[10px] font-mono tabular-nums cursor-pointer border transition-colors ${
                  brushSize === s
                    ? "bg-[#B87557] text-white border-transparent font-bold"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={1}
            max={50}
            value={brushSize}
            onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
            aria-label="Stroke thickness"
            className="w-full accent-[#B87557] h-1.5 bg-[var(--su-glass-bg-control)] rounded-lg cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <SectionLabel right={`${Math.round(brushOpacity * 100)}%`}>Opacity</SectionLabel>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={brushOpacity}
            onChange={(e) => setBrushOpacity(parseFloat(e.target.value))}
            aria-label="Stroke opacity"
            className="w-full accent-[#B87557] h-1.5 bg-[var(--su-glass-bg-control)] rounded-lg cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <SectionLabel right={brushSmooth.toFixed(1)}>Smoothing</SectionLabel>
          <input
            type="range"
            min={0.5}
            max={6.0}
            step={0.5}
            value={brushSmooth}
            onChange={(e) => setBrushSmooth(parseFloat(e.target.value))}
            aria-label="Stroke smoothing"
            className="w-full accent-[#B87557] h-1.5 bg-[var(--su-glass-bg-control)] rounded-lg cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setBrushPressure((p) => !p)}
            aria-pressed={brushPressure}
            className={segBtn(brushPressure, "bg-[#B87557] text-white border-transparent font-semibold") + " flex-1"}
          >
            Pressure {brushPressure ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => setBrushStabilize((s) => !s)}
            aria-pressed={brushStabilize}
            className={segBtn(brushStabilize, "bg-[#B87557] text-white border-transparent font-semibold") + " flex-1"}
          >
            Stabilize {brushStabilize ? "On" : "Off"}
          </button>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[var(--su-border)]">
          <SectionLabel
            right={
              <button
                type="button"
                onClick={() => {
                  setActiveTool("eyedropper");
                  closeFlyout();
                }}
                className="inline-flex items-center gap-1 text-[10px] text-[var(--su-accent)] hover:underline cursor-pointer"
                title="Sample color from canvas (I)"
              >
                <Pipette size={11} /> Sample
              </button>
            }
          >
            Stroke Colour
          </SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {BRUSH_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setBrushColor(c)}
                title={c}
                aria-label={`Stroke color ${c}`}
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                  brushColor === c ? "border-[#B87557] ring-2 ring-[#B87557]/40" : "border-[var(--su-border)]"
                }`}
                style={{ backgroundColor: c }}
              >
                {brushColor === c && <Check size={12} className={c === "#F5F5F5" ? "text-[#0B0D0F]" : "text-white"} />}
              </button>
            ))}
          </div>
        </div>
      </ToolbarFlyout>

      {/* 3. SHAPES FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-shape"
        open={activeFlyout === "shape"}
        anchorEl={flyoutAnchorEl}
        title="Shapes"
        icon={activeShapeIcon}
        widthClassName="w-60"
        onClose={closeFlyout}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {SHAPES.map(({ type, label, icon }) => {
            const active = selectedShapeType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setSelectedShapeType(type);
                  setActiveTool("shape");
                  closeFlyout();
                }}
                aria-pressed={active}
                className={`px-2 py-2 rounded-[8px] border flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "bg-[var(--su-accent-soft)] text-[var(--su-text-primary)] font-semibold border-[var(--su-accent)]/45"
                    : "border-[var(--su-border)] bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                }`}
              >
                <span className={active ? "text-[var(--su-accent)] shrink-0" : "shrink-0"}>{icon}</span>
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </ToolbarFlyout>

      {/* 4. LINES & CONNECTORS FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-connector"
        open={activeFlyout === "connector"}
        anchorEl={flyoutAnchorEl}
        title="Lines & Connectors"
        icon={activeConnectorIcon}
        headerMeta={`${selectedConnectorStrokeWidth}px`}
        widthClassName="w-64"
        onClose={closeFlyout}
      >
        <div className="space-y-1.5">
          <SectionLabel>Connector Type</SectionLabel>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              {
                id: "line",
                label: "Straight Line",
                icon: <Minus size={14} />,
                active: selectedConnectorLineStyle === "straight" && !selectedConnectorArrowEnd && !selectedConnectorArrowStart,
                apply: () => {
                  setSelectedConnectorLineStyle("straight");
                  setSelectedConnectorArrowStart(false);
                  setSelectedConnectorArrowEnd(false);
                  setActiveTool("connector");
                },
              },
              {
                id: "arrow",
                label: "Arrow",
                icon: <ArrowUpRight size={14} />,
                active: selectedConnectorLineStyle === "straight" && selectedConnectorArrowEnd && !selectedConnectorArrowStart,
                apply: () => {
                  setSelectedConnectorLineStyle("straight");
                  setSelectedConnectorArrowStart(false);
                  setSelectedConnectorArrowEnd(true);
                  if (selectedConnectorArrowHead === "none") setSelectedConnectorArrowHead("arrow");
                  setActiveTool("connector");
                },
              },
              {
                id: "curved",
                label: "Curved",
                icon: <Spline size={14} />,
                active: selectedConnectorLineStyle === "curved",
                apply: () => {
                  setSelectedConnectorLineStyle("curved");
                  setActiveTool("connector");
                },
              },
              {
                id: "orthogonal",
                label: "Elbow",
                icon: <CornerDownRight size={14} />,
                active: selectedConnectorLineStyle === "orthogonal",
                apply: () => {
                  setSelectedConnectorLineStyle("orthogonal");
                  setActiveTool("connector");
                },
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.apply}
                aria-pressed={item.active}
                className={segBtn(item.active) + " justify-start"}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel right={`${selectedConnectorStrokeWidth}px`}>Line Thickness</SectionLabel>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 6].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setSelectedConnectorStrokeWidth(w)}
                className={`flex-1 py-1 rounded-[6px] border text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
                  selectedConnectorStrokeWidth === w
                    ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-transparent font-bold"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Line Style</SectionLabel>
          <div className="grid grid-cols-3 gap-1">
            {(["solid", "dashed", "dotted"] as const).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setSelectedConnectorStrokeStyle(style)}
                aria-pressed={selectedConnectorStrokeStyle === style}
                className={segBtn(selectedConnectorStrokeStyle === style) + " capitalize"}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Arrowhead</SectionLabel>
          <div className="grid grid-cols-3 gap-1">
            {ARROW_HEAD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSelectedConnectorArrowHead(opt.id);
                  if (opt.id !== "none" && !selectedConnectorArrowEnd && !selectedConnectorArrowStart) {
                    setSelectedConnectorArrowEnd(true);
                  }
                }}
                aria-pressed={selectedConnectorArrowHead === opt.id}
                className={segBtn(selectedConnectorArrowHead === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setSelectedConnectorArrowStart(!selectedConnectorArrowStart)}
              aria-pressed={selectedConnectorArrowStart}
              className={segBtn(selectedConnectorArrowStart)}
            >
              Start Head
            </button>
            <button
              type="button"
              onClick={() => setSelectedConnectorArrowEnd(!selectedConnectorArrowEnd)}
              aria-pressed={selectedConnectorArrowEnd}
              className={segBtn(selectedConnectorArrowEnd)}
            >
              End Head
            </button>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[var(--su-border)]">
          <SectionLabel>Line Colour</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {CONNECTOR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedConnectorColor(c)}
                title={c}
                aria-label={`Connector color ${c}`}
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                  selectedConnectorColor === c ? "border-[var(--su-accent)] ring-2 ring-[var(--su-accent)]/40" : "border-[var(--su-border)]"
                }`}
                style={{ backgroundColor: c }}
              >
                {selectedConnectorColor === c && <Check size={12} className={c === "#F5F5F5" ? "text-[#0B0D0F]" : "text-white"} />}
              </button>
            ))}
          </div>
        </div>
      </ToolbarFlyout>

      {/* 5. STICKY NOTES FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-sticky"
        open={activeFlyout === "sticky"}
        anchorEl={flyoutAnchorEl}
        title="Sticky Notes"
        icon={<StickyNote size={14} />}
        widthClassName="w-60"
        onClose={closeFlyout}
      >
        <div className="space-y-1.5">
          <SectionLabel>Colour</SectionLabel>
          <div className="flex items-center gap-1.5 flex-wrap">
            {STICKY_COLORS.map(({ color, label }) => (
              <button
                key={color}
                type="button"
                onClick={() => {
                  setSelectedStickyColor(color);
                  setActiveTool("sticky");
                }}
                className={`w-7 h-7 rounded-[8px] border flex items-center justify-center hover:scale-110 transition-transform cursor-pointer ${
                  selectedStickyColor === color ? "border-[var(--su-text-primary)] ring-2 ring-[var(--su-accent)]/40" : "border-black/15"
                }`}
                style={{ backgroundColor: color }}
                title={label}
                aria-label={`Sticky color ${label}`}
              >
                {selectedStickyColor === color && <Check size={14} className="text-[#0B1117]" />}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Size</SectionLabel>
          <div className="grid grid-cols-3 gap-1">
            {STICKY_SIZES.map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => {
                  setSelectedStickySize(sz.id);
                  setActiveTool("sticky");
                }}
                aria-pressed={selectedStickySize === sz.id}
                className={`px-1.5 py-1.5 rounded-[8px] border text-center transition-colors cursor-pointer ${
                  selectedStickySize === sz.id
                    ? "bg-[var(--su-accent-soft)] border-[var(--su-accent)]/45 text-[var(--su-text-primary)] font-semibold"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)]"
                }`}
              >
                <span className="block text-[11px] leading-tight">{sz.label}</span>
                <span className="block text-[9px] font-mono tabular-nums text-[var(--su-text-muted)] mt-0.5">{sz.dims}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Style</SectionLabel>
          <div className="grid grid-cols-2 gap-1.5">
            {STICKY_STYLES.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setSelectedStickyStyle(st.id);
                  setActiveTool("sticky");
                }}
                aria-pressed={selectedStickyStyle === st.id}
                className={segBtn(selectedStickyStyle === st.id)}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>
      </ToolbarFlyout>

      {/* 6. TEXT FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-text"
        open={activeFlyout === "text"}
        anchorEl={flyoutAnchorEl}
        title="Text"
        icon={selectedTextRole === "heading" ? <Heading size={14} /> : <Type size={14} />}
        headerMeta={`${selectedTextFontSize}px`}
        widthClassName="w-64"
        onClose={closeFlyout}
      >
        <div className="space-y-1.5">
          <SectionLabel>Element</SectionLabel>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedTextRole("body");
                setSelectedTextFontSize(16);
                setSelectedTextBold(false);
                setActiveTool("text");
              }}
              aria-pressed={selectedTextRole === "body"}
              className={segBtn(selectedTextRole === "body")}
            >
              <Type size={13} /> Text Box
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTextRole("heading");
                setSelectedTextFontSize(28);
                setSelectedTextBold(true);
                setActiveTool("text");
              }}
              aria-pressed={selectedTextRole === "heading"}
              className={segBtn(selectedTextRole === "heading")}
            >
              <Heading size={13} /> Heading
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Font Family</SectionLabel>
          <div className="grid grid-cols-4 gap-1">
            {FONT_FAMILIES.map((ff) => (
              <button
                key={ff.id}
                type="button"
                onClick={() => setSelectedTextFontFamily(ff.id)}
                aria-pressed={selectedTextFontFamily === ff.id}
                className={segBtn(selectedTextFontFamily === ff.id) + " !px-1"}
              >
                {ff.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel right={`${selectedTextFontSize}px`}>Font Size</SectionLabel>
          <div className="flex items-center gap-1">
            {FONT_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSelectedTextFontSize(sz)}
                className={`flex-1 py-1 rounded-[6px] border text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
                  selectedTextFontSize === sz
                    ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-transparent font-bold"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel>Formatting</SectionLabel>
          <div className="grid grid-cols-6 gap-1">
            <button
              type="button"
              onClick={() => setSelectedTextBold(!selectedTextBold)}
              aria-pressed={selectedTextBold}
              title="Bold"
              aria-label="Bold"
              className={segBtn(selectedTextBold) + " !px-0"}
            >
              <Bold size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTextItalic(!selectedTextItalic)}
              aria-pressed={selectedTextItalic}
              title="Italic"
              aria-label="Italic"
              className={segBtn(selectedTextItalic) + " !px-0"}
            >
              <Italic size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTextUnderline(!selectedTextUnderline)}
              aria-pressed={selectedTextUnderline}
              title="Underline"
              aria-label="Underline"
              className={segBtn(selectedTextUnderline) + " !px-0"}
            >
              <Underline size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTextAlign("left")}
              aria-pressed={selectedTextAlign === "left"}
              title="Align Left"
              aria-label="Align Left"
              className={segBtn(selectedTextAlign === "left") + " !px-0"}
            >
              <AlignLeft size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTextAlign("center")}
              aria-pressed={selectedTextAlign === "center"}
              title="Align Center"
              aria-label="Align Center"
              className={segBtn(selectedTextAlign === "center") + " !px-0"}
            >
              <AlignCenter size={13} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedTextAlign("right")}
              aria-pressed={selectedTextAlign === "right"}
              title="Align Right"
              aria-label="Align Right"
              className={segBtn(selectedTextAlign === "right") + " !px-0"}
            >
              <AlignRight size={13} />
            </button>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[var(--su-border)]">
          <SectionLabel>Text Colour</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedTextColor(c)}
                title={c}
                aria-label={`Text color ${c}`}
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                  effectiveTextColor === c ? "border-[var(--su-accent)] ring-2 ring-[var(--su-accent)]/40" : "border-[var(--su-border)]"
                }`}
                style={{ backgroundColor: c }}
              >
                {effectiveTextColor === c && (
                  <Check size={12} className={c === "#f1f5f9" ? "text-[#0f172a]" : "text-white"} />
                )}
              </button>
            ))}
          </div>
        </div>
      </ToolbarFlyout>

      {/* 7. VECTOR TOOLS FLYOUT */}
      <ToolbarFlyout
        id="tool-flyout-vector"
        open={activeFlyout === "vector"}
        anchorEl={flyoutAnchorEl}
        title="Vector Tools"
        icon={<Compass size={14} />}
        accentClassName="text-[#39E58C]"
        headerMeta={`${vectorStrokeWidth}px`}
        widthClassName="w-68"
        onClose={closeFlyout}
      >
        <div className="space-y-1.5">
          <SectionLabel>Paths & Primitives</SectionLabel>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: "vector-pen" as ToolType, label: "Pen Path", icon: <Compass size={13} /> },
              { id: "vector-node" as ToolType, label: "Node Edit", icon: <PenTool size={13} /> },
              { id: "vector-line" as ToolType, label: "Line", icon: <Minus size={13} /> },
              { id: "vector-rect" as ToolType, label: "Rect", icon: <Square size={13} /> },
              { id: "vector-ellipse" as ToolType, label: "Ellipse", icon: <Circle size={13} /> },
              { id: "vector-polygon" as ToolType, label: "Polygon", icon: <Hexagon size={13} /> },
            ]).map((vt) => (
              <button
                key={vt.id}
                type="button"
                onClick={() => setActiveTool(vt.id)}
                aria-pressed={activeTool === vt.id}
                className={segBtn(
                  activeTool === vt.id,
                  "bg-[#39E58C] text-[#0B0D0F] border-transparent font-bold"
                ) + " !px-1.5 !py-1.5"}
              >
                {vt.icon}
                <span>{vt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel
            right={
              <button
                type="button"
                onClick={() => setVectorFillColor(vectorFillColor ? null : "#39E58C")}
                className="text-[10px] font-mono text-[#39E58C] hover:underline cursor-pointer"
              >
                {vectorFillColor ? "Clear" : "Set Fill"}
              </button>
            }
          >
            Fill
          </SectionLabel>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setVectorFillColor(null)}
              className={`w-6 h-6 rounded-[6px] border flex items-center justify-center text-[9px] font-bold cursor-pointer ${
                vectorFillColor === null ? "border-[#39E58C] bg-[#39E58C]/20 text-[#39E58C]" : "border-[var(--su-border)] text-[var(--su-text-muted)]"
              }`}
              title="No Fill (Transparent)"
            >
              Ø
            </button>
            {VECTOR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setVectorFillColor(c)}
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                  vectorFillColor === c ? "border-[#39E58C] ring-2 ring-[#39E58C]/40" : "border-[var(--su-border)]"
                }`}
                style={{ backgroundColor: c }}
                title={c}
              >
                {vectorFillColor === c && <Check size={12} className={c === "#F5F5F5" ? "text-[#0B0D0F]" : "text-white"} />}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionLabel right={`${vectorStrokeWidth}px`}>Stroke</SectionLabel>
          <div className="flex flex-wrap items-center gap-1">
            {VECTOR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setVectorStrokeColor(c)}
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                  vectorStrokeColor === c ? "border-[#39E58C] ring-2 ring-[#39E58C]/40" : "border-[var(--su-border)]"
                }`}
                style={{ backgroundColor: c }}
                title={c}
              >
                {vectorStrokeColor === c && <Check size={12} className={c === "#F5F5F5" ? "text-[#0B0D0F]" : "text-white"} />}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 pt-0.5">
            {[1, 2, 3, 4, 8].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setVectorStrokeWidth(w)}
                className={`flex-1 py-1 rounded-[6px] border text-[10px] font-mono cursor-pointer transition-colors tabular-nums ${
                  vectorStrokeWidth === w
                    ? "bg-[#39E58C] text-[#0B0D0F] border-transparent font-bold"
                    : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)]"
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <SectionLabel>Cap</SectionLabel>
            <div className="grid grid-cols-3 gap-0.5">
              {(["round", "butt", "square"] as const).map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => setVectorStrokeCap(cap)}
                  aria-pressed={vectorStrokeCap === cap}
                  className={segBtn(vectorStrokeCap === cap, "bg-[#39E58C] text-[#0B0D0F] border-transparent font-bold") + " !px-1 !py-1 !text-[10px] capitalize"}
                >
                  {cap}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <SectionLabel>Join</SectionLabel>
            <div className="grid grid-cols-3 gap-0.5">
              {(["round", "miter", "bevel"] as const).map((join) => (
                <button
                  key={join}
                  type="button"
                  onClick={() => setVectorStrokeJoin(join)}
                  aria-pressed={vectorStrokeJoin === join}
                  className={segBtn(vectorStrokeJoin === join, "bg-[#39E58C] text-[#0B0D0F] border-transparent font-bold") + " !px-1 !py-1 !text-[10px] capitalize"}
                >
                  {join}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[var(--su-border)]">
          <SectionLabel>Boolean Tools</SectionLabel>
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => onBooleanOp?.("union")}
              disabled={!canPerformBoolean}
              className="foundry-control p-1.5 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex flex-col items-center gap-0.5 cursor-pointer text-[var(--su-text-primary)]"
              title="Union (Combine paths)"
            >
              <Combine size={13} />
              <span className="text-[9px]">Union</span>
            </button>
            <button
              type="button"
              onClick={() => onBooleanOp?.("subtract")}
              disabled={!canPerformBoolean}
              className="foundry-control p-1.5 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex flex-col items-center gap-0.5 cursor-pointer text-[var(--su-text-primary)]"
              title="Subtract (Cut top from bottom)"
            >
              <Scissors size={13} />
              <span className="text-[9px]">Subtract</span>
            </button>
            <button
              type="button"
              onClick={() => onBooleanOp?.("intersect")}
              disabled={!canPerformBoolean}
              className="foundry-control p-1.5 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex flex-col items-center gap-0.5 cursor-pointer text-[var(--su-text-primary)]"
              title="Intersect (Keep overlap)"
            >
              <Layers size={13} />
              <span className="text-[9px]">Intersect</span>
            </button>
            <button
              type="button"
              onClick={() => onBooleanOp?.("exclude")}
              disabled={!canPerformBoolean}
              className="foundry-control p-1.5 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors flex flex-col items-center gap-0.5 cursor-pointer text-[var(--su-text-primary)]"
              title="Exclude (Remove overlap)"
            >
              <Split size={13} />
              <span className="text-[9px]">Exclude</span>
            </button>
          </div>
          {canConvertToPath && onConvertToPath && (
            <button
              type="button"
              onClick={() => {
                onConvertToPath();
                closeFlyout();
              }}
              className="w-full py-1.5 px-2.5 rounded-[8px] border border-[#39E58C]/40 bg-[#39E58C]/15 text-[#39E58C] text-[11px] font-semibold hover:bg-[#39E58C]/25 transition-colors cursor-pointer"
            >
              Convert Selected Shape to Path
            </button>
          )}
        </div>
      </ToolbarFlyout>

      {/* 8. REACTIONS FLYOUT (migrated to shared portal) */}
      {onSendReactionBurst && (
        <ToolbarFlyout
          id="tool-flyout-reactions"
          open={activeFlyout === "reactions"}
          anchorEl={flyoutAnchorEl}
          title="Reactions"
          icon={<Smile size={14} />}
          widthClassName="w-auto"
          onClose={closeFlyout}
        >
          <div className="flex items-center gap-1">
            {["🎉", "❤️", "🔥", "👏", "🚀", "💡", "💯"].map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSendReactionBurst(emoji);
                  closeFlyout();
                }}
                className="w-8 h-8 rounded-[8px] flex items-center justify-center hover:bg-[var(--su-glass-bg-control-hover)] hover:scale-115 transition-all text-lg cursor-pointer"
                aria-label={`React with ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </ToolbarFlyout>
      )}

      {/* 9. EMBED INTERACTIVE APP CARD FLYOUT (migrated to shared portal) */}
      {onInsertApplicationCard && (
        <ToolbarFlyout
          id="tool-flyout-apps"
          open={activeFlyout === "apps"}
          anchorEl={flyoutAnchorEl}
          title="Embed Interactive App Card"
          icon={<Layers size={14} />}
          widthClassName="w-64"
          onClose={closeFlyout}
        >
          <div className="foundry-scroll-area max-h-[340px] overflow-y-auto pr-0.5 flex flex-col gap-2">
            {(
              [
                { id: "study", label: "Study & Video" },
                { id: "planning", label: "Planning & Workflow" },
                { id: "presentation", label: "Presentations" },
                { id: "knowledge", label: "Knowledge & Notebooks" },
                { id: "timer", label: "Focus & Deadlines" },
              ] as const
            ).map((cat) => {
              const items = CANVAS_SUPPORTED_APPS.filter((a) => a.category === cat.id);
              if (items.length === 0) return null;
              return (
                <div key={cat.id} className="space-y-0.5">
                  <div className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--su-text-muted)]">
                    {cat.label}
                  </div>
                  {items.map((app) => (
                    <button
                      key={app.appId}
                      type="button"
                      onClick={() => {
                        onInsertApplicationCard(app.appId);
                        closeFlyout();
                      }}
                      title={app.summary}
                      className="w-full px-2.5 py-1.5 rounded-[8px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: app.accentColor }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{app.name}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </ToolbarFlyout>
      )}
    </div>
  );
};
