import React, { useState, useRef, useMemo, useEffect } from "react";
import DOMPurify from "dompurify";
import html2canvas from "html2canvas";
import { BoardElement, HtmlCardState } from "../types";
import {
  Camera,
  Code,
  Copy,
  Trash2,
  Eye,
  RefreshCw,
  Check,
  Maximize2,
  Sparkles,
  Lock,
} from "lucide-react";

interface HtmlCardViewProps {
  element: BoardElement;
  isSelected: boolean;
  zoom?: number;
  onUpdateElement: (id: string, partial: Partial<BoardElement>) => void;
  onDeleteElement: (id: string) => void;
  onNotify?: (msg: string) => void;
  onOpenSourceModal?: (element: BoardElement) => void;
  isDarkMode?: boolean;
}

export const HtmlCardView: React.FC<HtmlCardViewProps> = ({
  element,
  isSelected,
  zoom = 1,
  onUpdateElement,
  onDeleteElement,
  onNotify,
  onOpenSourceModal,
  isDarkMode = false,
}) => {
  const [isRasterizing, setIsRasterizing] = useState(false);
  const [copied, setCopied] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Active state: live, snapshot, image, or code view
  const currentState: HtmlCardState =
    element.htmlState || (element.isRasterized ? "image" : "live");

  // Sanitize raw or content HTML with DOMPurify
  const sanitizedHtml = useMemo(() => {
    const raw = element.content || element.rawHtml || "";
    return DOMPurify.sanitize(raw, {
      ADD_ATTR: ["target", "rel", "style", "class"],
      ADD_TAGS: ["style", "iframe"],
    });
  }, [element.content, element.rawHtml]);

  // Set card state
  const setCardState = (newState: HtmlCardState) => {
    if (newState === "image" && !element.rasterUrl) {
      handleRasterize();
      return;
    }

    onUpdateElement(element.id, {
      htmlState: newState,
      isRasterized: newState === "image",
    });

    const labelMap: Record<HtmlCardState, string> = {
      live: "Live interactive DOM mode active",
      snapshot: "Snapshot mode active (DOM frozen)",
      image: "Rasterized image mode active",
      code: "Source code preview active",
    };
    onNotify?.(labelMap[newState]);
  };

  // Rasterize card using html2canvas into a static PNG image
  const handleRasterize = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!bodyRef.current || isRasterizing) return;

    try {
      setIsRasterizing(true);
      onNotify?.("Rasterizing HTML card into static image...");

      const canvas = await html2canvas(bodyRef.current, {
        backgroundColor: isDarkMode ? "#0f172a" : "#f8fafc",
        scale: 2,
        useCORS: true,
        logging: false,
      });

      const dataUrl = canvas.toDataURL("image/png");

      onUpdateElement(element.id, {
        htmlState: "image",
        isRasterized: true,
        rasterUrl: dataUrl,
      });

      setIsRasterizing(false);
      onNotify?.("Card rasterized to static image snapshot.");
    } catch (err) {
      console.error("Failed to rasterize HTML card:", err);
      setIsRasterizing(false);
      onNotify?.("Could not rasterize card. Ensure images are CORS-accessible.");
    }
  };

  // Copy HTML source to clipboard
  const handleCopyCode = (e: React.MouseEvent) => {
    e.stopPropagation();
    const code = element.rawHtml || element.content || "";
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
    onNotify?.("Copied HTML markup to clipboard.");
  };

  // Handle double click to activate LIVE DOM
  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (currentState !== "live") {
      setCardState("live");
      onNotify?.("Activated live DOM from double-click.");
    }
  };

  // Dynamic Level of Detail (LOD) based on zoom:
  // Extremely far away (zoom < 0.25): Render ultra-minimal placeholder
  if (zoom < 0.25) {
    return (
      <div
        data-fp-variant="compact"
        className="foundry-frame w-full h-full flex flex-col items-center justify-center p-2 text-center select-none"
      >
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-accent)]">
          HTML App
        </span>
        <span className="text-[9px] truncate max-w-[90%] text-[var(--su-text-muted)]">
          {element.title || element.sourceName || "Component"}
        </span>
      </div>
    );
  }

  const rawCode = element.rawHtml || element.content || "";
  const stateDotColor =
    currentState === "live"
      ? "bg-[var(--su-success)]"
      : currentState === "snapshot"
      ? "bg-[var(--su-warning)]"
      : currentState === "image"
      ? "bg-[var(--su-accent)]"
      : "bg-[var(--su-text-muted)]";

  return (
    <div
      onDoubleClick={handleDoubleClick}
      data-fp-variant="standard"
      data-fp-focused={isSelected ? "true" : "false"}
      className="foundry-frame w-full h-full flex flex-col overflow-hidden"
    >
      {/* Unified Glass Card Header */}
      <div className="foundry-frame__header flex items-center justify-between px-3 gap-2 select-none shrink-0 cursor-grab active:cursor-grabbing">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${stateDotColor}`} aria-hidden="true" />
          <span className="text-xs font-semibold truncate text-[var(--su-text-primary)]">
            {element.title || element.sourceName || "HTML App"}
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] text-[var(--su-text-secondary)] uppercase shrink-0">
            {currentState}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={handleRasterize}
            disabled={isRasterizing}
            className="h-6 px-2 rounded-md bg-[var(--su-accent-soft)] hover:opacity-90 text-[var(--su-accent)] border border-[var(--su-accent)]/30 text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 mr-0.5"
            title="Rasterize card into static image"
          >
            <Camera size={10} />
            <span>{isRasterizing ? "Rendering…" : "Rasterize"}</span>
          </button>

          {onOpenSourceModal && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenSourceModal(element);
              }}
              className="foundry-frame__control"
              title="Edit Raw HTML in Code Modal"
              aria-label="Edit HTML source"
            >
              <Code size={12} />
            </button>
          )}

          <button
            onClick={handleCopyCode}
            className="foundry-frame__control"
            title="Copy HTML markup"
            aria-label="Copy HTML markup"
          >
            {copied ? <Check size={12} className="text-[var(--su-success)]" /> : <Copy size={12} />}
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onDeleteElement(element.id);
            }}
            className="foundry-frame__control foundry-frame__control--close"
            title="Delete card"
            aria-label="Delete HTML card"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Solid Readable Body */}
      <div className="foundry-frame__body flex-1 w-full min-h-0 overflow-auto relative p-3 text-[13px] leading-relaxed font-sans rounded-none">
        {currentState === "image" && element.rasterUrl && (
          <div className="w-full h-full flex flex-col items-center justify-center select-none">
            <img
              src={element.rasterUrl}
              alt="Rasterized snapshot"
              className="max-w-full max-h-full object-contain pointer-events-none block rounded shadow-xs"
            />
            <span className="mt-1 text-[10px] text-[var(--su-text-muted)]">
              Static Cached Image · Double-click for Live DOM
            </span>
          </div>
        )}

        {currentState === "code" && (
          <div className="w-full h-full overflow-auto font-mono text-[11px] p-2.5 bg-[var(--su-bg-canvas)] text-[var(--su-accent)] rounded-lg border border-[var(--su-border)] select-text leading-relaxed whitespace-pre-wrap">
            {rawCode}
          </div>
        )}

        {currentState === "snapshot" && (
          <div
            ref={bodyRef}
            className="w-full h-full pointer-events-none select-none overflow-auto opacity-95"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        )}

        {currentState === "live" && (
          <div
            ref={bodyRef}
            className="interactive-live-dom w-full h-full pointer-events-auto select-text overflow-auto prose prose-sm max-w-none [&_a]:text-[var(--su-text-link)] [&_a]:underline [&_table]:border [&_table]:w-full [&_td]:border [&_td]:p-1.5 [&_th]:border [&_th]:p-1.5 [&_img]:max-w-full [&_img]:h-auto"
            dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
          />
        )}
      </div>

      {/* Unified Footer Mode Switcher */}
      <div className="flex items-center justify-between px-3 py-1.5 text-[10px] border-t border-[var(--su-border)] bg-[var(--su-bg-surface)] text-[var(--su-text-secondary)] shrink-0 select-none">
        <div className="flex items-center gap-1">
          {(["live", "snapshot", "image", "code"] as HtmlCardState[]).map((mode) => (
            <button
              key={mode}
              onClick={(e) => {
                e.stopPropagation();
                setCardState(mode);
              }}
              className={`px-2 py-0.5 rounded-md font-medium capitalize transition-colors cursor-pointer ${
                currentState === mode
                  ? "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/35"
                  : "hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] border border-transparent"
              }`}
              title={`Switch to ${mode} view`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-[var(--su-text-muted)] tabular-nums truncate">
          <span>{element.width}×{element.height}</span>
          <span>·</span>
          <span>Z:{element.zIndex}</span>
        </div>
      </div>
    </div>
  );
};
