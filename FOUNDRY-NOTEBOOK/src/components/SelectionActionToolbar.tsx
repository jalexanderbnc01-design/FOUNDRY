import { useEffect, useRef, useState } from "react";
import {
  BookMarked,
  Check,
  Copy,
  ExternalLink,
  GraduationCap,
  Highlighter,
  Image as ImageIcon,
  MessageSquarePlus,
  Search,
  Sparkles,
  Volume2,
  X,
  Youtube,
} from "lucide-react";
import {
  buildSearchUrl,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_STYLES,
  type HighlightCategory,
  type HighlightColorId,
  type SelectionBlockSegment,
} from "@/lib/reading";

export type CapturedSelection = {
  text: string;
  rect: { left: number; top: number; bottom: number; width: number };
  segments: SelectionBlockSegment[];
  sourceType: "notebook" | "document";
  sourceName: string;
  kbFileId?: string | undefined;
  columnId?: string | undefined;
  columnTitle?: string | undefined;
  blockId?: string | undefined;
};

type PopoverMode = "none" | "highlight" | "search" | "note";
type SearchEngine = "google" | "scholar" | "images" | "youtube";

export function SelectionActionToolbar({
  selection,
  activeColor,
  activeCategoryId,
  categories,
  onClearSelection,
  onCreateHighlight,
  onReadAloud,
  onAskAi,
  onDraftWithTeacher,
  onAddNote,
  onSaveReference,
  onRecordResearchQuery,
}: {
  selection: CapturedSelection | null;
  activeColor: HighlightColorId;
  activeCategoryId: string;
  categories: HighlightCategory[];
  onClearSelection: () => void;
  onCreateHighlight: (
    sel: CapturedSelection,
    color: HighlightColorId,
    categoryId: string,
    comment: string,
  ) => void;
  onReadAloud: (sel: CapturedSelection) => void;
  onAskAi: (text: string) => void;
  /** Opens the Slate AI Teacher drafting panel for this selection only. */
  onDraftWithTeacher?: (text: string) => void;
  onAddNote: (sel: CapturedSelection, noteText: string) => void;
  onSaveReference: (sel: CapturedSelection) => void;
  onRecordResearchQuery: (engine: SearchEngine, query: string, url: string) => void;
}) {
  const [popover, setPopover] = useState<PopoverMode>("none");
  const [searchEngine, setSearchEngine] = useState<SearchEngine>("google");
  const [searchQuery, setSearchQuery] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [hlColor, setHlColor] = useState<HighlightColorId>(activeColor);
  const [hlCategoryId, setHlCategoryId] = useState<string>(activeCategoryId);
  const [hlComment, setHlComment] = useState("");
  const [copied, setCopied] = useState(false);
  const [savedRef, setSavedRef] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lockedSelRef = useRef<CapturedSelection | null>(null);

  useEffect(() => {
    setHlColor(activeColor);
  }, [activeColor]);

  useEffect(() => {
    setHlCategoryId(activeCategoryId);
  }, [activeCategoryId]);

  // Reset popover when selection changes completely while popover is closed
  useEffect(() => {
    if (selection) {
      if (popover === "none") {
        setSearchQuery(selection.text);
        setCopied(false);
        setSavedRef(false);
      }
      lockedSelRef.current = selection;
    } else if (popover === "none") {
      lockedSelRef.current = null;
    }
  }, [selection, popover]);

  // Close popover when clicking outside toolbar
  useEffect(() => {
    if (popover === "none") return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPopover("none");
        lockedSelRef.current = null;
        onClearSelection();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [popover, onClearSelection]);

  const activeSel = popover !== "none" ? (lockedSelRef.current ?? selection) : selection;
  if (!activeSel || !activeSel.text.trim()) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const toolbarWidth = 540;
  const rawLeft = activeSel.rect.left + activeSel.rect.width / 2 - toolbarWidth / 2;
  const left = Math.max(12, Math.min(vw - toolbarWidth - 12, rawLeft));
  const placeBelow = activeSel.rect.top < 84;
  const top = placeBelow ? activeSel.rect.bottom + 8 : Math.max(12, activeSel.rect.top - 48);

  const engineLabels: Record<SearchEngine, string> = {
    google: "Google Search",
    scholar: "Google Scholar",
    images: "Google Images",
    youtube: "YouTube",
  };

  const openSearchPopover = (engine: SearchEngine) => {
    lockedSelRef.current = activeSel;
    setSearchEngine(engine);
    setSearchQuery(activeSel.text);
    setPopover("search");
  };

  const activeUrl = buildSearchUrl(searchEngine, searchQuery || activeSel.text);

  return (
    <div
      ref={rootRef}
      data-selection-toolbar="true"
      style={{ left: `${left}px`, top: `${top}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        // Keep browser selection intact when clicking quick action buttons
        if (popover === "none") e.preventDefault();
      }}
      className="fixed z-50 flex max-w-[calc(100vw-24px)] flex-col rounded-xl border border-border bg-popover/98 text-xs text-popover-foreground shadow-2xl backdrop-blur"
    >
      {/* Main Horizontal Action Row */}
      <div className="flex flex-wrap items-center gap-0.5 px-1.5 py-1">
        <button
          type="button"
          onClick={() => {
            lockedSelRef.current = activeSel;
            setHlComment("");
            setPopover((p) => (p === "highlight" ? "none" : "highlight"));
          }}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
            popover === "highlight"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="Highlight selected text"
        >
          <Highlighter className="h-3.5 w-3.5 text-amber-400" />
          <span>Highlight</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onReadAloud(activeSel);
          }}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-foreground transition-colors hover:bg-accent"
          title="Read selected text aloud"
        >
          <Volume2 className="h-3.5 w-3.5 text-sky-400" />
          <span>Read aloud</span>
        </button>

        <div className="mx-0.5 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={() => openSearchPopover("google")}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors ${
            popover === "search" && searchEngine === "google"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="Google Search"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Google</span>
        </button>

        <button
          type="button"
          onClick={() => openSearchPopover("scholar")}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors ${
            popover === "search" && searchEngine === "scholar"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="Google Scholar"
        >
          <GraduationCap className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Scholar</span>
        </button>

        <button
          type="button"
          onClick={() => openSearchPopover("images")}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors ${
            popover === "search" && searchEngine === "images"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="Google Images"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Images</span>
        </button>

        <button
          type="button"
          onClick={() => openSearchPopover("youtube")}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors ${
            popover === "search" && searchEngine === "youtube"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="YouTube Search"
        >
          <Youtube className="h-3.5 w-3.5 text-rose-400" />
          <span className="hidden md:inline">YouTube</span>
        </button>

        <div className="mx-0.5 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={() => {
            onAskAi(activeSel.text);
            setPopover("none");
          }}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-foreground transition-colors hover:bg-accent"
          title="Ask AI Assistant about selection"
        >
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>Ask AI</span>
        </button>

        {onDraftWithTeacher && (
          <button
            type="button"
            onClick={() => {
              onDraftWithTeacher(activeSel.text);
              setPopover("none");
            }}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-foreground transition-colors hover:bg-accent"
            title="Draft study material from this selection only (Slate AI Teacher)"
          >
            <GraduationCap className="h-3.5 w-3.5 text-primary" />
            <span>Draft</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            lockedSelRef.current = activeSel;
            setNoteInput("");
            setPopover((p) => (p === "note" ? "none" : "note"));
          }}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors ${
            popover === "note"
              ? "bg-primary text-primary-foreground"
              : "text-foreground hover:bg-accent"
          }`}
          title="Add note from selection"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add note</span>
        </button>

        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(activeSel.text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-foreground transition-colors hover:bg-accent"
          title="Copy selected text"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSaveReference(activeSel);
            setSavedRef(true);
            window.setTimeout(() => setSavedRef(false), 1600);
          }}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-foreground transition-colors hover:bg-accent"
          title="Save selection as source reference"
        >
          {savedRef ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <BookMarked className="h-3.5 w-3.5" />
          )}
          <span className="hidden lg:inline">{savedRef ? "Saved" : "Save ref"}</span>
        </button>
      </div>

      {/* Expandable Highlight Options Popover */}
      {popover === "highlight" && (
        <div className="space-y-2 border-t border-border/70 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setHlColor(cid)}
                  aria-label={`Highlight ${HIGHLIGHT_COLOR_STYLES[cid].label}`}
                  className={`flex h-5 w-5 items-center justify-center rounded-full ${
                    hlColor === cid ? "ring-2 ring-primary ring-offset-1 ring-offset-popover" : ""
                  }`}
                >
                  <span
                    style={{ backgroundColor: HIGHLIGHT_COLOR_STYLES[cid].swatch }}
                    className="h-3.5 w-3.5 rounded-full"
                  />
                </button>
              ))}
            </div>

            <select
              value={hlCategoryId}
              onChange={(e) => {
                const nextId = e.target.value;
                setHlCategoryId(nextId);
                const cat = categories.find((c) => c.id === nextId);
                if (cat) setHlColor(cat.color);
              }}
              aria-label="Highlight category"
              className="rounded border border-border bg-background px-2 py-0.5 text-xs text-foreground outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              value={hlComment}
              onChange={(e) => setHlComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onCreateHighlight(activeSel, hlColor, hlCategoryId, hlComment);
                  setPopover("none");
                  onClearSelection();
                } else if (e.key === "Escape") {
                  setPopover("none");
                }
              }}
              placeholder="Optional comment or study note..."
              className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-1 text-xs text-foreground outline-none focus:border-ring"
            />
            <button
              type="button"
              onClick={() => {
                onCreateHighlight(activeSel, hlColor, hlCategoryId, hlComment);
                setPopover("none");
                onClearSelection();
              }}
              className="whitespace-nowrap rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90"
            >
              Save Highlight
            </button>
            <button
              type="button"
              onClick={() => setPopover("none")}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Cancel highlight"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Expandable Editable Google Search Popover */}
      {popover === "search" && (
        <div className="space-y-2 border-t border-border/70 p-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {(["google", "scholar", "images", "youtube"] as const).map((eng) => (
              <button
                key={eng}
                type="button"
                onClick={() => setSearchEngine(eng)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  searchEngine === eng
                    ? "bg-primary/20 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {engineLabels[eng]}
              </button>
            ))}
            <div className="flex-1" />
            <button
              type="button"
              onClick={() => setPopover("none")}
              className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label="Close search editor"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              aria-label="Edit search query"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Edit query before searching..."
              className="min-w-0 flex-1 rounded border border-input bg-background px-2.5 py-1 text-xs text-foreground outline-none focus:border-ring"
            />
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                onRecordResearchQuery(searchEngine, searchQuery || activeSel.text, activeUrl);
              }}
              className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90"
            >
              <span>Search {engineLabels[searchEngine]}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}

      {/* Expandable Add Note Popover */}
      {popover === "note" && (
        <div className="flex items-center gap-1.5 border-t border-border/70 p-2.5">
          <input
            autoFocus
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && noteInput.trim()) {
                e.preventDefault();
                onAddNote(activeSel, noteInput.trim());
                setPopover("none");
                onClearSelection();
              } else if (e.key === "Escape") {
                setPopover("none");
              }
            }}
            placeholder="Write a study note for this excerpt..."
            className="min-w-0 flex-1 rounded border border-input bg-background px-2.5 py-1 text-xs text-foreground outline-none focus:border-ring"
          />
          <button
            type="button"
            onClick={() => {
              if (!noteInput.trim()) return;
              onAddNote(activeSel, noteInput.trim());
              setPopover("none");
              onClearSelection();
            }}
            className="whitespace-nowrap rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90"
          >
            Save Note
          </button>
          <button
            type="button"
            onClick={() => setPopover("none")}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Cancel note"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
