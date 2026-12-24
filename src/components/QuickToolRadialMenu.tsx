import React, { useEffect, useState } from "react";
import { ToolType } from "../types";
import {
  Type,
  StickyNote,
  Square,
  Image as ImageIcon,
  Layout,
  Code2,
  Paintbrush,
  PenTool,
} from "lucide-react";

export interface RadialToolItem {
  id: string;
  name: string;
  key: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  angleDeg: number; // -90 for up, 0 for right, etc.
  tool: ToolType;
  extra?: any;
}

export const RADIAL_TOOLS: RadialToolItem[] = [
  { id: "text", name: "TEXT", key: "T", icon: Type, angleDeg: -90, tool: "text" },
  { id: "note", name: "NOTE", key: "N", icon: StickyNote, angleDeg: -45, tool: "sticky" },
  { id: "shape", name: "SHAPE", key: "R", icon: Square, angleDeg: 0, tool: "shape" },
  { id: "file", name: "FILE", key: "Img", icon: ImageIcon, angleDeg: 45, tool: "image" },
  { id: "frame", name: "FRAME", key: "F", icon: Layout, angleDeg: 90, tool: "frame" },
  { id: "html", name: "HTML", key: "DOM", icon: Code2, angleDeg: 135, tool: "html" },
  { id: "draw", name: "DRAW", key: "B", icon: Paintbrush, angleDeg: 180, tool: "draw" },
  { id: "vector", name: "VECTOR", key: "P", icon: PenTool, angleDeg: -135, tool: "vector-pen" },
];

interface QuickToolRadialMenuProps {
  isOpen: boolean;
  position: { x: number; y: number };
  onSelect: (tool: ToolType, extra?: any) => void;
  onClose: () => void;
  isDarkMode?: boolean;
}

export const QuickToolRadialMenu: React.FC<QuickToolRadialMenuProps> = ({
  isOpen,
  position,
  onSelect,
  onClose,
  isDarkMode = false,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState({ x: position.x, y: position.y });

  useEffect(() => {
    if (!isOpen) {
      setHoveredId(null);
      return;
    }
    setMousePos({ x: position.x, y: position.y });

    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({ x: e.clientX, y: e.clientY });
      const dx = e.clientX - position.x;
      const dy = e.clientY - position.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 22) {
        setHoveredId(null);
        return;
      }

      // Convert angle to -180 to 180
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;

      // Find closest radial item
      let closestItem: RadialToolItem = RADIAL_TOOLS[0];
      let minDiff = 360;

      for (const item of RADIAL_TOOLS) {
        let diff = Math.abs(deg - item.angleDeg);
        if (diff > 180) diff = 360 - diff;
        if (diff < minDiff) {
          minDiff = diff;
          closestItem = item;
        }
      }

      setHoveredId(closestItem.id);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "q" || e.key === "Q") {
        if (hoveredId) {
          const item = RADIAL_TOOLS.find((t) => t.id === hoveredId);
          if (item) {
            onSelect(item.tool, item.extra);
          }
        }
        onClose();
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [isOpen, position, hoveredId, onSelect, onClose]);

  if (!isOpen) return null;

  const RADIUS = 84;

  return (
    <div
      className="fixed inset-0 z-[250] pointer-events-none select-none"
      style={{ overflow: "hidden" }}
    >
      {/* Center hub */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto"
        style={{ left: position.x, top: position.y }}
      >
        {/* Backdrop wheel plate */}
        <div
          className="sg-surface sg-layer-popover w-52 h-52 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0 rounded-full transition-all duration-200"
        >
          {/* Subtle guide radial lines */}
          <svg className="w-full h-full absolute inset-0 opacity-15 pointer-events-none text-[var(--su-text-secondary)]">
            <line x1="50%" y1="0%" x2="50%" y2="100%" stroke="currentColor" strokeWidth="1" />
            <line x1="0%" y1="50%" x2="100%" y2="50%" stroke="currentColor" strokeWidth="1" />
            <line x1="15%" y1="15%" x2="85%" y2="85%" stroke="currentColor" strokeWidth="1" />
            <line x1="15%" y1="85%" x2="85%" y2="15%" stroke="currentColor" strokeWidth="1" />
          </svg>
        </div>

        {/* Center indicator */}
        <div
          className="w-12 h-12 -translate-x-1/2 -translate-y-1/2 absolute left-0 top-0 rounded-full flex flex-col items-center justify-center font-bold border transition-all z-20 bg-[var(--su-bg-control)] border-[var(--su-glass-border)] text-[var(--su-accent)] shadow-sm"
        >
          <span className="text-sm tracking-tight font-bold leading-none">Q</span>
          <span className="text-[8px] font-medium opacity-70 leading-none mt-0.5">HOLD</span>
        </div>

        {/* Radial items */}
        {RADIAL_TOOLS.map((item) => {
          const rad = (item.angleDeg * Math.PI) / 180;
          const x = Math.round(Math.cos(rad) * RADIUS);
          const y = Math.round(Math.sin(rad) * RADIUS);
          const isHovered = hoveredId === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.tool, item.extra);
                onClose();
              }}
              style={{
                transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${
                  isHovered ? 1.1 : 1
                })`,
              }}
              className={`absolute left-0 top-0 w-11 h-11 rounded-[14px] flex flex-col items-center justify-center transition-all duration-150 cursor-pointer pointer-events-auto z-30 group border ${
                isHovered
                  ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)] border-transparent shadow-md"
                  : "bg-[var(--su-bg-panel)] text-[var(--su-text-primary)] border-[var(--su-glass-border)] shadow-sm hover:bg-[var(--su-bg-control-hover)]"
              }`}
            >
              <Icon size={16} />
              <span className="text-[8px] font-semibold tracking-wider leading-none mt-0.5">
                {item.name}
              </span>

              {/* Shortcut key tag tooltip */}
              {isHovered && (
                <span className="foundry-menu absolute -bottom-6 px-1.5 py-0.5 rounded-md text-[var(--su-text-primary)] text-[9px] font-mono whitespace-nowrap pointer-events-none">
                  Key {item.key}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
