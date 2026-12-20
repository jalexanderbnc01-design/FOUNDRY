import React, { useState, useCallback } from "react";
import { BoardElement, Viewport, ToolType, ViewMode } from "../types";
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
  cursorWorldPos?: { x: number; y: number };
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
  cursorWorldPos = { x: 0, y: 0 },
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

  const handleArrange = useCallback(async (mode: ArrangementMode) => {
    setIsArranging(true);
    setShowArrangeMenu(false);
    try {
      await workspaceArrangementEngine.arrange(mode, arrangeScope);
    } finally {
      setIsArranging(false);
    }
  }, [arrangeScope]);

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

  return (
    <div
      id="canvas-bottom-dock"
      className="fixed bottom-4 inset-x-5 z-[175] flex items-center justify-between pointer-events-none select-none"
    >
      {/* Left Bar: Status & Coordinates Bar */}
      <div
        className={`foundry-panel pointer-events-auto flex items-center gap-3 px-3 py-1.5 rounded-lg border backdrop-blur-md shadow-lg text-xs transition-colors ${
          isDarkMode
            ? "bg-[#17191C]/95 border-[#35383C] text-[#9CA3AF] shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
            : "bg-[#F2EFE7]/90 border-[#C7AE82]/60 text-[#17191C] shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
        }`}
      >
        {/* Active Tool Badge */}
        <div className="flex items-center gap-1.5 font-medium">
          <span className="w-2 h-2 rounded-full bg-[#39E58C]" />
          <span className={`font-semibold ${isDarkMode ? "text-[#E8EAED]" : "text-[#17191C]"}`}>
            {getToolDisplayName(activeTool)}
          </span>
        </div>

        <span className="opacity-30">|</span>

        {/* Selected Objects Info */}
        <div className="text-[11px] text-[#9CA3AF] tabular-nums">
          {selectedElements.length === 0
            ? "No selection"
            : selectedElements.length === 1
            ? `1 item (${selectedElements[0].type})`
            : `${selectedElements.length} items selected`}
        </div>

        <span className="opacity-30">|</span>

        {/* Canvas World Coordinates */}
        <div className="font-mono text-[11px] text-[#9CA3AF] tabular-nums hidden sm:block">
          X: {Math.round(cursorWorldPos.x)} Y: {Math.round(cursorWorldPos.y)}
        </div>

        <span className="opacity-30 hidden sm:inline">|</span>

        {/* Truthful Sync status */}
        <div className="flex items-center gap-1.5 text-[11px] font-medium hidden md:flex">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: syncColor }} />
          <span style={{ color: syncColor }}>{syncLabel}</span>
          <span className="text-[#9CA3AF] tabular-nums">({activeUsersCount} on board)</span>
        </div>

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

      {/* CENTER: View Mode Switcher — absolutely centered to avoid Minimap zoom bar overlap */}
      <div className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        {/* View Mode Pill */}
        <div
          className="foundry-panel flex items-center gap-0.5 p-0.5 rounded-lg border border-[#35383C] text-[11px] font-semibold backdrop-blur-md shadow-lg"
          style={{ background: "rgba(23,25,28,0.95)" }}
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

      {/* Right Control Bar: GRID | SNAP | GUIDES | ZOOM | MINIMAP */}
      <div className="pointer-events-auto flex items-center gap-2">
        <div
          className={`foundry-panel flex items-center gap-1 p-1 rounded-lg border backdrop-blur-md shadow-lg text-xs transition-colors ${
            isDarkMode
              ? "bg-[#17191C]/95 border-[#35383C] text-[#9CA3AF] shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
              : "bg-[#F2EFE7]/90 border-[#C7AE82]/60 text-[#17191C] shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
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

          <span className="opacity-20 mx-0.5">|</span>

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

          <span className="opacity-20 mx-0.5">|</span>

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

          <span className="opacity-20 mx-0.5">|</span>

          {/* AI ARRANGE dropdown */}
          <div className="relative">
            {showArrangeMenu && (
              <div className="foundry-menu absolute bottom-full right-0 mb-2 w-72 rounded-lg border border-[#35383C] bg-[#17191C]/98 backdrop-blur-md shadow-xl text-xs animate-in fade-in slide-in-from-bottom-2 z-50">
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
              <div className="foundry-menu absolute bottom-full right-0 mb-2 w-52 rounded-lg border border-[#35383C] bg-[#17191C]/98 backdrop-blur-md shadow-xl text-xs animate-in fade-in slide-in-from-bottom-2 z-50">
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
