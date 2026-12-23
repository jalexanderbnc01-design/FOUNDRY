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
import { THEME } from "../theme";
import { BoardMetadata } from "../types";
import { studioManager } from "../services/studios/StudioManager";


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
  currentUser: { name: string; color: string; email?: string; photoUrl?: string | null };
}

interface BoardMeta {
  id: string;
  title: string;
  project: string;
  updatedAt: string;
  isFavorite?: boolean;
}

const SAMPLE_BOARDS: BoardMeta[] = [
  { id: "b1", title: "Sprint Brainstorm", project: "VIREHOLD", updatedAt: "Just now", isFavorite: true },
  { id: "b2", title: "System Architecture", project: "VIREHOLD", updatedAt: "2 hours ago", isFavorite: true },
  { id: "b3", title: "Slate UI Design System", project: "Slate UI", updatedAt: "Yesterday", isFavorite: false },
  { id: "b4", title: "Mobile UX Flow 2.0", project: "Research", updatedAt: "3 days ago", isFavorite: false },
  { id: "b5", title: "Quarterly Strategy Map", project: "VIREHOLD", updatedAt: "1 week ago", isFavorite: false },
];

function formatTimestamp(ts: number | string | undefined): string {
  if (!ts) return "Recently";
  if (typeof ts === "string") return ts;
  const diff = Date.now() - ts;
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
  currentUser,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"home" | "recent" | "favorites" | "shared">("home");
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [projects, setProjects] = useState<string[]>(["VIREHOLD", "Slate UI", "Research"]);
  const [newProjectInput, setNewProjectInput] = useState("");
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarImgError(false);
  }, [currentUser.photoUrl]);

  const activeBoards: BoardMeta[] =
    boardsList && boardsList.length > 0
      ? boardsList.map((b) => ({
          id: b.id,
          title: b.title,
          project: "VIREHOLD",
          updatedAt: formatTimestamp(b.updatedAt),
          isFavorite: b.isFavorite ?? false,
        }))
      : SAMPLE_BOARDS;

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
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        onClose();
      }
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
      setProjects((prev) => [...prev, trimmed]);
      setSelectedProject(trimmed);
      setNewProjectInput("");
      setIsAddingProject(false);
    }
  };

  const filteredBoards = activeBoards.filter((b) => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return b.title.toLowerCase().includes(query) || b.id.toLowerCase().includes(query);
    }
    if (selectedProject) {
      return b.project === selectedProject;
    }
    if (activeTab === "recent") return true;
    if (activeTab === "favorites") return b.isFavorite;
    if (activeTab === "shared") return b.project === "VIREHOLD";
    return true;
  });

  return (
    <div
      className={`fixed inset-0 z-[200] flex pointer-events-auto animate-in fade-in duration-150 ${
        preventOutsideClose ? "bg-[#080b10a0] backdrop-blur-[5px]" : "bg-black/40 backdrop-blur-xs"
      }`}
    >
      <div
        ref={drawerRef}
        className="w-72 sm:w-80 h-full flex flex-col border-r shadow-2xl animate-in slide-in-from-left duration-150 select-none overflow-hidden"
        style={{
          backgroundColor: THEME.menuPanel, // #222427
          borderColor: THEME.borderMain, // #35383C
          color: THEME.mainText, // #E8EAED
        }}
      >
        {/* Drawer Header: SLATE WHITEBOARD logo */}
        <div
          className="p-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: THEME.borderMain }}
        >
          <div className="flex items-center gap-2.5">
            <Logo className="w-7 h-7" showText={false} />
            <div className="leading-tight">
              <span className="font-bold text-xs tracking-wider uppercase block" style={{ color: THEME.mainText }}>
                Foundry
              </span>
              <span className="text-[10px] tracking-wide" style={{ color: THEME.secondaryText }}>
                Workspace Foundation
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md transition-colors cursor-pointer"
            style={{ color: THEME.secondaryText }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = THEME.menuHover)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
            title="Close menu (Esc)"
            aria-label="Close menu"
          >
            <X size={15} />
          </button>
        </div>

        {/* Primary Action: + NEW BOARD */}
        <div className="p-3 pb-2 shrink-0">
          <button
            onClick={() => {
              onNewBoard();
              onClose();
            }}
            className="w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            style={{
              backgroundColor: THEME.selected, // #667B63 sage
              color: "var(--su-text-on-accent, #0B0D0F)", // dark text: white on #BCE5F8 was 1.3:1
            }}
            onMouseEnter={(e) => (e.currentTarget.style.filter = "brightness(1.1)")}
            onMouseLeave={(e) => (e.currentTarget.style.filter = "none")}
          >
            <Plus size={15} strokeWidth={2.5} />
            <span className="tracking-wide">NEW BOARD</span>
          </button>
        </div>

        {/* Quick Search */}
        <div className="px-3 pb-2 shrink-0">
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors"
            style={{
              backgroundColor: THEME.mainBar, // #17191C
              borderColor: THEME.borderMain,
              color: THEME.mainText,
            }}
          >
            <Search size={13} style={{ color: THEME.secondaryText }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search boards..."
              className="bg-transparent border-none outline-hidden w-full min-h-6 text-xs placeholder:text-[#909891]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="text-[11px] hover:opacity-80"
                style={{ color: THEME.secondaryText }}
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
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#BCE5F8]">
              Studios (Priority)
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  studioManager.setCurrentStudio("education-studio");
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer hover:bg-[#292C30] text-[#E8EAED]"
              >
                <GraduationCap size={14} className="text-[#BCE5F8]" />
                <span className="font-semibold">Education Studio</span>
              </button>
              <button
                onClick={() => {
                  studioManager.setCurrentStudio("research-studio");
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer hover:bg-[#292C30] text-[#E8EAED]"
              >
                <BookOpen size={14} className="text-[#B8A5F5]" />
                <span className="font-semibold">Research Studio</span>
              </button>
            </div>
          </div>

          {/* SECTION: WORKSPACE */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.secondaryText }}>
              Workspace
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  setActiveTab("home");
                  setSelectedProject(null);
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: activeTab === "home" && !selectedProject ? THEME.menuHover : "transparent",
                  color: activeTab === "home" && !selectedProject ? THEME.mainText : THEME.secondaryText,
                }}
                onMouseEnter={(e) => {
                  if (activeTab !== "home" || selectedProject) e.currentTarget.style.backgroundColor = THEME.menuHover;
                }}
                onMouseLeave={(e) => {
                  if (activeTab !== "home" || selectedProject) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeTab === "home" && !selectedProject ? THEME.selected : "transparent" }}
                />
                <Home size={14} />
                <span className="font-medium">Home</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab("recent");
                  setSelectedProject(null);
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: activeTab === "recent" && !selectedProject ? THEME.menuHover : "transparent",
                  color: activeTab === "recent" && !selectedProject ? THEME.mainText : THEME.secondaryText,
                }}
                onMouseEnter={(e) => {
                  if (activeTab !== "recent" || selectedProject) e.currentTarget.style.backgroundColor = THEME.menuHover;
                }}
                onMouseLeave={(e) => {
                  if (activeTab !== "recent" || selectedProject) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeTab === "recent" && !selectedProject ? THEME.selected : "transparent" }}
                />
                <Clock size={14} />
                <span className="font-medium">Recent</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab("favorites");
                  setSelectedProject(null);
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: activeTab === "favorites" && !selectedProject ? THEME.menuHover : "transparent",
                  color: activeTab === "favorites" && !selectedProject ? THEME.mainText : THEME.secondaryText,
                }}
                onMouseEnter={(e) => {
                  if (activeTab !== "favorites" || selectedProject) e.currentTarget.style.backgroundColor = THEME.menuHover;
                }}
                onMouseLeave={(e) => {
                  if (activeTab !== "favorites" || selectedProject) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeTab === "favorites" && !selectedProject ? THEME.selected : "transparent" }}
                />
                <Star size={14} />
                <span className="font-medium">Favorites</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab("shared");
                  setSelectedProject(null);
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{
                  backgroundColor: activeTab === "shared" && !selectedProject ? THEME.menuHover : "transparent",
                  color: activeTab === "shared" && !selectedProject ? THEME.mainText : THEME.secondaryText,
                }}
                onMouseEnter={(e) => {
                  if (activeTab !== "shared" || selectedProject) e.currentTarget.style.backgroundColor = THEME.menuHover;
                }}
                onMouseLeave={(e) => {
                  if (activeTab !== "shared" || selectedProject) e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: activeTab === "shared" && !selectedProject ? THEME.selected : "transparent" }}
                />
                <Users size={14} />
                <span className="font-medium">Shared With Me</span>
              </button>

              <button
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("foundry:open-slate-library"));
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = THEME.menuHover)}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                <BookOpen size={14} style={{ color: "#9ecbff" }} />
                <span className="font-medium">Slate Notes Library</span>
              </button>
            </div>
          </div>

          {/* SECTION: PROJECTS */}
          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider flex items-center justify-between" style={{ color: THEME.secondaryText }}>
              <span>Projects</span>
              <button
                onClick={() => setIsAddingProject(!isAddingProject)}
                className="hover:text-white transition-colors cursor-pointer min-w-6 min-h-6 inline-flex items-center justify-center rounded"
                title="Add Project"
                aria-label="Add project"
              >
                <Plus size={12} />
              </button>
            </div>

            <div className="space-y-0.5">
              {projects.map((proj) => (
                <button
                  key={proj}
                  onClick={() => {
                    setSelectedProject(selectedProject === proj ? null : proj);
                  }}
                  className="foundry-menu-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selectedProject === proj ? THEME.menuHover : "transparent",
                    color: selectedProject === proj ? THEME.mainText : THEME.secondaryText,
                  }}
                  onMouseEnter={(e) => {
                    if (selectedProject !== proj) e.currentTarget.style.backgroundColor = THEME.menuHover;
                  }}
                  onMouseLeave={(e) => {
                    if (selectedProject !== proj) e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  <div className="flex items-center gap-2 truncate">
                    <Folder size={14} style={{ color: selectedProject === proj ? THEME.warmHighlight : THEME.secondaryText }} />
                    <span className="font-medium truncate">{proj}</span>
                  </div>
                  <ChevronRight size={12} className="opacity-40" />
                </button>
              ))}

              {isAddingProject && (
                <div className="p-1.5 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newProjectInput}
                    onChange={(e) => setNewProjectInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleCreateProject()}
                    placeholder="Project name..."
                    autoFocus
                    className="flex-1 px-2 py-1 text-xs rounded border bg-black/20 outline-hidden"
                    style={{ borderColor: THEME.borderMain, color: THEME.mainText }}
                  />
                  <button
                    onClick={handleCreateProject}
                    className="p-1 rounded text-xs cursor-pointer"
                    style={{ backgroundColor: THEME.selected, color: "#FFFFFF" }}
                  >
                    <Check size={12} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* ACTIVE BOARDS LIST */}
          <div className="border-t pt-2" style={{ borderColor: THEME.borderMain }}>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.secondaryText }}>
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
                    className="group flex items-center justify-between px-2.5 py-1.5 rounded-md transition-colors"
                    style={{
                      backgroundColor: isActive ? THEME.menuHover : "transparent",
                      color: isActive ? THEME.mainText : THEME.secondaryText,
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = THEME.menuHover;
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) e.currentTarget.style.backgroundColor = "transparent";
                    }}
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
                        style={{ backgroundColor: isActive ? THEME.selected : THEME.borderMain }}
                      />
                      <span className={`truncate text-xs ${isActive ? "font-semibold text-white" : ""}`}>
                        {board.title}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px]" style={{ color: THEME.secondaryText }}>{board.updatedAt}</span>
                      {onDeleteBoard && board.id !== "default" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Delete board "${board.title}"?`)) {
                              onDeleteBoard(board.id);
                            }
                          }}
                          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-red-400 min-w-6 min-h-6 inline-flex items-center justify-center rounded transition-opacity cursor-pointer text-stone-400"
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
          <div className="border-t pt-2" style={{ borderColor: THEME.borderMain }}>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.secondaryText }}>
              Resources
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  onOpenTemplates();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = THEME.menuHover;
                  e.currentTarget.style.color = THEME.mainText;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = THEME.secondaryText;
                }}
              >
                <Sparkles size={14} style={{ color: THEME.warmHighlight }} />
                <span>Templates</span>
              </button>

              <button
                onClick={() => {
                  onOpenImports();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = THEME.menuHover;
                  e.currentTarget.style.color = THEME.mainText;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = THEME.secondaryText;
                }}
              >
                <Upload size={14} />
                <span>Imports (HTML & JSON)</span>
              </button>
            </div>
          </div>

          {/* SECTION: SYSTEM */}
          <div className="border-t pt-2" style={{ borderColor: THEME.borderMain }}>
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: THEME.secondaryText }}>
              System
            </div>
            <div className="space-y-0.5">
              <button
                onClick={() => {
                  onOpenShortcuts();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = THEME.menuHover;
                  e.currentTarget.style.color = THEME.mainText;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = THEME.secondaryText;
                }}
              >
                <div className="flex items-center gap-2">
                  <HelpCircle size={14} />
                  <span>Keyboard Shortcuts</span>
                </div>
                <kbd className="text-[10px] font-mono px-1 rounded bg-black/20">?</kbd>
              </button>

              <button
                onClick={() => {
                  if (onOpenStudentHub) onOpenStudentHub();
                  onClose();
                }}
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = THEME.menuHover;
                  e.currentTarget.style.color = THEME.mainText;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = THEME.secondaryText;
                }}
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
                className="foundry-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left transition-colors cursor-pointer"
                style={{ color: THEME.secondaryText }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = THEME.menuHover;
                  e.currentTarget.style.color = THEME.mainText;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                  e.currentTarget.style.color = THEME.secondaryText;
                }}
              >
                <Settings size={14} />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Profile Bar: User Avatar + Name (click to open Account Panel) + Settings Icon */}
        <div
          className="p-3 border-t flex items-center justify-between gap-2 shrink-0"
          style={{
            borderColor: THEME.borderMain,
            backgroundColor: THEME.mainBar,
          }}
        >
          <button
            type="button"
            onClick={() => {
              if (onOpenAccount) onOpenAccount();
            }}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left p-1 -m-1 rounded-lg transition-colors cursor-pointer"
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = THEME.menuHover)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
            title="Account & Sign-in"
          >
            {currentUser.photoUrl && !avatarImgError ? (
              <img
                src={currentUser.photoUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarImgError(true)}
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-white/15 shadow-xs"
              />
            ) : (
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 shadow-xs"
                style={{ backgroundColor: currentUser.color || THEME.selected, color: avatarTextColor(currentUser.color || THEME.selected) }}
              >
                {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : "G"}
              </div>
            )}
            <div className="truncate">
              <span className="font-semibold text-xs truncate block" style={{ color: THEME.mainText }}>
                {currentUser.name || "Guest"}
              </span>
              <span className="text-[11px] truncate block" style={{ color: THEME.secondaryText }}>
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
            className="p-1.5 rounded-md transition-colors cursor-pointer shrink-0"
            style={{ color: THEME.secondaryText }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = THEME.menuHover;
              e.currentTarget.style.color = THEME.mainText;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
              e.currentTarget.style.color = THEME.secondaryText;
            }}
            title="Account & Board Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
