import { SampleBadge } from "@/components/SampleBadge";
import { useRef, useState, type DragEvent } from "react";
import {
  BookMarked,
  Check,
  ChevronDown,
  ChevronRight,
  File,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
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
  isDescendantFolder,
  type KBFile,
  type KBFolder,
} from "@/lib/knowledgeBase";
import { getActiveDrag, setActiveDrag, type DragPayload } from "@/lib/dnd";

export function KbFileGlyph({
  kind,
  className = "h-3.5 w-3.5",
}: {
  kind: KBFile["kind"];
  className?: string;
}) {
  switch (kind) {
    case "pdf":
      return <FileText className={`${className} text-rose-400`} />;
    case "docx":
    case "doc":
      return <FileText className={`${className} text-sky-400`} />;
    case "markdown":
      return <FileCode2 className={`${className} text-emerald-400`} />;
    case "image":
      return <FileImage className={`${className} text-amber-400`} />;
    case "text":
      return <FileText className={`${className} text-zinc-300`} />;
    default:
      return <File className={`${className} text-muted-foreground`} />;
  }
}

export function KnowledgeBaseSidebar({
  folders,
  files,
  activeFolderId,
  selectedFileId,
  expandedFolderIds,
  sidebarTab,
  linkedSourceFileIds,
  onSelectFolder,
  onToggleExpandFolder,
  onChangeTab,
  onOpenFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveFolder,
  onUploadFiles,
  onRenameFile,
  onMoveFile,
  onDeleteFile,
  onToggleSourceFile,
}: {
  folders: KBFolder[];
  files: KBFile[];
  activeFolderId: string;
  selectedFileId: string | null;
  expandedFolderIds: string[];
  sidebarTab: "folders" | "tags";
  linkedSourceFileIds: Set<string>;
  onSelectFolder: (folderId: string) => void;
  onToggleExpandFolder: (folderId: string) => void;
  onChangeTab: (tab: "folders" | "tags") => void;
  onOpenFile: (fileId: string) => void;
  onCreateFolder: (name: string, parentId: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onMoveFolder: (folderId: string, targetParentId: string) => void;
  onUploadFiles: (fileList: File[], targetFolderId: string) => void;
  onRenameFile: (fileId: string, name: string) => void;
  onMoveFile: (fileId: string, targetFolderId: string) => void;
  onDeleteFile: (fileId: string) => void;
  onToggleSourceFile: (fileId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [creatingInParent, setCreatingInParent] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingId, setRenamingId] = useState<{ kind: "folder" | "file"; id: string } | null>(
    null,
  );
  const [renameVal, setRenameVal] = useState("");
  const [movingFileId, setMovingFileId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const query = search.trim().toLowerCase();
  const allTags = Array.from(new Set(files.flatMap((f) => f.tags))).sort();

  const submitCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creatingInParent || !newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim(), creatingInParent);
    setNewFolderName("");
    setCreatingInParent(null);
  };

  const submitRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingId || !renameVal.trim()) {
      setRenamingId(null);
      return;
    }
    if (renamingId.kind === "folder") {
      onRenameFolder(renamingId.id, renameVal.trim());
    } else {
      onRenameFile(renamingId.id, renameVal.trim());
    }
    setRenamingId(null);
  };

  const handleFolderDrop = (e: DragEvent<HTMLDivElement>, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolderId(null);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(Array.from(e.dataTransfer.files), targetFolderId);
      return;
    }

    let payload = getActiveDrag();
    if (!payload) {
      const raw = e.dataTransfer.getData("application/x-sn-kb");
      if (raw) {
        try {
          payload = JSON.parse(raw) as DragPayload;
        } catch {
          payload = null;
        }
      }
    }
    setActiveDrag(null);
    if (!payload) return;

    if (payload.source === "kb-file") {
      onMoveFile(payload.fileId, targetFolderId);
    } else if (payload.source === "kb-folder") {
      if (
        payload.folderId !== KB_ROOT_ID &&
        !isDescendantFolder(folders, targetFolderId, payload.folderId)
      ) {
        onMoveFolder(payload.folderId, targetFolderId);
      }
    }
  };

  const renderFileRow = (file: KBFile, depth: number) => {
    const isSelected = selectedFileId === file.id;
    const isSourceLinked = linkedSourceFileIds.has(file.id);
    const isRenaming = renamingId?.kind === "file" && renamingId.id === file.id;

    return (
      <div key={file.id} className="space-y-0.5">
        <div
          draggable={!isRenaming}
          onDragStart={(e) => {
            e.stopPropagation();
            const payload: DragPayload = { source: "kb-file", fileId: file.id };
            e.dataTransfer.effectAllowed = "copyMove";
            e.dataTransfer.setData("application/x-sn-kb", JSON.stringify(payload));
            e.dataTransfer.setData("application/x-sn-component", JSON.stringify(payload));
            e.dataTransfer.setData("text/plain", file.name);
            setActiveDrag(payload);
          }}
          onDragEnd={() => setActiveDrag(null)}
          onClick={() => {
            if (!isRenaming) onOpenFile(file.id);
          }}
          style={{ paddingLeft: `${12 + depth * 12}px` }}
          className={`group flex h-7 cursor-pointer items-center gap-1.5 rounded pr-1.5 text-xs transition-colors ${
            isSelected
              ? "bg-primary/20 font-medium text-foreground"
              : "text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          }`}
          title={`${file.name} (${file.ext} · ${file.sizeLabel}) — Click to preview or drag into a column`}
        >
          <KbFileGlyph kind={file.kind} className="h-3.5 w-3.5 shrink-0" />
          {isRenaming ? (
            <form
              onSubmit={submitRename}
              className="flex flex-1 items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                autoFocus
                value={renameVal}
                onChange={(e) => setRenameVal(e.target.value)}
                onBlur={submitRename}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setRenamingId(null);
                }}
                className="min-w-0 flex-1 rounded border border-ring bg-background px-1 py-0.5 text-xs text-foreground outline-none"
              />
            </form>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              {file.sample && <SampleBadge className="mr-1" />}
            </>
          )}

          {!isRenaming && (
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSourceFile(file.id);
                }}
                className={`rounded p-0.5 hover:bg-background/60 ${
                  isSourceLinked
                    ? "text-primary opacity-100"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title={isSourceLinked ? "Remove from Notebook Sources" : "Use as Notebook Source"}
                aria-label="Toggle notebook source"
              >
                <BookMarked className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingId({ kind: "file", id: file.id });
                  setRenameVal(file.name);
                }}
                className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                title="Rename file"
                aria-label="Rename file"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMovingFileId((cur) => (cur === file.id ? null : file.id));
                }}
                className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                title="Move to folder"
                aria-label="Move file"
              >
                <FolderInput className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFile(file.id);
                }}
                className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-destructive"
                title="Delete file"
                aria-label="Delete file"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {movingFileId === file.id && (
          <div
            style={{ marginLeft: `${16 + depth * 12}px` }}
            className="flex items-center gap-1 rounded border border-border bg-background/80 px-1.5 py-1 text-[11px]"
          >
            <span className="text-muted-foreground">Move:</span>
            <select
              value={file.folderId}
              onChange={(e) => {
                onMoveFile(file.id, e.target.value);
                setMovingFileId(null);
              }}
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none"
            >
              {folders.map((fld) => (
                <option key={fld.id} value={fld.id} className="bg-popover text-popover-foreground">
                  {fld.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setMovingFileId(null)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderFolderBranch = (parentId: string | null, depth = 0) => {
    const childFolders = folders.filter((f) => f.parentId === parentId);
    return childFolders.map((folder) => {
      const isExpanded = expandedFolderIds.includes(folder.id);
      const isActive = activeFolderId === folder.id;
      const isDragOver = dragOverFolderId === folder.id;
      const { filesCount, subfoldersCount } = getDirectFolderCounts(folders, files, folder.id);
      const childFiles = files.filter((f) => f.folderId === folder.id);
      const hasChildren = childFolders.length > 0 || subfoldersCount > 0 || childFiles.length > 0;
      const isRenaming = renamingId?.kind === "folder" && renamingId.id === folder.id;

      return (
        <div key={folder.id} className="select-none">
          <div
            draggable={folder.id !== KB_ROOT_ID && !isRenaming}
            onDragStart={(e) => {
              if (folder.id === KB_ROOT_ID) return;
              e.stopPropagation();
              const payload: DragPayload = { source: "kb-folder", folderId: folder.id };
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("application/x-sn-kb", JSON.stringify(payload));
              setActiveDrag(payload);
            }}
            onDragEnd={() => {
              setActiveDrag(null);
              setDragOverFolderId(null);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOverFolderId(folder.id);
            }}
            onDragLeave={() => {
              if (dragOverFolderId === folder.id) setDragOverFolderId(null);
            }}
            onDrop={(e) => handleFolderDrop(e, folder.id)}
            style={{ paddingLeft: `${4 + depth * 12}px` }}
            onClick={() => onSelectFolder(folder.id)}
            className={`group flex h-7 cursor-pointer items-center gap-1 rounded pr-1.5 text-xs transition-colors ${
              isDragOver
                ? "bg-primary/25 text-foreground ring-1 ring-primary"
                : isActive
                  ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-sidebar-accent/70"
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpandFolder(folder.id);
              }}
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              aria-label={isExpanded ? "Collapse folder" : "Expand folder"}
            >
              {hasChildren ? (
                isExpanded ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )
              ) : (
                <span className="h-3 w-3" />
              )}
            </button>

            {isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary/85" />
            ) : (
              <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            )}

            {isRenaming ? (
              <form
                onSubmit={submitRename}
                onClick={(e) => e.stopPropagation()}
                className="flex min-w-0 flex-1 items-center gap-1"
              >
                <input
                  autoFocus
                  value={renameVal}
                  onChange={(e) => setRenameVal(e.target.value)}
                  onBlur={submitRename}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                  className="min-w-0 flex-1 rounded border border-ring bg-background px-1 py-0.5 text-xs text-foreground outline-none"
                />
              </form>
            ) : (
              <span className="min-w-0 flex-1 truncate">{folder.name}{folder.sample && <SampleBadge />}</span>
            )}

            {!isRenaming && (
              <>
                <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground/80 group-hover:hidden">
                  {filesCount + subfoldersCount}
                </span>
                <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCreatingInParent(folder.id);
                      setNewFolderName("");
                      if (!isExpanded) onToggleExpandFolder(folder.id);
                    }}
                    className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                    title="New subfolder"
                    aria-label="New subfolder"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  {folder.id !== KB_ROOT_ID && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId({ kind: "folder", id: folder.id });
                          setRenameVal(folder.name);
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                        title="Rename folder"
                        aria-label="Rename folder"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteFolder(folder.id);
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-background/60 hover:text-destructive"
                        title="Delete folder"
                        aria-label="Delete folder"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {creatingInParent === folder.id && (
            <form
              onSubmit={submitCreateFolder}
              style={{ paddingLeft: `${20 + depth * 12}px` }}
              className="my-1 flex items-center gap-1 pr-1.5"
            >
              <input
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setCreatingInParent(null);
                }}
                placeholder="Folder name..."
                className="min-w-0 flex-1 rounded border border-ring bg-background px-1.5 py-0.5 text-xs text-foreground outline-none"
              />
              <button
                type="submit"
                className="rounded bg-primary p-1 text-primary-foreground hover:bg-primary/90"
                title="Create"
              >
                <Check className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setCreatingInParent(null)}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
                title="Cancel"
              >
                <X className="h-3 w-3" />
              </button>
            </form>
          )}

          {isExpanded && (
            <div>
              {renderFolderBranch(folder.id, depth + 1)}
              {childFiles.map((file) => renderFileRow(file, depth + 1))}
            </div>
          )}
        </div>
      );
    });
  };

  const searchMatchingFolders = query
    ? folders.filter((f) => f.name.toLowerCase().includes(query))
    : [];
  const searchMatchingFiles = query
    ? files.filter(
        (f) =>
          f.name.toLowerCase().includes(query) ||
          f.tags.some((t) => t.toLowerCase().includes(query)),
      )
    : [];

  return (
    <div className="mt-3 border-t border-sidebar-border pt-3">
      {/* Header */}
      <div className="flex items-center justify-between px-2 pb-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Knowledge Base
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              onChangeTab("folders");
              setCreatingInParent(activeFolderId || KB_ROOT_ID);
              setNewFolderName("");
            }}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="New folder"
            aria-label="Create knowledge base folder"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="Upload files to active folder"
            aria-label="Upload knowledge base files"
          >
            <Upload className="h-3.5 w-3.5" />
          </button>
          <input
            ref={uploadInputRef}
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
        </div>
      </div>

      {/* Search */}
      <div className="px-2 pb-2">
        <div className="flex items-center gap-1.5 rounded border border-sidebar-border bg-background/40 px-2 py-1">
          <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files & folders..."
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Folders / Tags switch */}
      {!query && (
        <div className="mx-2 mb-2 grid grid-cols-2 rounded border border-sidebar-border bg-background/30 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              onChangeTab("folders");
              setActiveTag(null);
            }}
            className={`rounded-sm py-1 font-medium transition-colors ${
              sidebarTab === "folders"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Folders
          </button>
          <button
            type="button"
            onClick={() => onChangeTab("tags")}
            className={`rounded-sm py-1 font-medium transition-colors ${
              sidebarTab === "tags"
                ? "bg-sidebar-accent text-sidebar-accent-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Tags
          </button>
        </div>
      )}

      {/* Body */}
      <div className="px-1">
        {query ? (
          <div className="space-y-1">
            {searchMatchingFolders.map((fld) => (
              <div
                key={fld.id}
                onClick={() => onSelectFolder(fld.id)}
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded px-2 text-xs text-sidebar-foreground hover:bg-sidebar-accent"
              >
                <Folder className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="flex-1 truncate">{fld.name}{fld.sample && <SampleBadge />}</span>
              </div>
            ))}
            {searchMatchingFiles.map((file) => renderFileRow(file, 0))}
            {searchMatchingFolders.length === 0 && searchMatchingFiles.length === 0 && (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                No matching files or folders.
              </p>
            )}
          </div>
        ) : sidebarTab === "folders" ? (
          <div className="space-y-0.5">{renderFolderBranch(null, 0)}</div>
        ) : (
          <div className="space-y-1 px-1">
            {allTags.length === 0 && (
              <p className="px-2 py-2 text-xs text-muted-foreground">No tags yet.</p>
            )}
            {allTags.map((tag) => {
              const taggedFiles = files.filter((f) => f.tags.includes(tag));
              const isOpen = activeTag === tag;
              return (
                <div key={tag}>
                  <button
                    type="button"
                    onClick={() => setActiveTag(isOpen ? null : tag)}
                    className={`flex h-7 w-full items-center gap-1.5 rounded px-2 text-xs transition-colors ${
                      isOpen
                        ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-sidebar-accent/70"
                    }`}
                  >
                    <Tag className="h-3 w-3 text-primary/80" />
                    <span className="flex-1 truncate text-left">{tag}</span>
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {taggedFiles.length}
                    </span>
                  </button>
                  {isOpen && (
                    <div className="mt-0.5 space-y-0.5">
                      {taggedFiles.map((file) => renderFileRow(file, 1))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
