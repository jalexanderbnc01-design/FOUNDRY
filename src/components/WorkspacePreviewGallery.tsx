import React, { useEffect, useRef, useState } from "react";
import { Folder, LayoutGrid, Search, Star, Users, Clock, Home } from "lucide-react";

export interface GalleryBoardItem {
  id: string;
  title: string;
  project?: string;
  updatedAtMs?: number;
  updatedAtLabel: string;
  elementCount?: number;
  revision?: number;
  isFavorite: boolean;
  isShared: boolean;
}

export interface WorkspacePreviewGalleryProps {
  boards: GalleryBoardItem[];
  activeTab: "home" | "recent" | "favorites" | "shared";
  selectedProject: string | null;
  searchQuery: string;
  projects: string[];
  currentBoardId?: string;
  isLoading?: boolean;
  isDarkMode?: boolean;
  thumbnailVersion?: number;
  onSelectBoard: (boardId: string) => void;
  onToggleFavorite: (boardId: string) => void;
  onAssignProject: (boardId: string, project: string | null) => void;
  onClearFilters?: () => void;
  onNewBoard?: () => void;
}

const TAB_TITLES: Record<"home" | "recent" | "favorites" | "shared", string> = {
  home: "All Workspaces",
  recent: "Recent",
  favorites: "Favorites",
  shared: "Shared With Me",
};

const TAB_SUBTITLES: Record<"home" | "recent" | "favorites" | "shared", string> = {
  home: "Saved boards in your workspace",
  recent: "Ordered by most recently edited",
  favorites: "Boards you starred for quick access",
  shared: "Boards explicitly shared with your account",
};

interface BoardThumbnailProps {
  board: GalleryBoardItem;
  theme: "dark" | "light";
  thumbnailVersion: number;
}

const BoardThumbnail: React.FC<BoardThumbnailProps> = ({ board, theme, thumbnailVersion }) => {
  const [failed, setFailed] = useState(false);
  const versionKey = `${board.updatedAtMs || 0}-${board.revision || 0}-${board.elementCount ?? 0}-${thumbnailVersion}`;
  const isEmpty = board.elementCount === 0;

  useEffect(() => {
    setFailed(false);
  }, [versionKey, theme, board.id]);

  if (isEmpty || failed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-1.5 text-[var(--su-text-muted)] ${
          theme === "light" ? "bg-[#eef1f5]" : "bg-[#12151a]"
        }`}
        aria-label={isEmpty ? `${board.title} is empty` : `Preview unavailable for ${board.title}`}
      >
        <LayoutGrid size={20} strokeWidth={1.5} className="opacity-55" aria-hidden="true" />
        <span className="text-[11px] font-medium tracking-wide">
          {isEmpty ? "Empty board" : "Preview unavailable"}
        </span>
      </div>
    );
  }

  return (
    <img
      src={`/api/boards/${encodeURIComponent(board.id)}/thumbnail?v=${encodeURIComponent(versionKey)}&theme=${theme}`}
      alt={`Saved preview of ${board.title}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-[180ms] ease-[var(--su-ease)] group-hover:scale-[1.015]"
    />
  );
};

export const WorkspacePreviewGallery: React.FC<WorkspacePreviewGalleryProps> = ({
  boards,
  activeTab,
  selectedProject,
  searchQuery,
  projects,
  currentBoardId,
  isLoading = false,
  isDarkMode = true,
  thumbnailVersion = 0,
  onSelectBoard,
  onToggleFavorite,
  onAssignProject,
  onClearFilters,
  onNewBoard,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const theme: "dark" | "light" = isDarkMode ? "dark" : "light";

  // Reset gallery scroll when switching filters or projects.
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [activeTab, selectedProject, searchQuery]);

  const trimmedQuery = searchQuery.trim();
  const hasFilter = Boolean(trimmedQuery || selectedProject || activeTab !== "home");

  const heading = trimmedQuery
    ? `Search results`
    : selectedProject
    ? selectedProject
    : TAB_TITLES[activeTab];

  const subtitle = trimmedQuery
    ? `Showing workspaces matching “${trimmedQuery}”`
    : selectedProject
    ? `Boards organized under ${selectedProject}`
    : TAB_SUBTITLES[activeTab];

  const renderEmptyState = () => {
    let icon: React.ReactNode = <LayoutGrid size={22} strokeWidth={1.5} aria-hidden="true" />;
    let title = "No boards yet";
    let body = "Create a new board to start building in your workspace.";
    let actionLabel: string | undefined = onNewBoard ? "New board" : undefined;
    let actionHandler = onNewBoard;

    if (trimmedQuery) {
      icon = <Search size={22} strokeWidth={1.5} aria-hidden="true" />;
      title = "No matching workspaces";
      body = `No saved boards match “${trimmedQuery}”. Try another title or clear your search.`;
      actionLabel = onClearFilters ? "Clear search" : undefined;
      actionHandler = onClearFilters;
    } else if (selectedProject) {
      icon = <Folder size={22} strokeWidth={1.5} aria-hidden="true" />;
      title = `No boards in ${selectedProject}`;
      body = "Assign any board to this project using the project selector on a board preview card.";
      actionLabel = onClearFilters ? "View all workspaces" : undefined;
      actionHandler = onClearFilters;
    } else if (activeTab === "favorites") {
      icon = <Star size={22} strokeWidth={1.5} aria-hidden="true" />;
      title = "No favorite boards yet";
      body = "Star a board from the gallery to pin it here for quick access.";
      actionLabel = onClearFilters ? "View all workspaces" : undefined;
      actionHandler = onClearFilters;
    } else if (activeTab === "shared") {
      icon = <Users size={22} strokeWidth={1.5} aria-hidden="true" />;
      title = "No shared boards";
      body = "No boards have been explicitly shared with you yet. When collaborators share a board, it will appear here.";
      actionLabel = onClearFilters ? "View all workspaces" : undefined;
      actionHandler = onClearFilters;
    } else if (activeTab === "recent") {
      icon = <Clock size={22} strokeWidth={1.5} aria-hidden="true" />;
      title = "No recent boards";
      body = "Open or create a board to see it listed here.";
    } else if (activeTab === "home") {
      icon = <Home size={22} strokeWidth={1.5} aria-hidden="true" />;
    }

    return (
      <div className="min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-12 rounded-[14px] border border-[var(--su-glass-border)] bg-[var(--su-glass-bg-raised)]">
        <div className="w-11 h-11 rounded-[10px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] flex items-center justify-center text-[var(--su-text-secondary)] mb-3.5">
          {icon}
        </div>
        <h3 className="text-[15px] font-semibold text-[var(--su-text-primary)] m-0">{title}</h3>
        <p className="text-[12.5px] text-[var(--su-text-secondary)] max-w-sm mt-1.5 mb-0 leading-relaxed">
          {body}
        </p>
        {actionLabel && actionHandler && (
          <button
            type="button"
            onClick={actionHandler}
            className="su-btn mt-4 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  };

  return (
    <section
      ref={scrollRef}
      data-foundry-workspace-gallery="true"
      aria-label="Workspace preview gallery"
      className="flex-1 min-w-0 h-full overflow-y-auto foundry-scroll-area bg-[var(--su-bg-overlay)] backdrop-blur-[14px] text-[var(--su-text-primary)]"
      style={{ fontFamily: "var(--su-font-sans)" }}
    >
      <div className="max-w-[960px] mx-auto px-5 py-6 sm:px-8 sm:py-7">
        {/* Gallery Header */}
        <div className="flex items-end justify-between gap-4 pb-5 mb-5 border-b border-[var(--su-glass-border)]">
          <div className="min-w-0">
            <h2 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.015em] leading-[1.2] text-[var(--su-text-primary)] m-0 truncate">
              {heading}
            </h2>
            <p className="text-[12.5px] text-[var(--su-text-secondary)] mt-1 mb-0 truncate">
              {subtitle}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[12px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
              {boards.length} {boards.length === 1 ? "board" : "boards"}
            </span>
            {hasFilter && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="text-[12px] font-medium text-[var(--su-text-link)] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0"
              >
                Reset filter
              </button>
            )}
          </div>
        </div>

        {/* Loading Skeleton */}
        {isLoading && boards.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-busy="true" aria-label="Loading workspaces">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="foundry-glass-raised rounded-[14px] border border-[var(--su-glass-border)] overflow-hidden"
              >
                <div className="aspect-[16/10] w-full bg-[var(--su-glass-bg-control)] animate-pulse" />
                <div className="p-4 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-[var(--su-glass-bg-control)] animate-pulse" />
                  <div className="h-3 w-1/2 rounded bg-[var(--su-glass-bg-control)] animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : boards.length === 0 ? (
          renderEmptyState()
        ) : (
          <div
            className="grid grid-cols-1 lg:grid-cols-2 gap-4"
            role="list"
            aria-label={heading}
          >
            {boards.map((board) => {
              const isActive = Boolean(currentBoardId && board.id === currentBoardId);
              const countLabel =
                typeof board.elementCount === "number"
                  ? `${board.elementCount} ${board.elementCount === 1 ? "item" : "items"}`
                  : null;

              return (
                <article
                  key={board.id}
                  role="listitem"
                  className={`group foundry-glass-raised rounded-[14px] border overflow-hidden transition-[border-color,background-color,box-shadow,transform] duration-[180ms] ease-[var(--su-ease)] focus-within:border-[var(--su-focus-ring)] ${
                    isActive
                      ? "border-[var(--su-accent)] shadow-[var(--su-shadow-md)]"
                      : "border-[var(--su-glass-border)] hover:border-[var(--su-glass-border-strong)]"
                  }`}
                >
                  {/* Primary open action covers thumbnail + title area */}
                  <button
                    type="button"
                    onClick={() => onSelectBoard(board.id)}
                    aria-label={`Open workspace ${board.title}`}
                    className="block w-full text-left cursor-pointer focus-visible:outline-none"
                  >
                    <div className="aspect-[16/10] w-full overflow-hidden border-b border-[var(--su-border)] bg-[var(--su-bg-canvas)]">
                      <BoardThumbnail
                        board={board}
                        theme={theme}
                        thumbnailVersion={thumbnailVersion}
                      />
                    </div>
                  </button>

                  {/* Card Footer */}
                  <div className="px-4 py-3.5 flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectBoard(board.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[13.5px] font-semibold text-[var(--su-text-primary)] truncate">
                          {board.title}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11.5px] text-[var(--su-text-muted)] tabular-nums">
                        <span>Edited {board.updatedAtLabel}</span>
                        {countLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{countLabel}</span>
                          </>
                        )}
                        {isActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--su-accent)] font-medium">Current</span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0 pt-0.5">
                      {/* Optional Project Assignment */}
                      <select
                        aria-label={`Assign project for ${board.title}`}
                        title="Assign to project"
                        value={board.project || ""}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          onAssignProject(board.id, e.target.value || null);
                        }}
                        className="max-w-[104px] h-8 px-2 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[11px] text-[var(--su-text-secondary)] focus:outline-none focus:border-[var(--su-focus-ring)] cursor-pointer truncate"
                      >
                        <option value="" className="bg-[var(--su-bg-panel)] text-[var(--su-text-primary)]">
                          No project
                        </option>
                        {projects.map((proj) => (
                          <option
                            key={proj}
                            value={proj}
                            className="bg-[var(--su-bg-panel)] text-[var(--su-text-primary)]"
                          >
                            {proj}
                          </option>
                        ))}
                      </select>

                      {/* Favorite Control */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(board.id);
                        }}
                        aria-pressed={board.isFavorite}
                        aria-label={
                          board.isFavorite
                            ? `Remove ${board.title} from Favorites`
                            : `Add ${board.title} to Favorites`
                        }
                        title={board.isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                        className={`sg-icon-button !w-8 !h-8 cursor-pointer ${
                          board.isFavorite
                            ? "!text-[var(--su-warning)] hover:!text-[var(--su-warning)]"
                            : "text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)]"
                        }`}
                      >
                        <Star
                          size={15}
                          className={board.isFavorite ? "fill-current" : ""}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
