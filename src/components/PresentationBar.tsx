import React, { useState, useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Layers,
  Zap,
  Clock,
  Radio,
  FileText,
} from "lucide-react";
import { BoardElement, ToolType } from "../types";

interface PresentationBarProps {
  frames: BoardElement[];
  currentSlideIndex: number;
  onSelectSlide: (index: number) => void;
  onExitPresentation: () => void;
  isDarkMode?: boolean;
  activeTool?: ToolType;
  onSelectTool?: (tool: ToolType) => void;
  onBroadcastSlide?: (slideIndex: number) => void;
}

export const PresentationBar: React.FC<PresentationBarProps> = ({
  frames,
  currentSlideIndex,
  onSelectSlide,
  onExitPresentation,
  isDarkMode = false,
  activeTool,
  onSelectTool,
  onBroadcastSlide,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [playIntervalSec, setPlayIntervalSec] = useState<number>(5);
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [isBroadcasting, setIsBroadcasting] = useState(true);
  const playTimerRef = useRef<NodeJS.Timeout | null>(null);

  const currentFrame = frames[currentSlideIndex];

  // Fullscreen toggle
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch (e) {
      console.warn("Fullscreen toggle failed", e);
    }
  };

  // Listen to external fullscreen change
  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  // Keyboard navigation for slides
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input/textarea
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === "ArrowRight" || e.key === "PageDown" || e.code === "Space") {
        e.preventDefault();
        if (currentSlideIndex < frames.length - 1) {
          handleSlideChange(currentSlideIndex + 1);
        } else if (isPlaying) {
          // Loop to start
          handleSlideChange(0);
        }
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        if (currentSlideIndex > 0) {
          handleSlideChange(currentSlideIndex - 1);
        }
      } else if (e.key === "Escape") {
        onExitPresentation();
      } else if (e.key === "k" || e.key === "K") {
        if (onSelectTool) {
          onSelectTool(activeTool === "laser" ? "select" : "laser");
        }
      } else if (e.key === "f" || e.key === "F") {
        toggleFullscreen();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentSlideIndex, frames.length, isPlaying, activeTool]);

  // Slideshow auto-play timer
  useEffect(() => {
    if (isPlaying && frames.length > 0) {
      playTimerRef.current = setInterval(() => {
        onSelectSlide((prev) => {
          const next = (currentSlideIndex + 1) % frames.length;
          if (isBroadcasting && onBroadcastSlide) {
            onBroadcastSlide(next);
          }
          return next;
        });
      }, playIntervalSec * 1000);
    }
    return () => {
      if (playTimerRef.current) clearInterval(playTimerRef.current);
    };
  }, [isPlaying, playIntervalSec, currentSlideIndex, frames.length, isBroadcasting]);

  const handleSlideChange = (idx: number) => {
    onSelectSlide(idx);
    if (isBroadcasting && onBroadcastSlide) {
      onBroadcastSlide(idx);
    }
  };

  if (frames.length === 0) {
    return (
      <div className="sg-surface sg-layer-floating fixed bottom-4 left-1/2 -translate-x-1/2 z-[176] flex items-center gap-3 px-4 py-2.5 rounded-full text-[var(--su-text-primary)]">
        <span className="text-xs">No frames found on the board. Create frames to present as slides.</span>
        <button
          onClick={onExitPresentation}
          className="sg-icon-button p-1 rounded-full text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Slide Thumbnails Tray Modal */}
      {showThumbnails && (
        <div className="foundry-glass-popover fixed bottom-[84px] left-1/2 -translate-x-1/2 z-[200] w-[92vw] max-w-2xl rounded-[18px] p-4 animate-in fade-in slide-in-from-bottom-3 duration-150 text-[var(--su-text-primary)]">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--su-glass-border)]">
            <div className="flex items-center gap-2">
              <Layers size={16} className="text-[var(--su-warning)]" />
              <span className="text-xs font-bold uppercase tracking-wider">Slide Deck Overview</span>
              <span className="text-[10px] text-[var(--su-text-secondary)] font-medium tabular-nums">({frames.length} slides)</span>
            </div>
            <button
              onClick={() => setShowThumbnails(false)}
              className="sg-icon-button p-1 rounded-lg text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-3 max-h-60 overflow-y-auto pr-1 foundry-scroll-area">
            {frames.map((frame, idx) => {
              const isCurrent = idx === currentSlideIndex;
              return (
                <button
                  key={frame.id}
                  onClick={() => {
                    handleSlideChange(idx);
                    setShowThumbnails(false);
                  }}
                  className={`text-left p-2.5 rounded-[12px] border transition-all cursor-pointer flex flex-col justify-between h-20 ${
                    isCurrent
                      ? "bg-[var(--su-accent)]/18 border-[var(--su-accent)] shadow-sm"
                      : "bg-[var(--su-bg-control)] border-[var(--su-glass-border)] hover:bg-[var(--su-bg-control-hover)]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                        isCurrent
                          ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)]"
                          : "bg-[var(--su-bg-panel)] text-[var(--su-text-secondary)]"
                      }`}
                    >
                      #{idx + 1}
                    </span>
                    <span className="text-[9px] text-[var(--su-text-secondary)] tabular-nums">
                      {Math.round(frame.width)}×{Math.round(frame.height)}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--su-text-primary)] truncate mt-1">
                    {frame.title || `Slide ${idx + 1}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Slide Presenter Notes Drawer */}
      {showNotes && (
        <div className="foundry-glass-popover fixed bottom-[84px] right-8 z-[200] w-80 rounded-[18px] p-4 animate-in fade-in duration-150 text-[var(--su-text-primary)]">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--su-glass-border)]">
            <div className="flex items-center gap-2">
              <FileText size={15} className="text-[var(--su-accent)]" />
              <span className="text-xs font-bold">Presenter Notes</span>
            </div>
            <button
              onClick={() => setShowNotes(false)}
              className="sg-icon-button p-1 rounded-lg text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
          <div className="mt-3 text-xs text-[var(--su-text-primary)] leading-relaxed max-h-48 overflow-y-auto foundry-scroll-area">
            {currentFrame?.content || (
              <span className="text-[var(--su-text-secondary)] italic">
                No notes attached to {currentFrame?.title || "this frame"}. Double-click the frame on canvas to add speaker notes.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Floating Presentation Controller Bar */}
      <div className="sg-surface sg-layer-floating fixed bottom-4 left-1/2 -translate-x-1/2 z-[176] flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-2 rounded-full text-[var(--su-text-primary)] animate-in slide-in-from-bottom duration-200">
        {/* Slide Info */}
        <div className="flex items-center gap-2 pr-2 sm:pr-3 border-r border-[var(--su-glass-border)] select-none">
          <span className="w-2 h-2 rounded-full bg-[var(--su-success)]" />
          <span className="text-xs font-bold tracking-wide whitespace-nowrap tabular-nums">
            {currentSlideIndex + 1} / {frames.length}
          </span>
          <span className="hidden md:inline text-xs text-[var(--su-text-secondary)] font-medium truncate max-w-[130px]">
            {currentFrame?.title || `Slide ${currentSlideIndex + 1}`}
          </span>
        </div>

        {/* Deck Grid Button */}
        <button
          onClick={() => setShowThumbnails((prev) => !prev)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showThumbnails
              ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)]"
              : "hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
          }`}
          title="Slide Deck Overview"
        >
          <Layers size={16} />
        </button>

        {/* Navigation Arrows */}
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => handleSlideChange(Math.max(0, currentSlideIndex - 1))}
            disabled={currentSlideIndex === 0}
            className="p-1.5 rounded-lg hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-primary)] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            title="Previous slide (Left Arrow)"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={() => handleSlideChange(Math.min(frames.length - 1, currentSlideIndex + 1))}
            disabled={currentSlideIndex >= frames.length - 1}
            className="p-1.5 rounded-lg hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-primary)] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            title="Next slide (Right Arrow / Space)"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Auto-Play Slideshow Controls */}
        <div className="flex items-center gap-1 pl-1 border-l border-[var(--su-glass-border)]">
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isPlaying
                ? "bg-[var(--su-success)] text-[var(--su-text-on-accent)] font-bold"
                : "hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
            title={isPlaying ? "Pause auto-advance" : `Auto-play (${playIntervalSec}s)`}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </button>
          {isPlaying && (
            <select
              value={playIntervalSec}
              onChange={(e) => setPlayIntervalSec(Number(e.target.value))}
              className="foundry-glass-input text-[10px] rounded px-1.5 py-0.5 outline-hidden cursor-pointer text-[var(--su-text-primary)]"
            >
              <option value={3}>3s</option>
              <option value={5}>5s</option>
              <option value={10}>10s</option>
              <option value={15}>15s</option>
            </select>
          )}
        </div>

        {/* Presenter Laser Pointer Tool Toggle */}
        {onSelectTool && (
          <button
            onClick={() => onSelectTool(activeTool === "laser" ? "select" : "laser")}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 ${
              activeTool === "laser"
                ? "bg-[var(--su-danger)]/20 text-[var(--su-danger)] ring-1 ring-[var(--su-danger)]"
                : "hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-secondary)] hover:text-[var(--su-danger)]"
            }`}
            title="Presenter Laser Pointer (K) - Draw live fading trails"
          >
            <Zap size={15} />
            <span className="text-[10px] font-bold hidden sm:inline">Laser</span>
          </button>
        )}

        {/* Broadcast Live Sync Toggle */}
        {onBroadcastSlide && (
          <button
            onClick={() => setIsBroadcasting((b) => !b)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isBroadcasting
                ? "text-[var(--su-success)] hover:bg-[var(--su-success)]/15"
                : "text-[var(--su-text-secondary)] hover:bg-[var(--su-bg-control-hover)]"
            }`}
            title={isBroadcasting ? "Broadcasting slide position to audience" : "Sync disabled (presenting privately)"}
          >
            <Radio size={15} />
          </button>
        )}

        {/* Presenter Notes Button */}
        <button
          onClick={() => setShowNotes((prev) => !prev)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showNotes
              ? "bg-[var(--su-accent)] text-[var(--su-text-on-accent)]"
              : "hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
          }`}
          title="Slide Notes"
        >
          <FileText size={15} />
        </button>

        {/* Fullscreen Mode Toggle */}
        <button
          onClick={toggleFullscreen}
          className="p-1.5 rounded-lg hover:bg-[var(--su-bg-control-hover)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] transition-colors cursor-pointer"
          title="Toggle Fullscreen (F)"
        >
          {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>

        {/* Exit Presentation Button */}
        <button
          onClick={onExitPresentation}
          className="ml-1 pl-2.5 border-l border-[var(--su-glass-border)] p-1.5 rounded-lg hover:bg-[var(--su-danger)]/15 text-[var(--su-text-secondary)] hover:text-[var(--su-danger)] transition-colors flex items-center gap-1 text-xs cursor-pointer"
          title="Exit Presentation Mode (Esc)"
        >
          <X size={15} />
          <span className="hidden sm:inline">Exit</span>
        </button>
      </div>
    </>
  );
};

