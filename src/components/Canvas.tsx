import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { putNotebookPages } from "../services/slateLibrary/notebookPageStore";
import DOMPurify from "dompurify";
import { Code2, Sparkles } from "lucide-react";
import {
  BoardElement,
  Viewport,
  ToolType,
  ShapeType,
  Point,
  AnchorPosition,
  AnchorBinding,
  StrokePoint,
  VectorNode,
  BrushType,
  UserPresence,
  ViewMode,
  BoardOperation,
  LaserPoint,
  ReactionBurst,
  SlateDocumentReference,
  SelectionMode,
  ArrowHeadStyle,
  StickyStyle,
  StickySizePreset,
  FontFamilyPreset,
  LineStyle,
} from "../types";
import {
  createOperationId,
  createTransactionId,
} from "../utils/undoManager";
import {
  screenToWorld,
  worldToScreen,
  getNearestAnchor,
  getAnchorPoint,
  getConnectorEndpoint,
  getConnectorPath,
  getElementCenter,
  resolveConnectorEndpoints,
  computeConnectorSlots,
  curveHitsObstacles,
  routeOrthogonalAvoid,
  type RouteObstacle,
  computeSelectionBounds,
  isElementInBox,
  generateId,
} from "../utils/canvasMath";
import { getVisibleElements } from "../utils/canvas/visibility";
import {
  simplifyPoints,
  getSvgPathFromStrokePoints,
  vectorNodesToSvgPath,
  shapeToVectorNodes,
  computeVectorBounds,
} from "../utils/vectorMath";
import {
  type AlignmentGuide,
  hitTestFreehandStroke,
  hitTestVectorPath,
  findClosestVectorSegment,
  insertVectorNodeAt,
  snapPointToGrid,
  computeSnapResult,
  computeConstrainedBox,
  computeRotatedResize,
  getConnectorMidpointHandle,
  computeControlOffsetFromDrag,
} from "../utils/geometryTools";
import { ElementView, ConnectorView } from "./ElementView";
import { HtmlSourceModal } from "./HtmlSourceModal";
import { ContextMenu } from "./ContextMenu";
import { QuickToolRadialMenu } from "./QuickToolRadialMenu";
import { CanvasWorldPreviewSvg, CanvasPreviewHudBar } from "./canvas/CanvasPreviewLayer";
import { AISelectionToolbar } from "./canvas/AISelectionToolbar";
import { RelationshipInspector } from "./canvas/RelationshipInspector";
import { WorkflowConnectionMenu } from "./canvas/WorkflowConnectionMenu";
import { canvasIntelligenceService } from "../services/canvas/CanvasIntelligenceService";
import { layoutEngine } from "../services/canvas/LayoutEngine";
import { relationshipEngine } from "../services/canvas/RelationshipEngine";
import { resolveDocumentUrl, slateProviderLabel } from "../services/slateLibrary/SlateLibraryService";
import { documentSyncService } from "../services/slateLibrary/DocumentSyncService";
import { settingsManager, FoundrySettings } from "../services/SettingsManager";
import { CanvasWallpaperLayer } from "./CanvasWallpaperLayer";

interface CanvasProps {
  elements: BoardElement[];
  viewport: Viewport;
  setViewport: React.Dispatch<React.SetStateAction<Viewport>>;
  activeTool: ToolType;
  setActiveTool: (tool: ToolType) => void;
  selectionMode?: SelectionMode;
  selectedShapeType: ShapeType;
  setSelectedShapeType?: (shape: ShapeType) => void;
  selectedStickyColor: string;
  selectedStickySize?: StickySizePreset;
  selectedStickyStyle?: StickyStyle;
  selectedConnectorLineStyle?: LineStyle;
  selectedConnectorStrokeStyle?: "solid" | "dashed" | "dotted";
  selectedConnectorStrokeWidth?: number;
  selectedConnectorArrowStart?: boolean;
  selectedConnectorArrowEnd?: boolean;
  selectedConnectorArrowHead?: ArrowHeadStyle;
  selectedConnectorColor?: string;
  selectedTextRole?: "body" | "heading";
  selectedTextFontFamily?: FontFamilyPreset;
  selectedTextFontSize?: number;
  selectedTextBold?: boolean;
  selectedTextItalic?: boolean;
  selectedTextUnderline?: boolean;
  selectedTextAlign?: "left" | "center" | "right";
  selectedTextColor?: string;
  selectedIds: string[];
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  onCreateElement: (element: BoardElement) => void;
  onUpdateElement: (id: string, partial: Partial<BoardElement>, recordHistory?: boolean) => void;
  onBatchUpdateElements: (updated: BoardElement[], recordHistory?: boolean) => void;
  onCommitOperation?: (op: BoardOperation) => void;
  onDeleteElements: (ids: string[]) => void;
  onDuplicateElements: (elements: BoardElement[]) => void;
  onGroupElements?: (ids?: string[]) => void;
  onUngroupElements?: (ids?: string[]) => void;
  onSendCursor: (point: Point | null, selectedIds: string[]) => void;
  activeUsers: Record<string, UserPresence>;
  currentUser: { id: string; name: string; color: string };
  onAddReaction: (id: string, emoji: string) => void;
  viewMode?: ViewMode;
  setViewMode?: (mode: ViewMode) => void;
  onNotify?: (msg: string) => void;
  onOpenUploadModal?: () => void;
  brush?: BrushType;
  brushSize?: number;
  brushOpacity?: number;
  brushSmooth?: number;
  brushColor?: string;
  brushPressure?: boolean;
  brushStabilize?: boolean;
  vectorFillColor?: string | null;
  vectorStrokeColor?: string;
  vectorStrokeWidth?: number;
  vectorStrokeCap?: "round" | "butt" | "square";
  vectorStrokeJoin?: "round" | "miter" | "bevel";
  selectedNodeIndex?: number | null;
  setSelectedNodeIndex?: (idx: number | null) => void;
  isDarkMode?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onOpenShortcuts?: () => void;
  onSave?: () => void;
  onToggleCleanBoard?: () => void;
  isCleanBoardMode?: boolean;
  setBrush?: (brush: BrushType) => void;
  setBrushSize?: React.Dispatch<React.SetStateAction<number>> | ((size: number | ((prev: number) => number)) => void);
  setBrushColor?: (color: string) => void;
  setVectorStrokeColor?: (color: string) => void;
  onConvertToVector?: (id: string) => void;
  onConvertToPath?: (id: string) => void;
  onRasterize?: (elements: BoardElement[]) => void;
  followingUserId?: string | null;
  setFollowingUserId?: (id: string | null) => void;
  showPeerCursors?: boolean;
  onOpenSearch?: () => void;
  onOpenExportModal?: () => void;
  peerLaserPoints?: LaserPoint[];
  onSendLaserPoint?: (point: Point) => void;
  activeReactions?: ReactionBurst[];
  onSendReactionBurst?: (emoji: string, point?: Point) => void;
  gridEnabled?: boolean;
  snapEnabled?: boolean;
  guidesEnabled?: boolean;
  boardId?: string;
}

type DragMode =
  | "none"
  | "pan"
  | "move_elements"
  | "resize_element"
  | "rotate_element"
  | "marquee_select"
  | "create_connector"
  | "move_connector_endpoint"
  | "move_connector_midpoint"
  | "create_shape"
  | "create_frame"
  | "create_text"
  | "resize_corner_radius"
  | "freehand_draw"
  | "eraser"
  | "laser"
  | "vector_draw_shape"
  | "vector_pen_draw"
  | "move_vector_node"
  | "move_vector_handle";

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export const Canvas: React.FC<CanvasProps> = ({
  elements,
  viewport,
  setViewport,
  activeTool,
  setActiveTool,
  selectionMode = "single" as SelectionMode,
  selectedShapeType,
  setSelectedShapeType,
  selectedStickyColor,
  selectedStickySize = "standard" as StickySizePreset,
  selectedStickyStyle = "classic" as StickyStyle,
  selectedConnectorLineStyle = "curved" as LineStyle,
  selectedConnectorStrokeStyle = "solid" as "solid" | "dashed" | "dotted",
  selectedConnectorStrokeWidth = 2,
  selectedConnectorArrowStart = false,
  selectedConnectorArrowEnd = true,
  selectedConnectorArrowHead = "triangle" as ArrowHeadStyle,
  selectedConnectorColor = "#64748b",
  selectedTextRole = "body" as "body" | "heading",
  selectedTextFontFamily = "sans" as FontFamilyPreset,
  selectedTextFontSize = 16,
  selectedTextBold = false,
  selectedTextItalic = false,
  selectedTextUnderline = false,
  selectedTextAlign = "left" as "left" | "center" | "right",
  selectedTextColor,
  selectedIds,
  setSelectedIds,
  editingId,
  setEditingId,
  onCreateElement,
  onUpdateElement,
  onBatchUpdateElements,
  onCommitOperation,
  onDeleteElements,
  onDuplicateElements,
  onGroupElements,
  onUngroupElements,
  onSendCursor,
  activeUsers,
  currentUser,
  onAddReaction,
  viewMode,
  setViewMode,
  onNotify,
  onOpenUploadModal,
  brush = "pen",
  brushSize = 3,
  brushOpacity = 1,
  brushSmooth = 2,
  brushColor = "#0f172a",
  brushPressure = true,
  brushStabilize = true,
  vectorFillColor = null,
  vectorStrokeColor = "#0f172a",
  vectorStrokeWidth = 2,
  vectorStrokeCap = "round",
  vectorStrokeJoin = "round",
  selectedNodeIndex,
  setSelectedNodeIndex,
  isDarkMode = false,
  gridEnabled = true,
  snapEnabled = true,
  guidesEnabled = true,
  onUndo,
  onRedo,
  onOpenShortcuts,
  onSave,
  onToggleCleanBoard,
  isCleanBoardMode = false,
  setBrush,
  setBrushSize,
  setBrushColor,
  setVectorStrokeColor,
  onConvertToVector,
  onConvertToPath,
  onRasterize,
  followingUserId: propFollowingUserId,
  setFollowingUserId: propSetFollowingUserId,
  showPeerCursors = true,
  onOpenSearch,
  onOpenExportModal,
  peerLaserPoints = [],
  onSendLaserPoint,
  activeReactions = [],
  onSendReactionBurst,
  boardId = "default",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [liveSettings, setLiveSettings] = useState<FoundrySettings>(() => settingsManager.getSettings());
  useEffect(() => settingsManager.subscribe(setLiveSettings), []);
  const wallpaperCfg = liveSettings.wallpaper;
  const reducedMotion = liveSettings.appearance.reducedMotion;
  const dotSpacing = Math.max(12, liveSettings.canvas.gridDotSpacing || 28);
  const effectiveGridEnabled = gridEnabled && (wallpaperCfg?.gridVisible ?? true);
  const [relationshipInspectorOpen, setRelationshipInspectorOpen] = useState(false);
  // Connect / context-menu requests ask the inspector to preview candidate links (nothing is saved).
  const [relationshipSuggestRequest, setRelationshipSuggestRequest] = useState<{ nonce: number; targetIds: string[] } | null>(null);
  const requestRelationshipPreview = (targetIds: string[]) => {
    setRelationshipSuggestRequest((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, targetIds }));
    setRelationshipInspectorOpen(true);
  };

  // Phase 5 — document synchronization wiring (metadata-only, deduplicated).
  //  - Refresh on board open: check every referenced document once on mount.
  //  - Automatic refresh: periodic metadata check of watched (mounted-card)
  //    documents at the SettingsManager interval (defaults to the Slate host
  //    Notion cache window). Skipped while the tab is hidden or a canvas
  //    drag/resize is in progress (setSuspended below).
  useEffect(() => {
    const settings = settingsManager.getSettings().documentSync;
    if (!settings.refreshOnBoardOpen) return;
    const refs = elements
      .filter((el) => el.type === "document-card" && el.slateDocument)
      .map((el) => el.slateDocument!);
    if (refs.length > 0) void documentSyncService.refreshDocuments(refs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  useEffect(() => {
    const settings = settingsManager.getSettings().documentSync;
    if (!settings.autoRefresh) return;
    const intervalMs = Math.max(1, settings.refreshIntervalMinutes) * 60_000;
    const timer = window.setInterval(() => void documentSyncService.checkWatched(), intervalMs);
    return () => window.clearInterval(timer);
  }, []);

  // Collaborative Laser Pointer local trailing points
  const [localLaserPoints, setLocalLaserPoints] = useState<{ x: number; y: number; timestamp: number }[]>([]);

  // Periodically fade/purge old local laser trail points
  useEffect(() => {
    if (localLaserPoints.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setLocalLaserPoints((prev) => (prev.length === 0 ? prev : prev.filter((p) => now - p.timestamp < 1200)));
    }, 100);
    return () => clearInterval(timer);
  }, [localLaserPoints.length]);
  // Toast notification state
  const [localToast, setLocalToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);
  const showToast = useCallback((msg: string) => {
    setLocalToast(msg);
    if (onNotify) onNotify(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setLocalToast(null), 2400);
  }, [onNotify]);

  // Modal for viewing/editing raw HTML code
  const [inspectingHtmlElement, setInspectingHtmlElement] = useState<BoardElement | null>(null);

  // Mouse tracking for pasting right at world coordinates
  const lastMouseWorld = useRef<Point>({ x: 0, y: 0 });
  const lastMouseScreen = useRef<Point>({ x: window.innerWidth / 2, y: window.innerHeight / 2 });

  // Create sanitized HTML card helper
  const handleCreateHtmlCard = useCallback((rawHtml: string, worldPos: Point, title = "PASTED · HTML") => {
    const sanitized = DOMPurify.sanitize(rawHtml, {
      ADD_ATTR: ["target", "rel", "style", "class"],
      ADD_TAGS: ["style", "iframe"],
    });

    const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.zIndex)) : 0;
    const newCard: BoardElement = {
      id: generateId("html"),
      type: "html",
      x: Math.round(worldPos.x - 20),
      y: Math.round(worldPos.y - 20),
      width: 440,
      height: 320,
      zIndex: maxZ + 1,
      content: sanitized,
      rawHtml: rawHtml,
      title: title,
      sourceName: title,
      isRasterized: false,
    };

    onCreateElement(newCard);
    setSelectedIds([newCard.id]);
    showToast("Pasted HTML — sanitized and dropped onto the board.");
  }, [elements, onCreateElement, setSelectedIds, showToast]);

  // Paste listener for clipboard text/html, images, URLs, and files
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "textarea" || activeTag === "input") {
        return;
      }

      const cd = e.clipboardData;
      if (!cd) return;

      const pos = lastMouseWorld.current || { x: 0, y: 0 };

      // 1. Check if clipboard contains image items / screenshot data
      if (cd.items && cd.items.length > 0) {
        for (let i = 0; i < cd.items.length; i++) {
          const item = cd.items[i];
          if (item.type.indexOf("image") !== -1) {
            e.preventDefault();
            const blob = item.getAsFile();
            if (blob) {
              const reader = new FileReader();
              reader.onload = (ev) => {
                const dataUrl = ev.target?.result as string;
                if (dataUrl) {
                  const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
                  const newImg: BoardElement = {
                    id: generateId("img"),
                    type: "image",
                    x: Math.round(pos.x - 160),
                    y: Math.round(pos.y - 120),
                    width: 320,
                    height: 240,
                    imageUrl: dataUrl,
                    title: "Pasted Image",
                    zIndex: maxZ + 1,
                  };
                  onCreateElement(newImg);
                  setSelectedIds([newImg.id]);
                  showToast("Pasted image screenshot to whiteboard.");
                }
              };
              reader.readAsDataURL(blob);
              return;
            }
          }
        }
      }

      // 2. Check if clipboard files include HTML, images, or documents
      if (cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i++) {
          const file = cd.files[i];
          if (file.type.startsWith("image/")) {
            e.preventDefault();
            const reader = new FileReader();
            reader.onload = (ev) => {
              const dataUrl = ev.target?.result as string;
              if (dataUrl) {
                const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
                const newImg: BoardElement = {
                  id: generateId("img"),
                  type: "image",
                  x: Math.round(pos.x - 160),
                  y: Math.round(pos.y - 120),
                  width: 320,
                  height: 240,
                  imageUrl: dataUrl,
                  title: file.name,
                  zIndex: maxZ + 1,
                };
                onCreateElement(newImg);
                setSelectedIds([newImg.id]);
                showToast(`Pasted image: ${file.name}`);
              }
            };
            reader.readAsDataURL(file);
            return;
          } else if (file.name.endsWith(".html") || file.name.endsWith(".htm") || file.type.includes("html")) {
            e.preventDefault();
            const reader = new FileReader();
            reader.onload = (ev) => {
              const content = ev.target?.result as string;
              if (content) {
                handleCreateHtmlCard(content, pos, file.name);
              }
            };
            reader.readAsText(file);
            return;
          }
        }
      }

      const html = cd.getData("text/html");
      const text = cd.getData("text/plain");

      if (!html && !text) return;

      e.preventDefault();

      // 3. Rich HTML pasted from webpage
      if (html && html.trim().length > 0) {
        handleCreateHtmlCard(html, pos, "PASTED · HTML");
        return;
      }

      // 4. Check if text is a Web URL
      const trimmedText = (text || "").trim();
      if (/^https?:\/\/[^\s]+$/i.test(trimmedText)) {
        // Phase 2: supported document URLs (Notion pages, Google Docs) become
        // Slate document reference cards instead of generic link cards.
        let docHost = "";
        try { docHost = new URL(trimmedText).hostname.toLowerCase(); } catch {}
        if (/(^|\.)notion\.(so|site|com)$/.test(docHost) || (docHost === "docs.google.com" && /\/document\/d\//.test(trimmedText))) {
          e.preventDefault();
          void resolveDocumentUrl(trimmedText).then((res) => {
            if (res.ok && res.data?.reference) {
              window.dispatchEvent(
                new CustomEvent("foundry:insert-slate-documents", {
                  detail: { references: [res.data.reference], position: pos },
                })
              );
              showToast(`Placed ${res.data.reference.title || "document"} from ${slateProviderLabel(res.data.reference.provider)}`);
            } else {
              showToast(res.error || "Could not resolve document URL");
            }
          });
          return;
        }
        let domain = "Web Link";
        try {
          domain = new URL(trimmedText).hostname;
        } catch {}

        const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
        const newLink: BoardElement = {
          id: generateId("link"),
          type: "link",
          x: Math.round(pos.x - 140),
          y: Math.round(pos.y - 65),
          width: 280,
          height: 130,
          linkUrl: trimmedText,
          linkTitle: domain,
          linkDescription: `Web link to ${domain}`,
          zIndex: maxZ + 1,
        };
        onCreateElement(newLink);
        setSelectedIds([newLink.id]);
        showToast(`Created link card for ${domain}`);
        return;
      }

      // 5. Check if text is raw HTML code snippet
      if (trimmedText.startsWith("<") && (trimmedText.includes("</") || trimmedText.endsWith(">"))) {
        handleCreateHtmlCard(trimmedText, pos, "HTML Snippet");
        return;
      }

      // 6. Plain text -> Sticky note
      if (trimmedText) {
        const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
        const newSticky: BoardElement = {
          id: generateId("note"),
          type: "sticky",
          x: Math.round(pos.x - 90),
          y: Math.round(pos.y - 90),
          width: 180,
          height: 180,
          content: trimmedText,
          color: selectedStickyColor,
          zIndex: maxZ + 1,
          authorName: currentUser.name,
        };
        onCreateElement(newSticky);
        setSelectedIds([newSticky.id]);
        showToast("Created sticky note from clipboard text.");
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [handleCreateHtmlCard, elements, onCreateElement, setSelectedIds, selectedStickyColor, currentUser.name, showToast]);

  // Drag and drop files (images, HTML, documents) directly onto canvas
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // Phase 2: documents dragged from the Slate Notes Library (or the Slate
    // Notes navigator, which shares the same MIME type) become document cards.
    const slateNotesPayload = e.dataTransfer.getData("application/x-slate-notes");
    if (slateNotesPayload) {
      const rect = containerRef.current?.getBoundingClientRect();
      const screenX = e.clientX - (rect?.left || 0);
      const screenY = e.clientY - (rect?.top || 0);
      const worldPos = screenToWorld(screenX, screenY, viewport);
      try {
        const parsed = JSON.parse(slateNotesPayload);
        const docs = Array.isArray(parsed?.docs) ? parsed.docs : [];
        const refs: SlateDocumentReference[] = docs
          .map((d: any) => ({
            documentId: String(d?.documentId || d?.id || ""),
            provider: d?.provider || (d?.source === "local" ? "slate-notes" : d?.source === "google" ? "google-docs" : d?.source) || "slate-notes",
            title: String(d?.title || "Untitled document"),
            sourceUrl: d?.sourceUrl || d?.url || undefined,
            path: d?.path || undefined,
          }))
          .filter((r: SlateDocumentReference) => r.documentId);
        // Lesson Notebook pages carry a text snapshot so the card can render at once.
        const nbPages = docs.map((d: any) => d?.notebook).filter(Boolean);
        if (nbPages.length) putNotebookPages(nbPages);
        if (refs.length > 0) {
          window.dispatchEvent(
            new CustomEvent("foundry:insert-slate-documents", {
              detail: { references: refs, position: worldPos },
            })
          );
          showToast(`Placed ${refs.length} document${refs.length === 1 ? "" : "s"} on board`);
        }
      } catch {
        showToast("Could not read dropped Slate Notes document");
      }
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const rect = containerRef.current?.getBoundingClientRect();
      const screenX = e.clientX - (rect?.left || 0);
      const screenY = e.clientY - (rect?.top || 0);
      const worldPos = screenToWorld(screenX, screenY, viewport);

      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        const offset = i * 24;

        if (file.type.startsWith("image/")) {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            if (dataUrl) {
              const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
              const newImg: BoardElement = {
                id: generateId("img"),
                type: "image",
                x: Math.round(worldPos.x - 160 + offset),
                y: Math.round(worldPos.y - 120 + offset),
                width: 320,
                height: 240,
                imageUrl: dataUrl,
                title: file.name,
                zIndex: maxZ + 1,
              };
              onCreateElement(newImg);
              setSelectedIds([newImg.id]);
              showToast(`Uploaded image: ${file.name}`);
            }
          };
          reader.readAsDataURL(file);
        } else if (
          file.name.endsWith(".html") ||
          file.name.endsWith(".htm") ||
          file.type.includes("html")
        ) {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const content = ev.target?.result as string;
            if (content) {
              handleCreateHtmlCard(content, { x: worldPos.x + offset, y: worldPos.y + offset }, file.name);
            }
          };
          reader.readAsText(file);
        } else {
          // Document / file card
          const maxZ = elements.length > 0 ? Math.max(...elements.map((el) => el.zIndex)) : 0;
          const newFile: BoardElement = {
            id: generateId("file"),
            type: "file",
            x: Math.round(worldPos.x - 140 + offset),
            y: Math.round(worldPos.y - 60 + offset),
            width: 280,
            height: 120,
            fileName: file.name,
            fileSize: `${(file.size / 1024).toFixed(1)} KB`,
            fileType: file.type || "Document",
            title: file.name,
            zIndex: maxZ + 1,
          };
          onCreateElement(newFile);
          setSelectedIds([newFile.id]);
          showToast(`Attached file: ${file.name}`);
        }
      }
    }
  };

  // Interaction states
  const [dragMode, setDragMode] = useState<DragMode>("none");

  // Phase 5 — suspend synchronization requests while the canvas is moving or
  // resizing cards (dragMode !== "none"), per the performance rules.
  useEffect(() => {
    documentSyncService.setSuspended(dragMode !== "none");
  }, [dragMode]);
  const dragStartScreen = useRef<Point>({ x: 0, y: 0 });
  const dragStartWorld = useRef<Point>({ x: 0, y: 0 });
  const dragStartViewport = useRef<Viewport>(viewport);
  const dragStartElementBounds = useRef<Map<string, { x: number; y: number; width: number; height: number }>>(new Map());
  const dragStartSelectionBounds = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const dragStartElementSnapshots = useRef<Map<string, BoardElement>>(new Map());
  const activeResizeHandle = useRef<ResizeHandle | null>(null);

  // Active transient transforms for zero-lag batch operations & connector synchronization
  const [activeTransforms, setActiveTransforms] = useState<Map<string, Partial<BoardElement>>>(new Map());
  const activeTransformsRef = useRef<Map<string, Partial<BoardElement>>>(new Map());

  // Fast index of connectors by bound element ID
  const connectorsByElementId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    elements.forEach((el) => {
      if (el.type === "connector") {
        if (el.startBinding?.elementId) {
          if (!map.has(el.startBinding.elementId)) map.set(el.startBinding.elementId, new Set());
          map.get(el.startBinding.elementId)!.add(el.id);
        }
        if (el.endBinding?.elementId) {
          if (!map.has(el.endBinding.elementId)) map.set(el.endBinding.elementId, new Set());
          map.get(el.endBinding.elementId)!.add(el.id);
        }
      }
    });
    return map;
  }, [elements]);

  // Single current-geometry authority: all objects and connectors read from effectiveElements
  const effectiveElements = useMemo(() => {
    if (activeTransforms.size === 0) return elements;
    return elements.map((el) => {
      const transform = activeTransforms.get(el.id);
      return transform ? { ...el, ...transform } : el;
    });
  }, [elements, activeTransforms]);

  // UI-STD-001 Phase 2: O(1) element lookups for connector binding resolution and
  // drag handlers (replaces per-item Array.find scans during pointer movement).
  const elementById = useMemo(() => {
    const map = new Map<string, BoardElement>();
    effectiveElements.forEach((el) => map.set(el.id, el));
    return map;
  }, [effectiveElements]);

  // Ref mirror of elements for stable callbacks (keeps memoized ElementViews stable).
  const elementsRef = useRef(elements);
  elementsRef.current = elements;

  // UI-STD-001 Phase 4: obstacle-aware routes for connectors with routing="avoid".
  // Lightweight direct route while dragging; refined obstacle route after release.
  // Cache keyed by connector id + input signature keeps unaffected connectors'
  // routePoints identity stable so memoized ConnectorView skips re-render.
  // Smart connectors: fan out connectors that share one card edge.
  const connectorSlots = useMemo(
    () => computeConnectorSlots(effectiveElements, elementById),
    [effectiveElements, elementById]
  );

  const routeCacheRef = useRef(new Map<string, { sig: string; points: Point[] }>());
  const connectorRoutes = useMemo(() => {
    const result = new Map<string, Point[]>();
    const dragging = dragMode !== "none";
    const obstacles = effectiveElements.filter((el) => el.type !== "connector");
    // Cards a curve should not pass through (frames/drawings are containers or marks, not obstacles).
    const solid = obstacles.filter((o) => o.type !== "frame" && o.type !== "draw" && o.type !== "freehand" && o.type !== "vectorPath");
    const avoidConnectors = effectiveElements.filter((el) => {
      if (el.type !== "connector") return false;
      if (el.routing === "avoid") return true;
      // Smart detour: a plain curved connector between two cards re-routes only if its curve actually
      // crosses another card. Not while dragging (kept cheap and stable).
      if (dragging || el.routing === "direct") return false;
      const style = el.lineStyle || "curved";
      if (style !== "curved") return false;
      const sId = el.startBinding?.elementId, eId = el.endBinding?.elementId;
      if (!sId || !eId) return false;
      const r = resolveConnectorEndpoints(el, elementById, connectorSlots.get(el.id));
      const others = solid.filter((o) => o.id !== sId && o.id !== eId);
      return curveHitsObstacles(r.startPoint, r.endPoint, r.startSide, r.endSide, others);
    });
    if (avoidConnectors.length === 0) return result;
    const obsSig = dragging
      ? "drag"
      : JSON.stringify(
          obstacles.map((o) => [o.id, Math.round(o.x), Math.round(o.y), Math.round(o.width), Math.round(o.height)])
        );
    const liveIds = new Set(avoidConnectors.map((el) => el.id));
    for (const key of Array.from(routeCacheRef.current.keys())) {
      if (!liveIds.has(key)) routeCacheRef.current.delete(key);
    }
    for (const el of avoidConnectors) {
      const { startPoint, endPoint } = resolveConnectorEndpoints(el, elementById, connectorSlots.get(el.id));
      const sig = JSON.stringify([
        Math.round(startPoint.x),
        Math.round(startPoint.y),
        Math.round(endPoint.x),
        Math.round(endPoint.y),
        obsSig,
      ]);
      const cached = routeCacheRef.current.get(el.id);
      if (cached && cached.sig === sig) {
        result.set(el.id, cached.points);
        continue;
      }
      let points: Point[];
      if (dragging) {
        points = [startPoint, endPoint]; // lightweight while the element moves
      } else {
        const boundIds = new Set(
          [el.startBinding?.elementId, el.endBinding?.elementId].filter(Boolean) as string[]
        );
        const routeObstacles: RouteObstacle[] = obstacles.map((o) => ({
          x: o.x,
          y: o.y,
          width: o.width,
          height: o.height,
          connected: boundIds.has(o.id),
        }));
        const route = routeOrthogonalAvoid(startPoint, endPoint, routeObstacles, 14);
        points = route && route.length >= 2 ? route : [startPoint, endPoint]; // predictable fallback
      }
      routeCacheRef.current.set(el.id, { sig, points });
      result.set(el.id, points);
    }
    return result;
  }, [effectiveElements, elementById, dragMode, connectorSlots]);

  // UI-STD-001 Phase 2: stable callbacks so memoized ElementViews skip re-renders
  // when their own element has not changed.
  const handleStartEditing = useCallback((id: string) => setEditingId(id), []);
  const handleUpdateContent = useCallback(
    (id: string, content: string) => {
      const target = elementsRef.current.find((e) => e.id === id);
      if (target?.type === "frame") {
        onUpdateElement(id, { title: content });
      } else {
        onUpdateElement(id, { content });
      }
      setEditingId(null);
    },
    [onUpdateElement]
  );
  const handleDeleteElement = useCallback((id: string) => onDeleteElements([id]), [onDeleteElements]);
  const handleDuplicateElement = useCallback(
    (id: string) => {
      const target = elementsRef.current.find((e) => e.id === id);
      if (target) onDuplicateElements([target]);
    },
    [onDuplicateElements]
  );
  const handleOpenSourceModal = useCallback((targetEl: BoardElement) => setInspectingHtmlElement(targetEl), []);

  // UI-STD-001 Phase 3: magnetic edge snap points. Rendered in the world layer with
  // constant screen size (radius / zoom) and pointer-events none so they never block
  // card buttons, text selection, or other tools.
  const renderSnapDots = (el: BoardElement, targeted: AnchorPosition | null, zoom: number) => {
    const z = Math.max(0.1, zoom);
    const r = 5 / z;
    const anchors: AnchorPosition[] = ["top", "right", "bottom", "left", "center"];
    return (
      <g key={`snapdots-${el.id}`} pointerEvents="none">
        {anchors.map((anchor) => {
          const p = getAnchorPoint(el, anchor);
          const isTargeted = targeted === anchor;
          return (
            <circle
              key={anchor}
              cx={p.x}
              cy={p.y}
              r={isTargeted ? r * 1.7 : r}
              fill={isTargeted ? "#BCE5F8" : "#17191C"}
              stroke={isTargeted ? "#0B0D0F" : "#8B929C"}
              strokeWidth={1.5 / z}
            />
          );
        })}
      </g>
    );
  };

  // Helper to resolve an element with its current active preview transform applied
  const getEffectiveElement = useCallback(
    (el: BoardElement): BoardElement => {
      const transform = activeTransformsRef.current.get(el.id);
      return transform ? { ...el, ...transform } : el;
    },
    []
  );

  // UI-06B: Container-relative screen->world helper (accurate at every zoom & layout offset)
  const getWorldPointFromClient = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = containerRef.current?.getBoundingClientRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      return screenToWorld(sx, sy, viewport);
    },
    [viewport]
  );

  // UI-06B: Alignment guides shown during snap moves/resizes/draws
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);

  // Marquee selection box
  const [marqueeBox, setMarqueeBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const marqueeInitialSelectionRef = useRef<string[]>([]);

  // Freehand drawing in progress
  const [drawingPoints, setDrawingPoints] = useState<Point[]>([]);
  const [drawingStrokePoints, setDrawingStrokePoints] = useState<StrokePoint[]>([]);

  // UI-06B: Drag-to-size shape / frame / text drafts
  const [shapeDraft, setShapeDraft] = useState<{
    start: Point;
    current: Point;
    shapeType: ShapeType;
    preserveAspect: boolean;
  } | null>(null);
  const [frameDraft, setFrameDraft] = useState<{
    start: Point;
    current: Point;
    preserveAspect: boolean;
  } | null>(null);
  const [textDraft, setTextDraft] = useState<{
    start: Point;
    current: Point;
  } | null>(null);

  // Vector shape draft (Line, Rect, Ellipse, Star, Polygon)
  const [vectorShapeDraft, setVectorShapeDraft] = useState<{
    start: Point;
    current: Point;
    shape: string;
    preserveAspect?: boolean;
  } | null>(null);

  // UI-06B: Vector Pen active open path session (distinct from object selection)
  const [activePenPathId, setActivePenPathId] = useState<string | null>(null);
  const [penHoverWorld, setPenHoverWorld] = useState<Point | null>(null);
  const [segmentInsertHover, setSegmentInsertHover] = useState<{
    elementId: string;
    segIndex: number;
    t: number;
    point: Point;
  } | null>(null);

  // Clear activePenPathId when leaving vector-pen mode
  useEffect(() => {
    if (activeTool !== "vector-pen") {
      setActivePenPathId(null);
      setPenHoverWorld(null);
    }
    if (activeTool !== "vector-node") {
      setSegmentInsertHover(null);
    }
  }, [activeTool]);

  // UI-06B: Connector midpoint & shape corner radius drag states
  const midpointDragRef = useRef<{ connectorId: string; before: BoardElement } | null>(null);
  const [cornerRadiusDrag, setCornerRadiusDrag] = useState<{
    elementId: string;
    radius: number;
  } | null>(null);
  const cornerRadiusDragRef = useRef<{ elementId: string; before: BoardElement } | null>(null);

  // Vector node editing tracking
  const activeNodeDrag = useRef<{
    elementId: string;
    nodeIndex: number;
    handle?: "in" | "out";
  } | null>(null);
  const [internalSelectedNode, setInternalSelectedNode] = useState<number | null>(null);
  const activeNodeIdx = selectedNodeIndex !== undefined ? selectedNodeIndex : internalSelectedNode;
  const setActiveNodeIdx = setSelectedNodeIndex || setInternalSelectedNode;

  // UI-06B: Double-clicking a vectorPath enters Node Edit mode directly
  const handleEnterVectorNodeEdit = useCallback(
    (id: string) => {
      setSelectedIds([id]);
      setActiveNodeIdx(0);
      setActiveTool("vector-node");
    },
    [setSelectedIds, setActiveNodeIdx, setActiveTool]
  );

  // Connector drawing in progress
  const [connectorDraft, setConnectorDraft] = useState<{
    start: Point;
    current: Point;
    startBinding?: { elementId: string; anchor: any };
    endBinding?: { elementId: string; anchor: any };
    // Phase 4 — dragged from a Workflow-mode handle: on drop this opens the
    // relationship-type picker instead of creating a plain visual connector.
    semantic?: boolean;
  } | null>(null);

  // UI-STD-001 Phase 3: dragging an existing connector endpoint (detach/reconnect).
  const [endpointDrag, setEndpointDrag] = useState<{
    connectorId: string;
    end: "start" | "end";
    current: Point;
    binding?: AnchorBinding;
  } | null>(null);

  // Phase 4 — "Create Connection" relationship-type menu, shown after a
  // semantic connector drag is dropped onto another document.
  const [connectionTypeMenu, setConnectionTypeMenu] = useState<{
    x: number;
    y: number;
    fromId: string;
    toId: string;  } | null>(null);

  // Spacebar pan tracking
  const [isSpacePressed, setIsSpacePressed] = useState(false);

  // Temporary tool switching tracking (Hold E for eraser)
  const isHoldingEraser = useRef(false);
  const prevToolBeforeEraser = useRef<ToolType>("select");

  // Internal clipboard for Copy/Paste
  const clipboardRef = useRef<BoardElement[]>([]);

  // Radial Menu (Hold Q) and Context Menu (Right Click) state
  const [radialMenu, setRadialMenu] = useState<{ isOpen: boolean; x: number; y: number }>({
    isOpen: false,
    x: 0,
    y: 0,
  });
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    targetElement: BoardElement | null;
  }>({
    isOpen: false,
    x: 0,
    y: 0,
    targetElement: null,
  });

  // Follow user mode
  const [internalFollowingUserId, setInternalFollowingUserId] = useState<string | null>(null);
  const followingUserId = propFollowingUserId !== undefined ? propFollowingUserId : internalFollowingUserId;
  const setFollowingUserId = propSetFollowingUserId || setInternalFollowingUserId;

  useEffect(() => {
    if (!followingUserId || !activeUsers[followingUserId]?.cursor) return;
    const targetCursor = activeUsers[followingUserId].cursor!;
    setViewport((prev) => ({
      ...prev,
      x: window.innerWidth / 2 - targetCursor.x * prev.zoom,
      y: window.innerHeight / 2 - targetCursor.y * prev.zoom,
    }));
  }, [followingUserId, activeUsers, setViewport]);

  // Helper: Zoom to 100% (key: 0)
  const handleZoomReset = useCallback(() => {
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const centerWorld = screenToWorld(cx, cy, viewport);
    setViewport({
      zoom: 1.0,
      x: cx - centerWorld.x,
      y: cy - centerWorld.y,
    });
    showToast("Zoom reset to 100%");
  }, [viewport, setViewport, showToast]);

  // Helper: Zoom to entire board (key: Shift + 1)
  const handleZoomToFit = useCallback(() => {
    if (elements.length === 0) {
      setViewport({ x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1.0 });
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    elements.forEach((el) => {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + (el.width || 100));
      maxY = Math.max(maxY, el.y + (el.height || 100));
    });
    const width = Math.max(100, maxX - minX);
    const height = Math.max(100, maxY - minY);
    const padding = 80;
    const scaleX = (window.innerWidth - padding * 2) / width;
    const scaleY = (window.innerHeight - padding * 2) / height;
    const zoom = Math.max(0.12, Math.min(2.0, Math.min(scaleX, scaleY)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setViewport({
      zoom,
      x: window.innerWidth / 2 - centerX * zoom,
      y: window.innerHeight / 2 - centerY * zoom,
    });
    showToast("Zoom to entire board (100% content fit)");
  }, [elements, setViewport, showToast]);

  // Helper: Zoom to selection (key: Shift + 2)
  const handleZoomToSelection = useCallback(() => {
    const selected = elements.filter((el) => selectedIds.includes(el.id));
    if (selected.length === 0) {
      handleZoomToFit();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    selected.forEach((el) => {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + (el.width || 100));
      maxY = Math.max(maxY, el.y + (el.height || 100));
    });
    const width = Math.max(80, maxX - minX);
    const height = Math.max(80, maxY - minY);
    const padding = 120;
    const scaleX = (window.innerWidth - padding * 2) / width;
    const scaleY = (window.innerHeight - padding * 2) / height;
    const zoom = Math.max(0.2, Math.min(3.0, Math.min(scaleX, scaleY)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    setViewport({
      zoom,
      x: window.innerWidth / 2 - centerX * zoom,
      y: window.innerHeight / 2 - centerY * zoom,
    });
    showToast(`Zoomed to ${selected.length} selected item${selected.length > 1 ? "s" : ""}`);
  }, [elements, selectedIds, handleZoomToFit, setViewport, showToast]);

  // Layer hierarchy helpers
  const handleBringForward = useCallback((ids: string[]) => {
    const updated = elements.map((el) => {
      if (ids.includes(el.id)) {
        return { ...el, zIndex: (el.zIndex || 1) + 1 };
      }
      return el;
    });
    onBatchUpdateElements(updated.filter((el) => ids.includes(el.id)));
    showToast("Brought forward");
  }, [elements, onBatchUpdateElements, showToast]);

  const handleSendBackward = useCallback((ids: string[]) => {
    const updated = elements.map((el) => {
      if (ids.includes(el.id)) {
        return { ...el, zIndex: Math.max(0, (el.zIndex || 1) - 1) };
      }
      return el;
    });
    onBatchUpdateElements(updated.filter((el) => ids.includes(el.id)));
    showToast("Sent backward");
  }, [elements, onBatchUpdateElements, showToast]);

  const handleBringToFront = useCallback((ids: string[]) => {
    const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.zIndex || 1)) : 1;
    const updated = elements.filter((el) => ids.includes(el.id)).map((el) => ({ ...el, zIndex: maxZ + 1 }));
    onBatchUpdateElements(updated);
    showToast("Brought to front");
  }, [elements, onBatchUpdateElements, showToast]);

  const handleSendToBack = useCallback((ids: string[]) => {
    const minZ = elements.length > 0 ? Math.min(...elements.map((e) => e.zIndex || 1)) : 1;
    const updated = elements.filter((el) => ids.includes(el.id)).map((el) => ({ ...el, zIndex: Math.max(0, minZ - 1) }));
    onBatchUpdateElements(updated);
    showToast("Sent to back");
  }, [elements, onBatchUpdateElements, showToast]);

  // Lock / Unlock toggle (Ctrl/Cmd + L)
  const handleToggleLock = useCallback(() => {
    const selected = elements.filter((el) => selectedIds.includes(el.id));
    if (selected.length > 0) {
      const shouldLock = !selected.every((el) => el.locked);
      const updated = selected.map((el) => ({ ...el, locked: shouldLock }));
      onBatchUpdateElements(updated);
      showToast(shouldLock ? "Locked selected items" : "Unlocked selected items");
    }
  }, [elements, selectedIds, onBatchUpdateElements, showToast]);

  // Copy to clipboard (Ctrl/Cmd + C)
  const handleCopyClipboard = useCallback(() => {
    const toCopy = elements.filter((el) => selectedIds.includes(el.id));
    if (toCopy.length > 0) {
      clipboardRef.current = JSON.parse(JSON.stringify(toCopy));
      showToast(`Copied ${toCopy.length} item${toCopy.length > 1 ? "s" : ""} to clipboard`);
    }
  }, [elements, selectedIds, showToast]);

  // Paste from clipboard (Ctrl/Cmd + V)
  const handlePasteClipboard = useCallback(() => {
    if (clipboardRef.current.length === 0) return;
    const pasteOffset = 30;
    const maxZ = elements.length > 0 ? Math.max(...elements.map((e) => e.zIndex || 1)) : 1;
    const pasted = clipboardRef.current.map((el, i) => ({
      ...JSON.parse(JSON.stringify(el)),
      id: generateId(el.type),
      x: el.x + pasteOffset,
      y: el.y + pasteOffset,
      zIndex: maxZ + 1 + i,
    }));
    pasted.forEach((p) => onCreateElement(p));
    setSelectedIds(pasted.map((p) => p.id));
    showToast(`Pasted ${pasted.length} item${pasted.length > 1 ? "s" : ""}`);
  }, [elements, onCreateElement, setSelectedIds, showToast]);

  // Keyboard navigation & spacebar handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept when user is typing in textarea, input, contenteditable, or inside an interactive HTML card
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName.toLowerCase();
      const isContentEditable = activeEl?.isContentEditable;
      const isInsideLiveHtmlCard = activeEl?.closest(".interactive-live-dom");

      if (
        activeTag === "textarea" ||
        activeTag === "input" ||
        activeTag === "select" ||
        isContentEditable ||
        activeEl?.getAttribute("role") === "textbox" ||
        isInsideLiveHtmlCard
      ) {
        if (e.key === "Escape") {
          setEditingId(null);
          activeEl?.blur();
        }
        return;
      }

      // UI-STD-001 Phase 8 — Save is a committed action, never a sticky-tool shortcut.
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        onSave?.();
        return;
      }

      // 1. Tool switching & hold shortcuts
      if (e.code === "Space" && !isSpacePressed) {
        e.preventDefault();
        setIsSpacePressed(true);
      } else if (e.key === "v" || e.key === "V") {
        setActiveTool("select");
      } else if (e.key === "h" || e.key === "H") {
        setActiveTool("hand");
      } else if ((e.key === "b" || e.key === "B") && !e.ctrlKey && !e.metaKey) {
        if (e.shiftKey) {
          // Shift + B: cycle brush tools
          e.preventDefault();
          const brushes: BrushType[] = ["pen", "pencil", "marker", "highlighter"];
          const currentIdx = brushes.indexOf(brush as BrushType);
          const nextBrush = brushes[(currentIdx + 1) % brushes.length];
          setBrush?.(nextBrush);
          setActiveTool("draw");
          showToast(`Brush switched to: ${nextBrush.toUpperCase()}`);
        } else {
          setActiveTool("draw");
        }
      } else if ((e.key === "e" || e.key === "E") && !e.ctrlKey && !e.metaKey) {
        // Hold E for temporary eraser
        if (!e.repeat && activeTool !== "eraser") {
          prevToolBeforeEraser.current = activeTool;
          isHoldingEraser.current = true;
          setActiveTool("eraser");
        }
      } else if (e.key === "[" && !e.ctrlKey && !e.metaKey) {
        // Decrease brush size
        e.preventDefault();
        setBrushSize?.((prev: any) => Math.max(1, (typeof prev === "number" ? prev : brushSize) - 2));
      } else if (e.key === "]" && !e.ctrlKey && !e.metaKey) {
        // Increase brush size
        e.preventDefault();
        setBrushSize?.((prev: any) => Math.min(64, (typeof prev === "number" ? prev : brushSize) + 2));
      } else if ((e.key === "p" || e.key === "P") && !e.ctrlKey && !e.metaKey) {
        setActiveTool("vector-pen");
      } else if ((e.key === "a" || e.key === "A") && !e.ctrlKey && !e.metaKey) {
        setActiveTool("vector-node");
      } else if ((e.key === "t" || e.key === "T") && !e.ctrlKey && !e.metaKey) {
        setActiveTool("text");
      } else if ((e.key === "n" || e.key === "N" || e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey) {
        setActiveTool("sticky");
      } else if ((e.key === "r" || e.key === "R") && !e.ctrlKey && !e.metaKey) {
        setSelectedShapeType?.("rect");
        setActiveTool("shape");
      } else if ((e.key === "o" || e.key === "O") && !e.ctrlKey && !e.metaKey) {
        setSelectedShapeType?.("circle");
        setActiveTool("shape");
      } else if (e.key === "c" || e.key === "C") {
        if (!e.ctrlKey && !e.metaKey) {
          setActiveTool("comment");
          showToast("Comment tool: Click anywhere to drop a collaborative comment pin");
        }
      } else if (e.key === "l" || e.key === "L") {
        if ((e.ctrlKey || e.metaKey)) {
          // Ctrl/Cmd + L: Lock/Unlock
          e.preventDefault();
          handleToggleLock();
        } else {
          setActiveTool("connector");
        }
      } else if (e.key === "f" || e.key === "F") {
        setActiveTool("frame");
      } else if (e.key === "i" || e.key === "I") {
        setActiveTool("eyedropper");
        showToast("Eyedropper tool active: click on any object to sample color");
      } else if ((e.key === "q" || e.key === "Q") && !e.ctrlKey && !e.metaKey) {
        // Radial quick menu at cursor
        e.preventDefault();
        setRadialMenu({
          isOpen: true,
          x: lastMouseScreen.current.x,
          y: lastMouseScreen.current.y,
        });
      } else if (
        // Tab and Shift+Tab are left to the browser so keyboard users can move focus (WCAG 2.1.1).
        // Clean Board moves to the backtick key and Presentation Mode to Shift+backtick (~).
        (e.key === "`" || e.key === "~") &&
        !e.ctrlKey && !e.metaKey && !e.altKey &&
        !(activeEl && activeEl !== document.body && activeEl.closest('a[href],button,select,summary,[role="button"],[role="tab"],[role="menuitem"],[role="dialog"],[aria-modal="true"]'))
      ) {
        e.preventDefault();
        if (e.key === "~") {
          // Shift + `: toggle Presentation Mode
          setViewMode?.(viewMode === "presentation" ? "flat" : "presentation");
        } else {
          // `: toggle Clean Board Mode
          onToggleCleanBoard?.();
        }
      } else if (e.key === "0" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // 0: Reset to 100%
        e.preventDefault();
        handleZoomReset();
      } else if ((e.key === "!" || (e.shiftKey && e.key === "1")) && !e.ctrlKey && !e.metaKey) {
        // Shift + 1: Zoom to entire board
        e.preventDefault();
        handleZoomToFit();
      } else if ((e.key === "@" || (e.shiftKey && e.key === "2")) && !e.ctrlKey && !e.metaKey) {
        // Shift + 2: Zoom to selection
        e.preventDefault();
        handleZoomToSelection();
      } else if ((e.key === "?" || (e.shiftKey && e.key === "/")) && !e.ctrlKey && !e.metaKey) {
        // Shortcuts guide
        e.preventDefault();
        onOpenShortcuts?.();
      } else if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        if (selectedIds.length > 0) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          let dx = 0;
          let dy = 0;
          if (e.key === "ArrowLeft") dx = -step;
          if (e.key === "ArrowRight") dx = step;
          if (e.key === "ArrowUp") dy = -step;
          if (e.key === "ArrowDown") dy = step;

          const selected = elements.filter((el) => selectedIds.includes(el.id) && !el.locked);
          if (selected.length > 0) {
            const updated = selected.map((el) => ({
              ...el,
              x: Math.round(el.x + dx),
              y: Math.round(el.y + dy),
            }));
            onBatchUpdateElements(updated);
          }
        }
      } else if (e.key === "Enter") {
        if (activeTool === "vector-pen") {
          e.preventDefault();
          // UI-06B confirmed choice: finish open path and stay in Vector Pen for a new path
          setActivePenPathId(null);
          setPenHoverWorld(null);
          setActiveNodeIdx(null);
          setSelectedIds([]);
          showToast("Finished open path — click to start a new path");
        } else if (activeTool === "vector-node") {
          e.preventDefault();
          setActiveNodeIdx(null);
          setActiveTool("select");
          showToast("Finished editing vector nodes");
        }
      } else if (e.key === "Escape") {
        // UI-06B tiered Escape cancel order:
        // 1. Cancel active in-progress drag / draft
        if (dragMode !== "none") {
          activeTransformsRef.current.clear();
          setActiveTransforms(new Map());
          setDragMode("none");
          setVectorShapeDraft(null);
          setShapeDraft(null);
          setFrameDraft(null);
          setTextDraft(null);
          setConnectorDraft(null);
          setEndpointDrag(null);
          setMarqueeBox(null);
          setDrawingPoints([]);
          setDrawingStrokePoints([]);
          setAlignmentGuides([]);
          midpointDragRef.current = null;
          cornerRadiusDragRef.current = null;
          setCornerRadiusDrag(null);
          showToast("Canceled operation");
          return;
        }
        // 2. Finish open Pen path while staying in Pen mode
        if (activeTool === "vector-pen" && activePenPathId) {
          setActivePenPathId(null);
          setPenHoverWorld(null);
          setActiveNodeIdx(null);
          setSelectedIds([]);
          showToast("Finished open path — click to start a new path");
          return;
        }
        // 3. Exit active text editing
        if (editingId) {
          setEditingId(null);
          return;
        }
        // 4. Dismiss overlays / clear selection
        activeTransformsRef.current.clear();
        setActiveTransforms(new Map());
        setAlignmentGuides([]);
        setSelectedIds([]);
        setActiveNodeIdx(null);
        setRadialMenu((prev) => ({ ...prev, isOpen: false }));
        setContextMenu((prev) => ({ ...prev, isOpen: false }));
        setFollowingUserId(null);
        if (activeTool === "eyedropper") {
          setActiveTool("select");
        }
      } else if (e.key === "k" || e.key === "K") {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          onOpenSearch?.();
        } else {
          setActiveTool("laser");
          showToast("Laser pointer active: drag or move across canvas to highlight");
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "e" || e.key === "E") && e.shiftKey) {
        e.preventDefault();
        onOpenExportModal?.();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A") && !e.shiftKey) {
        e.preventDefault();
        setSelectedIds(elements.map((el) => el.id));
        showToast(`Selected all ${elements.length} elements`);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        handleCopyClipboard();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        handlePasteClipboard();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) {
          onRedo?.();
        } else {
          onUndo?.();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) {
        e.preventDefault();
        onRedo?.();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "]") {
        e.preventDefault();
        if (e.shiftKey) {
          handleBringToFront(selectedIds);
        } else {
          handleBringForward(selectedIds);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "[") {
        e.preventDefault();
        if (e.shiftKey) {
          handleSendToBack(selectedIds);
        } else {
          handleSendBackward(selectedIds);
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        const toDup = elements.filter((el) => selectedIds.includes(el.id));
        if (toDup.length > 0) {
          onDuplicateElements(toDup);
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "g" || e.key === "G")) {
        e.preventDefault();
        if (e.shiftKey) {
          onUngroupElements?.(selectedIds);
        } else {
          onGroupElements?.(selectedIds);
        }
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (activeTool === "vector-node" && activeNodeIdx !== null && selectedIds.length === 1) {
          const target = elements.find((el) => el.id === selectedIds[0]);
          if (target && target.type === "vectorPath" && target.nodes && target.nodes.length > 2) {
            e.preventDefault();
            const newNodes = target.nodes.filter((_, idx) => idx !== activeNodeIdx);
            const bounds = computeVectorBounds(newNodes);
              onUpdateElement(
                target.id,
                {
                  nodes: newNodes,
                  x: bounds.x,
                  y: bounds.y,
                  width: bounds.width,
                  height: bounds.height,
                },
                true
              );
              setActiveNodeIdx(null);
              showToast("Deleted vector node");
              return;
            }
          }
          if (selectedIds.length > 0) {
            onDeleteElements(selectedIds);
            setSelectedIds([]);
          }
        }
      };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      } else if ((e.key === "e" || e.key === "E") && !e.ctrlKey && !e.metaKey) {
        // Revert temporary eraser tool
        if (isHoldingEraser.current) {
          isHoldingEraser.current = false;
          setActiveTool(prevToolBeforeEraser.current);
        }
      }
    };

    const handleWindowBlur = () => {
      setIsSpacePressed(false);
      if (isHoldingEraser.current) {
        isHoldingEraser.current = false;
        setActiveTool(prevToolBeforeEraser.current);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    isSpacePressed,
    dragMode,
    activePenPathId,
    editingId,
    selectedIds,
    elements,
    brush,
    brushSize,
    activeTool,
    activeNodeIdx,
    viewMode,
    onDeleteElements,
    onDuplicateElements,
    onGroupElements,
    onUngroupElements,
    setActiveTool,
    setSelectedShapeType,
    setEditingId,
    setSelectedIds,
    setBrush,
    setBrushSize,
    onUndo,
    onRedo,
    onOpenShortcuts,
    onSave,
    onToggleCleanBoard,
    setViewMode,
    handleZoomReset,
    handleZoomToFit,
    handleZoomToSelection,
    handleBringForward,
    handleSendBackward,
    handleBringToFront,
    handleSendToBack,
    handleToggleLock,
    handleCopyClipboard,
    handlePasteClipboard,
    showToast,
    onUpdateElement,
    setActiveNodeIdx,
  ]);

  // Spatial mouse wheel zoom & pan
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      if (e.shiftKey) {
        // Shift + Wheel: horizontal pan
        const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
        setViewport((prev) => ({
          ...prev,
          x: prev.x - delta,
        }));
      } else {
        // Standard wheel (8%) or Ctrl/Cmd + Wheel (3% precision): spatial zoom toward cursor
        const zoomFactor =
          e.ctrlKey || e.metaKey
            ? e.deltaY < 0 ? 1.03 : 0.97
            : e.deltaY < 0 ? 1.08 : 0.92;
        const rect = containerRef.current?.getBoundingClientRect();
        const mouseScreenX = rect ? e.clientX - rect.left : e.clientX;
        const mouseScreenY = rect ? e.clientY - rect.top : e.clientY;
        setViewport((prev) => {
          const newZoom = Math.max(0.08, Math.min(6.0, prev.zoom * zoomFactor));
          return {
            zoom: newZoom,
            x: mouseScreenX - (mouseScreenX - prev.x) * (newZoom / prev.zoom),
            y: mouseScreenY - (mouseScreenY - prev.y) * (newZoom / prev.zoom),
          };
        });
      }
    },
    [setViewport]
  );

  // Mouse Down handler
  const handleMouseDown = (e: React.MouseEvent) => {
    // Dismiss open radial menu or context menu if clicking canvas
    if (radialMenu.isOpen) {
      setRadialMenu((prev) => ({ ...prev, isOpen: false }));
    }
    if (contextMenu.isOpen) {
      setContextMenu((prev) => ({ ...prev, isOpen: false }));
    }

    // Only primary button or middle button
    if (e.button !== 0 && e.button !== 1) return;

    const screenPos = { x: e.clientX, y: e.clientY };
    const worldPos = getWorldPointFromClient(screenPos.x, screenPos.y);

    dragStartScreen.current = screenPos;
    dragStartWorld.current = worldPos;
    dragStartViewport.current = { ...viewport };

    // 0. Eyedropper tool: sample color
    if (activeTool === "eyedropper" && e.button === 0) {
      const hit = [...elements]
        .sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0))
        .find(
          (el) =>
            worldPos.x >= el.x &&
            worldPos.x <= el.x + el.width &&
            worldPos.y >= el.y &&
            worldPos.y <= el.y + el.height
        );
      if (hit) {
        const sampled = hit.strokeColor || hit.color || hit.fillColor || (hit as any).brushColor || "#3b82f6";
        setBrushColor?.(sampled);
        setVectorStrokeColor?.(sampled);
        showToast(`Sampled color: ${sampled}`);
      } else {
        showToast("No element found at cursor");
      }
      setActiveTool("draw");
      return;
    }

    // Pan with middle click, hand tool, or spacebar
    if (e.button === 1) {
      setDragMode("pan");
      return;
    }

    if (activeTool === "hand" || isSpacePressed) {
      setDragMode("pan");
      return;
    }

    // Tool: Collaborative Laser Pointer
    if (activeTool === "laser") {
      setDragMode("laser");
      const pt = { x: Math.round(worldPos.x), y: Math.round(worldPos.y), timestamp: Date.now() };
      setLocalLaserPoints([pt]);
      onSendLaserPoint?.(pt);
      return;
    }

    // Tool: Comment Pin Creation
    if (activeTool === "comment") {
      const newComment: BoardElement = {
        id: generateId(),
        type: "comment",
        x: Math.round(worldPos.x - 140),
        y: Math.round(worldPos.y - 75),
        width: 280,
        height: 160,
        content: "",
        commentAuthor: currentUser.name,
        authorName: currentUser.name,
        color: currentUser.color,
        commentResolved: false,
        commentReplies: [],
        reactions: {},
        zIndex: 40,
        metadata: {
          createdAt: Date.now(),
          authorColor: currentUser.color,
          authorId: currentUser.id,
        },
      };
      onCreateElement(newComment);
      setSelectedIds([newComment.id]);
      setEditingId(newComment.id);
      setActiveTool("select");
      showToast("Comment pin placed. Type your message and save.");
      return;
    }

    // 1. Tool: Sticky Note Creation
    if (activeTool === "sticky") {
      const sizeDims =
        selectedStickySize === "compact"
          ? { width: 140, height: 140 }
          : selectedStickySize === "wide"
          ? { width: 260, height: 180 }
          : { width: 180, height: 180 };
      const newSticky: BoardElement = {
        id: generateId(),
        type: "sticky",
        x: worldPos.x - sizeDims.width / 2,
        y: worldPos.y - sizeDims.height / 2,
        width: sizeDims.width,
        height: sizeDims.height,
        content: "",
        color: selectedStickyColor,
        stickyStyle: selectedStickyStyle,
        zIndex: 10,
        authorName: currentUser.name,
      };
      onCreateElement(newSticky);
      setSelectedIds([newSticky.id]);
      setEditingId(newSticky.id);
      setActiveTool("select");
      return;
    }

    // 2. Tool: Shape Creation (UI-06B: click drops default size, drag sizes freely with Shift 1:1)
    if (activeTool === "shape") {
      const snappedStart = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      dragStartWorld.current = snappedStart;
      setShapeDraft({
        start: snappedStart,
        current: snappedStart,
        shapeType: selectedShapeType,
        preserveAspect: e.shiftKey,
      });
      setDragMode("create_shape");
      return;
    }

    // 3. Tool: Text Box Creation (UI-06B: click drops default box, drag defines custom box width/height)
    if (activeTool === "text") {
      const snappedStart = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      dragStartWorld.current = snappedStart;
      setTextDraft({ start: snappedStart, current: snappedStart });
      setDragMode("create_text");
      return;
    }

    // 4. Tool: Frame Creation (UI-06B: click drops default 400×300, drag sizes freely with Shift 1:1)
    if (activeTool === "frame") {
      const snappedStart = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      dragStartWorld.current = snappedStart;
      setFrameDraft({
        start: snappedStart,
        current: snappedStart,
        preserveAspect: e.shiftKey,
      });
      setDragMode("create_frame");
      return;
    }

    // 5. Tool: Eraser (UI-06B: removes whole freehand strokes AND vector paths via segment/curve hit-test)
    if (activeTool === "eraser" || (activeTool === "draw" && brush === "eraser")) {
      setDragMode("eraser");
      const hitThreshold = 14 / Math.max(0.2, viewport.zoom);
      const hitToErase = elements.slice().reverse().find((el) => {
        if (el.locked) return false;
        if (el.type === "freehand" || el.type === "draw") {
          return hitTestFreehandStroke(el, worldPos, hitThreshold);
        }
        if (el.type === "vectorPath") {
          return hitTestVectorPath(el, worldPos, hitThreshold);
        }
        return false;
      });
      if (hitToErase) {
        onDeleteElements([hitToErase.id]);
      }
      return;
    }

    // 6. Tool: Vector Pen / Bezier (UI-06B: click-to-place, drag-to-curve, close on start anchor, stay in Pen)
    if (activeTool === "vector-pen") {
      const snappedPos = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      const penVec = activePenPathId ? elements.find((el) => el.id === activePenPathId && el.type === "vectorPath") : null;
      if (penVec && penVec.nodes && !penVec.closed) {
        // Close path when clicking within 12px/zoom of starting anchor node[0]
        const first = penVec.nodes[0];
        const closeRadius = 12 / Math.max(0.2, viewport.zoom);
        if (penVec.nodes.length >= 3 && Math.hypot(worldPos.x - first.x, worldPos.y - first.y) <= closeRadius) {
          onUpdateElement(penVec.id, { closed: true }, true);
          setActivePenPathId(null);
          setPenHoverWorld(null);
          setActiveNodeIdx(null);
          showToast("Closed vector path — click to start a new path");
          return;
        }
        const beforeSnap = JSON.parse(JSON.stringify(penVec));
        const newNodes: VectorNode[] = [
          ...penVec.nodes,
          { x: Math.round(snappedPos.x), y: Math.round(snappedPos.y), in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, nodeType: "corner" },
        ];
        const bounds = computeVectorBounds(newNodes);
        onUpdateElement(
          penVec.id,
          {
            nodes: newNodes,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          },
          false
        );
        dragStartElementSnapshots.current = new Map([[penVec.id, beforeSnap]]);
        setActiveNodeIdx(newNodes.length - 1);
        activeNodeDrag.current = {
          elementId: penVec.id,
          nodeIndex: newNodes.length - 1,
          handle: "out",
        };
        setDragMode("move_vector_handle");
      } else {
        const newVec: BoardElement = {
          id: generateId("vec"),
          type: "vectorPath",
          x: Math.round(snappedPos.x),
          y: Math.round(snappedPos.y),
          width: 20,
          height: 20,
          closed: false,
          nodes: [
            { x: Math.round(snappedPos.x), y: Math.round(snappedPos.y), in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, nodeType: "corner" },
          ],
          vectorStyle: {
            fill: vectorFillColor || null,
            stroke: vectorStrokeColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
            strokeWidth: vectorStrokeWidth || 2,
            strokeCap: (vectorStrokeCap as "round" | "butt" | "square") || "round",
            strokeJoin: (vectorStrokeJoin as "round" | "miter" | "bevel") || "round",
            opacity: 1,
          },
          strokeColor: vectorStrokeColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
          strokeWidth: vectorStrokeWidth || 2,
          zIndex: 15,
        };
        onCreateElement(newVec);
        setSelectedIds([newVec.id]);
        setActivePenPathId(newVec.id);
        setActiveNodeIdx(0);
        dragStartElementSnapshots.current = new Map([[newVec.id, JSON.parse(JSON.stringify(newVec))]]);
        activeNodeDrag.current = {
          elementId: newVec.id,
          nodeIndex: 0,
          handle: "out",
        };
        setDragMode("move_vector_handle");
      }
      return;
    }

    // 7. Tool: Vector Shape Tools (Line, Rect, Ellipse, Star, Polygon)
    if (
      activeTool === "vector-line" ||
      activeTool === "vector-rect" ||
      activeTool === "vector-ellipse" ||
      activeTool === "vector-star" ||
      activeTool === "vector-polygon"
    ) {
      const snappedStart = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      const shapeTypeStr = activeTool.replace("vector-", "");
      setDragMode("vector_draw_shape");
      setVectorShapeDraft({
        start: snappedStart,
        current: snappedStart,
        shape: shapeTypeStr,
        preserveAspect: e.shiftKey,
      });
      return;
    }

    // 8. Tool: Drawing Mode (Pen, Pencil, Marker, Highlighter)
    if (activeTool === "draw") {
      setDragMode("freehand_draw");
      const pressure = (e as any).pressure > 0 ? (e as any).pressure : 0.5;
      setDrawingPoints([worldPos]);
      setDrawingStrokePoints([{ ...worldPos, pressure }]);
      return;
    }

    // 9. Tool: Connector / Arrow
    if (activeTool === "connector") {
      setDragMode("create_connector");
      const clickedEl = elements
        .slice()
        .reverse()
        .find(
          (el) =>
            el.type !== "connector" &&
            worldPos.x >= el.x &&
            worldPos.x <= el.x + el.width &&
            worldPos.y >= el.y &&
            worldPos.y <= el.y + el.height
        );

      let startBinding: any = undefined;
      let startPoint = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);

      if (clickedEl) {
        const nearest = getNearestAnchor(clickedEl, worldPos);
        startBinding = { elementId: clickedEl.id, anchor: nearest.anchor };
        startPoint = nearest.point;
      }

      setConnectorDraft({
        start: startPoint,
        current: startPoint,
        startBinding,
      });
      return;
    }

    // 10. Select Tool on empty canvas: Marquee Selection (Shift / Multi preserves prior selection)
    marqueeInitialSelectionRef.current =
      e.shiftKey || selectionMode === "multi" ? [...selectedIds] : [];
    setDragMode("marquee_select");
    setMarqueeBox({
      x: worldPos.x,
      y: worldPos.y,
      width: 0,
      height: 0,
    });
    if (!e.shiftKey && selectionMode !== "multi") {
      setSelectedIds([]);
    }
    setEditingId(null);
  };

  // Mouse Move handler
  const handleMouseMove = (e: React.MouseEvent) => {
    // A release outside this document (over an embedded app iframe, another window, a native
    // menu) never delivers mouseup here; the next move with no button held ends the drag.
    if (dragMode !== "none" && e.buttons === 0) {
      handleMouseUpRef.current();
      return;
    }
    const screenPos = { x: e.clientX, y: e.clientY };
    const worldPos = getWorldPointFromClient(screenPos.x, screenPos.y);

    lastMouseWorld.current = worldPos;
    lastMouseScreen.current = screenPos;

    // Send cursor position to peers via WebSocket / BroadcastChannel
    onSendCursor(worldPos, selectedIds);

    // UI-06B: idle hover tracking for Pen rubber-band preview & Node Edit segment insertion indicator
    if (dragMode === "none") {
      if (activeTool === "vector-pen" && activePenPathId) {
        const snappedHover = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
        setPenHoverWorld(snappedHover);
      } else if (activeTool === "vector-node" && selectedIds.length === 1) {
        const selVec = elementById.get(selectedIds[0]);
        if (selVec && selVec.type === "vectorPath" && selVec.nodes && selVec.nodes.length >= 2) {
          const hit = findClosestVectorSegment(
            selVec.nodes,
            Boolean(selVec.closed),
            worldPos,
            10 / Math.max(0.2, viewport.zoom)
          );
          if (hit) {
            setSegmentInsertHover({ elementId: selVec.id, segIndex: hit.segIndex, t: hit.t, point: hit.point });
          } else {
            setSegmentInsertHover(null);
          }
        } else if (segmentInsertHover) {
          setSegmentInsertHover(null);
        }
      }
      return;
    }

    // Pan canvas
    if (dragMode === "pan") {
      const dx = screenPos.x - dragStartScreen.current.x;
      const dy = screenPos.y - dragStartScreen.current.y;
      setViewport({
        ...dragStartViewport.current,
        x: dragStartViewport.current.x + dx,
        y: dragStartViewport.current.y + dy,
      });
      return;
    }

    // Laser pointer dragging
    if (dragMode === "laser") {
      const pt = { x: Math.round(worldPos.x), y: Math.round(worldPos.y), timestamp: Date.now() };
      setLocalLaserPoints((prev) => [...prev.slice(-120), pt]);
      onSendLaserPoint?.(pt);
      return;
    }

    // Eraser dragging (UI-06B: whole freehand strokes + vector paths via segment/curve hit-test)
    if (dragMode === "eraser") {
      const hitThreshold = 14 / Math.max(0.2, viewport.zoom);
      const hitItems = elements.filter((el) => {
        if (el.locked) return false;
        if (el.type === "freehand" || el.type === "draw") {
          return hitTestFreehandStroke(el, worldPos, hitThreshold);
        }
        if (el.type === "vectorPath") {
          return hitTestVectorPath(el, worldPos, hitThreshold);
        }
        return false;
      });
      if (hitItems.length > 0) {
        onDeleteElements(hitItems.map((s) => s.id));
      }
      return;
    }

    // Shape / Frame / Text live drag drafts
    if (dragMode === "create_shape" && shapeDraft) {
      const snapped = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      setShapeDraft({ ...shapeDraft, current: snapped, preserveAspect: e.shiftKey });
      return;
    }
    if (dragMode === "create_frame" && frameDraft) {
      const snapped = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      setFrameDraft({ ...frameDraft, current: snapped, preserveAspect: e.shiftKey });
      return;
    }
    if (dragMode === "create_text" && textDraft) {
      const snapped = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      setTextDraft({ ...textDraft, current: snapped });
      return;
    }

    // Corner-radius live drag on rect / rounded-rect
    if (dragMode === "resize_corner_radius" && cornerRadiusDragRef.current) {
      const { elementId, before } = cornerRadiusDragRef.current;
      const maxR = Math.max(0, Math.min(before.width, before.height) / 2 - (before.strokeWidth || 2));
      const relX = Math.max(0, worldPos.x - before.x);
      const relY = Math.max(0, worldPos.y - before.y);
      const radius = Math.round(Math.max(0, Math.min(maxR, Math.min(relX, relY))));
      setCornerRadiusDrag({ elementId, radius });
      onUpdateElement(elementId, { cornerRadius: radius }, false);
      return;
    }

    // Connector midpoint bend/elbow handle drag
    if (dragMode === "move_connector_midpoint" && midpointDragRef.current) {
      const { connectorId } = midpointDragRef.current;
      const conn = elementById.get(connectorId);
      if (conn) {
        const { startPoint, endPoint, startSide, endSide } = resolveConnectorEndpoints(
          conn,
          elementById,
          connectorSlots.get(conn.id)
        );
        const nextOffset = computeControlOffsetFromDrag(
          startPoint,
          endPoint,
          worldPos,
          conn.lineStyle || "curved",
          startSide,
          endSide
        );
        onUpdateElement(connectorId, { controlOffset: nextOffset }, false);
      }
      return;
    }

    // Freehand drawing with stabilizer & pressure
    if (dragMode === "freehand_draw") {
      const pressure = (e as any).pressure > 0 ? (e as any).pressure : 0.5;
      let targetPt = worldPos;
      if (brushStabilize && drawingStrokePoints.length > 0) {
        const last = drawingStrokePoints[drawingStrokePoints.length - 1];
        const factor = Math.max(0.18, Math.min(0.85, 1 / Math.max(1.2, brushSmooth * 0.65)));
        targetPt = {
          x: last.x + (worldPos.x - last.x) * factor,
          y: last.y + (worldPos.y - last.y) * factor,
        };
      }
      setDrawingStrokePoints((prev) => [...prev, { ...targetPt, pressure }]);
      setDrawingPoints((prev) => [...prev, targetPt]);
      return;
    }

    // Vector Shape Dragging (Shift constrains aspect, respects grid snap)
    if (dragMode === "vector_draw_shape" && vectorShapeDraft) {
      const snapped = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
      setVectorShapeDraft((prev) => (prev ? { ...prev, current: snapped, preserveAspect: e.shiftKey } : null));
      return;
    }

    // Vector Node Moving (respects grid snap; Alt bypasses)
    if (dragMode === "move_vector_node" && activeNodeDrag.current) {
      const { elementId, nodeIndex } = activeNodeDrag.current;
      const target = elements.find((el) => el.id === elementId);
      if (target && target.nodes && target.nodes[nodeIndex]) {
        const snapped = snapPointToGrid(worldPos, dotSpacing, snapEnabled && effectiveGridEnabled && !e.altKey);
        const newNodes = [...target.nodes];
        newNodes[nodeIndex] = {
          ...newNodes[nodeIndex],
          x: Math.round(snapped.x),
          y: Math.round(snapped.y),
        };
        const bounds = computeVectorBounds(newNodes);
        onUpdateElement(
          elementId,
          {
            nodes: newNodes,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          },
          false
        );
      }
      return;
    }

    // Vector Handle Moving (Alt breaks tangent symmetry & converts to corner node; smooth nodes mirror)
    if (dragMode === "move_vector_handle" && activeNodeDrag.current) {
      const { elementId, nodeIndex, handle } = activeNodeDrag.current;
      const target = elements.find((el) => el.id === elementId);
      if (target && target.nodes && target.nodes[nodeIndex] && handle) {
        const node = target.nodes[nodeIndex];
        const newNodes = [...target.nodes];
        const offset = {
          x: Math.round(worldPos.x - node.x),
          y: Math.round(worldPos.y - node.y),
        };
        const oppHandle = handle === "out" ? "in" : "out";
        const breakSymmetry = e.altKey || node.nodeType === "corner";
        if (breakSymmetry && activeTool === "vector-node") {
          newNodes[nodeIndex] = {
            ...node,
            nodeType: "corner",
            [handle]: offset,
          };
        } else {
          newNodes[nodeIndex] = {
            ...node,
            nodeType: "smooth",
            [handle]: offset,
            [oppHandle]: { x: -offset.x, y: -offset.y },
          };
        }
        const bounds = computeVectorBounds(newNodes);
        onUpdateElement(
          elementId,
          {
            nodes: newNodes,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
          },
          false
        );
      }
      return;
    }

    // Connector live dragging
    if (dragMode === "create_connector" && connectorDraft) {
      // Check if hovering near another shape's anchor (margin kept constant in
      // screen pixels so snapping behaves the same at every zoom level).
      const hoverMargin = 20 / Math.max(0.1, viewport.zoom);
      const hoverEl = elements
        .slice()
        .reverse()
        .find(
          (el) =>
            el.type !== "connector" &&
            el.id !== connectorDraft.startBinding?.elementId &&
            worldPos.x >= el.x - hoverMargin &&
            worldPos.x <= el.x + el.width + hoverMargin &&
            worldPos.y >= el.y - hoverMargin &&
            worldPos.y <= el.y + el.height + hoverMargin
        );

      let endBinding: any = undefined;
      let endPoint = worldPos;

      if (hoverEl) {
        const nearest = getNearestAnchor(hoverEl, worldPos);
        endBinding = { elementId: hoverEl.id, anchor: nearest.anchor };
        endPoint = nearest.point;
      }

      setConnectorDraft({
        ...connectorDraft,
        current: endPoint,
        endBinding,
      });
      return;
    }

    // UI-STD-001 Phase 3: dragging an existing connector endpoint (detach/reconnect)
    if (dragMode === "move_connector_endpoint" && endpointDrag) {
      const hoverMargin = 20 / Math.max(0.1, viewport.zoom);
      const connector = elementById.get(endpointDrag.connectorId);
      const otherBoundId =
        endpointDrag.end === "start" ? connector?.endBinding?.elementId : connector?.startBinding?.elementId;
      const hoverEl = elements
        .slice()
        .reverse()
        .find(
          (el) =>
            el.type !== "connector" &&
            el.id !== endpointDrag.connectorId &&
            el.id !== otherBoundId && // never bind both ends to the same element
            worldPos.x >= el.x - hoverMargin &&
            worldPos.x <= el.x + el.width + hoverMargin &&
            worldPos.y >= el.y - hoverMargin &&
            worldPos.y <= el.y + el.height + hoverMargin
        );

      let binding: AnchorBinding | undefined = undefined;
      let current = worldPos;
      if (hoverEl) {
        const nearest = getNearestAnchor(hoverEl, worldPos);
        binding = { elementId: hoverEl.id, anchor: nearest.anchor };
        current = nearest.point;
      }

      setEndpointDrag({ ...endpointDrag, current, binding });
      return;
    }

    // Marquee Selection Box (combines with prior selection when Shift or Multi-select active)
    if (dragMode === "marquee_select") {
      const x = Math.min(dragStartWorld.current.x, worldPos.x);
      const y = Math.min(dragStartWorld.current.y, worldPos.y);
      const width = Math.abs(worldPos.x - dragStartWorld.current.x);
      const height = Math.abs(worldPos.y - dragStartWorld.current.y);
      const box = { x, y, width, height };
      setMarqueeBox(box);

      const hitIds = elements.filter((el) => isElementInBox(el, box)).map((el) => el.id);
      if (marqueeInitialSelectionRef.current.length > 0) {
        setSelectedIds(Array.from(new Set([...marqueeInitialSelectionRef.current, ...hitIds])));
      } else {
        setSelectedIds(hitIds);
      }
      return;
    }

    // Move Elements (with live grid + object edge/center snapping & alignment guides; Alt bypasses)
    if (dragMode === "move_elements") {
      let dx = worldPos.x - dragStartWorld.current.x;
      let dy = worldPos.y - dragStartWorld.current.y;

      const movingIds = new Set(dragStartElementBounds.current.keys());
      const nonMoving = elements.filter((el) => !movingIds.has(el.id));

      // Compute combined initial box of moving elements
      let mMinX = Infinity, mMinY = Infinity, mMaxX = -Infinity, mMaxY = -Infinity;
      dragStartElementBounds.current.forEach((b) => {
        mMinX = Math.min(mMinX, b.x);
        mMinY = Math.min(mMinY, b.y);
        mMaxX = Math.max(mMaxX, b.x + b.width);
        mMaxY = Math.max(mMaxY, b.y + b.height);
      });

      if (Number.isFinite(mMinX) && snapEnabled && !e.altKey) {
        const snapRes = computeSnapResult(
          { x: mMinX + dx, y: mMinY + dy, width: mMaxX - mMinX, height: mMaxY - mMinY },
          nonMoving,
          {
            snapEnabled: true,
            gridEnabled: effectiveGridEnabled,
            guidesEnabled,
            gridSize: dotSpacing,
            zoom: viewport.zoom,
          }
        );
        dx += snapRes.dx;
        dy += snapRes.dy;
        setAlignmentGuides(snapRes.guides);
      } else if (alignmentGuides.length > 0) {
        setAlignmentGuides([]);
      }

      const newTransforms = new Map<string, Partial<BoardElement>>();
      const updated: BoardElement[] = [];

      dragStartElementBounds.current.forEach((initBounds, id) => {
        const target = elementById.get(id);
        if (target && !target.locked && !target.lockPosition) {
          if (target.type === "connector") {
            const isStartBound = Boolean(target.startBinding?.elementId);
            const isEndBound = Boolean(target.endBinding?.elementId);
            if (isStartBound && isEndBound) return;

            const snap = dragStartElementSnapshots.current.get(id);
            const initStart = snap?.startPoint || { x: initBounds.x, y: initBounds.y };
            const initEnd = snap?.endPoint || { x: initBounds.x + initBounds.width, y: initBounds.y + initBounds.height };

            const partial: Partial<BoardElement> = {
              x: Math.round(initBounds.x + dx),
              y: Math.round(initBounds.y + dy),
              startPoint: isStartBound ? target.startPoint : { x: Math.round(initStart.x + dx), y: Math.round(initStart.y + dy) },
              endPoint: isEndBound ? target.endPoint : { x: Math.round(initEnd.x + dx), y: Math.round(initEnd.y + dy) },
            };
            newTransforms.set(id, partial);
            updated.push({ ...target, ...partial });
          } else {
            const partial: Partial<BoardElement> = {
              x: Math.round(initBounds.x + dx),
              y: Math.round(initBounds.y + dy),
            };
            newTransforms.set(id, partial);
            updated.push({ ...target, ...partial });
          }
        }
      });

      activeTransformsRef.current = newTransforms;

      if (updated.length > 0) {
        onBatchUpdateElements(updated, false);
      }
      return;
    }

    // Rotate Element
    if (dragMode === "rotate_element" && selectedElements.length === 1) {
      const el = selectedElements[0];
      if (!el.locked) {
        const cx = el.x + el.width / 2;
        const cy = el.y + el.height / 2;
        const rad = Math.atan2(worldPos.y - cy, worldPos.x - cx);
        let deg = Math.round((rad * 180) / Math.PI + 90);
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        }
        const finalDeg = ((deg % 360) + 360) % 360;
        const newTransforms = new Map<string, Partial<BoardElement>>();
        newTransforms.set(el.id, { rotation: finalDeg });
        activeTransformsRef.current = newTransforms;
        onUpdateElement(el.id, { rotation: finalDeg }, false);
      }
      return;
    }

    // Resize Element or Group (supports local-axis rotated resize, Shift aspect lock, and snapping)
    if (
      dragMode === "resize_element" &&
      activeResizeHandle.current &&
      dragStartSelectionBounds.current
    ) {
      const initBox = dragStartSelectionBounds.current;
      if (initBox.width <= 0 || initBox.height <= 0) return;

      const dx = worldPos.x - dragStartWorld.current.x;
      const dy = worldPos.y - dragStartWorld.current.y;
      const handle = activeResizeHandle.current;
      const minSize = 24;

      if (selectedIds.length === 1) {
        const id = selectedIds[0];
        const initial = dragStartElementSnapshots.current.get(id);
        const target = elementById.get(id);
        if (!initial || !target || target.locked || target.lockDimensions) return;

        const lockAspect = Boolean(target.lockAspectRatio || e.shiftKey);
        const rotation = initial.rotation || 0;
        let nextBox: { x: number; y: number; width: number; height: number };

        if (rotation !== 0) {
          nextBox = computeRotatedResize(
            { x: initial.x, y: initial.y, width: initial.width, height: initial.height },
            rotation,
            handle,
            dragStartWorld.current,
            worldPos,
            lockAspect,
            minSize
          );
          if (alignmentGuides.length > 0) setAlignmentGuides([]);
        } else {
          let newX = initBox.x;
          let newY = initBox.y;
          let newW = initBox.width;
          let newH = initBox.height;

          if (handle.includes("e")) newW = Math.max(minSize, initBox.width + dx);
          if (handle.includes("s")) newH = Math.max(minSize, initBox.height + dy);
          if (handle.includes("w")) {
            const possibleW = initBox.width - dx;
            if (possibleW >= minSize) {
              newX = initBox.x + dx;
              newW = possibleW;
            } else {
              newX = initBox.x + (initBox.width - minSize);
              newW = minSize;
            }
          }
          if (handle.includes("n")) {
            const possibleH = initBox.height - dy;
            if (possibleH >= minSize) {
              newY = initBox.y + dy;
              newH = possibleH;
            } else {
              newY = initBox.y + (initBox.height - minSize);
              newH = minSize;
            }
          }

          if (lockAspect && initBox.height > 0 && initBox.width > 0) {
            const aspect = initBox.width / initBox.height;
            const horizontal = handle.includes("e") || handle.includes("w");
            const vertical = handle.includes("n") || handle.includes("s");
            let widthDriven = horizontal && !vertical;
            if (horizontal && vertical) {
              const dxRel = Math.abs(newW - initBox.width) / initBox.width;
              const dyRel = Math.abs(newH - initBox.height) / initBox.height;
              widthDriven = dxRel >= dyRel;
            }
            if (widthDriven || !vertical) {
              newH = Math.max(minSize, newW / aspect);
              if (handle.includes("n")) newY = initBox.y + (initBox.height - newH);
            } else {
              newW = Math.max(minSize, newH * aspect);
              if (handle.includes("w")) newX = initBox.x + (initBox.width - newW);
            }
          }

          if (snapEnabled && effectiveGridEnabled && !e.altKey) {
            const g = dotSpacing;
            if (handle.includes("e")) newW = Math.max(minSize, Math.round((newX + newW) / g) * g - newX);
            if (handle.includes("s")) newH = Math.max(minSize, Math.round((newY + newH) / g) * g - newY);
          }

          nextBox = { x: newX, y: newY, width: newW, height: newH };
        }

        const partial: Partial<BoardElement> = {
          x: Math.round(nextBox.x),
          y: Math.round(nextBox.y),
          width: Math.round(nextBox.width),
          height: Math.round(nextBox.height),
        };

        if (initial.points && initial.points.length > 0) {
          partial.points = initial.points.map((p) => ({
            x: Math.round(nextBox.x + ((p.x - initBox.x) / initBox.width) * nextBox.width),
            y: Math.round(nextBox.y + ((p.y - initBox.y) / initBox.height) * nextBox.height),
          }));
        }
        if (initial.nodes && initial.nodes.length > 0) {
          const sx = nextBox.width / initBox.width;
          const sy = nextBox.height / initBox.height;
          partial.nodes = initial.nodes.map((n) => ({
            ...n,
            x: Math.round(nextBox.x + (n.x - initBox.x) * sx),
            y: Math.round(nextBox.y + (n.y - initBox.y) * sy),
            in: n.in ? { x: Math.round(n.in.x * sx), y: Math.round(n.in.y * sy) } : undefined,
            out: n.out ? { x: Math.round(n.out.x * sx), y: Math.round(n.out.y * sy) } : undefined,
          }));
        }

        const newTransforms = new Map<string, Partial<BoardElement>>();
        newTransforms.set(id, partial);
        activeTransformsRef.current = newTransforms;

        onUpdateElement(id, partial, false);
      } else {
        // Multi-element / Group proportional scaling
        let newX = initBox.x;
        let newY = initBox.y;
        let newW = initBox.width;
        let newH = initBox.height;

        if (handle.includes("e")) newW = Math.max(minSize, initBox.width + dx);
        if (handle.includes("s")) newH = Math.max(minSize, initBox.height + dy);
        if (handle.includes("w")) {
          const possibleW = initBox.width - dx;
          newX = possibleW >= minSize ? initBox.x + dx : initBox.x + (initBox.width - minSize);
          newW = Math.max(minSize, possibleW);
        }
        if (handle.includes("n")) {
          const possibleH = initBox.height - dy;
          newY = possibleH >= minSize ? initBox.y + dy : initBox.y + (initBox.height - minSize);
          newH = Math.max(minSize, possibleH);
        }

        if (e.shiftKey) {
          const aspect = initBox.width / initBox.height;
          if (Math.abs(newW - initBox.width) / initBox.width >= Math.abs(newH - initBox.height) / initBox.height) {
            newH = Math.max(minSize, newW / aspect);
            if (handle.includes("n")) newY = initBox.y + (initBox.height - newH);
          } else {
            newW = Math.max(minSize, newH * aspect);
            if (handle.includes("w")) newX = initBox.x + (initBox.width - newW);
          }
        }

        const scaleX = newW / initBox.width;
        const scaleY = newH / initBox.height;
        const updatedList: BoardElement[] = [];
        const newTransforms = new Map<string, Partial<BoardElement>>();

        dragStartElementSnapshots.current.forEach((initial, id) => {
          const target = elementById.get(id);
          if (!target || target.locked || target.lockDimensions) return;

          const relX = (initial.x - initBox.x) / initBox.width;
          const relY = (initial.y - initBox.y) / initBox.height;

          let scaledW = Math.max(16, Math.round(initial.width * scaleX));
          let scaledH = Math.max(16, Math.round(initial.height * scaleY));
          if (target.lockAspectRatio && initial.height > 0) {
            const horizontal = handle.includes("e") || handle.includes("w");
            const vertical = handle.includes("n") || handle.includes("s");
            let s = scaleY;
            if (horizontal && !vertical) s = scaleX;
            else if (horizontal && vertical) s = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
            scaledW = Math.max(16, Math.round(initial.width * s));
            scaledH = Math.max(16, Math.round(initial.height * s));
          }

          const scaledEl: BoardElement = {
            ...target,
            x: Math.round(newX + relX * newW),
            y: Math.round(newY + relY * newH),
            width: scaledW,
            height: scaledH,
          };

          if (initial.points && initial.points.length > 0) {
            scaledEl.points = initial.points.map((p) => ({
              x: Math.round(newX + ((p.x - initBox.x) / initBox.width) * newW),
              y: Math.round(newY + ((p.y - initBox.y) / initBox.height) * newH),
            }));
          }

          if (initial.startPoint && !initial.startBinding) {
            scaledEl.startPoint = {
              x: Math.round(newX + ((initial.startPoint.x - initBox.x) / initBox.width) * newW),
              y: Math.round(newY + ((initial.startPoint.y - initBox.y) / initBox.height) * newH),
            };
          }
          if (initial.endPoint && !initial.endBinding) {
            scaledEl.endPoint = {
              x: Math.round(newX + ((initial.endPoint.x - initBox.x) / initBox.width) * newW),
              y: Math.round(newY + ((initial.endPoint.y - initBox.y) / initBox.height) * newH),
            };
          }

          if (initial.fontSize) {
            const fontScale = Math.min(scaleX, scaleY);
            scaledEl.fontSize = Math.max(10, Math.min(96, Math.round(initial.fontSize * fontScale)));
          }

          newTransforms.set(id, scaledEl);
          updatedList.push(scaledEl);
        });

        activeTransformsRef.current = newTransforms;

        if (updatedList.length > 0) {
          onBatchUpdateElements(updatedList, false);
        }
      }
      return;
    }
  };

  // Mouse Up handler
  const handleMouseUp = () => {
    // Laser pointer release
    if (dragMode === "laser") {
      setDragMode("none");
      return;
    }

    // 1. Freehand drawing completion (supports single-click dot as well as smooth strokes)
    if (dragMode === "freehand_draw" && drawingPoints.length >= 1) {
      const sourcePoints =
        drawingStrokePoints.length > 1
          ? drawingStrokePoints
          : drawingPoints.length === 1
          ? [{ ...drawingPoints[0], pressure: 0.5 }, { x: drawingPoints[0].x + 0.5, y: drawingPoints[0].y + 0.5, pressure: 0.5 }]
          : drawingPoints.map((p) => ({ ...p, pressure: 0.5 }));
      const simplified = sourcePoints.length > 2 ? simplifyPoints(sourcePoints, brushSmooth || 2.0) : sourcePoints;

      const bounds = computeSelectionBounds([
        {
          id: "temp",
          type: "freehand",
          x: Math.min(...simplified.map((p) => p.x)),
          y: Math.min(...simplified.map((p) => p.y)),
          width: Math.max(...simplified.map((p) => p.x)) - Math.min(...simplified.map((p) => p.x)),
          height: Math.max(...simplified.map((p) => p.y)) - Math.min(...simplified.map((p) => p.y)),
          zIndex: 10,
        },
      ]);

      const calculatedWidth = brushSize || (brush === "highlighter" ? 24 : brush === "marker" ? 8 : 3);
      const calculatedOpacity = brushOpacity ?? (brush === "highlighter" ? 0.45 : 1);

      const newDraw: BoardElement = {
        id: generateId("stroke"),
        type: "freehand",
        x: bounds?.x || simplified[0].x,
        y: bounds?.y || simplified[0].y,
        width: Math.max(10, bounds?.width || 20),
        height: Math.max(10, bounds?.height || 20),
        strokePoints: simplified,
        points: simplified.map((p) => ({ x: p.x, y: p.y })),
        brush: (brush as BrushType) || "pen",
        color: brushColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
        strokeColor: brushColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
        strokeWidth: calculatedWidth,
        opacity: calculatedOpacity,
        smooth: brushSmooth || 2.0,
        stabilize: brushStabilize,
        zIndex: 10,
      };
      onCreateElement(newDraw);
      setDrawingPoints([]);
      setDrawingStrokePoints([]);
    }

    // 1b. Shape creation completion (click drops default 140x100, drag sizes freely with Shift 1:1)
    if (dragMode === "create_shape" && shapeDraft) {
      const box = computeConstrainedBox(shapeDraft.start, shapeDraft.current, shapeDraft.preserveAspect);
      const isClick = Math.hypot(shapeDraft.current.x - shapeDraft.start.x, shapeDraft.current.y - shapeDraft.start.y) < 6;
      const finalBox = isClick
        ? { x: shapeDraft.start.x - 70, y: shapeDraft.start.y - 50, width: 140, height: 100 }
        : { x: Math.round(box.x), y: Math.round(box.y), width: Math.max(24, Math.round(box.width)), height: Math.max(24, Math.round(box.height)) };

      const newShape: BoardElement = {
        id: generateId(),
        type: "shape",
        shapeType: shapeDraft.shapeType,
        x: finalBox.x,
        y: finalBox.y,
        width: finalBox.width,
        height: finalBox.height,
        content: "",
        fillColor: "#ffffff",
        strokeColor: "#334155",
        strokeWidth: 2,
        cornerRadius: shapeDraft.shapeType === "rounded-rect" ? 12 : 0,
        zIndex: 10,
      };
      onCreateElement(newShape);
      setSelectedIds([newShape.id]);
      if (isClick) setEditingId(newShape.id);
      setShapeDraft(null);
      setActiveTool("select");
    }

    // 1c. Frame creation completion (click drops default 400x300, drag sizes freely)
    if (dragMode === "create_frame" && frameDraft) {
      const box = computeConstrainedBox(frameDraft.start, frameDraft.current, frameDraft.preserveAspect);
      const isClick = Math.hypot(frameDraft.current.x - frameDraft.start.x, frameDraft.current.y - frameDraft.start.y) < 6;
      const finalBox = isClick
        ? { x: frameDraft.start.x - 200, y: frameDraft.start.y - 150, width: 400, height: 300 }
        : { x: Math.round(box.x), y: Math.round(box.y), width: Math.max(80, Math.round(box.width)), height: Math.max(60, Math.round(box.height)) };
      const frameCount = elements.filter((e) => e.type === "frame").length + 1;
      const newFrame: BoardElement = {
        id: generateId(),
        type: "frame",
        x: finalBox.x,
        y: finalBox.y,
        width: finalBox.width,
        height: finalBox.height,
        title: `Frame ${frameCount}`,
        fillColor: "#ffffff",
        strokeColor: "#94a3b8",
        zIndex: 1,
      };
      onCreateElement(newFrame);
      setSelectedIds([newFrame.id]);
      setFrameDraft(null);
      setActiveTool("select");
    }

    // 1d. Text Box creation completion (click drops default box, drag sizes custom width/height)
    if (dragMode === "create_text" && textDraft) {
      const isHeading = selectedTextRole === "heading";
      const resolvedFontSize = selectedTextFontSize || (isHeading ? 28 : 16);
      const isClick = Math.hypot(textDraft.current.x - textDraft.start.x, textDraft.current.y - textDraft.start.y) < 6;
      const finalBox = isClick
        ? {
            x: textDraft.start.x - (isHeading ? 110 : 60),
            y: textDraft.start.y - (isHeading ? 28 : 25),
            width: isHeading ? 240 : 160,
            height: isHeading ? 56 : 50,
          }
        : {
            x: Math.round(Math.min(textDraft.start.x, textDraft.current.x)),
            y: Math.round(Math.min(textDraft.start.y, textDraft.current.y)),
            width: Math.max(80, Math.round(Math.abs(textDraft.current.x - textDraft.start.x))),
            height: Math.max(36, Math.round(Math.abs(textDraft.current.y - textDraft.start.y))),
          };
      const newText: BoardElement = {
        id: generateId(),
        type: "text",
        x: finalBox.x,
        y: finalBox.y,
        width: finalBox.width,
        height: finalBox.height,
        content: "",
        textRole: selectedTextRole,
        fontFamily: selectedTextFontFamily,
        fontSize: resolvedFontSize,
        fontWeight: selectedTextBold || isHeading ? "bold" : "normal",
        fontStyle: selectedTextItalic ? "italic" : "normal",
        textDecoration: selectedTextUnderline ? "underline" : "none",
        textAlign: selectedTextAlign,
        color: selectedTextColor || (isDarkMode ? "#f1f5f9" : "#0f172a"),
        zIndex: 20,
      };
      onCreateElement(newText);
      setSelectedIds([newText.id]);
      setEditingId(newText.id);
      setTextDraft(null);
      setActiveTool("select");
    }

    // 1e. Corner radius drag commit
    if (dragMode === "resize_corner_radius" && cornerRadiusDragRef.current) {
      const { elementId, before } = cornerRadiusDragRef.current;
      const canonical = elementById.get(elementId);
      if (canonical && canonical.cornerRadius !== before.cornerRadius && onCommitOperation) {
        onCommitOperation({
          type: "update",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: boardId || "default",
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: "Adjust corner radius",
          elementId,
          before,
          after: JSON.parse(JSON.stringify(canonical)),
          baseRevision: before.revision,
        });
      }
      cornerRadiusDragRef.current = null;
      setCornerRadiusDrag(null);
    }

    // 1f. Connector midpoint bend/elbow commit
    if (dragMode === "move_connector_midpoint" && midpointDragRef.current) {
      const { connectorId, before } = midpointDragRef.current;
      const canonical = elementById.get(connectorId);
      if (canonical && canonical.controlOffset !== before.controlOffset && onCommitOperation) {
        onCommitOperation({
          type: "update",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: boardId || "default",
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: "Adjust connector bend",
          elementId: connectorId,
          before,
          after: JSON.parse(JSON.stringify(canonical)),
          baseRevision: before.revision,
        });
      }
      midpointDragRef.current = null;
    }

    // 2. Vector Shape creation completion (respects Shift aspect constraint)
    if (dragMode === "vector_draw_shape" && vectorShapeDraft) {
      const box = computeConstrainedBox(
        vectorShapeDraft.start,
        vectorShapeDraft.current,
        Boolean(vectorShapeDraft.preserveAspect)
      );
      const x = Math.round(box.x);
      const y = Math.round(box.y);
      const width = Math.max(20, Math.round(box.width));
      const height = vectorShapeDraft.shape === "line" ? Math.round(box.height) : Math.max(20, Math.round(box.height));

      const lineStart = vectorShapeDraft.start;
      const lineEnd = vectorShapeDraft.current;
      const { nodes, closed } =
        vectorShapeDraft.shape === "line"
          ? {
              closed: false,
              nodes: [
                { x: Math.round(lineStart.x), y: Math.round(lineStart.y), in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, nodeType: "corner" as const },
                { x: Math.round(lineEnd.x), y: Math.round(lineEnd.y), in: { x: 0, y: 0 }, out: { x: 0, y: 0 }, nodeType: "corner" as const },
              ],
            }
          : shapeToVectorNodes(vectorShapeDraft.shape, x, y, width, height);

      const bounds = computeVectorBounds(nodes);

      const newVec: BoardElement = {
        id: generateId("vec"),
        type: "vectorPath",
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        closed,
        nodes,
        vectorStyle: {
          fill: vectorShapeDraft.shape === "line" ? null : vectorFillColor || null,
          stroke: vectorStrokeColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
          strokeWidth: vectorStrokeWidth || 2,
          strokeCap: (vectorStrokeCap as "round" | "butt" | "square") || "round",
          strokeJoin: (vectorStrokeJoin as "round" | "miter" | "bevel") || "round",
          opacity: 1,
        },
        fillColor: vectorShapeDraft.shape === "line" ? undefined : vectorFillColor || undefined,
        strokeColor: vectorStrokeColor || (isDarkMode ? "#f8fafc" : "#0f172a"),
        strokeWidth: vectorStrokeWidth || 2,
        zIndex: 15,
      };
      onCreateElement(newVec);
      setSelectedIds([newVec.id]);
      setVectorShapeDraft(null);
    }

    if (dragMode === "create_connector" && connectorDraft && connectorDraft.semantic) {
      const toId = connectorDraft.endBinding?.elementId;
      const fromId = connectorDraft.startBinding?.elementId;
      if (toId && fromId && toId !== fromId) {
        const screenPt = worldToScreen(connectorDraft.current.x, connectorDraft.current.y, viewport);
        setConnectionTypeMenu({ x: screenPt.x, y: screenPt.y, fromId, toId });
      }
      setConnectorDraft(null);
      setDragMode("none");
    } else if (dragMode === "create_connector" && connectorDraft) {
      const dist = Math.hypot(
        connectorDraft.current.x - connectorDraft.start.x,
        connectorDraft.current.y - connectorDraft.start.y
      );
      // Avoid accidental degenerate 10×10 connectors on micro-clicks
      if (dist >= 8 || (connectorDraft.startBinding && connectorDraft.endBinding && connectorDraft.startBinding.elementId !== connectorDraft.endBinding.elementId)) {
        const newConnector: BoardElement = {
          id: generateId(),
          type: "connector",
          x: Math.min(connectorDraft.start.x, connectorDraft.current.x),
          y: Math.min(connectorDraft.start.y, connectorDraft.current.y),
          width: Math.max(10, Math.abs(connectorDraft.current.x - connectorDraft.start.x)),
          height: Math.max(10, Math.abs(connectorDraft.current.y - connectorDraft.start.y)),
          startPoint: connectorDraft.start,
          endPoint: connectorDraft.current,
          startBinding: connectorDraft.startBinding,
          endBinding: connectorDraft.endBinding,
          strokeColor: selectedConnectorColor,
          strokeWidth: selectedConnectorStrokeWidth,
          strokeStyle: selectedConnectorStrokeStyle,
          arrowStart: selectedConnectorArrowStart,
          arrowEnd: selectedConnectorArrowEnd,
          arrowHeadStyle: selectedConnectorArrowHead,
          lineStyle: selectedConnectorLineStyle,
          zIndex: 8,
        };
        onCreateElement(newConnector);
        setSelectedIds([newConnector.id]);
      }
      setConnectorDraft(null);
      setActiveTool("select");
    }

    // UI-STD-001 Phase 3: commit endpoint detach/reconnect as a single history-
    // recorded update so undo/redo restores bindings and the change persists.
    if (dragMode === "move_connector_endpoint" && endpointDrag) {
      const connector = elementById.get(endpointDrag.connectorId);
      if (connector) {
        const patch: Partial<BoardElement> = {};
        if (endpointDrag.binding) {
          // Attach: store the binding; the endpoint derives from the bound element.
          if (endpointDrag.end === "start") {
            patch.startBinding = endpointDrag.binding;
            patch.startPoint = undefined;
          } else {
            patch.endBinding = endpointDrag.binding;
            patch.endPoint = undefined;
          }
        } else {
          // Detach: clear the binding and keep a free endpoint at the drop point.
          if (endpointDrag.end === "start") {
            patch.startBinding = undefined;
            patch.startPoint = endpointDrag.current;
          } else {
            patch.endBinding = undefined;
            patch.endPoint = endpointDrag.current;
          }
        }
        // Keep the connector's stored bounds enclosing both (resolved) endpoints.
        const resolved = resolveConnectorEndpoints({ ...connector, ...patch }, elementById);
        patch.x = Math.min(resolved.startPoint.x, resolved.endPoint.x);
        patch.y = Math.min(resolved.startPoint.y, resolved.endPoint.y);
        patch.width = Math.max(10, Math.abs(resolved.endPoint.x - resolved.startPoint.x));
        patch.height = Math.max(10, Math.abs(resolved.endPoint.y - resolved.startPoint.y));
        onUpdateElement(connector.id, patch, true);
      }
      setEndpointDrag(null);
      setDragMode("none");
      return;
    }

    // Commit completed gesture transactions as single BoardOperation entries
    if (dragMode === "move_elements" && dragStartElementSnapshots.current.size > 0) {
      const updatesList: { id: string; before: BoardElement; after: BoardElement; baseRevision?: number }[] = [];
      dragStartElementSnapshots.current.forEach((before, id) => {
        const canonical = elementById.get(id);
        const after = canonical ? getEffectiveElement(canonical) : null;
        if (after && (after.x !== before.x || after.y !== before.y)) {
          // If completely bound on both ends, connector endpoints derive 100% from connected elements.
          // Do not write redundant independent x/y records to persistence.
          if (before.type === "connector" && before.startBinding?.elementId && before.endBinding?.elementId) {
            return;
          }
          updatesList.push({
            id,
            before,
            after: JSON.parse(JSON.stringify(after)),
            baseRevision: before.revision,
          });
        }
      });
      if (updatesList.length > 0 && onCommitOperation) {
        onCommitOperation({
          type: "batch_update",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: boardId || "default",
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: updatesList.length === 1 ? `Move ${updatesList[0].before.type}` : `Move ${updatesList.length} elements`,
          updates: updatesList,
        });
      }
    } else if (dragMode === "resize_element" && dragStartElementSnapshots.current.size > 0) {
      const updatesList: { id: string; before: BoardElement; after: BoardElement; baseRevision?: number }[] = [];
      dragStartElementSnapshots.current.forEach((before, id) => {
        const canonical = elementById.get(id);
        const after = canonical ? getEffectiveElement(canonical) : null;
        if (after && (after.width !== before.width || after.height !== before.height || after.x !== before.x || after.y !== before.y)) {
          // UI-STD-001 Phase 7: persist the resized dimensions under the card's
          // active display mode so each mode keeps independent dimensions.
          let committed = after;
          if (
            after.type === "document-card" &&
            settingsManager.getSettings().windowManagement.rememberDisplaySizes !== false
          ) {
            const mode = after.documentDisplayMode ?? "compact";
            committed = {
              ...after,
              displaySizes: { ...(after.displaySizes ?? {}), [mode]: { width: after.width, height: after.height } },
            };
          }
          updatesList.push({
            id,
            before,
            after: JSON.parse(JSON.stringify(committed)),
            baseRevision: before.revision,
          });
        }
      });
      if (updatesList.length > 0 && onCommitOperation) {
        onCommitOperation({
          type: "batch_update",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: boardId || "default",
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: updatesList.length === 1 ? `Resize ${updatesList[0].before.type}` : `Resize ${updatesList.length} elements`,
          updates: updatesList,
        });
      }
    } else if (dragMode === "rotate_element" && dragStartElementSnapshots.current.size > 0) {
      dragStartElementSnapshots.current.forEach((before, id) => {
        const canonical = elementById.get(id);
        const after = canonical ? getEffectiveElement(canonical) : null;
        if (after && after.rotation !== before.rotation && onCommitOperation) {
          onCommitOperation({
            type: "update",
            operationId: createOperationId(),
            transactionId: createTransactionId(),
            boardId: boardId || "default",
            actorId: currentUser.id,
            actorName: currentUser.name,
            timestamp: Date.now(),
            description: `Rotate ${before.type}`,
            elementId: id,
            before,
            after: JSON.parse(JSON.stringify(after)),
            baseRevision: before.revision,
          });
        }
      });
    } else if ((dragMode === "move_vector_node" || dragMode === "move_vector_handle") && dragStartElementSnapshots.current.size > 0) {
      dragStartElementSnapshots.current.forEach((before, id) => {
        const canonical = elementById.get(id);
        const after = canonical ? getEffectiveElement(canonical) : null;
        if (after && JSON.stringify(after.nodes) !== JSON.stringify(before.nodes) && onCommitOperation) {
          onCommitOperation({
            type: "update",
            operationId: createOperationId(),
            transactionId: createTransactionId(),
            boardId: boardId || "default",
            actorId: currentUser.id,
            actorName: currentUser.name,
            timestamp: Date.now(),
            description: "Edit vector path",
            elementId: id,
            before,
            after: JSON.parse(JSON.stringify(after)),
            baseRevision: before.revision,
          });
        }
      });
    }

    activeTransformsRef.current.clear();
    setActiveTransforms(new Map());
    setAlignmentGuides([]);
    setDragMode("none");
    setMarqueeBox(null);
    activeResizeHandle.current = null;
    activeNodeDrag.current = null;
    dragStartSelectionBounds.current = null;
    dragStartElementSnapshots.current.clear();
  };

  const handleMouseUpRef = useRef(handleMouseUp);
  handleMouseUpRef.current = handleMouseUp;

  // While dragging, embedded apps (iframes inside cards) must not swallow the pointer — otherwise
  // moving or releasing over one leaves the drag stuck to the cursor.
  useEffect(() => {
    if (dragMode === "none") return;
    document.body.classList.add("foundry-canvas-dragging");
    return () => document.body.classList.remove("foundry-canvas-dragging");
  }, [dragMode]);

  useEffect(() => {
    if (dragMode === "none") return;
    const endActiveDrag = () => {
      handleMouseUpRef.current();
    };
    window.addEventListener("mouseup", endActiveDrag);
    window.addEventListener("pointerup", endActiveDrag);
    window.addEventListener("pointercancel", endActiveDrag);
    window.addEventListener("blur", endActiveDrag);
    return () => {
      window.removeEventListener("mouseup", endActiveDrag);
      window.removeEventListener("pointerup", endActiveDrag);
      window.removeEventListener("pointercancel", endActiveDrag);
      window.removeEventListener("blur", endActiveDrag);
    };
  }, [dragMode]);

  // Phase 4 — start a semantic workflow connection from a document card's
  // Workflow-mode connection handle. Reuses the existing connector-draft drag
  // machinery (hover-to-snap, live draft line); the only difference is what
  // happens on drop (see the `create_connector` branch of handleMouseUp).
  const handleBeginWorkflowConnection = useCallback(
    (elementId: string, anchor: "top" | "bottom" | "left" | "right") => {
      const el = elements.find((e) => e.id === elementId);
      if (!el) return;
      const point = getAnchorPoint(el, anchor);
      setDragMode("create_connector");
      setConnectorDraft({
        start: point,
        current: point,
        startBinding: { elementId, anchor },
        semantic: true,
      });
    },
    [elements]
  );

  // Element Click & Drag start
  const handleElementMouseDown = (e: React.MouseEvent, element: BoardElement) => {
    e.stopPropagation();

    // Dismiss open radial menu or context menu
    if (radialMenu.isOpen) setRadialMenu((prev) => ({ ...prev, isOpen: false }));
    if (contextMenu.isOpen) setContextMenu((prev) => ({ ...prev, isOpen: false }));

    // Eyedropper tool click on element
    if (activeTool === "eyedropper" && e.button === 0) {
      const sampled = element.strokeColor || element.color || element.fillColor || (element as any).brushColor || "#3b82f6";
      setBrushColor?.(sampled);
      setVectorStrokeColor?.(sampled);
      showToast(`Sampled color: ${sampled}`);
      setActiveTool("draw");
      return;
    }

    // If middle click or spacebar, prioritize pan
    if (e.button === 1 || activeTool === "hand" || isSpacePressed) {
      handleMouseDown(e);
      return;
    }

    // Creation, drawing, pen, eraser, laser, comment, and connector tools act on canvas directly even over existing elements
    if (
      activeTool === "connector" ||
      activeTool === "draw" ||
      activeTool === "eraser" ||
      activeTool === "vector-pen" ||
      activeTool === "vector-line" ||
      activeTool === "vector-rect" ||
      activeTool === "vector-ellipse" ||
      activeTool === "vector-star" ||
      activeTool === "vector-polygon" ||
      activeTool === "shape" ||
      activeTool === "frame" ||
      activeTool === "text" ||
      activeTool === "sticky" ||
      activeTool === "comment" ||
      activeTool === "laser"
    ) {
      handleMouseDown(e);
      return;
    }

    // Area selection mode: dragging even on top of elements draws a selection box
    if (activeTool === "select" && selectionMode === "area" && e.button === 0) {
      handleMouseDown(e);
      return;
    }

    const additiveSelection = e.shiftKey || (activeTool === "select" && selectionMode === "multi");
    let newSelected: string[] = [];

    if (element.groupId) {
      // Find all elements in this group
      const groupMembers = elements.filter((el) => el.groupId === element.groupId);
      const groupMemberIds = groupMembers.map((el) => el.id);

      const isEntireGroupAlreadySelected =
        groupMemberIds.length > 1 &&
        groupMemberIds.every((id) => selectedIds.includes(id)) &&
        selectedIds.length === groupMemberIds.length;

      if (additiveSelection) {
        // Toggle entire group
        const allGroupSelected = groupMemberIds.every((id) => selectedIds.includes(id));
        if (allGroupSelected) {
          newSelected = selectedIds.filter((id) => !groupMemberIds.includes(id));
        } else {
          newSelected = Array.from(new Set([...selectedIds, ...groupMemberIds]));
        }
      } else if (isEntireGroupAlreadySelected) {
        // If the entire group was already selected and user clicks on this child again, allow sub-selection
        newSelected = [element.id];
      } else {
        // Single click: select the entire group as a unified object
        newSelected = groupMemberIds;
      }
    } else {
      // Standalone element without groupId
      if (additiveSelection) {
        if (selectedIds.includes(element.id)) {
          newSelected = selectedIds.filter((id) => id !== element.id);
        } else {
          newSelected = [...selectedIds, element.id];
        }
      } else {
        if (!selectedIds.includes(element.id)) {
          newSelected = [element.id];
        } else {
          newSelected = [...selectedIds];
        }
      }
    }

    setSelectedIds(newSelected);

    // Prepare move elements drag
    const screenPos = { x: e.clientX, y: e.clientY };
    const worldPos = getWorldPointFromClient(screenPos.x, screenPos.y);
    dragStartScreen.current = screenPos;
    dragStartWorld.current = worldPos;

    const boundsMap = new Map();
    const movingIds = new Set(newSelected);

    // Frame moves children: moving a frame moves all objects situated inside its boundary
    newSelected.forEach((selectedId) => {
      const selectedEl = elements.find((el) => el.id === selectedId);
      if (selectedEl && selectedEl.type === "frame") {
        elements.forEach((other) => {
          if (other.id !== selectedEl.id && other.type !== "frame" && !other.locked) {
            const centerX = other.x + other.width / 2;
            const centerY = other.y + other.height / 2;
            if (
              centerX >= selectedEl.x &&
              centerX <= selectedEl.x + selectedEl.width &&
              centerY >= selectedEl.y &&
              centerY <= selectedEl.y + selectedEl.height
            ) {
              movingIds.add(other.id);
            }
          }
        });
      }

      // Group members move together
      if (selectedEl && selectedEl.groupId) {
        elements.forEach((other) => {
          if (other.groupId === selectedEl.groupId && !other.locked) {
            movingIds.add(other.id);
          }
        });
      }
    });

    const snapMap = new Map<string, BoardElement>();
    elements.forEach((el) => {
      if (movingIds.has(el.id)) {
        boundsMap.set(el.id, { x: el.x, y: el.y, width: el.width, height: el.height });
        snapMap.set(el.id, JSON.parse(JSON.stringify(el)));
      }
    });
    dragStartElementBounds.current = boundsMap;
    dragStartElementSnapshots.current = snapMap;
    setDragMode("move_elements");
  };

  // Resize Handle Mouse Down
  const handleResizeMouseDown = (e: React.MouseEvent, handle: ResizeHandle) => {
    e.stopPropagation();
    activeResizeHandle.current = handle;
    const screenPos = { x: e.clientX, y: e.clientY };
    dragStartScreen.current = screenPos;
    dragStartWorld.current = getWorldPointFromClient(screenPos.x, screenPos.y);

    const selectedList = elements.filter((item) => selectedIds.includes(item.id));
    const bounds = computeSelectionBounds(selectedList);
    dragStartSelectionBounds.current = bounds;

    const snapMap = new Map<string, BoardElement>();
    const boundsMap = new Map();
    selectedList.forEach((el) => {
      snapMap.set(el.id, JSON.parse(JSON.stringify(el)));
      boundsMap.set(el.id, { x: el.x, y: el.y, width: el.width, height: el.height });
    });
    dragStartElementSnapshots.current = snapMap;
    dragStartElementBounds.current = boundsMap;

    setDragMode("resize_element");
  };

  // Rotation Handle Mouse Down
  const handleRotateMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    const screenPos = { x: e.clientX, y: e.clientY };
    dragStartScreen.current = screenPos;
    dragStartWorld.current = getWorldPointFromClient(screenPos.x, screenPos.y);
    if (selectedElements.length === 1) {
      dragStartElementSnapshots.current = new Map([
        [selectedElements[0].id, JSON.parse(JSON.stringify(selectedElements[0]))],
      ]);
    }
    setDragMode("rotate_element");
  };

  // Cursor style based on current tool & mode
  const getCanvasCursor = () => {
    if (dragMode === "pan") return "grabbing";
    if (activeTool === "hand" || isSpacePressed) return "grab";
    if (activeTool === "eyedropper") return "crosshair";
    if (activeTool === "draw" || activeTool === "vector-pen") return "crosshair";
    if (activeTool === "vector-node") return "pointer";
    if (activeTool === "eraser") return "crosshair";
    if (activeTool === "connector") return "crosshair";
    if (activeTool === "comment") return "crosshair";
    if (activeTool === "select" && selectionMode === "area") return "crosshair";
    if (activeTool === "sticky" || activeTool === "shape" || activeTool === "text" || activeTool === "frame")
      return "cell";
    return "default";
  };

  // Selected element bounding box computation (uses effectiveElements for zero-lag preview alignment)
  const selectedElements = useMemo(
    () => effectiveElements.filter((el) => selectedIds.includes(el.id)),
    [effectiveElements, selectedIds]
  );
  const selectionBounds = useMemo(
    () => computeSelectionBounds(selectedElements),
    [selectedElements]
  );

  // UI-STD-001 Phase 6/10 layering: connectors stay on layer 2 and canvas
  // elements on layer 3. In particular, transparent connector hit areas must
  // not sit above card bodies and intercept dragging or text selection.
  const sortedElements = useMemo(
    () => [...effectiveElements].sort((a, b) => {
      const aConnector = a.type === "connector";
      const bConnector = b.type === "connector";
      if (aConnector !== bConnector) return aConnector ? -1 : 1;
      return (a.zIndex || 0) - (b.zIndex || 0);
    }),
    [effectiveElements]
  );
  const visibleElements = useMemo(() => getVisibleElements({
    elements: effectiveElements, sortedElements, viewport,
    viewportWidth: window.innerWidth, viewportHeight: window.innerHeight,
    selectedIds, editingId,
  }), [effectiveElements, editingId, selectedIds, sortedElements, viewport]);

  return (
    <div
      ref={containerRef}
      id="infinite-canvas-viewport"
      data-board-canvas="true"
      className={`w-screen h-screen overflow-hidden relative select-none transition-colors duration-200 ${
        isDarkMode ? "bg-[#0B0D0F] text-[#F5F5F5]" : "bg-[#F2EFE7] text-slate-800"
      }`}
      style={{
        cursor: getCanvasCursor(),
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onWheel={handleWheel}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={(e) => {
        e.preventDefault();
        const screenPos = { x: e.clientX, y: e.clientY };
        const worldPos = getWorldPointFromClient(screenPos.x, screenPos.y);
        // Find if right-click hit an element (highest zIndex first)
        const hit = [...elements]
          .sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0))
          .find(
            (el) =>
              worldPos.x >= el.x &&
              worldPos.x <= el.x + el.width &&
              worldPos.y >= el.y &&
              worldPos.y <= el.y + el.height
          );
        if (hit && !selectedIds.includes(hit.id)) {
          setSelectedIds([hit.id]);
        }
        setContextMenu({
          isOpen: true,
          x: screenPos.x,
          y: screenPos.y,
          targetElement: hit || null,
        });
      }}
    >
      {/* Behind-Canvas Wallpaper Atmosphere Layer */}
      <CanvasWallpaperLayer
        wallpaper={wallpaperCfg}
        reducedMotion={reducedMotion}
        isDarkMode={isDarkMode}
      />

      {/* Canvas World Container */}
      <div className="w-full h-full absolute inset-0 pointer-events-auto z-[1]">
        {/* SVG Canvas Workspace Layer */}
        <svg
        className="w-full h-full absolute inset-0 overflow-visible"
        style={{
          transformOrigin: "0 0",
        }}
      >
        <defs>
          {/* Infinite dot grid pattern */}
          <pattern
            id="canvas-dot-grid"
            x={viewport.x % (dotSpacing * viewport.zoom)}
            y={viewport.y % (dotSpacing * viewport.zoom)}
            width={dotSpacing * viewport.zoom}
            height={dotSpacing * viewport.zoom}
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx={(dotSpacing * viewport.zoom) / 2}
              cy={(dotSpacing * viewport.zoom) / 2}
              r={Math.max(1, 1.2 * Math.min(1.5, viewport.zoom))}
              fill={isDarkMode ? "#383D45" : "#B8A990"}
              opacity={
                (isDarkMode ? 0.85 : 0.45) * (wallpaperCfg?.gridOpacity ?? 0.65)
              }
            />
          </pattern>
        </defs>

        {/* Base Canvas Background Fill (transparent when Soft/Visible wallpaper is active) */}
        {wallpaperCfg.mode === "clean" && (
          <rect width="100%" height="100%" fill={isDarkMode ? "#0B0D10" : "#F3F4F6"} />
        )}

        {/* Infinite Grid Background */}
        {effectiveGridEnabled && <rect width="100%" height="100%" fill="url(#canvas-dot-grid)" />}

        {/* Transformed World Container */}
        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {/* Elements */}
          {visibleElements.map((el) => {
            const isSelected = selectedIds.includes(el.id);
            const isEditing = editingId === el.id;

            return (
              <g
                key={el.id}
                onMouseDown={(e) => handleElementMouseDown(e, el)}
              >
                {el.type === "connector" ? (
                  <ConnectorView
                    element={el}
                    boundStart={elementById.get(el.startBinding?.elementId || el.startElementId || "")}
                    boundEnd={elementById.get(el.endBinding?.elementId || el.endElementId || "")}
                    isSelected={isSelected}
                    isDarkMode={isDarkMode}
                    routePoints={connectorRoutes.get(el.id)}
                    startSlot={connectorSlots.get(el.id)?.start ? `${connectorSlots.get(el.id)!.start!.index}/${connectorSlots.get(el.id)!.start!.count}` : undefined}
                    endSlot={connectorSlots.get(el.id)?.end ? `${connectorSlots.get(el.id)!.end!.index}/${connectorSlots.get(el.id)!.end!.count}` : undefined}
                  />
                ) : (
                  <ElementView
                    element={el}
                    isSelected={isSelected}
                    isEditing={isEditing}
                    currentUser={currentUser}
                    onStartEditing={handleStartEditing}
                    onUpdateContent={handleUpdateContent}
                    onAddReaction={onAddReaction}
                    onUpdateElement={onUpdateElement}
                    onDeleteElement={handleDeleteElement}
                    onDuplicateElement={handleDuplicateElement}
                    onBeginWorkflowConnection={handleBeginWorkflowConnection}
                    onEnterVectorNodeEdit={handleEnterVectorNodeEdit}
                    onNotify={showToast}
                    onOpenSourceModal={handleOpenSourceModal}
                    zoom={viewport.zoom}
                    isDarkMode={isDarkMode}
                  />
                )}
              </g>
            );
          })}

          {/* UI-STD-001 Phase 3: magnetic edge snap points during connector creation */}
          {dragMode === "create_connector" && connectorDraft && (
            <g>
              {connectorDraft.startBinding &&
                (() => {
                  const el = elementById.get(connectorDraft.startBinding!.elementId);
                  return el ? renderSnapDots(el, connectorDraft.startBinding!.anchor as AnchorPosition, viewport.zoom) : null;
                })()}
              {connectorDraft.endBinding &&
                (() => {
                  const el = elementById.get(connectorDraft.endBinding!.elementId);
                  return el ? renderSnapDots(el, connectorDraft.endBinding!.anchor as AnchorPosition, viewport.zoom) : null;
                })()}
            </g>
          )}

          {/* UI-STD-001 Phase 3: snap points while dragging an existing endpoint */}
          {dragMode === "move_connector_endpoint" &&
            endpointDrag?.binding &&
            (() => {
              const el = elementById.get(endpointDrag.binding!.elementId);
              return el ? renderSnapDots(el, endpointDrag.binding!.anchor as AnchorPosition, viewport.zoom) : null;
            })()}

          {/* UI-STD-001 Phase 3 + UI-06B: endpoint & midpoint bend/elbow handles on the selected connector */}
          {dragMode === "none" &&
            selectedIds.length === 1 &&
            (() => {
              const el = elementById.get(selectedIds[0]);
              if (!el || el.type !== "connector") return null;
              const { startPoint, endPoint, startSide, endSide } = resolveConnectorEndpoints(el, elementById, connectorSlots.get(el.id));
              const z = Math.max(0.1, viewport.zoom);
              const r = 6 / z;
              const midHandle = getConnectorMidpointHandle(
                startPoint,
                endPoint,
                el.lineStyle || "curved",
                el.controlOffset,
                startSide,
                endSide
              );
              const renderHandle = (point: Point, end: "start" | "end") => (
                <circle
                  key={end}
                  cx={point.x}
                  cy={point.y}
                  r={r}
                  fill="#BCE5F8"
                  stroke="#0B0D0F"
                  strokeWidth={1.5 / z}
                  style={{ cursor: "grab", pointerEvents: "auto" }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setEndpointDrag({
                      connectorId: el.id,
                      end,
                      current: point,
                      binding: end === "start" ? el.startBinding : el.endBinding,
                    });
                    setDragMode("move_connector_endpoint");
                  }}
                />
              );
              return (
                <g>
                  {renderHandle(startPoint, "start")}
                  {renderHandle(endPoint, "end")}
                  {midHandle && (
                    <g
                      style={{ cursor: midHandle.kind === "elbow" ? "ew-resize" : "move", pointerEvents: "auto" }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        midpointDragRef.current = {
                          connectorId: el.id,
                          before: JSON.parse(JSON.stringify(el)),
                        };
                        setDragMode("move_connector_midpoint");
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onUpdateElement(el.id, { controlOffset: undefined }, true);
                        showToast("Reset connector curve to automatic routing");
                      }}
                    >
                      <title>{midHandle.kind === "elbow" ? "Drag to shift elbow (double-click to reset)" : "Drag to bend curve (double-click to reset)"}</title>
                      <rect
                        x={midHandle.point.x - r}
                        y={midHandle.point.y - r}
                        width={r * 2}
                        height={r * 2}
                        fill="#ffffff"
                        stroke="#557C7B"
                        strokeWidth={1.8 / z}
                        rx={1.5 / z}
                        transform={`rotate(45 ${midHandle.point.x} ${midHandle.point.y})`}
                      />
                    </g>
                  )}
                </g>
              );
            })()}

          {/* Active Freehand Draw in progress */}
          {dragMode === "freehand_draw" && (drawingStrokePoints.length > 0 || drawingPoints.length > 0) && (
            <path
              d={
                drawingStrokePoints.length > 1
                  ? getSvgPathFromStrokePoints(drawingStrokePoints)
                  : `M ${drawingPoints.map((p) => `${p.x} ${p.y}`).join(" L ")}`
              }
              fill="none"
              stroke={brushColor || (isDarkMode ? "#f8fafc" : "#0f172a")}
              strokeWidth={brushSize || (brush === "highlighter" ? 24 : brush === "marker" ? 8 : 3)}
              strokeLinecap={brush === "highlighter" ? "square" : "round"}
              strokeLinejoin="round"
              opacity={brushOpacity ?? (brush === "highlighter" ? 0.45 : 1)}
              style={{
                mixBlendMode: brush === "highlighter" ? (isDarkMode ? "screen" : "multiply") : "normal",
              }}
            />
          )}

          {/* UI-06B: Live Vector Pen rubber-band next-segment preview & close ring */}
          {activeTool === "vector-pen" && activePenPathId && (() => {
            const penVec = elementById.get(activePenPathId);
            if (!penVec || !penVec.nodes || penVec.nodes.length === 0 || penVec.closed) return null;
            const z = Math.max(0.1, viewport.zoom);
            const first = penVec.nodes[0];
            const last = penVec.nodes[penVec.nodes.length - 1];
            const isNearStart =
              penHoverWorld &&
              penVec.nodes.length >= 3 &&
              Math.hypot(penHoverWorld.x - first.x, penHoverWorld.y - first.y) <= 12 / z;
            const targetPt = isNearStart ? first : penHoverWorld;
            const hasOut = Boolean(last.out && (last.out.x !== 0 || last.out.y !== 0));
            const previewD = targetPt
              ? hasOut
                ? `M ${last.x} ${last.y} C ${last.x + (last.out?.x || 0)} ${last.y + (last.out?.y || 0)}, ${targetPt.x} ${targetPt.y}, ${targetPt.x} ${targetPt.y}`
                : `M ${last.x} ${last.y} L ${targetPt.x} ${targetPt.y}`
              : "";
            return (
              <g className="pointer-events-none">
                {previewD && (
                  <path
                    d={previewD}
                    fill="none"
                    stroke="#39E58C"
                    strokeWidth={1.6 / z}
                    strokeDasharray={`${5 / z},${4 / z}`}
                    opacity={0.9}
                  />
                )}
                {penVec.nodes.map((n, idx) => (
                  <circle
                    key={`pen-pt-${idx}`}
                    cx={n.x}
                    cy={n.y}
                    r={(idx === 0 && isNearStart ? 8 : 4.5) / z}
                    fill={idx === 0 && isNearStart ? "#39E58C" : "#ffffff"}
                    stroke="#39E58C"
                    strokeWidth={2 / z}
                  />
                ))}
                {last.out && (last.out.x !== 0 || last.out.y !== 0) && (
                  <>
                    <line
                      x1={last.x}
                      y1={last.y}
                      x2={last.x + last.out.x}
                      y2={last.y + last.out.y}
                      stroke="#39E58C"
                      strokeWidth={1 / z}
                      opacity={0.7}
                    />
                    <circle
                      cx={last.x + last.out.x}
                      cy={last.y + last.out.y}
                      r={3 / z}
                      fill="#39E58C"
                    />
                  </>
                )}
              </g>
            );
          })()}

          {/* Active Shape / Frame / Text Drag Draft Previews */}
          {dragMode === "create_shape" && shapeDraft && (() => {
            const box = computeConstrainedBox(shapeDraft.start, shapeDraft.current, shapeDraft.preserveAspect);
            const z = Math.max(0.1, viewport.zoom);
            return (
              <g className="pointer-events-none">
                <rect
                  x={box.x}
                  y={box.y}
                  width={Math.max(2, box.width)}
                  height={Math.max(2, box.height)}
                  rx={shapeDraft.shapeType === "rounded-rect" ? 12 : shapeDraft.shapeType === "circle" ? Math.min(box.width, box.height) / 2 : 0}
                  fill="rgba(85,124,123,0.12)"
                  stroke="#557C7B"
                  strokeWidth={1.5 / z}
                  strokeDasharray={`${4 / z},${3 / z}`}
                />
                {box.width > 20 && (
                  <text
                    x={box.x + box.width / 2}
                    y={box.y + box.height + 16 / z}
                    textAnchor="middle"
                    fill="#557C7B"
                    fontSize={11 / z}
                    fontFamily="ui-monospace, monospace"
                  >
                    {Math.round(box.width)} × {Math.round(box.height)}
                  </text>
                )}
              </g>
            );
          })()}
          {dragMode === "create_frame" && frameDraft && (() => {
            const box = computeConstrainedBox(frameDraft.start, frameDraft.current, frameDraft.preserveAspect);
            const z = Math.max(0.1, viewport.zoom);
            return (
              <g className="pointer-events-none">
                <rect
                  x={box.x}
                  y={box.y}
                  width={Math.max(2, box.width)}
                  height={Math.max(2, box.height)}
                  fill="rgba(148,163,184,0.12)"
                  stroke="#94a3b8"
                  strokeWidth={1.5 / z}
                  strokeDasharray={`${6 / z},${4 / z}`}
                />
              </g>
            );
          })()}
          {dragMode === "create_text" && textDraft && (() => {
            const z = Math.max(0.1, viewport.zoom);
            const x = Math.min(textDraft.start.x, textDraft.current.x);
            const y = Math.min(textDraft.start.y, textDraft.current.y);
            const w = Math.abs(textDraft.current.x - textDraft.start.x);
            const h = Math.abs(textDraft.current.y - textDraft.start.y);
            return (
              <rect
                x={x}
                y={y}
                width={Math.max(2, w)}
                height={Math.max(2, h)}
                fill="rgba(59,130,246,0.08)"
                stroke="#3b82f6"
                strokeWidth={1.25 / z}
                strokeDasharray={`${4 / z},${3 / z}`}
                className="pointer-events-none"
              />
            );
          })()}

          {/* Active Vector Shape Draft Preview (Shift aspect-constrained & true line/polygon) */}
          {dragMode === "vector_draw_shape" && vectorShapeDraft && (() => {
            const box = computeConstrainedBox(
              vectorShapeDraft.start,
              vectorShapeDraft.current,
              Boolean(vectorShapeDraft.preserveAspect)
            );
            const d =
              vectorShapeDraft.shape === "line"
                ? `M ${vectorShapeDraft.start.x} ${vectorShapeDraft.start.y} L ${vectorShapeDraft.current.x} ${vectorShapeDraft.current.y}`
                : (() => {
                    const { nodes, closed } = shapeToVectorNodes(
                      vectorShapeDraft.shape,
                      box.x,
                      box.y,
                      Math.max(10, box.width),
                      Math.max(10, box.height)
                    );
                    return vectorNodesToSvgPath(nodes, closed);
                  })();

            return (
              <path
                d={d}
                fill={vectorShapeDraft.shape === "line" ? "none" : vectorFillColor || "none"}
                stroke={vectorStrokeColor || (isDarkMode ? "#f8fafc" : "#0f172a")}
                strokeWidth={vectorStrokeWidth || 2}
                strokeDasharray="4,4"
                strokeLinecap={vectorStrokeCap || "round"}
                strokeLinejoin={vectorStrokeJoin || "round"}
                className="pointer-events-none"
              />
            );
          })()}

          {/* Active Connector Draft Preview (matches active straight/curved/elbow style) */}
          {dragMode === "create_connector" && connectorDraft && (
            <path
              d={getConnectorPath(
                connectorDraft.start,
                connectorDraft.current,
                selectedConnectorLineStyle
              )}
              fill="none"
              stroke={selectedConnectorColor || "#3b82f6"}
              strokeWidth={Math.max(1.5, selectedConnectorStrokeWidth)}
              strokeDasharray="5,4"
              className="pointer-events-none"
            />
          )}

          {/* UI-06B: Smart Alignment Guides */}
          {alignmentGuides.length > 0 && (
            <g className="pointer-events-none">
              {alignmentGuides.map((g, idx) => (
                <line
                  key={`guide-${idx}`}
                  x1={g.axis === "x" ? g.position : g.start}
                  y1={g.axis === "y" ? g.position : g.start}
                  x2={g.axis === "x" ? g.position : g.end}
                  y2={g.axis === "y" ? g.position : g.end}
                  stroke="#38bdf8"
                  strokeWidth={1 / Math.max(0.1, viewport.zoom)}
                  strokeDasharray={`${4 / Math.max(0.1, viewport.zoom)},${3 / Math.max(0.1, viewport.zoom)}`}
                />
              ))}
            </g>
          )}

          {/* Marquee Selection Rectangle */}
          {marqueeBox && (
            <rect
              x={marqueeBox.x}
              y={marqueeBox.y}
              width={marqueeBox.width}
              height={marqueeBox.height}
              fill="rgba(85, 124, 123, 0.12)"
              stroke="#557C7B"
              strokeWidth={1 / viewport.zoom}
              strokeDasharray="4,4"
              className="pointer-events-none"
            />
          )}

          {/* Bounding Box & 8 Resize Handles for single selection OR Vector Node Handles */}
          {selectedElements.length === 1 &&
            !selectedElements[0].locked &&
            selectedElements[0].type !== "connector" &&
            !(activeTool === "vector-pen" && activePenPathId === selectedElements[0].id) && (
            (() => {
              const el = selectedElements[0];

              // Vector Node Direct Manipulation Mode
              if (activeTool === "vector-node" && el.type === "vectorPath" && el.nodes && el.nodes.length > 0) {
                const nodeRadius = 5.5 / viewport.zoom;
                const handleRadius = 4 / viewport.zoom;

                return (
                  <g className="pointer-events-auto">
                    {/* Path subtle contour outline */}
                    <path
                      d={vectorNodesToSvgPath(el.nodes, el.closed)}
                      fill="none"
                      stroke="#9333ea"
                      strokeWidth={1 / viewport.zoom}
                      strokeDasharray="3,3"
                      className="pointer-events-none"
                    />

                    {/* Bezier control handles for currently selected node */}
                    {activeNodeIdx !== null && el.nodes[activeNodeIdx] && (() => {
                      const n = el.nodes[activeNodeIdx];
                      return (
                        <g key={`handles-${activeNodeIdx}`}>
                          {n.in && (n.in.x !== 0 || n.in.y !== 0) && (
                            <>
                              <line
                                x1={n.x}
                                y1={n.y}
                                x2={n.x + n.in.x}
                                y2={n.y + n.in.y}
                                stroke="#c084fc"
                                strokeWidth={1 / viewport.zoom}
                              />
                              <circle
                                cx={n.x + n.in.x}
                                cy={n.y + n.in.y}
                                r={handleRadius}
                                fill="#a855f7"
                                stroke="#ffffff"
                                strokeWidth={1.5 / viewport.zoom}
                                style={{ cursor: "crosshair" }}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  dragStartElementSnapshots.current = new Map([[el.id, JSON.parse(JSON.stringify(el))]]);
                                  activeNodeDrag.current = {
                                    elementId: el.id,
                                    nodeIndex: activeNodeIdx,
                                    handle: "in",
                                  };
                                  setDragMode("move_vector_handle");
                                }}
                              />
                            </>
                          )}
                          {n.out && (n.out.x !== 0 || n.out.y !== 0) && (
                            <>
                              <line
                                x1={n.x}
                                y1={n.y}
                                x2={n.x + n.out.x}
                                y2={n.y + n.out.y}
                                stroke="#c084fc"
                                strokeWidth={1 / viewport.zoom}
                              />
                              <circle
                                cx={n.x + n.out.x}
                                cy={n.y + n.out.y}
                                r={handleRadius}
                                fill="#a855f7"
                                stroke="#ffffff"
                                strokeWidth={1.5 / viewport.zoom}
                                style={{ cursor: "crosshair" }}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  dragStartElementSnapshots.current = new Map([[el.id, JSON.parse(JSON.stringify(el))]]);
                                  activeNodeDrag.current = {
                                    elementId: el.id,
                                    nodeIndex: activeNodeIdx,
                                    handle: "out",
                                  };
                                  setDragMode("move_vector_handle");
                                }}
                              />
                            </>
                          )}
                        </g>
                      );
                    })()}

                    {/* UI-06B: Hovered segment insertion indicator (click to subdivide Bézier/line) */}
                    {segmentInsertHover && segmentInsertHover.elementId === el.id && (
                      <g
                        style={{ cursor: "copy", pointerEvents: "auto" }}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          const { nodes: updatedNodes, insertedIndex } = insertVectorNodeAt(
                            el.nodes!,
                            Boolean(el.closed),
                            segmentInsertHover.segIndex,
                            segmentInsertHover.t
                          );
                          const bounds = computeVectorBounds(updatedNodes);
                          onUpdateElement(
                            el.id,
                            {
                              nodes: updatedNodes,
                              x: bounds.x,
                              y: bounds.y,
                              width: bounds.width,
                              height: bounds.height,
                            },
                            true
                          );
                          setActiveNodeIdx(insertedIndex);
                          setSegmentInsertHover(null);
                          showToast("Inserted anchor point on path");
                        }}
                      >
                        <circle
                          cx={segmentInsertHover.point.x}
                          cy={segmentInsertHover.point.y}
                          r={6 / viewport.zoom}
                          fill="#39E58C"
                          stroke="#0B0D0F"
                          strokeWidth={1.5 / viewport.zoom}
                        />
                        <text
                          x={segmentInsertHover.point.x}
                          y={segmentInsertHover.point.y + 3 / viewport.zoom}
                          textAnchor="middle"
                          fill="#0B0D0F"
                          fontSize={9 / viewport.zoom}
                          fontWeight="bold"
                        >
                          +
                        </text>
                      </g>
                    )}

                    {/* Vector Node Points (circle = smooth, diamond = corner; double-click toggles) */}
                    {el.nodes.map((node, i) => {
                      const isNodeSelected = activeNodeIdx === i;
                      const isSmooth = node.nodeType === "smooth" || (
                        !node.nodeType &&
                        Boolean(node.in && (node.in.x !== 0 || node.in.y !== 0)) &&
                        Boolean(node.out && (node.out.x !== 0 || node.out.y !== 0))
                      );
                      const handleToggleNodeType = (e: React.MouseEvent) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const newNodes = el.nodes!.map((nd, idx) => {
                          if (idx !== i) return nd;
                          if (isSmooth) {
                            return { ...nd, nodeType: "corner" as const, in: { x: 0, y: 0 }, out: { x: 0, y: 0 } };
                          }
                          const prev = el.nodes![(i - 1 + el.nodes!.length) % el.nodes!.length];
                          const next = el.nodes![(i + 1) % el.nodes!.length];
                          const tx = Math.round(((next.x - prev.x) * 0.22));
                          const ty = Math.round(((next.y - prev.y) * 0.22));
                          return {
                            ...nd,
                            nodeType: "smooth" as const,
                            in: { x: -tx, y: -ty },
                            out: { x: tx, y: ty },
                          };
                        });
                        const bounds = computeVectorBounds(newNodes);
                        onUpdateElement(
                          el.id,
                          { nodes: newNodes, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
                          true
                        );
                        showToast(isSmooth ? "Converted node to corner" : "Converted node to smooth curve");
                      };
                      const commonHandlers = {
                        style: { cursor: "move" } as React.CSSProperties,
                        onMouseDown: (e: React.MouseEvent) => {
                          e.stopPropagation();
                          setActiveNodeIdx(i);
                          dragStartElementSnapshots.current = new Map([[el.id, JSON.parse(JSON.stringify(el))]]);
                          activeNodeDrag.current = { elementId: el.id, nodeIndex: i };
                          setDragMode("move_vector_node");
                        },
                        onDoubleClick: handleToggleNodeType,
                      };
                      if (isSmooth) {
                        return (
                          <circle
                            key={i}
                            cx={node.x}
                            cy={node.y}
                            r={nodeRadius}
                            fill={isNodeSelected ? "#9333ea" : "#ffffff"}
                            stroke="#9333ea"
                            strokeWidth={2 / viewport.zoom}
                            {...commonHandlers}
                          />
                        );
                      }
                      return (
                        <rect
                          key={i}
                          x={node.x - nodeRadius * 0.9}
                          y={node.y - nodeRadius * 0.9}
                          width={nodeRadius * 1.8}
                          height={nodeRadius * 1.8}
                          fill={isNodeSelected ? "#9333ea" : "#ffffff"}
                          stroke="#9333ea"
                          strokeWidth={2 / viewport.zoom}
                          transform={`rotate(45 ${node.x} ${node.y})`}
                          {...commonHandlers}
                        />
                      );
                    })}
                  </g>
                );
              }

              const handleSize = 9 / viewport.zoom;
              const halfH = handleSize / 2;

              const handles: { id: ResizeHandle; x: number; y: number; cursor: string }[] = [
                { id: "nw", x: el.x - halfH, y: el.y - halfH, cursor: "nwse-resize" },
                { id: "n", x: el.x + el.width / 2 - halfH, y: el.y - halfH, cursor: "ns-resize" },
                { id: "ne", x: el.x + el.width - halfH, y: el.y - halfH, cursor: "nesw-resize" },
                { id: "e", x: el.x + el.width - halfH, y: el.y + el.height / 2 - halfH, cursor: "ew-resize" },
                { id: "se", x: el.x + el.width - halfH, y: el.y + el.height - halfH, cursor: "nwse-resize" },
                { id: "s", x: el.x + el.width / 2 - halfH, y: el.y + el.height - halfH, cursor: "ns-resize" },
                { id: "sw", x: el.x - halfH, y: el.y + el.height - halfH, cursor: "nesw-resize" },
                { id: "w", x: el.x - halfH, y: el.y + el.height / 2 - halfH, cursor: "ew-resize" },
              ];

              const showCornerRadiusHandle =
                el.type === "shape" &&
                (el.shapeType === "rect" || el.shapeType === "rounded-rect") &&
                Math.min(el.width, el.height) >= 48;
              const currentCornerR =
                el.cornerRadius !== undefined ? el.cornerRadius : el.shapeType === "rounded-rect" ? 12 : 0;
              const clampedGripOffset = Math.max(
                10 / viewport.zoom,
                Math.min(Math.min(el.width, el.height) / 2 - 6, currentCornerR + 8)
              );

              return (
                <g
                  className="pointer-events-auto"
                  transform={
                    el.rotation
                      ? `rotate(${el.rotation} ${el.x + el.width / 2} ${el.y + el.height / 2})`
                      : undefined
                  }
                >
                  {/* Selection boundary ring */}
                  <rect
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    fill="none"
                    stroke="#557C7B"
                    strokeWidth={1.5 / viewport.zoom}
                    className="pointer-events-none"
                  />

                  {/* Corner & Side Handles */}
                  {handles.map((h) => (
                    <rect
                      key={h.id}
                      x={h.x}
                      y={h.y}
                      width={handleSize}
                      height={handleSize}
                      fill="#ffffff"
                      stroke="#557C7B"
                      strokeWidth={1.5 / viewport.zoom}
                      rx={2 / viewport.zoom}
                      style={{ cursor: h.cursor }}
                      onMouseDown={(e) => handleResizeMouseDown(e, h.id)}
                    />
                  ))}

                  {/* Interactive corner radius grip for rectangles & rounded rectangles */}
                  {showCornerRadiusHandle && (
                    <g
                      style={{ cursor: "nwse-resize" }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        cornerRadiusDragRef.current = {
                          elementId: el.id,
                          before: JSON.parse(JSON.stringify(el)),
                        };
                        setCornerRadiusDrag({ elementId: el.id, radius: currentCornerR });
                        setDragMode("resize_corner_radius");
                      }}
                    >
                      <title>Drag to adjust corner radius ({currentCornerR}px)</title>
                      <circle
                        cx={el.x + clampedGripOffset}
                        cy={el.y + clampedGripOffset}
                        r={4.5 / viewport.zoom}
                        fill="#ffffff"
                        stroke="#38bdf8"
                        strokeWidth={1.5 / viewport.zoom}
                      />
                      {cornerRadiusDrag && cornerRadiusDrag.elementId === el.id && (
                        <text
                          x={el.x + clampedGripOffset + 10 / viewport.zoom}
                          y={el.y + clampedGripOffset + 4 / viewport.zoom}
                          fill="#38bdf8"
                          fontSize={10 / viewport.zoom}
                          fontFamily="ui-monospace, monospace"
                          fontWeight="600"
                        >
                          R{cornerRadiusDrag.radius}
                        </text>
                      )}
                    </g>
                  )}

                  {/* Rotation Handle */}
                  {selectedElements.length === 1 && !el.locked && (
                    <g className="pointer-events-auto">
                      <line
                        x1={el.x + el.width / 2}
                        y1={el.y}
                        x2={el.x + el.width / 2}
                        y2={el.y - 20 / viewport.zoom}
                        stroke="#557C7B"
                        strokeWidth={1.5 / viewport.zoom}
                        strokeDasharray={`${3 / viewport.zoom},${3 / viewport.zoom}`}
                      />
                      <circle
                        cx={el.x + el.width / 2}
                        cy={el.y - 20 / viewport.zoom}
                        r={5.5 / viewport.zoom}
                        fill="#ffffff"
                        stroke="#557C7B"
                        strokeWidth={1.5 / viewport.zoom}
                        style={{ cursor: "grab" }}
                        onMouseDown={handleRotateMouseDown}
                      />
                    </g>
                  )}
                </g>
              );
            })()
          )}

          {/* Group & Multi-selection Bounding Box with 8 Resize Handles */}
          {selectedElements.length > 1 && selectionBounds && (
            (() => {
              const anyLocked = selectedElements.some((el) => el.locked);
              const isGroup =
                selectedElements.length > 1 &&
                selectedElements.every(
                  (el) => !!el.groupId && el.groupId === selectedElements[0].groupId
                );

              const boxPadding = 4 / viewport.zoom;
              const bx = selectionBounds.x - boxPadding;
              const by = selectionBounds.y - boxPadding;
              const bw = selectionBounds.width + boxPadding * 2;
              const bh = selectionBounds.height + boxPadding * 2;

              const handleSize = 9 / viewport.zoom;
              const halfH = handleSize / 2;

              const handles: { id: ResizeHandle; x: number; y: number; cursor: string }[] = [
                { id: "nw", x: bx - halfH, y: by - halfH, cursor: "nwse-resize" },
                { id: "n", x: bx + bw / 2 - halfH, y: by - halfH, cursor: "ns-resize" },
                { id: "ne", x: bx + bw - halfH, y: by - halfH, cursor: "nesw-resize" },
                { id: "e", x: bx + bw - halfH, y: by + bh / 2 - halfH, cursor: "ew-resize" },
                { id: "se", x: bx + bw - halfH, y: by + bh - halfH, cursor: "nwse-resize" },
                { id: "s", x: bx + bw / 2 - halfH, y: by + bh - halfH, cursor: "ns-resize" },
                { id: "sw", x: bx - halfH, y: by + bh - halfH, cursor: "nesw-resize" },
                { id: "w", x: bx - halfH, y: by + bh / 2 - halfH, cursor: "ew-resize" },
              ];

              const badgeText = isGroup
                ? `Group (${selectedElements.length})`
                : `${selectedElements.length} items`;
              const badgeWidth = (isGroup ? 78 : 66) / viewport.zoom;

              return (
                <g className="pointer-events-auto">
                  {/* Bounding box outline */}
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    fill={isGroup ? "rgba(85, 124, 123, 0.05)" : "none"}
                    stroke="#557C7B"
                    strokeWidth={1.5 / viewport.zoom}
                    strokeDasharray={isGroup ? undefined : "4,4"}
                    rx={2 / viewport.zoom}
                    className="pointer-events-none"
                  />

                  {/* Group / Multi-select badge */}
                  <g
                    transform={`translate(${bx}, ${by - 22 / viewport.zoom})`}
                    className="pointer-events-none select-none"
                  >
                    <rect
                      x={0}
                      y={0}
                      width={badgeWidth}
                      height={18 / viewport.zoom}
                      rx={4 / viewport.zoom}
                      fill="#557C7B"
                    />
                    <text
                      x={6 / viewport.zoom}
                      y={12.5 / viewport.zoom}
                      fill="#ffffff"
                      fontSize={10 / viewport.zoom}
                      fontWeight="600"
                      fontFamily="system-ui, -apple-system, sans-serif"
                    >
                      {badgeText}
                    </text>
                  </g>

                  {/* 8 unified resize handles for multi-select / group */}
                  {!anyLocked &&
                    handles.map((h) => (
                      <rect
                        key={h.id}
                        x={h.x}
                        y={h.y}
                        width={handleSize}
                        height={handleSize}
                        fill="#ffffff"
                        stroke="#557C7B"
                        strokeWidth={1.5 / viewport.zoom}
                        rx={2 / viewport.zoom}
                        style={{ cursor: h.cursor }}
                        onMouseDown={(e) => handleResizeMouseDown(e, h.id)}
                      />
                    ))}
                </g>
              );
            })()
          )}

          {/* Multiplayer Live Cursors of other collaborators */}
          {showPeerCursors &&
            (Object.values(activeUsers) as UserPresence[]).map((user) => {
              if (!user.cursor) return null;
              const cx = user.cursor.x;
              const cy = user.cursor.y;

              return (
                <g
                  key={user.id}
                  transform={`translate(${cx}, ${cy})`}
                  className="pointer-events-none select-none transition-all duration-75"
                >
                  {/* Pointer arrow SVG */}
                  <path
                    d="M 0 0 L 0 16 L 4.5 12 L 8.5 20 L 11 19 L 7 11 L 13 11 Z"
                    fill={user.color || "#3b82f6"}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />

                  {/* User Name Tag Badge */}
                  <foreignObject x={12} y={12} width={150} height={28} className="overflow-visible">
                    <div
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold text-white shadow-md inline-flex items-center gap-1"
                      style={{ backgroundColor: user.color || "#3b82f6" }}
                    >
                      <span>{user.name}</span>
                    </div>
                  </foreignObject>
                </g>
              );
            })}

          {/* Local Collaborative Laser Pointer Trails */}
          {localLaserPoints.length > 1 && (
            <g className="pointer-events-none select-none">
              {localLaserPoints.map((pt, i) => {
                if (i === 0) return null;
                const prev = localLaserPoints[i - 1];
                const age = Date.now() - pt.timestamp;
                const opacity = Math.max(0, 1 - age / 1200);
                const width = Math.max(2, 8 * opacity);
                return (
                  <line
                    key={`laser-loc-${i}`}
                    x1={prev.x}
                    y1={prev.y}
                    x2={pt.x}
                    y2={pt.y}
                    stroke="#ef4444"
                    strokeWidth={width}
                    strokeLinecap="round"
                    opacity={opacity}
                    style={{ filter: "drop-shadow(0 0 6px #ef4444)" }}
                  />
                );
              })}
              {localLaserPoints.length > 0 && (
                <circle
                  cx={localLaserPoints[localLaserPoints.length - 1].x}
                  cy={localLaserPoints[localLaserPoints.length - 1].y}
                  r={5}
                  fill="#ffffff"
                  stroke="#ef4444"
                  strokeWidth={2.5}
                  style={{ filter: "drop-shadow(0 0 8px #ef4444)" }}
                />
              )}
            </g>
          )}

          {/* Peer Collaborative Laser Pointer Trails */}
          {peerLaserPoints && peerLaserPoints.length > 1 && (
            <g className="pointer-events-none select-none">
              {peerLaserPoints.map((pt, i) => {
                if (i === 0) return null;
                const prev = peerLaserPoints[i - 1];
                if (prev.userId !== pt.userId || pt.timestamp - prev.timestamp > 300) return null;
                const age = Date.now() - pt.timestamp;
                const opacity = Math.max(0, 1 - age / 1200);
                const width = Math.max(2, 7 * opacity);
                const color = pt.color || "#3b82f6";
                return (
                  <line
                    key={`laser-peer-${pt.userId}-${i}`}
                    x1={prev.x}
                    y1={prev.y}
                    x2={pt.x}
                    y2={pt.y}
                    stroke={color}
                    strokeWidth={width}
                    strokeLinecap="round"
                    opacity={opacity}
                    style={{ filter: `drop-shadow(0 0 6px ${color})` }}
                  />
                );
              })}
            </g>
          )}

          {/* Stage 5: Non-destructive AI Ghost Previews & Proposed Semantic Relationships */}
          <CanvasWorldPreviewSvg boardId={boardId} elements={elements} />
        </g>
      </svg>
      </div>

      {/* Floating Real-Time Emoji Reactions Burst Layer */}
      {activeReactions && activeReactions.length > 0 && (
        <div className="fixed inset-0 pointer-events-none z-[250] overflow-hidden">
          {activeReactions.map((rx) => {
            const age = Date.now() - rx.timestamp;
            const progress = Math.min(1, age / 3200);
            const translateY = -progress * 180;
            const opacity = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
            const scale = 1 + progress * 0.5;

            return (
              <div
                key={rx.id}
                className="absolute transition-transform duration-75 flex flex-col items-center select-none"
                style={{
                  left: rx.x,
                  top: rx.y,
                  transform: `translate(-50%, ${translateY}px) scale(${scale})`,
                  opacity,
                }}
              >
                <span className="text-4xl filter drop-shadow-md animate-bounce">{rx.emoji}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/85 text-white shadow-sm mt-1 whitespace-nowrap">
                  {rx.userName}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating HUD Controls (HTML Upload) */}
      <div className="phase8a-hud absolute top-18 right-5 z-30 flex items-center gap-2 pointer-events-auto select-none">
        {onOpenUploadModal && (
          <button
            onClick={onOpenUploadModal}
            className="px-3 py-1.5 rounded-xl font-mono text-xs font-semibold tracking-wider flex items-center gap-1.5 bg-[#0e1c2b]/85 backdrop-blur-md text-[#ff9d42] border border-[#ff9d42]/30 hover:bg-[#ff9d42]/15 shadow-md cursor-pointer transition-all"
            title="Upload .html file or paste markup"
          >
            <Code2 size={14} />
            <span>UPLOAD HTML</span>
          </button>
        )}
      </div>

      {/* Animated Toast Notification Banner */}
      {localToast && (
        <div
          id="toast"
          className="absolute bottom-12 left-1/2 -translate-x-1/2 z-[250] bg-[#17191C] text-[#F5F5F5] border border-[#292C30] text-xs font-semibold px-4 py-2 rounded-lg shadow-lg pointer-events-none animate-in fade-in slide-in-from-bottom-2 flex items-center gap-2 font-mono"
        >
          <Sparkles size={14} className="text-[#BCE5F8]" />
          <span>{localToast}</span>
        </div>
      )}

      {/* Raw HTML Code Inspector / Editor Modal */}
      {inspectingHtmlElement && (
        <HtmlSourceModal
          element={inspectingHtmlElement}
          isOpen={true}
          onClose={() => setInspectingHtmlElement(null)}
          onSave={(id, updatedHtml) => {
            onUpdateElement(id, { content: updatedHtml, rawHtml: updatedHtml });
            showToast("HTML card updated.");
          }}
        />
      )}

      {/* 8-Way Quick Tool Radial Menu (Triggered by holding 'Q') */}
      <QuickToolRadialMenu
        isOpen={radialMenu.isOpen}
        position={{ x: radialMenu.x, y: radialMenu.y }}
        activeTool={activeTool}
        onSelectTool={(tool) => {
          setActiveTool(tool);
          showToast(`Selected: ${tool.toUpperCase()}`);
        }}
        onClose={() => setRadialMenu((prev) => ({ ...prev, isOpen: false }))}
        isDarkMode={isDarkMode}
      />

      {/* Right-Click Context Menu for Canvas & Elements */}
      <ContextMenu
        isOpen={contextMenu.isOpen}
        position={{ x: contextMenu.x, y: contextMenu.y }}
        targetElement={contextMenu.targetElement}
        selectedIds={selectedIds}
        elements={elements}
        onClose={() => setContextMenu((prev) => ({ ...prev, isOpen: false }))}
        onDelete={() => {
          if (selectedIds.length > 0) {
            onDeleteElements(selectedIds);
            setSelectedIds([]);
          } else if (contextMenu.targetElement) {
            onDeleteElements([contextMenu.targetElement.id]);
          }
        }}
        onDuplicate={() => {
          const toDup = selectedIds.length > 0
            ? elements.filter((el) => selectedIds.includes(el.id))
            : contextMenu.targetElement ? [contextMenu.targetElement] : [];
          if (toDup.length > 0) onDuplicateElements(toDup);
        }}
        onBringForward={() => handleBringForward(selectedIds.length > 0 ? selectedIds : contextMenu.targetElement ? [contextMenu.targetElement.id] : [])}
        onSendBackward={() => handleSendBackward(selectedIds.length > 0 ? selectedIds : contextMenu.targetElement ? [contextMenu.targetElement.id] : [])}
        onBringToFront={() => handleBringToFront(selectedIds.length > 0 ? selectedIds : contextMenu.targetElement ? [contextMenu.targetElement.id] : [])}
        onSendToBack={() => handleSendToBack(selectedIds.length > 0 ? selectedIds : contextMenu.targetElement ? [contextMenu.targetElement.id] : [])}
        onGroup={() => onGroupElements?.(selectedIds)}
        onUngroup={() => onUngroupElements?.(selectedIds)}
        onToggleLock={() => handleToggleLock()}
        onCopy={() => handleCopyClipboard()}
        onPaste={() => handlePasteClipboard()}
        onConvertToVector={onConvertToVector}
        onConvertToPath={onConvertToPath}
        onOpenSlateLibrary={() => window.dispatchEvent(new CustomEvent("foundry:open-slate-library"))}
        onRasterize={onRasterize}
        onAskAI={(prompt) => {
          canvasIntelligenceService.getAdapter()?.askAIForSelection?.(prompt, "selection");
        }}
        onOrganizeSelection={() => {
          const targetIds =
            selectedIds.length > 0
              ? selectedIds
              : contextMenu.targetElement
              ? [contextMenu.targetElement.id]
              : [];
          // Phase 4 Section 7 — equal spacing for workflow-stage organization;
          // applies immediately (reuses LayoutEngine, no new canvas engine).
          const plan = layoutEngine.applyLayoutNow({ type: "grid" }, targetIds, "layout.apply");
          showToast(plan.summary);
        }}
        onSuggestConnections={() => {
          const targetIds =
            selectedIds.length > 0
              ? selectedIds
              : contextMenu.targetElement
              ? [contextMenu.targetElement.id]
              : [];
          requestRelationshipPreview(targetIds);
          showToast("Opened Relationship Inspector. Suggestions are not saved until you add them.");
        }}
        isDarkMode={isDarkMode}
      />

      {/* Stage 5: Compact Selection AI Toolbar */}
      <AISelectionToolbar
        boardId={boardId}
        elements={elements}
        selectedIds={selectedIds}
        viewport={viewport}
        editingId={editingId}
        onOpenRelationships={() => requestRelationshipPreview(selectedIds)}
        onNotify={showToast}
      />

      {/* Stage 5: Compact Relationship Inspector */}
      <RelationshipInspector
        isOpen={relationshipInspectorOpen}
        onClose={() => setRelationshipInspectorOpen(false)}
        boardId={boardId}
        elements={elements}
        selectedIds={selectedIds}
        onNotify={showToast}
        suggestRequest={relationshipSuggestRequest}
      />

      {/* Phase 4: Create Connection menu (Workflow-handle drag drop) */}
      {connectionTypeMenu && (
        <WorkflowConnectionMenu
          x={connectionTypeMenu.x}
          y={connectionTypeMenu.y}
          fromLabel={elements.find((e) => e.id === connectionTypeMenu.fromId)?.title || "Document"}
          toLabel={elements.find((e) => e.id === connectionTypeMenu.toId)?.title || "Document"}
          isDarkMode={isDarkMode}
          onClose={() => setConnectionTypeMenu(null)}
          onPick={async (type) => {
            const { fromId, toId } = connectionTypeMenu;
            setConnectionTypeMenu(null);
            await relationshipEngine.createRelationship({
              boardId,
              fromId,
              toId,
              type,
              status: "approved",
              createdBy: "user",
              createVisualConnector: true,
            });
            showToast(`Connected (${type.replace(/_/g, " ")})`);
          }}
        />
      )}

      {/* Stage 5: Floating Operation Preview Bar */}
      <CanvasPreviewHudBar onNotify={showToast} />
    </div>
  );
};
