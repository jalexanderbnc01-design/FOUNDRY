import { SampleBadge } from "@/components/SampleBadge";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  BookMarked,
  ChevronRight,
  Clock,
  Eye,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  KB_ROOT_ID,
  getDirectFolderCounts,
  getFolderBreadcrumbs,
  type KBFile,
  type KBFolder,
} from "@/lib/knowledgeBase";
import { getKbBinary } from "@/lib/kbBinaryStore";
import { KbFileGlyph } from "@/components/KnowledgeBaseSidebar";
import { getActiveDrag, setActiveDrag, type DragPayload } from "@/lib/dnd";
import { ago } from "@/lib/blocks";

function FileImageThumbnail({ file }: { file: KBFile }) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (file.kind !== "image") return;
    let active = true;
    let objectUrl: string | null = null;
    void getKbBinary(file.id).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setThumbUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.id, file.kind, file.updatedAt]);

  if (file.kind === "image" && thumbUrl) {
    return <img src={thumbUrl} alt={file.name} className="h-full w-full object-cover" />;
  }

  const excerpt = (file.editedTextContent ?? file.textContent ?? "").trim();

  return (
    <div className="flex h-full w-full flex-col justify-between bg-background/70 p-2.5 text-left">
      <div className="flex items-center justify-between">
        <KbFileGlyph kind={file.kind} className="h-4 w-4" />
        <span className="font-mono text-[10px] font-semibold tracking-wider text-muted-foreground">
          {file.ext}
        </span>
      </div>
      {excerpt ? (
        <p className="line-clamp-3 font-mono text-[10px] leading-relaxed text-muted-foreground/90">
          {excerpt}
        </p>
      ) : (
        <div className="space-y-1.5 py-1">
          <div className="h-1.5 w-4/5 rounded-sm bg-white/10" />
          <div className="h-1.5 w-3/5 rounded-sm bg-white/10" />
          <div className="h-1.5 w-2/3 rounded-sm bg-white/10" />
        </div>
      )}
    </div>
  );
}

export function KnowledgeBaseLibrary({
  folders,
  files,
  activeFolderId,
  selectedFileId,
  recentlyOpenedIds,
  viewMode,
  linkedSourceFileIds,
  onChangeViewMode,
  onSelectFolder,
  onOpenFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onUploadFiles,
  onMoveFile,
  onRenameFile,
  onDeleteFile,
  onUpdateFileTags,
  onToggleSourceFile,
}: {
  folders: KBFolder[];
  files: KBFile[];
  activeFolderId: string;
  selectedFileId: string | null;
  recentlyOpenedIds: string[];
  viewMode: "grid" | "list";
  linkedSourceFileIds: Set<string>;
  onChangeViewMode: (mode: "grid" | "list") => void;
  onSelectFolder: (folderId: string) => void;
  onOpenFile: (fileId: string) => void;
  onCreateFolder: (name: string, parentId: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onUploadFiles: (fileList: File[], targetFolderId: string) => void;
  onMoveFile: (fileId: string, targetFolderId: string) => void;
  onRenameFile: (fileId: string, name: string) => void;
  onDeleteFile: (fileId: string) => void;
  onUpdateFileTags: (fileId: string, tags: string[]) => void;
  onToggleSourceFile: (fileId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string>("");
  const [sortBy, setSortBy] = useState<"name" | "updatedAt" | "sizeBytes">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [editingTagFileId, setEditingTagFileId] = useState<string | null>(null);
  const [newTagText, setNewTagText] = useState("");
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  const [dropZoneOver, setDropZoneOver] = useState(false);

  const uploadRef = useRef<HTMLInputElement | null>(null);

  const activeFolder =
    folders.find((f) => f.id === activeFolderId) ??
    folders.find((f) => f.id === KB_ROOT_ID) ??
    folders[0];
  const breadcrumbs = getFolderBreadcrumbs(folders, activeFolderId);

  const allTags = useMemo(() => Array.from(new Set(files.flatMap((f) => f.tags))).sort(), [files]);

  const recentFiles = useMemo(
    () =>
      recentlyOpenedIds
        .map((id) => files.find((f) => f.id === id))
        .filter((f): f is KBFile => Boolean(f))
        .slice(0, 6),
    [recentlyOpenedIds, files],
  );

  const childFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (activeTag) return [];
    if (q) {
      return folders.filter((f) => f.id !== KB_ROOT_ID && f.name.toLowerCase().includes(q));
    }
    return folders.filter((f) => f.parentId === activeFolderId);
  }, [folders, activeFolderId, activeTag, search]);

  const visibleFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = files.filter((file) => {
      const inFolder = activeFolderId === KB_ROOT_ID ? true : file.folderId === activeFolderId;
      const matchesFolder = activeTag || q ? true : inFolder;
      const matchesTag = !activeTag || file.tags.includes(activeTag);
      const matchesQuery =
        !q ||
        file.name.toLowerCase().includes(q) ||
        file.tags.some((t) => t.toLowerCase().includes(q)) ||
        (file.textContent ?? "").toLowerCase().includes(q);
      return matchesFolder && matchesTag && matchesQuery;
    });

    // When on root without search/tag, show files inside root OR let user see direct root files + child folders cleanly.
    const scoped =
      !activeTag && !q && activeFolderId === KB_ROOT_ID
        ? filtered.filter((f) => f.folderId === KB_ROOT_ID)
        : filtered;

    return [...scoped].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "name") cmp = a.name.localeCompare(b.name);
      else if (sortBy === "updatedAt") cmp = a.updatedAt - b.updatedAt;
      else cmp = a.sizeBytes - b.sizeBytes;
      return cmp * (sortDir === "asc" ? 1 : -1);
    });
  }, [files, activeFolderId, activeTag, search, sortBy, sortDir]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim(), activeFolderId || KB_ROOT_ID);
    setNewFolderName("");
    setCreatingFolder(false);
  };

  const handleAddTag = (file: KBFile) => {
    const tag = newTagText.trim();
    if (!tag) {
      setEditingTagFileId(null);
      return;
    }
    if (!file.tags.includes(tag)) {
      onUpdateFileTags(file.id, [...file.tags, tag]);
    }
    setNewTagText("");
    setEditingTagFileId(null);
  };

  return (
    <div
      className="flex h-full flex-1 flex-col overflow-y-auto bg-background px-6 py-5 sm:px-8"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDropZoneOver(true);
        }
      }}
      onDragLeave={() => setDropZoneOver(false)}
      onDrop={(e) => {
        setDropZoneOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          onUploadFiles(Array.from(e.dataTransfer.files), activeFolderId || KB_ROOT_ID);
        }
      }}
    >
      {/* Top Breadcrumb & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <nav
            className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
            aria-label="Library breadcrumbs"
          >
            {breadcrumbs.map((crumb, idx) => (
              <span key={crumb.id} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5" />}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTag("");
                    onSelectFolder(crumb.id);
                  }}
                  className={`rounded px-1 py-0.5 transition-colors hover:bg-accent hover:text-foreground ${
                    idx === breadcrumbs.length - 1 && !activeTag
                      ? "font-medium text-foreground"
                      : ""
                  }`}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
            {activeTag && (
              <span className="inline-flex items-center gap-1 text-foreground">
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Tag: {activeTag}</span>
                <button
                  type="button"
                  onClick={() => setActiveTag("")}
                  className="ml-1 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  title="Clear tag filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </nav>

          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {activeTag ? `Tag: ${activeTag}` : activeFolder?.name || "Knowledge Base"}
          </h1>
          <p className="text-xs text-muted-foreground tabular-nums">
            {childFolders.length} {childFolders.length === 1 ? "folder" : "folders"} ·{" "}
            {visibleFiles.length} {visibleFiles.length === 1 ? "document" : "documents"} ·{" "}
            {files.length} total in Knowledge Base
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={uploadRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.md,.markdown,.txt,.text,image/*"
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              if (picked.length) onUploadFiles(picked, activeFolderId || KB_ROOT_ID);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => setCreatingFolder((v) => !v)}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-secondary/50 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Folder
          </button>
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Files
          </button>
        </div>
      </div>

      {/* Inline Create Folder Bar */}
      {creatingFolder && (
        <form
          onSubmit={handleCreateFolder}
          className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3"
        >
          <Folder className="h-4 w-4 text-primary" />
          <input
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={`New folder inside ${activeFolder?.name ?? "Knowledge Base"}...`}
            className="min-w-[200px] flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            className="rounded bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setCreatingFolder(false)}
            className="rounded px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent"
          >
            Cancel
          </button>
        </form>
      )}

      {dropZoneOver && (
        <div className="mt-4 rounded-md border border-dashed border-primary bg-primary/10 px-4 py-3 text-center text-xs font-medium text-foreground">
          Drop files here to upload into {activeFolder?.name ?? "Knowledge Base"}
        </div>
      )}

      {/* Search, Tags Filter, Sort, and Grid/List Toggle */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border border-border bg-card/60 px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter documents by name, tag, or content..."
            className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "name" | "updatedAt" | "sizeBytes")}
            className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none"
            aria-label="Sort documents"
          >
            <option value="name">Sort: Name</option>
            <option value="updatedAt">Sort: Recent</option>
            <option value="sizeBytes">Sort: Size</option>
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            title="Reverse sort order"
            aria-label="Reverse sort order"
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center rounded-md border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => onChangeViewMode("grid")}
              className={`rounded-sm p-1 ${
                viewMode === "grid"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="Grid view"
              aria-label="Grid view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("list")}
              className={`rounded-sm p-1 ${
                viewMode === "list"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              title="List view"
              aria-label="List view"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Tag Filter Row */}
      {allTags.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <Tag className="h-3 w-3" /> Tags:
          </span>
          <button
            type="button"
            onClick={() => setActiveTag("")}
            className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
              activeTag === ""
                ? "border-primary/60 bg-primary/15 text-foreground"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            All
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTag(activeTag === tag ? "" : tag)}
              className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                activeTag === tag
                  ? "border-primary/60 bg-primary/15 text-foreground"
                  : "border-border text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Recently Opened Documents */}
      {recentFiles.length > 0 && !search && !activeTag && (
        <section className="mt-6">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span>Recently Opened</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recentFiles.map((file) => (
              <button
                key={`recent-${file.id}`}
                type="button"
                onClick={() => onOpenFile(file.id)}
                className={`flex items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors ${
                  selectedFileId === file.id
                    ? "border-primary/70 bg-primary/10"
                    : "border-border bg-card/50 hover:border-ring/50 hover:bg-accent/50"
                }`}
              >
                <KbFileGlyph kind={file.kind} className="h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{file.name}</p>
                  {file.sample && <SampleBadge className="mt-0.5" />}
                  <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                    {file.ext} · {file.lastOpenedAt ? ago(file.lastOpenedAt) : "Opened"}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Folder Cards */}
      {childFolders.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Folders
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {childFolders.map((fld) => {
              const { filesCount, subfoldersCount } = getDirectFolderCounts(folders, files, fld.id);
              const isDropTarget = dropFolderId === fld.id;
              return (
                <div
                  key={fld.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropFolderId(fld.id);
                  }}
                  onDragLeave={() => {
                    if (dropFolderId === fld.id) setDropFolderId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropFolderId(null);
                    const payload = getActiveDrag();
                    setActiveDrag(null);
                    if (payload?.source === "kb-file") {
                      onMoveFile(payload.fileId, fld.id);
                    }
                  }}
                  onClick={() => onSelectFolder(fld.id)}
                  className={`group flex cursor-pointer flex-col justify-between rounded-md border p-3 transition-colors ${
                    isDropTarget
                      ? "border-primary bg-primary/15"
                      : "border-border bg-card/60 hover:border-ring/50 hover:bg-accent/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Folder className="h-5 w-5 text-primary/85" />
                    <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = window.getSelection()?.toString(); // unused, inline prompt below
                          void next;
                          onRenameFolder(fld.id, fld.name + " *");
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFolder(fld.id);
                        }}
                        className="rounded p-1 text-muted-foreground hover:bg-background/70 hover:text-destructive"
                        title="Delete folder"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3">
                    <p className="truncate text-sm font-medium text-foreground">{fld.name}</p>
                    {fld.sample && <SampleBadge className="mt-0.5" />}
                    <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {filesCount} {filesCount === 1 ? "file" : "files"} · {subfoldersCount}{" "}
                      {subfoldersCount === 1 ? "subfolder" : "subfolders"}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Files Section (Grid or List View) */}
      <section className="mt-6 pb-16">
        <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Documents ({visibleFiles.length})
        </h2>

        {visibleFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border bg-card/30 px-4 py-12 text-center">
            <Search className="mb-2 h-6 w-6 text-muted-foreground/70" />
            <p className="text-sm font-medium text-foreground">No documents in this view</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Upload PDF, DOCX, Markdown, Text, or Image files to populate this folder.
            </p>
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="mt-4 flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload files
            </button>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleFiles.map((file) => {
              const isSelected = selectedFileId === file.id;
              const isSource = linkedSourceFileIds.has(file.id);
              const folderName = folders.find((f) => f.id === file.folderId)?.name ?? "Root";

              return (
                <div
                  key={file.id}
                  draggable
                  onDragStart={(e) => {
                    const payload: DragPayload = { source: "kb-file", fileId: file.id };
                    e.dataTransfer.effectAllowed = "copyMove";
                    e.dataTransfer.setData("application/x-sn-kb", JSON.stringify(payload));
                    e.dataTransfer.setData("text/plain", file.name);
                    setActiveDrag(payload);
                  }}
                  onDragEnd={() => setActiveDrag(null)}
                  onClick={() => onOpenFile(file.id)}
                  className={`group flex cursor-pointer flex-col overflow-hidden rounded-md border transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/10"
                      : "border-border bg-card/60 hover:border-ring/50 hover:bg-card"
                  }`}
                >
                  <div className="h-28 w-full overflow-hidden border-b border-border/70">
                    <FileImageThumbnail file={file} />
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      {renamingFileId === file.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameText.trim()) onRenameFile(file.id, renameText.trim());
                            setRenamingFileId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            autoFocus
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            onBlur={() => {
                              if (renameText.trim()) onRenameFile(file.id, renameText.trim());
                              setRenamingFileId(null);
                            }}
                            className="w-full rounded border border-ring bg-background px-1.5 py-0.5 text-xs text-foreground outline-none"
                          />
                        </form>
                      ) : (
                        <p className="truncate text-xs font-semibold text-foreground">
                          {file.name}{file.sample && <SampleBadge className="mt-0.5" />}
                        </p>
                      )}
                      <p className="mt-1 truncate text-[11px] text-muted-foreground tabular-nums">
                        {file.ext} · {file.sizeLabel} · {folderName}
                      </p>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground/80">
                        {file.tags.length > 0 ? file.tags.join(" · ") : "Untagged"}
                      </p>
                    </div>

                    {editingTagFileId === file.id && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAddTag(file);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 flex items-center gap-1"
                      >
                        <input
                          autoFocus
                          value={newTagText}
                          onChange={(e) => setNewTagText(e.target.value)}
                          placeholder="Add tag..."
                          className="min-w-0 flex-1 rounded border border-ring bg-background px-1.5 py-0.5 text-[11px] text-foreground outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground"
                        >
                          Add
                        </button>
                      </form>
                    )}

                    <div
                      className="mt-2.5 flex items-center justify-between border-t border-border/50 pt-2 text-[11px] text-muted-foreground"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleSourceFile(file.id)}
                        className={`flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent ${
                          isSource ? "font-medium text-primary" : ""
                        }`}
                        title={isSource ? "Linked as AI Source" : "Use as Notebook Source"}
                      >
                        <BookMarked className="h-3 w-3" />
                        <span>{isSource ? "Source" : "Link"}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTagFileId(editingTagFileId === file.id ? null : file.id);
                            setNewTagText("");
                          }}
                          className="rounded p-1 hover:bg-accent hover:text-foreground"
                          title="Add tag"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFileId(file.id);
                            setRenameText(file.name);
                          }}
                          className="rounded p-1 hover:bg-accent hover:text-foreground"
                          title="Rename"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFile(file.id)}
                          className="rounded p-1 hover:bg-accent hover:text-destructive"
                          title="Delete"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border bg-card/50">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-secondary/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Name</th>
                  <th className="px-3 py-2.5 font-medium">Folder</th>
                  <th className="px-3 py-2.5 font-medium">Tags</th>
                  <th className="px-3 py-2.5 font-medium text-right">Size</th>
                  <th className="px-3 py-2.5 font-medium text-right">Updated</th>
                  <th className="px-3 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleFiles.map((file) => {
                  const isSelected = selectedFileId === file.id;
                  const isSource = linkedSourceFileIds.has(file.id);
                  const folderName = folders.find((f) => f.id === file.folderId)?.name ?? "Root";

                  return (
                    <tr
                      key={file.id}
                      draggable
                      onDragStart={(e) => {
                        const payload: DragPayload = { source: "kb-file", fileId: file.id };
                        e.dataTransfer.effectAllowed = "copyMove";
                        e.dataTransfer.setData("application/x-sn-kb", JSON.stringify(payload));
                        e.dataTransfer.setData("text/plain", file.name);
                        setActiveDrag(payload);
                      }}
                      onDragEnd={() => setActiveDrag(null)}
                      onClick={() => onOpenFile(file.id)}
                      className={`cursor-pointer border-t border-border/60 transition-colors ${
                        isSelected ? "bg-primary/15" : "hover:bg-accent/40"
                      }`}
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <KbFileGlyph kind={file.kind} className="h-4 w-4 shrink-0" />
                          <span className="truncate font-medium text-foreground">{file.name}{file.sample && <SampleBadge />}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{folderName}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {file.tags.join(" · ") || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                        {file.sizeLabel}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">
                        {new Date(file.updatedAt).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenFile(file.id)}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                            title="Open in viewer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleSourceFile(file.id)}
                            className={`rounded p-1 hover:bg-accent ${
                              isSource
                                ? "text-primary"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                            title={isSource ? "Linked as Source" : "Use as Source"}
                          >
                            <BookMarked className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteFile(file.id)}
                            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
