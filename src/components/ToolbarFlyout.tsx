import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { FOUNDRY_Z_LAYERS } from "../theme";

export interface ToolbarFlyoutProps {
  /** Whether the flyout is open */
  open: boolean;
  /** Element the flyout anchors beside */
  anchorEl: HTMLElement | null;
  /** Accessible title & optional compact header */
  title: string;
  /** Optional header icon */
  icon?: React.ReactNode;
  /** Optional accent color token for the header icon/label */
  accentClassName?: string;
  /** Optional right-side header slot (e.g. live numeric readout) */
  headerMeta?: React.ReactNode;
  /** Called when dismissed via Escape, outside click, or close button */
  onClose: () => void;
  /** Preferred width class (default w-64) */
  widthClassName?: string;
  /** Optional test/dom id */
  id?: string;
  /** Optional custom content */
  children: React.ReactNode;
}

const VIEWPORT_MARGIN = 10;
const ANCHOR_GAP = 10;

/**
 * Shared portaled contextual flyout for the left canvas toolbar (UI-06).
 *
 * Renders into `document.body` on `FOUNDRY_Z_LAYERS.toolbarFlyout` (above the
 * scrolling toolbar container, floating workspace cards, and navigation rails)
 * so flyouts are never clipped by `overflow-y: auto` or hidden behind adjacent
 * panels, and never shift or resize `#main-canvas-toolbar`.
 */
export const ToolbarFlyout: React.FC<ToolbarFlyoutProps> = ({
  open,
  anchorEl,
  title,
  icon,
  accentClassName = "text-[var(--su-accent)]",
  headerMeta,
  onClose,
  widthClassName = "w-64",
  id,
  children,
}) => {
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    maxHeight: number;
    ready: boolean;
    side: "right" | "left";
  }>({
    left: -9999,
    top: -9999,
    maxHeight: 520,
    ready: false,
    side: "right",
  });

  const computePosition = () => {
    if (!anchorEl) return;
    const anchorRect = anchorEl.getBoundingClientRect();
    const railEl = anchorEl.closest("#main-canvas-toolbar") as HTMLElement | null;
    const railRect = railEl ? railEl.getBoundingClientRect() : anchorRect;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bottomMargin = vh >= 680 ? 74 : VIEWPORT_MARGIN;
    const maxHeight = Math.max(180, vh - VIEWPORT_MARGIN - bottomMargin);

    const measured = flyoutRef.current?.getBoundingClientRect();
    const flyW = measured && measured.width > 0 ? measured.width : 256;
    const flyH = measured && measured.height > 0 ? Math.min(measured.height, maxHeight) : 260;

    // Prefer opening cleanly beside the outer left canvas toolbar rail; flip left if clipped.
    let left = railRect.right + ANCHOR_GAP;
    let side: "right" | "left" = "right";
    if (left + flyW > vw - VIEWPORT_MARGIN) {
      const flipped = railRect.left - flyW - ANCHOR_GAP;
      if (flipped >= VIEWPORT_MARGIN) {
        left = flipped;
        side = "left";
      } else {
        left = Math.max(VIEWPORT_MARGIN, vw - flyW - VIEWPORT_MARGIN);
      }
    }

    // Vertically align top with anchor, then clamp so it never escapes viewport or covers bottom dock.
    let top = anchorRect.top - 4;
    if (top + flyH > vh - bottomMargin) {
      top = vh - bottomMargin - flyH;
    }
    top = Math.max(VIEWPORT_MARGIN, top);

    setPosition({ left, top, maxHeight, ready: true, side });
  };

  useLayoutEffect(() => {
    if (!open || !anchorEl) {
      setPosition((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    computePosition();
    const raf = window.requestAnimationFrame(computePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, anchorEl]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    const handleReposition = () => computePosition();

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleReposition);
    // Capture scroll events so scrolling #main-canvas-toolbar keeps flyout anchored.
    window.addEventListener("scroll", handleReposition, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && flyoutRef.current) {
      observer = new ResizeObserver(handleReposition);
      observer.observe(flyoutRef.current);
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
      observer?.disconnect();
    };
  }, [open, anchorEl, onClose]);

  if (!open || !anchorEl || typeof document === "undefined") return null;

  return createPortal(
    <>
      {/* Transparent click-outside layer below the flyout */}
      <div
        data-foundry-flyout-backdrop="true"
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: FOUNDRY_Z_LAYERS.toolbarFlyout - 1,
          background: "transparent",
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          onClose();
        }}
      />
      {/* Portaled glass flyout panel */}
      <div
        ref={flyoutRef}
        id={id}
        role="dialog"
        aria-modal="false"
        aria-label={title}
        data-foundry-tool-flyout="true"
        data-flyout-side={position.side}
        style={{
          position: "fixed",
          left: `${position.left}px`,
          top: `${position.top}px`,
          maxHeight: `${position.maxHeight}px`,
          zIndex: FOUNDRY_Z_LAYERS.toolbarFlyout,
          visibility: position.ready ? "visible" : "hidden",
        }}
        className={`foundry-menu ${widthClassName} flex flex-col overflow-hidden rounded-[14px] border border-[var(--su-glass-border-strong,var(--su-border-strong))] text-[var(--su-text-primary)] shadow-2xl select-none transition-opacity duration-150 ${
          position.ready ? "opacity-100" : "opacity-0"
        }`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--su-border)] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {icon && <span className={`shrink-0 ${accentClassName}`}>{icon}</span>}
            <span className="text-[11px] font-semibold tracking-normal truncate">{title}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerMeta && (
              <span className="text-[10px] font-mono tabular-nums text-[var(--su-text-muted)]">
                {headerMeta}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title} options`}
              title="Close (Esc)"
              className="w-5 h-5 rounded-md flex items-center justify-center text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] transition-colors cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        </div>
        <div className="foundry-scroll-area overflow-y-auto p-2.5 space-y-2.5 text-xs">
          {children}
        </div>
      </div>
    </>,
    document.body
  );
};
