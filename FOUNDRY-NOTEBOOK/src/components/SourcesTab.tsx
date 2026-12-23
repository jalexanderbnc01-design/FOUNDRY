import { SampleBadge } from "@/components/SampleBadge";
import { useState } from "react";
import {
  CheckSquare,
  Square,
  Trash2,
  ExternalLink,
  FolderOpen,
  Globe,
  Highlighter,
  Plus,
  X,
  Edit3,
  BookOpen,
  MessageSquare,
  Navigation,
  Volume2,
} from "lucide-react";
import { ago, type SourceItem, type SourceKind } from "@/lib/blocks";
import type { KBFile } from "@/lib/knowledgeBase";
import { setActiveDrag, type DragPayload } from "@/lib/dnd";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_STYLES,
  type HighlightCategory,
  type HighlightColorId,
  type SavedHighlight,
} from "@/lib/reading";

function mapKbKindToSourceKind(kind: KBFile["kind"]): SourceKind {
  switch (kind) {
    case "pdf":
      return "pdf";
    case "docx":
    case "doc":
      return "word";
    case "markdown":
      return "markdown";
    case "image":
      return "image";
    default:
      return "text";
  }
}

export function SourcesTab({
  sources,
  onChangeSources,
  onAddNote,
  onPreviewSource,
  kbFiles = [],
  onToggleKbSource,
  onOpenInViewer,
  subTab: controlledSubTab,
  onChangeSubTab,
  allHighlights = [],
  highlightCategories = [],
  onNavigateToHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onReadAloudText,
}: {
  sources: SourceItem[];
  onChangeSources: (next: SourceItem[]) => void;
  onAddNote: () => void;
  onPreviewSource: (source: SourceItem) => void;
  kbFiles?: KBFile[] | undefined;
  onToggleKbSource?: ((fileId: string) => void) | undefined;
  onOpenInViewer?: ((fileId: string) => void) | undefined;
  subTab?: "sources" | "highlights" | undefined;
  onChangeSubTab?: ((next: "sources" | "highlights") => void) | undefined;
  allHighlights?: SavedHighlight[] | undefined;
  highlightCategories?: HighlightCategory[] | undefined;
  onNavigateToHighlight?: ((highlight: SavedHighlight) => void) | undefined;
  onUpdateHighlight?:
    | ((
        id: string,
        patch: Partial<Pick<SavedHighlight, "color" | "categoryId" | "comment">>,
      ) => void)
    | undefined;
  onDeleteHighlight?: ((id: string) => void) | undefined;
  onReadAloudText?: ((text: string) => void) | undefined;
}) {
  const [localSubTab, setLocalSubTab] = useState<"sources" | "highlights">("sources");
  const subTab = controlledSubTab ?? localSubTab;
  const setSubTab = (next: "sources" | "highlights") => {
    setLocalSubTab(next);
    onChangeSubTab?.(next);
  };

  const [hlSearch, setHlSearch] = useState("");
  const [hlFilterCat, setHlFilterCat] = useState<string>("all");
  const [hlFilterColor, setHlFilterColor] = useState<string>("all");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");

  const [search, setSearch] = useState("");
  const [researchQuery, setResearchQuery] = useState("");
  const [researchMode, setResearchMode] = useState<
    "Web" | "Fast Research" | "Deep Research" | "XRAG"
  >("Fast Research");
  const [showBanner, setShowBanner] = useState(true);
  const [showKbPicker, setShowKbPicker] = useState(false);
  const [addModal, setAddModal] = useState(false);

  // New source form
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<SourceKind>("pdf");
  const [newContent, setNewContent] = useState("");
  const [newCategory, setNewCategory] = useState("General");

  // Live-resolve KB-linked sources without duplicating file contents
  const resolvedSources = sources.map((src) => {
    if (!src.kbFileId) return src;
    const kb = kbFiles.find((f) => f.id === src.kbFileId);
    if (!kb) return src;
    const liveContent =
      kb.editedTextContent ??
      kb.textContent ??
      (kb.kind === "pdf" || kb.kind === "docx" || kb.kind === "image"
        ? `Linked Knowledge Base ${kb.ext} document (${kb.sizeLabel}). Open in Document Viewer to inspect full contents.`
        : "");
    return {
      ...src,
      title: kb.name,
      kind: mapKbKindToSourceKind(kb.kind),
      content: liveContent,
      updatedAt: kb.updatedAt,
    };
  });

  const linkedKbIds = new Set(
    sources.map((s) => s.kbFileId).filter((id): id is string => Boolean(id)),
  );

  const filtered = resolvedSources.filter(
    (s) =>
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.category.toLowerCase().includes(search.toLowerCase()),
  );

  const allSelected = resolvedSources.length > 0 && resolvedSources.every((s) => s.selected);
  const selectedCount = resolvedSources.filter((s) => s.selected).length;

  const toggleAll = () => {
    const nextVal = !allSelected;
    onChangeSources(sources.map((s) => ({ ...s, selected: nextVal })));
  };

  const toggleOne = (id: string) => {
    onChangeSources(sources.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s)));
  };

  const deleteSource = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChangeSources(sources.filter((s) => s.id !== id));
  };

  const handleCreateSource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const item: SourceItem = {
      id: Math.random().toString(36).slice(2, 8),
      title: newTitle.trim(),
      kind: newKind,
      content: newContent.trim() || "Empty source document.",
      selected: true,
      category: newCategory.trim() || "General",
      updatedAt: Date.now(),
    };
    onChangeSources([item, ...sources]);
    setNewTitle("");
    setNewContent("");
    setAddModal(false);
  };

  const filteredHighlights = allHighlights.filter((h) => {
    if (hlFilterCat !== "all" && h.categoryId !== hlFilterCat) return false;
    if (hlFilterColor !== "all" && h.color !== hlFilterColor) return false;
    const q = hlSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      h.text.toLowerCase().includes(q) ||
      h.comment.toLowerCase().includes(q) ||
      h.sourceName.toLowerCase().includes(q) ||
      h.pageTitle.toLowerCase().includes(q) ||
      h.columnTitle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex h-full flex-col space-y-3 overflow-y-auto p-3 text-sidebar-foreground">
      {/* Sub-navigation: Sources vs Highlights Library */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary/60 p-0.5 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setSubTab("sources")}
          className={`rounded-md px-2 py-1 transition-colors tabular-nums ${
            subTab === "sources"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Sources ({resolvedSources.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("highlights")}
          className={`flex items-center justify-center gap-1 rounded-md px-2 py-1 transition-colors tabular-nums ${
            subTab === "highlights"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Highlighter className="h-3 w-3 text-amber-400" />
          <span>Highlights ({allHighlights.length})</span>
        </button>
      </div>

      {subTab === "highlights" ? (
        <div
          data-highlights-library="true"
          className="flex flex-1 flex-col space-y-2.5 overflow-hidden"
        >
          <input
            value={hlSearch}
            onChange={(e) => setHlSearch(e.target.value)}
            placeholder="Search highlights, notes, or sources..."
            aria-label="Search highlights library"
            className="w-full rounded border border-sidebar-border bg-background/40 px-2.5 py-1.5 text-xs outline-none placeholder:text-muted-foreground focus:border-ring"
          />

          <div className="flex items-center gap-1.5 text-[11px]">
            <select
              value={hlFilterCat}
              onChange={(e) => setHlFilterCat(e.target.value)}
              aria-label="Filter highlights by category"
              className="min-w-0 flex-1 rounded border border-sidebar-border bg-sidebar px-2 py-1 text-foreground outline-none"
            >
              <option value="all">All categories</option>
              {highlightCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={hlFilterColor}
              onChange={(e) => setHlFilterColor(e.target.value)}
              aria-label="Filter highlights by color"
              className="rounded border border-sidebar-border bg-sidebar px-2 py-1 text-foreground outline-none"
            >
              <option value="all">All colors</option>
              {HIGHLIGHT_COLORS.map((cid) => (
                <option key={cid} value={cid}>
                  {HIGHLIGHT_COLOR_STYLES[cid].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
            {filteredHighlights.length === 0 ? (
              <div className="rounded-lg border border-dashed border-sidebar-border p-4 text-center text-xs text-muted-foreground">
                {allHighlights.length === 0
                  ? "No highlights yet. Select text in any notebook column or document to create one."
                  : "No highlights match your current filters."}
              </div>
            ) : (
              filteredHighlights.map((h) => {
                const style = HIGHLIGHT_COLOR_STYLES[h.color];
                const catLabel =
                  highlightCategories.find((c) => c.id === h.categoryId)?.label ?? "Highlight";
                const isEditingComment = editingCommentId === h.id;

                return (
                  <div
                    key={h.id}
                    draggable
                    data-library-highlight-id={h.id}
                    onDragStart={(e) => {
                      const payload: DragPayload = {
                        source: "highlight",
                        highlightId: h.id,
                      };
                      e.dataTransfer.effectAllowed = "copy";
                      e.dataTransfer.setData("application/x-sn-highlight", JSON.stringify(payload));
                      e.dataTransfer.setData("text/plain", h.text);
                      setActiveDrag(payload);
                    }}
                    onDragEnd={() => setActiveDrag(null)}
                    onClick={() => onNavigateToHighlight?.(h)}
                    style={{ borderLeftColor: style.swatch }}
                    className="group cursor-pointer space-y-1.5 rounded-lg border border-sidebar-border border-l-[3px] bg-card/35 p-2.5 text-xs transition-colors hover:border-ring/50 hover:bg-sidebar-accent/70"
                  >
                    <p className="line-clamp-3 leading-relaxed text-foreground">“{h.text}”</p>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground tabular-nums">
                      <span className="truncate font-medium text-foreground/80">
                        {h.sourceType === "document"
                          ? h.sourceName
                          : `${h.pageTitle} · ${h.columnTitle}`}
                      </span>
                      <span>{ago(h.createdAt)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span>{catLabel}</span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        {HIGHLIGHT_COLORS.map((cid) => (
                          <button
                            key={cid}
                            type="button"
                            onClick={() =>
                              onUpdateHighlight?.(h.id, { color: cid as HighlightColorId })
                            }
                            aria-label={`Change highlight color to ${HIGHLIGHT_COLOR_STYLES[cid].label}`}
                            className={`h-2.5 w-2.5 rounded-full transition-transform ${
                              h.color === cid
                                ? "scale-125 ring-1 ring-white"
                                : "opacity-60 hover:opacity-100"
                            }`}
                            style={{ backgroundColor: HIGHLIGHT_COLOR_STYLES[cid].swatch }}
                          />
                        ))}
                      </div>
                    </div>

                    {isEditingComment ? (
                      <div
                        className="flex items-center gap-1 pt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          autoFocus
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              onUpdateHighlight?.(h.id, { comment: commentDraft.trim() });
                              setEditingCommentId(null);
                            } else if (e.key === "Escape") {
                              setEditingCommentId(null);
                            }
                          }}
                          placeholder="Write comment..."
                          className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-0.5 text-[11px] text-foreground outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateHighlight?.(h.id, { comment: commentDraft.trim() });
                            setEditingCommentId(null);
                          }}
                          className="rounded bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground"
                        >
                          Save
                        </button>
                      </div>
                    ) : h.comment ? (
                      <p className="rounded bg-background/50 px-2 py-1 text-[11px] text-muted-foreground">
                        {h.comment}
                      </p>
                    ) : null}

                    <div
                      className="flex items-center justify-end gap-1 pt-0.5 opacity-80 group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {onReadAloudText && (
                        <button
                          type="button"
                          onClick={() => onReadAloudText(h.text)}
                          className="rounded p-1 text-muted-foreground hover:bg-background hover:text-sky-400"
                          title="Read highlight aloud"
                        >
                          <Volume2 className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommentId(h.id);
                          setCommentDraft(h.comment);
                        }}
                        className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                        title={h.comment ? "Edit comment" : "Add comment"}
                      >
                        <MessageSquare className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateToHighlight?.(h)}
                        className="rounded p-1 text-muted-foreground hover:bg-background hover:text-primary"
                        title="Jump to location"
                      >
                        <Navigation className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteHighlight?.(h.id)}
                        className="rounded p-1 text-muted-foreground hover:bg-background hover:text-destructive"
                        title="Delete highlight"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <>
          {/* NotebookLM Banner */}
          {showBanner && (
            <div className="relative rounded-xl border border-border bg-card/60 p-3 text-xs shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <span className="text-base">📄</span>
                  <div>
                    <p className="font-semibold text-foreground">Connected Knowledge Base</p>
                    <p className="mt-0.5 leading-relaxed text-muted-foreground">
                      Link Knowledge Base documents directly as sources, open them in the viewer, or
                      drag into any column.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBanner(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Add Sources & Create Note Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAddModal(true)}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
            >
              <Plus className="h-3.5 w-3.5" /> Add sources
            </button>
            <button
              type="button"
              onClick={onAddNote}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-sidebar-border bg-sidebar-accent/50 px-3 py-2 text-xs font-medium text-sidebar-accent-foreground transition-colors hover:bg-sidebar-accent"
            >
              <Edit3 className="h-3.5 w-3.5" /> Create note
            </button>
          </div>

          {/* Knowledge Base File Picker */}
          {kbFiles.length > 0 && onToggleKbSource && (
            <div className="rounded-lg border border-sidebar-border bg-card/30">
              <button
                type="button"
                onClick={() => setShowKbPicker((v) => !v)}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs font-medium text-sidebar-accent-foreground hover:bg-sidebar-accent/40"
              >
                <span className="flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-primary" />
                  <span>Link from Knowledge Base</span>
                </span>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {linkedKbIds.size}/{kbFiles.length}
                </span>
              </button>

              {showKbPicker && (
                <div className="max-h-40 space-y-1 overflow-y-auto border-t border-sidebar-border p-2">
                  {kbFiles.map((file) => {
                    const isLinked = linkedKbIds.has(file.id);
                    return (
                      <div
                        key={file.id}
                        className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-xs hover:bg-sidebar-accent/50"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleKbSource(file.id)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          {isLinked ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-primary" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="truncate">{file.name}</span>
                        </button>
                        {onOpenInViewer && (
                          <button
                            type="button"
                            onClick={() => onOpenInViewer(file.id)}
                            className="shrink-0 text-[10px] text-muted-foreground hover:text-primary"
                            title="Open in Document Viewer"
                          >
                            View
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Search web for new sources / research box */}
          <div className="space-y-2 rounded-xl border border-sidebar-border bg-card/40 p-2.5">
            <div className="flex items-center gap-2 rounded-md border border-sidebar-border bg-background/50 px-2.5 py-1.5">
              <Globe className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Search the web for new sources..."
                className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <div className="flex items-center gap-1">
                <select
                  value={researchMode}
                  onChange={(e) => setResearchMode(e.target.value as typeof researchMode)}
                  className="rounded border border-sidebar-border bg-sidebar px-2 py-1 text-xs text-foreground outline-none"
                >
                  <option value="Web">Web Search (Offline)</option>
                  <option value="Fast Research">Fast Research (Offline)</option>
                  <option value="Deep Research">Deep Research (Offline)</option>
                  <option value="XRAG">XRAG Knowledge (Disconnected)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!researchQuery.trim()) return;
                  const item: SourceItem = {
                    id: Math.random().toString(36).slice(2, 8),
                    title: `Web Research: ${researchQuery}`,
                    kind: "link",
                    content: `Research query "${researchQuery}" queued for ${researchMode}. External research service is currently disconnected.`,
                    selected: true,
                    category: "Web Search",
                    updatedAt: Date.now(),
                  };
                  onChangeSources([item, ...sources]);
                  setResearchQuery("");
                }}
                className="flex items-center gap-1 rounded bg-secondary px-2.5 py-1 font-medium text-secondary-foreground hover:bg-secondary/80"
              >
                <span>Research</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Sources list header */}
          <div className="flex items-center justify-between px-1 pt-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-2 tabular-nums">
              <span>Sources ({resolvedSources.length})</span>
              <span>·</span>
              <span className="font-medium text-primary">{selectedCount} selected for AI</span>
            </div>
            <button
              type="button"
              onClick={toggleAll}
              className="flex items-center gap-1 text-xs font-medium hover:text-foreground"
            >
              <span>Select all</span>
              {allSelected ? (
                <CheckSquare className="h-3.5 w-3.5 text-primary" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="px-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter sources..."
              className="w-full rounded border border-sidebar-border bg-background/40 px-2.5 py-1 text-xs outline-none placeholder:text-muted-foreground"
            />
          </div>

          {/* Sources list */}
          <div className="flex-1 space-y-1.5 overflow-y-auto">
            {filtered.map((src) => (
              <div
                key={src.id}
                draggable
                onDragStart={(e) => {
                  if (src.kbFileId) {
                    const payload: DragPayload = {
                      source: "kb-file",
                      fileId: src.kbFileId,
                    };
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("application/x-sn-kb", JSON.stringify(payload));
                    e.dataTransfer.setData("text/plain", src.title);
                    setActiveDrag(payload);
                  } else {
                    const payload: DragPayload = {
                      source: "bay",
                      blockType: "text",
                    };
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("application/x-sn-component", JSON.stringify(payload));
                    e.dataTransfer.setData("text/plain", src.title);
                    setActiveDrag(payload);
                  }
                }}
                onDragEnd={() => setActiveDrag(null)}
                onClick={() => onPreviewSource(src)}
                className="group flex cursor-grab items-center justify-between rounded-lg border border-sidebar-border bg-card/30 p-2.5 transition-colors hover:border-ring/50 hover:bg-sidebar-accent active:cursor-grabbing"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="shrink-0 text-base">
                    {src.kind === "pdf"
                      ? "📕"
                      : src.kind === "markdown"
                        ? "📝"
                        : src.kind === "youtube"
                          ? "▶️"
                          : src.kind === "image"
                            ? "🖼️"
                            : "📄"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-sidebar-accent-foreground">
                      {src.title}
                      {src.sample && <SampleBadge className="ml-1.5 align-middle" />}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {src.kbFileId ? "KB Link" : src.category} · {src.kind.toUpperCase()}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {src.kbFileId && onOpenInViewer && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenInViewer(src.kbFileId!);
                      }}
                      className="rounded p-1 text-muted-foreground opacity-0 hover:text-primary group-hover:opacity-100"
                      title="Open in Document Viewer"
                    >
                      <BookOpen className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => deleteSource(src.id, e)}
                    className="rounded p-1 text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100"
                    title="Remove source"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleOne(src.id);
                    }}
                    className="cursor-pointer p-1 text-primary"
                  >
                    {src.selected ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Add Source Modal / Drawer */}
          {addModal && (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
              <form
                onSubmit={handleCreateSource}
                className="w-full max-w-sm rounded-xl border border-border bg-card p-4 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-sm font-bold text-foreground">Add New Source</span>
                  <button
                    type="button"
                    onClick={() => setAddModal(false)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1 text-xs">
                  <label className="text-muted-foreground">Title</label>
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Source title or filename..."
                    className="w-full rounded border border-input bg-background px-2.5 py-1.5 text-foreground outline-none focus:border-ring"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="space-y-1">
                    <label className="text-muted-foreground">Type</label>
                    <select
                      value={newKind}
                      onChange={(e) => setNewKind(e.target.value as SourceKind)}
                      className="w-full rounded border border-input bg-background px-2 py-1.5 text-foreground outline-none"
                    >
                      <option value="pdf">PDF Document</option>
                      <option value="word">Word Document</option>
                      <option value="markdown">Markdown</option>
                      <option value="text">Text File</option>
                      <option value="image">Image Asset</option>
                      <option value="link">Website Link</option>
                      <option value="youtube">YouTube Video</option>
                      <option value="note">Personal Note</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-muted-foreground">Category</label>
                    <input
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      placeholder="Category..."
                      className="w-full rounded border border-input bg-background px-2.5 py-1.5 text-foreground outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <label className="text-muted-foreground">Content / Notes / Excerpt</label>
                  <textarea
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    rows={4}
                    placeholder="Paste source text, summary, or link notes..."
                    className="w-full resize-none rounded border border-input bg-background p-2 text-foreground outline-none focus:border-ring"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddModal(false)}
                    className="rounded px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    Add Source
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
