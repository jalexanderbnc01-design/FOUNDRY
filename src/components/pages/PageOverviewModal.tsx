import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  X,
  Copy,
  Trash2,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Check,
} from "lucide-react";
import { BoardPage } from "../../types";
import { PagePreviewThumb } from "./PagePreviewThumb";
import type { PageEntryWithElements } from "./PageThumbnailStrip";

interface PageOverviewModalProps {
  open: boolean;
  boardTitle: string;
  pages: PageEntryWithElements[];
  activePageId: string;
  theme: "dark" | "light";
  onClose: () => void;
  onSelectPage: (pageId: string) => void;
  onCreatePage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
  onDeletePage: (pageId: string) => void;
}

export const PageOverviewModal: React.FC<PageOverviewModalProps> = ({
  open,
  boardTitle,
  pages,
  activePageId,
  theme,
  onClose,
  onSelectPage,
  onCreatePage,
  onRenamePage,
  onDuplicatePage,
  onReorderPages,
  onDeletePage,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setConfirmDeleteId(null);
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !editingId) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, editingId, onClose]);

  if (!open) return null;

  const startRename = (page: BoardPage) => {
    setConfirmDeleteId(null);
    setEditingId(page.id);
    setDraftName(page.name);
  };

  const commitRename = (page: BoardPage) => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== page.name) {
      onRenamePage(page.id, trimmed);
    }
    setEditingId(null);
  };

  const handleRequestDelete = (entry: PageEntryWithElements) => {
    if (pages.length <= 1) return;
    if (entry.elements.length === 0) {
      onDeletePage(entry.page.id);
      return;
    }
    setEditingId(null);
    setConfirmDeleteId((prev) => (prev === entry.page.id ? null : entry.page.id));
  };

  return (
    <div
      className="fixed inset-0 z-[210] flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Page overview"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="foundry-glass-modal w-full max-w-4xl max-h-[82vh] flex flex-col rounded-[18px] border border-[var(--su-glass-border-strong)] shadow-[var(--su-shadow-lg)] overflow-hidden text-[var(--su-text-primary)]">
        {/* Header */}
        <header className="px-5 py-4 border-b border-[var(--su-border)] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-tight text-[var(--su-text-primary)] truncate">
              Page Overview
            </h2>
            <p className="text-[12px] text-[var(--su-text-muted)] mt-0.5 flex items-center gap-1.5 tabular-nums truncate">
              <span className="truncate">{boardTitle}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">
                {pages.length} {pages.length === 1 ? "page" : "pages"}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCreatePage}
              className="su-btn su-btn-primary h-9 px-3.5 rounded-[10px] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus size={14} strokeWidth={2.2} />
              <span>New page</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close page overview"
              title="Close (Esc)"
              className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* Scrollable Grid */}
        <div className="flex-1 overflow-y-auto foundry-scroll-area p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" role="list">
            {pages.map((entry, idx) => {
              const { page, elements } = entry;
              const isActive = page.id === activePageId;
              const isEditing = editingId === page.id;
              const isConfirmingDelete = confirmDeleteId === page.id;
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;

              return (
                <article
                  key={page.id}
                  role="listitem"
                  draggable={!isEditing && !isConfirmingDelete}
                  onDragStart={(e) => {
                    setDragIndex(idx);
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", String(idx));
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDragOverIndex(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIndex === idx) setDragOverIndex(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragIndex !== null ? dragIndex : Number(e.dataTransfer.getData("text/plain"));
                    if (Number.isFinite(from) && from !== idx) {
                      onReorderPages(from, idx);
                    }
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  className={`group relative foundry-glass-raised rounded-[14px] border overflow-hidden transition-[border-color,box-shadow,opacity] duration-[160ms] ${
                    isActive
                      ? "border-[var(--su-accent)] shadow-[var(--su-shadow-md)]"
                      : isDragOver
                      ? "border-[var(--su-accent)]/75 border-dashed"
                      : "border-[var(--su-glass-border)] hover:border-[var(--su-glass-border-strong)]"
                  } ${dragIndex === idx ? "opacity-55" : "opacity-100"}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPage(page.id);
                      onClose();
                    }}
                    aria-label={`Open ${page.name}`}
                    aria-current={isActive ? "page" : undefined}
                    className="block w-full aspect-[16/10] overflow-hidden border-b border-[var(--su-border)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--su-focus-ring)]"
                  >
                    <PagePreviewThumb
                      elements={elements}
                      pageName={page.name}
                      theme={theme}
                      width={320}
                      height={200}
                    />
                  </button>

                  {isConfirmingDelete && (
                    <div className="absolute inset-0 z-10 foundry-glass-modal flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                      <span className="text-[13px] font-semibold text-[var(--su-text-primary)]">
                        Delete {page.name}?
                      </span>
                      <span className="text-[11.5px] text-[var(--su-text-muted)] tabular-nums">
                        {elements.length} {elements.length === 1 ? "item" : "items"} on this page will be removed.
                      </span>
                      <div className="flex items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-8 px-3 rounded-[8px] text-[12px] font-medium bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeletePage(page.id);
                          }}
                          className="h-8 px-3 rounded-[8px] text-[12px] font-semibold bg-[#dc2626] hover:bg-[#b91c1c] text-white cursor-pointer"
                        >
                          Delete page
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="px-3.5 py-3 flex flex-col gap-1.5">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          ref={renameInputRef}
                          type="text"
                          value={draftName}
                          maxLength={64}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => commitRename(page)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitRename(page);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          aria-label={`Rename ${page.name}`}
                          className="w-full h-7 px-2 rounded-[6px] text-[12.5px] font-medium bg-[var(--su-bg-panel)] border border-[var(--su-focus-ring)] text-[var(--su-text-primary)] outline-none"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => commitRename(page)}
                          aria-label="Confirm rename"
                          className="w-7 h-7 shrink-0 flex items-center justify-center rounded-[6px] text-[var(--su-accent)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectPage(page.id);
                              onClose();
                            }}
                            onDoubleClick={() => startRename(page)}
                            className="text-left min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--su-text-primary)] cursor-pointer focus-visible:outline-none"
                            title={`${page.name} (double-click to rename)`}
                          >
                            {page.name}
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onReorderPages(idx, idx - 1)}
                              disabled={idx === 0}
                              title="Move page left"
                              aria-label={`Move ${page.name} left`}
                              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronLeft size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReorderPages(idx, idx + 1)}
                              disabled={idx === pages.length - 1}
                              title="Move page right"
                              aria-label={`Move ${page.name} right`}
                              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                            >
                              <ChevronRight size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => startRename(page)}
                              title="Rename page"
                              aria-label={`Rename ${page.name}`}
                              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicatePage(page.id)}
                              title="Duplicate page"
                              aria-label={`Duplicate ${page.name}`}
                              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                            >
                              <Copy size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRequestDelete(entry)}
                              disabled={pages.length <= 1}
                              title={pages.length <= 1 ? "Cannot delete the only page" : "Delete page"}
                              aria-label={`Delete ${page.name}`}
                              className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[#f87171] hover:bg-[#ef4444]/15 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                          <span>Page {idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {elements.length} {elements.length === 1 ? "item" : "items"}
                          </span>
                          {isActive && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--su-accent)] font-medium">Current</span>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
