import React from "react";
import { BoardElement, Viewport } from "../types";

interface MinimapProps {
  elements: BoardElement[];
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  open: boolean;
  isDarkMode?: boolean;
  liftForPageStrip?: boolean;
}

export const Minimap: React.FC<MinimapProps> = ({
  elements,
  viewport,
  setViewport,
  open,
  isDarkMode = false,
  liftForPageStrip = false,
}) => {
  // Compute bounding box of all elements for minimap scaling
  let minX = -1000;
  let minY = -800;
  let maxX = 1200;
  let maxY = 1000;

  if (elements.length > 0) {
    elements.forEach((el) => {
      minX = Math.min(minX, el.x - 200);
      minY = Math.min(minY, el.y - 200);
      maxX = Math.max(maxX, el.x + el.width + 200);
      maxY = Math.max(maxY, el.y + el.height + 200);
    });
  }

  const mapW = maxX - minX;
  const mapH = maxY - minY;
  const previewW = 180;
  const previewH = 120;
  const scale = Math.min(previewW / mapW, previewH / mapH);

  // Current camera view in world coordinates
  const viewWorldW = window.innerWidth / viewport.zoom;
  const viewWorldH = window.innerHeight / viewport.zoom;
  const viewWorldX = -viewport.x / viewport.zoom;
  const viewWorldY = -viewport.y / viewport.zoom;

  const viewRectX = (viewWorldX - minX) * scale;
  const viewRectY = (viewWorldY - minY) * scale;
  const viewRectW = Math.max(8, viewWorldW * scale);
  const viewRectH = Math.max(8, viewWorldH * scale);

  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const targetWorldX = minX + clickX / scale;
    const targetWorldY = minY + clickY / scale;

    setViewport((prev) => ({
      ...prev,
      x: window.innerWidth / 2 - targetWorldX * prev.zoom,
      y: window.innerHeight / 2 - targetWorldY * prev.zoom,
    }));
  };

  if (!open) return null;

  return (
    <div
      id="canvas-minimap-controls"
      className={`fixed right-5 z-[172] flex flex-col items-end gap-2 select-none transition-[transform,opacity] duration-[180ms] ${
        liftForPageStrip ? "bottom-[264px]" : "bottom-16"
      }`}
    >
      {/* Minimap Preview Drawer */}
      <div className="p-2.5 rounded-[14px] border foundry-glass-popover animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-1.5 px-1 border-b border-[var(--su-border)] text-[11px] font-semibold text-[var(--su-text-primary)]">
          <span>Canvas Overview</span>
          <span className="text-[10px] text-[var(--su-text-muted)] tabular-nums">
            {elements.length} elements
          </span>
        </div>

        <div className="w-[180px] h-[120px] rounded-[8px] overflow-hidden relative cursor-crosshair border border-[var(--su-border)] bg-[var(--su-bg-canvas)] mt-1.5">
          <svg
            className="w-full h-full"
            viewBox={`0 0 ${previewW} ${previewH}`}
            onClick={handleMinimapClick}
          >
            {/* Elements on minimap */}
            {elements.map((el) => {
              const ex = (el.x - minX) * scale;
              const ey = (el.y - minY) * scale;
              const ew = Math.max(2, el.width * scale);
              const eh = Math.max(2, el.height * scale);
              return (
                <rect
                  key={el.id}
                  x={ex}
                  y={ey}
                  width={ew}
                  height={eh}
                  fill={el.color || el.fillColor || (isDarkMode ? "#60745A" : "#7E9B78")}
                  rx={1}
                  opacity={el.type === "frame" ? 0.3 : 0.8}
                />
              );
            })}

            {/* Viewport camera boundary */}
            <rect
              x={viewRectX}
              y={viewRectY}
              width={viewRectW}
              height={viewRectH}
              fill="color-mix(in srgb, var(--su-accent) 20%, transparent)"
              stroke="var(--su-accent)"
              strokeWidth="1.5"
              rx={2}
              className="pointer-events-none"
            />
          </svg>
        </div>
      </div>
    </div>
  );

};
