import React, { useState, useRef, useEffect } from "react";
import { BoardElement, Point } from "../types";
import { getConnectorPath, getSvgPathFromPoints, getConnectorEndpoint, resolveEndpointSide, getElementCenter, roundedOrthogonalPath } from "../utils/canvasMath";
import { vectorNodesToSvgPath, getSvgPathFromStrokePoints } from "../utils/vectorMath";
import { HtmlCardView } from "./HtmlCardView";
import { CommentCardView } from "./CommentCardView";
import { ApplicationCardView } from "./canvas/ApplicationCardView";
import { DocumentCardView, TableElementView } from "./canvas/DocumentAndTableView";
import { FileText, Globe, ExternalLink, Lock, MessageSquare } from "lucide-react";
import { THEME } from "../theme";

import { getConnectorMidpointHandle } from "../utils/geometryTools";

interface ElementViewProps {
  element: BoardElement;
  isSelected: boolean;
  isEditing: boolean;
  currentUser?: { id: string; name: string; color: string };
  zoom?: number;
  onStartEditing: (id: string) => void;
  onUpdateContent: (id: string, content: string) => void;
  onAddReaction?: (id: string, emoji: string) => void;
  onUpdateElement?: (id: string, partial: Partial<BoardElement>) => void;
  onDeleteElement?: (id: string) => void;
  onDuplicateElement?: (id: string) => void;
  onBeginWorkflowConnection?: (elementId: string, anchor: "top" | "bottom" | "left" | "right") => void;
  onEnterVectorNodeEdit?: (id: string) => void;
  onNotify?: (msg: string) => void;
  onOpenSourceModal?: (element: BoardElement) => void;
  isDarkMode?: boolean;
}

// UI-STD-001 Phase 2: memoized so unchanged elements skip re-render during drags.
const ElementViewComponent: React.FC<ElementViewProps> = ({
  element,
  isSelected,
  isEditing,
  currentUser,
  zoom = 1,
  onStartEditing,
  onUpdateContent,
  onAddReaction,
  onUpdateElement,
  onDeleteElement,
  onDuplicateElement,
  onBeginWorkflowConnection,
  onEnterVectorNodeEdit,
  onNotify,
  onOpenSourceModal,
  isDarkMode = false,
}) => {
  const [localContent, setLocalContent] = useState(
    element.type === "frame" ? (element.title || "Frame") : (element.content || "")
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalContent(
      element.type === "frame" ? (element.title || "Frame") : (element.content || "")
    );
  }, [element.content, element.title, element.type]);

  useEffect(() => {
    if (isEditing) {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.select();
      } else if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }
  }, [isEditing]);

  const handleBlur = () => {
    onUpdateContent(element.id, localContent);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || (element.type === "frame" && e.key === "Enter")) {
      e.preventDefault();
      onUpdateContent(element.id, localContent);
    }
  };

  // Connectors render through the memoized ConnectorView (see below) — Canvas
  // renders it directly for connector elements so only affected connectors update.

  // Render Freehand drawing / Whiteboard Pen stroke
  if (element.type === "draw" || element.type === "freehand") {
    const pts = element.strokePoints || element.points || [];
    const pathData = getSvgPathFromStrokePoints(pts);
    const stroke = element.strokeColor || element.color || "#3b82f6";
    const strokeWidth = element.strokeWidth || (element.brush === "highlighter" ? 24 : element.brush === "marker" ? 8 : 3);
    const brush = element.brush || "pen";
    const opacity = element.opacity ?? (brush === "highlighter" ? 0.45 : brush === "pencil" ? 0.75 : 1);

    return (
      <g className="pointer-events-auto">
        <path
          d={pathData}
          fill="none"
          stroke="transparent"
          strokeWidth={strokeWidth + 14}
          className="cursor-pointer"
        />
        <path
          d={pathData}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap={brush === "highlighter" ? "square" : "round"}
          strokeLinejoin="round"
          opacity={opacity}
          style={{
            mixBlendMode: brush === "highlighter" ? (isDarkMode ? "screen" : "multiply") : "normal",
          }}
          className={`${isSelected ? "stroke-[#557C7B] filter drop-shadow(0 0 4px rgba(85,124,123,0.7))" : ""}`}
        />
      </g>
    );
  }

  // Render Vector Path (Figma/Illustrator precision editable paths)
  if (element.type === "vectorPath") {
    const pathData = vectorNodesToSvgPath(element.nodes || [], element.closed);
    const stroke = element.vectorStyle?.stroke || element.strokeColor || "#0B1117";
    const strokeWidth = element.vectorStyle?.strokeWidth || element.strokeWidth || 2;
    const fill = element.vectorStyle?.fill !== undefined ? element.vectorStyle.fill : (element.fillColor || "none");
    const strokeCap = element.vectorStyle?.strokeCap || "round";
    const strokeJoin = element.vectorStyle?.strokeJoin || "round";
    const opacity = element.vectorStyle?.opacity ?? element.opacity ?? 1;

    return (
      <g
        className="pointer-events-auto"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onEnterVectorNodeEdit?.(element.id);
        }}
      >
        {/* Invisible hit target */}
        <path
          d={pathData}
          fill={fill || "none"}
          stroke="transparent"
          strokeWidth={strokeWidth + 12}
          className="cursor-pointer"
        />
        {/* Visible vector path */}
        <path
          d={pathData}
          fill={fill || "none"}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap={strokeCap}
          strokeLinejoin={strokeJoin}
          opacity={opacity}
          className={`${isSelected ? "stroke-[#7E9B78] filter drop-shadow(0 0 4px rgba(126,155,120,0.7))" : ""}`}
        />
      </g>
    );
  }

  // Common wrapper for 2D rectangular / shape elements
  return (
    <foreignObject
      x={element.x}
      y={element.y}
      width={Math.max(30, element.width)}
      height={Math.max(30, element.height)}
      transform={
        element.rotation
          ? `rotate(${element.rotation} ${element.x + element.width / 2} ${element.y + element.height / 2})`
          : undefined
      }
      className={`overflow-visible pointer-events-auto select-none ${element.locked ? "cursor-not-allowed" : "cursor-move"}`}
    >
      <div
        className="w-full h-full relative"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onStartEditing(element.id);
        }}
      >
        {/* Locked badge if object is locked */}
        {element.locked && (
          <div className="absolute -top-3 -right-3 z-30 p-1 rounded-full bg-[#17191C] text-[#C4934B] border border-[#39433F] shadow-md">
            <Lock size={12} />
          </div>
        )}

        {/* Frame Element */}
        {element.type === "frame" && (
          <div
            className={`w-full h-full rounded-md border-2 border-dashed relative transition-all ${
              isSelected
                ? "border-[#557C7B] bg-[#557C7B]/10 shadow-sm"
                : isDarkMode
                ? "border-[#39433F] bg-[#17191C]/60"
                : "border-[#C7AE82] bg-white/40"
            }`}
            style={{
              borderColor: isSelected ? "#557C7B" : element.strokeColor || (isDarkMode ? "#39433F" : "#C7AE82"),
              backgroundColor: element.backgroundColor || element.fillColor || (isDarkMode ? "rgba(23, 25, 28, 0.6)" : "#ffffff"),
            }}
          >
            {/* Frame Title Tab */}
            <div className={`absolute -top-7 left-0 px-2.5 py-1 text-xs font-semibold rounded-t-md shadow-xs flex items-center gap-1.5 select-none ${
              isDarkMode ? "bg-[#17191C] border border-[#39433F] text-[#E7E2D8]" : "bg-[#222427] text-[#E7E2D8]"
            }`}>
              {isEditing ? (
                <input
                  ref={inputRef}
                  type="text"
                  value={localContent}
                  onChange={(e) => setLocalContent(e.target.value)}
                  onBlur={handleBlur}
                  onKeyDown={handleKeyDown}
                  className="bg-transparent border-b border-white/60 text-xs font-semibold outline-hidden text-white w-28 px-0.5"
                  placeholder="Frame Title..."
                />
              ) : (
                <span
                  className="cursor-text"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onStartEditing(element.id);
                  }}
                >
                  {element.title || "Frame"}
                </span>
              )}
              <span className={`text-[10px] ${isDarkMode ? "text-[#9A9D93]" : "text-[#9A9D93]"}`}>
                {Math.round(element.width)}×{Math.round(element.height)}
              </span>
            </div>
          </div>
        )}

        {/* Sticky Note Element */}
        {element.type === "sticky" && (() => {
          const stickyStyle = element.stickyStyle || "classic";
          const bgColor = element.backgroundColor || element.color || "#C7AE82";
          const isLined = stickyStyle === "lined";
          const isMinimal = stickyStyle === "minimal";
          const isBordered = stickyStyle === "bordered";
          return (
          <div
            className={`w-full h-full p-3 rounded-lg flex flex-col justify-between transition-all duration-150 relative ${
              isMinimal
                ? "shadow-xs border border-black/10"
                : isBordered
                ? "shadow-[0_3px_10px_rgba(0,0,0,0.12)] border-2 border-black/35"
                : "shadow-[0_4px_12px_rgba(0,0,0,0.12)]"
            } ${
              isSelected ? "ring-2 ring-[#557C7B] shadow-[0_8px_20px_rgba(85,124,123,0.35)]" : "hover:shadow-[0_6px_16px_rgba(0,0,0,0.18)]"
            }`}
            style={{
              backgroundColor: bgColor,
              color: element.textColor || "#0B1117",
              backgroundImage: isLined
                ? "repeating-linear-gradient(to bottom, transparent, transparent 21px, rgba(15,23,42,0.12) 22px)"
                : undefined,
            }}
          >
            {/* Top Tape strip accent (classic & bordered styles) */}
            {!isMinimal && !isLined && (
              <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-10 h-3 bg-white/30 rounded-xs border-b border-black/5" />
            )}

            {/* Note text content */}
            <div className="w-full flex-1 overflow-hidden">
              {isEditing ? (
                <textarea
                  ref={textareaRef}
                  value={localContent}
                  onChange={(e) => setLocalContent(e.target.value)}
                  onBlur={handleBlur}
                  onKeyDown={handleKeyDown}
                  className="w-full h-full bg-transparent resize-none border-none outline-hidden font-['Plus_Jakarta_Sans',sans-serif] text-sm leading-relaxed placeholder-black/40 cursor-text"
                  placeholder="Type a note..."
                />
              ) : (
                <p className="w-full h-full whitespace-pre-wrap break-words text-sm font-medium leading-relaxed select-none">
                  {element.content || <span className="text-black/30 italic">Empty sticky note</span>}
                </p>
              )}
            </div>

            {/* Footer with reactions and quick badge */}
            <div className="mt-1 flex items-center justify-between pt-1 border-t border-black/10 text-[11px]">
              <div className="flex items-center gap-1 flex-wrap">
                {element.reactions &&
                  Object.entries(element.reactions).map(([emoji, count]) => (
                    <button
                      key={emoji}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddReaction?.(element.id, emoji);
                      }}
                      className="px-1.5 py-0.5 rounded-full bg-black/10 hover:bg-black/20 text-[#0B1117] border border-black/10 shadow-2xs text-[10px] flex items-center gap-0.5 cursor-pointer"
                    >
                      <span>{emoji}</span>
                      <span className="font-semibold">{count}</span>
                    </button>
                  ))}
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const emojis = ["👍", "❤️", "🔥", "💡", "🎉"];
                    const random = emojis[Math.floor(Math.random() * emojis.length)];
                    onAddReaction?.(element.id, random);
                  }}
                  className="opacity-40 hover:opacity-100 hover:scale-110 transition-transform p-0.5 text-xs cursor-pointer"
                  title="React with emoji"
                >
                  ➕
                </button>
              </div>
            </div>
          </div>
          );
        })()}

        {/* Text Box Element */}
        {element.type === "text" && (() => {
          const familyMap: Record<string, string> = {
            sans: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
            serif: "Georgia, 'Times New Roman', serif",
            mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
            display: "'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif",
          };
          const fontFamilyCss = familyMap[element.fontFamily || "sans"] || familyMap.sans;
          const isHeading = element.textRole === "heading";
          const fontWeightCss = element.fontWeight || (isHeading ? "bold" : "normal");
          const fontStyleCss = element.fontStyle || "normal";
          const textDecorationCss = element.textDecoration || "none";
          return (
          <div
            className={`w-full h-full p-2 rounded flex items-center transition-all ${
              isSelected ? "ring-2 ring-[#557C7B] bg-[#557C7B]/10" : ""
            }`}
            style={{
              fontSize: `${element.fontSize || (isHeading ? 28 : 16)}px`,
              fontFamily: fontFamilyCss,
              fontWeight: fontWeightCss,
              fontStyle: fontStyleCss,
              textDecoration: textDecorationCss,
              color: element.color || element.strokeColor || (isDarkMode ? "#f1f5f9" : "#1e293b"),
              textAlign: element.textAlign || "left",
            }}
          >
            {isEditing ? (
              <textarea
                ref={textareaRef}
                value={localContent}
                onChange={(e) => setLocalContent(e.target.value)}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                style={{
                  fontFamily: fontFamilyCss,
                  fontWeight: fontWeightCss,
                  fontStyle: fontStyleCss,
                  textDecoration: textDecorationCss,
                  textAlign: element.textAlign || "left",
                }}
                className={`w-full h-full bg-transparent resize-none border-none outline-hidden ${
                  isDarkMode ? "text-slate-100 placeholder-slate-500" : "text-slate-800 placeholder-slate-400"
                }`}
                placeholder={isHeading ? "Add heading..." : "Add text..."}
              />
            ) : (
              <div className="w-full h-full whitespace-pre-wrap break-words select-none">
                {element.content || (
                  <span className={`${isDarkMode ? "text-slate-600 italic" : "text-slate-300 italic"}`}>
                    {isHeading ? "Heading" : "Type text"}
                  </span>
                )}
              </div>
            )}
          </div>
          );
        })()}

        {/* Shapes (Rect, Rounded Rect, Circle, Diamond, Triangle, Star, Cloud, Cylinder) */}
        {element.type === "shape" && (
          <div className="w-full h-full relative flex items-center justify-center">
            <svg
              className={`w-full h-full absolute inset-0 overflow-visible transition-all ${
                isSelected ? "filter drop-shadow(0 0 4px rgba(59,130,246,0.6))" : "drop-shadow-xs"
              }`}
              viewBox={`0 0 ${element.width} ${element.height}`}
            >
              {renderShapePath(element)}
            </svg>

            {/* Shape Text Label */}
            <div className="relative z-10 w-[85%] h-[80%] flex items-center justify-center p-2 text-center pointer-events-none">
              {isEditing ? (
                <textarea
                  ref={textareaRef}
                  value={localContent}
                  onChange={(e) => setLocalContent(e.target.value)}
                  onBlur={handleBlur}
                  onKeyDown={handleKeyDown}
                  className="w-full h-full bg-transparent resize-none border-none outline-hidden font-medium text-center text-sm pointer-events-auto"
                  placeholder="Label shape..."
                />
              ) : (
                <span
                  className="text-xs font-semibold select-none break-words line-clamp-4"
                  style={{
                    color: element.color || "#1e293b",
                    fontSize: `${element.fontSize || 13}px`,
                  }}
                >
                  {element.content}
                </span>
              )}
            </div>
          </div>
        )}
        {/* HTML Card Element */}
        {element.type === "html" && (
          <HtmlCardView
            element={element}
            isSelected={isSelected}
            zoom={zoom}
            onUpdateElement={onUpdateElement || (() => {})}
            onDeleteElement={onDeleteElement || (() => {})}
            onNotify={onNotify}
            onOpenSourceModal={onOpenSourceModal}
            isDarkMode={isDarkMode}
          />
        )}

        {/* Image Element */}
        {element.type === "image" && (
          <div
            className={`w-full h-full rounded-lg overflow-hidden relative flex flex-col transition-all ${
              isSelected
                ? "ring-2 ring-blue-500 shadow-lg"
                : isDarkMode
                ? "border border-slate-700 bg-slate-900 shadow-md"
                : "border border-slate-200 bg-white shadow-sm"
            }`}
          >
            <div className="flex-1 w-full h-full overflow-hidden bg-slate-950/20 flex items-center justify-center">
              <img
                src={element.imageUrl || element.content || ""}
                alt={element.title || "Whiteboard Asset"}
                className="w-full h-full object-contain pointer-events-none select-none"
              />
            </div>
            {element.title && (
              <div className="absolute bottom-0 inset-x-0 bg-slate-950/80 backdrop-blur-xs text-white text-[10px] px-2 py-1 truncate font-mono select-none">
                {element.title}
              </div>
            )}
          </div>
        )}

        {/* File Card Element */}
        {element.type === "file" && (
          <div
            className={`w-full h-full p-3.5 rounded-xl border flex flex-col justify-between transition-all select-none ${
              isDarkMode
                ? "bg-slate-900 border-slate-700 text-slate-100"
                : "bg-white border-slate-200 text-slate-900 shadow-sm"
            } ${isSelected ? "ring-2 ring-blue-500" : ""}`}
          >
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 shrink-0">
                <FileText size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-xs font-bold truncate">
                  {element.fileName || element.title || "Attached Document"}
                </h4>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {element.fileSize || "1.4 MB"} · {element.fileType || "File"}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/40 text-[10px]">
              <span className="font-mono text-slate-400">FILE CARD</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onNotify?.(`Downloading ${element.fileName || "file"}...`);
                }}
                className="px-2 py-0.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
              >
                Download
              </button>
            </div>
          </div>
        )}

        {/* Link Preview Card */}
        {element.type === "link" && (
          <div
            className={`w-full h-full p-3.5 rounded-xl border flex flex-col justify-between transition-all select-none ${
              isDarkMode
                ? "bg-slate-900 border-slate-700 text-slate-100"
                : "bg-white border-slate-200 text-slate-900 shadow-sm"
            } ${isSelected ? "ring-2 ring-blue-500" : ""}`}
          >
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500 shrink-0">
                <Globe size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[9px] font-mono text-emerald-600 dark:text-emerald-400 font-bold uppercase">
                  LINK PREVIEW
                </span>
                <h4 className="text-xs font-bold truncate mt-0.5">
                  {element.linkTitle || element.title || "External Web Resource"}
                </h4>
                <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-normal">
                  {element.linkDescription || element.content || element.linkUrl}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/40 text-[11px]">
              <span className="font-mono text-slate-400 text-[10px] truncate max-w-[180px]">
                {element.linkUrl || "https://..."}
              </span>
              <a
                href={element.linkUrl && /^https?:\/\//i.test(element.linkUrl) ? element.linkUrl : "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1 text-blue-500 hover:text-blue-600 cursor-pointer"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        )}

        {/* Comment Pin & Collaborative Thread Discussion */}
        {element.type === "comment" && (
          <CommentCardView
            element={element}
            isSelected={isSelected}
            isEditing={isEditing}
            currentUser={currentUser}
            onStartEditing={onStartEditing}
            onUpdateElement={onUpdateElement}
            onDeleteElement={onDeleteElement}
            onAddReaction={onAddReaction}
            onNotify={onNotify}
            isDarkMode={isDarkMode}
          />
        )}

        {/* Stage 5: Embedded Interactive Application Object */}
        {element.type === "application-card" && (
          <ApplicationCardView
            element={element}
            onUpdate={(partial, recordHistory) => onUpdateElement?.(element.id, partial, recordHistory)}
            onDelete={onDeleteElement ? () => onDeleteElement(element.id) : undefined}
            onDuplicate={onDuplicateElement ? () => onDuplicateElement(element.id) : undefined}
            isDarkMode={isDarkMode}
            isSelected={isSelected}
          />
        )}

        {/* Stage 5: Document Reference Card */}
        {element.type === "document-card" && (
          <DocumentCardView
            element={element}
            isDarkMode={isDarkMode}
            isSelected={isSelected}
            onUpdateElement={onUpdateElement}
            onDeleteElement={onDeleteElement}
            onDuplicateElement={onDuplicateElement}
            onBeginWorkflowConnection={onBeginWorkflowConnection}
          />
        )}

        {/* Stage 5: Structured Table Element */}
        {element.type === "table" && (
          <TableElementView element={element} isDarkMode={isDarkMode} />
        )}
      </div>
    </foreignObject>
  );
};

export const ElementView = React.memo(ElementViewComponent);
ElementView.displayName = "ElementView";

interface ConnectorViewProps {
  element: BoardElement;
  boundStart?: BoardElement;
  boundEnd?: BoardElement;
  isSelected: boolean;
  isDarkMode?: boolean;
  /** UI-STD-001 Phase 4: precomputed obstacle-aware route waypoints (Canvas).
   *  When present, the connector renders as a rounded orthogonal path through
   *  these points instead of the plain lineStyle curve. */
  routePoints?: Point[];
  /** Position among connectors sharing the same card edge, as "index/count" (primitive strings
   *  keep the memo stable). Computed in Canvas via computeConnectorSlots. */
  startSlot?: string;
  endSlot?: string;
}

const parseSlot = (v?: string) => {
  if (!v) return undefined;
  const [i, n] = v.split("/").map(Number);
  return Number.isFinite(i) && Number.isFinite(n) ? { index: i, count: n } : undefined;
};

/**
 * UI-STD-001 Phase 2: memoized connector renderer.
 * Receives only its own element plus the resolved bound elements, so during a drag
 * only connectors attached to the moving element re-render (default shallow compare).
 * The visible path has NO CSS transition — geometry must track the pointer in the
 * same frame (a transition on the SVG `d` attribute caused visible line lag).
 */
export const ConnectorView = React.memo<ConnectorViewProps>(({ element, boundStart, boundEnd, isSelected, isDarkMode = false, routePoints, startSlot, endSlot }) => {
  const [hovered, setHovered] = React.useState(false);
  let startPoint: Point = element.startPoint || { x: element.x, y: element.y };
  let endPoint: Point = element.endPoint || { x: element.x + element.width, y: element.y + element.height };

  // UI-STD-001 Phase 3: resolve bindings; "auto" anchors pick the edge facing the
  // connected element and update continuously as either element moves or resizes.
  // Smart anchors: auto / center / unset attach to the edge facing the other end, fanned along the
  // edge when several connectors share it; the curve leaves each edge perpendicularly.
  let startSide: ReturnType<typeof resolveEndpointSide> | undefined;
  let endSide: ReturnType<typeof resolveEndpointSide> | undefined;
  if (boundStart) {
    const toward = boundEnd ? getElementCenter(boundEnd) : endPoint;
    startSide = resolveEndpointSide(boundStart, element.startBinding?.anchor, toward);
    startPoint = getConnectorEndpoint(boundStart, element.startBinding?.anchor || "auto", toward, parseSlot(startSlot));
  }
  if (boundEnd) {
    const toward = boundStart ? getElementCenter(boundStart) : startPoint;
    endSide = resolveEndpointSide(boundEnd, element.endBinding?.anchor, toward);
    endPoint = getConnectorEndpoint(boundEnd, element.endBinding?.anchor || "auto", toward, parseSlot(endSlot));
  }

  const pathData =
    routePoints && routePoints.length >= 2 && !element.controlOffset
      ? roundedOrthogonalPath(routePoints, 8)
      : getConnectorPath(
          startPoint,
          endPoint,
          element.lineStyle || "curved",
          startSide,
          endSide,
          element.controlOffset
        );
  const stroke = element.strokeColor || "#64748b";
  const baseWidth = element.strokeWidth || 2;
  const strokeWidth = hovered && !isSelected ? baseWidth + 1 : baseWidth;
  const markerId = `arrow-${element.id}`;
  // UI-STD-001 Phase 5: dash patterns — dotted uses round line caps so dots render as circles.
  const dashArray =
    element.strokeStyle === "dashed" ? "6,6" : element.strokeStyle === "dotted" ? "0.1,5" : undefined;
  const dotted = element.strokeStyle === "dotted";
  // UI-STD-001 Phase 5 + UI-06B: label anchor sits on the routed/bent midpoint when present.
  const bentMid = getConnectorMidpointHandle(
    startPoint,
    endPoint,
    element.lineStyle || "curved",
    element.controlOffset,
    startSide,
    endSide
  );
  const labelAnchor =
    routePoints && routePoints.length >= 3 && !element.controlOffset
      ? routePoints[Math.floor(routePoints.length / 2)]
      : bentMid
      ? bentMid.point
      : { x: (startPoint.x + endPoint.x) / 2, y: (startPoint.y + endPoint.y) / 2 };
  // UI-STD-001 Phase 5/6: truncate long labels so text never overflows its chip.
  const rawLabel = element.content || element.label;
  const MAX_LABEL_CHARS = 30; // ~198px at 6.6px/char — fits the 220px chip
  const labelText =
    rawLabel && rawLabel.length > MAX_LABEL_CHARS
      ? `${rawLabel.slice(0, MAX_LABEL_CHARS - 1)}…`
      : rawLabel;
  const labelWidth = labelText ? Math.min(220, labelText.length * 6.6 + 12) : 0;

  const headStyle = element.arrowHeadStyle || "triangle";
  const markerColor = isSelected || hovered ? "#BCE5F8" : stroke;
  const showStartMarker = Boolean(element.arrowStart) && headStyle !== "none";
  const showEndMarker = element.arrowEnd !== false && headStyle !== "none";

  return (
    <g
      className="pointer-events-auto cursor-pointer"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX={headStyle === "circle" || headStyle === "diamond" ? "5" : "8"}
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          {headStyle === "arrow" && (
            <path
              d="M 1.5 1.5 L 8.5 5 L 1.5 8.5"
              fill="none"
              stroke={markerColor}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {headStyle === "triangle" && (
            <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill={markerColor} />
          )}
          {headStyle === "diamond" && (
            <path d="M 0.5 5 L 5 1.5 L 9.5 5 L 5 8.5 z" fill={markerColor} />
          )}
          {headStyle === "circle" && (
            <circle cx="5" cy="5" r="3.2" fill={markerColor} />
          )}
        </marker>
      </defs>

      {/* Thick invisible hit area for an accessible click target */}
      <path d={pathData} fill="none" stroke="transparent" strokeWidth={Math.max(20, strokeWidth + 14)} />

      {/* Visible line — no transition: must update in the same frame as the drag */}
      <path
        d={pathData}
        fill="none"
        stroke={markerColor}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap={dotted ? "round" : undefined}
        strokeLinejoin="round"
        shapeRendering="geometricPrecision"
        markerEnd={showEndMarker ? `url(#${markerId})` : undefined}
        markerStart={showStartMarker ? `url(#${markerId})` : undefined}
        className={isSelected ? "filter drop-shadow(0 0 4px rgba(188,229,248,0.55))" : undefined}
      />

      {/* Text label on line if present — graphite chip keeps it readable over lines/cards */}
      {labelText && (
        <g className="select-none pointer-events-none">
          <rect
            x={labelAnchor.x - labelWidth / 2}
            y={labelAnchor.y - 20}
            width={labelWidth}
            height={16}
            rx={4}
            fill={isDarkMode ? "#222427" : "#F2EFE7"}
            stroke={isDarkMode ? "#35383C" : "#C7AE82"}
            strokeWidth={1}
            opacity={0.92}
          />
          <text
            x={labelAnchor.x}
            y={labelAnchor.y - 9}
            textAnchor="middle"
            fill={isDarkMode ? "#E8EAED" : "#334155"}
            fontSize="12"
            fontWeight="500"
          >
            {labelText}
          </text>
        </g>
      )}
    </g>
  );
});
ConnectorView.displayName = "ConnectorView";

function renderShapePath(el: BoardElement) {
  const w = el.width;
  const h = el.height;
  const fill = el.fillColor || "#ffffff";
  const stroke = el.strokeColor || "#334155";
  const strokeWidth = el.strokeWidth || 2;
  const strokeDasharray = el.strokeStyle === "dashed" ? "5,5" : undefined;

  switch (el.shapeType) {
    case "circle":
      return (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={Math.max(1, w / 2 - strokeWidth)}
          ry={Math.max(1, h / 2 - strokeWidth)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );

    case "diamond":
      return (
        <polygon
          points={`${w / 2},${strokeWidth} ${w - strokeWidth},${h / 2} ${w / 2},${h - strokeWidth} ${strokeWidth},${h / 2}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );

    case "triangle":
      return (
        <polygon
          points={`${w / 2},${strokeWidth} ${w - strokeWidth},${h - strokeWidth} ${strokeWidth},${h - strokeWidth}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );

    case "polygon": {
      const cx = w / 2;
      const cy = h / 2;
      const rx = Math.max(1, w / 2 - strokeWidth);
      const ry = Math.max(1, h / 2 - strokeWidth);
      const sides = 6;
      const pts = Array.from({ length: sides }, (_, i) => {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        return `${cx + Math.cos(angle) * rx},${cy + Math.sin(angle) * ry}`;
      }).join(" ");
      return (
        <polygon
          points={pts}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );
    }

    case "star": {
      const cx = w / 2;
      const cy = h / 2;
      const spikes = 5;
      const outerRadius = Math.min(w, h) / 2 - strokeWidth;
      const innerRadius = outerRadius / 2.5;
      let points = "";
      let rot = (Math.PI / 2) * 3;
      const step = Math.PI / spikes;

      for (let i = 0; i < spikes; i++) {
        let x = cx + Math.cos(rot) * outerRadius;
        let y = cy + Math.sin(rot) * outerRadius;
        points += `${x},${y} `;
        rot += step;
        x = cx + Math.cos(rot) * innerRadius;
        y = cy + Math.sin(rot) * innerRadius;
        points += `${x},${y} `;
        rot += step;
      }
      return (
        <polygon
          points={points.trim()}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );
    }

    case "cylinder": {
      const topH = Math.min(24, h * 0.25);
      return (
        <g>
          {/* Cylinder body */}
          <path
            d={`M ${strokeWidth} ${topH} L ${strokeWidth} ${h - topH} A ${w / 2 - strokeWidth} ${topH} 0 0 0 ${w - strokeWidth} ${h - topH} L ${w - strokeWidth} ${topH} Z`}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={strokeDasharray}
          />
          {/* Top cap */}
          <ellipse
            cx={w / 2}
            cy={topH}
            rx={w / 2 - strokeWidth}
            ry={topH - strokeWidth}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        </g>
      );
    }

    case "cloud": {
      return (
        <path
          d={`M ${w * 0.25} ${h * 0.75}
              A ${w * 0.15} ${h * 0.2} 0 0 1 ${w * 0.15} ${h * 0.45}
              A ${w * 0.18} ${h * 0.25} 0 0 1 ${w * 0.35} ${h * 0.2}
              A ${w * 0.25} ${h * 0.25} 0 0 1 ${w * 0.7} ${h * 0.2}
              A ${w * 0.2} ${h * 0.25} 0 0 1 ${w * 0.88} ${h * 0.45}
              A ${w * 0.16} ${h * 0.25} 0 0 1 ${w * 0.78} ${h * 0.75}
              Z`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );
    }

    case "rounded-rect": {
      const rawCr = el.cornerRadius !== undefined ? el.cornerRadius : 12;
      const maxCr = Math.max(0, Math.min(w - strokeWidth * 2, h - strokeWidth * 2) / 2);
      const cr = Math.max(0, Math.min(rawCr, maxCr));
      return (
        <rect
          x={strokeWidth}
          y={strokeWidth}
          width={Math.max(1, w - strokeWidth * 2)}
          height={Math.max(1, h - strokeWidth * 2)}
          rx={cr}
          ry={cr}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );
    }

    case "rect":
    default: {
      const rawCr = el.cornerRadius !== undefined ? el.cornerRadius : 0;
      const maxCr = Math.max(0, Math.min(w - strokeWidth * 2, h - strokeWidth * 2) / 2);
      const cr = Math.max(0, Math.min(rawCr, maxCr));
      return (
        <rect
          x={strokeWidth}
          y={strokeWidth}
          width={Math.max(1, w - strokeWidth * 2)}
          height={Math.max(1, h - strokeWidth * 2)}
          rx={cr}
          ry={cr}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
        />
      );
    }
  }
}
