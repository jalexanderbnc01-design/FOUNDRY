import React, { useState, useRef, useEffect } from "react";
import {
  Plus,
  X,
  Copy,
  Trash2,
  Pencil,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Check,
} from "lucide-react";
import { BoardElement, BoardPage } from "../../types";
import { PagePreviewThumb } from "./PagePreviewThumb";

export interface PageEntryWithElements {
  page: BoardPage;
  elements: BoardElement[];
}

interface PageThumbnailStripProps {
  open: boolean;
  pages: PageEntryWithElements[];
  activePageId: string;
  theme: "dark" | "light";
  onClose: () => void;
  onOpenOverview: () => void;
  onSelectPage: (pageId: string) => void;
  onCreatePage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onReorderPages: (fromIndex: number, toIndex: number) => void;
  onDeletePage: (pageId: string) => void;
}

export const PageThumbnailStrip: React.FC<PageThumbnailStripProps> = ({
  open,
  pages,
  activePageId,
  theme,
  onClose,
  onOpenOverview,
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
    }
  }, [open]);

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
    <section
      id="board-page-strip"
      aria-label="Board pages thumbnail strip"
      className="fixed bottom-[68px] left-1/2 -translate-x-1/2 z-[174] w-fit max-w-[calc(100vw-2.5rem)] foundry-glass-popover rounded-[16px] border border-[var(--su-glass-border-strong)] p-3 text-[var(--su-text-primary)] animate-in fade-in slide-in-from-bottom-2 duration-[180ms] select-none"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-4 pb-2.5 mb-2.5 border-b border-[var(--su-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] font-semibold text-[var(--su-text-primary)] whitespace-nowrap">
            Pages
          </span>
          <span className="text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
            {pages.length} {pages.length === 1 ? "page" : "pages"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenOverview}
            className="h-7 px-2.5 rounded-[8px] text-[11px] font-medium text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--su-focus-ring)]"
            title="Open page overview grid"
          >
            <LayoutGrid size={12} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse pages strip"
            title="Collapse pages strip"
            className="w-7 h-7 rounded-[8px] flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--su-focus-ring)]"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Horizontally Scrollable Page Cards */}
      <div
        role="list"
        className="flex items-stretch gap-2.5 overflow-x-auto foundry-scroll-area pb-1 max-w-[calc(100vw-4.5rem)]"
      >
        {pages.map((entry, idx) => {
          const { page, elements } = entry;
          const isActive = page.id === activePageId;
          const isEditing = editingId === page.id;
          const isConfirmingDelete = confirmDeleteId === page.id;
          const isDragOver = dragOverIndex === idx && dragIndex !== idx;

          return (
            <div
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
              className={`group relative w-[176px] shrink-0 rounded-[12px] border overflow-hidden transition-[border-color,box-shadow,transform,opacity] duration-[160ms] ${
                isActive
                  ? "foundry-glass-raised border-[var(--su-accent)] shadow-[var(--su-shadow-sm)]"
                  : isDragOver
                  ? "foundry-glass-raised border-[var(--su-accent)]/75 border-dashed"
                  : "bg-[var(--su-glass-bg-control)] border-[var(--su-glass-border)] hover:border-[var(--su-glass-border-strong)]"
              } ${dragIndex === idx ? "opacity-55" : "opacity-100"}`}
            >
              {/* Preview Area */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => onSelectPage(page.id)}
                  aria-label={`Open ${page.name}`}
                  aria-current={isActive ? "page" : undefined}
                  className="block w-full aspect-[16/10] overflow-hidden border-b border-[var(--su-border)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--su-focus-ring)]"
                >
                  <PagePreviewThumb
                    elements={elements}
                    pageName={page.name}
                    theme={theme}
                    width={224}
                    height={140}
                  />
                </button>

                {/* Hover/Focus Action Bar overlaid on top-right so titles never truncate */}
                {!isEditing && !isConfirmingDelete && (
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 px-1 py-0.5 rounded-[7px] foundry-glass-popover border border-[var(--su-glass-border)] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-[120ms]">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onReorderPages(idx, idx - 1); }}
                      disabled={idx === 0}
                      title="Move page left"
                      aria-label={`Move ${page.name} left`}
                      className="w-5 h-5 rounded flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronLeft size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onReorderPages(idx, idx + 1); }}
                      disabled={idx === pages.length - 1}
                      title="Move page right"
                      aria-label={`Move ${page.name} right`}
                      className="w-5 h-5 rounded flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronRight size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); startRename(page); }}
                      title="Rename page"
                      aria-label={`Rename ${page.name}`}
                      className="w-5 h-5 rounded flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                    >
                      <Pencil size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onDuplicatePage(page.id); }}
                      title="Duplicate page"
                      aria-label={`Duplicate ${page.name}`}
                      className="w-5 h-5 rounded flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                    >
                      <Copy size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); handleRequestDelete(entry); }}
                      disabled={pages.length <= 1}
                      title={pages.length <= 1 ? "Cannot delete the only page" : "Delete page"}
                      aria-label={`Delete ${page.name}`}
                      className="w-5 h-5 rounded flex items-center justify-center text-[var(--su-text-secondary)] hover:text-[#f87171] hover:bg-[#ef4444]/15 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                )}
              </div>

              {/* Inline Delete Confirmation Overlay */}
              {isConfirmingDelete && (
                <div className="absolute inset-0 z-10 foundry-glass-modal flex flex-col items-center justify-center gap-2 p-2.5 text-center">
                  <span className="text-[11px] font-medium text-[var(--su-text-primary)] leading-tight">
                    Delete {page.name}?
                  </span>
                  <span className="text-[10px] text-[var(--su-text-muted)] tabular-nums">
                    {elements.length} {elements.length === 1 ? "item" : "items"} will be removed
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="h-6 px-2.5 rounded-[6px] text-[10.5px] font-medium bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        onDeletePage(page.id);
                      }}
                      className="h-6 px-2.5 rounded-[6px] text-[10.5px] font-semibold bg-[#dc2626] hover:bg-[#b91c1c] text-white cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}

              {/* Footer: Full-width Index + Name */}
              <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                {isEditing ? (
                  <div className="flex items-center gap-1 flex-1 min-w-0">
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
                      className="w-full h-6 px-1.5 rounded-[6px] text-[11px] font-medium bg-[var(--su-bg-panel)] border border-[var(--su-focus-ring)] text-[var(--su-text-primary)] outline-none"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commitRename(page)}
                      aria-label="Confirm rename"
                      className="w-5 h-5 shrink-0 flex items-center justify-center rounded text-[var(--su-accent)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                    >
                      <Check size={12} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectPage(page.id)}
                    onDoubleClick={() => startRename(page)}
                    title={`${page.name} (double-click to rename)`}
                    className="flex items-center justify-between gap-2 min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[10.5px] text-[var(--su-text-muted)] tabular-nums shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-[11.5px] font-medium text-[var(--su-text-primary)] truncate">
                        {page.name}
                      </span>
                    </span>
                    <span className="text-[10px] text-[var(--su-text-muted)] tabular-nums shrink-0">
                      {elements.length}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Create New Page Card */}
        <button
          type="button"
          onClick={onCreatePage}
          aria-label="Create new page"
          title="Create new page"
          className="w-[104px] shrink-0 rounded-[12px] border border-dashed border-[var(--su-glass-border-strong)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] hover:border-[var(--su-accent)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--su-focus-ring)] min-h-[124px]"
        >
          <Plus size={16} strokeWidth={2} />
          <span className="text-[11px] font-medium whitespace-nowrap">New page</span>
        </button>
      </div>
    </section>
  );
};
