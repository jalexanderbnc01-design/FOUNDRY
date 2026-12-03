import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Play,
  Maximize2,
  Minimize2,
  X,
  Sparkles,
  Search,
  ListVideo,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Circle,
  Bookmark,
  ExternalLink,
  PanelRightClose,
  PanelRightOpen,
  Upload,
  Download,
  BookOpen,
  MessageSquare,
  Layers,
  CalendarPlus,
  LayoutTemplate,
  StickyNote,
  RefreshCw,
  AlertCircle,
  GraduationCap,
  CheckSquare,
  FileText,
  Presentation,
  ClipboardCheck,
  Table,
  Cloud,
} from "lucide-react";
import { windowManager, FoundryWindow } from "../services/WindowManager";
import { useWindowTilt } from "../hooks/useWindowTilt";
import { WindowTilt3DButton } from "./WindowTilt3DButton";
import { sharedContextManager } from "../services/SharedContextManager";
import { sharedDatabaseClient, AcademicCourse, AcademicAssignment, KnowledgeDocument } from "../services/data/SharedDatabaseClient";
import { googleOAuthManager } from "../services/google/GoogleOAuthManager";
import { FOUNDRY_Z_LAYERS } from "../theme";
import { YouTubePlaybackBar } from "./youtube/YouTubePlaybackBar";
import { YouTubeTasksTab } from "./youtube/YouTubeTasksTab";
import { YouTubeNotesTab } from "./youtube/YouTubeNotesTab";
import {
  youtubeStudioClient,
  YouTubePlaylist,
  YouTubePlaylistItem,
  YouTubeVideoResult,
  YouTubeAccountPlaylistSummary,
  YouTubeStatusInfo,
  PlaylistGenerationMode,
  PlaylistGenerationStageProgress,
  formatSeconds,
  getSafeYouTubeWatchUrl,
  getSafeExternalHttpsUrl,
} from "../services/youtube/YouTubeStudioClient";

export const YOUTUBE_STUDIO_WINDOW_ID = "youtube-learning-studio";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiLoadPromise: Promise<any> | null = null;

function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser window unavailable"));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiLoadPromise) return ytApiLoadPromise;

  ytApiLoadPromise = new Promise((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      reject(new Error("Timed out loading YouTube IFrame Player API"));
    }, 12000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevReady === "function") {
        try {
          prevReady();
        } catch {}
      }
      resolve(window.YT);
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiLoadPromise = null;
        reject(new Error("Failed to load YouTube IFrame Player API script"));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiLoadPromise;
}

type SidebarTab = "playlist" | "generator" | "search" | "tasks" | "notes";

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "hi", label: "Hindi" },
  { value: "ja", label: "Japanese" },
  { value: "zh", label: "Chinese" },
  { value: "any", label: "Any Language" },
];

export function YouTubeLearningStudio() {
  const [winState, setWinState] = useState<FoundryWindow | null>(() =>
    windowManager.getWindow(YOUTUBE_STUDIO_WINDOW_ID)
  );

  // Dragging & resizing state (reusing WindowManager bounds)
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const resizeStartRef = useRef({ w: 0, h: 0, x: 0, y: 0 });

  // Layout & tabs
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("generator");
  const [compactMode, setCompactMode] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(true);

  // Backend status & OAuth state
  const [ytStatus, setYtStatus] = useState<YouTubeStatusInfo | null>(null);
  const [googleSignedIn, setGoogleSignedIn] = useState(() => googleOAuthManager.getState().connected);

  // Academic context data
  const [courses, setCourses] = useState<AcademicCourse[]>(() => sharedDatabaseClient.getCourses());
  const [assignments, setAssignments] = useState<AcademicAssignment[]>(() => sharedDatabaseClient.getAssignments());
  const [documents, setDocuments] = useState<KnowledgeDocument[]>(() => sharedDatabaseClient.getDocuments());
  const [activeCourseId, setActiveCourseId] = useState<string>(
    () => sharedContextManager.getContext().activeCourseId || ""
  );

  // Playlists & active item
  const [playlists, setPlaylists] = useState<YouTubePlaylist[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<YouTubePlaylist | null>(null);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  // Generator form state
  const [genTopic, setGenTopic] = useState("");
  const [genObjectives, setGenObjectives] = useState("");
  const [genDifficulty, setGenDifficulty] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [genStudyTime, setGenStudyTime] = useState(45);
  const [genExamPrep, setGenExamPrep] = useState(false);
  const [genLanguage, setGenLanguage] = useState("en");
  const [genDocIds, setGenDocIds] = useState<string[]>([]);
  const [genAssignmentIds, setGenAssignmentIds] = useState<string[]>([]);
  const [genMode, setGenMode] = useState<PlaylistGenerationMode>("standard");
  const [genAdaptiveMaxCalls, setGenAdaptiveMaxCalls] = useState(8);
  const [genProgress, setGenProgress] = useState<PlaylistGenerationStageProgress | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Search & Import state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchDuration, setSearchDuration] = useState<"any" | "short" | "medium" | "long">("any");
  const [searchOrder, setSearchOrder] = useState<"relevance" | "viewCount" | "rating" | "date">("relevance");
  const [searchEmbeddableOnly, setSearchEmbeddableOnly] = useState(true);
  const [searchResults, setSearchResults] = useState<YouTubeVideoResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [importInput, setImportInput] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [accountPlaylists, setAccountPlaylists] = useState<YouTubeAccountPlaylistSummary[]>([]);
  const [loadingAccountPlaylists, setLoadingAccountPlaylists] = useState(false);
  const [exportPrivacy, setExportPrivacy] = useState<"private" | "unlisted" | "public">("private");
  const [isExporting, setIsExporting] = useState(false);

  // Notes & bookmarks state
  const [noteDraft, setNoteDraft] = useState("");
  const [bookmarkLabel, setBookmarkLabel] = useState("");
  const [showNewPlaylistInput, setShowNewPlaylistInput] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState("");

  // Feedback banner / toast
  const [statusBanner, setStatusBanner] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  // Player state & refs (single YT.Player instance)
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const seekHandlerRef = useRef<((sec: number) => void) | null>(null);
  const loadedVideoIdRef = useRef<string | null>(null);
  const activePlaylistRef = useRef<YouTubePlaylist | null>(null);
  const activeItemRef = useRef<YouTubePlaylistItem | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [retryEmbedOverride, setRetryEmbedOverride] = useState(false);

  // Continuous learning (Phase 3)
  const [autoExtend, setAutoExtend] = useState<boolean>(() => {
    try {
      return localStorage.getItem("foundry_yt_auto_extend") !== "false";
    } catch {
      return true;
    }
  });
  const [isExtending, setIsExtending] = useState(false);
  const [isGeneratingFollowUp, setIsGeneratingFollowUp] = useState(false);
  const [upNextState, setUpNextState] = useState<{
    nextItem: YouTubePlaylistItem;
    secondsLeft: number;
  } | null>(null);
  const autoExtendRef = useRef(autoExtend);
  autoExtendRef.current = autoExtend;
  const extendedPlaylistTailRef = useRef<Record<string, number>>({});

  // Google Classroom & Workspace Export / Keep (Phase 4)
  const [showClassroomPicker, setShowClassroomPicker] = useState(false);
  const [loadingClassroom, setLoadingClassroom] = useState(false);
  const [classroomError, setClassroomError] = useState<string | null>(null);
  const [classroomData, setClassroomData] = useState<{
    courses: Array<{ id: string; name: string; section?: string }>;
    courseworkByCourse: Record<
      string,
      Array<{ id: string; title: string; description?: string; dueDate?: string }>
    >;
  } | null>(null);
  const [showWorkspaceExports, setShowWorkspaceExports] = useState(false);
  const [exportingWorkspaceTarget, setExportingWorkspaceTarget] = useState<
    null | "docs" | "slides" | "forms" | "sheets" | "keep"
  >(null);
  const [lastExportLink, setLastExportLink] = useState<{ label: string; url: string } | null>(null);
  const [keepStatusText, setKeepStatusText] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem("foundry_yt_auto_extend", autoExtend ? "true" : "false");
    } catch {}
  }, [autoExtend]);

  const getCurrentPlaybackSeconds = useCallback((): number => {
    try {
      const player = playerRef.current;
      if (player && typeof player.getCurrentTime === "function") {
        const t = Number(player.getCurrentTime());
        if (Number.isFinite(t) && t >= 0) return Math.floor(t);
      }
    } catch {}
    return Math.max(0, Math.floor(activeItemRef.current?.lastPositionSeconds || 0));
  }, []);

  const showBanner = useCallback((text: string, kind: "info" | "error" | "success" = "info") => {
    setStatusBanner({ kind, text });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      bannerTimerRef.current = null;
      setStatusBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const activeItem = useMemo(() => {
    if (!activePlaylist || activePlaylist.items.length === 0) return null;
    if (activeItemId) {
      const byId = activePlaylist.items.find((it) => it.id === activeItemId);
      if (byId) return byId;
    }
    if (activePlaylist.activeVideoId) {
      const byVid = activePlaylist.items.find((it) => it.videoId === activePlaylist.activeVideoId);
      if (byVid) return byVid;
    }
    return activePlaylist.items[0];
  }, [activePlaylist, activeItemId]);

  const activeBookmarks = useMemo(() => {
    if (!activePlaylist || !activeItem) return [];
    return (activePlaylist.bookmarks || [])
      .filter((b) => b.videoId === activeItem.videoId)
      .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
  }, [activePlaylist, activeItem]);

  useEffect(() => {
    activePlaylistRef.current = activePlaylist;
    activeItemRef.current = activeItem;
    youtubeStudioClient.setRuntimeContextSnapshot(activePlaylist, activeItem);
  }, [activePlaylist, activeItem]);

  useEffect(() => {
    setNoteDraft(activeItem?.studyNotes || "");
    setEmbedError(null);
    setRetryEmbedOverride(false);
  }, [activeItem?.id]);

  // Register floating window inside existing WindowManager (preserves last position & dimensions)
  useEffect(() => {
    if (!windowManager.getWindow(YOUTUBE_STUDIO_WINDOW_ID)) {
      const savedBounds = windowManager.getSavedLayout()?.windows?.[YOUTUBE_STUDIO_WINDOW_ID];
      const defaultW = 880;
      const defaultH = 610;
      const defaultX = Math.max(24, Math.min(window.innerWidth - defaultW - 24, Math.round(window.innerWidth * 0.32)));
      const defaultY = 66;
      windowManager.register({
        windowId: YOUTUBE_STUDIO_WINDOW_ID,
        appId: "youtube-learning-studio",
        title: "YouTube Learning Studio",
        displayMode: "floating",
        position: savedBounds?.position ?? { x: defaultX, y: defaultY },
        size: savedBounds?.size ?? { width: defaultW, height: defaultH },
        state: savedBounds?.state === "minimized" ? "minimized" : "normal",
        visible: false,
        zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + 3,
        resizable: true,
        draggable: true,
      });
    }

    const syncState = () => {
      const w = windowManager.getWindow(YOUTUBE_STUDIO_WINDOW_ID);
      if (!w) {
        setWinState((prev) => (prev ? null : prev));
        return;
      }
      setWinState((prev) => {
        if (
          !prev ||
          prev.visible !== w.visible ||
          prev.focused !== w.focused ||
          prev.state !== w.state ||
          prev.zIndex !== w.zIndex ||
          prev.position.x !== w.position.x ||
          prev.position.y !== w.position.y ||
          prev.size.width !== w.size.width ||
          prev.size.height !== w.size.height
        ) {
          return { ...w };
        }
        return prev;
      });
    };

    windowManager.mount(YOUTUBE_STUDIO_WINDOW_ID, {
      onShow: syncState,
      onHide: syncState,
      onFocus: syncState,
      onMove: syncState,
      onResize: syncState,
      onMinimize: syncState,
      onRestore: syncState,
      onExpand: syncState,
      onClose: syncState,
    });

    const unsub = windowManager.subscribe(syncState);
    syncState();
    return () => {
      unsub();
    };
  }, []);

  // Refresh academic context, OAuth state & playlists when opened
  const refreshStatusAndPlaylists = useCallback(async () => {
    try {
      const [st, list] = await Promise.all([
        youtubeStudioClient.getStatus(),
        youtubeStudioClient.listLocalPlaylists(),
      ]);
      setYtStatus(st);
      setPlaylists(list);
      setActivePlaylist((prev) => {
        if (prev) {
          const updated = list.find((p) => p.id === prev.id);
          if (updated) return updated;
        }
        return list[0] || null;
      });
      if (list.length > 0 && sidebarTab === "generator" && !activePlaylist) {
        setSidebarTab("playlist");
      }
    } catch (err: any) {
      showBanner(err?.message || "Failed to load YouTube Studio state", "error");
    }
  }, [showBanner, sidebarTab, activePlaylist]);

  useEffect(() => {
    const unsubCtx = sharedContextManager.subscribe(() => {
      const cid = sharedContextManager.getContext().activeCourseId;
      if (cid) setActiveCourseId(cid);
    });
    const unsubDb = sharedDatabaseClient.subscribe(() => {
      setCourses(sharedDatabaseClient.getCourses());
      setAssignments(sharedDatabaseClient.getAssignments());
      setDocuments(sharedDatabaseClient.getDocuments());
    });
    const unsubOAuth = googleOAuthManager.subscribe((state) => {
      setGoogleSignedIn(state.connected);
      if (winState?.visible) {
        void youtubeStudioClient.getStatus().then(setYtStatus).catch(() => {});
      }
    });
    return () => {
      unsubCtx();
      unsubDb();
      unsubOAuth();
    };
  }, [winState?.visible]);

  useEffect(() => {
    if (winState?.visible) {
      void sharedDatabaseClient.init().then(() => {
        setCourses(sharedDatabaseClient.getCourses());
        setAssignments(sharedDatabaseClient.getAssignments());
        setDocuments(sharedDatabaseClient.getDocuments());
      });
      void refreshStatusAndPlaylists();
    }
  }, [winState?.visible]);

  useEffect(() => {
    const onControl = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        action?: "pause" | "play" | "toggle" | "open_video" | "search" | "seek" | "load_playlist";
        videoId?: string;
        video?: any;
        query?: string;
        videos?: any[];
        seconds?: number;
        playlist?: YouTubePlaylist;
      }>)?.detail;
      if (!detail?.action) return;

      if (detail.action === "pause") {
        try {
          playerRef.current?.pauseVideo?.();
        } catch {}
        setIsPlaying(false);
        return;
      }

      if (detail.action === "play") {
        try {
          playerRef.current?.playVideo?.();
        } catch {}
        return;
      }

      if (detail.action === "toggle") {
        try {
          if (playerRef.current?.getPlayerState?.() === 1) {
            playerRef.current?.pauseVideo?.();
          } else {
            playerRef.current?.playVideo?.();
          }
        } catch {}
        return;
      }

      if (detail.action === "seek" && typeof detail.seconds === "number") {
        const sec = Math.max(0, Math.floor(detail.seconds));
        if (seekHandlerRef.current) {
          seekHandlerRef.current(sec);
        } else {
          try {
            playerRef.current?.seekTo?.(sec, true);
          } catch {}
        }
        return;
      }

      if (detail.action === "load_playlist" && detail.playlist) {
        const loaded = detail.playlist;
        setActivePlaylist(loaded);
        setPlaylists((prev) => [loaded, ...prev.filter((p) => p.id !== loaded.id)]);
        setActiveItemId(loaded.items[0]?.id || null);
        setSidebarTab("playlist");
        setCompactMode(false);
        return;
      }

      if (detail.action === "search") {
        if (detail.query) setSearchQuery(detail.query);
        if (Array.isArray(detail.videos)) setSearchResults(detail.videos);
        setSidebarTab("search");
        setCompactMode(false);
        return;
      }

      if (detail.action === "open_video") {
        if (Array.isArray(detail.videos) && detail.videos.length > 0) {
          setSearchResults(detail.videos);
        }
        const vidObj = detail.video;
        const vidId = detail.videoId || vidObj?.videoId;
        if (!vidId) return;

        const pl = activePlaylistRef.current;
        const existingInPl = pl?.items.find((it) => it.videoId === vidId);
        if (existingInPl) {
          setActiveItemId(existingInPl.id);
          return;
        }
        if (vidObj && pl) {
          void youtubeStudioClient
            .addItemToPlaylist(pl.id, { video: vidObj })
            .then((updated) => {
              setActivePlaylist(updated);
              setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              const added = updated.items.find((it) => it.videoId === vidId);
              if (added) setActiveItemId(added.id);
            })
            .catch(() => {});
        } else if (vidObj) {
          void youtubeStudioClient
            .createCustomPlaylist({
              title: vidObj.title?.slice(0, 60) || "Quick Watch",
              topic: detail.query || vidObj.title || "YouTube Video",
            })
            .then((created) => youtubeStudioClient.addItemToPlaylist(created.id, { video: vidObj }))
            .then((updated) => {
              setActivePlaylist(updated);
              setPlaylists((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
              const added = updated.items.find((it) => it.videoId === vidId);
              if (added) setActiveItemId(added.id);
            })
            .catch(() => {});
        }
      }
    };

    window.addEventListener("foundry:youtube-control", onControl);
    return () => window.removeEventListener("foundry:youtube-control", onControl);
  }, []);

  // Persist current playback position cleanly
  const flushPlaybackProgress = useCallback(async (markCompleted?: boolean) => {
    const pl = activePlaylistRef.current;
    const item = activeItemRef.current;
    const player = playerRef.current;
    if (!pl || !item) return;

    let pos = item.lastPositionSeconds;
    try {
      if (player && typeof player.getCurrentTime === "function") {
        const t = Number(player.getCurrentTime());
        if (Number.isFinite(t) && t >= 0) pos = Math.floor(t);
      }
    } catch {}

    try {
      const updated = await youtubeStudioClient.updateItemProgress(pl.id, item.id, {
        lastPositionSeconds: pos,
        watchSeconds: Math.max(item.watchSeconds || 0, pos),
        completed: markCompleted !== undefined ? markCompleted : undefined,
      });
      setActivePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch {}
  }, []);

  const destroyPlayerInstance = useCallback(() => {
    if (playerRef.current) {
      try {
        playerRef.current.stopVideo?.();
      } catch {}
      try {
        playerRef.current.destroy?.();
      } catch {}
      playerRef.current = null;
      loadedVideoIdRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Prevent duplicate players or background playback after closing
  useEffect(() => {
    if (!winState?.visible) {
      void flushPlaybackProgress();
      destroyPlayerInstance();
      return;
    }
    if (winState.state === "minimized") {
      try {
        playerRef.current?.pauseVideo?.();
      } catch {}
      void flushPlaybackProgress();
    }
  }, [winState?.visible, winState?.state, destroyPlayerInstance, flushPlaybackProgress]);

  useEffect(() => {
    return () => {
      destroyPlayerInstance();
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, [destroyPlayerInstance]);

  // Select playlist item helper
  const selectPlaylistItem = useCallback(
    async (item: YouTubePlaylistItem) => {
      setUpNextState(null);
      if (activeItemRef.current && activeItemRef.current.id !== item.id) {
        await flushPlaybackProgress();
      }
      setActiveItemId(item.id);
      const pl = activePlaylistRef.current;
      if (pl) {
        try {
          const updated = await youtubeStudioClient.savePlaylistMeta(pl.id, {
            activeVideoId: item.videoId,
          });
          setActivePlaylist(updated);
        } catch {}

        // Continuous pre-fetch when student reaches the last video or >= 75% progress
        const idx = pl.items.findIndex((it) => it.id === item.id);
        const doneCount = pl.items.filter((it) => it.completed).length;
        const nearEnd = pl.items.length > 0 && (idx >= pl.items.length - 1 || doneCount / pl.items.length >= 0.75);
        if (
          autoExtendRef.current &&
          nearEnd &&
          extendedPlaylistTailRef.current[pl.id] !== pl.items.length
        ) {
          extendedPlaylistTailRef.current[pl.id] = pl.items.length;
          youtubeStudioClient
            .extendPlaylist(pl.id, { maxNewVideos: 3 })
            .then((ext) => {
              if (ext.addedCount > 0) {
                setActivePlaylist(ext.playlist);
                setPlaylists((prev) => prev.map((p) => (p.id === ext.playlist.id ? ext.playlist : p)));
                showBanner(`Auto-extended queue (+${ext.addedCount} next videos: ${ext.nextFocus}).`, "info");
              }
            })
            .catch(() => {});
        }
      }
    },
    [flushPlaybackProgress, showBanner]
  );

  // Up Next 5s countdown tick
  useEffect(() => {
    if (!upNextState) return;
    if (upNextState.secondsLeft <= 0) {
      const next = upNextState.nextItem;
      setUpNextState(null);
      void selectPlaylistItem(next);
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextState((prev) => (prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextState, selectPlaylistItem]);

  const playNextItem = useCallback(
    async (markCurrentCompleted = false, useCountdown = false) => {
      const pl = activePlaylistRef.current;
      const cur = activeItemRef.current;
      if (!pl || !cur) return;
      let latestPlaylist = pl;
      if (markCurrentCompleted) {
        try {
          const updated = await youtubeStudioClient.updateItemProgress(pl.id, cur.id, {
            completed: true,
            lastPositionSeconds: cur.durationSeconds || getCurrentPlaybackSeconds(),
            watchSeconds: Math.max(cur.watchSeconds || 0, cur.durationSeconds || getCurrentPlaybackSeconds()),
          });
          latestPlaylist = updated;
          setActivePlaylist(updated);
          setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        } catch {}
      }
      let idx = latestPlaylist.items.findIndex((it) => it.id === cur.id);
      let nextCandidate = idx >= 0 && idx + 1 < latestPlaylist.items.length ? latestPlaylist.items[idx + 1] : null;

      if (!nextCandidate && autoExtendRef.current) {
        try {
          setIsExtending(true);
          const ext = await youtubeStudioClient.extendPlaylist(latestPlaylist.id, { maxNewVideos: 3 });
          if (ext.addedCount > 0) {
            latestPlaylist = ext.playlist;
            setActivePlaylist(ext.playlist);
            setPlaylists((prev) => prev.map((p) => (p.id === ext.playlist.id ? ext.playlist : p)));
            idx = ext.playlist.items.findIndex((it) => it.id === cur.id);
            nextCandidate = idx >= 0 && idx + 1 < ext.playlist.items.length ? ext.playlist.items[idx + 1] : null;
            showBanner(`Added ${ext.addedCount} continuous learning videos (${ext.nextFocus}).`, "success");
          }
        } catch {} finally {
          setIsExtending(false);
        }
      }

      if (nextCandidate) {
        if (useCountdown) {
          setUpNextState({ nextItem: nextCandidate, secondsLeft: 5 });
        } else {
          await selectPlaylistItem(nextCandidate);
        }
      } else {
        setIsPlaying(false);
      }
    },
    [getCurrentPlaybackSeconds, selectPlaylistItem, showBanner]
  );

  const playPrevItem = useCallback(async () => {
    const pl = activePlaylistRef.current;
    const cur = activeItemRef.current;
    if (!pl || !cur) return;
    const idx = pl.items.findIndex((it) => it.id === cur.id);
    if (idx > 0) {
      await selectPlaylistItem(pl.items[idx - 1]);
    }
  }, [selectPlaylistItem]);

  // Official YouTube IFrame Player API lifecycle
  const embedBlocked = Boolean(activeItem && !activeItem.embeddable && !retryEmbedOverride) || Boolean(embedError);

  useEffect(() => {
    if (!winState?.visible || winState.state === "minimized" || !activeItem || embedBlocked) {
      if (embedBlocked) {
        destroyPlayerInstance();
      }
      return;
    }

    let cancelled = false;
    const videoId = activeItem.videoId;
    const startSeconds = Math.max(0, Math.floor(activeItem.lastPositionSeconds || 0));

    const ensurePlayer = async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (cancelled || !playerMountRef.current) return;

        if (playerRef.current && typeof playerRef.current.cueVideoById === "function") {
          if (loadedVideoIdRef.current !== videoId) {
            loadedVideoIdRef.current = videoId;
            playerRef.current.loadVideoById({ videoId, startSeconds });
          }
          return;
        }

        destroyPlayerInstance();
        playerMountRef.current.innerHTML = "";
        const targetDiv = document.createElement("div");
        targetDiv.style.width = "100%";
        targetDiv.style.height = "100%";
        playerMountRef.current.appendChild(targetDiv);

        loadedVideoIdRef.current = videoId;
        playerRef.current = new YT.Player(targetDiv, {
          width: "100%",
          height: "100%",
          videoId,
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            enablejsapi: 1,
            origin: window.location.origin,
            start: startSeconds > 2 ? startSeconds : undefined,
          },
          events: {
            onReady: (ev: any) => {
              if (cancelled) {
                try {
                  ev.target?.destroy?.();
                } catch {}
                return;
              }
              try {
                ev.target.setVolume?.(80);
                ev.target.setPlaybackRate?.(playbackRate);
                const dur = Number(ev.target.getDuration?.() || 0);
                if (startSeconds > 2 && (dur === 0 || startSeconds < dur - 4)) {
                  ev.target.seekTo?.(startSeconds, true);
                }
              } catch {}
            },
            onStateChange: (ev: any) => {
              if (cancelled) return;
              const state = ev.data;
              if (state === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                try {
                  ev.target.setPlaybackRate?.(playbackRate);
                } catch {}
              } else if (state === YT.PlayerState.PAUSED) {
                setIsPlaying(false);
                void flushPlaybackProgress();
              } else if (state === YT.PlayerState.ENDED) {
                setIsPlaying(false);
                void playNextItem(true, true);
              }
            },
            onError: (ev: any) => {
              if (cancelled) return;
              const code = Number(ev?.data);
              const reason =
                code === 101 || code === 150
                  ? "The video owner disabled embedded playback."
                  : code === 100
                  ? "This video is unavailable or private on YouTube."
                  : `YouTube player reported error code ${code || "unknown"}.`;
              setEmbedError(reason);
              setIsPlaying(false);
            },
          },
        });
      } catch (err: any) {
        if (!cancelled) {
          setEmbedError(err?.message || "Unable to initialize YouTube IFrame Player API.");
        }
      }
    };

    void ensurePlayer();
    return () => {
      cancelled = true;
    };
  }, [winState?.visible, winState?.state, activeItem?.id, activeItem?.videoId, embedBlocked]);

  // Debounced manual search (zero AI tokens)
  useEffect(() => {
    if (sidebarTab !== "search") return;
    const q = searchQuery.trim();
    if (!q || q.length < 2) {
      if (!q) setSearchResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await youtubeStudioClient.searchVideos(
          {
            query: q,
            maxResults: 12,
            language: genLanguage,
            videoDuration: searchDuration,
            order: searchOrder,
            embeddableOnly: searchEmbeddableOnly,
          },
          ctrl.signal
        );
        if (!ctrl.signal.aborted) {
          setSearchResults(res.videos);
        }
      } catch (err: any) {
        if (!ctrl.signal.aborted && err?.name !== "AbortError") {
          showBanner(err?.message || "Search failed", "error");
        }
      } finally {
        if (!ctrl.signal.aborted) setIsSearching(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery, searchDuration, searchOrder, searchEmbeddableOnly, genLanguage, sidebarTab, showBanner]);

  // 3D Tilt support
  const { mode: tiltMode, toggleMode: toggleTiltMode, tiltStyle } = useWindowTilt("youtube-studio");

  // Window drag / resize lifecycle (matched to StickyNotesPanel safety pattern)
  const isExpanded = winState?.state === "expanded";
  const renderLeft = isExpanded ? 14 : (winState?.position.x ?? 320);
  const renderTop = isExpanded ? 58 : (winState?.position.y ?? 66);
  const renderWidth = isExpanded
    ? Math.max(540, window.innerWidth - 28)
    : compactMode
    ? Math.min(540, winState?.size.width ?? 520)
    : (winState?.size.width ?? 880);
  const renderHeight = isExpanded
    ? Math.max(400, window.innerHeight - 72)
    : (winState?.size.height ?? 610);

  const handleTitlebarMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || isExpanded) return;
    setIsDragging(true);
    dragOffsetRef.current = { x: e.clientX - renderLeft, y: e.clientY - renderTop };
    windowManager.focus(YOUTUBE_STUDIO_WINDOW_ID);
    e.preventDefault();
  };

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || isExpanded) return;
    setIsResizing(true);
    resizeStartRef.current = {
      w: winState?.size.width ?? renderWidth,
      h: winState?.size.height ?? renderHeight,
      x: e.clientX,
      y: e.clientY,
    };
    e.stopPropagation();
    e.preventDefault();
  };

  useEffect(() => {
    let rafId: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (rafId !== null) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (isDragging) {
          windowManager.move(YOUTUBE_STUDIO_WINDOW_ID, {
            x: clientX - dragOffsetRef.current.x,
            y: clientY - dragOffsetRef.current.y,
          });
        } else if (isResizing) {
          const dw = clientX - resizeStartRef.current.x;
          const dh = clientY - resizeStartRef.current.y;
          windowManager.resize(YOUTUBE_STUDIO_WINDOW_ID, {
            width: Math.max(460, resizeStartRef.current.w + dw),
            height: Math.max(380, resizeStartRef.current.h + dh),
          });
        }
      });
    };

    const stopInteraction = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsDragging(false);
      setIsResizing(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") stopInteraction();
    };

    const handleVisibility = () => {
      if (document.hidden) stopInteraction();
    };

    if (isDragging || isResizing) {
      window.addEventListener("mousemove", handleMouseMove, { passive: true });
      window.addEventListener("mouseup", stopInteraction);
      window.addEventListener("pointerup", stopInteraction);
      window.addEventListener("pointercancel", stopInteraction);
      window.addEventListener("blur", stopInteraction);
      window.addEventListener("keydown", handleKeyDown);
      document.addEventListener("visibilitychange", handleVisibility);
    }

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopInteraction);
      window.removeEventListener("pointerup", stopInteraction);
      window.removeEventListener("pointercancel", stopInteraction);
      window.removeEventListener("blur", stopInteraction);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [isDragging, isResizing]);

  // Actions
  const handleGeneratePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTopic.trim() && !activeCourseId) {
      showBanner("Enter a topic or select a course first.", "error");
      return;
    }
    setIsGenerating(true);
    setGenProgress(null);
    try {
      const res = await youtubeStudioClient.generatePlaylist(
        {
          topic: genTopic.trim(),
          courseId: activeCourseId || null,
          objectives: genObjectives.trim(),
          difficulty: genDifficulty,
          studyTimeMinutes: genStudyTime,
          examPrep: genExamPrep,
          language: genLanguage,
          docIds: genDocIds,
          assignmentIds: genAssignmentIds,
          useOllama: genMode !== "deterministic",
          mode: genMode,
          adaptiveMaxAiCalls: genAdaptiveMaxCalls,
        },
        (prog) => setGenProgress(prog)
      );
      setActivePlaylist(res.playlist);
      setActiveItemId(res.playlist.items[0]?.id || null);
      setPlaylists((prev) => [res.playlist, ...prev.filter((p) => p.id !== res.playlist.id)]);
      setSidebarTab("playlist");
      showBanner(
        res.playlist.items.length > 0
          ? `Created "${res.playlist.title}" (${res.playlist.items.length} videos). ${res.plannerNote}`
          : `Playlist outline saved, but no YouTube videos matched your query.`,
        res.playlist.items.length > 0 ? "success" : "info"
      );
    } catch (err: any) {
      showBanner(err?.message || "Failed to generate playlist", "error");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImportPlaylist = async (input: string) => {
    if (!input.trim()) return;
    setIsImporting(true);
    try {
      const pl = await youtubeStudioClient.importPlaylist(input.trim(), activeCourseId || null);
      setActivePlaylist(pl);
      setActiveItemId(pl.items[0]?.id || null);
      setPlaylists((prev) => [pl, ...prev.filter((p) => p.id !== pl.id)]);
      setImportInput("");
      setSidebarTab("playlist");
      showBanner(`Imported "${pl.title}" (${pl.items.length} videos).`, "success");
    } catch (err: any) {
      showBanner(err?.message || "Failed to import playlist", "error");
    } finally {
      setIsImporting(false);
    }
  };

  const handleLoadAccountPlaylists = async () => {
    setLoadingAccountPlaylists(true);
    try {
      const list = await youtubeStudioClient.listAccountPlaylists();
      setAccountPlaylists(list);
      if (list.length === 0) {
        showBanner("No playlists found on the signed-in YouTube account.", "info");
      }
    } catch (err: any) {
      showBanner(err?.message || "Sign in with Google to view your YouTube playlists.", "error");
    } finally {
      setLoadingAccountPlaylists(false);
    }
  };

  const handleExportPlaylist = async () => {
    if (!activePlaylist || activePlaylist.items.length === 0) {
      showBanner("Add at least one video before exporting to YouTube.", "error");
      return;
    }
    setIsExporting(true);
    try {
      const res = await youtubeStudioClient.exportPlaylistToAccount(activePlaylist, exportPrivacy);
      if (res.cancelled) {
        showBanner("Export cancelled.", "info");
        return;
      }
      if (res.playlist) {
        setActivePlaylist(res.playlist);
        setPlaylists((prev) => prev.map((p) => (p.id === res.playlist!.id ? res.playlist! : p)));
      }
      showBanner(
        `Exported ${res.insertedCount ?? activePlaylist.items.length} videos to YouTube (${exportPrivacy}).`,
        "success"
      );
    } catch (err: any) {
      showBanner(err?.message || "YouTube export failed", "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCreateManualPlaylist = async () => {
    const title = newPlaylistTitle.trim();
    if (!title) return;
    try {
      const created = await youtubeStudioClient.createCustomPlaylist({
        title,
        courseId: activeCourseId || null,
        language: genLanguage,
        difficulty: genDifficulty,
      });
      setPlaylists((prev) => [created, ...prev]);
      setActivePlaylist(created);
      setActiveItemId(null);
      setNewPlaylistTitle("");
      setShowNewPlaylistInput(false);
      setSidebarTab("search");
      showBanner(`Created playlist "${created.title}". Search or paste a YouTube URL to add videos.`, "success");
    } catch (err: any) {
      showBanner(err?.message || "Failed to create playlist", "error");
    }
  };

  const handleDeleteActivePlaylist = async () => {
    if (!activePlaylist) return;
    try {
      const id = activePlaylist.id;
      await youtubeStudioClient.deletePlaylist(id);
      const remaining = playlists.filter((p) => p.id !== id);
      setPlaylists(remaining);
      setActivePlaylist(remaining[0] || null);
      setActiveItemId(remaining[0]?.items[0]?.id || null);
      showBanner("Deleted local playlist.", "info");
    } catch (err: any) {
      showBanner(err?.message || "Failed to delete playlist", "error");
    }
  };

  const handleAddVideoToActive = async (video: YouTubeVideoResult) => {
    try {
      let target = activePlaylist;
      if (!target) {
        target = await youtubeStudioClient.createCustomPlaylist({
          title: activeCourseId ? `${activeCourseId} Study Queue` : "My Study Queue",
          courseId: activeCourseId || null,
        });
        setPlaylists((prev) => [target!, ...prev]);
      }
      const updated = await youtubeStudioClient.addItemToPlaylist(target.id, { video });
      setActivePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (!activeItemId && updated.items.length > 0) {
        setActiveItemId(updated.items[updated.items.length - 1].id);
      }
      showBanner(`Added "${video.title.slice(0, 48)}" to playlist.`, "success");
    } catch (err: any) {
      showBanner(err?.message || "Failed to add video", "error");
    }
  };

  const handleMoveItem = async (index: number, delta: -1 | 1) => {
    if (!activePlaylist) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= activePlaylist.items.length) return;
    const copy = [...activePlaylist.items];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    const updated = await youtubeStudioClient.reorderItems(
      activePlaylist.id,
      copy.map((it) => it.id)
    );
    setActivePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleToggleCompleted = async (item: YouTubePlaylistItem) => {
    if (!activePlaylist) return;
    const updated = await youtubeStudioClient.updateItemProgress(activePlaylist.id, item.id, {
      completed: !item.completed,
    });
    setActivePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleItemFeedback = async (
    item: YouTubePlaylistItem,
    feedback: "helpful" | "too_easy" | "too_hard"
  ) => {
    if (!activePlaylist) return;
    const nextVal = item.feedback === feedback ? null : feedback;
    try {
      const updated = await youtubeStudioClient.updateItemProgress(activePlaylist.id, item.id, {
        feedback: nextVal,
      });
      setActivePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (nextVal) {
        showBanner(`Saved learning feedback (${nextVal.replace("_", " ")}) for adaptive sequencing.`, "success");
      }
    } catch {}
  };

  const handleManualExtendPlaylist = async () => {
    if (!activePlaylist || isExtending) return;
    setIsExtending(true);
    try {
      const res = await youtubeStudioClient.extendPlaylist(activePlaylist.id, {
        maxNewVideos: 3,
      });
      setActivePlaylist(res.playlist);
      setPlaylists((prev) => prev.map((p) => (p.id === res.playlist.id ? res.playlist : p)));
      showBanner(
        res.addedCount > 0
          ? `Added ${res.addedCount} continuous videos (${res.adaptiveReason}).`
          : "No additional non-duplicate videos matched right now.",
        res.addedCount > 0 ? "success" : "info"
      );
    } catch (err: any) {
      showBanner(err?.message || "Failed to extend playlist", "error");
    } finally {
      setIsExtending(false);
    }
  };

  const handleGenerateFollowUp = async () => {
    if (!activePlaylist || isGeneratingFollowUp) return;
    setIsGeneratingFollowUp(true);
    try {
      const [tasks, notes] = await Promise.all([
        youtubeStudioClient.fetchTasks(activePlaylist.courseId || activeCourseId || undefined),
        youtubeStudioClient.fetchNotes(activePlaylist.courseId || activeCourseId || undefined),
      ]);
      const studyGaps = await youtubeStudioClient.aiIdentifyFurtherStudy({
        notes: notes.slice(0, 10),
        tasks: tasks.slice(0, 10),
        playlist: activePlaylist,
      });
      const unfinishedTitles = tasks.filter((t) => t.status !== "completed").map((t) => t.title);
      const fu = await youtubeStudioClient.aiGenerateFollowUpPlaylist({
        unfinishedTasks: unfinishedTitles,
        topics: studyGaps.topics || [activePlaylist.topic || activePlaylist.title],
        courseId: activePlaylist.courseId || activeCourseId || null,
        difficulty: activePlaylist.difficulty,
      });
      setPlaylists((prev) => [fu.playlist, ...prev.filter((p) => p.id !== fu.playlist.id)]);
      setActivePlaylist(fu.playlist);
      setActiveItemId(fu.playlist.items[0]?.id || null);
      showBanner(
        `Created follow-up playlist "${fu.playlist.title}" (${fu.playlist.items.length} videos) from your study gaps.`,
        "success"
      );
    } catch (err: any) {
      showBanner(err?.message || "Failed to build follow-up playlist", "error");
    } finally {
      setIsGeneratingFollowUp(false);
    }
  };

  const handleToggleClassroomPicker = async () => {
    const nextOpen = !showClassroomPicker;
    setShowClassroomPicker(nextOpen);
    if (!nextOpen || classroomData) return;
    if (!googleSignedIn) {
      setClassroomError("Sign in with Google first to browse Classroom courses.");
      return;
    }
    setLoadingClassroom(true);
    setClassroomError(null);
    try {
      const data = await youtubeStudioClient.loadClassroomCoursesAndWork();
      setClassroomData(data);
    } catch (err: any) {
      setClassroomError(err?.message || "Failed to load Google Classroom coursework.");
    } finally {
      setLoadingClassroom(false);
    }
  };

  const handleWorkspaceExport = async (kind: "docs" | "slides" | "forms" | "sheets") => {
    if (!activePlaylist) return;
    if (!googleSignedIn) {
      showBanner("Sign in with Google first to export playlists to Google Workspace.", "error");
      return;
    }
    setExportingWorkspaceTarget(kind);
    try {
      if (kind === "docs") {
        const res = await youtubeStudioClient.exportPlaylistToGoogleDoc(activePlaylist);
        if (res.cancelled) return;
        const safeUrl = getSafeExternalHttpsUrl(res.url);
        if (res.ok && safeUrl) {
          setLastExportLink({ label: "Open Google Doc Study Guide", url: safeUrl });
          showBanner("Exported playlist study guide to Google Docs.", "success");
        } else {
          showBanner(res.error || "Google Docs export failed.", "error");
        }
      } else if (kind === "slides") {
        const res = await youtubeStudioClient.exportPlaylistToGoogleSlides(activePlaylist);
        if (res.cancelled) return;
        const safeUrl = getSafeExternalHttpsUrl(res.url);
        if (res.ok && safeUrl) {
          setLastExportLink({ label: "Open Google Slides Deck", url: safeUrl });
          showBanner(`Exported ${res.slideCount || ""} slides to Google Slides.`, "success");
        } else {
          showBanner(res.error || "Google Slides export failed.", "error");
        }
      } else if (kind === "forms") {
        const notes = await youtubeStudioClient.fetchNotes(
          activePlaylist.courseId || activeCourseId || undefined
        );
        const res = await youtubeStudioClient.exportPlaylistToGoogleFormQuiz(activePlaylist, notes);
        if (res.cancelled) return;
        const safeUrl = getSafeExternalHttpsUrl(res.editUrl || res.responderUri);
        if (res.ok && safeUrl) {
          setLastExportLink({ label: "Open Google Forms Practice Quiz", url: safeUrl });
          showBanner(`Created Google Forms practice quiz (${res.questionCount || 0} questions).`, "success");
        } else {
          showBanner(res.error || "Google Forms quiz export failed.", "error");
        }
      } else if (kind === "sheets") {
        const res = await youtubeStudioClient.exportPlaylistToGoogleSheet(activePlaylist);
        if (res.cancelled) return;
        const safeUrl = getSafeExternalHttpsUrl(res.url);
        if (res.ok && safeUrl) {
          setLastExportLink({ label: "Open Google Sheets Study Log", url: safeUrl });
          showBanner("Exported study log tracker to Google Sheets.", "success");
        } else {
          showBanner(res.error || "Google Sheets export failed.", "error");
        }
      }
    } catch (err: any) {
      showBanner(err?.message || "Workspace export failed.", "error");
    } finally {
      setExportingWorkspaceTarget(null);
    }
  };

  const handleProbeKeep = async () => {
    setExportingWorkspaceTarget("keep");
    try {
      const res = await youtubeStudioClient.probeGoogleKeepOptional();
      setKeepStatusText(res.message);
      showBanner(res.message, res.available ? "success" : "info");
    } finally {
      setExportingWorkspaceTarget(null);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!activePlaylist) return;
    const updated = await youtubeStudioClient.removeItemFromPlaylist(activePlaylist.id, itemId);
    setActivePlaylist(updated);
    setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (activeItemId === itemId) {
      setActiveItemId(updated.items[0]?.id || null);
    }
  };

  const handleSaveNotes = async () => {
    if (!activePlaylist || !activeItem) return;
    try {
      const updated = await youtubeStudioClient.updateItemProgress(activePlaylist.id, activeItem.id, {
        studyNotes: noteDraft,
      });
      setActivePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showBanner("Study notes saved.", "success");
    } catch (err: any) {
      showBanner(err?.message || "Failed to save notes", "error");
    }
  };

  const handleAddBookmark = async () => {
    if (!activePlaylist || !activeItem) return;
    const ts = getCurrentPlaybackSeconds();
    try {
      const updated = await youtubeStudioClient.addBookmark(activePlaylist.id, {
        videoId: activeItem.videoId,
        timestampSeconds: ts,
        label: bookmarkLabel.trim() || `Checkpoint ${formatSeconds(ts)}`,
      });
      setActivePlaylist(updated);
      setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setBookmarkLabel("");
      showBanner(`Saved bookmark at ${formatSeconds(ts)}.`, "success");
    } catch (err: any) {
      showBanner(err?.message || "Failed to save bookmark", "error");
    }
  };

  // Player controls
  const togglePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (isPlaying) p.pauseVideo?.();
      else p.playVideo?.();
    } catch {}
  }, [isPlaying]);

  const handleSeek = useCallback((nextSec: number) => {
    const sec = Math.max(0, Math.floor(nextSec));
    if (seekHandlerRef.current) {
      seekHandlerRef.current(sec);
      return;
    }
    try {
      playerRef.current?.seekTo?.(sec, true);
    } catch {}
  }, []);

  const handleFullscreen = useCallback(() => {
    const el = playerContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else {
        void el.requestFullscreen?.();
      }
    } catch {}
  }, []);

  const courseDocs = useMemo(() => {
    if (!activeCourseId) return documents;
    return documents.filter((d) => !d.courseId || d.courseId === activeCourseId);
  }, [documents, activeCourseId]);

  const courseAssignments = useMemo(() => {
    if (!activeCourseId) return assignments;
    return assignments.filter((a) => !a.courseId || a.courseId === activeCourseId);
  }, [assignments, activeCourseId]);

  if (!winState || !winState.visible) {
    return null;
  }

  const isMinimized = winState.state === "minimized";
  const completedCount = activePlaylist?.items.filter((i) => i.completed).length || 0;
  const totalCount = activePlaylist?.items.length || 0;
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const forceEndDrag = () => {
    setIsDragging(false);
    setIsResizing(false);
  };

  return (
    <>
      {/* Full-screen drag overlay prevents iframe pointer trapping during drag/resize */}
      {(isDragging || isResizing) && (
        <div
          className="fixed inset-0 bg-transparent select-none"
          style={{
            zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMax + 2,
            cursor: isResizing ? "nwse-resize" : "grabbing",
          }}
          onMouseUp={forceEndDrag}
          onPointerUp={forceEndDrag}
          onClick={forceEndDrag}
        />
      )}

      <div
        role="dialog"
        aria-label="YouTube Learning Studio"
        className={`fixed flex flex-col bg-[#111316] text-slate-100 border rounded-xl shadow-2xl overflow-hidden select-none transition-shadow ${
          isDragging ? "border-[#7DD3FC] shadow-[0_32px_80px_rgba(0,0,0,0.85)]" : "border-[#292C30]"
        }`}
        style={{
          left: `${renderLeft}px`,
          top: `${renderTop}px`,
          width: `${renderWidth}px`,
          height: isMinimized ? "44px" : `${renderHeight}px`,
          zIndex: winState.zIndex,
          ...tiltStyle,
        }}
        onMouseDown={() => {
          windowManager.focus(YOUTUBE_STUDIO_WINDOW_ID);
        }}
      >
        {/* Title Bar */}
        <div
          className="h-11 px-3.5 flex items-center justify-between bg-[#17191C] border-b border-[#292C30] cursor-grab active:cursor-grabbing shrink-0"
          onMouseDown={handleTitlebarMouseDown}
        >
          <div className="flex items-center gap-2.5 pointer-events-none min-w-0">
            <div className="w-6 h-6 rounded-md bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <Play size={12} className="fill-current ml-0.5" />
            </div>
            <span className="text-xs font-semibold text-slate-100 tracking-tight truncate">
              YouTube Learning Studio
            </span>
            {activeCourseId && (
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[#202327] text-[#BCE5F8] border border-[#292C30] shrink-0">
                {activeCourseId}
              </span>
            )}
            {totalCount > 0 && (
              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                {completedCount}/{totalCount} done
              </span>
            )}
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <WindowTilt3DButton mode={tiltMode} onToggle={toggleTiltMode} />
            <div className="w-[1px] h-4 bg-[#292C30] mx-0.5" />
            <button
              type="button"
              onClick={() => setCompactMode((v) => !v)}
              className={`h-7 px-2 rounded flex items-center gap-1 text-[11px] transition-colors ${
                compactMode
                  ? "bg-[#BCE5F8]/15 text-[#BCE5F8] border border-[#BCE5F8]/30"
                  : "text-slate-300 hover:bg-white/10"
              }`}
              title={compactMode ? "Show Playlist & Generator Sidebar" : "Compact Player Mode"}
              aria-label="Toggle compact player mode"
            >
              {compactMode ? <PanelRightOpen size={13} /> : <PanelRightClose size={13} />}
              <span className="hidden sm:inline">{compactMode ? "Expand Sidebar" : "Compact"}</span>
            </button>
            <button
              type="button"
              className="w-7 h-7 rounded flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => {
                if (isMinimized) windowManager.restore(YOUTUBE_STUDIO_WINDOW_ID);
                else windowManager.minimize(YOUTUBE_STUDIO_WINDOW_ID);
              }}
              title={isMinimized ? "Restore" : "Minimize"}
              aria-label={isMinimized ? "Restore window" : "Minimize window"}
            >
              <Minimize2 size={13} />
            </button>
            <button
              type="button"
              className="w-7 h-7 rounded flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              onClick={() => {
                if (isExpanded) windowManager.restore(YOUTUBE_STUDIO_WINDOW_ID);
                else windowManager.expand?.(YOUTUBE_STUDIO_WINDOW_ID);
              }}
              title={isExpanded ? "Restore Size" : "Expand"}
              aria-label={isExpanded ? "Restore size" : "Expand window"}
            >
              <Maximize2 size={13} />
            </button>
            <button
              type="button"
              className="w-7 h-7 rounded flex items-center justify-center text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 transition-colors"
              onClick={() => {
                void flushPlaybackProgress();
                destroyPlayerInstance();
                windowManager.close(YOUTUBE_STUDIO_WINDOW_ID);
              }}
              title="Close"
              aria-label="Close YouTube Learning Studio"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Main Workspace Body */}
        {!isMinimized && (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Playlist Selector & Quick Mode Strip */}
            <div className="px-3 py-2 bg-[#17191C] border-b border-[#292C30] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <select
                  aria-label="Select study playlist"
                  value={activePlaylist?.id || ""}
                  onChange={(e) => {
                    const found = playlists.find((p) => p.id === e.target.value) || null;
                    setActivePlaylist(found);
                    setActiveItemId(found?.items[0]?.id || null);
                  }}
                  className="bg-[#202327] text-slate-100 text-xs rounded-md px-2.5 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC] max-w-[240px] truncate"
                >
                  {playlists.length === 0 ? (
                    <option value="">No saved playlists yet</option>
                  ) : (
                    playlists.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.items.length})
                      </option>
                    ))
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => setShowNewPlaylistInput((v) => !v)}
                  className="px-2 py-1.5 rounded-md bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-xs text-slate-200 flex items-center gap-1 shrink-0"
                  title="Create manual playlist"
                >
                  <Plus size={12} />
                  <span>New</span>
                </button>

                {activePlaylist && (
                  <button
                    type="button"
                    onClick={handleDeleteActivePlaylist}
                    className="p-1.5 rounded-md bg-[#202327] hover:bg-rose-500/20 border border-[#292C30] text-slate-400 hover:text-rose-300 shrink-0"
                    title="Delete current playlist"
                    aria-label="Delete current playlist"
                  >
                    <Trash2 size={12} />
                  </button>
                )}

                {showNewPlaylistInput && (
                  <div className="flex items-center gap-1 ml-1">
                    <input
                      type="text"
                      value={newPlaylistTitle}
                      onChange={(e) => setNewPlaylistTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleCreateManualPlaylist();
                      }}
                      placeholder="Playlist title..."
                      className="bg-[#111316] text-xs px-2 py-1 rounded border border-[#292C30] focus:outline-none focus:border-[#7DD3FC] w-36"
                    />
                    <button
                      type="button"
                      onClick={handleCreateManualPlaylist}
                      className="px-2 py-1 rounded bg-[#BCE5F8] text-[#111316] text-xs font-medium"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>

              {!compactMode && (
                <div className="flex items-center gap-0.5 bg-[#111316] p-0.5 rounded-lg border border-[#292C30] shrink-0 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setSidebarTab("generator")}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      sidebarTab === "generator"
                        ? "bg-[#202327] text-[#BCE5F8]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Sparkles size={11} />
                    <span>Gen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarTab("playlist")}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      sidebarTab === "playlist"
                        ? "bg-[#202327] text-[#BCE5F8]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <ListVideo size={11} />
                    <span>Queue ({totalCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarTab("search")}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      sidebarTab === "search"
                        ? "bg-[#202327] text-[#BCE5F8]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Search size={11} />
                    <span>Search</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarTab("tasks")}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      sidebarTab === "tasks"
                        ? "bg-[#202327] text-[#BCE5F8]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <CheckSquare size={11} />
                    <span>Tasks</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSidebarTab("notes")}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      sidebarTab === "notes"
                        ? "bg-[#202327] text-[#BCE5F8]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <StickyNote size={11} />
                    <span>Notes</span>
                  </button>
                </div>
              )}
            </div>

            {/* Status / API Configuration Banner */}
            {(statusBanner || (ytStatus && !ytStatus.canQueryYouTube)) && (
              <div className="px-3 py-1.5 border-b border-[#292C30] bg-[#17191C] flex items-center justify-between gap-2 text-xs shrink-0">
                {statusBanner ? (
                  <div
                    className={`flex items-center gap-2 min-w-0 ${
                      statusBanner.kind === "error"
                        ? "text-rose-300"
                        : statusBanner.kind === "success"
                        ? "text-emerald-300"
                        : "text-slate-300"
                    }`}
                  >
                    <AlertCircle size={13} className="shrink-0" />
                    <span className="truncate">{statusBanner.text}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-amber-300 min-w-0">
                    <AlertCircle size={13} className="shrink-0" />
                    <span className="truncate">
                      Connect Google Sign-In or set YOUTUBE_API_KEY on the server to query YouTube Data API v3.
                    </span>
                  </div>
                )}

                {!googleSignedIn && (
                  <button
                    type="button"
                    onClick={() => {
                      void googleOAuthManager.signIn().catch((err) => {
                        showBanner(err?.message || "Google sign-in cancelled", "error");
                      });
                    }}
                    className="px-2 py-1 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-[#BCE5F8] text-[11px] font-medium shrink-0"
                  >
                    Sign in with Google
                  </button>
                )}
              </div>
            )}

            {/* Split View: Player & Notes Column + Collapsible Sidebar */}
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* LEFT / MAIN: Video Player + Study Controls + Notes */}
              <div className="flex-1 flex flex-col min-w-0 overflow-y-auto p-3 gap-2.5">
                {/* Video Viewport */}
                <div
                  ref={playerContainerRef}
                  className="relative w-full aspect-video bg-black rounded-lg border border-[#292C30] overflow-hidden shrink-0"
                >
                  {activeItem ? (
                    embedBlocked ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#14161A]">
                        <ExternalLink size={24} className="text-[#BCE5F8] mb-2" />
                        <p className="text-sm font-medium text-slate-100 mb-1">{activeItem.title}</p>
                        <p className="text-xs text-slate-400 max-w-md mb-4">
                          {embedError || "Embedded playback is restricted for this video by its uploader."}
                        </p>
                        <div className="flex items-center gap-2">
                          <a
                            href={getSafeYouTubeWatchUrl(activeItem.videoId)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <span>Open in YouTube</span>
                            <ExternalLink size={12} />
                          </a>
                          {!activeItem.embeddable && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmbedError(null);
                                setRetryEmbedOverride(true);
                              }}
                              className="px-3 py-1.5 rounded-md bg-[#202327] hover:bg-[#292C30] text-slate-200 text-xs border border-[#292C30]"
                            >
                              Try Embed
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div ref={playerMountRef} className="w-full h-full" />
                    )
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#14161A]">
                      <GraduationCap size={28} className="text-[#BCE5F8] mb-2 opacity-80" />
                      <p className="text-sm font-medium text-slate-200 mb-1">
                        Ready to build your study playlist
                      </p>
                      <p className="text-xs text-slate-400 max-w-sm">
                        Generate an educational sequence using your course context, search YouTube directly, or import an existing playlist.
                      </p>
                    </div>
                  )}

                  {/* Continuous Playback "Up Next" Countdown Overlay */}
                  {upNextState && (
                    <div className="absolute bottom-3 right-3 z-20 max-w-xs rounded-lg bg-[#111316]/95 border border-[#BCE5F8]/50 p-3 shadow-2xl backdrop-blur-sm space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-[#BCE5F8]">
                        <span>Up Next in {upNextState.secondsLeft}s</span>
                        <button
                          type="button"
                          onClick={() => setUpNextState(null)}
                          className="text-slate-400 hover:text-white"
                          aria-label="Cancel autoplay next"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="text-xs font-medium text-slate-100 line-clamp-2">
                        {upNextState.nextItem.title}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = upNextState.nextItem;
                            setUpNextState(null);
                            void selectPlaylistItem(next);
                          }}
                          className="flex-1 py-1 px-2.5 rounded bg-[#BCE5F8] text-[#111316] text-[11px] font-semibold"
                        >
                          Play Now
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Transport, Chapters & Active Video Bar (isolated memo component avoids full re-render on 500ms tick) */}
                {activeItem && (
                  <YouTubePlaybackBar
                    activeItem={activeItem}
                    bookmarks={activeBookmarks}
                    playerRef={playerRef}
                    isPlaying={isPlaying}
                    embedBlocked={embedBlocked}
                    playbackRate={playbackRate}
                    onPlaybackRateChange={setPlaybackRate}
                    onTogglePlayPause={togglePlayPause}
                    onPrev={() => void playPrevItem()}
                    onNext={() => void playNextItem(false)}
                    onToggleCompleted={() => void handleToggleCompleted(activeItem)}
                    onFullscreen={handleFullscreen}
                    onFlushProgress={flushPlaybackProgress}
                    seekHandlerRef={seekHandlerRef}
                  />
                )}

                {/* Foundry Integrations Action Bar */}
                {activePlaylist && activeItem && !compactMode && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void youtubeStudioClient
                          .askPrimaryAIChat({
                            playlist: activePlaylist,
                            activeItem,
                            bookmarks: activeBookmarks,
                          })
                          .then(() => showBanner("Sent video context to Primary AI Chat.", "success"))
                          .catch((err) => showBanner(err?.message || "Failed to open AI Chat", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <MessageSquare size={12} className="text-[#BCE5F8]" />
                      <span>Ask AI Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void youtubeStudioClient
                          .saveToKnowledgeBase({
                            playlist: activePlaylist,
                            activeItem,
                            bookmarks: activeBookmarks,
                          })
                          .then(() => showBanner("Saved study notes to Knowledge Base.", "success"))
                          .catch((err) => showBanner(err?.message || "Knowledge Base save failed", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <BookOpen size={12} className="text-sky-300" />
                      <span>Knowledge Base</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void youtubeStudioClient
                          .createFlashcardsFromVideo({
                            playlist: activePlaylist,
                            activeItem,
                            bookmarks: activeBookmarks,
                          })
                          .then((res) =>
                            showBanner(`Created ${res.cardCount} flashcards in Digital Flashcards.`, "success")
                          )
                          .catch((err) => showBanner(err?.message || "Flashcard export failed", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <Layers size={12} className="text-pink-300" />
                      <span>Flashcards</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void youtubeStudioClient
                          .addToFinalsStudyGuide({
                            playlist: activePlaylist,
                            activeItem,
                            bookmarks: activeBookmarks,
                          })
                          .then(() => showBanner("Added video takeaways to Finals Study Guide.", "success"))
                          .catch((err) => showBanner(err?.message || "Study Guide update failed", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <GraduationCap size={12} className="text-emerald-300" />
                      <span>Study Guide</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void youtubeStudioClient
                          .scheduleInPlanner({
                            playlist: activePlaylist,
                            activeItem,
                          })
                          .then(() => showBanner("Scheduled review task in Student Planner.", "success"))
                          .catch((err) => showBanner(err?.message || "Planner sync failed", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <CalendarPlus size={12} className="text-amber-300" />
                      <span>Planner</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const ts = getCurrentPlaybackSeconds();
                        void youtubeStudioClient
                          .createTimestampedStickyNote({
                            playlist: activePlaylist,
                            activeItem,
                            timestampSeconds: ts,
                            bookmarks: activeBookmarks,
                          })
                          .then(() => showBanner(`Created Sticky Note at ${formatSeconds(ts)}.`, "success"))
                          .catch((err) => showBanner(err?.message || "Sticky Note creation failed", "error"));
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <StickyNote size={12} className="text-yellow-300" />
                      <span>Sticky Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        youtubeStudioClient.sendToWhiteboard({
                          playlist: activePlaylist,
                          activeItem,
                          bookmarks: activeBookmarks,
                        });
                        showBanner("Pinned study card onto Whiteboard.", "success");
                      }}
                      className="px-2 py-1.5 rounded-md bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200 flex items-center gap-1"
                    >
                      <LayoutTemplate size={12} className="text-violet-300" />
                      <span>Whiteboard</span>
                    </button>
                  </div>
                )}

                {/* Study Notes & Timestamped Bookmarks */}
                {activePlaylist && activeItem && !compactMode && (
                  <div className="bg-[#17191C] border border-[#292C30] rounded-lg p-2.5 flex flex-col gap-2 shrink-0">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setNotesExpanded((v) => !v)}
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                      >
                        <StickyNote size={13} className="text-[#BCE5F8]" />
                        <span>Study Notes &amp; Bookmarks ({activeBookmarks.length})</span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={bookmarkLabel}
                          onChange={(e) => setBookmarkLabel(e.target.value)}
                          placeholder="Bookmark label..."
                          className="bg-[#111316] text-[11px] px-2 py-1 rounded border border-[#292C30] focus:outline-none focus:border-[#7DD3FC] w-32"
                        />
                        <button
                          type="button"
                          onClick={handleAddBookmark}
                          className="px-2 py-1 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-[11px] text-[#BCE5F8] flex items-center gap-1 tabular-nums"
                        >
                          <Bookmark size={11} />
                          <span>+ Bookmark</span>
                        </button>
                      </div>
                    </div>

                    {notesExpanded && (
                      <>
                        {activeBookmarks.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeBookmarks.map((bm) => (
                              <div
                                key={bm.id}
                                className="inline-flex items-center gap-1 bg-[#202327] border border-[#292C30] rounded px-2 py-0.5 text-[11px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSeek(bm.timestampSeconds)}
                                  className="text-[#BCE5F8] hover:underline font-medium tabular-nums"
                                  title="Jump to timestamp"
                                >
                                  {formatSeconds(bm.timestampSeconds)}
                                </button>
                                <span className="text-slate-300 max-w-[140px] truncate">{bm.label}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void youtubeStudioClient
                                      .deleteBookmark(activePlaylist.id, bm.id)
                                      .then((updated) => setActivePlaylist(updated));
                                  }}
                                  className="text-slate-500 hover:text-rose-300 ml-0.5"
                                  aria-label="Delete bookmark"
                                >
                                  <X size={10} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                          <textarea
                            rows={3}
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            onBlur={() => {
                              if (noteDraft !== activeItem.studyNotes) {
                                void handleSaveNotes();
                              }
                            }}
                            placeholder="Write timestamped observations, formulas, or Term: Definition flashcards..."
                            className="w-full bg-[#111316] text-xs text-slate-200 rounded-md p-2 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC] resize-y"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleSaveNotes}
                              className="px-2.5 py-1 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-[11px] text-slate-200"
                            >
                              Save Notes
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* RIGHT SIDEBAR: Generator / Playlist / Manual Search & Import (Collapsed in Compact Mode) */}
              {!compactMode && (
                <div className="w-[330px] shrink-0 border-l border-[#292C30] bg-[#14161A] flex flex-col min-h-0">
                  {sidebarTab === "generator" && (
                    <form
                      onSubmit={handleGeneratePlaylist}
                      className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5"
                    >
                      <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                        <Sparkles size={13} className="text-[#BCE5F8]" />
                        <span>AI Study Playlist Generator</span>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Topic or Focus</label>
                        <input
                          type="text"
                          value={genTopic}
                          onChange={(e) => setGenTopic(e.target.value)}
                          placeholder="e.g., RISC-V Pipelining & Hazards"
                          className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2.5 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">Course Context</label>
                          <button
                            type="button"
                            onClick={() => void handleToggleClassroomPicker()}
                            className="px-1.5 py-0.5 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-[#BCE5F8] flex items-center gap-1"
                            title="Import topic & objectives from Google Classroom coursework"
                          >
                            <GraduationCap size={10} />
                            <span>Classroom</span>
                          </button>
                        </div>
                        <select
                          value={activeCourseId}
                          onChange={(e) => setActiveCourseId(e.target.value)}
                          className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC]"
                        >
                          <option value="">General Study (All Courses)</option>
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} — {c.name}
                            </option>
                          ))}
                        </select>
                        {showClassroomPicker && (
                          <div className="mt-1.5 p-2 rounded bg-[#111316] border border-[#292C30] space-y-1.5 max-h-40 overflow-y-auto">
                            {loadingClassroom ? (
                              <div className="text-[10px] text-slate-400">Loading Google Classroom...</div>
                            ) : classroomError ? (
                              <div className="text-[10px] text-amber-300">{classroomError}</div>
                            ) : !classroomData || classroomData.courses.length === 0 ? (
                              <div className="text-[10px] text-slate-400">
                                No active Google Classroom courses found.
                              </div>
                            ) : (
                              classroomData.courses.map((c) => {
                                const items = classroomData.courseworkByCourse[c.id] || [];
                                return (
                                  <div key={c.id} className="space-y-0.5">
                                    <div className="text-[10px] font-semibold text-[#BCE5F8] truncate">
                                      {c.name}
                                    </div>
                                    {items.length === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setGenTopic(c.name);
                                          setShowClassroomPicker(false);
                                          showBanner(`Loaded topic from Classroom course "${c.name}".`, "success");
                                        }}
                                        className="w-full text-left px-1.5 py-0.5 rounded bg-[#17191C] hover:bg-[#202327] text-[10px] text-slate-300 truncate"
                                      >
                                        Use course title: {c.name}
                                      </button>
                                    ) : (
                                      items.slice(0, 4).map((cw) => (
                                        <button
                                          key={cw.id}
                                          type="button"
                                          onClick={() => {
                                            setGenTopic(cw.title);
                                            setGenObjectives(
                                              [c.name, cw.description].filter(Boolean).join(" — ").slice(0, 320)
                                            );
                                            setShowClassroomPicker(false);
                                            showBanner(`Prefilled generator from Classroom: "${cw.title}".`, "success");
                                          }}
                                          className="w-full text-left px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] text-[10px] text-slate-200 truncate"
                                        >
                                          {cw.title}
                                          {cw.dueDate ? ` · Due ${cw.dueDate}` : ""}
                                        </button>
                                      ))
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Learning Objectives</label>
                        <textarea
                          rows={2}
                          value={genObjectives}
                          onChange={(e) => setGenObjectives(e.target.value)}
                          placeholder="Optional goals or exam topics to emphasize..."
                          className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2.5 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC] resize-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">Difficulty</label>
                          <select
                            value={genDifficulty}
                            onChange={(e) => setGenDifficulty(e.target.value as any)}
                            className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2 py-1.5 border border-[#292C30]"
                          >
                            <option value="beginner">Beginner</option>
                            <option value="intermediate">Intermediate</option>
                            <option value="advanced">Advanced</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-400 mb-1">Language</label>
                          <select
                            value={genLanguage}
                            onChange={(e) => setGenLanguage(e.target.value)}
                            className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2 py-1.5 border border-[#292C30]"
                          >
                            {LANGUAGE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                          <span>Available Study Time</span>
                          <span className="text-[#BCE5F8] tabular-nums font-medium">{genStudyTime} min</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={180}
                          step={15}
                          value={genStudyTime}
                          onChange={(e) => setGenStudyTime(Number(e.target.value))}
                          className="w-full h-1.5 accent-[#7DD3FC] cursor-pointer"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={genExamPrep}
                          onChange={(e) => setGenExamPrep(e.target.checked)}
                          className="rounded border-[#292C30] accent-[#7DD3FC]"
                        />
                        <span>Exam Preparation Mode</span>
                      </label>

                      {courseAssignments.length > 0 && (
                        <div>
                          <div className="text-[11px] text-slate-400 mb-1">Link Assignments (optional)</div>
                          <div className="max-h-20 overflow-y-auto space-y-1 bg-[#111316] p-1.5 rounded border border-[#292C30]">
                            {courseAssignments.slice(0, 6).map((a) => (
                              <label key={a.id} className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={genAssignmentIds.includes(a.id)}
                                  onChange={(e) =>
                                    setGenAssignmentIds((prev) =>
                                      e.target.checked ? [...prev, a.id] : prev.filter((id) => id !== a.id)
                                    )
                                  }
                                />
                                <span className="truncate">{a.title}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      {courseDocs.length > 0 && (
                        <div>
                          <div className="text-[11px] text-slate-400 mb-1">Knowledge Base Docs (optional)</div>
                          <div className="max-h-20 overflow-y-auto space-y-1 bg-[#111316] p-1.5 rounded border border-[#292C30]">
                            {courseDocs.slice(0, 6).map((d) => (
                              <label key={d.id} className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={genDocIds.includes(d.id)}
                                  onChange={(e) =>
                                    setGenDocIds((prev) =>
                                      e.target.checked ? [...prev, d.id] : prev.filter((id) => id !== d.id)
                                    )
                                  }
                                />
                                <span className="truncate">{d.name}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="bg-[#17191C] p-2 rounded border border-[#292C30] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-medium text-slate-200">
                            Ollama Pipeline Mode
                          </label>
                          <span className="text-[10px] text-[#BCE5F8] font-mono">
                            {genMode === "deterministic"
                              ? "0 AI calls"
                              : genMode === "quick"
                              ? "3 AI calls"
                              : genMode === "standard"
                              ? "5 AI calls"
                              : genMode === "deep"
                              ? "8 AI calls"
                              : `Up to ${genAdaptiveMaxCalls} calls`}
                          </span>
                        </div>
                        <select
                          aria-label="Playlist generation pipeline mode"
                          value={genMode}
                          onChange={(e) => setGenMode(e.target.value as PlaylistGenerationMode)}
                          className="w-full bg-[#111316] text-xs text-slate-100 rounded-md px-2 py-1.5 border border-[#292C30]"
                        >
                          <option value="deterministic">Deterministic (0 AI calls — instant)</option>
                          <option value="quick">Quick (3 sequential Ollama calls)</option>
                          <option value="standard">Standard (5 sequential Ollama calls)</option>
                          <option value="deep">Deep (8 sequential Ollama calls)</option>
                          <option value="adaptive">Adaptive (gap-refining cycles)</option>
                        </select>
                        {genMode === "adaptive" && (
                          <div className="flex items-center justify-between text-[10px] text-slate-300 pt-0.5">
                            <span>Adaptive AI Call Cap:</span>
                            <input
                              type="number"
                              min={5}
                              max={12}
                              value={genAdaptiveMaxCalls}
                              onChange={(e) => setGenAdaptiveMaxCalls(Math.min(12, Math.max(5, Number(e.target.value) || 8)))}
                              className="w-14 bg-[#111316] text-center rounded border border-[#292C30] py-0.5 text-slate-100"
                            />
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400">
                          {genMode === "deterministic"
                            ? "Uses metadata quality score & zero AI tokens."
                            : ytStatus?.ollamaConfigured
                            ? `Local Ollama (${ytStatus.ollamaModel || "auto-detect"}) + deterministic fallback.`
                            : "Local Ollama not detected — runs deterministic fallback cleanly."}
                        </div>
                      </div>

                      {isGenerating && genProgress && (
                        <div className="p-2 rounded bg-[#111316] border border-[#BCE5F8]/40 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-medium text-[#BCE5F8]">
                            <span>
                              Stage {genProgress.stageIndex}/{genProgress.totalStages}: {genProgress.stageName}
                            </span>
                            <span className="tabular-nums text-[10px]">
                              AI: {genProgress.aiCallsUsed}/{genProgress.maxAiCalls}
                            </span>
                          </div>
                          <div className="w-full h-1 bg-[#202327] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#BCE5F8] transition-all"
                              style={{
                                width: `${Math.min(100, Math.round((genProgress.stageIndex / Math.max(1, genProgress.totalStages)) * 100))}%`,
                              }}
                            />
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">{genProgress.detail}</div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isGenerating}
                        className="mt-1 w-full py-2 rounded-md bg-[#BCE5F8] hover:bg-[#7DD3FC] text-[#111316] font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Sparkles size={13} />
                        <span>{isGenerating ? "Running Pipeline..." : "Generate Playlist"}</span>
                      </button>
                    </form>
                  )}

                  {sidebarTab === "playlist" && (
                    <div className="flex-1 flex flex-col min-h-0">
                      {/* Progress + Export Header */}
                      <div className="p-2.5 border-b border-[#292C30] flex flex-col gap-2 shrink-0">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200 truncate">
                            {activePlaylist?.title || "No Playlist Selected"}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">{progressPercent}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#202327] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#7DD3FC] transition-all"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>

                        {activePlaylist && (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label="Export playlist privacy"
                                value={exportPrivacy}
                                onChange={(e) => setExportPrivacy(e.target.value as any)}
                                className="bg-[#111316] text-[11px] text-slate-200 rounded px-2 py-1 border border-[#292C30]"
                              >
                                <option value="private">Private</option>
                                <option value="unlisted">Unlisted</option>
                                <option value="public">Public</option>
                              </select>
                              <button
                                type="button"
                                onClick={handleExportPlaylist}
                                disabled={isExporting || activePlaylist.items.length === 0}
                                className="flex-1 px-2 py-1 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-[11px] text-[#BCE5F8] flex items-center justify-center gap-1 disabled:opacity-40"
                              >
                                <Upload size={11} />
                                <span>{isExporting ? "Exporting..." : "Export YT"}</span>
                              </button>
                              {getSafeExternalHttpsUrl(activePlaylist.youtubePlaylistUrl) && (
                                <a
                                  href={getSafeExternalHttpsUrl(activePlaylist.youtubePlaylistUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1.5 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-slate-300"
                                  title="Open playlist on YouTube"
                                >
                                  <ExternalLink size={11} />
                                </a>
                              )}
                            </div>

                            {/* Continuous Learning Bar (Phase 3) */}
                            <div className="flex items-center justify-between gap-1.5 pt-0.5 text-[10px]">
                              <label className="flex items-center gap-1 text-slate-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={autoExtend}
                                  onChange={(e) => setAutoExtend(e.target.checked)}
                                />
                                <span>Auto Extend</span>
                              </label>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isExtending}
                                  onClick={() => void handleManualExtendPlaylist()}
                                  className="px-1.5 py-0.5 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[#BCE5F8] disabled:opacity-40"
                                  title="Append next batch of non-duplicate videos"
                                >
                                  {isExtending ? "Extending..." : "+ Next Batch"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isGeneratingFollowUp}
                                  onClick={() => void handleGenerateFollowUp()}
                                  className="px-1.5 py-0.5 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-emerald-300 disabled:opacity-40"
                                  title="Analyze notes & unfinished tasks to build follow-up playlist"
                                >
                                  {isGeneratingFollowUp ? "..." : "Follow-up"}
                                </button>
                              </div>
                            </div>

                            {/* Workspace Export & Keep Strip (Phase 4) */}
                            <div className="pt-0.5 space-y-1.5">
                              <button
                                type="button"
                                onClick={() => setShowWorkspaceExports((v) => !v)}
                                className="w-full px-2 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-300 flex items-center justify-between"
                              >
                                <span className="flex items-center gap-1">
                                  <Cloud size={10} className="text-[#BCE5F8]" />
                                  <span>Workspace Export &amp; Keep</span>
                                </span>
                                <span className="text-[#BCE5F8]">{showWorkspaceExports ? "Hide" : "Open"}</span>
                              </button>

                              {showWorkspaceExports && (
                                <div className="p-1.5 rounded bg-[#111316] border border-[#292C30] space-y-1.5">
                                  <div className="grid grid-cols-2 gap-1">
                                    <button
                                      type="button"
                                      disabled={exportingWorkspaceTarget !== null || activePlaylist.items.length === 0}
                                      onClick={() => void handleWorkspaceExport("docs")}
                                      className="px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center gap-1 disabled:opacity-40"
                                    >
                                      <FileText size={10} className="text-sky-300" />
                                      <span>{exportingWorkspaceTarget === "docs" ? "Saving..." : "Docs Guide"}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={exportingWorkspaceTarget !== null || activePlaylist.items.length === 0}
                                      onClick={() => void handleWorkspaceExport("slides")}
                                      className="px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center gap-1 disabled:opacity-40"
                                    >
                                      <Presentation size={10} className="text-amber-300" />
                                      <span>{exportingWorkspaceTarget === "slides" ? "Saving..." : "Slides Deck"}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={exportingWorkspaceTarget !== null || activePlaylist.items.length === 0}
                                      onClick={() => void handleWorkspaceExport("forms")}
                                      className="px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center gap-1 disabled:opacity-40"
                                    >
                                      <ClipboardCheck size={10} className="text-violet-300" />
                                      <span>{exportingWorkspaceTarget === "forms" ? "Building..." : "Forms Quiz"}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={exportingWorkspaceTarget !== null || activePlaylist.items.length === 0}
                                      onClick={() => void handleWorkspaceExport("sheets")}
                                      className="px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center gap-1 disabled:opacity-40"
                                    >
                                      <Table size={10} className="text-emerald-300" />
                                      <span>{exportingWorkspaceTarget === "sheets" ? "Saving..." : "Sheets Log"}</span>
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={exportingWorkspaceTarget !== null}
                                    onClick={() => void handleProbeKeep()}
                                    className="w-full px-1.5 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-300 flex items-center justify-center gap-1 disabled:opacity-40"
                                  >
                                    <StickyNote size={10} className="text-yellow-300" />
                                    <span>{exportingWorkspaceTarget === "keep" ? "Probing Keep..." : "Check Keep API / Notes Sync"}</span>
                                  </button>
                                  {lastExportLink && getSafeExternalHttpsUrl(lastExportLink.url) && (
                                    <a
                                      href={getSafeExternalHttpsUrl(lastExportLink.url)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block px-2 py-1 rounded bg-[#1E252D] border border-[#BCE5F8]/40 text-[10px] text-[#BCE5F8] hover:underline flex items-center justify-between"
                                    >
                                      <span className="truncate">{lastExportLink.label}</span>
                                      <ExternalLink size={10} />
                                    </a>
                                  )}
                                  {keepStatusText && (
                                    <div className="text-[10px] text-slate-400 leading-snug">
                                      {keepStatusText}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Ordered Videos List */}
                      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                        {!activePlaylist || activePlaylist.items.length === 0 ? (
                          <div className="text-center py-8 px-3 text-xs text-slate-400">
                            <p className="mb-2">This playlist has no videos yet.</p>
                            <button
                              type="button"
                              onClick={() => setSidebarTab("generator")}
                              className="px-3 py-1.5 rounded bg-[#202327] hover:bg-[#292C30] text-[#BCE5F8] text-xs"
                            >
                              Open Playlist Generator
                            </button>
                          </div>
                        ) : (
                          activePlaylist.items.map((item, idx) => {
                            const isSelected = activeItem?.id === item.id;
                            return (
                              <div
                                key={item.id}
                                className={`group rounded-lg border p-2 transition-colors ${
                                  isSelected
                                    ? "bg-[#1E252D] border-[#7DD3FC]/50"
                                    : "bg-[#17191C] border-[#292C30] hover:border-slate-600"
                                }`}
                              >
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void selectPlaylistItem(item)}
                                    className="relative w-20 h-12 rounded overflow-hidden bg-black shrink-0 border border-[#292C30]"
                                  >
                                    {item.thumbnailUrl ? (
                                      <img
                                        src={item.thumbnailUrl}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-slate-500">
                                        <Play size={14} />
                                      </div>
                                    )}
                                    <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/85 text-[10px] text-white tabular-nums">
                                      {formatSeconds(item.durationSeconds)}
                                    </span>
                                  </button>

                                  <div className="flex-1 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => void selectPlaylistItem(item)}
                                      className="text-left w-full"
                                    >
                                      <div className="text-[11px] font-medium text-slate-100 line-clamp-2 leading-snug">
                                        {idx + 1}. {item.title}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                        {item.channelTitle}
                                        {!item.embeddable && " · Open in YT"}
                                      </div>
                                    </button>
                                  </div>
                                </div>

                                <div className="mt-1.5 pt-1.5 border-t border-[#292C30]/60 flex items-center justify-between text-[10px]">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleCompleted(item)}
                                    className={`inline-flex items-center gap-1 ${
                                      item.completed ? "text-emerald-300" : "text-slate-400 hover:text-slate-200"
                                    }`}
                                  >
                                    {item.completed ? <CheckCircle2 size={11} /> : <Circle size={11} />}
                                    <span>{item.completed ? "Done" : "Mark done"}</span>
                                  </button>

                                  <div className="flex items-center gap-1">
                                    {(["helpful", "too_easy", "too_hard"] as const).map((fb) => (
                                      <button
                                        key={fb}
                                        type="button"
                                        onClick={() => void handleItemFeedback(item, fb)}
                                        className={`px-1 py-0.2 rounded text-[9px] border ${
                                          item.feedback === fb
                                            ? "bg-[#BCE5F8]/20 border-[#BCE5F8]/50 text-[#BCE5F8]"
                                            : "border-transparent text-slate-500 hover:text-slate-300"
                                        }`}
                                        title={`Mark difficulty: ${fb.replace("_", " ")}`}
                                      >
                                        {fb === "helpful" ? "Helpful" : fb === "too_easy" ? "Easy" : "Hard"}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={() => void handleMoveItem(idx, -1)}
                                      className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30"
                                      title="Move up"
                                      aria-label="Move video up"
                                    >
                                      <ArrowUp size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === activePlaylist.items.length - 1}
                                      onClick={() => void handleMoveItem(idx, 1)}
                                      className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30"
                                      title="Move down"
                                      aria-label="Move video down"
                                    >
                                      <ArrowDown size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleRemoveItem(item.id)}
                                      className="p-1 rounded text-slate-400 hover:text-rose-300"
                                      title="Remove video"
                                      aria-label="Remove video"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  {sidebarTab === "search" && (
                    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-3 gap-3">
                      {/* Manual Search (Zero AI Tokens) */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-slate-100">Manual Video Search (Zero AI Tokens)</div>
                        <div className="relative">
                          <Search size={12} className="absolute left-2.5 top-2.5 text-slate-400" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search topic or paste YouTube URL..."
                            className="w-full bg-[#111316] text-xs text-slate-100 rounded-md pl-7 pr-2.5 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC]"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            aria-label="Filter duration"
                            value={searchDuration}
                            onChange={(e) => setSearchDuration(e.target.value as any)}
                            className="bg-[#111316] text-[11px] text-slate-200 rounded px-2 py-1 border border-[#292C30]"
                          >
                            <option value="any">Any Length</option>
                            <option value="short">Short (&lt;4m)</option>
                            <option value="medium">Medium (4-20m)</option>
                            <option value="long">Long (&gt;20m)</option>
                          </select>
                          <select
                            aria-label="Sort results"
                            value={searchOrder}
                            onChange={(e) => setSearchOrder(e.target.value as any)}
                            className="bg-[#111316] text-[11px] text-slate-200 rounded px-2 py-1 border border-[#292C30]"
                          >
                            <option value="relevance">Relevance</option>
                            <option value="viewCount">Most Viewed</option>
                            <option value="rating">Top Rated</option>
                            <option value="date">Newest</option>
                          </select>
                        </div>
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={searchEmbeddableOnly}
                            onChange={(e) => setSearchEmbeddableOnly(e.target.checked)}
                          />
                          <span>Embeddable videos only</span>
                        </label>

                        {isSearching && (
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 py-1">
                            <RefreshCw size={11} className="animate-spin" />
                            <span>Querying YouTube Data API v3...</span>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {searchResults.map((vid) => (
                            <div
                              key={vid.videoId}
                              className="p-2 rounded-lg bg-[#17191C] border border-[#292C30] flex gap-2 items-center"
                            >
                              {vid.thumbnailUrl && (
                                <img
                                  src={vid.thumbnailUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-16 h-10 object-cover rounded shrink-0 bg-black"
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                <div className="text-[11px] font-medium text-slate-100 line-clamp-2 leading-tight">
                                  {vid.title}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate tabular-nums">
                                  {vid.channelTitle} · {formatSeconds(vid.durationSeconds)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleAddVideoToActive(vid)}
                                className="px-2 py-1 rounded bg-[#BCE5F8] text-[#111316] text-[11px] font-medium shrink-0"
                              >
                                Add
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Import Existing YouTube Playlist */}
                      <div className="pt-2 border-t border-[#292C30] space-y-2">
                        <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                          <Download size={12} className="text-[#BCE5F8]" />
                          <span>Import YouTube Playlist</span>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={importInput}
                            onChange={(e) => setImportInput(e.target.value)}
                            placeholder="Paste playlist URL or PL... ID"
                            className="flex-1 bg-[#111316] text-xs text-slate-100 rounded-md px-2 py-1.5 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC]"
                          />
                          <button
                            type="button"
                            disabled={isImporting || !importInput.trim()}
                            onClick={() => void handleImportPlaylist(importInput)}
                            className="px-2.5 py-1.5 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-xs text-[#BCE5F8] disabled:opacity-40"
                          >
                            {isImporting ? "..." : "Import"}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleLoadAccountPlaylists}
                          disabled={loadingAccountPlaylists}
                          className="w-full py-1.5 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[11px] text-slate-200"
                        >
                          {loadingAccountPlaylists
                            ? "Loading Your YouTube Playlists..."
                            : "Load My YouTube Account Playlists"}
                        </button>

                        {accountPlaylists.length > 0 && (
                          <div className="space-y-1">
                            {accountPlaylists.map((ap) => (
                              <div
                                key={ap.playlistId}
                                className="p-1.5 rounded bg-[#17191C] border border-[#292C30] flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-[11px] text-slate-100 truncate">{ap.title}</div>
                                  <div className="text-[10px] text-slate-400 tabular-nums">
                                    {ap.itemCount} videos · {ap.privacyStatus || "private"}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleImportPlaylist(ap.playlistId)}
                                  className="px-2 py-1 rounded bg-[#202327] hover:bg-[#292C30] text-[11px] text-[#BCE5F8] shrink-0"
                                >
                                  Import
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {sidebarTab === "tasks" && (
                    <YouTubeTasksTab
                      activePlaylist={activePlaylist}
                      activeItem={activeItem}
                      activeCourseId={activeCourseId}
                      googleSignedIn={googleSignedIn}
                      onBanner={showBanner}
                    />
                  )}

                  {sidebarTab === "notes" && (
                    <YouTubeNotesTab
                      activePlaylist={activePlaylist}
                      activeItem={activeItem}
                      activeCourseId={activeCourseId}
                      googleSignedIn={googleSignedIn}
                      getCurrentSeconds={getCurrentPlaybackSeconds}
                      onSeek={handleSeek}
                      onBanner={showBanner}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Resize Handle */}
        {!isMinimized && !isExpanded && (
          <div
            onMouseDown={handleResizeMouseDown}
            className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-500 hover:text-[#BCE5F8]"
            title="Resize window"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </div>
    </>
  );
}
