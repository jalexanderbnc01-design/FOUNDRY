import React, { useEffect, useState } from "react";
import { FloatingPanelFrame, useFloatingWindow } from "./FloatingPanelFrame";

const PROPERTIES_WINDOW_ID = "properties-panel";
import { BoardElement, Viewport, ElementType, DocumentDisplayMode } from "../types";
import { buildDisplayModeSwitchPatch, withDisplaySizeRecord, DOCUMENT_DISPLAY_MODES } from "../utils/displaySizes";
import type { SaveStatus } from "../services/SaveStateManager";
import { windowManager } from "../services/WindowManager";
import { DocumentSyncSection } from "./DocumentSyncSection";
import { THEME, EARTH_STICKY_COLORS, EARTH_BRUSH_COLORS, EARTH_VECTOR_COLORS } from "../theme";
import {
  X,
  Layers,
  Sliders,
  Layout,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Copy,
  Trash2,
  BringToFront,
  SendToBack,
  ArrowUp,
  ArrowDown,
  RotateCw,
  Maximize2,
  Group,
  Ungroup,
  PenTool,
  Wand2,
  Compass,
  MessageSquare,
  FileText,
  Code2,
  Check,
  Search,
  Sparkles,
  Palette,
  Square,
  Circle,
  HelpCircle,
} from "lucide-react";

interface PropertiesPanelProps {
  selectedElements: BoardElement[];
  elements: BoardElement[];
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  onUpdateElement: (id: string, partial: Partial<BoardElement>) => void;
  onBatchUpdateElements: (updated: BoardElement[]) => void;
  onDeleteElements: (ids: string[]) => void;
  onDuplicateElements: (elements: BoardElement[]) => void;
  onGroupElements?: () => void;
  onUngroupElements?: () => void;
  onConvertToVector?: (id: string) => void;
  onConvertToPath?: (id: string) => void;
  onEditNodes?: (id: string) => void;
  onRasterize?: (elements: BoardElement[]) => void;
  setSelectedIds: (ids: string[]) => void;
  isOpen: boolean;
  onClose: () => void;
  isDarkMode?: boolean;
  // UI-STD-001 Phase 7 — save status backed by server persistence acks.
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
}

const COLOR_SWATCHES = [
  "#E7E2D8", // Warm off-white
  "#C7AE82", // Sand
  "#E5D28E", // Sand sticky
  "#A7C5C2", // Mist
  "#B2C9A5", // Light Sage
  "#7E9B78", // Sage
  "#60745A", // Moss
  "#557C7B", // Muted ocean
  "#B87557", // Clay
  "#D3A08D", // Clay rose
  "#C4934B", // Ochre
  "#A55445", // Brick
  "#39433F", // Stone gray
  "#222427", // Warm graphite
  "#0B1117", // Charcoal navy
];

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  selectedElements,
  elements,
  viewport,
  setViewport,
  onUpdateElement,
  onBatchUpdateElements,
  onDeleteElements,
  onDuplicateElements,
  onGroupElements,
  onUngroupElements,
  onConvertToVector,
  onConvertToPath,
  onEditNodes,
  onRasterize,
  setSelectedIds,
  isOpen,
  onClose,
  isDarkMode = false,
  saveStatus,
  lastSavedAt,
}) => {
  const [activeTab, setActiveTab] = useState<"properties" | "layers" | "frames">(
    selectedElements.length > 0 ? "properties" : "layers"
  );
  const [layerSearch, setLayerSearch] = useState("");
  const [layerFilter, setLayerFilter] = useState<string>("all");

  // The Properties panel is fixed to the right edge. Re-evaluate only
  // automatic floating-window placement when it opens or closes; manually
  // positioned windows are left untouched.
  useEffect(() => {
    windowManager.refreshAutoPlacement();
    return () => windowManager.refreshAutoPlacement();
  }, []);

  const winState = useFloatingWindow({
    windowId: PROPERTIES_WINDOW_ID,
    appId: "properties-panel",
    title: "Properties",
    defaultPosition: () => ({ x: Math.max(20, window.innerWidth - 336), y: 72 }),
    defaultSize: () => ({ width: 320, height: Math.max(360, window.innerHeight - 72 - 64) }),
    zOffset: 0,
  });
  // The panel is mounted only while open; make the managed window visible with it.
  useEffect(() => {
    if (!isOpen) return;
    windowManager.open(PROPERTIES_WINDOW_ID);
    // Other auto-placed panels dodge this one, but only once it is actually painted: re-evaluate
    // after React has shown it (its DOM rect is what the obstacle query reads).
    const t1 = window.setTimeout(() => windowManager.refreshAutoPlacement(), 60);
    const t2 = window.setTimeout(() => windowManager.refreshAutoPlacement(), 250);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [isOpen]);

  if (!isOpen) return null;

  const primary = selectedElements[0];
  const isMulti = selectedElements.length > 1;

  // Jump canvas to an element
  const jumpToElement = (el: BoardElement) => {
    setSelectedIds([el.id]);
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    setViewport((prev) => ({
      ...prev,
      x: cx - (el.x + el.width / 2) * prev.zoom,
      y: cy - (el.y + el.height / 2) * prev.zoom,
    }));
  };

  // Filtered layers list
  const framesList = elements.filter((el) => el.type === "frame");
  const filteredLayers = elements
    .filter((el) => {
      if (layerFilter === "frames") return el.type === "frame";
      if (layerFilter === "notes") return el.type === "sticky" || el.type === "text";
      if (layerFilter === "drawing") return el.type === "draw" || el.type === "freehand";
      if (layerFilter === "vectors") return el.type === "vectorPath" || el.type === "shape";
      if (layerFilter === "html") return el.type === "html";
      if (layerFilter === "comments") return el.type === "comment";
      return true;
    })
    .filter((el) => {
      if (!layerSearch.trim()) return true;
      const query = layerSearch.toLowerCase();
      return (
        (el.title && el.title.toLowerCase().includes(query)) ||
        (el.content && el.content.toLowerCase().includes(query)) ||
        el.type.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));

  const getElementTypeLabel = (el: BoardElement) => {
    if (el.type === "sticky") return "Sticky Note";
    if (el.type === "shape") return `Shape (${el.shapeType || "rect"})`;
    if (el.type === "draw" || el.type === "freehand") return "Freehand Stroke";
    if (el.type === "vectorPath") return "Vector Path";
    if (el.type === "frame") return "Frame Container";
    if (el.type === "html") return "HTML Card";
    if (el.type === "comment") return "Comment Pin";
    if (el.type === "connector") return "Connector / Arrow";
    if (el.type === "text") return "Text Block";
    if (el.type === "image") return "Image Asset";
    return el.type.toUpperCase();
  };

  return (
    <FloatingPanelFrame
      id="right-properties-panel"
      windowId={PROPERTIES_WINDOW_ID}
      winState={winState}
      title="Properties"
      icon={<Sliders size={13} />}
      onClose={onClose}
      minWidth={280}
      minHeight={320}
      expandedMaxWidth={560}
      variant="standard"
      headerClassName=""
      textClassName="text-[var(--su-text-primary)]"
      bodyClassName="flex-1 min-h-0 flex flex-col overflow-hidden select-none"
    >
      {/* Top Header & Tab Navigation */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--su-border)]">
        <div className="flex items-center gap-1 p-0.5 rounded-lg text-xs font-semibold bg-[var(--su-glass-bg-control)] border border-[var(--su-border)]">
          <button
            onClick={() => setActiveTab("properties")}
            className={`foundry-control px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
              activeTab === "properties"
                ? "bg-[var(--su-bg-elevated)] text-[var(--su-text-primary)] shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
          >
            Properties
          </button>
          <button
            onClick={() => setActiveTab("layers")}
            className={`foundry-control px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
              activeTab === "layers"
                ? "bg-[var(--su-bg-elevated)] text-[var(--su-text-primary)] shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
          >
            <span>Layers</span>
            <span className="text-[10px] opacity-70 tabular-nums">({elements.length})</span>
          </button>
          <button
            onClick={() => setActiveTab("frames")}
            className={`foundry-control px-2.5 py-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
              activeTab === "frames"
                ? "bg-[var(--su-bg-elevated)] text-[var(--su-text-primary)] shadow-xs"
                : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
          >
            <span>Frames</span>
            <span className="text-[10px] opacity-70 tabular-nums">({framesList.length})</span>
          </button>
        </div>

      </div>

      {/* Tab 1: Contextual Properties Panel */}
      {activeTab === "properties" && (
        <div className="flex-1 foundry-scroll-area overflow-y-auto p-4 space-y-4 text-xs">
          {/* Phase 5 — board-level Document Sync section (document cards only). */}
          <DocumentSyncSection
            elements={elements}
            selectedElements={selectedElements}
            isDarkMode={isDarkMode}
            onJumpToElement={jumpToElement}
          />
          {selectedElements.length === 0 ? (
            !elements.some((el) => el.type === "document-card" && el.slateDocument) && (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--su-text-muted)]">
              <Sliders size={32} className="stroke-[1.5] mb-2 opacity-50" />
              <p className="font-semibold text-[var(--su-text-primary)]">No object selected</p>
              <p className="text-[11px] text-[var(--su-text-secondary)] mt-1 max-w-[200px]">
                Click any note, shape, vector, drawing, or frame on the board to view and edit its properties.
              </p>
            </div>
            )
          ) : (
            <>
              {/* Type Badge & Quick Actions */}
              <div className="flex items-center justify-between pb-2 border-b border-[var(--su-border)]">
                <span className="px-2 py-0.5 rounded-md font-mono font-semibold tracking-wide uppercase text-[10px] bg-[var(--su-accent-soft)] text-[var(--su-text-link)] border border-[var(--su-border)]">
                  {isMulti ? `${selectedElements.length} OBJECTS SELECTED` : getElementTypeLabel(primary)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      const allLocked = selectedElements.every((el) => el.locked);
                      onBatchUpdateElements(
                        selectedElements.map((el) => ({ ...el, locked: !allLocked }))
                      );
                    }}
                    className={`sg-icon-button !w-7 !h-7 ${
                      selectedElements.some((el) => el.locked)
                        ? "!bg-[var(--su-warning-soft)] !text-[var(--su-warning)]"
                        : ""
                    }`}
                    title={selectedElements.some((el) => el.locked) ? "Unlock" : "Lock"}
                  >
                    {selectedElements.some((el) => el.locked) ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                  <button
                    onClick={() => onDuplicateElements(selectedElements)}
                    className="sg-icon-button !w-7 !h-7"
                    title="Duplicate (Ctrl+D)"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    onClick={() => onDeleteElements(selectedElements.map((el) => el.id))}
                    className="sg-icon-button !w-7 !h-7 hover:!bg-[var(--su-error-soft)] hover:!text-[var(--su-error)]"
                    title="Delete (Del)"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* Freehand Stroke: Convert to Vector Action Button */}
              {!isMulti && (primary.type === "draw" || primary.type === "freehand") && onConvertToVector && (
                <div className="p-2.5 rounded-lg bg-[var(--su-success-soft)] border border-[var(--su-border)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Compass size={16} className="text-[var(--su-success)]" />
                    <div>
                      <h4 className="font-semibold text-[11px] text-[var(--su-text-primary)]">Convert to Vector</h4>
                      <p className="text-[10px] text-[var(--su-text-secondary)]">Make stroke editable with Bézier points</p>
                    </div>
                  </div>
                  <button
                    onClick={() => onConvertToVector(primary.id)}
                    className="su-btn su-btn--primary !min-h-7 !px-2.5 !text-[11px]"
                  >
                    Convert
                  </button>
                </div>
              )}

              {/* Vector Shape: Edit Nodes & Convert to Path Action */}
              {!isMulti && primary.type === "shape" && onConvertToPath && (
                <div className="p-2.5 rounded-lg bg-[var(--su-accent-soft)] border border-[var(--su-border)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PenTool size={16} className="text-[var(--su-text-link)]" />
                    <div>
                      <h4 className="font-semibold text-[11px] text-[var(--su-text-primary)]">Convert to Path</h4>
                      <p className="text-[10px] text-[var(--su-text-secondary)]">Unlock node-level vector editing</p>
                    </div>
                  </div>
                  <button
                    onClick={() => onConvertToPath(primary.id)}
                    className="su-btn su-btn--primary !min-h-7 !px-2.5 !text-[11px]"
                  >
                    Convert
                  </button>
                </div>
              )}

              {/* Vector Path: Edit Nodes Button */}
              {!isMulti && primary.type === "vectorPath" && onEditNodes && (
                <button
                  onClick={() => onEditNodes(primary.id)}
                  className="su-btn su-btn--primary w-full"
                >
                  <PenTool size={14} />
                  <span>Edit Vector Nodes (A)</span>
                </button>
              )}

              {/* Geometry: Position & Size */}
              <div className="space-y-2">
                <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Layout & Transform</span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">X</span>
                    <input
                      type="number"
                      disabled={primary.lockPosition}
                      title={primary.lockPosition ? "Position locked" : undefined}
                      value={Math.round(primary.x)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        onUpdateElement(primary.id, { x: val });
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)] disabled:opacity-40"
                    />
                  </div>
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">Y</span>
                    <input
                      type="number"
                      disabled={primary.lockPosition}
                      title={primary.lockPosition ? "Position locked" : undefined}
                      value={Math.round(primary.y)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        onUpdateElement(primary.id, { y: val });
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)] disabled:opacity-40"
                    />
                  </div>
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">W</span>
                    <input
                      type="number"
                      disabled={primary.lockDimensions}
                      title={primary.lockDimensions ? "Dimensions locked" : undefined}
                      value={Math.round(primary.width)}
                      onChange={(e) => {
                        const val = Math.max(10, parseFloat(e.target.value) || 10);
                        // Phase 7: document cards record the size under their active display mode.
                        const patch =
                          primary.type === "document-card"
                            ? withDisplaySizeRecord(primary, val, primary.height)
                            : { width: val };
                        onUpdateElement(primary.id, patch);
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)] disabled:opacity-40"
                    />
                  </div>
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">H</span>
                    <input
                      type="number"
                      disabled={primary.lockDimensions}
                      title={primary.lockDimensions ? "Dimensions locked" : undefined}
                      value={Math.round(primary.height)}
                      onChange={(e) => {
                        const val = Math.max(10, parseFloat(e.target.value) || 10);
                        const patch =
                          primary.type === "document-card"
                            ? withDisplaySizeRecord(primary, primary.width, val)
                            : { height: val };
                        onUpdateElement(primary.id, patch);
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)] disabled:opacity-40"
                    />
                  </div>
                </div>

                {/* Rotation and Corner Radius */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <RotateCw size={12} className="text-[var(--su-text-muted)]" />
                    <input
                      type="number"
                      value={Math.round(primary.rotation || 0)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        onUpdateElement(primary.id, { rotation: val % 360 });
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)]"
                    />
                    <span className="text-[var(--su-text-muted)] font-mono text-[10px]">°</span>
                  </div>

                  {/* Corner Radius for rect / shape */}
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono text-[10px]">R</span>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={primary.cornerRadius ?? 8}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(60, parseFloat(e.target.value) || 0));
                        onUpdateElement(primary.id, { cornerRadius: val });
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)]"
                    />
                    <span className="text-[var(--su-text-muted)] font-mono text-[10px]">px</span>
                  </div>
                </div>

                {/* UI-STD-001 Phase 7: layer, per-mode display size, layout locks, save status */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                    <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">Layer</span>
                    <input
                      type="number"
                      value={primary.zIndex ?? 0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        onUpdateElement(primary.id, { zIndex: val });
                      }}
                      className="w-full bg-transparent font-mono tabular-nums outline-hidden text-right text-[var(--su-text-primary)]"
                    />
                  </div>
                  {primary.type === "document-card" && (
                    <div className="foundry-glass-input flex items-center gap-1.5 px-2 py-1.5">
                      <span className="text-[var(--su-text-muted)] font-mono font-bold text-[10px]">Mode</span>
                      <select
                        value={primary.documentDisplayMode ?? "compact"}
                        onChange={(e) => {
                          const next = e.target.value as DocumentDisplayMode;
                          onUpdateElement(primary.id, buildDisplayModeSwitchPatch(primary, next));
                        }}
                        className="w-full bg-transparent font-mono outline-hidden text-right text-[var(--su-text-primary)] text-[10px]"
                      >
                        {DOCUMENT_DISPLAY_MODES.map((m) => (
                          <option key={m} value={m} className="bg-[var(--su-bg-panel)] text-[var(--su-text-primary)]">
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
                  {(
                    [
                      ["lockPosition", "Lock position"],
                      ["lockDimensions", "Lock dimensions"],
                      ["lockAspectRatio", "Lock aspect ratio"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1 text-[10px] text-[var(--su-text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(primary[key])}
                        onChange={(e) => onUpdateElement(primary.id, { [key]: e.target.checked })}
                        style={{ accentColor: "var(--su-accent)" }}
                      />
                      {label}
                    </label>
                  ))}
                </div>

                {saveStatus && (
                  <div className="flex items-center gap-1.5 pt-1 text-[10px]">
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          saveStatus === "saved"
                            ? "var(--su-success)"
                            : saveStatus === "failed" || saveStatus === "conflict"
                              ? "var(--su-error)"
                              : saveStatus === "offline"
                                ? "var(--su-text-muted)"
                                : "var(--su-warning)",
                      }}
                    />
                    <span className="text-[var(--su-text-secondary)]">
                      {saveStatus === "saved"
                        ? `Layout saved${lastSavedAt ? ` ${new Date(lastSavedAt).toLocaleTimeString()}` : ""}`
                        : saveStatus === "saving"
                          ? "Saving…"
                          : saveStatus === "pending" || saveStatus === "unsaved"
                            ? "Pending changes"
                            : saveStatus === "failed"
                              ? "Save failed"
                              : saveStatus === "conflict"
                                ? "Save conflict"
                                : saveStatus === "recovering"
                                  ? "Recovering…"
                                  : "Offline — changes not persisted"}
                    </span>
                  </div>
                )}
              </div>

              {/* UI-STD-001 Phase 3: connector attachment behavior (automatic vs fixed edges) */}
              {primary.type === "connector" && (
                <div className="space-y-2 pt-1">
                  <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Attachment</span>
                  {(["start", "end"] as const).map((side) => {
                    const binding = side === "start" ? primary.startBinding : primary.endBinding;
                    const boundEl = binding?.elementId ? elements.find((e) => e.id === binding.elementId) : undefined;
                    const anchor = binding?.anchor || "center";
                    const isAuto = anchor === "auto";
                    const setAnchor = (next: string) => {
                      if (!binding) return;
                      onUpdateElement(primary.id, {
                        [side === "start" ? "startBinding" : "endBinding"]: { ...binding, anchor: next },
                      } as Partial<BoardElement>);
                    };
                    const btnBase =
                      "px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors border";
                    const btnActive = "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]";
                    const btnIdle = "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]";
                    return (
                      <div key={side} className="rounded-lg border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] uppercase tracking-wide text-[var(--su-text-secondary)]">
                            {side === "start" ? "From" : "To"}
                          </span>
                          <span className="text-[10px] text-[var(--su-text-link)] truncate max-w-[140px]">
                            {boundEl ? boundEl.title || boundEl.content || boundEl.type : "Not attached"}
                          </span>
                        </div>
                        {boundEl && (
                          <div className="flex flex-wrap gap-1">
                            <button
                              onClick={() => setAnchor("auto")}
                              title="Automatic: edge follows the connected element's position"
                              className={`${btnBase} ${isAuto ? btnActive : btnIdle}`}
                            >
                              Auto
                            </button>
                            {(["top", "right", "bottom", "left"] as const).map((edge) => (
                              <button
                                key={edge}
                                onClick={() => setAnchor(edge)}
                                title={`Fixed: ${edge} edge`}
                                className={`${btnBase} ${!isAuto && anchor === edge ? btnActive : btnIdle}`}
                              >
                                {edge[0].toUpperCase()}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <p className="text-[10px] text-[var(--su-text-muted)] leading-snug">
                    Auto picks the edge facing the connected element as cards move. Fixed keeps the chosen edge.
                    Drag a connector&apos;s endpoint handle on the canvas to detach or reconnect.
                  </p>
                  {/* UI-STD-001 Phase 4: obstacle-aware routing mode */}
                  <div className="rounded-lg border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] p-2 space-y-1.5">
                    <span className="text-[10px] uppercase tracking-wide text-[var(--su-text-secondary)]">Routing</span>
                    <div className="flex gap-1">
                      {(["direct", "avoid"] as const).map((mode) => {
                        const current = primary.routing || "direct";
                        const active = current === mode;
                        return (
                          <button
                            key={mode}
                            onClick={() => onUpdateElement(primary.id, { routing: mode })}
                            title={
                              mode === "avoid"
                                ? "Route around intervening cards and shapes with rounded orthogonal lines"
                                : "Direct route using the connector's line style"
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors border ${
                              active
                                ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]"
                                : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]"
                            }`}
                          >
                            {mode === "avoid" ? "Avoid obstacles" : "Direct"}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* UI-STD-001 Phase 5: connector line properties */}
                  <div className="rounded-lg border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] p-2 space-y-2">
                    <span className="text-[10px] uppercase tracking-wide text-[var(--su-text-secondary)]">Line</span>

                    {/* Path shape (applies in Direct routing mode) */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)]">Shape</span>
                      <div className="flex gap-1">
                        {(["straight", "curved", "orthogonal"] as const).map((shape) => (
                          <button
                            key={shape}
                            onClick={() => onUpdateElement(primary.id, { lineStyle: shape })}
                            title={`${shape} path (Direct routing mode)`}
                            className={`px-1.5 py-0.5 rounded text-[10px] capitalize cursor-pointer border ${
                              (primary.lineStyle || "curved") === shape
                                ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]"
                                : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]"
                            }`}
                          >
                            {shape}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Dash pattern */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)]">Pattern</span>
                      <div className="flex gap-1">
                        {(["solid", "dashed", "dotted"] as const).map((pattern) => (
                          <button
                            key={pattern}
                            onClick={() => onUpdateElement(primary.id, { strokeStyle: pattern })}
                            className={`px-1.5 py-0.5 rounded text-[10px] capitalize cursor-pointer border ${
                              (primary.strokeStyle || "solid") === pattern
                                ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]"
                                : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]"
                            }`}
                          >
                            {pattern}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Color */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)]">Color</span>
                      <div className="flex items-center gap-1">
                        {["#64748b", "#3b82f6", "#39E58C", "#B87557", "#A78BFA", "#F05252"].map((color) => (
                          <button
                            key={color}
                            onClick={() => onUpdateElement(primary.id, { strokeColor: color })}
                            title={color}
                            className="w-4 h-4 rounded-full border cursor-pointer"
                            style={{
                              backgroundColor: color,
                              borderColor: (primary.strokeColor || "#64748b") === color ? "var(--su-text-primary)" : "rgba(0,0,0,0.25)",
                            }}
                          />
                        ))}
                        <input
                          type="color"
                          value={primary.strokeColor || "#64748b"}
                          onChange={(e) => onUpdateElement(primary.id, { strokeColor: e.target.value })}
                          title="Custom color"
                          className="w-5 h-5 cursor-pointer bg-transparent border-0 p-0"
                        />
                      </div>
                    </div>

                    {/* Thickness */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)]">Thickness</span>
                      <input
                        type="number"
                        min={1}
                        max={8}
                        step={0.5}
                        value={primary.strokeWidth ?? 2}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(8, parseFloat(e.target.value) || 2));
                          onUpdateElement(primary.id, { strokeWidth: val });
                        }}
                        className="foundry-glass-input w-14 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-right"
                      />
                    </div>

                    {/* Start / end arrow markers */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)]">Markers</span>
                      <div className="flex gap-1">
                        <button
                          onClick={() => onUpdateElement(primary.id, { arrowStart: !primary.arrowStart })}
                          title="Start arrow marker"
                          className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer border ${
                            primary.arrowStart
                              ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]"
                              : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]"
                          }`}
                        >
                          Start
                        </button>
                        <button
                          onClick={() => onUpdateElement(primary.id, { arrowEnd: primary.arrowEnd === false })}
                          title="End arrow marker (default on)"
                          className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer border ${
                            primary.arrowEnd !== false
                              ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-[var(--su-accent)]"
                              : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] border-[var(--su-border)] hover:text-[var(--su-text-primary)]"
                          }`}
                        >
                          End
                        </button>
                      </div>
                    </div>

                    {/* Label — commits on blur/Enter to avoid a history entry per keystroke */}
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[var(--su-text-secondary)] shrink-0">Label</span>
                      <input
                        type="text"
                        key={`${primary.id}|${primary.content || ""}`}
                        defaultValue={primary.content || ""}
                        onBlur={(e) => {
                          if (e.target.value !== (primary.content || "")) {
                            onUpdateElement(primary.id, { content: e.target.value });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur();
                        }}
                        placeholder="Connector label"
                        className="foundry-glass-input flex-1 min-w-0 px-1.5 py-0.5 text-[10px]"
                      />
                    </div>
                    <p className="text-[10px] text-[var(--su-text-muted)] leading-snug">
                      Shape applies in Direct routing mode. Marker shapes other than arrow/none are not supported by the renderer.
                    </p>
                  </div>
                </div>
              )}

              {/* Color & Fill */}
              {primary.type !== "connector" && primary.type !== "image" && (
                <div className="space-y-2 pt-1">
                  <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Fill Color</span>
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_SWATCHES.map((color) => {
                      const currentFill = primary.fillColor || primary.color;
                      return (
                        <button
                          key={color}
                          onClick={() => {
                            onBatchUpdateElements(
                              selectedElements.map((el) => ({
                                ...el,
                                fillColor: color,
                                color: el.type === "sticky" ? color : el.color,
                              }))
                            );
                          }}
                          className={`w-6 h-6 rounded-md border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                            currentFill === color
                              ? "border-[var(--su-accent)] ring-2 ring-[var(--su-accent-soft)]"
                              : "border-[var(--su-border-strong)]"
                          }`}
                          style={{ backgroundColor: color }}
                        >
                          {currentFill === color && (
                            <Check
                              size={12}
                              className={color === "#0B1117" || color === "#222427" || color === "#39433F" ? "text-[#E7E2D8]" : "text-[#0B1117]"}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Stroke & Border */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Stroke</span>
                  <span className="font-mono tabular-nums text-[var(--su-text-secondary)]">{primary.strokeWidth ?? 2}px</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_SWATCHES.map((color) => {
                    const currentStroke = primary.strokeColor || "#39433F";
                    return (
                      <button
                        key={color}
                        onClick={() => {
                          onBatchUpdateElements(
                            selectedElements.map((el) => ({ ...el, strokeColor: color }))
                          );
                        }}
                        className={`w-6 h-6 rounded-md border flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${
                          currentStroke === color
                            ? "border-[var(--su-accent)] ring-2 ring-[var(--su-accent-soft)]"
                            : "border-[var(--su-border-strong)]"
                        }`}
                        style={{ backgroundColor: color }}
                      >
                        {currentStroke === color && (
                          <Check size={12} className={color === "#0B1117" || color === "#222427" || color === "#39433F" ? "text-[#E7E2D8]" : "text-[#0B1117]"} />
                        )}
                      </button>
                    );
                  })}
                </div>
                {/* Stroke Width Slider */}
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={primary.strokeWidth ?? 2}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    onBatchUpdateElements(selectedElements.map((el) => ({ ...el, strokeWidth: val })));
                  }}
                  className="w-full h-1.5 rounded-lg cursor-pointer"
                  style={{ accentColor: "var(--su-accent)" }}
                />
              </div>

              {/* Opacity Slider */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Opacity</span>
                  <span className="font-mono tabular-nums text-[var(--su-text-secondary)]">{Math.round((primary.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={primary.opacity ?? 1}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onBatchUpdateElements(selectedElements.map((el) => ({ ...el, opacity: val })));
                  }}
                  className="w-full h-1.5 rounded-lg cursor-pointer"
                  style={{ accentColor: "var(--su-accent)" }}
                />
              </div>

              {/* Layer Order Controls */}
              <div className="space-y-2 pt-2 border-t border-[var(--su-border)]">
                <span className="font-semibold uppercase tracking-wider text-[10px] text-[var(--su-text-muted)]">Layer Arrangement</span>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    onClick={() => {
                      const maxZ = Math.max(...elements.map((e) => e.zIndex || 0), 1);
                      onBatchUpdateElements(selectedElements.map((el) => ({ ...el, zIndex: maxZ + 1 })));
                    }}
                    className="p-2 rounded-lg bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] transition-colors flex flex-col items-center gap-1 cursor-pointer text-[var(--su-text-primary)]"
                    title="Bring to Front"
                  >
                    <BringToFront size={14} />
                    <span className="text-[9px] font-medium">To Front</span>
                  </button>
                  <button
                    onClick={() => {
                      onBatchUpdateElements(
                        selectedElements.map((el) => ({ ...el, zIndex: (el.zIndex || 0) + 1 }))
                      );
                    }}
                    className="p-2 rounded-lg bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] transition-colors flex flex-col items-center gap-1 cursor-pointer text-[var(--su-text-primary)]"
                    title="Bring Forward"
                  >
                    <ArrowUp size={14} />
                    <span className="text-[9px] font-medium">Forward</span>
                  </button>
                  <button
                    onClick={() => {
                      onBatchUpdateElements(
                        selectedElements.map((el) => ({ ...el, zIndex: Math.max(0, (el.zIndex || 0) - 1) }))
                      );
                    }}
                    className="p-2 rounded-lg bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] transition-colors flex flex-col items-center gap-1 cursor-pointer text-[var(--su-text-primary)]"
                    title="Send Backward"
                  >
                    <ArrowDown size={14} />
                    <span className="text-[9px] font-medium">Backward</span>
                  </button>
                  <button
                    onClick={() => {
                      onBatchUpdateElements(selectedElements.map((el) => ({ ...el, zIndex: 0 })));
                    }}
                    className="p-2 rounded-lg bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] transition-colors flex flex-col items-center gap-1 cursor-pointer text-[var(--su-text-primary)]"
                    title="Send to Back"
                  >
                    <SendToBack size={14} />
                    <span className="text-[9px] font-medium">To Back</span>
                  </button>
                </div>
              </div>

              {/* Grouping / Rasterize actions */}
              <div className="pt-2 flex items-center gap-2">
                {isMulti && onGroupElements && (
                  <button
                    onClick={onGroupElements}
                    className="su-btn flex-1"
                  >
                    <Group size={13} />
                    <span>Group</span>
                  </button>
                )}
                {selectedElements.some((el) => el.groupId) && onUngroupElements && (
                  <button
                    onClick={onUngroupElements}
                    className="su-btn flex-1"
                  >
                    <Ungroup size={13} />
                    <span>Ungroup</span>
                  </button>
                )}
                {onRasterize && (
                  <button
                    onClick={() => onRasterize(selectedElements)}
                    className="su-btn flex-1"
                    title="Flatten to Image Snapshot"
                  >
                    <span>Rasterize</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Layers / Objects Panel */}
      {activeTab === "layers" && (
        <div className="flex-1 flex flex-col min-h-0 text-xs">
          {/* Layer Search & Quick Filter */}
          <div className="p-3 border-b border-[var(--su-border)] space-y-2">
            <div className="foundry-glass-input flex items-center gap-1.5 px-2.5 py-1.5">
              <Search size={14} className="text-[var(--su-text-muted)]" />
              <input
                type="text"
                value={layerSearch}
                onChange={(e) => setLayerSearch(e.target.value)}
                placeholder="Search board objects..."
                className="w-full bg-transparent outline-hidden text-xs text-[var(--su-text-primary)] placeholder:text-[var(--su-text-muted)]"
              />
              {layerSearch && (
                <button onClick={() => setLayerSearch("")} className="text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)]">
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Filter tabs */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[10px] font-semibold py-0.5">
              {[
                { id: "all", label: "All" },
                { id: "frames", label: "Frames" },
                { id: "notes", label: "Notes" },
                { id: "drawing", label: "Drawings" },
                { id: "vectors", label: "Vectors" },
                { id: "html", label: "HTML" },
                { id: "comments", label: "Comments" },
              ].map((pill) => (
                <button
                  key={pill.id}
                  onClick={() => setLayerFilter(pill.id)}
                  className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    layerFilter === pill.id
                      ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] shadow-xs"
                      : "bg-[var(--su-glass-bg-control)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* List of elements */}
          <div className="flex-1 foundry-scroll-area overflow-y-auto divide-y divide-[var(--su-border)]">
            {filteredLayers.length === 0 ? (
              <div className="p-6 text-center text-[var(--su-text-muted)]">
                <p>No objects found</p>
              </div>
            ) : (
              filteredLayers.map((el) => {
                const isSelected = selectedElements.some((s) => s.id === el.id);
                return (
                  <div
                    key={el.id}
                    onClick={() => jumpToElement(el)}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[var(--su-accent-soft)] text-[var(--su-text-primary)] font-semibold"
                        : "text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {/* Icon per element type */}
                      <span className="shrink-0 text-[var(--su-text-muted)]">
                        {el.type === "frame" && <Layout size={14} className="text-[#C7AE82]" />}
                        {el.type === "sticky" && <Square size={14} className="text-[#C4934B]" />}
                        {el.type === "shape" && <Circle size={14} className="text-[#557C7B]" />}
                        {(el.type === "draw" || el.type === "freehand") && <PenTool size={14} className="text-[#B87557]" />}
                        {el.type === "vectorPath" && <Compass size={14} className="text-[#7E9B78]" />}
                        {el.type === "html" && <Code2 size={14} className="text-[#7E9B78]" />}
                        {el.type === "comment" && <MessageSquare size={14} className="text-[#D3A08D]" />}
                        {el.type === "text" && <span className="font-serif font-bold text-xs">T</span>}
                        {el.type === "connector" && <span>➔</span>}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs">
                          {el.title || el.content || getElementTypeLabel(el)}
                        </p>
                        <p className="text-[10px] text-[var(--su-text-muted)] flex items-center gap-1 font-mono tabular-nums">
                          <span>{Math.round(el.width)}×{Math.round(el.height)}</span>
                          <span>•</span>
                          <span>Z:{el.zIndex || 0}</span>
                        </p>
                      </div>
                    </div>

                    {/* Lock & Visibility controls */}
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onUpdateElement(el.id, { locked: !el.locked })}
                        className="sg-icon-button !w-6 !h-6"
                        title={el.locked ? "Unlock" : "Lock"}
                      >
                        {el.locked ? <Lock size={12} className="text-[var(--su-warning)]" /> : <Unlock size={12} />}
                      </button>
                      <button
                        onClick={() => onUpdateElement(el.id, { hidden: !el.hidden })}
                        className="sg-icon-button !w-6 !h-6"
                        title={el.hidden ? "Show" : "Hide"}
                      >
                        {el.hidden ? <EyeOff size={12} className="text-[var(--su-text-muted)]" /> : <Eye size={12} />}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Frames Navigation */}
      {activeTab === "frames" && (
        <div className="flex-1 foundry-scroll-area overflow-y-auto p-3 space-y-2 text-xs">
          <div className="pb-1 text-[11px] font-medium text-[var(--su-text-secondary)]">
            Jump to any Frame container on the infinite board:
          </div>

          {framesList.length === 0 ? (
            <div className="p-6 text-center text-[var(--su-text-muted)]">
              <Layout size={28} className="mx-auto mb-2 opacity-50" />
              <p className="font-semibold text-[var(--su-text-primary)]">No frames on board</p>
              <p className="text-[11px] mt-1">
                Press <kbd className="font-mono px-1 py-0.5 rounded border border-[var(--su-border)] bg-[var(--su-glass-bg-control)]">F</kbd> to draw a frame.
              </p>
            </div>
          ) : (
            framesList.map((frame, idx) => (
              <div
                key={frame.id}
                onClick={() => jumpToElement(frame)}
                className="p-3 rounded-lg border border-[var(--su-border)] hover:border-[var(--su-accent)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-accent-soft)] transition-colors cursor-pointer flex items-center justify-between group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-md bg-[var(--su-accent-soft)] text-[var(--su-text-link)] font-bold text-[10px] flex items-center justify-center tabular-nums">
                    {idx + 1}
                  </span>
                  <div>
                    <h4 className="font-semibold text-xs text-[var(--su-text-primary)] group-hover:text-[var(--su-text-link)] transition-colors">
                      {frame.title || `Frame ${idx + 1}`}
                    </h4>
                    <p className="text-[10px] font-mono tabular-nums text-[var(--su-text-muted)]">
                      {Math.round(frame.width)} × {Math.round(frame.height)} px
                    </p>
                  </div>
                </div>
                <Maximize2 size={13} className="text-[var(--su-text-muted)] group-hover:text-[var(--su-text-link)] transition-colors" />
              </div>
            ))
          )}
        </div>
      )}
    </FloatingPanelFrame>
  );
};
