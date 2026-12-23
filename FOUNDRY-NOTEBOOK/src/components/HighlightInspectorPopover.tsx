import { useEffect, useRef, useState } from "react";
import { Trash2, Volume2, X } from "lucide-react";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_COLOR_STYLES,
  type HighlightCategory,
  type HighlightColorId,
  type SavedHighlight,
} from "@/lib/reading";

export function HighlightInspectorPopover({
  highlight,
  rect,
  categories,
  onClose,
  onUpdateHighlight,
  onDeleteHighlight,
  onReadAloud,
}: {
  highlight: SavedHighlight;
  rect: { left: number; top: number; bottom: number; width: number };
  categories: HighlightCategory[];
  onClose: () => void;
  onUpdateHighlight: (
    id: string,
    patch: Partial<Pick<SavedHighlight, "color" | "categoryId" | "comment">>,
  ) => void;
  onDeleteHighlight: (id: string) => void;
  onReadAloud: (text: string) => void;
}) {
  const [comment, setComment] = useState(highlight.comment);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setComment(highlight.comment);
  }, [highlight.id, highlight.comment]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const width = 320;
  const left = Math.max(12, Math.min(vw - width - 12, rect.left + rect.width / 2 - width / 2));
  const placeBelow = rect.top < 190;
  const top = placeBelow ? rect.bottom + 8 : Math.max(12, rect.top - 172);

  return (
    <div
      ref={rootRef}
      data-highlight-inspector="true"
      style={{ left: `${left}px`, top: `${top}px`, width: `${width}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed z-50 space-y-2.5 rounded-xl border border-border bg-popover/98 p-3 text-xs text-popover-foreground shadow-2xl backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-foreground">Highlight Options</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onReadAloud(highlight.text)}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            title="Read highlight aloud"
            aria-label="Read highlight aloud"
          >
            <Volume2 className="h-3.5 w-3.5 text-sky-400" />
          </button>
          <button
            type="button"
            onClick={() => {
              onDeleteHighlight(highlight.id);
              onClose();
            }}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
            title="Remove highlight"
            aria-label="Remove highlight"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Close inspector"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Color and category selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Highlight color">
          {HIGHLIGHT_COLORS.map((cid) => (
            <button
              key={cid}
              type="button"
              onClick={() => onUpdateHighlight(highlight.id, { color: cid })}
              aria-label={`Set color ${HIGHLIGHT_COLOR_STYLES[cid].label}`}
              aria-pressed={highlight.color === cid}
              className={`flex h-5 w-5 items-center justify-center rounded-full ${
                highlight.color === cid
                  ? "ring-2 ring-primary ring-offset-1 ring-offset-popover"
                  : ""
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
          value={highlight.categoryId}
          onChange={(e) => {
            const nextId = e.target.value;
            const cat = categories.find((c) => c.id === nextId);
            onUpdateHighlight(highlight.id, {
              categoryId: nextId,
              ...(cat ? { color: cat.color as HighlightColorId } : {}),
            });
          }}
          aria-label="Change highlight category"
          className="max-w-[140px] rounded border border-border bg-background px-2 py-1 text-xs text-foreground outline-none"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Comment editor */}
      <div className="flex items-center gap-1.5">
        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onUpdateHighlight(highlight.id, { comment: comment.trim() });
              onClose();
            }
          }}
          placeholder="Add a comment on this highlight..."
          aria-label="Highlight comment"
          className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-1 text-xs text-foreground outline-none focus:border-ring"
        />
        <button
          type="button"
          onClick={() => {
            onUpdateHighlight(highlight.id, { comment: comment.trim() });
            onClose();
          }}
          className="whitespace-nowrap rounded bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90"
        >
          Save
        </button>
      </div>
    </div>
  );
}
