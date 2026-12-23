export type ReadingMode = "normal" | "focus" | "highlight" | "read-along" | "research";

export type HighlightColorId = "amber" | "sky" | "mint" | "rose" | "violet";

export type HighlightCategory = {
  id: string;
  label: string;
  color: HighlightColorId;
};

export type SavedHighlight = {
  id: string;
  pageId: string;
  pageTitle: string;
  columnId: string;
  columnTitle: string;
  blockId: string;
  sourceType: "notebook" | "document";
  sourceName: string;
  kbFileId?: string | undefined;
  text: string;
  startOffset: number;
  endOffset: number;
  color: HighlightColorId;
  categoryId: string;
  comment: string;
  createdAt: number;
};

export type ResearchReference = {
  id: string;
  query: string;
  engine: "google" | "scholar" | "images" | "youtube";
  url: string;
  snippet?: string | undefined;
  pageId?: string | undefined;
  createdAt: number;
};

export type ReadingPosition = {
  pageId: string;
  columnId?: string | undefined;
  blockId?: string | undefined;
  kbFileId?: string | undefined;
  unitIndex?: number | undefined;
  updatedAt: number;
};

export type ReadingPreferences = {
  voiceURI: string;
  rate: number;
  volume: number;
  customCategories: HighlightCategory[];
  lastPosition?: ReadingPosition | undefined;
  researchQueries: ResearchReference[];
};

export const HIGHLIGHT_COLOR_STYLES: Record<
  HighlightColorId,
  {
    label: string;
    swatch: string;
    markClass: string;
    borderClass: string;
  }
> = {
  amber: {
    label: "Amber",
    swatch: "#facc15",
    markClass: "bg-amber-400/25 border-b border-amber-400/80 text-amber-50",
    borderClass: "border-amber-400/60",
  },
  sky: {
    label: "Sky",
    swatch: "#38bdf8",
    markClass: "bg-sky-400/25 border-b border-sky-400/80 text-sky-50",
    borderClass: "border-sky-400/60",
  },
  mint: {
    label: "Mint",
    swatch: "#4ade80",
    markClass: "bg-emerald-400/25 border-b border-emerald-400/80 text-emerald-50",
    borderClass: "border-emerald-400/60",
  },
  rose: {
    label: "Rose",
    swatch: "#fb7185",
    markClass: "bg-rose-400/25 border-b border-rose-400/80 text-rose-50",
    borderClass: "border-rose-400/60",
  },
  violet: {
    label: "Violet",
    swatch: "#a78bfa",
    markClass: "bg-violet-400/25 border-b border-violet-400/80 text-violet-50",
    borderClass: "border-violet-400/60",
  },
};

export const HIGHLIGHT_COLORS: HighlightColorId[] = ["amber", "sky", "mint", "rose", "violet"];

export const DEFAULT_HIGHLIGHT_CATEGORIES: HighlightCategory[] = [
  { id: "key-concept", label: "Key Concept", color: "amber" },
  { id: "definition", label: "Definition", color: "sky" },
  { id: "exam-focus", label: "Exam Focus", color: "rose" },
  { id: "question", label: "Question", color: "violet" },
  { id: "evidence", label: "Evidence", color: "mint" },
];

const PREFS_KEY = "sn-reading-prefs-v1";

export function defaultReadingPreferences(): ReadingPreferences {
  return {
    voiceURI: "",
    rate: 1,
    volume: 1,
    customCategories: [],
    researchQueries: [],
  };
}

export function loadReadingPreferences(): ReadingPreferences {
  if (typeof window === "undefined") return defaultReadingPreferences();
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaultReadingPreferences();
    const parsed = JSON.parse(raw) as Partial<ReadingPreferences>;
    return {
      voiceURI: typeof parsed.voiceURI === "string" ? parsed.voiceURI : "",
      rate: typeof parsed.rate === "number" ? Math.min(2.5, Math.max(0.5, parsed.rate)) : 1,
      volume: typeof parsed.volume === "number" ? Math.min(1, Math.max(0, parsed.volume)) : 1,
      customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : [],
      lastPosition: parsed.lastPosition,
      researchQueries: Array.isArray(parsed.researchQueries) ? parsed.researchQueries : [],
    };
  } catch {
    return defaultReadingPreferences();
  }
}

export function saveReadingPreferences(prefs: ReadingPreferences): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildSearchUrl(
  engine: "google" | "scholar" | "images" | "youtube",
  query: string,
): string {
  const q = encodeURIComponent(query.trim());
  switch (engine) {
    case "google":
      return `https://www.google.com/search?q=${q}`;
    case "scholar":
      return `https://scholar.google.com/scholar?q=${q}`;
    case "images":
      return `https://www.google.com/search?tbm=isch&q=${q}`;
    case "youtube":
      return `https://www.youtube.com/results?search_query=${q}`;
  }
}

export type TextRenderSegment = {
  start: number;
  end: number;
  text: string;
  highlight?: SavedHighlight | undefined;
  isSpoken: boolean;
};

export function sliceTextWithHighlightsAndSpeech(
  text: string,
  highlights: SavedHighlight[],
  speechRange?: { start: number; end: number } | null,
): TextRenderSegment[] {
  if (!text) return [];
  const cuts = new Set<number>([0, text.length]);

  for (const h of highlights) {
    const s = Math.max(0, Math.min(text.length, h.startOffset));
    const e = Math.max(0, Math.min(text.length, h.endOffset));
    if (e > s) {
      cuts.add(s);
      cuts.add(e);
    }
  }

  if (speechRange) {
    const ss = Math.max(0, Math.min(text.length, speechRange.start));
    const se = Math.max(0, Math.min(text.length, speechRange.end));
    if (se > ss) {
      cuts.add(ss);
      cuts.add(se);
    }
  }

  const sorted = Array.from(cuts).sort((a, b) => a - b);
  const segments: TextRenderSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i]!;
    const end = sorted[i + 1]!;
    if (end <= start) continue;

    // Pick most recent highlight covering this slice
    let matchedHighlight: SavedHighlight | undefined;
    for (let j = highlights.length - 1; j >= 0; j--) {
      const h = highlights[j]!;
      if (h.startOffset <= start && h.endOffset >= end) {
        matchedHighlight = h;
        break;
      }
    }

    const isSpoken = Boolean(speechRange && speechRange.start <= start && speechRange.end >= end);

    segments.push({
      start,
      end,
      text: text.slice(start, end),
      highlight: matchedHighlight,
      isSpoken,
    });
  }

  return segments;
}

export type SelectionBlockSegment = {
  blockId: string;
  columnId: string;
  startOffset: number;
  endOffset: number;
  text: string;
};

/**
 * Extracts exact character offsets per `[data-block-id]` block intersected by a DOM Range.
 */
export function extractBlockSelectionSegments(range: Range): SelectionBlockSegment[] {
  const results: SelectionBlockSegment[] = [];
  const ancestor =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer.parentElement;
  if (!ancestor) return results;

  const blockSet = new Set<HTMLElement>();
  const directBlock = ancestor.closest<HTMLElement>("[data-block-id]");
  if (directBlock) {
    blockSet.add(directBlock);
  } else {
    const nested = ancestor.querySelectorAll<HTMLElement>("[data-block-id]");
    for (const el of nested) {
      if (range.intersectsNode(el)) {
        blockSet.add(el);
      }
    }
  }

  for (const blockEl of blockSet) {
    const blockId = blockEl.dataset["blockId"];
    const colEl = blockEl.closest<HTMLElement>("[data-column-id]");
    const columnId = colEl?.dataset["columnId"];
    const textHost = blockEl.querySelector<HTMLElement>("[data-block-text-host]");
    if (!blockId || !columnId || !textHost) continue;

    const fullText = textHost.textContent ?? "";
    if (!fullText) continue;

    try {
      const blockRange = document.createRange();
      blockRange.selectNodeContents(textHost);

      const startRange = document.createRange();
      startRange.selectNodeContents(textHost);
      if (range.compareBoundaryPoints(Range.START_TO_START, blockRange) > 0) {
        startRange.setEnd(range.startContainer, range.startOffset);
      } else {
        startRange.setEnd(textHost, 0);
      }
      const startOffset = Math.max(0, Math.min(fullText.length, startRange.toString().length));

      const endRange = document.createRange();
      endRange.selectNodeContents(textHost);
      if (range.compareBoundaryPoints(Range.END_TO_END, blockRange) < 0) {
        endRange.setEnd(range.endContainer, range.endOffset);
      }
      const endOffset = Math.max(0, Math.min(fullText.length, endRange.toString().length));

      if (endOffset > startOffset) {
        const sliced = fullText.slice(startOffset, endOffset);
        if (sliced.trim()) {
          results.push({
            blockId,
            columnId,
            startOffset,
            endOffset,
            text: sliced,
          });
        }
      }
    } catch {
      // Ignore invalid cross-boundary range errors
    }
  }

  return results;
}
