import React, { useState, useCallback, useEffect, useMemo } from "react";
import DOMPurify from "dompurify";
import { X, AlertTriangle } from "lucide-react";
import {
  ToolType,
  ShapeType,
  Viewport,
  BoardElement,
  ViewMode,
  BrushType,
  BooleanOperation,
  EditorRailMode,
  ExportOptions,
  SelectionMode,
  ArrowHeadStyle,
  StickyStyle,
  StickySizePreset,
  FontFamilyPreset,
  LineStyle,
} from "./types";
import { useRealtimeBoard } from "./hooks/useRealtimeBoard";
import { Canvas } from "./components/Canvas";
import { Toolbar } from "./components/Toolbar";
import { Header } from "./components/Header";
import { PropertyBar } from "./components/PropertyBar";
import { Minimap } from "./components/Minimap";
import { TemplatesModal } from "./components/TemplatesModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { HtmlUploadModal } from "./components/HtmlUploadModal";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { CommentsDrawer } from "./components/CommentsDrawer";
import { AiAssistantModal } from "./components/AiAssistantModal";
import { PresentationBar } from "./components/PresentationBar";
import { DrawingToolbar } from "./components/DrawingToolbar";
import { VectorToolbar } from "./components/VectorToolbar";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { StatusBar } from "./components/StatusBar";
import { PageThumbnailStrip } from "./components/pages/PageThumbnailStrip";
import { PageOverviewModal } from "./components/pages/PageOverviewModal";
import {
  DEFAULT_PAGE_ID,
  createPageId,
  duplicatePageElements,
  filterElementsForPage,
  getBoardPages,
  isPageMetaElement,
  nextDefaultPageName,
  reorderPagesList,
  sanitizePageName,
} from "./utils/boardPages";
import { BoardSearchModal } from "./components/BoardSearchModal";
import { ExportModal } from "./components/ExportModal";
import { SettingsModal, SettingsTab } from "./components/SettingsModal";
import { EducationSettingsHost } from "./components/settings/EducationSettingsHost";
import { WallpaperPickerModal } from "./components/WallpaperControls";
import { GoogleConfirmModal } from "./components/GoogleConfirmModal";
import { AccountLoginPanel } from "./components/AccountLoginPanel";
import { StickyNotesPanel, STICKY_WINDOW_ID } from "./components/StickyNotesPanel";
import { SlateNotesLibraryPanel } from "./components/SlateNotesLibraryPanel";
import { LessonNotebookPanel } from "./components/LessonNotebookPanel";
import { buildSlateDocumentElements, SlateInsertRequest } from "./services/slateLibrary/insertSlateDocuments";
import { SlateDocumentReference } from "./types";
import { getFoundryEducationBridge } from "./lib/foundryEducationRuntime";
import { foundryKnowledgeBridge } from "./services/knowledge/FoundryKnowledgeBridge";
import { YouTubeLearningStudio } from "./components/YouTubeLearningStudio";
import { FloatingAppsHost } from "./components/apps/FloatingAppsHost";
import { canonicalAppsCoordinator, isCanonicalFloatingAppId } from "./services/apps/CanonicalAppsCoordinator";
import { AIApprovalModal } from "./components/AIApprovalModal";
import { googleOAuthManager, GoogleAccountState } from "./services/google/GoogleOAuthManager";
import { mountEducationController } from "./services/educationController";
import { mountResearchController } from "./services/researchController";
import { studioManager } from "./services/studios/StudioManager";
import { educationControllerAdapter } from "./services/educationControllerAdapter";
import { windowManager } from "./services/WindowManager";
import { communicationBridge } from "./services/CommunicationBridge";
import { sharedContextManager } from "./services/SharedContextManager";
import { diagnosticsManager } from "./services/DiagnosticsManager";
import { settingsManager } from "./services/SettingsManager";
import { saveStateManager } from "./services/SaveStateManager";
import { eventBus, FOUNDRY_EVENTS } from "./services/EventBus";
import { foundryAIService } from "./services/ai/FoundryAIService";
import { aiContextManager } from "./services/ai/AIContextManager";
import { aiToolRegistry } from "./services/ai/AIToolRegistry";
import { canvasIntelligenceService } from "./services/canvas/CanvasIntelligenceService";
import { sharedDatabaseClient } from "./services/data/SharedDatabaseClient";
import { applicationObjectManager } from "./services/canvas/ApplicationObjectManager";
import { FOUNDRY_Z_LAYERS, THEME } from "./theme";
import { computeSelectionBounds, generateId } from "./utils/canvasMath";
import { sanitizeViewport, viewportStorageKey } from "./utils/displaySizes";
import { StudentHubPanel, readStudentHubHash } from "./components/studentHub/StudentHubPanel";
import {
  convertFreehandToVectorPath,
  shapeToVectorNodes,
  performBooleanPathOperation,
  rasterizeElementsToDataUrl,
} from "./utils/vectorMath";

const GUEST_ACCESS_PREFERENCE_KEY = "foundry.guest-access.v1";

// Settings Consolidation Phase 5 — system SettingsModal tab -> education
// settings page map. localStorage "foundry.settingsModal"="legacy" keeps the
// old modal reachable for one release.
const LEGACY_SETTINGS_MODAL_KEY = "foundry.settingsModal";
const SETTINGS_TAB_TO_EDU_PAGE: Record<string, string> = {
  general: "display",
  ollama: "ai",
  knowledge: "knowledge",
  google: "apis",
  academic: "academic",
  privacy: "privacy",
  canvas: "canvas",
  window: "windows",
  save: "save",
  applications: "apps",
  bridge: "diagnostics",
  permissions: "permissions",
  storage: "privacy",
  data: "privacy",
  diagnostics: "diagnostics",
};

function useLegacySettingsModal(): boolean {
  try {
    return window.localStorage.getItem(LEGACY_SETTINGS_MODAL_KEY) === "legacy";
  } catch {
    return false;
  }
}

/** UI-STD-001: bounding rect of the main toolbar rail (#main-canvas-toolbar),
 *  used by the System Console for magnetic docking beside the toolbar. */
function getMainToolbarRect(): { left: number; right: number; top: number; bottom: number } | null {
  if (typeof document === "undefined") return null;
  const el = document.getElementById("main-canvas-toolbar");
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
}

function hasGuestAccessPreference(): boolean {
  try {
    return window.localStorage.getItem(GUEST_ACCESS_PREFERENCE_KEY) === "true";
  } catch {
    return false;
  }
}

export default function App() {
  const {
    boardId,
    boardTitle,
    setBoardTitle,
    boardsList,
    isLoadingBoards,
    refreshBoards,
    switchBoard,
    createBoard,
    deleteBoard,
    duplicateBoard,
    elements: allBoardElements,
    activeUsers,
    currentUser,
    connectionStatus,
    saveStatus,
    lastSavedAt,
    saveErrors,
    pendingSaveCount,
    lastSaveError,
    boardRevision,
    recoveryDrafts,
    refreshRecoveryDrafts,
    saveNow,
    createCheckpoint,
    createElement,
    updateElement,
    batchUpdateElements,
    deleteElements,
    replaceBoard,
    setHistoryPage,
    savePageMeta,
    duplicatePageState,
    deletePageState,
    sendCursor,
    undo,
    redo,
    canUndo,
    canRedo,
    activityHistory,
    conflictNotice,
    clearConflictNotice,
    executeOperation,
    recordCustomOperation,
    peerLaserPoints,
    activeReactions,
    syncedSlideIndex,
    sendLaserPoint,
    sendReactionBurst,
    sendPresentationSlide,
  } = useRealtimeBoard();

  // UI-08: Board Pages derived from existing board storage (legacy boards synthesize Page 1).
  const boardPages = useMemo(() => getBoardPages(allBoardElements), [allBoardElements]);
  const hasExplicitPageMeta = useMemo(() => allBoardElements.some(isPageMetaElement), [allBoardElements]);
  const legacyPageId = boardPages[0]?.id || DEFAULT_PAGE_ID;
  const [activePageId, setActivePageId] = useState<string>(DEFAULT_PAGE_ID);
  const [isPageStripOpen, setIsPageStripOpen] = useState(false);
  const [isPageOverviewOpen, setIsPageOverviewOpen] = useState(false);
  const pageViewportsRef = React.useRef<Map<string, Viewport>>(new Map());
  const boardPagesRef = React.useRef(boardPages);
  boardPagesRef.current = boardPages;

  const resolvedActivePageId = useMemo(
    () => (boardPages.some((p) => p.id === activePageId) ? activePageId : legacyPageId),
    [boardPages, activePageId, legacyPageId]
  );
  const currentPageIndex = useMemo(
    () => Math.max(0, boardPages.findIndex((p) => p.id === resolvedActivePageId)),
    [boardPages, resolvedActivePageId]
  );

  // Scoped elements for the active page (never contains hidden page-meta records).
  const elements = useMemo(
    () => filterElementsForPage(allBoardElements, resolvedActivePageId, legacyPageId),
    [allBoardElements, resolvedActivePageId, legacyPageId]
  );

  const pagesWithElements = useMemo(
    () =>
      boardPages.map((page) => ({
        page,
        elements: filterElementsForPage(allBoardElements, page.id, legacyPageId),
      })),
    [boardPages, allBoardElements, legacyPageId]
  );

  // Keep per-page undo/redo stacks and new-element tagging aligned with the active page.
  useEffect(() => {
    if (urlPageAwaitingLoad()) return;
    setHistoryPage(resolvedActivePageId);
    if (resolvedActivePageId !== activePageId) {
      setActivePageId(resolvedActivePageId);
    }
  }, [resolvedActivePageId, activePageId, setHistoryPage]);

  // Seed local viewport cache from persisted page metadata when boards/pages load.
  useEffect(() => {
    boardPages.forEach((p) => {
      if (p.viewport && !pageViewportsRef.current.has(p.id)) {
        pageViewportsRef.current.set(p.id, p.viewport);
      }
    });
  }, [boardPages]);

  // Reset/restore active page when switching boards.
  // Phase 9F: a page named at startup (?page= or the saved page) is applied once the board's pages are known.
  // Until then the default page is only a placeholder, so page-dependent effects wait for the board to load.
  const pendingStartPageRef = React.useRef<string | null>(null);
  const urlPageConsumedRef = React.useRef(false);
  const urlPageAwaitingLoad = (): boolean => {
    const pending = pendingStartPageRef.current;
    if (pending === null) return false;
    if (boardPages.some((p) => p.id === pending)) {
      pendingStartPageRef.current = null;
      return false;
    }
    if (allBoardElements.length === 0) return true;
    // Loaded, and the named page does not exist: fall back to the first page.
    pendingStartPageRef.current = null;
    return false;
  };
  useEffect(() => {
    if (!boardId) return;
    pageViewportsRef.current.clear();
    let restored = DEFAULT_PAGE_ID;
    try {
      const saved = sessionStorage.getItem(`foundry.activePage.${boardId}`);
      if (saved && saved.trim()) restored = saved.trim();
    } catch {}
    if (!urlPageConsumedRef.current) {
      urlPageConsumedRef.current = true;
      try {
        const urlPage = new URLSearchParams(window.location.search).get("page");
        if (urlPage && urlPage.trim()) restored = urlPage.trim();
      } catch {}
    }
    pendingStartPageRef.current = restored === DEFAULT_PAGE_ID ? null : restored;
    setActivePageId(restored);
    setHistoryPage(restored);
  }, [boardId, setHistoryPage]);

  // Persist active page selection per tab session for seamless reload recovery.
  useEffect(() => {
    if (!boardId || !resolvedActivePageId) return;
    if (urlPageAwaitingLoad()) return;
    try {
      sessionStorage.setItem(`foundry.activePage.${boardId}`, resolvedActivePageId);
    } catch {}
  }, [boardId, resolvedActivePageId]);

  // Phase 9F: keep ?page= in the URL in step with the active page, so the address can be shared. The first page keeps a clean URL.
  useEffect(() => {
    if (!boardId || boardPages.length === 0 || !resolvedActivePageId) return;
    if (urlPageAwaitingLoad()) return;
    try {
      const url = new URL(window.location.href);
      if (resolvedActivePageId === boardPages[0]?.id) url.searchParams.delete("page");
      else url.searchParams.set("page", resolvedActivePageId);
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
    } catch {}
  }, [boardId, boardPages, resolvedActivePageId]);

  // Navigation & Viewport camera
  const [viewport, setViewport] = useState<Viewport>({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    zoom: 1.0,
  });

  // UI-STD-001 Phase 7 — per-board viewport (zoom/pan) persistence.
  // Restores the saved viewport when loading a board (gate: Restore viewport
  // setting); invalid/corrupted saved entries are discarded by sanitizeViewport.
  useEffect(() => {
    if (!boardId) return;
    const settings = settingsManager.getSettings();
    if (!settings.windowManagement.restoreViewport) return;
    try {
      const raw = localStorage.getItem(viewportStorageKey(boardId));
      const saved = sanitizeViewport(raw ? JSON.parse(raw) : null);
      if (saved) setViewport(saved);
    } catch {
      /* corrupted entry: keep the current viewport */
    }
  }, [boardId]);

  // Debounced save so panning/zooming never writes on every pointer event.
  useEffect(() => {
    if (!boardId) return;
    const handle = setTimeout(() => {
      try {
        localStorage.setItem(viewportStorageKey(boardId), JSON.stringify(viewport));
      } catch {
        /* storage unavailable */
      }
    }, 400);
    return () => clearTimeout(handle);
  }, [boardId, viewport]);

  // UI-STD-001 Phase 8 — session metadata reuses the existing board/viewport
  // and WindowManager/controller persistence; no second layout store.
  useEffect(() => {
    if (!boardId) return;
    if (settingsManager.getSettings().saveRecovery.restoreLastSession) {
      saveStateManager.saveSession(boardId, viewport);
    }
  }, [boardId, viewport]);

  // Keep per-page viewport memory updated (and persist into page-meta once multi-page metadata exists).
  const latestViewportRef = React.useRef<Viewport>(viewport);
  latestViewportRef.current = viewport;
  useEffect(() => {
    if (!resolvedActivePageId) return;
    pageViewportsRef.current.set(resolvedActivePageId, viewport);
    if (!hasExplicitPageMeta) return;
    const handle = setTimeout(() => {
      const currentPages = boardPagesRef.current;
      const target = currentPages.find((p) => p.id === resolvedActivePageId);
      if (!target) return;
      const prevV = target.viewport;
      if (
        prevV &&
        Math.abs(prevV.x - viewport.x) < 2 &&
        Math.abs(prevV.y - viewport.y) < 2 &&
        Math.abs(prevV.zoom - viewport.zoom) < 0.005
      ) {
        return;
      }
      const nextPages = currentPages.map((p) =>
        p.id === resolvedActivePageId
          ? { ...p, viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom } }
          : p
      );
      savePageMeta(nextPages);
    }, 900);
    return () => clearTimeout(handle);
  }, [viewport, resolvedActivePageId, hasExplicitPageMeta, savePageMeta]);

  // Restore saved viewport when reopening a multi-page board.
  const restoredPageViewportForRef = React.useRef<string>("");
  useEffect(() => {
    const key = `${boardId}:${resolvedActivePageId}`;
    if (!hasExplicitPageMeta || restoredPageViewportForRef.current === key) return;
    const targetPage = boardPages.find((p) => p.id === resolvedActivePageId);
    if (targetPage?.viewport) {
      setViewport(targetPage.viewport);
      pageViewportsRef.current.set(resolvedActivePageId, targetPage.viewport);
      restoredPageViewportForRef.current = key;
    }
  }, [boardId, resolvedActivePageId, hasExplicitPageMeta, boardPages]);

  // Tools & Selection
  const [activeTool, setActiveTool] = useState<ToolType>("select");
  const [railMode, setRailMode] = useState<EditorRailMode>("select");
  const [selectionMode, setSelectionMode] = useState<SelectionMode>("single");
  const [selectedShapeType, setSelectedShapeType] = useState<ShapeType>("rounded-rect");
  const [selectedStickyColor, setSelectedStickyColor] = useState<string>("#fef08a");
  const [selectedStickySize, setSelectedStickySize] = useState<StickySizePreset>("standard");
  const [selectedStickyStyle, setSelectedStickyStyle] = useState<StickyStyle>("classic");
  const [selectedConnectorLineStyle, setSelectedConnectorLineStyle] = useState<LineStyle>("curved");
  const [selectedConnectorStrokeStyle, setSelectedConnectorStrokeStyle] = useState<"solid" | "dashed" | "dotted">("solid");
  const [selectedConnectorStrokeWidth, setSelectedConnectorStrokeWidth] = useState<number>(2);
  const [selectedConnectorArrowStart, setSelectedConnectorArrowStart] = useState<boolean>(false);
  const [selectedConnectorArrowEnd, setSelectedConnectorArrowEnd] = useState<boolean>(true);
  const [selectedConnectorArrowHead, setSelectedConnectorArrowHead] = useState<ArrowHeadStyle>("triangle");
  const [selectedConnectorColor, setSelectedConnectorColor] = useState<string>("#64748b");
  const [selectedTextRole, setSelectedTextRole] = useState<"body" | "heading">("body");
  const [selectedTextFontFamily, setSelectedTextFontFamily] = useState<FontFamilyPreset>("sans");
  const [selectedTextFontSize, setSelectedTextFontSize] = useState<number>(16);
  const [selectedTextBold, setSelectedTextBold] = useState<boolean>(false);
  const [selectedTextItalic, setSelectedTextItalic] = useState<boolean>(false);
  const [selectedTextUnderline, setSelectedTextUnderline] = useState<boolean>(false);
  const [selectedTextAlign, setSelectedTextAlign] = useState<"left" | "center" | "right">("left");
  const [selectedTextColor, setSelectedTextColor] = useState<string | undefined>(undefined);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedElements = elements.filter((el) => selectedIds.includes(el.id));
  const [editingId, setEditingId] = useState<string | null>(null);

  // Dual-mode Toolbar Visibility
  const [showDrawingToolbar, setShowDrawingToolbar] = useState(false);
  // Student Hub route: null when closed. Restored from a #student-hub deep link.
  const [studentHubRoute, setStudentHubRoute] = useState<ReturnType<typeof readStudentHubHash>>(() =>
    typeof window !== "undefined" ? readStudentHubHash(window.location.hash) : null,
  );
  useEffect(() => {
    const onHashChange = () => {
      const route = readStudentHubHash(window.location.hash);
      if (route) setStudentHubRoute(route);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const [showVectorToolbar, setShowVectorToolbar] = useState(false);

  // Drawing Mode Settings
  const [brush, setBrush] = useState<BrushType>("pen");
  const [brushSize, setBrushSize] = useState<number>(4);
  const [brushOpacity, setBrushOpacity] = useState<number>(1);
  const [brushSmooth, setBrushSmooth] = useState<number>(2.0);
  const [brushColor, setBrushColor] = useState<string>(() => {
    try {
      const appMode = settingsManager.getSettings().appearance.themeMode;
      if (appMode === "light") return "#0f172a";
      if (appMode === "system" && typeof window !== "undefined") {
        return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "#f8fafc" : "#0f172a";
      }
      const saved = localStorage.getItem("whiteboard_dark_mode");
      if (saved === "false") return "#0f172a";
    } catch {}
    return "#f8fafc";
  });
  const [brushPressure, setBrushPressure] = useState<boolean>(true);
  const [brushStabilize, setBrushStabilize] = useState<boolean>(true);

  // Vector Mode Settings
  const [vectorFillColor, setVectorFillColor] = useState<string | null>(null);
  const [vectorStrokeColor, setVectorStrokeColor] = useState<string>(() => {
    try {
      const appMode = settingsManager.getSettings().appearance.themeMode;
      if (appMode === "light") return "#0f172a";
      if (appMode === "system" && typeof window !== "undefined") {
        return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "#f8fafc" : "#0f172a";
      }
      const saved = localStorage.getItem("whiteboard_dark_mode");
      if (saved === "false") return "#0f172a";
    } catch {}
    return "#f8fafc";
  });
  const [vectorStrokeWidth, setVectorStrokeWidth] = useState<number>(2);
  const [vectorStrokeCap, setVectorStrokeCap] = useState<"round" | "butt" | "square">("round");
  const [vectorStrokeJoin, setVectorStrokeJoin] = useState<"round" | "miter" | "bevel">("round");

  // UI-06: Dual-target live selection helper (updates tool default + matching selected elements)
  const applyToSelectedTypes = useCallback(
    (types: BoardElement["type"][], updater: (el: BoardElement) => BoardElement) => {
      const matches = selectedElements.filter((el) => types.includes(el.type) && !el.locked);
      if (matches.length > 0) {
        batchUpdateElements(matches.map(updater), true);
      }
    },
    [selectedElements, batchUpdateElements]
  );

  const handleSelectShapeType = useCallback((shape: ShapeType) => {
    setSelectedShapeType(shape);
    applyToSelectedTypes(["shape"], (el) => ({ ...el, shapeType: shape }));
  }, [applyToSelectedTypes]);

  const handleSelectStickyColor = useCallback((color: string) => {
    setSelectedStickyColor(color);
    applyToSelectedTypes(["sticky"], (el) => ({ ...el, color, backgroundColor: color }));
  }, [applyToSelectedTypes]);

  const handleSelectStickySize = useCallback((size: StickySizePreset) => {
    setSelectedStickySize(size);
    const dims =
      size === "compact"
        ? { width: 140, height: 140 }
        : size === "wide"
        ? { width: 260, height: 180 }
        : { width: 180, height: 180 };
    applyToSelectedTypes(["sticky"], (el) => ({ ...el, width: dims.width, height: dims.height }));
  }, [applyToSelectedTypes]);

  const handleSelectStickyStyle = useCallback((style: StickyStyle) => {
    setSelectedStickyStyle(style);
    applyToSelectedTypes(["sticky"], (el) => ({ ...el, stickyStyle: style }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorLineStyle = useCallback((lineStyle: LineStyle) => {
    setSelectedConnectorLineStyle(lineStyle);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, lineStyle }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorStrokeStyle = useCallback((strokeStyle: "solid" | "dashed" | "dotted") => {
    setSelectedConnectorStrokeStyle(strokeStyle);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, strokeStyle }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorStrokeWidth = useCallback((strokeWidth: number) => {
    setSelectedConnectorStrokeWidth(strokeWidth);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, strokeWidth }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorArrowStart = useCallback((arrowStart: boolean) => {
    setSelectedConnectorArrowStart(arrowStart);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, arrowStart }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorArrowEnd = useCallback((arrowEnd: boolean) => {
    setSelectedConnectorArrowEnd(arrowEnd);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, arrowEnd }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorArrowHead = useCallback((arrowHeadStyle: ArrowHeadStyle) => {
    setSelectedConnectorArrowHead(arrowHeadStyle);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, arrowHeadStyle }));
  }, [applyToSelectedTypes]);

  const handleSelectConnectorColor = useCallback((strokeColor: string) => {
    setSelectedConnectorColor(strokeColor);
    applyToSelectedTypes(["connector"], (el) => ({ ...el, strokeColor }));
  }, [applyToSelectedTypes]);

  const handleSelectTextRole = useCallback((textRole: "body" | "heading") => {
    setSelectedTextRole(textRole);
    applyToSelectedTypes(["text"], (el) => ({ ...el, textRole }));
  }, [applyToSelectedTypes]);

  const handleSelectTextFontFamily = useCallback((fontFamily: FontFamilyPreset) => {
    setSelectedTextFontFamily(fontFamily);
    applyToSelectedTypes(["text"], (el) => ({ ...el, fontFamily }));
  }, [applyToSelectedTypes]);

  const handleSelectTextFontSize = useCallback((fontSize: number) => {
    setSelectedTextFontSize(fontSize);
    applyToSelectedTypes(["text"], (el) => ({ ...el, fontSize }));
  }, [applyToSelectedTypes]);

  const handleSelectTextBold = useCallback((bold: boolean) => {
    setSelectedTextBold(bold);
    applyToSelectedTypes(["text"], (el) => ({ ...el, fontWeight: bold ? "bold" : "normal" }));
  }, [applyToSelectedTypes]);

  const handleSelectTextItalic = useCallback((italic: boolean) => {
    setSelectedTextItalic(italic);
    applyToSelectedTypes(["text"], (el) => ({ ...el, fontStyle: italic ? "italic" : "normal" }));
  }, [applyToSelectedTypes]);

  const handleSelectTextUnderline = useCallback((underline: boolean) => {
    setSelectedTextUnderline(underline);
    applyToSelectedTypes(["text"], (el) => ({ ...el, textDecoration: underline ? "underline" : "none" }));
  }, [applyToSelectedTypes]);

  const handleSelectTextAlign = useCallback((textAlign: "left" | "center" | "right") => {
    setSelectedTextAlign(textAlign);
    applyToSelectedTypes(["text"], (el) => ({ ...el, textAlign }));
  }, [applyToSelectedTypes]);

  const handleSelectTextColor = useCallback((color: string) => {
    setSelectedTextColor(color);
    applyToSelectedTypes(["text"], (el) => ({ ...el, color }));
  }, [applyToSelectedTypes]);

  const handleSelectBrushSize = useCallback((size: number) => {
    setBrushSize(size);
    applyToSelectedTypes(["freehand", "draw"], (el) => ({ ...el, strokeWidth: size }));
  }, [applyToSelectedTypes]);

  const handleSelectBrushOpacity = useCallback((opacity: number) => {
    setBrushOpacity(opacity);
    applyToSelectedTypes(["freehand", "draw"], (el) => ({ ...el, opacity }));
  }, [applyToSelectedTypes]);

  const handleSelectBrushColor = useCallback((color: string) => {
    setBrushColor(color);
    applyToSelectedTypes(["freehand", "draw"], (el) => ({ ...el, strokeColor: color, color }));
  }, [applyToSelectedTypes]);

  const handleSelectVectorFillColor = useCallback((fill: string | null) => {
    setVectorFillColor(fill);
    applyToSelectedTypes(["vectorPath"], (el) => ({
      ...el,
      fillColor: fill || undefined,
      vectorStyle: {
        stroke: el.vectorStyle?.stroke || el.strokeColor || vectorStrokeColor,
        strokeWidth: el.vectorStyle?.strokeWidth || el.strokeWidth || vectorStrokeWidth,
        strokeCap: el.vectorStyle?.strokeCap || vectorStrokeCap,
        strokeJoin: el.vectorStyle?.strokeJoin || vectorStrokeJoin,
        opacity: el.vectorStyle?.opacity ?? 1,
        fill,
      },
    }));
  }, [applyToSelectedTypes, vectorStrokeColor, vectorStrokeWidth, vectorStrokeCap, vectorStrokeJoin]);

  const handleSelectVectorStrokeColor = useCallback((stroke: string) => {
    setVectorStrokeColor(stroke);
    applyToSelectedTypes(["vectorPath"], (el) => ({
      ...el,
      strokeColor: stroke,
      vectorStyle: {
        fill: el.vectorStyle?.fill ?? null,
        strokeWidth: el.vectorStyle?.strokeWidth || el.strokeWidth || vectorStrokeWidth,
        strokeCap: el.vectorStyle?.strokeCap || vectorStrokeCap,
        strokeJoin: el.vectorStyle?.strokeJoin || vectorStrokeJoin,
        opacity: el.vectorStyle?.opacity ?? 1,
        stroke,
      },
    }));
  }, [applyToSelectedTypes, vectorStrokeWidth, vectorStrokeCap, vectorStrokeJoin]);

  const handleSelectVectorStrokeWidth = useCallback((strokeWidth: number) => {
    setVectorStrokeWidth(strokeWidth);
    applyToSelectedTypes(["vectorPath"], (el) => ({
      ...el,
      strokeWidth,
      vectorStyle: {
        fill: el.vectorStyle?.fill ?? null,
        stroke: el.vectorStyle?.stroke || el.strokeColor || vectorStrokeColor,
        strokeCap: el.vectorStyle?.strokeCap || vectorStrokeCap,
        strokeJoin: el.vectorStyle?.strokeJoin || vectorStrokeJoin,
        opacity: el.vectorStyle?.opacity ?? 1,
        strokeWidth,
      },
    }));
  }, [applyToSelectedTypes, vectorStrokeColor, vectorStrokeCap, vectorStrokeJoin]);

  const handleSelectVectorStrokeCap = useCallback((strokeCap: "round" | "butt" | "square") => {
    setVectorStrokeCap(strokeCap);
    applyToSelectedTypes(["vectorPath"], (el) => ({
      ...el,
      vectorStyle: {
        fill: el.vectorStyle?.fill ?? null,
        stroke: el.vectorStyle?.stroke || el.strokeColor || vectorStrokeColor,
        strokeWidth: el.vectorStyle?.strokeWidth || el.strokeWidth || vectorStrokeWidth,
        strokeJoin: el.vectorStyle?.strokeJoin || vectorStrokeJoin,
        opacity: el.vectorStyle?.opacity ?? 1,
        strokeCap,
      },
    }));
  }, [applyToSelectedTypes, vectorStrokeColor, vectorStrokeWidth, vectorStrokeJoin]);

  const handleSelectVectorStrokeJoin = useCallback((strokeJoin: "round" | "miter" | "bevel") => {
    setVectorStrokeJoin(strokeJoin);
    applyToSelectedTypes(["vectorPath"], (el) => ({
      ...el,
      vectorStyle: {
        fill: el.vectorStyle?.fill ?? null,
        stroke: el.vectorStyle?.stroke || el.strokeColor || vectorStrokeColor,
        strokeWidth: el.vectorStyle?.strokeWidth || el.strokeWidth || vectorStrokeWidth,
        strokeCap: el.vectorStyle?.strokeCap || vectorStrokeCap,
        opacity: el.vectorStyle?.opacity ?? 1,
        strokeJoin,
      },
    }));
  }, [applyToSelectedTypes, vectorStrokeColor, vectorStrokeWidth, vectorStrokeCap]);

  // Clean Board Mode (Zen canvas triggered by the backtick key)
  const [isCleanBoardMode, setIsCleanBoardMode] = useState<boolean>(false);

  // View Mode: "flat" | "presentation"
  const [viewMode, setViewMode] = useState<ViewMode>("flat");

  // Presentation slide state
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);

  // Modals & Drawers
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showHtmlUploadModal, setShowHtmlUploadModal] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [showAiAssistantModal, setShowAiAssistantModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showWallpaperModal, setShowWallpaperModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("general");
  const eduControllerRef = React.useRef<any>(null);
  const [isAppMenuOpen, setIsAppMenuOpen] = useState(() => window.innerWidth > 1024);
  const [googleState, setGoogleState] = useState<GoogleAccountState>(() =>
    googleOAuthManager.getState()
  );
  const [accountPanelState, setAccountPanelState] = useState<"auto" | "open" | "dismissed">(() =>
    hasGuestAccessPreference() ? "dismissed" : "auto"
  );
  const [authCheckFallback, setAuthCheckFallback] = useState(false);
  const [isPropertiesPanelOpen, setIsPropertiesPanelOpen] = useState(false);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  const [showPeerCursors, setShowPeerCursors] = useState(true);
  const [isStickyNotesOpen, setIsStickyNotesOpen] = useState(() => {
    const w = windowManager.getWindow(STICKY_WINDOW_ID);
    return Boolean(w?.visible && w?.state !== "minimized");
  });

  useEffect(() => {
    const sync = () => {
      const w = windowManager.getWindow(STICKY_WINDOW_ID);
      setIsStickyNotesOpen(Boolean(w?.visible && w?.state !== "minimized"));
    };
    sync();
    return windowManager.subscribe(sync);
  }, []);

  const handleToggleStickyNotes = () => {
    let w = windowManager.getWindow(STICKY_WINDOW_ID);
    if (!w) {
      windowManager.register({
        windowId: STICKY_WINDOW_ID,
        appId: "sticky-notes",
        title: "Sticky Notes Studio",
        displayMode: "floating",
        position: { x: Math.max(20, window.innerWidth - 440), y: 70 },
        size: { width: 396, height: 640 },
        state: "normal",
        visible: true,
        zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + 2,
        resizable: true,
        draggable: true,
      });
      windowManager.open(STICKY_WINDOW_ID);
      return;
    }
    if (w.visible && w.state !== "minimized") {
      windowManager.focus(STICKY_WINDOW_ID);
    } else {
      windowManager.open(STICKY_WINDOW_ID);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setAuthCheckFallback(true), 400);
    let wasAuthenticated = googleOAuthManager.getState().accountAuthenticated;
    const unsub = googleOAuthManager.subscribe((nextState) => {
      setGoogleState(nextState);
      if (nextState.accountAuthenticated && !wasAuthenticated) {
        setAccountPanelState("dismissed");
      } else if (!nextState.accountAuthenticated && wasAuthenticated && !hasGuestAccessPreference()) {
        setAccountPanelState("auto");
      }
      wasAuthenticated = nextState.accountAuthenticated;
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1024px)");
    const closeForCompactWorkspace = () => {
      if (media.matches) setIsAppMenuOpen(false);
    };
    closeForCompactWorkspace();
    media.addEventListener("change", closeForCompactWorkspace);
    return () => media.removeEventListener("change", closeForCompactWorkspace);
  }, []);

  const isAuthReady = googleState.authInitialized || authCheckFallback;
  const isAccountPanelOpen =
    !showSettingsModal &&
    (accountPanelState === "open" ||
      (accountPanelState === "auto" && isAuthReady && !googleState.accountAuthenticated));

  // Local student sign-in (cookie session). Shown when no Firebase account is signed in.
  const [localStudentId, setLocalStudentId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/student/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.authenticated && typeof data.studentId === "string") setLocalStudentId(data.studentId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveCurrentUser = useMemo(() => {
    if (googleState.accountAuthenticated) {
      const displayName =
        googleState.displayName ||
        (googleState.email ? googleState.email.split("@")[0] : "") ||
        currentUser.name;
      return {
        ...currentUser,
        name: displayName,
        email: googleState.email || undefined,
        photoUrl: googleState.photoUrl || null,
      };
    }
    if (localStudentId) {
      return {
        id: currentUser.id,
        name: localStudentId,
        color: currentUser.color,
        email: "Local student sign-in",
        photoUrl: null,
      };
    }
    return {
      id: currentUser.id,
      name: "Guest",
      color: currentUser.color,
      email: "Not signed in",
      photoUrl: null,
    };
  }, [
    currentUser,
    localStudentId,
    googleState.accountAuthenticated,
    googleState.displayName,
    googleState.email,
    googleState.photoUrl,
  ]);

  // Canvas View & Interaction Settings
  const [gridEnabled, setGridEnabled] = useState<boolean>(
    () => settingsManager.getSettings().wallpaper?.gridVisible ?? true
  );
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [guidesEnabled, setGuidesEnabled] = useState(true);
  const [showMinimap, setShowMinimap] = useState(false);

  const [appearancePrefs, setAppearancePrefs] = useState(() => {
    const app = settingsManager.getSettings().appearance;
    return {
      themeMode: app.themeMode,
      reducedTransparency: Boolean(app.reducedTransparency),
      reducedMotion: Boolean(app.reducedMotion),
    };
  });

  // Dark mode state with localStorage & SettingsManager persistence (Foundry Dark is default)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const appMode = settingsManager.getSettings().appearance.themeMode;
      if (appMode === "light") return false;
      if (appMode === "system" && typeof window !== "undefined") {
        return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? true;
      }
      const saved = localStorage.getItem("whiteboard_dark_mode");
      if (saved !== null) {
        return saved === "true";
      }
      return true;
    } catch {
      return true;
    }
  });

  const handleToggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("whiteboard_dark_mode", String(next));
      } catch {}
      settingsManager.updateCategory("appearance", { themeMode: next ? "dark" : "light" });
      setBrushColor((c) => (next && c === "#0f172a" ? "#f8fafc" : !next && c === "#f8fafc" ? "#0f172a" : c));
      setVectorStrokeColor((c) => (next && c === "#0f172a" ? "#f8fafc" : !next && c === "#f8fafc" ? "#0f172a" : c));
      return next;
    });
  }, []);

  const handleSetGridEnabled = useCallback((value: React.SetStateAction<boolean>) => {
    setGridEnabled((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      settingsManager.updateCategory("wallpaper", { gridVisible: next });
      return next;
    });
  }, []);

  useEffect(() => {
    const resolveDark = (mode: "dark" | "light" | "system") => {
      if (mode === "dark") return true;
      if (mode === "light") return false;
      return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? true;
    };

    const syncFromSettings = (next: ReturnType<typeof settingsManager.getSettings>) => {
      setAppearancePrefs({
        themeMode: next.appearance.themeMode,
        reducedTransparency: Boolean(next.appearance.reducedTransparency),
        reducedMotion: Boolean(next.appearance.reducedMotion),
      });
      setGridEnabled(next.wallpaper?.gridVisible ?? true);
      const resolvedDark = resolveDark(next.appearance.themeMode);
      setIsDarkMode(resolvedDark);
      try {
        localStorage.setItem("whiteboard_dark_mode", String(resolvedDark));
      } catch {}
    };

    const unsub = settingsManager.subscribe(syncFromSettings);
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMediaChange = () => {
      const current = settingsManager.getSettings();
      if (current.appearance.themeMode === "system") {
        setIsDarkMode(resolveDark("system"));
      }
    };
    media?.addEventListener?.("change", onMediaChange);
    return () => {
      unsub();
      media?.removeEventListener?.("change", onMediaChange);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add("dark");
      root.classList.remove("su-light");
    } else {
      root.classList.remove("dark");
      root.classList.add("su-light");
    }
    if (appearancePrefs.reducedTransparency) {
      root.setAttribute("data-sg-reduce-transparency", "true");
    } else {
      root.removeAttribute("data-sg-reduce-transparency");
    }
    if (appearancePrefs.reducedMotion) {
      root.setAttribute("data-su-reduce-motion", "true");
    } else {
      root.removeAttribute("data-su-reduce-motion");
    }
    window.dispatchEvent(
      new CustomEvent("foundry:theme-change", {
        detail: {
          isDarkMode,
          themeMode: appearancePrefs.themeMode,
          reducedTransparency: appearancePrefs.reducedTransparency,
          reducedMotion: appearancePrefs.reducedMotion,
        },
      })
    );
  }, [isDarkMode, appearancePrefs]);

  // Phase 1: purge obsolete 3D tilt preferences and CSS camera variables.
  // Saved boards keep their element data untouched; tilted windows simply render flat.
  useEffect(() => {
    try {
      const staleKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("foundry-tilt-mode-")) staleKeys.push(key);
      }
      staleKeys.forEach((key) => localStorage.removeItem(key));
    } catch {}
    const root = document.documentElement.style;
    root.removeProperty("--foundry-tilt-pitch");
    root.removeProperty("--foundry-tilt-yaw");
    root.removeProperty("--foundry-is-3d");
  }, []);

  // Mount Foundry Education Controller, WindowManager Adapter, Communication Bridge, and Stage 2 AI Engine
  const [eduController, setEduController] = useState<any>(null);
  eduControllerRef.current = eduController;
  // UI-STD-001: System Console open/docked state, synced from the controller host events
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleDocked, setConsoleDocked] = useState(false);
  const liveHostStateRef = React.useRef({
    boardId,
    boardTitle,
    connectionStatus,
    elements,
    selectedIds,
    viewport,
    viewMode,
    isDarkMode,
    createElement,
    updateElement,
    batchUpdateElements,
    deleteElements,
    executeOperation,
    undo,
    redo,
    setViewport,
    setSelectedIds,
    switchBoard,
    boardsList,
  });
  liveHostStateRef.current = {
    boardId,
    boardTitle,
    connectionStatus,
    elements,
    selectedIds,
    viewport,
    viewMode,
    isDarkMode,
    createElement,
    updateElement,
    batchUpdateElements,
    deleteElements,
    executeOperation,
    undo,
    redo,
    setViewport,
    setSelectedIds,
    switchBoard,
    boardsList,
  };

  useEffect(() => {
    const settings = settingsManager.getSettings();
    // UI-STD-001: keep the toolbar System Console button in sync with the console host events
    let unbindConsoleState = () => {};
    const bindConsoleState = (c: any) => {
      unbindConsoleState();
      unbindConsoleState = () => {};
      const host = c?.getHost?.();
      if (!host) return;
      const update = () => {
        try {
          const s = c.getState();
          setConsoleOpen(s.visible !== false);
          setConsoleDocked(Boolean(s.docked));
        } catch {
          /* controller unavailable */
        }
      };
      host.addEventListener("foundry:controller-state", update);
      host.addEventListener("foundry:controller-ready", update);
      update();
      unbindConsoleState = () => {
        host.removeEventListener("foundry:controller-state", update);
        host.removeEventListener("foundry:controller-ready", update);
      };
    };
    let ctrl = mountEducationController({
      zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin,
      topInset: 48,
      companionGap: settings.windowManagement.companionGap,
      dockTarget: getMainToolbarRect,
    });
    setEduController(ctrl);
    bindConsoleState(ctrl);

    let unbindAdapter = educationControllerAdapter.bind(ctrl);
    let researchCtrl: any = null;

    const unsubStudio = studioManager.subscribe(() => {
      const studio = studioManager.getCurrentStudio();
      if (studio.id === "research-studio") {
        if (ctrl) {
          unbindAdapter();
          ctrl.destroy?.();
          ctrl = null;
          setEduController(null);
        }
        if (!researchCtrl) {
          researchCtrl = mountResearchController({
            zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin,
          });
        }
      } else {
        if (researchCtrl) {
          researchCtrl.destroy?.();
          researchCtrl = null;
        }
        if (!ctrl) {
          ctrl = mountEducationController({
            zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin,
            topInset: 48,
            companionGap: settings.windowManagement.companionGap,
            dockTarget: getMainToolbarRect,
          });
          setEduController(ctrl);
          bindConsoleState(ctrl);
          unbindAdapter = educationControllerAdapter.bind(ctrl);
        }
      }
    });

    let eduToken: string | null = null;
    let eduWindow: Window | null = null;
    let aiToken: string | null = null;
    let aiWindow: Window | null = null;

    const syncControllerFrame = () => {
      const frame = ctrl.getFrame?.();
      if (!frame || !frame.contentWindow) return;
      if (eduWindow !== frame.contentWindow || !eduToken) {
        eduWindow = frame.contentWindow;
        eduToken = communicationBridge.registerFrameSource("education-controller", frame, null);
      }
      try {
        frame.contentWindow.postMessage(
          {
            type: "foundry:controller-init",
            handshakeToken: eduToken,
            aiSnapshot: foundryAIService.getStateSnapshot(),
          },
          window.location.origin
        );
      } catch {}
    };

    const syncAIFrame = () => {
      const aiFrame = ctrl.getAIFrame?.();
      if (!aiFrame || !aiFrame.contentWindow) return;
      if (aiWindow !== aiFrame.contentWindow || !aiToken) {
        aiWindow = aiFrame.contentWindow;
        aiToken = communicationBridge.registerFrameSource("education-ai", aiFrame, null);
      }
      try {
        aiFrame.contentWindow.postMessage(
          {
            type: "foundry:ai-init",
            handshakeToken: aiToken,
            snapshot: foundryAIService.getStateSnapshot(),
          },
          "*"
        );
      } catch {}
    };

    syncControllerFrame();
    syncAIFrame();

    void sharedDatabaseClient.init();

    const onFrameHandshakeReady = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "foundry:ai-ready") {
        const aiFrame = ctrl.getAIFrame?.();
        if (aiFrame?.contentWindow && event.source === aiFrame.contentWindow) {
          syncAIFrame();
        }
      } else if (data.type === "foundry:edu-ready") {
        const frame = ctrl.getFrame?.();
        if (frame?.contentWindow && event.source === frame.contentWindow) {
          syncControllerFrame();
        }
      } else if (data.type === "foundry:sim-changed") {
        void sharedDatabaseClient.fetchSimulationState(data.courseId, true);
        void sharedDatabaseClient.fetchDocuments();
      } else if (data.type === "foundry:survey-summary") {
        // Survey Engine card -> Choice Board. Only accept it from a Survey Engine panel iframe.
        const fromSurveyPanel = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe[title="Survey Engine Panel"]'))
          .some((f) => f.contentWindow === event.source);
        if (fromSurveyPanel && data.payload && typeof data.payload === "object") {
          educationControllerAdapter.sendSurveySummary(data.payload as Record<string, unknown>);
        }
      } else if (data.type === "foundry:sticky-notes-action") {
        const frame = ctrl.getFrame?.();
        if (
          (event.origin === window.location.origin || event.origin === "null") &&
          frame?.contentWindow &&
          event.source === frame.contentWindow
        ) {
          if (data.action === "open") windowManager.open("sticky-notes");
          else if (data.action === "close") windowManager.close("sticky-notes");
          else if (data.action === "minimize") windowManager.minimize("sticky-notes");
          else if (data.action === "restore") windowManager.restore("sticky-notes");
        }
      } else if (data.type === "foundry:youtube-studio-action") {
        const frame = ctrl.getFrame?.();
        if (
          (event.origin === window.location.origin || event.origin === "null") &&
          frame?.contentWindow &&
          event.source === frame.contentWindow
        ) {
          if (data.action === "open") windowManager.open("youtube-learning-studio");
          else if (data.action === "close") windowManager.close("youtube-learning-studio");
          else if (data.action === "minimize") windowManager.minimize("youtube-learning-studio");
          else if (data.action === "restore") windowManager.restore("youtube-learning-studio");
        }
      } else if (data.type === "foundry:canonical-app-action") {
        const frame = ctrl.getFrame?.();
        if (
          (event.origin === window.location.origin || event.origin === "null") &&
          frame?.contentWindow &&
          event.source === frame.contentWindow &&
          typeof data.appId === "string"
        ) {
          const targetId = data.appId;
          const action = data.action || "open";
          if (targetId === "youtube-learning-studio" || targetId === "sticky-notes" || targetId === "lesson-notebook" || targetId === "slate-notes-library") {
            if (action === "open") {
              windowManager.open(targetId);
              windowManager.focus(targetId);
            } else if (action === "close") {
              windowManager.close(targetId);
            } else if (action === "focus") {
              windowManager.restore(targetId);
              windowManager.focus(targetId);
            }
          } else if (isCanonicalFloatingAppId(targetId)) {
            if (action === "open") {
              canonicalAppsCoordinator.openApp(targetId, {
                courseId: typeof data.courseId === "string" ? data.courseId : undefined,
                artifactId: typeof data.artifactId === "string" ? data.artifactId : undefined,
              });
            } else if (action === "close") {
              canonicalAppsCoordinator.closeApp(targetId);
            } else if (action === "focus") {
              canonicalAppsCoordinator.focusApp(targetId);
            }
          }
        }
      }
    };
    window.addEventListener("message", onFrameHandshakeReady);

    // The panel is mounted inside the controller iframe.  Its controls enter
    // through this host-owned handoff instead of calling the lifecycle API
    // directly, keeping execution inside the existing CommunicationBridge.
    const controllerHost = ctrl.getHost?.();
    const onTeacherSessionRequest = async (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || typeof detail.action !== "string" || typeof detail.resolve !== "function" || typeof detail.reject !== "function") {
        return;
      }
      const allowed = new Set(["get", "start", "pause", "resume", "next", "end", "launch"]);
      if (!allowed.has(detail.action)) {
        detail.reject(new Error("Unsupported teaching-session action."));
        return;
      }
      const request = communicationBridge.createRequest({
        source: "education-controller",
        target: "foundry-host",
        operation: `teacher_session.${detail.action}`,
        payload: { ...(detail.body || {}), userInitiated: detail.userInitiated === true },
        timeoutMs: 8000,
      });
      const response = await communicationBridge.send(request);
      if (response.success) detail.resolve(response.data);
      else detail.reject(new Error(response.error?.message || "Teaching-session request failed."));
    };
    controllerHost?.addEventListener("foundry:teacher-session-request", onTeacherSessionRequest);
    const onTeacherSessionPointer = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      diagnosticsManager.logExecution({
        source: "education-controller",
        operation: "teacher_session.pointer",
        target: "foundry-host",
        status: "success",
        durationMs: 0,
        message: `Teaching-session pointer received for ${String(detail.target || "panel")}.`,
        error: null,
      });
    };
    controllerHost?.addEventListener("foundry:teacher-session-pointer", onTeacherSessionPointer);

    const onYouTubeInsertWhiteboard = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      if (!detail || !detail.content) return;
      const vp = liveHostStateRef.current.viewport;
      const cx = Math.round((window.innerWidth / 2 - vp.x) / vp.zoom);
      const cy = Math.round((window.innerHeight / 2 - vp.y) / vp.zoom);
      const els = liveHostStateRef.current.elements;
      const nextZ = (els.length > 0 ? Math.max(...els.map((e) => e.zIndex || 0)) : 0) + 1;
      const noteEl: BoardElement = {
        id: generateId("note"),
        type: "sticky",
        x: cx - 135,
        y: cy - 105,
        width: 270,
        height: 210,
        content: String(detail.content),
        color: "#b4e4f8",
        zIndex: nextZ,
        authorName: "YouTube Learning Studio",
      };
      liveHostStateRef.current.createElement(noteEl);
      liveHostStateRef.current.setSelectedIds([noteEl.id]);
    };
    window.addEventListener("foundry:youtube-insert-whiteboard", onYouTubeInsertWhiteboard);

    communicationBridge.setHostCanvasProvider({
      getWorkspaceInfo: () => ({
        workspaceId: liveHostStateRef.current.boardId,
        workspaceName: liveHostStateRef.current.boardTitle,
        connectionStatus: liveHostStateRef.current.connectionStatus,
        elementCount: liveHostStateRef.current.elements.length,
      }),
      getViewport: () => ({ ...liveHostStateRef.current.viewport }),
      getSelectedElements: () => {
        const selectedSet = new Set(liveHostStateRef.current.selectedIds);
        return liveHostStateRef.current.elements.filter((el) => selectedSet.has(el.id));
      },
    });

    aiContextManager.setHostProvider({
      getWorkspaceInfo: () => ({
        workspaceId: liveHostStateRef.current.boardId,
        workspaceName: liveHostStateRef.current.boardTitle,
        connectionStatus: liveHostStateRef.current.connectionStatus,
        elementCount: liveHostStateRef.current.elements.length,
      }),
      getElements: () => liveHostStateRef.current.elements,
      getSelectedElements: () => {
        const selectedSet = new Set(liveHostStateRef.current.selectedIds);
        return liveHostStateRef.current.elements.filter((el) => selectedSet.has(el.id));
      },
    });

    const getViewportCenter = () => {
      const vp = liveHostStateRef.current.viewport;
      return {
        x: Math.round((window.innerWidth / 2 - vp.x) / vp.zoom),
        y: Math.round((window.innerHeight / 2 - vp.y) / vp.zoom),
      };
    };

    const getNextZ = () => {
      const els = liveHostStateRef.current.elements;
      return (els.length > 0 ? Math.max(...els.map((e) => e.zIndex || 0)) : 0) + 1;
    };

    aiToolRegistry.setCanvasHandler({
      getObjects: (filter) => {
        let list = liveHostStateRef.current.elements;
        if (filter?.type) {
          list = list.filter((e) => e.type === filter.type);
        }
        const limit = typeof filter?.limit === "number" ? filter.limit : 50;
        return list.slice(0, limit);
      },
      getSelection: () => {
        const selectedSet = new Set(liveHostStateRef.current.selectedIds);
        return liveHostStateRef.current.elements.filter((e) => selectedSet.has(e.id));
      },
      getViewport: () => ({ ...liveHostStateRef.current.viewport }),
      createNote: (args) => {
        const center = getViewportCenter();
        const width = args.width ?? 210;
        const height = args.height ?? 160;
        const el: BoardElement = {
          id: generateId("note"),
          type: "sticky",
          x: args.x ?? center.x - Math.round(width / 2),
          y: args.y ?? center.y - Math.round(height / 2),
          width,
          height,
          content: args.content,
          color: args.color || "#fef08a",
          zIndex: getNextZ(),
          authorName: "Foundry AI",
        };
        liveHostStateRef.current.createElement(el);
        liveHostStateRef.current.setSelectedIds([el.id]);
        return el;
      },
      createText: (args) => {
        const center = getViewportCenter();
        const el: BoardElement = {
          id: generateId("text"),
          type: "text",
          x: args.x ?? center.x - 120,
          y: args.y ?? center.y - 24,
          width: 240,
          height: 48,
          content: args.content,
          fontSize: args.fontSize ?? 18,
          color: args.color || (liveHostStateRef.current.isDarkMode ? "#f5f5f5" : "#0f172a"),
          zIndex: getNextZ(),
          authorName: "Foundry AI",
        };
        liveHostStateRef.current.createElement(el);
        liveHostStateRef.current.setSelectedIds([el.id]);
        return el;
      },
      createShape: (args) => {
        const center = getViewportCenter();
        const width = args.width ?? 180;
        const height = args.height ?? 100;
        const el: BoardElement = {
          id: generateId("shape"),
          type: "shape",
          shapeType: args.shapeType,
          x: args.x ?? center.x - Math.round(width / 2),
          y: args.y ?? center.y - Math.round(height / 2),
          width,
          height,
          content: args.content || "",
          fillColor: args.fillColor || (liveHostStateRef.current.isDarkMode ? "#1e293b" : "#ffffff"),
          strokeColor: args.strokeColor || "#3b82f6",
          strokeWidth: 2,
          zIndex: getNextZ(),
          authorName: "Foundry AI",
        };
        liveHostStateRef.current.createElement(el);
        liveHostStateRef.current.setSelectedIds([el.id]);
        return el;
      },
      createFrame: (args) => {
        const center = getViewportCenter();
        const width = args.width ?? 480;
        const height = args.height ?? 320;
        const el: BoardElement = {
          id: generateId("frame"),
          type: "frame",
          title: args.title,
          x: args.x ?? center.x - Math.round(width / 2),
          y: args.y ?? center.y - Math.round(height / 2),
          width,
          height,
          strokeColor: args.strokeColor || "#3b82f6",
          fillColor: "rgba(59, 130, 246, 0.04)",
          zIndex: 0,
          authorName: "Foundry AI",
        };
        liveHostStateRef.current.createElement(el);
        liveHostStateRef.current.setSelectedIds([el.id]);
        return el;
      },
      connectObjects: (args) => {
        const els = liveHostStateRef.current.elements;
        const fromEl = els.find((e) => e.id === args.fromId);
        const toEl = els.find((e) => e.id === args.toId);
        if (!fromEl || !toEl) {
          throw new Error(`Cannot connect objects: ${!fromEl ? args.fromId : args.toId} not found.`);
        }
        const startPoint = {
          x: Math.round(fromEl.x + (fromEl.width || 120) / 2),
          y: Math.round(fromEl.y + (fromEl.height || 80) / 2),
        };
        const endPoint = {
          x: Math.round(toEl.x + (toEl.width || 120) / 2),
          y: Math.round(toEl.y + (toEl.height || 80) / 2),
        };
        const el: BoardElement = {
          id: generateId("conn"),
          type: "connector",
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          content: args.label || "",
          strokeColor: liveHostStateRef.current.isDarkMode ? "#94a3b8" : "#64748b",
          strokeWidth: 2,
          arrowEnd: true,
          lineStyle: args.lineStyle || "orthogonal",
          startPoint,
          endPoint,
          startBinding: { elementId: fromEl.id, anchor: "center" },
          endBinding: { elementId: toEl.id, anchor: "center" },
          zIndex: getNextZ(),
          authorName: "Foundry AI",
        };
        liveHostStateRef.current.createElement(el);
        return el;
      },
      moveObject: (args) => {
        const target = liveHostStateRef.current.elements.find((e) => e.id === args.id);
        if (!target) {
          throw new Error(`Canvas object "${args.id}" not found.`);
        }
        liveHostStateRef.current.updateElement(target.id, { x: args.x, y: args.y });
        return { ...target, x: args.x, y: args.y };
      },
      focusObject: (args) => {
        const target = liveHostStateRef.current.elements.find((e) => e.id === args.id);
        if (!target) {
          throw new Error(`Canvas object "${args.id}" not found.`);
        }
        const current = liveHostStateRef.current.viewport;
        const nextZoom = args.zoom ?? Math.max(0.5, Math.min(2, current.zoom));
        const cx = target.x + (target.width || 120) / 2;
        const cy = target.y + (target.height || 80) / 2;
        const nextViewport: Viewport = {
          zoom: nextZoom,
          x: Math.round(window.innerWidth / 2 - cx * nextZoom),
          y: Math.round(window.innerHeight / 2 - cy * nextZoom),
        };
        liveHostStateRef.current.setViewport(nextViewport);
        liveHostStateRef.current.setSelectedIds([target.id]);
        return { id: target.id, viewport: nextViewport };
      },
    });

    canvasIntelligenceService.setAdapter({
      getBoardId: () => liveHostStateRef.current.boardId,
      getBoardName: () => liveHostStateRef.current.boardTitle,
      getConnectionStatus: () => liveHostStateRef.current.connectionStatus,
      getPerspectiveMode: () => "2d",
      getElements: () => liveHostStateRef.current.elements,
      getSelectedIds: () => liveHostStateRef.current.selectedIds,
      setSelectedIds: (ids) => liveHostStateRef.current.setSelectedIds(ids),
      getViewport: () => ({ ...liveHostStateRef.current.viewport }),
      setViewport: (vp) => liveHostStateRef.current.setViewport(vp),
      getContainerSize: () => ({ width: window.innerWidth, height: window.innerHeight }),
      createElement: (el) => liveHostStateRef.current.createElement(el),
      updateElement: (id, partial, rec) => liveHostStateRef.current.updateElement(id, partial, rec),
      batchUpdateElements: (updated, rec) => liveHostStateRef.current.batchUpdateElements(updated, rec),
      deleteElements: (ids) => liveHostStateRef.current.deleteElements(ids),
      commitOperation: (op) => liveHostStateRef.current.executeOperation(op),
      undo: () => liveHostStateRef.current.undo(),
      redo: () => liveHostStateRef.current.redo(),
      openAppCard: (appId, artifactId, courseId) => {
        educationControllerAdapter.openApp(appId, { artifactId, courseId });
      },
      openSourceDocument: () => {
        educationControllerAdapter.openApp("knowledge-base");
      },
      askAIForSelection: (prompt, scope) => {
        if (scope) {
          canvasIntelligenceService.setActiveScope(scope);
        }
        educationControllerAdapter.openApp("education-ai");
        void foundryAIService.sendMessage({ text: prompt });
      },
    });

    foundryAIService.setOpenSettingsCallback((tab) => {
      openSystemSettings(tab || "ollama");
    });

    const detachTransport = communicationBridge.attachMessageTransport();
    void foundryAIService.initialize();

    const offControllerReady = eventBus.on(FOUNDRY_EVENTS.CONTROLLER_READY, () => {
      syncControllerFrame();
      syncAIFrame();
      diagnosticsManager.verifyAll({
        canvas: {
          mounted: true,
          elementCount: liveHostStateRef.current.elements.length,
          connectionStatus: liveHostStateRef.current.connectionStatus,
          viewportZoom: liveHostStateRef.current.viewport.zoom,
        },
      });
    });

    eventBus.emit(
      FOUNDRY_EVENTS.READY,
      { stage: 2, version: "2.0.0", workspaceId: liveHostStateRef.current.boardId },
      "foundry-host"
    );

    diagnosticsManager.verifyAll({
      canvas: {
        mounted: true,
        elementCount: liveHostStateRef.current.elements.length,
        connectionStatus: liveHostStateRef.current.connectionStatus,
        viewportZoom: liveHostStateRef.current.viewport.zoom,
      },
    });

    return () => {
      window.removeEventListener("message", onFrameHandshakeReady);
      controllerHost?.removeEventListener("foundry:teacher-session-request", onTeacherSessionRequest);
      controllerHost?.removeEventListener("foundry:teacher-session-pointer", onTeacherSessionPointer);
      window.removeEventListener("foundry:youtube-insert-whiteboard", onYouTubeInsertWhiteboard);
      offControllerReady();
      foundryAIService.setOpenSettingsCallback(null);
      canvasIntelligenceService.setAdapter(null);
      aiToolRegistry.setCanvasHandler(null);
      aiContextManager.setHostProvider(null);
      communicationBridge.unregisterFrameSource("education-ai");
      communicationBridge.unregisterFrameSource("education-controller");
      detachTransport();
      communicationBridge.destroy();
      unbindAdapter();
      unbindConsoleState();
      unsubStudio();
      windowManager.destroy();
      try {
        ctrl?.destroy?.();
      } catch {}
      try {
        researchCtrl?.destroy?.();
      } catch {}
    };
  }, []);

  // UI-STD-001: toolbar button toggles the existing System Console (open <-> collapsed).
  const handleToggleSystemConsole = useCallback(() => {
    const c = eduController;
    if (!c || typeof c.getState !== "function") return;
    const s = c.getState();
    if (s.visible) c.hide();
    else if (typeof c.show === "function") c.show();
    else c.reveal?.();
  }, [eduController]);

  // UI-STD-001: keep a docked console aligned when the toolbar appears/disappears (clean board mode).
  useEffect(() => {
    eduController?.relayout?.();
  }, [isCleanBoardMode, eduController]);

  // Phase 2 — transient toast for Slate Notes Library actions.
  const [slateToast, setSlateToast] = useState<string | null>(null);
  const slateToastTimerRef = React.useRef<number | null>(null);
  const showSlateToast = React.useCallback((msg: string) => {
    setSlateToast(msg);
    if (slateToastTimerRef.current) window.clearTimeout(slateToastTimerRef.current);
    slateToastTimerRef.current = window.setTimeout(() => setSlateToast(null), 3200);
  }, []);

  // UI-STD-001 Phase 8 — File menu and status-bar save/recovery actions.
  const [saveRecoveryInitialView, setSaveRecoveryInitialView] = useState<"settings" | "history" | "recovery">("settings");
  const [recoveryInProgress, setRecoveryInProgress] = useState(false);
  const effectiveSaveStatus = recoveryInProgress ? "recovering" : saveStatus;
  // Settings Consolidation Phase 5 — open system settings at the matching
  // education settings page; falls back to the legacy modal when the
  // "foundry.settingsModal"="legacy" flag is set or the controller is absent.
  const openSystemSettings = React.useCallback((tab?: string | null) => {
    const ctrl = eduControllerRef.current;
    if (!useLegacySettingsModal() && typeof ctrl?.openEducationSettings === "function") {
      const page = SETTINGS_TAB_TO_EDU_PAGE[String(tab || "")] || "display";
      ctrl.openEducationSettings(page);
      return;
    }
    setSettingsInitialTab((tab as SettingsTab) || "general");
    setShowSettingsModal(true);
  }, []);

  const openSaveRecovery = React.useCallback((view: "settings" | "history" | "recovery" = "settings") => {
    setSaveRecoveryInitialView(view);
    openSystemSettings("save");
  }, [openSystemSettings]);
  const handleSaveNow = React.useCallback(async () => {
    try {
      await saveNow();
      void refreshBoards();
      showSlateToast("Save confirmed");
    } catch (error: any) {
      showSlateToast(error?.message || "Save could not be confirmed");
    }
  }, [saveNow, refreshBoards, showSlateToast]);
  const handleCreateCheckpoint = React.useCallback(async () => {
    try {
      await createCheckpoint("File menu checkpoint", "manual");
      showSlateToast("Checkpoint created");
    } catch (error: any) {
      showSlateToast(error?.message || "Checkpoint failed");
    }
  }, [createCheckpoint, showSlateToast]);
  const handleSaveAs = React.useCallback(async () => {
    const copy = await duplicateBoard(boardId);
    if (copy) showSlateToast("Independent board created");
  }, [duplicateBoard, boardId, showSlateToast]);
  const handleBoardChanged = React.useCallback(() => {
    void switchBoard(boardId);
    void refreshRecoveryDrafts();
  }, [boardId, switchBoard, refreshRecoveryDrafts]);
  const handleOpenBoard = React.useCallback((targetBoardId: string) => {
    void switchBoard(targetBoardId);
  }, [switchBoard]);

  // Phase 2 — Slate Notes Library: document insertion, board refs broadcast,
  // locate-on-board, and cross-window app requests from Slate Notes.
  useEffect(() => {
    const nextZ = () => {
      const els = liveHostStateRef.current.elements;
      return (els.length > 0 ? Math.max(...els.map((e) => e.zIndex || 0)) : 0) + 1;
    };

    const viewportCenterWorld = () => {
      const vp = liveHostStateRef.current.viewport;
      return {
        x: Math.round((window.innerWidth / 2 - vp.x) / vp.zoom),
        y: Math.round((window.innerHeight / 2 - vp.y) / vp.zoom),
      };
    };

    const insertDocuments = async (detail: SlateInsertRequest | undefined) => {
      const refs = (detail?.references || []).filter(
        (r): r is SlateDocumentReference => !!r && typeof r.documentId === "string" && r.documentId.length > 0
      );
      if (refs.length === 0) return;
      // Optional target board: switch first, then insert on the new board.
      if (detail?.boardId && detail.boardId !== liveHostStateRef.current.boardId) {
        try { await liveHostStateRef.current.switchBoard(detail.boardId); } catch {}
        // switchBoard reloads async — defer insertion until the board settles.
        window.setTimeout(() => insertDocuments({ references: refs, position: detail.position }), 600);
        return;
      }
      const els = liveHostStateRef.current.elements;
      const existing = new Set(
        els.filter((e) => e.slateDocument).map((e) => `${e.slateDocument!.provider}:${e.slateDocument!.documentId}`)
      );
      const fresh = refs.filter((r) => !existing.has(`${r.provider}:${r.documentId}`));
      const dupes = refs.length - fresh.length;
      if (fresh.length === 0) {
        showSlateToast(dupes > 0 ? "Document already on this board" : "No documents to insert");
        return;
      }
      const origin = detail?.position
        ? { x: detail.position.x - 150, y: detail.position.y - 95 }
        : (() => { const c = viewportCenterWorld(); return { x: c.x - 150, y: c.y - 95 }; })();
      const z = nextZ();
      const elements = buildSlateDocumentElements(fresh, origin, z);
      elements.forEach((el) => liveHostStateRef.current.createElement(el));
      liveHostStateRef.current.setSelectedIds(elements.map((e) => e.id));
      showSlateToast(
        `Added ${elements.length} document${elements.length === 1 ? "" : "s"} to board` +
          (dupes > 0 ? ` (${dupes} already present)` : "")
      );
    };

    const onInsert = (ev: Event) => {
      void insertDocuments((ev as CustomEvent).detail as SlateInsertRequest | undefined);
    };

    const onSendFromSlateNotes = (ev: Event) => {
      const detail = ((ev as CustomEvent).detail || {}) as {
        documents?: SlateDocumentReference[];
        boardId?: string;
        action?: string;
        document?: SlateDocumentReference;
      };
      const refs = detail.documents?.length ? detail.documents : detail.document ? [detail.document] : [];
      void insertDocuments({ references: refs, boardId: detail.boardId });
    };

    const onLocate = (ev: Event) => {
      const detail = ((ev as CustomEvent).detail || {}) as { document?: SlateDocumentReference };
      const ref = detail.document;
      if (!ref?.documentId) return;
      const key = `${ref.provider}:${ref.documentId}`;
      const el = liveHostStateRef.current.elements.find(
        (e) => e.slateDocument && `${e.slateDocument.provider}:${e.slateDocument.documentId}` === key
      );
      if (!el) {
        showSlateToast("Document is not on the active board");
        return;
      }
      liveHostStateRef.current.setSelectedIds([el.id]);
      // Center viewport on the element.
      const vp = liveHostStateRef.current.viewport;
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      liveHostStateRef.current.setViewport({
        x: window.innerWidth / 2 - cx * vp.zoom,
        y: window.innerHeight / 2 - cy * vp.zoom,
        zoom: vp.zoom,
      });
      showSlateToast(`Located "${el.title || ref.title}" on board`);
    };

    // Phase 6 — "Locate on Other Boards" from the Relationship Inspector
    // context section: switch to the referenced board, then locate the card.
    const onOpenBoardLocate = (ev: Event) => {
      const detail = ((ev as CustomEvent).detail || {}) as { boardId?: string; document?: SlateDocumentReference };
      const ref = detail.document;
      const boardId = detail.boardId;
      if (!ref?.documentId || !boardId) return;
      const key = `${ref.provider}:${ref.documentId}`;
      const locate = () => {
        const el = liveHostStateRef.current.elements.find(
          (e) => e.slateDocument && `${e.slateDocument.provider}:${e.slateDocument.documentId}` === key
        );
        if (!el) {
          showSlateToast("Document card is not on that board");
          return;
        }
        liveHostStateRef.current.setSelectedIds([el.id]);
        const vp = liveHostStateRef.current.viewport;
        liveHostStateRef.current.setViewport({
          x: window.innerWidth / 2 - (el.x + el.width / 2) * vp.zoom,
          y: window.innerHeight / 2 - (el.y + el.height / 2) * vp.zoom,
          zoom: vp.zoom,
        });
        showSlateToast(`Located "${el.title || ref.title}" on board`);
      };
      if (boardId !== liveHostStateRef.current.boardId) {
        void liveHostStateRef.current.switchBoard(boardId).then(() => window.setTimeout(locate, 600));
      } else {
        locate();
      }
    };

    // Requests forwarded from foundryEducationRuntime for ops the bridge
    // cannot answer itself (board list for "Add to Selected Board").
    const onAppRequest = (ev: Event) => {
      const detail = ((ev as CustomEvent).detail || {}) as {
        requestId?: string;
        operation?: string;
        payload?: Record<string, unknown>;
      };
      const bridge = getFoundryEducationBridge();
      if (!bridge || !detail.requestId) return;
      if (detail.operation === "foundry.boards.list") {
        const boards = (liveHostStateRef.current.boardsList || []).map((b: any) => ({
          id: b.id,
          title: b.title,
          isCurrent: b.id === liveHostStateRef.current.boardId,
        }));
        bridge.send(
          "SLATE_APP_RESPONSE",
          { requestId: detail.requestId, ok: true, result: { boards, currentBoardId: liveHostStateRef.current.boardId } },
          "slate-notes"
        );
      } else if (detail.operation === "foundry.boards.forDocument") {
        // Phase 6 — Slate Notes -> Foundry: which boards reference this document?
        // Answered from the derived knowledge index (authoritative data comes
        // from FOUNDRY boards via the pushed snapshot).
        const p = (detail.payload || {}) as Record<string, any>;
        const provider = String(p.provider || p.document?.provider || "");
        const documentId = String(p.documentId || p.document?.documentId || "");
        if (!provider || !documentId) {
          bridge.send("SLATE_APP_RESPONSE", { requestId: detail.requestId, ok: false, error: "DOCUMENT_REF_REQUIRED" }, "slate-notes");
          return;
        }
        void foundryKnowledgeBridge.getBoardsForDocument(provider, documentId).then((boards) => {
          bridge.send(
            "SLATE_APP_RESPONSE",
            { requestId: detail.requestId, ok: true, result: { boards, currentBoardId: liveHostStateRef.current.boardId } },
            "slate-notes"
          );
        });
      } else if (detail.operation === "foundry.openBoard") {
        // Phase 6 — Slate Notes -> Foundry: open a board and locate the card.
        const p = (detail.payload || {}) as Record<string, any>;
        const boardId = String(p.boardId || "");
        const docRef = (p.document || {}) as SlateDocumentReference;
        if (!boardId || !docRef?.documentId) {
          bridge.send("SLATE_APP_RESPONSE", { requestId: detail.requestId, ok: false, error: "BOARD_AND_DOCUMENT_REQUIRED" }, "slate-notes");
          return;
        }
        const key = `${docRef.provider}:${docRef.documentId}`;
        const locate = () => {
          const el = liveHostStateRef.current.elements.find(
            (e) => e.slateDocument && `${e.slateDocument.provider}:${e.slateDocument.documentId}` === key
          );
          if (!el) {
            bridge.send("SLATE_APP_RESPONSE", { requestId: detail.requestId, ok: false, error: "CARD_NOT_ON_BOARD" }, "slate-notes");
            return;
          }
          liveHostStateRef.current.setSelectedIds([el.id]);
          const vp = liveHostStateRef.current.viewport;
          liveHostStateRef.current.setViewport({
            x: window.innerWidth / 2 - (el.x + el.width / 2) * vp.zoom,
            y: window.innerHeight / 2 - (el.y + el.height / 2) * vp.zoom,
            zoom: vp.zoom,
          });
          showSlateToast(`Opened board and located "${el.title || docRef.title}"`);
          bridge.send("SLATE_APP_RESPONSE", { requestId: detail.requestId, ok: true, result: { located: true, elementId: el.id } }, "slate-notes");
        };
        if (boardId !== liveHostStateRef.current.boardId) {
          void liveHostStateRef.current.switchBoard(boardId).then(() => window.setTimeout(locate, 600));
        } else {
          locate();
        }
      } else {
        bridge.send(
          "SLATE_APP_RESPONSE",
          { requestId: detail.requestId, ok: false, error: "UNSUPPORTED_OPERATION" },
          "slate-notes"
        );
      }
    };

    window.addEventListener("foundry:insert-slate-documents", onInsert);
    window.addEventListener("foundry:slate-send-documents", onSendFromSlateNotes);
    window.addEventListener("foundry:slate-locate-document", onLocate);
    window.addEventListener("foundry:open-board-locate", onOpenBoardLocate);
    window.addEventListener("foundry:slate-app-request", onAppRequest);
    return () => {
      window.removeEventListener("foundry:insert-slate-documents", onInsert);
      window.removeEventListener("foundry:slate-send-documents", onSendFromSlateNotes);
      window.removeEventListener("foundry:slate-locate-document", onLocate);
      window.removeEventListener("foundry:open-board-locate", onOpenBoardLocate);
      window.removeEventListener("foundry:slate-app-request", onAppRequest);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Broadcast board document refs so the library panel can badge "on board".
  useEffect(() => {
    const refs = elements
      .filter((e) => e.slateDocument?.documentId)
      .map((e) => `${e.slateDocument!.provider}:${e.slateDocument!.documentId}`);
    window.dispatchEvent(new CustomEvent("foundry:slate-board-refs", { detail: { refs } }));
    // Phase 6 — document-reference changes propagate to the Slate knowledge index.
    foundryKnowledgeBridge.schedulePush();
  }, [elements]);

  // Phase 6 — attach the knowledge bridge (relationship change propagation)
  // and push the initial snapshot once the board has loaded.
  useEffect(() => {
    foundryKnowledgeBridge.attach();
    foundryKnowledgeBridge.schedulePush();
  }, []);

  // Phase 6 — board switches and board-list changes (create/delete/duplicate/
  // import) propagate to the derived knowledge index.
  useEffect(() => {
    foundryKnowledgeBridge.schedulePush();
  }, [boardId, boardsList]);

  // Synchronize live workspace metadata, selection, viewport, and diagnostics probes
  useEffect(() => {
    sharedContextManager.updateContext({
      workspaceId: boardId,
      workspaceName: boardTitle,
    });
    eventBus.emit(
      FOUNDRY_EVENTS.WORKSPACE_CHANGED,
      { workspaceId: boardId, workspaceName: boardTitle },
      "workspace-manager"
    );
  }, [boardId, boardTitle]);

  useEffect(() => {
    sharedContextManager.updateContext({
      selectedCanvasObjectIds: selectedIds,
    });
    eventBus.emit(
      FOUNDRY_EVENTS.CANVAS_SELECTION_CHANGED,
      { selectedIds, count: selectedIds.length },
      "selection-manager"
    );
  }, [selectedIds]);

  useEffect(() => {
    sharedContextManager.updateContext({ viewport });
    eventBus.emitThrottled(
      FOUNDRY_EVENTS.CANVAS_VIEWPORT_CHANGED,
      { viewport },
      "canvas-engine",
      150
    );
  }, [viewport]);

  useEffect(() => {
    diagnosticsManager.setRuntimeProbes({
      canvas: {
        mounted: true,
        elementCount: elements.length,
        connectionStatus,
        viewportZoom: viewport.zoom,
      },
    });
  }, [elements.length, connectionStatus, viewport.zoom]);

  // Central AI Entry Point (Phase 2.6): route all Foundry AI buttons to Education Controller AI Chat
  const handleOpenPrimaryAI = useCallback(() => {
    if (educationControllerAdapter.openAI()) {
      return;
    }
    if (eduController && typeof eduController.openAI === "function") {
      eduController.openAI();
    }
  }, [eduController]);

  // Insert HTML card handler
  const handleInsertHtmlCard = useCallback(
    (rawHtml: string, title?: string) => {
      const sanitized = DOMPurify.sanitize(rawHtml, {
        ADD_ATTR: ["target", "rel", "style", "class"],
        ADD_TAGS: ["style", "iframe"],
      });

      const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.zIndex)) : 0;
      const centerX = Math.round((window.innerWidth / 2 - viewport.x) / viewport.zoom);
      const centerY = Math.round((window.innerHeight / 2 - viewport.y) / viewport.zoom);

      const newCard: BoardElement = {
        id: generateId("html"),
        type: "html",
        x: centerX - 220,
        y: centerY - 160,
        width: 440,
        height: 320,
        zIndex: maxZ + 1,
        content: sanitized,
        rawHtml: rawHtml,
        title: title || "HTML Card",
        sourceName: title || "UPLOADED",
        isRasterized: false,
      };

      createElement(newCard);
      setSelectedIds([newCard.id]);
    },
    [elements, viewport, createElement, setSelectedIds]
  );

  const handleInsertApplicationCard = useCallback(
    (appId: string) => {
      const centerX = Math.round((window.innerWidth / 2 - viewport.x) / viewport.zoom);
      const centerY = Math.round((window.innerHeight / 2 - viewport.y) / viewport.zoom);
      const card = applicationObjectManager.createApplicationCardElement({
        appId,
        x: centerX - 150,
        y: centerY - 74,
      });
      createElement({ ...card, zIndex: elements.length > 0 ? Math.max(...elements.map((e) => e.zIndex)) + 1 : card.zIndex });
      setSelectedIds([card.id]);
    },
    [elements, viewport, createElement, setSelectedIds]
  );

  // Fit to screen calculation
  const handleFitToScreen = useCallback(() => {
    if (elements.length === 0) {
      setViewport({ x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1.0 });
      return;
    }
    const bounds = computeSelectionBounds(elements);
    if (!bounds) return;

    const padding = 100;
    const availableW = window.innerWidth - padding * 2;
    const availableH = window.innerHeight - padding * 2;
    const zoom = Math.max(0.2, Math.min(1.8, Math.min(availableW / bounds.width, availableH / bounds.height)));

    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;

    setViewport({
      zoom,
      x: window.innerWidth / 2 - centerX * zoom,
      y: window.innerHeight / 2 - centerY * zoom,
    });
  }, [elements]);

  const handleResetZoom = useCallback(() => {
    setViewport((prev) => ({
      ...prev,
      zoom: 1.0,
    }));
  }, []);

  // Jump camera to collaborator's cursor
  const handleJumpToUser = useCallback((userId: string) => {
    const user = activeUsers[userId];
    if (user && user.cursor) {
      setViewport((prev) => ({
        ...prev,
        x: window.innerWidth / 2 - user.cursor!.x * prev.zoom,
        y: window.innerHeight / 2 - user.cursor!.y * prev.zoom,
      }));
    }
  }, [activeUsers]);

  // Count of unresolved comments across the canvas
  const unresolvedCommentsCount = useMemo(
    () => elements.filter((el) => el.type === "comment" && !el.commentResolved).length,
    [elements]
  );

  // Jump canvas camera to a comment and focus it
  const handleSelectComment = useCallback(
    (comment: BoardElement) => {
      const targetZoom = Math.max(0.75, Math.min(1.5, viewport.zoom));
      setViewport({
        zoom: targetZoom,
        x: window.innerWidth / 2 - (comment.x + (comment.width || 280) / 2) * targetZoom,
        y: window.innerHeight / 2 - (comment.y + (comment.height || 160) / 2) * targetZoom,
      });
      setSelectedIds([comment.id]);
      setShowCommentsDrawer(false);
    },
    [viewport.zoom, setViewport, setSelectedIds]
  );

  // Duplicate elements
  const handleDuplicate = useCallback(
    (toDuplicate: BoardElement[]) => {
      const idMap = new Map<string, string>();
      const offset = 30;

      // Ensure duplicated groups get their own fresh cohesive groupId
      const groupMap = new Map<string, string>();
      toDuplicate.forEach((el) => {
        if (el.groupId && !groupMap.has(el.groupId)) {
          groupMap.set(el.groupId, `group_${generateId()}`);
        }
      });

      const newElements: BoardElement[] = toDuplicate.map((el) => {
        const newId = generateId();
        idMap.set(el.id, newId);
        return {
          ...el,
          id: newId,
          groupId: el.groupId ? groupMap.get(el.groupId) : undefined,
          x: el.x + offset,
          y: el.y + offset,
          zIndex: (el.zIndex || 10) + 1,
        };
      });

      newElements.forEach((el) => createElement(el));
      setSelectedIds(newElements.map((el) => el.id));
    },
    [createElement]
  );

  // Group elements together
  const handleGroup = useCallback(
    (idsToGroup?: string[]) => {
      const targetIds = idsToGroup || selectedIds;
      if (targetIds.length < 2) return;
      const newGroupId = `group_${generateId()}`;
      const toGroup = elements.filter((el) => targetIds.includes(el.id));
      const updated = toGroup.map((el) => ({ ...el, groupId: newGroupId }));
      batchUpdateElements(updated);
      setSelectedIds(targetIds);
    },
    [selectedIds, elements, batchUpdateElements]
  );

  // Ungroup elements
  const handleUngroup = useCallback(
    (idsToUngroup?: string[]) => {
      const targetIds = idsToUngroup || selectedIds;
      if (targetIds.length === 0) return;
      const selectedGrouped = elements.filter(
        (el) => targetIds.includes(el.id) && el.groupId
      );
      if (selectedGrouped.length === 0) return;
      const targetGroupIds = new Set(selectedGrouped.map((el) => el.groupId!));
      const allMembers = elements.filter(
        (el) => el.groupId && targetGroupIds.has(el.groupId)
      );
      const updated = allMembers.map((el) => ({ ...el, groupId: undefined }));
      batchUpdateElements(updated);
    },
    [selectedIds, elements, batchUpdateElements]
  );

  // Add emoji reaction
  const handleAddReaction = useCallback(
    (elementId: string, emoji: string) => {
      const target = elements.find((el) => el.id === elementId);
      if (!target) return;
      const currentReactions = { ...(target.reactions || {}) };
      currentReactions[emoji] = (currentReactions[emoji] || 0) + 1;
      updateElement(elementId, { reactions: currentReactions });
    },
    [elements, updateElement]
  );

  // Convert Freehand Stroke to Vector Path
  const handleConvertToVector = useCallback(
    (elementId: string) => {
      const el = elements.find((e) => e.id === elementId);
      if (!el || (el.type !== "freehand" && el.type !== "draw")) return;
      const converted = convertFreehandToVectorPath(el);
      deleteElements([elementId]);
      createElement(converted);
      setSelectedIds([converted.id]);
      setActiveTool("vector-node");
      setShowVectorToolbar(true);
    },
    [elements, deleteElements, createElement]
  );

  // Convert Primitive Shape to Vector Path
  const handleConvertToPath = useCallback(
    (elementId: string) => {
      const el = elements.find((e) => e.id === elementId);
      if (!el || el.type !== "shape") return;
      const { nodes, closed } = shapeToVectorNodes(
        el.shapeType || "rect",
        el.x,
        el.y,
        el.width,
        el.height
      );
      const converted: BoardElement = {
        id: generateId("vec"),
        type: "vectorPath",
        x: el.x,
        y: el.y,
        width: el.width,
        height: el.height,
        nodes,
        closed,
        vectorStyle: {
          fill: el.fillColor || null,
          stroke: el.strokeColor || "#0f172a",
          strokeWidth: el.strokeWidth || 2,
          strokeCap: "round",
          strokeJoin: "round",
          opacity: 1,
        },
        fillColor: el.fillColor || undefined,
        strokeColor: el.strokeColor || "#0f172a",
        strokeWidth: el.strokeWidth || 2,
        zIndex: el.zIndex || 15,
      };
      deleteElements([elementId]);
      createElement(converted);
      setSelectedIds([converted.id]);
      setActiveTool("vector-node");
      setShowVectorToolbar(true);
    },
    [elements, deleteElements, createElement]
  );

  // Perform Boolean Path Operation (Union, Subtract, Intersect, Exclude)
  const handleBooleanOperation = useCallback(
    (op: BooleanOperation) => {
      const selected = elements.filter((el) => selectedIds.includes(el.id) && el.type === "vectorPath");
      if (selected.length < 2) return;
      const result = performBooleanPathOperation(op, selected);
      if (result) {
        deleteElements(selected.map((s) => s.id));
        createElement(result);
        setSelectedIds([result.id]);
      }
    },
    [elements, selectedIds, deleteElements, createElement]
  );

  // Flatten / Rasterize Vector or Freehand Elements to Image
  const handleRasterize = useCallback(
    async (targetElements: BoardElement[]) => {
      if (targetElements.length === 0) return;
      const res = await rasterizeElementsToDataUrl(targetElements);
      if (!res) return;

      const imageEl: BoardElement = {
        id: generateId("img"),
        type: "image",
        x: res.x,
        y: res.y,
        width: res.width,
        height: res.height,
        imageUrl: res.dataUrl,
        title: "Flattened Vector/Drawing",
        zIndex: Math.max(...targetElements.map((e) => e.zIndex || 10), 10) + 1,
      };

      deleteElements(targetElements.map((e) => e.id));
      createElement(imageEl);
      setSelectedIds([imageEl.id]);
      setActiveTool("select");
    },
    [deleteElements, createElement]
  );

  // Apply template
  const handleApplyTemplate = useCallback(
    (templateElements: BoardElement[], mode: "replace" | "add") => {
      if (mode === "replace") {
        replaceBoard(templateElements);
      } else {
        templateElements.forEach((el) => createElement(el));
      }
      setTimeout(handleFitToScreen, 100);
    },
    [createElement, replaceBoard, handleFitToScreen]
  );

  // Export board as JSON
  const handleExportJson = useCallback(() => {
    const data = {
      title: boardTitle,
      version: 1,
      createdAt: new Date().toISOString(),
      elements,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${boardTitle.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [boardTitle, elements]);

  // Import board from JSON
  const handleImportJson = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (parsed && Array.isArray(parsed.elements)) {
            replaceBoard(parsed.elements);
            if (parsed.title) setBoardTitle(parsed.title);
            setTimeout(handleFitToScreen, 150);
          }
        } catch (err) {
          console.error("Invalid JSON board file", err);
        }
      };
      reader.readAsText(file);
    },
    [replaceBoard, handleFitToScreen]
  );

  // Advanced Multi-Format Whiteboard Exporter
  const handleExportWithOptions = useCallback(
    (options: ExportOptions) => {
      let targetElements = elements;
      if (options.scope === "selected" && selectedElements.length > 0) {
        targetElements = selectedElements;
      } else if (options.scope === "viewport") {
        const vpBounds = {
          x: -viewport.x / viewport.zoom,
          y: -viewport.y / viewport.zoom,
          width: window.innerWidth / viewport.zoom,
          height: window.innerHeight / viewport.zoom,
        };
        targetElements = elements.filter(
          (el) =>
            !(
              el.x + el.width < vpBounds.x ||
              el.x > vpBounds.x + vpBounds.width ||
              el.y + el.height < vpBounds.y ||
              el.y > vpBounds.y + vpBounds.height
            )
        );
        if (targetElements.length === 0) targetElements = elements;
      }

      if (targetElements.length === 0) return;

      const filename = `${boardTitle.toLowerCase().replace(/\s+/g, "-") || "whiteboard"}-${Date.now()}`;

      // 1. JSON Board Archive
      if (options.format === "json") {
        const dataStr =
          "data:text/json;charset=utf-8," +
          encodeURIComponent(
            JSON.stringify(
              {
                version: 2,
                title: boardTitle,
                exportedAt: new Date().toISOString(),
                scope: options.scope,
                elements: targetElements,
              },
              null,
              2
            )
          );
        const a = document.createElement("a");
        a.href = dataStr;
        a.download = `${filename}.json`;
        a.click();
        return;
      }

      const bounds = computeSelectionBounds(targetElements);
      if (!bounds) return;

      const pad = 60;
      const baseW = Math.round(bounds.width + pad * 2);
      const baseH = Math.round(bounds.height + pad * 2);

      // 2. SVG Vector Export
      if (options.format === "svg") {
        let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${baseW} ${baseH}" width="${baseW}" height="${baseH}">\n`;
        if (!options.transparentBg) {
          svg += `  <rect width="100%" height="100%" fill="${isDarkMode ? "#0F172A" : "#F8FAFC"}"/>\n`;
        }
        targetElements.forEach((el) => {
          const rx = Math.round(el.x - bounds.x + pad);
          const ry = Math.round(el.y - bounds.y + pad);
          if (el.type === "sticky") {
            svg += `  <rect x="${rx}" y="${ry}" width="${el.width}" height="${el.height}" rx="8" fill="${el.color || "#fef08a"}" stroke="#cbd5e1" stroke-width="1"/>\n`;
            if (el.content) {
              svg += `  <text x="${rx + 12}" y="${ry + 24}" font-family="sans-serif" font-size="14" fill="#1e293b">${el.content.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>\n`;
            }
          } else if (el.type === "shape") {
            if (el.shapeType === "circle") {
              svg += `  <circle cx="${rx + el.width / 2}" cy="${ry + el.height / 2}" r="${Math.min(el.width, el.height) / 2}" fill="${el.fillColor || "#ffffff"}" stroke="${el.strokeColor || "#334155"}" stroke-width="${el.strokeWidth || 2}"/>\n`;
            } else {
              svg += `  <rect x="${rx}" y="${ry}" width="${el.width}" height="${el.height}" rx="6" fill="${el.fillColor || "#ffffff"}" stroke="${el.strokeColor || "#334155"}" stroke-width="${el.strokeWidth || 2}"/>\n`;
            }
            if (el.content) {
              svg += `  <text x="${rx + el.width / 2}" y="${ry + el.height / 2 + 5}" font-family="sans-serif" font-size="13" font-weight="bold" fill="${el.color || "#1e293b"}" text-anchor="middle">${el.content.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>\n`;
            }
          } else if (el.type === "text" && el.content) {
            svg += `  <text x="${rx}" y="${ry + 18}" font-family="sans-serif" font-size="${el.fontSize || 16}" fill="${el.color || "#1e293b"}">${el.content.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>\n`;
          } else if (el.type === "frame") {
            svg += `  <rect x="${rx}" y="${ry}" width="${el.width}" height="${el.height}" fill="${el.fillColor || "none"}" stroke="${el.strokeColor || "#94a3b8"}" stroke-width="2" stroke-dasharray="6,6"/>\n`;
            svg += `  <text x="${rx + 10}" y="${ry - 8}" font-family="sans-serif" font-size="12" font-weight="bold" fill="#64748b">${(el.title || "Frame").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>\n`;
          } else if ((el.type === "freehand" || el.type === "draw") && (el.strokePoints || el.points)) {
            const pts = el.strokePoints || el.points || [];
            if (pts.length > 1) {
              const d = pts.reduce((acc, p, idx) => `${acc} ${idx === 0 ? "M" : "L"} ${rx + (p.x - el.x)} ${ry + (p.y - el.y)}`, "");
              svg += `  <path d="${d}" fill="none" stroke="${el.strokeColor || el.color || "#3b82f6"}" stroke-width="${el.strokeWidth || 3}" stroke-linecap="round" stroke-linejoin="round"/>\n`;
            }
          }
        });
        svg += `</svg>`;
        const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${filename}.svg`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }

      // 3. High-Resolution PNG Export
      const scale = options.scale || 2;
      const canvas = document.createElement("canvas");
      canvas.width = baseW * scale;
      canvas.height = baseH * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.scale(scale, scale);

      if (!options.transparentBg) {
        ctx.fillStyle = isDarkMode ? "#0f172a" : "#f8fafc";
        ctx.fillRect(0, 0, baseW, baseH);

        // Dot grid
        ctx.fillStyle = isDarkMode ? "#334155" : "#e2e8f0";
        for (let x = 0; x < baseW; x += 24) {
          for (let y = 0; y < baseH; y += 24) {
            ctx.beginPath();
            ctx.arc(x, y, 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      targetElements.forEach((el) => {
        const rx = el.x - bounds.x + pad;
        const ry = el.y - bounds.y + pad;

        if (el.type === "frame") {
          ctx.strokeStyle = el.strokeColor || "#94a3b8";
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.fillStyle = el.fillColor || "#ffffff";
          ctx.fillRect(rx, ry, el.width, el.height);
          ctx.strokeRect(rx, ry, el.width, el.height);
          ctx.setLineDash([]);
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(rx, ry - 24, 160, 24);
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 11px sans-serif";
          ctx.fillText(el.title || "Frame", rx + 8, ry - 8);
        } else if (el.type === "sticky") {
          ctx.fillStyle = el.color || "#fef08a";
          ctx.shadowColor = "rgba(0,0,0,0.1)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 4;
          ctx.beginPath();
          ctx.roundRect(rx, ry, el.width, el.height, 8);
          ctx.fill();
          ctx.shadowColor = "transparent";

          ctx.fillStyle = "#1e293b";
          ctx.font = "500 13px sans-serif";
          const lines = (el.content || "").split("\n");
          let lineY = ry + 24;
          lines.forEach((line) => {
            ctx.fillText(line, rx + 12, lineY);
            lineY += 18;
          });
        } else if (el.type === "shape") {
          ctx.fillStyle = el.fillColor || "#ffffff";
          ctx.strokeStyle = el.strokeColor || "#334155";
          ctx.lineWidth = el.strokeWidth || 2;
          ctx.beginPath();
          if (el.shapeType === "circle") {
            ctx.ellipse(rx + el.width / 2, ry + el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2);
          } else {
            ctx.roundRect(rx, ry, el.width, el.height, 8);
          }
          ctx.fill();
          ctx.stroke();

          if (el.content) {
            ctx.fillStyle = el.color || "#1e293b";
            ctx.font = "bold 13px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(el.content, rx + el.width / 2, ry + el.height / 2 + 5);
            ctx.textAlign = "left";
          }
        } else if (el.type === "text" && el.content) {
          ctx.fillStyle = el.color || (isDarkMode ? "#f8fafc" : "#1e293b");
          ctx.font = `${el.fontSize || 16}px sans-serif`;
          ctx.fillText(el.content, rx, ry + (el.fontSize || 16));
        } else if ((el.type === "freehand" || el.type === "draw") && (el.strokePoints || el.points)) {
          const pts = el.strokePoints || el.points || [];
          if (pts.length > 1) {
            ctx.strokeStyle = el.strokeColor || el.color || "#3b82f6";
            ctx.lineWidth = el.strokeWidth || 3;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.beginPath();
            pts.forEach((p, idx) => {
              const px = rx + (p.x - el.x);
              const py = ry + (p.y - el.y);
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
          }
        }
      });

      const a = document.createElement("a");
      a.download = `${filename}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    },
    [elements, selectedElements, viewport, boardTitle, isDarkMode]
  );

  // Export board as PNG image
  const handleExportPng = useCallback(() => {
    handleExportWithOptions({
      format: "png",
      scale: 2,
      scope: "all",
      transparentBg: false,
    });
  }, [handleExportWithOptions]);

  // Export board as SVG vector
  const handleExportSvg = useCallback(() => {
    handleExportWithOptions({
      format: "svg",
      scale: 1,
      scope: "all",
      transparentBg: false,
    });
  }, [handleExportWithOptions]);

  // Object Alignment
  const handleAlign = useCallback((dir: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    if (selectedElements.length < 2) return;
    const bounds = computeSelectionBounds(selectedElements);
    if (!bounds) return;

    const updated = selectedElements.map((el) => {
      let newX = el.x;
      let newY = el.y;
      if (dir === "left") newX = bounds.x;
      else if (dir === "center") newX = bounds.x + (bounds.width - el.width) / 2;
      else if (dir === "right") newX = bounds.x + bounds.width - el.width;
      else if (dir === "top") newY = bounds.y;
      else if (dir === "middle") newY = bounds.y + (bounds.height - el.height) / 2;
      else if (dir === "bottom") newY = bounds.y + bounds.height - el.height;
      return { ...el, x: newX, y: newY };
    });
    batchUpdateElements(updated);
  }, [selectedElements, batchUpdateElements]);

  // Object Distribution
  const handleDistribute = useCallback((axis: "horizontal" | "vertical") => {
    if (selectedElements.length < 3) return;
    const sorted = [...selectedElements].sort((a, b) => axis === "horizontal" ? a.x - b.x : a.y - b.y);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (axis === "horizontal") {
      const totalSpan = (last.x + last.width) - first.x;
      const totalElementsWidth = sorted.reduce((sum, el) => sum + el.width, 0);
      const gap = (totalSpan - totalElementsWidth) / (sorted.length - 1);
      let curX = first.x;
      const updated = sorted.map((el) => {
        const res = { ...el, x: curX };
        curX += el.width + gap;
        return res;
      });
      batchUpdateElements(updated);
    } else {
      const totalSpan = (last.y + last.height) - first.y;
      const totalElementsHeight = sorted.reduce((sum, el) => sum + el.height, 0);
      const gap = (totalSpan - totalElementsHeight) / (sorted.length - 1);
      let curY = first.y;
      const updated = sorted.map((el) => {
        const res = { ...el, y: curY };
        curY += el.height + gap;
        return res;
      });
      batchUpdateElements(updated);
    }
  }, [selectedElements, batchUpdateElements]);

  // Layer ordering
  const handleBringToFront = useCallback(() => {
    if (selectedElements.length === 0) return;
    const maxZ = Math.max(...elements.map((e) => e.zIndex || 1), 1);
    const updated = selectedElements.map((el, i) => ({ ...el, zIndex: maxZ + 1 + i }));
    batchUpdateElements(updated);
  }, [selectedElements, elements, batchUpdateElements]);

  const handleSendToBack = useCallback(() => {
    if (selectedElements.length === 0) return;
    const minZ = Math.min(...elements.map((e) => e.zIndex || 1), 1);
    const updated = selectedElements.map((el, i) => ({ ...el, zIndex: Math.max(1, minZ - selectedElements.length + i) }));
    batchUpdateElements(updated);
  }, [selectedElements, elements, batchUpdateElements]);

  const handleBringForward = useCallback(() => {
    if (selectedElements.length === 0) return;
    const updated = selectedElements.map((el) => ({ ...el, zIndex: (el.zIndex || 1) + 1 }));
    batchUpdateElements(updated);
  }, [selectedElements, batchUpdateElements]);

  const handleSendBackward = useCallback(() => {
    if (selectedElements.length === 0) return;
    const updated = selectedElements.map((el) => ({ ...el, zIndex: Math.max(1, (el.zIndex || 1) - 1) }));
    batchUpdateElements(updated);
  }, [selectedElements, batchUpdateElements]);

  const handleLockSelected = useCallback(() => {
    if (selectedElements.length === 0) return;
    const anyUnlocked = selectedElements.some((e) => !e.locked);
    const updated = selectedElements.map((el) => ({ ...el, locked: anyUnlocked }));
    batchUpdateElements(updated);
  }, [selectedElements, batchUpdateElements]);

  const handleInsertTool = useCallback((tool: ToolType, shapeType?: ShapeType) => {
    setActiveTool(tool);
    if (shapeType) setSelectedShapeType(shapeType);
    if (tool === "draw" || tool === "eraser") {
      setRailMode("draw");
    } else if (tool.startsWith("vector")) {
      setRailMode("vector");
    } else {
      setRailMode("select");
    }
  }, []);

  // Reset board
  const handleResetBoard = useCallback(() => {
    if (window.confirm("Are you sure you want to reset the whiteboard to default state?")) {
      fetch("/api/board/reset", { method: "POST" })
        .then((res) => res.json())
        .then(() => {
          window.location.reload();
        })
        .catch(() => {});
    }
  }, []);

  // Frame slides for presentation mode (scoped to active page)
  const frames = elements.filter((el) => el.type === "frame");

  // UI-08: Board Pages actions (all persisted via existing board storage)
  const handleSwitchPage = useCallback((targetPageId: string) => {
    if (!targetPageId || targetPageId === resolvedActivePageId) return;
    const outgoingViewport = latestViewportRef.current;
    pageViewportsRef.current.set(resolvedActivePageId, outgoingViewport);

    const targetMeta = boardPagesRef.current.find((p) => p.id === targetPageId);
    const nextViewport =
      pageViewportsRef.current.get(targetPageId) ||
      targetMeta?.viewport || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
        zoom: 1.0,
      };

    restoredPageViewportForRef.current = `${boardId}:${targetPageId}`;
    setSelectedIds([]);
    setEditingId(null);
    setCurrentSlideIndex(0);
    setActivePageId(targetPageId);
    setHistoryPage(targetPageId);
    setViewport(nextViewport);
  }, [boardId, resolvedActivePageId, setHistoryPage]);

  const handleCreatePage = useCallback(() => {
    const now = Date.now();
    const currentPages = boardPagesRef.current.map((p) =>
      p.id === resolvedActivePageId ? { ...p, viewport: latestViewportRef.current } : p
    );
    const newPage = {
      id: createPageId(),
      name: nextDefaultPageName(currentPages),
      order: currentPages.length,
      createdAt: now,
      updatedAt: now,
      viewport: { x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1.0 },
    };
    const nextPages = [...currentPages, newPage];
    pageViewportsRef.current.set(resolvedActivePageId, latestViewportRef.current);
    pageViewportsRef.current.set(newPage.id, newPage.viewport);
    savePageMeta(nextPages);
    restoredPageViewportForRef.current = `${boardId}:${newPage.id}`;
    setSelectedIds([]);
    setEditingId(null);
    setCurrentSlideIndex(0);
    setActivePageId(newPage.id);
    setHistoryPage(newPage.id);
    setViewport(newPage.viewport);
    setIsPageStripOpen(true);
  }, [boardId, resolvedActivePageId, savePageMeta, setHistoryPage]);

  const handleRenamePage = useCallback((targetPageId: string, rawName: string) => {
    const currentPages = boardPagesRef.current;
    const existing = currentPages.find((p) => p.id === targetPageId);
    if (!existing) return;
    const name = sanitizePageName(rawName, existing.name);
    if (name === existing.name) return;
    const nextPages = currentPages.map((p) =>
      p.id === targetPageId ? { ...p, name, updatedAt: Date.now() } : p
    );
    savePageMeta(nextPages);
  }, [savePageMeta]);

  const handleDuplicatePage = useCallback((sourcePageId: string) => {
    const currentPages = boardPagesRef.current.map((p) =>
      p.id === resolvedActivePageId ? { ...p, viewport: latestViewportRef.current } : p
    );
    const sourceIndex = currentPages.findIndex((p) => p.id === sourcePageId);
    if (sourceIndex === -1) return;
    const sourcePage = currentPages[sourceIndex];
    const sourceElements = filterElementsForPage(allBoardElements, sourcePageId, legacyPageId);
    const now = Date.now();
    const newPageId = createPageId();
    const clonedElements = duplicatePageElements(sourceElements, newPageId);
    const copiedViewport = pageViewportsRef.current.get(sourcePageId) || sourcePage.viewport || {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      zoom: 1.0,
    };
    const newPage = {
      id: newPageId,
      name: sanitizePageName(`${sourcePage.name} Copy`, nextDefaultPageName(currentPages)),
      order: sourceIndex + 1,
      createdAt: now,
      updatedAt: now,
      viewport: { ...copiedViewport },
    };
    const nextPages = [
      ...currentPages.slice(0, sourceIndex + 1),
      newPage,
      ...currentPages.slice(sourceIndex + 1),
    ].map((p, idx) => ({ ...p, order: idx }));

    pageViewportsRef.current.set(newPageId, newPage.viewport);
    duplicatePageState(clonedElements, nextPages);
    restoredPageViewportForRef.current = `${boardId}:${newPageId}`;
    setSelectedIds([]);
    setEditingId(null);
    setCurrentSlideIndex(0);
    setActivePageId(newPageId);
    setHistoryPage(newPageId);
    setViewport(newPage.viewport);
  }, [boardId, resolvedActivePageId, allBoardElements, legacyPageId, duplicatePageState, setHistoryPage]);

  const handleReorderPages = useCallback((fromIndex: number, toIndex: number) => {
    const nextPages = reorderPagesList(boardPagesRef.current, fromIndex, toIndex);
    if (nextPages !== boardPagesRef.current) {
      savePageMeta(nextPages);
    }
  }, [savePageMeta]);

  const handleDeletePage = useCallback((targetPageId: string) => {
    const currentPages = boardPagesRef.current;
    if (currentPages.length <= 1) return;
    const targetIdx = currentPages.findIndex((p) => p.id === targetPageId);
    if (targetIdx === -1) return;
    const nextPages = currentPages
      .filter((p) => p.id !== targetPageId)
      .map((p, idx) => ({ ...p, order: idx }));

    const nextActivePage =
      targetPageId === resolvedActivePageId
        ? nextPages[Math.min(targetIdx, nextPages.length - 1)] || nextPages[0]
        : nextPages.find((p) => p.id === resolvedActivePageId) || nextPages[0];

    pageViewportsRef.current.delete(targetPageId);
    deletePageState(targetPageId, nextPages);

    if (nextActivePage && nextActivePage.id !== resolvedActivePageId) {
      const nextViewport =
        pageViewportsRef.current.get(nextActivePage.id) ||
        nextActivePage.viewport || {
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
          zoom: 1.0,
        };
      restoredPageViewportForRef.current = `${boardId}:${nextActivePage.id}`;
      setSelectedIds([]);
      setEditingId(null);
      setCurrentSlideIndex(0);
      setActivePageId(nextActivePage.id);
      setHistoryPage(nextActivePage.id);
      setViewport(nextViewport);
    }
  }, [boardId, resolvedActivePageId, deletePageState, setHistoryPage]);

  const handleSelectSlide = useCallback(
    (index: number) => {
      setCurrentSlideIndex(index);
      const frame = frames[index];
      if (frame) {
        const padding = 100;
        const availW = window.innerWidth - padding * 2;
        const availH = window.innerHeight - padding * 2;
        const zoom = Math.max(0.2, Math.min(1.4, Math.min(availW / frame.width, availH / frame.height)));
        const centerX = frame.x + frame.width / 2;
        const centerY = frame.y + frame.height / 2;
        setViewport({
          zoom,
          x: window.innerWidth / 2 - centerX * zoom,
          y: window.innerHeight / 2 - centerY * zoom,
        });
        setSelectedIds([frame.id]);
      }
    },
    [frames]
  );

  // Sync presentation slide navigation when broadcast by remote presenter
  useEffect(() => {
    if (syncedSlideIndex !== null && syncedSlideIndex !== currentSlideIndex) {
      handleSelectSlide(syncedSlideIndex);
    }
  }, [syncedSlideIndex, currentSlideIndex, handleSelectSlide]);

  // AI Assistant action applicator
  const handleApplyAiResult = useCallback(
    (action: string, result: any) => {
      if (!result) return;
      const originX = Math.round(viewport.x > 0 ? (window.innerWidth / 2 - viewport.x) / viewport.zoom : 200);
      const originY = Math.round(viewport.y > 0 ? (window.innerHeight / 2 - viewport.y) / viewport.zoom : 200);
      const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
      let nextZ = maxZ + 1;

      if (action === "summarize") {
        const title = result.title || "AI Board Summary";
        const summaryText = result.summary || "";
        const bullets: string[] = Array.isArray(result.bullets) ? result.bullets : [];
        const rawHtml = `
          <div style="font-family: inherit; padding: 6px;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #6366f1; letter-spacing: 0.05em; margin-bottom: 4px;">Executive Summary</div>
            <h3 style="font-size: 15px; font-weight: 700; color: #1e293b; margin: 0 0 8px 0;">${title}</h3>
            <p style="font-size: 12px; color: #475569; line-height: 1.5; margin: 0 0 10px 0;">${summaryText}</p>
            <div style="font-size: 11px; font-weight: 600; color: #334155; margin-bottom: 4px;">Key Insights:</div>
            <ul style="padding-left: 18px; margin: 0; font-size: 12px; color: #475569; line-height: 1.6;">
              ${bullets.map((b) => `<li>${b}</li>`).join("")}
            </ul>
          </div>
        `;
        const summaryCard: BoardElement = {
          id: generateId("card"),
          type: "html",
          x: originX,
          y: originY,
          width: 440,
          height: 320,
          title,
          zIndex: nextZ++,
          content: DOMPurify.sanitize(rawHtml, { ADD_ATTR: ["style"], ADD_TAGS: ["style"] }),
          rawHtml,
          htmlState: "live",
        };
        createElement(summaryCard);
        setSelectedIds([summaryCard.id]);
      } else if (action === "cluster" && Array.isArray(result.clusters)) {
        const createdIds: string[] = [];
        result.clusters.forEach((cluster: any, cIdx: number) => {
          const frameX = originX + cIdx * 320;
          const frameY = originY;
          const frameWidth = 290;
          const items: string[] = Array.isArray(cluster.items) ? cluster.items : [];
          const frameHeight = Math.max(260, 80 + items.length * 90);

          const frameEl: BoardElement = {
            id: generateId("frame"),
            type: "frame",
            title: cluster.name || `Cluster ${cIdx + 1}`,
            x: frameX,
            y: frameY,
            width: frameWidth,
            height: frameHeight,
            fillColor: isDarkMode ? "#1e293b" : "#f8fafc",
            strokeColor: cluster.color || "#3b82f6",
            strokeWidth: 2,
            zIndex: nextZ++,
          };
          createElement(frameEl);
          createdIds.push(frameEl.id);

          items.forEach((itemText: string, iIdx: number) => {
            const stickyEl: BoardElement = {
              id: generateId("note"),
              type: "sticky",
              content: itemText,
              x: frameX + 20,
              y: frameY + 50 + iIdx * 85,
              width: 250,
              height: 75,
              color: cluster.color || "#fef08a",
              zIndex: nextZ++,
              authorName: "AI Clustered",
            };
            createElement(stickyEl);
            createdIds.push(stickyEl.id);
          });
        });
        setSelectedIds(createdIds);
      } else if (action === "flowchart" && Array.isArray(result.steps)) {
        const stepIds: string[] = [];
        result.steps.forEach((step: any, idx: number) => {
          const sId = generateId("shape");
          stepIds.push(sId);
          const x = originX + idx * 210;
          const y = originY + (idx % 2 === 0 ? 0 : 30);

          const shapeEl: BoardElement = {
            id: sId,
            type: "shape",
            shapeType: step.shape || "rounded-rect",
            x,
            y,
            width: 160,
            height: 80,
            content: step.label || `Step ${idx + 1}`,
            fillColor: isDarkMode ? "#1e293b" : "#ffffff",
            strokeColor: "#3b82f6",
            strokeWidth: 2,
            zIndex: nextZ++,
          };
          createElement(shapeEl);

          if (idx > 0) {
            const prevId = stepIds[idx - 1];
            const connEl: BoardElement = {
              id: generateId("conn"),
              type: "connector",
              x: 0,
              y: 0,
              width: 0,
              height: 0,
              strokeColor: isDarkMode ? "#94a3b8" : "#64748b",
              strokeWidth: 2,
              arrowEnd: true,
              lineStyle: "orthogonal",
              startBinding: { elementId: prevId, anchor: "right" },
              endBinding: { elementId: sId, anchor: "left" },
              zIndex: nextZ++,
            };
            createElement(connEl);
          }
        });
        setSelectedIds(stepIds);
      } else if (action === "action_items" && Array.isArray(result.tasks)) {
        const createdIds: string[] = [];
        result.tasks.forEach((task: any, idx: number) => {
          const stickyEl: BoardElement = {
            id: generateId("note"),
            type: "sticky",
            content: `[ ] ${task.title || "Action Item"}\nPriority: ${task.priority || "Normal"}`,
            x: originX + (idx % 3) * 200,
            y: originY + Math.floor(idx / 3) * 150,
            width: 180,
            height: 130,
            color: task.priority === "High" ? "#fed7aa" : "#bbf7d0",
            zIndex: nextZ++,
            authorName: "AI Action Items",
          };
          createElement(stickyEl);
          createdIds.push(stickyEl.id);
        });
        setSelectedIds(createdIds);
      } else if (action === "generate_notes" && Array.isArray(result.notes)) {
        const createdIds: string[] = [];
        const colors = ["#fef08a", "#bae6fd", "#bbf7d0", "#fbcfe8", "#fed7aa"];
        result.notes.forEach((noteText: string, idx: number) => {
          const stickyEl: BoardElement = {
            id: generateId("note"),
            type: "sticky",
            content: noteText,
            x: originX + (idx % 3) * 210,
            y: originY + Math.floor(idx / 3) * 190,
            width: 190,
            height: 170,
            color: colors[idx % colors.length],
            zIndex: nextZ++,
            authorName: "AI Brainstorm",
          };
          createElement(stickyEl);
          createdIds.push(stickyEl.id);
        });
        setSelectedIds(createdIds);
      }
    },
    [viewport, elements, createElement, setSelectedIds, isDarkMode]
  );

  return (
    <div
      className="w-screen h-screen overflow-hidden relative transition-colors duration-200"
      style={{
        backgroundColor: "var(--su-bg-canvas)",
        color: "var(--su-text-primary)",
      }}
    >
      {/* Clean Board Mode Floating Indicator */}
      {isCleanBoardMode && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[250] flex items-center gap-2.5 px-4 py-1.5 rounded-full border foundry-glass-popover text-[var(--su-text-primary)] text-xs select-none pointer-events-auto animate-in fade-in slide-in-from-top-2">
          <span className="font-semibold tracking-wide">Clean Board Mode</span>
          <span className="opacity-40">•</span>
          <span className="text-[var(--su-text-secondary)]">
            Press <kbd className="font-mono bg-[var(--su-glass-bg-control)] px-1.5 py-0.5 rounded text-[11px] border border-[var(--su-border)] text-[var(--su-text-primary)]">`</kbd> to restore UI
          </span>
          <button
            onClick={() => setIsCleanBoardMode(false)}
            className="ml-1 p-1 rounded-full hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] transition-colors cursor-pointer"
            title="Exit Clean Board Mode"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Top Main Navigation Header */}
      {!isCleanBoardMode && (
        <Header
          boardId={boardId}
          boardTitle={boardTitle}
          setBoardTitle={setBoardTitle}
          boardsList={boardsList}
          isLoadingBoards={isLoadingBoards}
          onRefreshBoards={refreshBoards}
          thumbnailVersion={lastSavedAt || boardRevision || 0}
          onSelectBoard={(targetId) => switchBoard(targetId)}
          onNewBoard={() => createBoard()}
          onDeleteBoard={(targetId) => deleteBoard(targetId)}
          onDuplicateBoard={() => void duplicateBoard(boardId)}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={undo}
          onRedo={redo}
          activeUsers={activeUsers}
          currentUser={effectiveCurrentUser}
          onJumpToUser={handleJumpToUser}
          isAppMenuOpen={isAppMenuOpen}
          onAppMenuOpenChange={setIsAppMenuOpen}
          onOpenAccount={() => setAccountPanelState("open")}
          preventDrawerOutsideClose={isAccountPanelOpen}
          connectionStatus={connectionStatus}
          onExportPng={handleExportPng}
          onExportJson={handleExportJson}
          onImportJson={handleImportJson}
          onResetBoard={handleResetBoard}
          onOpenShortcuts={() => setShowShortcutsModal(true)}
          onOpenTemplates={() => setShowTemplatesModal(true)}
          viewMode={viewMode}
          onSelectViewMode={(mode) => setViewMode(mode)}
          onOpenHistory={() => setShowHistoryDrawer(true)}
          onOpenComments={() => setShowCommentsDrawer((prev) => !prev)}
          unresolvedCommentsCount={unresolvedCommentsCount}
          onToggleStickyNotes={handleToggleStickyNotes}
          isStickyNotesOpen={isStickyNotesOpen}
          onOpenAiAssistant={handleOpenPrimaryAI}
          onOpenHtmlUpload={() => setShowHtmlUploadModal(true)}
          onOpenSlateLibrary={() => window.dispatchEvent(new CustomEvent("foundry:open-slate-library"))}
          onInsertApplicationCard={handleInsertApplicationCard}
          isDarkMode={isDarkMode}
          onToggleDarkMode={handleToggleDarkMode}
          onOpenSearch={() => setShowSearchModal(true)}
          onTogglePropertiesPanel={() => setIsPropertiesPanelOpen((prev) => !prev)}
          isPropertiesPanelOpen={isPropertiesPanelOpen}
          followingUserId={followingUserId}
          onFollowUser={(id) => setFollowingUserId(id)}
          showPeerCursors={showPeerCursors}
          onToggleShowPeerCursors={() => setShowPeerCursors((prev) => !prev)}
          onOpenSettings={() => openSystemSettings("general")}
          onOpenStudentHub={() => setStudentHubRoute({ section: "overview", courseKey: null })}
          onSave={() => void handleSaveNow()}
          onSaveAs={() => void handleSaveAs()}
          onCreateCheckpoint={() => void handleCreateCheckpoint()}
          onOpenVersionHistory={() => openSaveRecovery("history")}
          onOpenRecoveryCenter={() => openSaveRecovery("recovery")}
          onOpenSaveSettings={() => openSaveRecovery("settings")}
          selectedElements={selectedElements}
          onSelectAll={() => setSelectedIds(elements.map((e) => e.id))}
          onDeleteSelected={() => deleteElements(selectedIds)}
          onDuplicateSelected={() => handleDuplicate(selectedElements)}
          onGroupSelected={handleGroup}
          onUngroupSelected={handleUngroup}
          onLockSelected={handleLockSelected}
          onBringToFront={handleBringToFront}
          onSendToBack={handleSendToBack}
          onBringForward={handleBringForward}
          onSendBackward={handleSendBackward}
          onAlign={handleAlign}
          onDistribute={handleDistribute}
          onInsertTool={handleInsertTool}
          gridEnabled={gridEnabled}
          onToggleGrid={() => handleSetGridEnabled((prev) => !prev)}
          onOpenWallpaperPicker={() => setShowWallpaperModal(true)}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((prev) => !prev)}
          guidesEnabled={guidesEnabled}
          onToggleGuides={() => setGuidesEnabled((prev) => !prev)}
          showMinimap={showMinimap}
          onToggleMinimap={() => setShowMinimap((prev) => !prev)}
          onZoomIn={() => setViewport((prev) => ({ ...prev, zoom: Math.min(5, prev.zoom * 1.2) }))}
          onZoomOut={() => setViewport((prev) => ({ ...prev, zoom: Math.max(0.1, prev.zoom / 1.2) }))}
          onResetZoom={handleResetZoom}
          onFitBoard={handleFitToScreen}
          isCleanBoardMode={isCleanBoardMode}
          onToggleCleanBoard={() => setIsCleanBoardMode((prev) => !prev)}
          onExportSvg={handleExportSvg}
          onOpenExportModal={() => setShowExportModal(true)}
          onConvertToVector={() => {
            if (selectedElements.length > 0) handleConvertToVector(selectedElements[0].id);
          }}
          onRasterize={() => handleRasterize(selectedElements)}
          onApplyAiResult={handleApplyAiResult}
        />
      )}

      {/* Undo Conflict Notification Banner */}
      {conflictNotice && (
        <div
          id="undo-conflict-notice"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[250] flex items-center gap-3 px-4 py-3 rounded-[14px] border foundry-glass-popover text-[var(--su-text-primary)] border-amber-500/40 max-w-xl transition-all"
        >
          <div className="p-1.5 rounded-full bg-amber-500/20 text-amber-500 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-500">
              Undo Conflict Detected
            </div>
            <div className="text-sm text-[var(--su-text-secondary)] truncate mt-0.5">
              {conflictNotice.message}
            </div>
          </div>
          {conflictNotice.conflictingElements && conflictNotice.conflictingElements.length > 0 && (
            <button
              id="jump-to-conflicting-element-btn"
              onClick={() => {
                const ids = conflictNotice.conflictingElements.map((e) => e.id);
                setSelectedIds(ids);
                const target = elements.find((e) => ids.includes(e.id));
                if (target) {
                  setViewport((prev) => ({
                    ...prev,
                    x: window.innerWidth / 2 - (target.x + target.width / 2) * prev.zoom,
                    y: window.innerHeight / 2 - (target.y + target.height / 2) * prev.zoom,
                  }));
                }
              }}
              className="text-xs font-medium px-2.5 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition-colors shrink-0"
            >
              Focus Object
            </button>
          )}
          <button
            id="dismiss-conflict-notice-btn"
            onClick={clearConflictNotice}
            className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors"
            title="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Left Floating Tool Palette */}
      {!isCleanBoardMode && (
        <Toolbar
          railMode={railMode}
          setRailMode={setRailMode}
          activeTool={activeTool}
          setActiveTool={(tool) => {
            setActiveTool(tool);
            if (tool === "draw" || tool === "eraser") {
              setRailMode("draw");
            } else if (tool.startsWith("vector")) {
              setRailMode("vector");
            } else {
              setRailMode("select");
            }
          }}
          selectionMode={selectionMode}
          setSelectionMode={setSelectionMode}
          selectedShapeType={selectedShapeType}
          setSelectedShapeType={handleSelectShapeType}
          selectedStickyColor={selectedStickyColor}
          setSelectedStickyColor={handleSelectStickyColor}
          selectedStickySize={selectedStickySize}
          setSelectedStickySize={handleSelectStickySize}
          selectedStickyStyle={selectedStickyStyle}
          setSelectedStickyStyle={handleSelectStickyStyle}
          selectedConnectorLineStyle={selectedConnectorLineStyle}
          setSelectedConnectorLineStyle={handleSelectConnectorLineStyle}
          selectedConnectorStrokeStyle={selectedConnectorStrokeStyle}
          setSelectedConnectorStrokeStyle={handleSelectConnectorStrokeStyle}
          selectedConnectorStrokeWidth={selectedConnectorStrokeWidth}
          setSelectedConnectorStrokeWidth={handleSelectConnectorStrokeWidth}
          selectedConnectorArrowStart={selectedConnectorArrowStart}
          setSelectedConnectorArrowStart={handleSelectConnectorArrowStart}
          selectedConnectorArrowEnd={selectedConnectorArrowEnd}
          setSelectedConnectorArrowEnd={handleSelectConnectorArrowEnd}
          selectedConnectorArrowHead={selectedConnectorArrowHead}
          setSelectedConnectorArrowHead={handleSelectConnectorArrowHead}
          selectedConnectorColor={selectedConnectorColor}
          setSelectedConnectorColor={handleSelectConnectorColor}
          selectedTextRole={selectedTextRole}
          setSelectedTextRole={handleSelectTextRole}
          selectedTextFontFamily={selectedTextFontFamily}
          setSelectedTextFontFamily={handleSelectTextFontFamily}
          selectedTextFontSize={selectedTextFontSize}
          setSelectedTextFontSize={handleSelectTextFontSize}
          selectedTextBold={selectedTextBold}
          setSelectedTextBold={handleSelectTextBold}
          selectedTextItalic={selectedTextItalic}
          setSelectedTextItalic={handleSelectTextItalic}
          selectedTextUnderline={selectedTextUnderline}
          setSelectedTextUnderline={handleSelectTextUnderline}
          selectedTextAlign={selectedTextAlign}
          setSelectedTextAlign={handleSelectTextAlign}
          selectedTextColor={selectedTextColor}
          setSelectedTextColor={handleSelectTextColor}
          onOpenTemplates={() => setShowTemplatesModal(true)}
          onOpenHtmlUpload={() => setShowHtmlUploadModal(true)}
          onOpenAiAssistant={handleOpenPrimaryAI}
          onOpenHistory={() => setShowHistoryDrawer(true)}
          onOpenComments={() => setShowCommentsDrawer((prev) => !prev)}
          unresolvedCommentsCount={unresolvedCommentsCount}
          onSendReactionBurst={sendReactionBurst}
          brush={brush}
          setBrush={setBrush}
          brushSize={brushSize}
          setBrushSize={handleSelectBrushSize}
          brushOpacity={brushOpacity}
          setBrushOpacity={handleSelectBrushOpacity}
          brushSmooth={brushSmooth}
          setBrushSmooth={setBrushSmooth}
          brushColor={brushColor}
          setBrushColor={handleSelectBrushColor}
          brushPressure={brushPressure}
          setBrushPressure={setBrushPressure}
          brushStabilize={brushStabilize}
          setBrushStabilize={setBrushStabilize}
          vectorFillColor={vectorFillColor}
          setVectorFillColor={handleSelectVectorFillColor}
          vectorStrokeColor={vectorStrokeColor}
          setVectorStrokeColor={handleSelectVectorStrokeColor}
          vectorStrokeWidth={vectorStrokeWidth}
          setVectorStrokeWidth={handleSelectVectorStrokeWidth}
          vectorStrokeCap={vectorStrokeCap}
          setVectorStrokeCap={handleSelectVectorStrokeCap}
          vectorStrokeJoin={vectorStrokeJoin}
          setVectorStrokeJoin={handleSelectVectorStrokeJoin}
          onBooleanOp={handleBooleanOperation}
          onConvertToPath={() => {
            if (selectedElements.length === 1 && selectedElements[0].type === "shape") {
              handleConvertToPath(selectedElements[0].id);
            }
          }}
          canConvertToPath={selectedElements.length === 1 && selectedElements[0].type === "shape"}
          canPerformBoolean={selectedElements.filter((el) => el.type === "vectorPath").length >= 2}
          onInsertApplicationCard={handleInsertApplicationCard}
          onToggleDrawingToolbar={() => setShowDrawingToolbar((prev) => !prev)}
          onToggleVectorToolbar={() => setShowVectorToolbar((prev) => !prev)}
          onToggleSystemConsole={eduController ? handleToggleSystemConsole : undefined}
          isSystemConsoleOpen={consoleOpen}
          showDrawingToolbar={showDrawingToolbar}
          showVectorToolbar={showVectorToolbar}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Floating Property Bar above selected element(s) */}
      {!isCleanBoardMode && (
        <PropertyBar
          selectedElements={selectedElements}
          elements={elements}
          viewport={viewport}
          onUpdate={updateElement}
          onBatchUpdate={batchUpdateElements}
          onDelete={deleteElements}
          onDuplicate={handleDuplicate}
          onAddReaction={handleAddReaction}
          onGroup={handleGroup}
          onUngroup={handleUngroup}
          onConvertToVector={handleConvertToVector}
          onConvertToPath={handleConvertToPath}
          onEditNodes={(id) => {
            setSelectedIds([id]);
            setActiveTool("vector-node");
            setRailMode("vector");
          }}
          onRasterize={handleRasterize}
          onEditHtml={(id) => {
            setEditingId(id);
            setShowHtmlUploadModal(true);
          }}
          onTogglePropertiesPanel={() => setIsPropertiesPanelOpen((prev) => !prev)}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Drawing Mode Floating Toolbar */}
      {!isCleanBoardMode && showDrawingToolbar && (
        <DrawingToolbar
          brush={brush}
          setBrush={setBrush}
          size={brushSize}
          setSize={setBrushSize}
          opacity={brushOpacity}
          setOpacity={setBrushOpacity}
          smooth={brushSmooth}
          setSmooth={setBrushSmooth}
          color={brushColor}
          setColor={setBrushColor}
          pressure={brushPressure}
          setPressure={setBrushPressure}
          stabilize={brushStabilize}
          setStabilize={setBrushStabilize}
          onClose={() => setShowDrawingToolbar(false)}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Vector Mode Floating Toolbar */}
      {!isCleanBoardMode && showVectorToolbar && (
        <VectorToolbar
          activeTool={activeTool}
          setActiveTool={setActiveTool}
          fillColor={vectorFillColor}
          setFillColor={setVectorFillColor}
          strokeColor={vectorStrokeColor}
          setStrokeColor={setVectorStrokeColor}
          strokeWidth={vectorStrokeWidth}
          setStrokeWidth={setVectorStrokeWidth}
          strokeCap={vectorStrokeCap}
          setStrokeCap={setVectorStrokeCap}
          strokeJoin={vectorStrokeJoin}
          setStrokeJoin={setVectorStrokeJoin}
          onBooleanOp={handleBooleanOperation}
          onConvertToPath={() => {
            if (selectedElements.length === 1 && selectedElements[0].type === "shape") {
              handleConvertToPath(selectedElements[0].id);
            }
          }}
          canConvertToPath={selectedElements.length === 1 && selectedElements[0].type === "shape"}
          canPerformBoolean={selectedElements.filter((el) => el.type === "vectorPath").length >= 2}
          onClose={() => setShowVectorToolbar(false)}
          isDarkMode={isDarkMode}
        />
      )}

      {/* Infinite Canvas Engine */}
      <Canvas
        boardId={boardId}
        elements={elements}
        viewport={viewport}
        setViewport={setViewport}
        activeTool={activeTool}
        setActiveTool={setActiveTool}
        selectionMode={selectionMode}
        selectedShapeType={selectedShapeType}
        setSelectedShapeType={setSelectedShapeType}
        selectedStickyColor={selectedStickyColor}
        selectedStickySize={selectedStickySize}
        selectedStickyStyle={selectedStickyStyle}
        selectedConnectorLineStyle={selectedConnectorLineStyle}
        selectedConnectorStrokeStyle={selectedConnectorStrokeStyle}
        selectedConnectorStrokeWidth={selectedConnectorStrokeWidth}
        selectedConnectorArrowStart={selectedConnectorArrowStart}
        selectedConnectorArrowEnd={selectedConnectorArrowEnd}
        selectedConnectorArrowHead={selectedConnectorArrowHead}
        selectedConnectorColor={selectedConnectorColor}
        selectedTextRole={selectedTextRole}
        selectedTextFontFamily={selectedTextFontFamily}
        selectedTextFontSize={selectedTextFontSize}
        selectedTextBold={selectedTextBold}
        selectedTextItalic={selectedTextItalic}
        selectedTextUnderline={selectedTextUnderline}
        selectedTextAlign={selectedTextAlign}
        selectedTextColor={selectedTextColor}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        editingId={editingId}
        setEditingId={setEditingId}
        onCreateElement={createElement}
        onUpdateElement={updateElement}
        onBatchUpdateElements={batchUpdateElements}
        onCommitOperation={recordCustomOperation}
        onDeleteElements={deleteElements}
        onDuplicateElements={handleDuplicate}
        onGroupElements={handleGroup}
        onUngroupElements={handleUngroup}
        onSendCursor={sendCursor}
        activeUsers={activeUsers}
        currentUser={currentUser}
        onAddReaction={handleAddReaction}
        viewMode={viewMode}
        setViewMode={setViewMode}
        onOpenUploadModal={() => setShowHtmlUploadModal(true)}
        isDarkMode={isDarkMode}
        gridEnabled={gridEnabled}
        snapEnabled={snapEnabled}
        guidesEnabled={guidesEnabled}
        brush={brush}
        setBrush={setBrush}
        brushSize={brushSize}
        setBrushSize={setBrushSize}
        brushOpacity={brushOpacity}
        brushSmooth={brushSmooth}
        brushColor={brushColor}
        setBrushColor={setBrushColor}
        brushPressure={brushPressure}
        brushStabilize={brushStabilize}
        vectorFillColor={vectorFillColor}
        vectorStrokeColor={vectorStrokeColor}
        setVectorStrokeColor={setVectorStrokeColor}
        vectorStrokeWidth={vectorStrokeWidth}
        vectorStrokeCap={vectorStrokeCap}
        vectorStrokeJoin={vectorStrokeJoin}
        onUndo={undo}
        onRedo={redo}
        onOpenShortcuts={() => setShowShortcutsModal(true)}
        onSave={() => void handleSaveNow()}
        onToggleCleanBoard={() => setIsCleanBoardMode((prev) => !prev)}
        isCleanBoardMode={isCleanBoardMode}
        onConvertToVector={handleConvertToVector}
        onConvertToPath={handleConvertToPath}
        onRasterize={handleRasterize}
        followingUserId={followingUserId}
        setFollowingUserId={setFollowingUserId}
        showPeerCursors={showPeerCursors}
        onOpenSearch={() => setShowSearchModal(true)}
        onOpenExportModal={() => setShowExportModal(true)}
        peerLaserPoints={peerLaserPoints}
        onSendLaserPoint={sendLaserPoint}
        activeReactions={activeReactions}
        onSendReactionBurst={sendReactionBurst}
      />

      {/* Presentation Mode Slide Navigation Bar */}
      {viewMode === "presentation" && (
        <PresentationBar
          frames={frames}
          currentSlideIndex={currentSlideIndex}
          onSelectSlide={handleSelectSlide}
          onExitPresentation={() => setViewMode("flat")}
          isDarkMode={isDarkMode}
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          onBroadcastSlide={sendPresentationSlide}
        />
      )}

      {/* Bottom Right Minimap Drawer (toggled from the StatusBar MINIMAP button) */}
      {!isCleanBoardMode && (
        <Minimap
          elements={elements}
          viewport={viewport}
          setViewport={setViewport}
          open={showMinimap}
          isDarkMode={isDarkMode}
          liftForPageStrip={isPageStripOpen && viewMode !== "presentation"}
        />
      )}

      {/* UI-08: Collapsible Horizontal Page Thumbnail Strip */}
      {!isCleanBoardMode && viewMode !== "presentation" && (
        <PageThumbnailStrip
          open={isPageStripOpen}
          pages={pagesWithElements}
          activePageId={resolvedActivePageId}
          theme={isDarkMode ? "dark" : "light"}
          onClose={() => setIsPageStripOpen(false)}
          onOpenOverview={() => setIsPageOverviewOpen(true)}
          onSelectPage={handleSwitchPage}
          onCreatePage={handleCreatePage}
          onRenamePage={handleRenamePage}
          onDuplicatePage={handleDuplicatePage}
          onReorderPages={handleReorderPages}
          onDeletePage={handleDeletePage}
        />
      )}

      {/* UI-08: Page Overview Grid Modal */}
      {!isCleanBoardMode && (
        <PageOverviewModal
          open={isPageOverviewOpen}
          boardTitle={boardTitle}
          pages={pagesWithElements}
          activePageId={resolvedActivePageId}
          theme={isDarkMode ? "dark" : "light"}
          onClose={() => setIsPageOverviewOpen(false)}
          onSelectPage={handleSwitchPage}
          onCreatePage={handleCreatePage}
          onRenamePage={handleRenamePage}
          onDuplicatePage={handleDuplicatePage}
          onReorderPages={handleReorderPages}
          onDeletePage={handleDeletePage}
        />
      )}

      {/* Bottom Status Bar */}
      {!isCleanBoardMode && (
        <StatusBar
          viewport={viewport}
          setViewport={setViewport}
          elements={elements}
          selectedElements={selectedElements}
          activeTool={activeTool}
          gridEnabled={gridEnabled}
          setGridEnabled={handleSetGridEnabled}
          snapEnabled={snapEnabled}
          setSnapEnabled={setSnapEnabled}
          guidesEnabled={guidesEnabled}
          setGuidesEnabled={setGuidesEnabled}
          showMinimap={showMinimap}
          setShowMinimap={setShowMinimap}
          viewMode={viewMode}
          setViewMode={setViewMode}
          connectionStatus={connectionStatus}
          activeUsersCount={Object.keys(activeUsers).length + 1}
          onFitToScreen={handleFitToScreen}
          onResetZoom={handleResetZoom}
          onToggleShortcuts={() => setShowShortcutsModal(true)}
          onOpenWallpaperPicker={() => setShowWallpaperModal(true)}
          saveStatus={effectiveSaveStatus}
          lastSavedAt={lastSavedAt}
          onOpenSaveRecovery={() => openSaveRecovery("settings")}
          isDarkMode={isDarkMode}
          pagesCount={boardPages.length}
          currentPageIndex={currentPageIndex}
          isPageStripOpen={isPageStripOpen}
          onTogglePageStrip={() => setIsPageStripOpen((prev) => !prev)}
          onOpenPageOverview={() => setIsPageOverviewOpen(true)}
        />
      )}

      {/* Precision Properties Inspector Panel (Right Sidebar) */}
      {!isCleanBoardMode && isPropertiesPanelOpen && (
        <PropertiesPanel
          selectedElements={selectedElements}
          elements={elements}
          viewport={viewport}
          setViewport={setViewport}
          onUpdateElement={updateElement}
          onBatchUpdateElements={batchUpdateElements}
          onDeleteElements={deleteElements}
          onDuplicateElements={handleDuplicate}
          onGroupElements={handleGroup}
          onUngroupElements={handleUngroup}
          onConvertToVector={handleConvertToVector}
          onConvertToPath={handleConvertToPath}
          onEditNodes={(id) => {
            setSelectedIds([id]);
            setActiveTool("vector-node");
            setShowVectorToolbar(true);
          }}
          onRasterize={handleRasterize}
          setSelectedIds={setSelectedIds}
          isOpen={isPropertiesPanelOpen}
          onClose={() => setIsPropertiesPanelOpen(false)}
          isDarkMode={isDarkMode}
          saveStatus={effectiveSaveStatus}
          lastSavedAt={lastSavedAt}
        />
      )}

      {/* Board Object Search Modal (Ctrl/Cmd + K) */}
      <BoardSearchModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        elements={elements}
        setViewport={setViewport}
        setSelectedIds={setSelectedIds}
        isDarkMode={isDarkMode}
      />

      {/* Templates Hub Modal */}
      <TemplatesModal
        isOpen={showTemplatesModal}
        onClose={() => setShowTemplatesModal(false)}
        onApplyTemplate={handleApplyTemplate}
        isDarkMode={isDarkMode}
      />

      {/* Keyboard Shortcuts Reference */}
      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
        isDarkMode={isDarkMode}
      />

      {/* History & Activity Log Drawer */}
      <HistoryDrawer
        isOpen={showHistoryDrawer}
        onClose={() => setShowHistoryDrawer(false)}
        history={activityHistory}
        onUndoMyAction={undo}
        onUndoBoardAction={undo}
        isDarkMode={isDarkMode}
      />

      {/* Collaborative Comments & Discussion Threads Drawer */}
      <CommentsDrawer
        isOpen={showCommentsDrawer}
        onClose={() => setShowCommentsDrawer(false)}
        elements={elements}
        onSelectComment={handleSelectComment}
        onUpdateElement={updateElement}
        onDeleteElement={(id) => deleteElements([id])}
        onActivateCommentTool={() => {
          setActiveTool("comment");
          setShowCommentsDrawer(false);
        }}
        isDarkMode={isDarkMode}
      />

      {/* AI Assistant Modal */}
      <AiAssistantModal
        isOpen={showAiAssistantModal}
        onClose={() => setShowAiAssistantModal(false)}
        selectedElements={selectedElements}
        onApplyAiResult={handleApplyAiResult}
        isDarkMode={isDarkMode}
      />

      {/* HTML Upload and Markup Modal */}
      <HtmlUploadModal
        isOpen={showHtmlUploadModal}
        onClose={() => setShowHtmlUploadModal(false)}
        onInsertHtml={handleInsertHtmlCard}
        isDarkMode={isDarkMode}
      />

      {/* Advanced Board Export Modal */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
        elements={elements}
        selectedIds={selectedIds}
        viewport={viewport}
        onExport={handleExportWithOptions}
        boardTitle={boardTitle}
        isDarkMode={isDarkMode}
      />

      {/* Foundry Settings & System Center Modal */}
      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        initialTab={settingsInitialTab}
        elementsCount={elements.length}
        saveStatus={effectiveSaveStatus}
        lastSavedAt={lastSavedAt}
        saveErrors={saveErrors}
        pendingSaveCount={pendingSaveCount}
        boardId={boardId}
        elements={elements}
        lastSaveError={lastSaveError}
        boardRevision={boardRevision}
        connectionStatus={connectionStatus}
        onSaveNow={saveNow}
        onBoardChanged={handleBoardChanged}
        onOpenBoard={handleOpenBoard}
        saveRecoveryInitialView={saveRecoveryInitialView}
        onRecoveryStateChange={setRecoveryInProgress}
      />

      <StudentHubPanel
        open={studentHubRoute !== null}
        onClose={() => setStudentHubRoute(null)}
        initialSection={studentHubRoute?.section ?? "overview"}
        initialCourseKey={studentHubRoute?.courseKey ?? null}
      />
      {/* Education Settings embed host — mounts migrated system panels over
          the controller iframe's .es-main area (Settings Consolidation Phase 2) */}
      <EducationSettingsHost
        controller={eduController}
        panelProps={{
          boardId,
          elements,
          elementsCount: elements.length,
          saveStatus: effectiveSaveStatus,
          lastSavedAt,
          saveErrors,
          lastSaveError,
          pendingSaveCount,
          boardRevision,
          connectionStatus,
          onSaveNow: saveNow,
          onBoardChanged: handleBoardChanged,
          onOpenBoard: handleOpenBoard,
          saveRecoveryInitialView,
          onRecoveryStateChange: setRecoveryInProgress,
        }}
      />

      {/* Explicit Confirmation Modal for Mutating Google Workspace Operations */}
      <GoogleConfirmModal />

      {/* AI Tool Execution Approval Modal */}
      <AIApprovalModal isDarkMode={isDarkMode} />

      {/* Detached Workspace Sticky Notes Studio Panel */}
      <StickyNotesPanel />

      {/* Phase 2 — Slate Notes Library panel (document browsing & board insertion) */}
      <SlateNotesLibraryPanel />

      {/* Lesson / assignment Notebook — floating panel embedding the real FOUNDRY Notebook */}
      <LessonNotebookPanel />

      {/* Detached Workspace YouTube Learning Studio Module */}
      <YouTubeLearningStudio />

      {/* Unified FOUNDRY Glass Floating Application Host (UI-12) */}
      <FloatingAppsHost />

      {/* Integrated Foundry Account Login & Management Panel */}
      <AccountLoginPanel
        isOpen={isAccountPanelOpen}
        isDrawerOpen={isAppMenuOpen && !isCleanBoardMode}
        googleState={googleState}
        onClose={() => setAccountPanelState("dismissed")}
        onContinueAsGuest={() => {
          try {
            window.localStorage.setItem(GUEST_ACCESS_PREFERENCE_KEY, "true");
          } catch {}
          setAccountPanelState("dismissed");
        }}
        onOpenWorkspaceSettings={() => {
          setIsAppMenuOpen(false);
          openSystemSettings("google");
        }}
      />

      {/* Wallpaper & Canvas Atmosphere Modal */}
      <WallpaperPickerModal
        open={showWallpaperModal}
        onClose={() => setShowWallpaperModal(false)}
        onSyncGridToggle={setGridEnabled}
      />

      {/* Phase 2 — Slate Notes Library transient toast */}
      {slateToast && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[300] px-3 py-1.5 rounded-[10px] foundry-glass-popover border text-[11px] text-[var(--su-text-primary)] pointer-events-none">
          {slateToast}
        </div>
      )}
    </div>
  );

}
