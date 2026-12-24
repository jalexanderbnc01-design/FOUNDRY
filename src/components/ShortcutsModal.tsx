import React, { useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import { X, Keyboard, Search } from "lucide-react";

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode?: boolean;
}

interface ShortcutCategory {
  title: string;
  items: { key: string; action: string; badge?: string }[];
}

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    title: "Core Tools",
    items: [
      { key: "V", action: "Select & Move tool" },
      { key: "H", action: "Hand / Pan tool" },
      { key: "B", action: "Drawing / Brush tool" },
      { key: "P", action: "Vector Pen (Bézier tool)" },
      { key: "A", action: "Vector Node Edit tool" },
      { key: "E", action: "Eraser tool (Hold E for temporary erase)" },
      { key: "T", action: "Text Box tool" },
      { key: "N", action: "Sticky Note (or S)" },
      { key: "R", action: "Rectangle shape" },
      { key: "O", action: "Ellipse / Circle shape" },
      { key: "L", action: "Line / Connector tool (or C)" },
      { key: "F", action: "Frame / Slide Section" },
      { key: "K", action: "Collaborative Laser Pointer (Hold / Drag)", badge: "Multiplayer" },
      { key: "I", action: "Eyedropper tool (Sample color from canvas)" },
      { key: "Ctrl / ⌘ + K", action: "Search whiteboard objects and jump to element" },
      { key: "Ctrl / ⌘ + S", action: "Save Now and confirm persistence", badge: "Save & Recovery" },
      { key: "Ctrl / ⌘ + Shift + E", action: "Export Board dialog (PNG / SVG / JSON)", badge: "Export" },
      { key: "Q", action: "Hold Q for 8-Way Quick Tool Radial Menu", badge: "Slate" },
    ],
  },
  {
    title: "Drawing & Vector Mode",
    items: [
      { key: "Shift + B", action: "Cycle Brush (Pen → Pencil → Marker → Highlighter)" },
      { key: "[ / ]", action: "Decrease / Increase brush size" },
      { key: "Hold E", action: "Temporarily switch to eraser (returns on release)" },
      { key: "Enter", action: "Finish open vector path" },
      { key: "Alt + Drag Handle", action: "Break Bézier handles symmetry (independent handles)" },
      { key: "Double-Click Node", action: "Toggle Corner ↔ Smooth Bézier curves" },
      { key: "Double-Click Path", action: "Enter Vector Node Edit mode" },
      { key: "Delete / Backspace", action: "Delete selected vector node or elements" },
    ],
  },
  {
    title: "Navigation & Viewport",
    items: [
      { key: "Mouse Wheel", action: "Spatial zoom toward cursor" },
      { key: "Ctrl / ⌘ + Wheel", action: "Precision zoom" },
      { key: "Shift + Wheel", action: "Horizontal pan" },
      { key: "Hold Space + Drag", action: "Temporary Pan canvas" },
      { key: "Middle-Mouse Drag", action: "Pan anytime" },
      { key: "Shift + 1", action: "Zoom to entire board (Fit all)" },
      { key: "Shift + 2", action: "Zoom to current selection" },
      { key: "0", action: "Reset zoom to 100%" },
      { key: "`", action: "Toggle Clean Board Mode (Zen canvas)", badge: "Zen" },
      { key: "Shift + `", action: "Toggle Presentation / Slide Mode" },
    ],
  },
  {
    title: "Selection & Manipulation",
    items: [
      { key: "Ctrl / ⌘ + A", action: "Select all elements" },
      { key: "Shift + Click", action: "Toggle add/remove object from selection" },
      { key: "Ctrl / ⌘ + Click", action: "Drill-through cycle overlapping objects" },
      { key: "Alt + Drag", action: "Duplicate object while dragging" },
      { key: "Shift + Drag", action: "Constrain movement to straight axis or 1:1 shape" },
      { key: "Shift + Alt + Drag", action: "Create centered perfect circle or square" },
      { key: "Arrow Keys", action: "Nudge selected elements by 1 px" },
      { key: "Shift + Arrow Keys", action: "Nudge selected elements by 10 px" },
      { key: "Ctrl / ⌘ + D", action: "Duplicate selection" },
      { key: "Ctrl / ⌘ + C / V", action: "Copy and Paste" },
      { key: "Ctrl / ⌘ + Z", action: "Undo" },
      { key: "Ctrl / ⌘ + Shift + Z", action: "Redo (or Ctrl / ⌘ + Y)" },
      { key: "Ctrl / ⌘ + G", action: "Group selected objects" },
      { key: "Ctrl / ⌘ + Shift + G", action: "Ungroup selected objects" },
      { key: "Ctrl / ⌘ + L", action: "Toggle Lock / Unlock selection" },
      { key: "Ctrl / ⌘ + ]", action: "Bring Forward (+1 layer)" },
      { key: "Ctrl / ⌘ + [", action: "Send Backward (-1 layer)" },
      { key: "Ctrl / ⌘ + Shift + ]", action: "Bring to Front" },
      { key: "Ctrl / ⌘ + Shift + [", action: "Send to Back" },
      { key: "Esc", action: "Deselect, exit node editing, or exit follow mode" },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  isOpen,
  onClose,
  isDarkMode = false,
}) => {
  const [search, setSearch] = useState("");

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const filteredCategories = SHORTCUT_CATEGORIES.map((cat) => ({
    ...cat,
    items: cat.items.filter(
      (item) =>
        item.action.toLowerCase().includes(search.toLowerCase()) ||
        item.key.toLowerCase().includes(search.toLowerCase())
    ),
  })).filter((cat) => cat.items.length > 0);

  return (
    <div className="sg-scrim flex items-center justify-center p-4 animate-in fade-in">
      <div
        className="foundry-glass-modal rounded-2xl max-w-2xl w-full p-5 border flex flex-col max-h-[85vh]"
        style={{ color: "var(--su-text-primary)" }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border"
              style={{
                background: "var(--su-accent-soft)",
                color: "var(--su-accent)",
                borderColor: "var(--su-border)",
              }}
            >
              <Keyboard size={20} />
            </div>
            <div>
              <h3 className="font-bold text-base" style={{ color: "var(--su-text-primary)" }}>
                Keyboard & Mouse Controls
              </h3>
              <p className="text-xs" style={{ color: "var(--su-text-secondary)" }}>
                Foundry spatial canvas, vector & workspace shortcuts
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close shortcuts modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Search filter */}
        <div className="py-2.5 relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--su-text-muted)" }}
          />
          <input
            type="text"
            placeholder="Search shortcut (e.g., zoom, duplicate, pen, alt)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="foundry-glass-input w-full pl-8 pr-3 py-1.5 text-xs"
          />
        </div>

        {/* Shortcuts list */}
        <div
          className="flex-1 foundry-scroll-area overflow-y-auto space-y-4 pr-1 text-xs divide-y"
          style={{ borderColor: "var(--su-border)" }}
        >
          {filteredCategories.map((cat) => (
            <div key={cat.title} className="pt-3 first:pt-0" style={{ borderColor: "var(--su-border)" }}>
              <div
                className="font-semibold text-[11px] uppercase tracking-wider mb-1.5 flex items-center gap-1.5"
                style={{ color: "var(--su-accent)" }}
              >
                <span>{cat.title}</span>
                <span className="text-[10px] font-normal tabular-nums" style={{ color: "var(--su-text-muted)" }}>
                  ({cat.items.length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5">
                {cat.items.map(({ key, action, badge }) => (
                  <div
                    key={key + action}
                    className="py-1.5 px-2 rounded-lg flex items-center justify-between gap-2 transition-colors hover:bg-[var(--su-glass-bg-control-hover)]"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="truncate" style={{ color: "var(--su-text-secondary)" }}>
                        {action}
                      </span>
                      {badge && (
                        <span
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold border uppercase tracking-wider"
                          style={{
                            background: "var(--su-warning-soft)",
                            color: "var(--su-warning)",
                            borderColor: "var(--su-border)",
                          }}
                        >
                          {badge}
                        </span>
                      )}
                    </div>
                    <kbd
                      className="shrink-0 px-2 py-0.5 border rounded-md font-mono font-semibold text-[11px] whitespace-nowrap"
                      style={{
                        background: "var(--su-glass-bg-control)",
                        borderColor: "var(--su-border)",
                        color: "var(--su-text-primary)",
                      }}
                    >
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div
          className="pt-3 mt-2 border-t flex items-center justify-between text-xs"
          style={{ borderColor: "var(--su-border)", color: "var(--su-text-secondary)" }}
        >
          <span>
            Tip: Press{" "}
            <kbd
              className="px-1.5 py-0.5 rounded border font-mono text-[10px]"
              style={{
                background: "var(--su-glass-bg-control)",
                borderColor: "var(--su-border)",
                color: "var(--su-text-primary)",
              }}
            >
              ?
            </kbd>{" "}
            anytime to toggle this modal
          </span>
          <button
            onClick={onClose}
            className="su-btn text-xs px-4 min-h-[32px]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};


