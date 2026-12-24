import React, { useState, useEffect, useRef } from "react";
import { BoardElement, Viewport } from "../types";
import {
  Search,
  X,
  Square,
  Layout,
  Code2,
  Compass,
  PenTool,
  MessageSquare,
  FileText,
  Type,
  ArrowUpRight,
  Circle,
  ArrowRight,
} from "lucide-react";

interface BoardSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  elements: BoardElement[];
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  setSelectedIds: (ids: string[]) => void;
  isDarkMode?: boolean;
}

export const BoardSearchModal: React.FC<BoardSearchModalProps> = ({
  isOpen,
  onClose,
  elements,
  setViewport,
  setSelectedIds,
  isDarkMode = false,
}) => {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery("");
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const results = elements
    .filter((el) => {
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        (el.title && el.title.toLowerCase().includes(q)) ||
        (el.content && el.content.toLowerCase().includes(q)) ||
        (el.fileName && el.fileName.toLowerCase().includes(q)) ||
        (el.sourceName && el.sourceName.toLowerCase().includes(q)) ||
        (el.commentAuthor && el.commentAuthor.toLowerCase().includes(q)) ||
        el.type.toLowerCase().includes(q)
      );
    })
    .slice(0, 15);

  const handleSelect = (el: BoardElement) => {
    setSelectedIds([el.id]);
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    setViewport((prev) => ({
      ...prev,
      x: cx - (el.x + el.width / 2) * prev.zoom,
      y: cy - (el.y + el.height / 2) * prev.zoom,
    }));
    onClose();
  };

  const getItemIcon = (el: BoardElement) => {
    switch (el.type) {
      case "frame":
        return <Layout size={16} className="text-amber-500" />;
      case "sticky":
        return <Square size={16} className="text-yellow-500" />;
      case "shape":
        return <Circle size={16} className="text-blue-500" />;
      case "html":
        return <Code2 size={16} className="text-indigo-500" />;
      case "draw":
      case "freehand":
        return <PenTool size={16} className="text-emerald-500" />;
      case "vectorPath":
        return <Compass size={16} className="text-purple-500" />;
      case "comment":
        return <MessageSquare size={16} className="text-pink-500" />;
      case "file":
        return <FileText size={16} className="text-blue-500" />;
      case "text":
        return <Type size={16} className="text-slate-500" />;
      case "connector":
        return <ArrowUpRight size={16} className="text-slate-400" />;
      default:
        return <Square size={16} className="text-slate-400" />;
    }
  };

  return (
    <div className="sg-scrim flex items-start justify-center pt-24 p-4 animate-in fade-in">
      <div
        className="foundry-glass-modal w-full max-w-xl rounded-2xl border overflow-hidden flex flex-col transition-all"
        style={{ color: "var(--su-text-primary)" }}
      >
        {/* Search Input Bar */}
        <div
          className="flex items-center px-4 py-3 border-b gap-3"
          style={{ borderColor: "var(--su-border)" }}
        >
          <Search size={18} className="shrink-0" style={{ color: "var(--su-text-muted)" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && results.length > 0) handleSelect(results[0]);
            }}
            placeholder="Search notes, frames, HTML cards, text, drawings..."
            className="w-full bg-transparent text-sm font-medium outline-hidden"
            style={{ color: "var(--su-text-primary)" }}
          />
          <kbd
            className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono rounded border"
            style={{
              background: "var(--su-glass-bg-control)",
              borderColor: "var(--su-border)",
              color: "var(--su-text-secondary)",
            }}
          >
            ESC
          </kbd>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close board search"
          >
            <X size={16} />
          </button>
        </div>

        {/* Results List */}
        <div
          className="max-h-80 foundry-scroll-area overflow-y-auto divide-y p-1"
          style={{ borderColor: "var(--su-border)" }}
        >
          {results.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: "var(--su-text-muted)" }}>
              No matching whiteboard elements found.
            </div>
          ) : (
            results.map((el) => (
              <div
                key={el.id}
                onClick={() => handleSelect(el)}
                className="p-3 rounded-xl hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer flex items-center justify-between group transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="p-2 rounded-lg border shrink-0"
                    style={{
                      background: "var(--su-glass-bg-control)",
                      borderColor: "var(--su-border)",
                    }}
                  >
                    {getItemIcon(el)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold truncate transition-colors group-hover:text-[var(--su-accent)]">
                      {el.title || el.content || `${el.type.toUpperCase()} object`}
                    </h4>
                    <p className="text-[10px] truncate mt-0.5 tabular-nums" style={{ color: "var(--su-text-muted)" }}>
                      Type: <span className="font-semibold capitalize">{el.type}</span> · Position: ({Math.round(el.x)}, {Math.round(el.y)})
                    </p>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-xs font-semibold"
                  style={{ color: "var(--su-accent)" }}
                >
                  <span>Jump</span>
                  <ArrowRight size={14} />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
