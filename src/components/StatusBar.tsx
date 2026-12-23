import React, { useState, useCallback, useEffect, useRef } from "react";
import { BoardElement, Viewport, ToolType, ViewMode } from "../types";
import { screenToWorld } from "../utils/canvasMath";
import {
  Grid,
  Magnet,
  Maximize2,
  ZoomIn,
  ZoomOut,
  Map,
  RotateCcw,
  Sparkles,
  ChevronDown,
  RotateCw,
  HelpCircle,
} from "lucide-react";
import {
  workspaceArrangementEngine,
  ARRANGEMENT_MODE_LABELS,
  ARRANGEMENT_MODE_DESCRIPTIONS,
  ARRANGEMENT_SCOPE_LABELS,
  ArrangementMode,
  ArrangementScope,
} from "../services/workspace/WorkspaceArrangementEngine";
import {
  smartFitCalculator,
  FIT_MODE_LABELS,
  FitMode,
} from "../services/workspace/SmartFitCalculator";
import { workspaceLayoutTransaction } from "../services/workspace/WorkspaceLayoutTransaction";
import type { SaveStatus } from "../services/SaveStateManager";

interface StatusBarProps {
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  elements: BoardElement[];
  selectedElements: BoardElement[];
  activeTool: ToolType;
  gridEnabled: boolean;
  setGridEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  snapEnabled: boolean;
  setSnapEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  guidesEnabled: boolean;
  setGuidesEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  showMinimap: boolean;
  setShowMinimap: React.Dispatch<React.SetStateAction<boolean>>;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  connectionStatus: "connected" | "connecting" | "offline";
  activeUsersCount: number;
  onFitToScreen: () => void;
  onResetZoom: () => void;
  onToggleShortcuts?: () => void;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  onOpenSaveRecovery?: () => void;
  isDarkMode?: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  viewport,
  setViewport,
  elements,
  selectedElements,
  activeTool,
  gridEnabled,
  setGridEnabled,
  snapEnabled,
  setSnapEnabled,
  guidesEnabled,
  setGuidesEnabled,
  showMinimap,
  setShowMinimap,
  viewMode,
  setViewMode,
  connectionStatus,
  activeUsersCount,
  onFitToScreen,
  onResetZoom,
  onToggleShortcuts,
  saveStatus,
  lastSavedAt,
  onOpenSaveRecovery,
  isDarkMode = false,
}) => {
  const [showArrangeMenu, setShowArrangeMenu] = useState(false);
  const [showFitMenu, setShowFitMenu] = useState(false);
  const [arrangeScope, setArrangeScope] = useState<ArrangementScope>("workspace");
  const [isArranging, setIsArranging] = useState(false);
  const [slateBridge, setSlateBridge] = useState<{ status: string; mode: string }>({
    status: "disconnected",
    mode: "standalone",
  });
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number; over: boolean }>({
    x: 0,
    y: 0,
    over: false,
  });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  // D1: reflect the Slate education bridge status (dispatched by slateEduBridge).
  useEffect(() => {
    const onStatus = (e: Event) => {
      const d = (e as CustomEvent).detail as { status?: string; mode?: string } | undefined;
      if (d?.status) setSlateBridge({ status: d.status, mode: d.mode || "standalone" });
    };
    window.addEventListener("slate-edu:status", onStatus);
    return () => window.removeEventListener("slate-edu:status", onStatus);
  }, []);

  // C2: live world coordinates, shown only while the pointer is over the canvas.
  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const over = !!(e.target as HTMLElement | null)?.closest?.("#infinite-canvas-viewport");
        const v = viewportRef.current;
        const world = screenToWorld(e.clientX, e.clientY, v);
        setCursorInfo({
          x: Math.round(world.x),
          y: Math.round(world.y),
          over,
        });
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const handleArrange = useCallback(async (mode: ArrangementMode) => {
    setIsArranging(true);
    setShowArrangeMenu(false);
    try {
      await workspaceArrangementEngine.arrange(mode, arrangeScope);
    } finally {
      setIsArranging(false);
    }
  }, [arrangeScope]);

  const handleGrid = useCallback(() => {
    setShowArrangeMenu(false);
    workspaceArrangementEngine.gridArrangeSelected();
  }, []);

  // Shift+G: arrange selected canvas objects into a grid (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "g") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      workspaceArrangementEngine.gridArrangeSelected();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleFit = useCallback(async (mode: FitMode) => {
    setShowFitMenu(false);
    await smartFitCalculator.fit(mode);
  }, []);

  const handleWorkspaceUndo = useCallback(async () => {
    await workspaceLayoutTransaction.undo();
  }, []);

  const handleWorkspaceRedo = useCallback(async () => {
    await workspaceLayoutTransaction.redo();
  }, []);

  // Zoom helpers
  const handleZoom = (factor: number) => {
    setViewport((prev) => {
      const newZoom = Math.max(0.1, Math.min(4.0, prev.zoom * factor));
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      return {
        zoom: newZoom,
        x: cx - (cx - prev.x) * (newZoom / prev.zoom),
        y: cy - (cy - prev.y) * (newZoom / prev.zoom),
      };
    });
  };

  const getToolDisplayName = (tool: ToolType) => {
    switch (tool) {
      case "select":
        return "Select (V)";
      case "hand":
        return "Pan Hand (H)";
      case "draw":
        return "Draw Brush (B)";
      case "eraser":
        return "Eraser (E)";
      case "vector-node":
        return "Vector Node Edit (A)";
      case "vector-pen":
        return "Bézier Pen (P)";
      case "vector-line":
        return "Vector Line (L)";
      case "vector-rect":
        return "Vector Rectangle (R)";
      case "vector-ellipse":
        return "Vector Ellipse (O)";
      case "sticky":
        return "Sticky Note (S)";
      case "shape":
        return "Shape (R)";
      case "connector":
        return "Connector (C)";
      case "text":
        return "Text Box (T)";
      case "frame":
        return "Frame Container (F)";
      case "comment":
        return "Comment Pin (C)";
      case "eyedropper":
        return "Eyedropper (I)";
      default:
        return tool;
    }
  };

  const syncColor =
    connectionStatus === "connected"
      ? "#39E58C"
      : connectionStatus === "connecting"
      ? "#F59E0B"
      : "#F87171";
  const syncLabel =
    connectionStatus === "connected"
      ? "Sync: Realtime"
      : connectionStatus === "connecting"
      ? "Sync: Connecting"
      : "Sync: Offline";

  // Same palette as the retired floating "Slate connected" badge.
  const slateColors: Record<string, string> = {
    connected: "#3fb950",
    synchronizing: "#d29922",
    disconnected: "#8b949e",
    error: "#f85149",
  };
  const slateColor = slateColors[slateBridge.status] || "#8b949e";

  return (
    <div
      id="canvas-bottom-dock"
      className="fixed bottom-4 inset-x-5 z-[175] flex items-center justify-between pointer-events-none select-none"
    >
      {/* Left Bar: Status & Coordinates Bar */}
      <div
        className={`foundry-panel pointer-events-auto flex items-center gap-3 px-3 py-1.5 rounded-lg text-xs transition-colors ${
          isDarkMode
            ? "sg-surface sg-layer-floating text-[#9CA3AF]"
            : "border bg-[#F2EFE7]/90 border-[#C7AE82]/60 text-[#17191C] backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
        }`}
      >
        {/* Active Tool Badge */}
        <div
          className="flex items-center gap-1.5 font-medium"
          title={
            cursorInfo.over
              ? `${getToolDisplayName(activeTool)} — X: ${cursorInfo.x} Y: ${cursorInfo.y}`
              : getToolDisplayName(activeTool)
          }
        >
          <span className="w-2 h-2 rounded-full bg-[#39E58C]" />
          <span className={`font-semibold ${isDarkMode ? "text-[#E8EAED]" : "text-[#17191C]"}`}>
            {getToolDisplayName(activeTool)}
          </span>
        </div>

        {/* Selected Objects Info — only while something is selected */}
        {selectedElements.length > 0 && (
          <div className="text-[11px] text-[#9CA3AF] tabular-nums">
            {selectedElements.length === 1
              ? `1 item (${selectedElements[0].type})`
              : `${selectedElements.length} items selected`}
          </div>
        )}

        {/* Canvas World Coordinates — only while the pointer is over the canvas */}
        {cursorInfo.over && (
          <div className="font-mono text-[11px] text-[#9CA3AF] tabular-nums hidden sm:block">
            X: {cursorInfo.x} Y: {cursorInfo.y}
          </div>
        )}

        {/* Truthful Sync status — compact dot + count */}
        <div
          className="flex items-center gap-1.5 text-[11px] font-medium hidden md:flex"
          role="status"
          aria-label={`${syncLabel} — ${activeUsersCount} on board`}
          title={`${syncLabel} — ${activeUsersCount} on board`}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: syncColor }} />
          <span className="tabular-nums" style={{ color: syncColor }}>{activeUsersCount}</span>
        </div>

        {/* Slate education bridge status (replaces the floating badge) */}
        {slateBridge.mode !== "standalone" && (
          <div
            className="flex items-center gap-1.5 text-[11px] font-medium"
            role="status"
            aria-label={`Slate bridge ${slateBridge.status}`}
            title={`Slate bridge: ${slateBridge.status} (${slateBridge.mode})`}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: slateColor }} />
            <span style={{ color: slateColor }}>Slate</span>
          </div>
        )}

        {/* UI-STD-001 Phase 8 — compact, acknowledgment-backed save state. */}
        {onOpenSaveRecovery && (
          <button
            onClick={onOpenSaveRecovery}
            className="flex items-center gap-1.5 text-[11px] font-medium px-1.5 py-0.5 rounded-md hover:bg-[#292C30] cursor-pointer"
            title={`Save state: ${saveStatus || "saved"}${lastSavedAt ? ` · confirmed ${new Date(lastSavedAt).toLocaleTimeString()}` : ""}`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{
                backgroundColor:
                  saveStatus === "saved" ? "#39E58C" :
                  saveStatus === "failed" || saveStatus === "conflict" ? "#F87171" :
                  saveStatus === "offline" ? "#9CA3AF" : "#FBBF24",
              }}
            />
            <span style={{ color: saveStatus === "saved" ? "#39E58C" : saveStatus === "failed" || saveStatus === "conflict" ? "#F87171" : "#FBBF24" }}>
              {(saveStatus || "saved").toUpperCase()}
            </span>
          </button>
        )}

        {/* Quick Shortcut Hint */}
        {onToggleShortcuts && (
          <button
            onClick={onToggleShortcuts}
            className="foundry-icon-button rounded-md hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] transition-colors cursor-pointer"
            title="Keyboard Shortcuts & Hints (?)"
          >
            <HelpCircle size={13} />
          </button>
        )}
      </div>

      {/* CENTER: View Mode Switcher — hidden while the PresentationBar owns the centre slot */}
      {viewMode !== "presentation" && (
      <div className="sg-dock-center pointer-events-auto absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        {/* View Mode Pill */}
        <div
          className="foundry-panel sg-surface sg-layer-floating flex items-center gap-0.5 p-0.5 rounded-lg text-[11px] font-semibold"
        >
          <button
            onClick={() => setViewMode("flat")}
            className={`foundry-control px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              viewMode === "flat"
                ? "bg-[#292C30] text-[#E8EAED] shadow-xs"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#1a1d20]"
            }`}
            title="2D Canvas Flat Mode"
          >
            FLAT
          </button>
          <button
            onClick={() => setViewMode("presentation")}
            className={`foundry-control px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              viewMode === "presentation"
                ? "bg-[#39E58C] text-[#0B0D0F] shadow-xs font-bold"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#1a1d20]"
            }`}
            title="Slide Deck Presentation Mode"
          >
            SLIDES
          </button>
        </div>
      </div>
      )}

      {/* Right Control Bar: GRID | SNAP | GUIDES | ZOOM | MINIMAP */}
      <div className="pointer-events-auto flex items-center gap-2">
        <div
          className={`foundry-panel flex items-center gap-1 p-1 rounded-lg text-xs transition-colors ${
            isDarkMode
              ? "sg-surface sg-layer-floating text-[#9CA3AF]"
              : "border bg-[#F2EFE7]/90 border-[#C7AE82]/60 text-[#17191C] backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
          }`}
        >
          {/* GRID toggle button */}
          <button
            onClick={() => setGridEnabled((prev) => !prev)}
            className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              gridEnabled
                ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
            }`}
            title="Toggle Canvas Grid Dots"
          >
            <Grid size={13} />
            <span className="text-[11px]">GRID</span>
          </button>

          {/* SNAP toggle button */}
          <button
            onClick={() => setSnapEnabled((prev) => !prev)}
            className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              snapEnabled
                ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
            }`}
            title="Toggle Snapping to Elements & Grid"
          >
            <Magnet size={13} />
            <span className="text-[11px]">SNAP</span>
          </button>

          {/* GUIDES toggle button */}
          <button
            onClick={() => setGuidesEnabled((prev) => !prev)}
            className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              guidesEnabled
                ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
            }`}
            title="Toggle Smart Alignment Guides"
          >
            <span className="text-[11px]">GUIDES</span>
          </button>

          <span className="opacity-20 mx-0.5" aria-hidden="true">|</span>

          {/* Zoom Out [-] */}
          <button
            onClick={() => handleZoom(0.8)}
            className="foundry-icon-button rounded-md hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] transition-colors cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut size={13} />
          </button>

          {/* 100% / Reset Zoom Clickable Label */}
          <button
            onClick={onResetZoom}
            className={`px-2 py-0.5 text-xs font-mono font-bold hover:bg-[#292C30] rounded-md transition-colors cursor-pointer tabular-nums ${
              isDarkMode ? "text-[#E8EAED]" : "text-[#17191C]"
            }`}
            title="Reset Zoom to 100% (0)"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>

          {/* Zoom In [+] */}
          <button
            onClick={() => handleZoom(1.25)}
            className="foundry-icon-button rounded-md hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] transition-colors cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn size={13} />
          </button>

          {/* Fit Screen */}
          <button
            onClick={onFitToScreen}
            className="foundry-icon-button rounded-md hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] transition-colors cursor-pointer"
            title="Fit to Content (Shift+1)"
          >
            <Maximize2 size={13} />
          </button>

          <span className="opacity-20 mx-0.5" aria-hidden="true">|</span>

          {/* MINIMAP Toggle */}
          <button
            onClick={() => setShowMinimap((prev) => !prev)}
            className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              showMinimap
                ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
            }`}
            title="Toggle Minimap View"
          >
            <Map size={13} />
            <span className="text-[11px]">MINIMAP</span>
          </button>

          <span className="opacity-20 mx-0.5" aria-hidden="true">|</span>

          {/* AI ARRANGE dropdown */}
          <div className="relative">
            {showArrangeMenu && (
              <div className="foundry-menu absolute bottom-full right-0 mb-2 sg-surface sg-layer-popover w-72 rounded-lg text-xs animate-in fade-in slide-in-from-bottom-2 z-50">
                <div className="flex items-center justify-between px-3 py-2 border-b border-[#35383C]">
                  <span className="font-semibold text-[#E8EAED] flex items-center gap-1.5">
                    <Sparkles size={12} className="text-[#BCE5F8]" />
                    AI Arrange
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={handleWorkspaceUndo}
                      disabled={!workspaceLayoutTransaction.canUndo()}
                      className="p-1 rounded hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Undo last arrangement"
                    >
                      <RotateCcw size={11} />
                    </button>
                    <button
                      onClick={handleWorkspaceRedo}
                      disabled={!workspaceLayoutTransaction.canRedo()}
                      className="p-1 rounded hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Redo arrangement"
                    >
                      <RotateCw size={11} />
                    </button>
                  </div>
                </div>
                {/* Scope tabs */}
                <div className="flex items-center gap-1 px-2 pt-2 pb-1">
                  {(["canvas_only", "windows_only", "workspace"] as ArrangementScope[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setArrangeScope(s)}
                      className={`flex-1 py-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                        arrangeScope === s
                          ? "bg-[#292C30] text-[#E8EAED]"
                          : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#1a1d20]"
                      }`}
                    >
                      {ARRANGEMENT_SCOPE_LABELS[s]}
                    </button>
                  ))}
                </div>
                {/* Mode list */}
                <div className="p-1.5 space-y-0.5">
                  <button
                    onClick={handleGrid}
                    className="w-full text-left px-2.5 py-2 rounded-md hover:bg-[#292C30] transition-colors cursor-pointer border border-[#BCE5F8]/30 mb-1"
                    title="Shift+G"
                  >
                    <div className="font-semibold text-[#E8EAED] text-[11px]">Grid (selected items) <span className="opacity-50 font-normal">Shift+G</span></div>
                    <div className="text-[10px] text-[#9CA3AF] mt-0.5">Tidy the selected objects into rows and columns, keeping each size</div>
                  </button>
                  {(["auto", "balanced", "focus", "classroom", "research", "presentation", "spatial", "custom"] as ArrangementMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => handleArrange(mode)}
                      disabled={isArranging}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[#292C30] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <div className="font-semibold text-[#E8EAED] text-[11px]">{ARRANGEMENT_MODE_LABELS[mode]}</div>
                      <div className="text-[10px] text-[#9CA3AF] mt-0.5">{ARRANGEMENT_MODE_DESCRIPTIONS[mode]}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              onClick={() => { setShowArrangeMenu((p) => !p); setShowFitMenu(false); }}
              className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                showArrangeMenu
                  ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                  : isArranging
                  ? "text-[#BCE5F8] animate-pulse"
                  : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
              }`}
              title="AI Arrange workspace (Windows, Canvas, or Both)"
            >
              <Sparkles size={13} />
              <span className="text-[11px]">ARRANGE</span>
              <ChevronDown size={10} className={showArrangeMenu ? "rotate-180 transition-transform" : ""} />
            </button>
          </div>

          {/* SMART FIT dropdown */}
          <div className="relative">
            {showFitMenu && (
              <div className="foundry-menu absolute bottom-full right-0 mb-2 sg-surface sg-layer-popover w-52 rounded-lg text-xs animate-in fade-in slide-in-from-bottom-2 z-50">
                <div className="px-3 py-2 border-b border-[#35383C]">
                  <span className="font-semibold text-[#E8EAED] flex items-center gap-1.5">
                    <Maximize2 size={12} className="text-[#BCE5F8]" />
                    Smart Fit
                  </span>
                </div>
                <div className="p-1.5 space-y-0.5">
                  {(["smart_fit", "fit_all", "fit_selection", "fit_windows", "fit_content", "fit_active", "restore_previous"] as FitMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => handleFit(mode)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[#292C30] text-[#9CA3AF] hover:text-[#E8EAED] transition-colors cursor-pointer font-medium text-[11px]"
                    >
                      {FIT_MODE_LABELS[mode]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button
              onClick={() => { setShowFitMenu((p) => !p); setShowArrangeMenu(false); }}
              className={`foundry-control px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                showFitMenu
                  ? "bg-[#BCE5F8] text-[#0B0D0F] shadow-xs"
                  : "text-[#9CA3AF] hover:text-[#E8EAED] hover:bg-[#292C30]"
              }`}
              title="Smart Fit canvas viewport"
            >
              <Maximize2 size={13} />
              <span className="text-[11px]">FIT</span>
              <ChevronDown size={10} className={showFitMenu ? "rotate-180 transition-transform" : ""} />
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
