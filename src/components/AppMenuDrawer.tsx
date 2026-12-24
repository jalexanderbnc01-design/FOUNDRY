import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  Search,
  Home,
  Clock,
  Star,
  Users,
  Folder,
  Sparkles,
  Layers,
  Upload,
  Trash2,
  Settings,
  HelpCircle,
  X,
  ChevronRight,
  FolderPlus,
  Check,
  GraduationCap,
  BookOpen,
} from "lucide-react";
import { Logo } from "./Logo";
import { BoardMetadata } from "../types";
import { studioManager } from "../services/studios/StudioManager";
import { WorkspacePreviewGallery, type GalleryBoardItem } from "./WorkspacePreviewGallery";
import {
  loadBoardProjectMap,
  loadFavoriteBoardIds,
  loadWorkspaceProjects,
  saveBoardProjectMap,
  saveFavoriteBoardIds,
  saveWorkspaceProjects,
  WORKSPACE_PREFS_EVENT,
} from "../services/workspacePreferences";


/** Pick dark or light initials so the avatar letter stays readable on any user colour (WCAG AA). */
function avatarTextColor(bg: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec((bg || "").trim());
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  return (1.05) / (L + 0.05) >= (L + 0.05) / 0.0575 ? "#FFFFFF" : "#0B0D0F";
}

export interface AppMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentBoardId?: string;
  currentBoardTitle: string;
  boardsList?: BoardMetadata[];
  onSelectBoard: (boardId: string) => void;
  onNewBoard: () => void;
  onDeleteBoard?: (boardId: string) => void;
  onOpenTemplates: () => void;
  onOpenShortcuts: () => void;
  onOpenImports: () => void;
  onOpenSettings?: () => void;
  onOpenAccount?: () => void;
  onOpenStudentHub?: () => void;
  preventOutsideClose?: boolean;
  isLoadingBoards?: boolean;
  isDarkMode?: boolean;
  thumbnailVersion?: number;
  onRefreshBoards?: () => void;
  currentUser: { name: string; color: string; email?: string; photoUrl?: string | null };
}

function resolveUpdatedAtMs(b: BoardMetadata): number | undefined {
  const candidates = [b.updatedAt, b.updated_at, b.createdAt, b.created_at];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
  }
  return undefined;
}

function formatTimestamp(ts: number | string | undefined): string {
  if (!ts) return "Recently";
  if (typeof ts === "string") return ts;
  const diff = Math.max(0, Date.now() - ts);
  if (diff < 60000) return "Just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

export const AppMenuDrawer: React.FC<AppMenuDrawerProps> = ({
  isOpen,
  onClose,
  currentBoardId,
  currentBoardTitle,
  boardsList,
  onSelectBoard,
  onNewBoard,
  onDeleteBoard,
  onOpenTemplates,
  onOpenShortcuts,
  onOpenImports,
  onOpenSettings,
  onOpenAccount,
  onOpenStudentHub,
  preventOutsideClose = false,
  isLoadingBoards = false,
  isDarkMode = true,
  thumbnailVersion = 0,
  onRefreshBoards,
  currentUser,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"home" | "recent" | "favorites" | "shared">("home");
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [projects, setProjects] = useState<string[]>(() => loadWorkspaceProjects());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadFavoriteBoardIds());
  const [boardProjectMap, setBoardProjectMap] = useState<Record<string, string>>(() => loadBoardProjectMap());
  const [newProjectInput, setNewProjectInput] = useState("");
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [mobilePane, setMobilePane] = useState<"menu" | "gallery">("menu");
  const [avatarImgError, setAvatarImgError] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const galleryWrapperRef = useRef<HTMLDivElement>(null);
  const mobileHeaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarImgError(false);
  }, [currentUser.photoUrl]);

  // Sync preferences if updated from another tab or component.
  useEffect(() => {
    const syncPrefs = () => {
      setFavoriteIds(loadFavoriteBoardIds());
      setProjects(loadWorkspaceProjects());
      setBoardProjectMap(loadBoardProjectMap());
    };
    window.addEventListener(WORKSPACE_PREFS_EVENT, syncPrefs);
    window.addEventListener("storage", syncPrefs);
    return () => {
      window.removeEventListener(WORKSPACE_PREFS_EVENT, syncPrefs);
      window.removeEventListener("storage", syncPrefs);
    };
  }, []);

  // Refresh board list when opening the workspace menu so thumbnails & dates stay current.
  useEffect(() => {
    if (isOpen && onRefreshBoards) {
      onRefreshBoards();
    }
    if (isOpen) {
      setMobilePane("menu");
    }
  }, [isOpen, onRefreshBoards]);

  const favoriteSet = new Set(favoriteIds);

  const activeBoards: GalleryBoardItem[] = (boardsList || []).map((b) => {
    const updatedAtMs = resolveUpdatedAtMs(b);
    const isShared = Boolean(
      b.shared || b.isShared || (Array.isArray(b.sharedWith) && b.sharedWith.length > 0)
    );
    return {
      id: b.id,
      title: b.title,
      project: boardProjectMap[b.id],
      updatedAtMs,
      updatedAtLabel: formatTimestamp(updatedAtMs),
      elementCount: b.elementCount,
      revision: b.revision,
      isFavorite: favoriteSet.has(b.id),
      isShared,
    };
  });

  // Close on Escape or click outside (unless Account Panel is guarding interaction)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !preventOutsideClose) onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (preventOutsideClose) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest?.("[data-foundry-account-panel]")) return;
      if (drawerRef.current?.contains(e.target as Node)) return;
      if (galleryWrapperRef.current?.contains(e.target as Node)) return;
      if (mobileHeaderRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose, preventOutsideClose]);

  if (!isOpen) return null;

  const handleCreateProject = () => {
    const trimmed = newProjectInput.trim();
    if (trimmed && !projects.includes(trimmed)) {
      const next = [...projects, trimmed];
      setProjects(next);
      saveWorkspaceProjects(next);
      setSelectedProject(trimmed);
      setNewProjectInput("");
      setIsAddingProject(false);
    }
  };

  const handleToggleFavorite = (boardId: string) => {
    const next = favoriteSet.has(boardId)
      ? favoriteIds.filter((id) => id !== boardId)
      : [...favoriteIds, boardId];
    setFavoriteIds(next);
    saveFavoriteBoardIds(next);
  };

  const handleAssignProject = (boardId: string, project: string | null) => {
    const next = { ...boardProjectMap };
    if (project) {
      next[boardId] = project;
    } else {
      delete next[boardId];
    }
    setBoardProjectMap(next);
    saveBoardProjectMap(next);
  };

  const handleClearFilters = () => {
    setSearchQuery("");
    setSelectedProject(null);
    setActiveTab("home");
  };

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredBoards = activeBoards
    .filter((b) => {
      if (trimmedQuery) {
        return (
          b.title.toLowerCase().includes(trimmedQuery) ||
          b.id.toLowerCase().includes(trimmedQuery) ||
          (b.project || "").toLowerCase().includes(trimmedQuery)
        );
      }
      if (selectedProject) {
        return b.project === selectedProject;
      }
      if (activeTab === "favorites") return b.isFavorite;
      if (activeTab === "shared") return b.isShared;
      return true;
    })
    .sort((a, b) => {
      if (activeTab === "recent") {
        return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
      }
      return 0;
    });

  return (
    <div
      className={`fixed inset-0 z-[200] flex flex-col sm:flex-row pointer-events-auto animate-in fade-in duration-150 ${
        preventOutsideClose ? "sg-scrim" : "bg-black/35 backdrop-blur-xs"
      }`}
    >
      {/* Compact mobile pane toggle (< 640px) so neither sidebar nor gallery clips */}
      <div
        ref={mobileHeaderRef}
        className="sm:hidden flex items-center justify-between px-3 py-2 border-b border-[var(--su-glass-border)] foundry-glass shrink-0"
      >
        <div className="sg-segmented" role="radiogroup" aria-label="Workspace view">
          <button
            type="button"
            role="radio"
            aria-checked={mobilePane === "menu"}
            onClick={() => setMobilePane("menu")}
            className="sg-segmented__option cursor-pointer"
          >
            Menu
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mobilePane === "gallery"}
            onClick={() => setMobilePane("gallery")}
            className="sg-segmented__option cursor-pointer"
          >
            Gallery
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="sg-icon-button p-1.5 rounded-lg text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
          title="Close menu (Esc)"
          aria-label="Close menu"
        >
          <X size={16} />
        </button>
      </div>

      <div
        ref={drawerRef}
        className={`${mobilePane === "menu" ? "flex" : "hidden"} sm:flex foundry-glass w-full sm:w-80 flex-1 sm:flex-none sm:h-full flex-col border-r border-[var(--su-glass-border)] shadow-2xl animate-in slide-in-from-left duration-150 select-none overflow-hidden text-[var(--su-text-primary)] shrink-0`}
      >
        {/* Drawer Header */}
        <div className="p-3 border-b border-[var(--su-glass-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Logo className="w-7 h-7" showText={false} />
            <div className="leading-tight">
              <span className="font-bold text-xs tracking-wider uppercase block text-[var(--su-text-primary)]">
                Foundry
              </span>
              <span className="text-[10px] tracking-wide text-[var(--su-text-secondary)]">
                Workspace Foundation
              </span>
            </div>
          </div>
          <span className="hidden sm:inline-flex">
            <button
              onClick={onClose}
              className="sg-icon-button p-1.5 rounded-lg text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
              title="Close menu (Esc)"
              aria-label="Close menu"
            >
              <X size={15} />
            </button>
          </span>
        </div>

        {/* Primary Action: + NEW BOARD */}
        <div className="p-3 pb-2 shrink-0">
          <button
            onClick={() => {
              onNewBoard();
              onClose();
            }}
            className="su-btn su-btn-primary w-full py-2 px-3 rounded-[10px] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span className="tracking-wide">NEW BOARD</span>
          </button>
        </div>

        {/* Quick Search */}
        <div className="px-3 pb-2 shrink-0">
          <div className="foundry-glass-input flex items-center gap-2 px-2.5 py-1.5 rounded-[10px] text-xs transition-colors">
            <Search size={13} className="text-[var(--su-text-secondary)] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search boards..."
              className="bg-transparent border-none outline-hidden w-full min-h-6 text-xs text-[var(--su-text-primary)] placeholder:text-[var(--su-text-secondary)]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Navigation Body */}
        <div className="flex-1 foundry-scroll-area overflow-y-auto px-2 space-y-4 text-xs">
          {/* SECTION: STUDIOS */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--su-accent)]">
              Studios (Priority)
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  studioManager.setCurrentStudio("education-studio");
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-primary)]"
              >
                <GraduationCap size={14} className="text-[var(--su-accent)]" />
                <span className="font-semibold">Education Studio</span>
              </button>
              <button
                onClick={() => {
                  studioManager.setCurrentStudio("research-studio");
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-primary)]"
              >
                <BookOpen size={14} className="text-[var(--su-accent-2,#a78bfa)]" />
                <span className="font-semibold">Research Studio</span>
              </button>
            </div>
          </div>

          {/* SECTION: WORKSPACE */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--su-text-secondary)]">
              Workspace
            </div>
            <div className="space-y-0.5">
              {(
                [
                  { id: "home", label: "Home", Icon: Home },
                  { id: "recent", label: "Recent", Icon: Clock },
                  { id: "favorites", label: "Favorites", Icon: Star },
                  { id: "shared", label: "Shared With Me", Icon: Users },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isSelected = activeTab === id && !selectedProject;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setActiveTab(id);
                      setSelectedProject(null);
                    }}
                    className={`foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[var(--su-bg-control-hover)] text-[var(--su-text-primary)]"
                        : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: isSelected ? "var(--su-accent)" : "transparent" }}
                    />
                    <Icon size={14} />
                    <span className="font-medium">{label}</span>
                  </button>
                );
              })}

              <button
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("foundry:open-slate-library"));
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <BookOpen size={14} className="text-[var(--su-accent)]" />
                <span className="font-medium">Slate Notes Library</span>
              </button>
            </div>
          </div>

          {/* SECTION: PROJECTS */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between text-[var(--su-text-secondary)]">
              <span>Projects</span>
              <button
                onClick={() => setIsAddingProject(!isAddingProject)}
                className="hover:text-[var(--su-text-primary)] transition-colors cursor-pointer min-w-6 min-h-6 inline-flex items-center justify-center rounded"
                title="Add Project"
                aria-label="Add project"
              >
                <Plus size={12} />
              </button>
            </div>

            <div className="space-y-0.5">
              {projects.map((proj) => {
                const isProjSelected = selectedProject === proj;
                return (
                  <button
                    key={proj}
                    onClick={() => {
                      setSelectedProject(isProjSelected ? null : proj);
                    }}
                    className={`foundry-menu-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isProjSelected
                        ? "bg-[var(--su-bg-control-hover)] text-[var(--su-text-primary)]"
                        : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Folder
                        size={14}
                        className={isProjSelected ? "text-[var(--su-warning)]" : "text-[var(--su-text-secondary)]"}
                      />
                      <span className="font-medium truncate">{proj}</span>
                    </div>
                    <ChevronRight size={12} className="opacity-40" />
                  </button>
                );
              })}

              {isAddingProject && (
                <div className="p-1.5 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newProjectInput}
                    onChange={(e) => setNewProjectInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleCreateProject()}
                    placeholder="Project name..."
                    autoFocus
                    className="foundry-glass-input flex-1 px-2 py-1 text-xs rounded-lg outline-hidden text-[var(--su-text-primary)]"
                  />
                  <button
                    onClick={handleCreateProject}
                    className="p-1.5 rounded-lg text-xs cursor-pointer bg-[var(--su-accent)] text-[var(--su-text-on-accent)]"
                  >
                    <Check size={12} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ACTIVE BOARDS LIST */}
          <div className="border-t border-[var(--su-glass-border)] pt-2">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--su-text-secondary)]">
              {selectedProject ? `${selectedProject} Boards` : "Boards"}
            </div>
            <div className="space-y-0.5">
              {filteredBoards.map((board) => {
                const isActive = currentBoardId
                  ? board.id === currentBoardId
                  : board.title.toLowerCase() === currentBoardTitle.toLowerCase();
                return (
                  <div
                    key={board.id}
                    className={`foundry-menu-item group flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-colors ${
                      isActive
                        ? "bg-[var(--su-bg-control-hover)] text-[var(--su-text-primary)]"
                        : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                    }`}
                  >
                    <button
                      onClick={() => {
                        onSelectBoard(board.id);
                        onClose();
                      }}
                      className="flex-1 flex items-center gap-2 truncate text-left cursor-pointer mr-1 min-h-6"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: isActive ? "var(--su-accent)" : "var(--su-glass-border)",
                        }}
                      />
                      <span className={`truncate text-xs ${isActive ? "font-semibold text-[var(--su-text-primary)]" : ""}`}>
                        {board.title}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-[var(--su-text-secondary)] tabular-nums">{board.updatedAtLabel}</span>
                      {onDeleteBoard && board.id !== "default" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Delete board "${board.title}"?`)) {
                              onDeleteBoard(board.id);
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[var(--su-danger)] min-w-6 min-h-6 inline-flex items-center justify-center rounded transition-opacity cursor-pointer text-[var(--su-text-secondary)]"
                          title="Delete board"
                          aria-label={`Delete board ${board.title}`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION: RESOURCES */}
          <div className="border-t border-[var(--su-glass-border)] pt-2">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--su-text-secondary)]">
              Resources
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  onOpenTemplates();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <Sparkles size={14} className="text-[var(--su-warning)]" />
                <span>Templates</span>
              </button>

              <button
                onClick={() => {
                  onOpenImports();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <Upload size={14} />
                <span>Imports (HTML & JSON)</span>
              </button>
            </div>
          </div>

          {/* SECTION: SYSTEM */}
          <div className="border-t border-[var(--su-glass-border)] pt-2">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--su-text-secondary)]">
              System
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  onOpenShortcuts();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <div className="flex items-center gap-2">
                  <HelpCircle size={14} />
                  <span>Keyboard Shortcuts</span>
                </div>
                <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--su-bg-control)] border border-[var(--su-glass-border)]">?</kbd>
              </button>

              <button
                onClick={() => {
                  if (onOpenStudentHub) onOpenStudentHub();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <div className="flex items-center gap-2">
                  <Users size={14} />
                  <span>Student Hub</span>
                </div>
              </button>

              <button
                onClick={() => {
                  if (onOpenSettings) onOpenSettings();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
              >
                <Settings size={14} />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Profile Bar: User Avatar + Name (click to open Account Panel) + Settings Icon */}
        <div className="p-3 border-t border-[var(--su-glass-border)] bg-[var(--su-bg-control)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (onOpenAccount) onOpenAccount();
            }}
            className="foundry-menu-item flex items-center gap-2.5 min-w-0 flex-1 text-left p-1 -m-1 rounded-lg transition-colors cursor-pointer"
            title="Account & Sign-in"
          >
            {currentUser.photoUrl && !avatarImgError ? (
              <img
                src={currentUser.photoUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarImgError(true)}
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--su-glass-border)] shadow-xs"
              />
            ) : (
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 shadow-xs"
                style={{
                  backgroundColor: currentUser.color || "var(--su-accent)",
                  color: currentUser.color ? avatarTextColor(currentUser.color) : "var(--su-text-on-accent)",
                }}
              >
                {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : "G"}
              </div>
            )}
            <div className="truncate">
              <span className="font-semibold text-xs truncate block text-[var(--su-text-primary)]">
                {currentUser.name || "Guest"}
              </span>
              <span className="text-[11px] truncate block text-[var(--su-text-secondary)]">
                {currentUser.email || "Not signed in"}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenSettings) onOpenSettings();
              onClose();
            }}
            className="sg-icon-button p-1.5 rounded-lg text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer shrink-0"
            title="Account & Board Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      {/* UI-01: Two-column visual Workspace Preview Gallery immediately beside sidebar */}
      <div
        ref={galleryWrapperRef}
        className={`${mobilePane === "gallery" ? "flex" : "hidden"} sm:flex flex-1 min-w-0 h-full overflow-hidden`}
      >
        <WorkspacePreviewGallery
          boards={filteredBoards}
          activeTab={activeTab}
          selectedProject={selectedProject}
          searchQuery={searchQuery}
          projects={projects}
          currentBoardId={currentBoardId}
          isLoading={isLoadingBoards}
          isDarkMode={isDarkMode}
          thumbnailVersion={thumbnailVersion}
          onSelectBoard={(id) => {
            onSelectBoard(id);
            onClose();
          }}
          onToggleFavorite={handleToggleFavorite}
          onAssignProject={handleAssignProject}
          onClearFilters={handleClearFilters}
          onNewBoard={() => {
            onNewBoard();
            onClose();
          }}
        />
      </div>
    </div>
  );
};
