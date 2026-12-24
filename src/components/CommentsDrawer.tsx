import React, { useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import { BoardElement } from "../types";
import {
  MessageSquare,
  X,
  Check,
  RotateCcw,
  Trash2,
  Search,
  MapPin,
  Plus,
  CornerDownRight,
  Filter,
} from "lucide-react";

interface CommentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  elements: BoardElement[];
  onSelectComment: (comment: BoardElement) => void;
  onUpdateElement?: (id: string, partial: Partial<BoardElement>) => void;
  onDeleteElement?: (id: string) => void;
  onActivateCommentTool?: () => void;
  isDarkMode?: boolean;
}

type FilterTab = "all" | "open" | "resolved";

export const CommentsDrawer: React.FC<CommentsDrawerProps> = ({
  isOpen,
  onClose,
  elements,
  onSelectComment,
  onUpdateElement,
  onDeleteElement,
  onActivateCommentTool,
  isDarkMode = false,
}) => {
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  // Extract all comment elements
  const allComments = elements.filter((el) => el.type === "comment");
  const openComments = allComments.filter((el) => !el.commentResolved);
  const resolvedComments = allComments.filter((el) => Boolean(el.commentResolved));

  // Filter based on active tab and search query
  const filteredComments = allComments.filter((c) => {
    if (activeTab === "open" && c.commentResolved) return false;
    if (activeTab === "resolved" && !c.commentResolved) return false;

    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    const contentMatch = (c.content || "").toLowerCase().includes(query);
    const authorMatch = (c.commentAuthor || c.authorName || "").toLowerCase().includes(query);
    const replyMatch = (c.commentReplies || []).some(
      (r) => r.text.toLowerCase().includes(query) || r.author.toLowerCase().includes(query)
    );
    return contentMatch || authorMatch || replyMatch;
  });

  const formatRelativeTime = (timestamp?: number) => {
    if (!timestamp) return "Recently";
    const diff = Date.now() - timestamp;
    if (diff < 60000) return "Just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return new Date(timestamp).toLocaleDateString([], { month: "short", day: "numeric" });
  };

  return (
    <div
      className="fixed inset-y-0 right-0 z-[200] w-88 max-w-[92vw] flex flex-col border-l transition-all animate-in slide-in-from-right duration-200 foundry-glass-modal"
      style={{
        borderColor: "var(--su-glass-border-strong)",
        color: "var(--su-text-primary)",
      }}
    >
      <div className="w-full h-full flex flex-col">
        {/* 1. Header */}
        <div
          className="foundry-panel-header flex items-center justify-between px-4 py-3 border-b shrink-0 rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2">
            <div
              className="p-1.5 rounded-lg border"
              style={{
                background: "var(--su-accent-soft)",
                color: "var(--su-accent)",
                borderColor: "var(--su-border)",
              }}
            >
              <MessageSquare size={16} />
            </div>
            <div>
              <div className="text-xs font-bold leading-none">Comments & Discussions</div>
              <div className="text-[10px] mt-0.5 tabular-nums" style={{ color: "var(--su-text-muted)" }}>
                {openComments.length} open · {resolvedComments.length} resolved
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {onActivateCommentTool && (
              <button
                onClick={() => {
                  onActivateCommentTool();
                  onClose();
                }}
                className="su-btn su-btn--primary px-2.5 min-h-[28px] text-[11px]"
                title="Drop a comment pin on the board"
              >
                <Plus size={12} />
                <span>New</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="sg-icon-button"
              title="Close drawer"
              aria-label="Close comments drawer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 2. Filter Tabs & Search Bar */}
        <div
          className="p-3 border-b space-y-2.5 shrink-0"
          style={{ borderColor: "var(--su-border)" }}
        >
          {/* Tab buttons */}
          <div
            className="flex items-center p-0.5 rounded-lg border text-xs"
            style={{
              background: "var(--su-glass-bg-control)",
              borderColor: "var(--su-border)",
            }}
          >
            {(
              [
                { id: "all" as const, label: `All (${allComments.length})`, color: "var(--su-accent)" },
                { id: "open" as const, label: `Open (${openComments.length})`, color: "var(--su-accent)" },
                { id: "resolved" as const, label: `Resolved (${resolvedComments.length})`, color: "var(--su-success)" },
              ]
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className="flex-1 py-1 rounded-md font-semibold transition-all cursor-pointer text-center tabular-nums"
                  style={
                    active
                      ? {
                          background: "var(--su-bg-elevated)",
                          color: t.color,
                          boxShadow: "var(--su-shadow-sm)",
                        }
                      : { color: "var(--su-text-secondary)" }
                  }
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--su-text-muted)" }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search comments or replies..."
              className="foundry-glass-input w-full pl-8 pr-7 py-1.5 text-xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                style={{ color: "var(--su-text-muted)" }}
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* 3. Comments List */}
        <div className="flex-1 foundry-scroll-area overflow-y-auto p-3 space-y-2.5">
          {filteredComments.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center p-6 text-xs" style={{ color: "var(--su-text-muted)" }}>
              <MessageSquare size={28} className="mb-2.5 opacity-30" />
              {allComments.length === 0 ? (
                <>
                  <p className="font-semibold" style={{ color: "var(--su-text-primary)" }}>
                    No comments on this board
                  </p>
                  <p className="mt-1 text-[11px] max-w-[200px] leading-normal">
                    Press{" "}
                    <kbd
                      className="font-mono px-1 py-0.5 rounded border text-[10px]"
                      style={{
                        background: "var(--su-glass-bg-control)",
                        borderColor: "var(--su-border)",
                        color: "var(--su-text-primary)",
                      }}
                    >
                      C
                    </kbd>{" "}
                    or click New to place a comment pin anywhere.
                  </p>
                  {onActivateCommentTool && (
                    <button
                      onClick={() => {
                        onActivateCommentTool();
                        onClose();
                      }}
                      className="su-btn su-btn--primary mt-3 px-3 min-h-[30px] text-xs"
                    >
                      <Plus size={13} />
                      <span>Add First Comment</span>
                    </button>
                  )}
                </>
              ) : (
                <p>No comments match your search filter</p>
              )}
            </div>
          ) : (
            filteredComments.map((comment) => {
              const author = comment.commentAuthor || comment.authorName || "Collaborator";
              const authorColor = comment.color || "#6366f1";
              const replies = comment.commentReplies || [];
              const isResolved = Boolean(comment.commentResolved);

              return (
                <div
                  key={comment.id}
                  onClick={() => onSelectComment(comment)}
                  className={`foundry-glass-raised p-3 rounded-xl border transition-all cursor-pointer group ${
                    isResolved ? "opacity-70 hover:opacity-100" : ""
                  }`}
                >
                  {/* Card Header: Author, Badge, Actions */}
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: authorColor }}
                      >
                        {author.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-xs font-bold truncate" style={{ color: "var(--su-text-primary)" }}>
                        {author}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* Resolution Toggle */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateElement?.(comment.id, { commentResolved: !isResolved });
                        }}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        style={
                          isResolved
                            ? { background: "var(--su-success-soft)", color: "var(--su-success)" }
                            : { background: "var(--su-glass-bg-control)", color: "var(--su-text-secondary)" }
                        }
                        title={isResolved ? "Reopen comment" : "Resolve comment"}
                      >
                        {isResolved ? (
                          <>
                            <Check size={9} strokeWidth={3} />
                            <span>Resolved</span>
                          </>
                        ) : (
                          <span>Resolve</span>
                        )}
                      </button>

                      {/* Delete */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm("Delete this comment?")) {
                            onDeleteElement?.(comment.id);
                          }
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded transition-opacity cursor-pointer"
                        style={{ color: "var(--su-text-muted)" }}
                        title="Delete comment"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Comment Content Preview */}
                  <p className="text-xs line-clamp-2 leading-relaxed break-words" style={{ color: "var(--su-text-secondary)" }}>
                    {comment.content || "(No comment message)"}
                  </p>

                  {/* Card Footer */}
                  <div
                    className="mt-2 pt-1.5 border-t flex items-center justify-between text-[10px]"
                    style={{ borderColor: "var(--su-border)", color: "var(--su-text-muted)" }}
                  >
                    <div className="flex items-center gap-2">
                      <span>{formatRelativeTime(comment.metadata?.createdAt)}</span>
                      {replies.length > 0 && (
                        <span className="flex items-center gap-0.5 font-medium tabular-nums" style={{ color: "var(--su-accent)" }}>
                          <CornerDownRight size={10} />
                          {replies.length} {replies.length === 1 ? "reply" : "replies"}
                        </span>
                      )}
                    </div>

                    <span className="flex items-center gap-1 transition-colors font-medium group-hover:text-[var(--su-accent)]">
                      <MapPin size={10} />
                      <span>View on Board</span>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
