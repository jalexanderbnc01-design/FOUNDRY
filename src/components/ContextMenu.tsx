import React, { useEffect, useRef } from "react";
import { BoardElement } from "../types";
import { FOUNDRY_Z_LAYERS } from "../theme";
import { getInterfaceInsets, menuPosition } from "../utils/layout";
import {
  Copy,
  Trash2,
  Lock,
  Unlock,
  BringToFront,
  SendToBack,
  ArrowUp,
  ArrowDown,
  Layers,
  Group,
  Ungroup,
  PenTool,
  Sparkles,
  Image as ImageIcon,
  StickyNote,
  Square,
  Layout,
  Code2,
  Maximize2,
  RotateCcw,
  Eye,
  ClipboardPaste,
  BookOpen,
} from "lucide-react";

interface ContextMenuProps {
  isOpen: boolean;
  position: { x: number; y: number };
  targetElement: BoardElement | null;
  selectedElements?: BoardElement[];
  selectedIds?: string[];
  elements?: BoardElement[];
  hasClipboard?: boolean;
  onClose: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onToggleLock: () => void;
  onBringForward: () => void;
  onSendBackward: () => void;
  onBringToFront: () => void;
  onSendToBack: () => void;
  onConvertToVector?: (id: string) => void;
  onConvertToPath?: (id: string) => void;
  onEditNodes?: (id: string) => void;
  onRasterize?: (elements?: BoardElement[]) => void;
  onCopy?: () => void;
  onPaste: () => void;
  onCreateSticky?: () => void;
  onCreateShape?: () => void;
  onCreateFrame?: () => void;
  onCreateHtmlCard?: () => void;
  onOpenSlateLibrary?: () => void;
  onZoomFit?: () => void;
  onResetZoom?: () => void;
  onToggleCleanBoard?: () => void;
  onAskAI?: (prompt: string) => void;
  onOrganizeSelection?: () => void;
  onSuggestConnections?: () => void;
  isDarkMode?: boolean;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  isOpen,
  position,
  targetElement,
  selectedElements: propSelectedElements,
  selectedIds = [],
  elements = [],
  hasClipboard = true,
  onClose,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  onToggleLock,
  onBringForward,
  onSendBackward,
  onBringToFront,
  onSendToBack,
  onConvertToVector,
  onConvertToPath,
  onEditNodes,
  onRasterize,
  onCopy,
  onPaste,
  onCreateSticky,
  onCreateShape,
  onCreateFrame,
  onCreateHtmlCard,
  onOpenSlateLibrary,
  onZoomFit,
  onResetZoom,
  onToggleCleanBoard,
  onAskAI,
  onOrganizeSelection,
  onSuggestConnections,
  isDarkMode = false,
}) => {
  const [askAiExpanded, setAskAiExpanded] = React.useState(false);
  const selectedElements =
    propSelectedElements ||
    elements.filter((el) => selectedIds.includes(el.id));
  const menuRef = useRef<HTMLDivElement>(null);
  // UI-STD-001 Phase 6: measure the menu so edge clamping uses its real size.
  const [menuSize, setMenuSize] = React.useState({ width: 240, height: 300 });
  useEffect(() => {
    if (!isOpen) return;
    const el = menuRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (Math.abs(r.width - menuSize.width) > 1 || Math.abs(r.height - menuSize.height) > 1)) {
      setMenuSize({ width: r.width, height: r.height });
    }
  });

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // UI-STD-001 Phase 6: keep the menu fully inside the workspace (viewport
  // minus interface chrome), using its measured size.
  const { x: safeX, y: safeY } = menuPosition(position.x, position.y, menuSize.width, menuSize.height, getInterfaceInsets());

  const isElementMenu = targetElement !== null || selectedElements.length > 0;
  const isLocked = targetElement?.locked || selectedElements.every((el) => el.locked);

  const itemClass = `w-full px-3 py-1.5 flex items-center justify-between text-xs rounded-lg transition-colors cursor-pointer text-left ${
    isDarkMode
      ? "text-[#E7E2D8] hover:bg-[#192126] hover:text-white"
      : "text-[#121A1F] hover:bg-[#E7E2D8]"
  }`;

  const kbdClass = `font-mono text-[10px] px-1.5 py-0.5 rounded border ${
    isDarkMode
      ? "bg-[#192126] border-[#39433F] text-[#9A9D93]"
      : "bg-[#E7E2D8] border-[#C7AE82]/50 text-[#121A1F]"
  }`;

  return (
    <div
      ref={menuRef}
      style={{ left: safeX, top: safeY, zIndex: FOUNDRY_Z_LAYERS.contextualTools }}
      className={`fixed w-60 rounded-2xl p-1.5 border shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 select-none ${
        isDarkMode
          ? "bg-[#121A1F]/95 border-[#39433F] shadow-[0_16px_40px_rgba(0,0,0,0.6)] text-[#E7E2D8]"
          : "bg-[#F2EFE7]/95 border-[#C7AE82] shadow-[0_12px_32px_rgba(0,0,0,0.14)] text-[#121A1F]"
      }`}
    >
      {isElementMenu ? (
        <>
          {/* Stage 5: Ask AI Context Actions */}
          {onAskAI && (
            <>
              <button
                onClick={() => setAskAiExpanded((v) => !v)}
                className={`${itemClass} font-semibold text-sky-400`}
              >
                <div className="flex items-center gap-2">
                  <Sparkles size={14} className="text-sky-400" />
                  <span>Ask AI</span>
                </div>
                <span className="text-[10px] opacity-75">{askAiExpanded ? "▾" : "▸"}</span>
              </button>
              {askAiExpanded && (
                <div className="pl-2 pr-1 py-1 space-y-0.5 max-h-48 overflow-y-auto border-l border-sky-500/30 ml-2 mb-1">
                  {[
                    { label: "Explain", prompt: "Explain the selected canvas object(s) clearly." },
                    { label: "Summarize", prompt: "Summarize the selected canvas object(s) concisely." },
                    { label: "Improve", prompt: "Suggest clear improvements for the selected object(s)." },
                    { label: "Find related", prompt: "Find related objects, notes, or course sources for this selection." },
                    ...(selectedElements.length > 1 || targetElement?.type === "frame"
                      ? [{ label: "Organize", prompt: "__ORGANIZE__" }]
                      : []),
                    ...(targetElement?.type === "sticky" ||
                    targetElement?.type === "text" ||
                    targetElement?.type === "document-card" ||
                    targetElement?.type === "frame"
                      ? [
                          { label: "Generate flashcards", prompt: "Generate study flashcards from the selected canvas content." },
                          { label: "Generate study guide", prompt: "Generate a structured study guide note from the selected canvas content." },
                          { label: "Create presentation", prompt: "Create a structured presentation slide outline from the selected content." },
                        ]
                      : []),
                    { label: "Connect objects", prompt: "__CONNECT__" },
                    { label: "Inspect structure", prompt: "Inspect the spatial and semantic structure of this selection." },
                    { label: "Create similar", prompt: "Create a complementary similar object next to the selected object." },
                  ].map((act) => (
                    <button
                      key={act.label}
                      onClick={() => {
                        if (act.prompt === "__ORGANIZE__") {
                          onOrganizeSelection?.();
                        } else if (act.prompt === "__CONNECT__") {
                          onSuggestConnections?.();
                        } else {
                          onAskAI(act.prompt);
                        }
                        setAskAiExpanded(false);
                        onClose();
                      }}
                      className={itemClass}
                    >
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />
            </>
          )}

          {/* Element Actions */}
          {onCopy && (
            <button
              onClick={() => {
                onCopy();
                onClose();
              }}
              className={itemClass}
            >
              <div className="flex items-center gap-2">
                <Copy size={14} className="text-[#557C7B]" />
                <span>Copy</span>
              </div>
              <kbd className={kbdClass}>⌘C</kbd>
            </button>
          )}
          <button
            onClick={() => {
              onDuplicate();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Copy size={14} className="text-[#557C7B]" />
              <span>Duplicate</span>
            </div>
            <kbd className={kbdClass}>⌘D</kbd>
          </button>

          {selectedElements.length > 1 ? (
            <button
              onClick={() => {
                onGroup();
                onClose();
              }}
              className={itemClass}
            >
              <div className="flex items-center gap-2">
                <Group size={14} className="text-[#7E9B78]" />
                <span>Group Elements</span>
              </div>
              <kbd className={kbdClass}>⌘G</kbd>
            </button>
          ) : targetElement?.groupId ? (
            <button
              onClick={() => {
                onUngroup();
                onClose();
              }}
              className={itemClass}
            >
              <div className="flex items-center gap-2">
                <Ungroup size={14} className="text-[#C4934B]" />
                <span>Ungroup</span>
              </div>
              <kbd className={kbdClass}>⇧⌘G</kbd>
            </button>
          ) : null}

          <button
            onClick={() => {
              onToggleLock();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              {isLocked ? (
                <Unlock size={14} className="text-[#C4934B]" />
              ) : (
                <Lock size={14} className="text-[#9A9D93]" />
              )}
              <span>{isLocked ? "Unlock Object" : "Lock Object"}</span>
            </div>
            <kbd className={kbdClass}>⌘L</kbd>
          </button>

          <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />

          {/* Layer Arrangement */}
          <button
            onClick={() => {
              onBringForward();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <ArrowUp size={14} className="text-[#9A9D93]" />
              <span>Bring Forward</span>
            </div>
            <kbd className={kbdClass}>⌘]</kbd>
          </button>

          <button
            onClick={() => {
              onSendBackward();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <ArrowDown size={14} className="text-[#9A9D93]" />
              <span>Send Backward</span>
            </div>
            <kbd className={kbdClass}>⌘[</kbd>
          </button>

          <button
            onClick={() => {
              onBringToFront();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <BringToFront size={14} className="text-[#557C7B]" />
              <span>Bring to Front</span>
            </div>
            <kbd className={kbdClass}>⇧⌘]</kbd>
          </button>

          <button
            onClick={() => {
              onSendToBack();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <SendToBack size={14} className="text-[#557C7B]" />
              <span>Send to Back</span>
            </div>
            <kbd className={kbdClass}>⇧⌘[</kbd>
          </button>

          {(targetElement?.type === "freehand" || targetElement?.type === "shape") &&
            (onConvertToVector || onConvertToPath) && (
              <>
                <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />
                <button
                  onClick={() => {
                    (onConvertToVector || onConvertToPath)?.(targetElement.id);
                    onClose();
                  }}
                  className={itemClass}
                >
                  <div className="flex items-center gap-2">
                    <PenTool size={14} className="text-[#7E9B78]" />
                    <span>Convert to Vector Path</span>
                  </div>
                </button>
              </>
            )}

          {targetElement?.type === "vectorPath" && onEditNodes && (
            <>
              <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />
              <button
                onClick={() => {
                  onEditNodes(targetElement.id);
                  onClose();
                }}
                className={itemClass}
              >
                <div className="flex items-center gap-2">
                  <PenTool size={14} className="text-[#7E9B78]" />
                  <span>Edit Vector Nodes</span>
                </div>
                <kbd className={kbdClass}>A</kbd>
              </button>
            </>
          )}

          {onRasterize && (
            <button
              onClick={() => {
                onRasterize(selectedElements);
                onClose();
              }}
              className={itemClass}
            >
              <div className="flex items-center gap-2">
                <ImageIcon size={14} className="text-[#7E9B78]" />
                <span>Rasterize to Image</span>
              </div>
            </button>
          )}

          <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />

          {/* Delete */}
          <button
            onClick={() => {
              onDelete();
              onClose();
            }}
            className="w-full px-3 py-1.5 flex items-center justify-between text-xs rounded-lg transition-colors cursor-pointer text-left text-[#A55445] hover:bg-[#A55445]/15"
          >
            <div className="flex items-center gap-2">
              <Trash2 size={14} />
              <span>Delete</span>
            </div>
            <kbd className={kbdClass}>Del</kbd>
          </button>
        </>
      ) : (
        <>
          {/* Canvas Space Actions */}
          <button
            onClick={() => {
              onPaste();
              onClose();
            }}
            disabled={!hasClipboard}
            className={`${itemClass} ${!hasClipboard ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            <div className="flex items-center gap-2">
              <ClipboardPaste size={14} className="text-[#557C7B]" />
              <span>Paste</span>
            </div>
            <kbd className={kbdClass}>⌘V</kbd>
          </button>

          <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />

          <button
            onClick={() => {
              onCreateSticky?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <StickyNote size={14} className="text-[#C4934B]" />
              <span>New Sticky Note</span>
            </div>
            <kbd className={kbdClass}>N</kbd>
          </button>

          <button
            onClick={() => {
              onCreateShape?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Square size={14} className="text-[#557C7B]" />
              <span>Add Shape</span>
            </div>
            <kbd className={kbdClass}>R</kbd>
          </button>

          <button
            onClick={() => {
              onCreateFrame?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Layout size={14} className="text-[#7E9B78]" />
              <span>New Frame / Section</span>
            </div>
            <kbd className={kbdClass}>F</kbd>
          </button>

          <button
            onClick={() => {
              onCreateHtmlCard?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Code2 size={14} className="text-[#C4934B]" />
              <span>Add HTML Component</span>
            </div>
          </button>

          {onOpenSlateLibrary && (
            <button
              onClick={() => {
                onOpenSlateLibrary();
                onClose();
              }}
              className={itemClass}
            >
              <div className="flex items-center gap-2">
                <BookOpen size={14} className="text-[#9ecbff]" />
                <span>Insert Document from Library…</span>
              </div>
            </button>
          )}

          <div className={`my-1 h-px ${isDarkMode ? "bg-[#39433F]" : "bg-[#C7AE82]/40"}`} />

          <button
            onClick={() => {
              onZoomFit?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Maximize2 size={14} className="text-[#9A9D93]" />
              <span>Zoom to Fit Board</span>
            </div>
            <kbd className={kbdClass}>⇧1</kbd>
          </button>

          <button
            onClick={() => {
              onResetZoom?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <RotateCcw size={14} className="text-[#9A9D93]" />
              <span>Reset Zoom to 100%</span>
            </div>
            <kbd className={kbdClass}>0</kbd>
          </button>

          <button
            onClick={() => {
              onToggleCleanBoard?.();
              onClose();
            }}
            className={itemClass}
          >
            <div className="flex items-center gap-2">
              <Eye size={14} className="text-[#9A9D93]" />
              <span>Clean Board Mode</span>
            </div>
            <kbd className={kbdClass}>Tab</kbd>
          </button>
        </>
      )}
    </div>
  );
};
