import React from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import { X, History, Clock, ArrowLeft, RotateCcw, User, Layers } from "lucide-react";
import { ActivityLogItem } from "../types";

interface HistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  history: ActivityLogItem[];
  onUndoMyAction?: () => void;
  onUndoBoardAction?: () => void;
  isDarkMode?: boolean;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  isOpen,
  onClose,
  history,
  onUndoMyAction,
  onUndoBoardAction,
  isDarkMode = false,
}) => {
  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  return (
    <div
      className="fixed inset-y-0 right-0 z-[200] w-80 max-w-[90vw] flex flex-col border-l transition-all animate-in slide-in-from-right duration-200 foundry-glass-modal"
      style={{
        borderColor: "var(--su-glass-border-strong)",
        color: "var(--su-text-primary)",
      }}
    >
      <div className="w-full h-full flex flex-col">
        {/* Drawer Header */}
        <div
          className="foundry-panel-header flex items-center justify-between px-4 py-3 border-b shrink-0 rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2">
            <History size={16} style={{ color: "var(--su-accent)" }} />
            <span className="text-xs font-bold">Board History & Activity</span>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close history drawer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Undo Quick Controls */}
        <div
          className="px-4 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--su-border)" }}
        >
          <button
            onClick={onUndoMyAction}
            className="su-btn flex-1 px-2.5 min-h-[30px] text-[11px]"
          >
            <RotateCcw size={12} />
            <span>Undo Mine</span>
          </button>
          <button
            onClick={onUndoBoardAction}
            className="su-btn flex-1 px-2.5 min-h-[30px] text-[11px]"
          >
            <History size={12} />
            <span>Undo Board</span>
          </button>
        </div>

        {/* Chronological Activity List */}
        <div className="flex-1 foundry-scroll-area overflow-y-auto p-4 space-y-2.5">
          {history.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-center text-xs" style={{ color: "var(--su-text-muted)" }}>
              <Clock size={24} className="mb-2 opacity-40" />
              <span>No activity recorded yet</span>
            </div>
          ) : (
            history
              .slice()
              .reverse()
              .map((item) => (
                <div
                  key={item.id}
                  className="foundry-glass-raised p-2.5 rounded-xl border text-xs flex items-start gap-2.5 transition-all"
                >
                  <div
                    className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold text-white mt-0.5"
                    style={{ backgroundColor: item.userColor || "#3b82f6" }}
                  >
                    {(item.userName || "U").charAt(0).toUpperCase()}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className="font-bold text-[11px] truncate" style={{ color: "var(--su-text-primary)" }}>
                        {item.userName}
                      </span>
                      <span className="text-[10px] font-mono shrink-0 tabular-nums" style={{ color: "var(--su-text-muted)" }}>
                        {formatTime(item.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug break-words" style={{ color: "var(--su-text-secondary)" }}>
                      {item.action}
                    </p>
                  </div>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
};
