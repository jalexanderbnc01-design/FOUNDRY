import { createEmptyWhiteboard, type WhiteboardData, type WorkspaceMode } from "@/lib/whiteboard";
import type { SavedHighlight } from "@/lib/reading";

export type TextBlockType = "text" | "h1" | "h2" | "h3" | "todo" | "bullet" | "quote";

export type RichBlockType =
  | "image"
  | "table"
  | "chart"
  | "diagram"
  | "equation"
  | "video"
  | "html"
  | "interactive"
  | "reference";

export type BlockType = TextBlockType | RichBlockType;

export type ImageData = {
  src: string;
  alt: string;
  caption: string;
  fit: "contain" | "cover";
};

export type VideoData = {
  url: string;
  caption: string;
};

export type TableData = {
  headers: string[];
  rows: string[][];
};

export type ChartData = {
  kind: "bar" | "line" | "area";
  title: string;
  seriesLabel: string;
  items: { label: string; value: number }[];
};

export type DiagramNode = {
  id: string;
  label: string;
  x: number;
  y: number;
};

export type DiagramEdge = {
  id: string;
  from: string;
  to: string;
  label: string;
};

export type DiagramData = {
  title: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
};

export type EquationData = {
  expression: string;
  label: string;
};

export type HtmlData = {
  html: string;
  mode: "preview" | "code";
};

export type InteractiveData = {
  title: string;
  kind: "simulation" | "quiz" | "flashcard" | "sandbox";
  description: string;
  notes: string;
};

export type ReferenceData = {
  kbFileId: string;
  displayMode: "card" | "citation" | "link" | "preview";
  note?: string;
};

export type BlockData = {
  image?: ImageData | undefined;
  video?: VideoData | undefined;
  table?: TableData | undefined;
  chart?: ChartData | undefined;
  diagram?: DiagramData | undefined;
  equation?: EquationData | undefined;
  html?: HtmlData | undefined;
  interactive?: InteractiveData | undefined;
  reference?: ReferenceData | undefined;
};

export type Block = {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean | undefined;
  widthPct?: number | undefined;
  heightPx?: number | undefined;
  data?: BlockData | undefined;
};

export type SourceKind =
  "pdf" | "word" | "markdown" | "text" | "image" | "link" | "youtube" | "note";

export type SourceItem = {
  id: string;
  title: string;
  kind: SourceKind;
  content: string;
  selected: boolean;
  category: string;
  updatedAt: number;
  url?: string | undefined;
  kbFileId?: string | undefined;
  sample?: boolean | undefined;
};

export type StudioArtifact = {
  id: string;
  title: string;
  kind:
    | "audio"
    | "video"
    | "slides"
    | "mindmap"
    | "report"
    | "flashcards"
    | "quiz"
    | "infographic"
    | "chart"
    | "diagram"
    | "equation"
    | "simulation";
  sourceCount: number;
  createdAt: number;
  status: "Ready" | "Processing" | "Draft";
  content: string;
  sample?: boolean | undefined;
};

export type WorkspaceColumn = {
  id: string;
  title: string;
  width: number;
  locked?: boolean | undefined;
  blocks: Block[];
};

export type PageLayoutSettings = {
  columns: WorkspaceColumn[];
  layoutMode?: "grid" | "flow" | undefined;
};

export type PageAcademicRef = {
  courseId?: string | undefined;
  classId?: string | undefined;
  lessonId?: string | undefined;
  assignmentId?: string | undefined;
  examId?: string | undefined;
  sessionId?: string | undefined;
  resourceIds?: string[] | undefined;
  notebookId?: string | undefined;
};

export type Page = {
  id: string;
  /** For a page matched by content to an original example page: that example's canonical ID. Its own ID is unchanged. */
  sampleSeedId?: string | undefined;
  title: string;
  icon: string;
  updated: number;
  createdAt?: number | undefined;
  fav?: boolean | undefined;
  academic?: PageAcademicRef | undefined;
  /** Set when this page was imported from Notion through Slate Notes' Notion service. */
  notion?: { id: string; url?: string; syncedAt: number } | undefined;
  /** Set on the built-in demonstration pages. They are not the student's own records and are labelled as sample. */
  sample?: boolean | undefined;
  layout?: PageLayoutSettings | undefined;
  sources?: SourceItem[] | undefined;
  artifacts?: StudioArtifact[] | undefined;
  blocks?: Block[] | undefined;
  whiteboard?: WhiteboardData | undefined;
  workspaceMode?: WorkspaceMode | undefined;
  highlights?: SavedHighlight[] | undefined;
};

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

export const emptyBlock = (type: BlockType = "text"): Block => createBlock(type);

export function createBlock(
  type: BlockType = "text",
  opts?: {
    text?: string;
    kbFileId?: string;
    displayMode?: "card" | "citation" | "link" | "preview";
  },
): Block {
  const id = newId();
  const base: Block = {
    id,
    type,
    text: opts?.text ?? "",
  };

  switch (type) {
    case "image":
      return {
        ...base,
        widthPct: 100,
        heightPx: 260,
        data: {
          image: {
            src: "",
            alt: "Study figure",
            caption: "",
            fit: "contain",
          },
        },
      };
    case "video":
      return {
        ...base,
        widthPct: 100,
        heightPx: 280,
        data: {
          video: {
            url: "",
            caption: "",
          },
        },
      };
    case "table":
      return {
        ...base,
        widthPct: 100,
        data: {
          table: {
            headers: ["Concept", "Formula / Rule", "Notes"],
            rows: [
              ["Velocity", "v = dx / dt", "Rate of change of position"],
              ["Acceleration", "a = dv / dt", "Rate of change of velocity"],
            ],
          },
        },
      };
    case "chart":
      return {
        ...base,
        widthPct: 100,
        heightPx: 250,
        data: {
          chart: {
            kind: "bar",
            title: "Weekly Study Hours",
            seriesLabel: "Hours",
            items: [
              { label: "Mon", value: 2.5 },
              { label: "Tue", value: 3.0 },
              { label: "Wed", value: 2.0 },
              { label: "Thu", value: 4.0 },
              { label: "Fri", value: 3.5 },
            ],
          },
        },
      };
    case "diagram": {
      const n1 = newId();
      const n2 = newId();
      const n3 = newId();
      return {
        ...base,
        widthPct: 100,
        heightPx: 240,
        data: {
          diagram: {
            title: "Concept Flow",
            nodes: [
              { id: n1, label: "Input", x: 75, y: 110 },
              { id: n2, label: "Process", x: 255, y: 110 },
              { id: n3, label: "Output", x: 435, y: 110 },
            ],
            edges: [
              { id: newId(), from: n1, to: n2, label: "transform" },
              { id: newId(), from: n2, to: n3, label: "result" },
            ],
          },
        },
      };
    }
    case "equation":
      return {
        ...base,
        widthPct: 100,
        data: {
          equation: {
            expression: "x = (-b ± √(b^2 - 4ac)) / (2a)",
            label: "Quadratic Formula",
          },
        },
      };
    case "html":
      return {
        ...base,
        widthPct: 100,
        heightPx: 200,
        data: {
          html: {
            mode: "preview",
            html: `<div style="font-family: system-ui, sans-serif; color: #e5e7eb; padding: 14px; border-radius: 8px; background: rgba(255,255,255,0.03);">\n  <h3 style="margin: 0 0 6px; font-size: 15px;">Custom HTML Container</h3>\n  <p style="margin: 0; font-size: 13px; opacity: 0.8;">Edit HTML markup to embed interactive notes, callouts, or formatted cards.</p>\n</div>`,
          },
        },
      };
    case "interactive":
      return {
        ...base,
        widthPct: 100,
        heightPx: 210,
        data: {
          interactive: {
            title: "Interactive Study Module",
            kind: "simulation",
            description: "Placeholder for an interactive lab, simulation, or concept check.",
            notes: "Configure parameters or study prompts here.",
          },
        },
      };
    case "reference":
      return {
        ...base,
        widthPct: 100,
        data: {
          reference: {
            kbFileId: opts?.kbFileId ?? "",
            displayMode: opts?.displayMode ?? "card",
            note: "",
          },
        },
      };
    default:
      return base;
  }
}

export function isTextBlock(type: BlockType): type is TextBlockType {
  return (
    type === "text" ||
    type === "h1" ||
    type === "h2" ||
    type === "h3" ||
    type === "todo" ||
    type === "bullet" ||
    type === "quote"
  );
}

export function defaultSources(): SourceItem[] {
  return [
    {
      id: "seed-source-axiom-book-1",
      sample: true,
      title: "AXIOM — Book 1: Sin Armageddon",
      kind: "pdf",
      content:
        "Detailed treatise on Armageddon physics, cybernetics, and kinetic energy propagation.",
      selected: true,
      category: "Textbooks",
      updatedAt: Date.now(),
    },
    {
      id: "seed-source-axiom-book-2",
      sample: true,
      title: "AXIOM — Book 2: The Man We Left Behind",
      kind: "pdf",
      content: "Historical overview of orbital mechanics and gravitational resonance circuits.",
      selected: true,
      category: "Textbooks",
      updatedAt: Date.now(),
    },
    {
      id: "seed-source-axiom-book-3",
      sample: true,
      title: "AXIOM — Book 3: The Sanctuary Protocol",
      kind: "pdf",
      content: "Ethical frameworks and protocol guidelines for autonomous agent networks.",
      selected: true,
      category: "Protocols",
      updatedAt: Date.now(),
    },
    {
      id: "seed-source-axiom-story-dashboard",
      sample: true,
      title: "AXIOM — Story Dashboard & Legacy Source",
      kind: "markdown",
      content: "Consolidated project overview, milestones, and architectural notes.",
      selected: true,
      category: "Notes",
      updatedAt: Date.now(),
    },
  ];
}

export function defaultColumns(): WorkspaceColumn[] {
  return [
    {
      id: newId(),
      title: "Notes & Concepts",
      width: 420,
      blocks: [
        createBlock("h1", { text: "Chapter Overview" }),
        createBlock("text", {
          text: "Welcome to your multi-column Student Notebook. Each column is an independent vertical document.",
        }),
        createBlock("todo", { text: "Review lecture slides" }),
        createBlock("todo", { text: "Complete practice problem set" }),
      ],
    },
    {
      id: newId(),
      title: "Examples & References",
      width: 420,
      blocks: [
        createBlock("h2", { text: "Key Equations" }),
        createBlock("equation"),
        createBlock("h2", { text: "Summary Chart" }),
        createBlock("chart"),
      ],
    },
  ];
}

export function normalizePageLayout(page: Page): PageLayoutSettings {
  if (page.layout && Array.isArray(page.layout.columns) && page.layout.columns.length > 0) {
    return {
      columns: page.layout.columns.map((col) => ({
        ...col,
        width: col.width || 380,
        blocks:
          Array.isArray(col.blocks) && col.blocks.length > 0 ? col.blocks : [createBlock("text")],
      })),
    };
  }
  if (Array.isArray(page.blocks) && page.blocks.length > 0) {
    const mid = Math.ceil(page.blocks.length / 2);
    const leftBlocks = page.blocks.slice(0, mid);
    const rightBlocks = page.blocks.slice(mid);
    return {
      columns: [
        {
          id: newId(),
          title: "Main Document",
          width: 420,
          blocks: leftBlocks.length > 0 ? leftBlocks : [createBlock("text")],
        },
        {
          id: newId(),
          title: "Reference & Notes",
          width: 420,
          blocks: rightBlocks.length > 0 ? rightBlocks : [createBlock("text")],
        },
      ],
    };
  }
  return { columns: defaultColumns() };
}

export function defaultArtifacts(): StudioArtifact[] {
  return [
    {
      id: "seed-artifact-audio-axiom",
      sample: true,
      title: "Audio Overview Podcast — AXIOM Core",
      kind: "audio",
      sourceCount: 3,
      createdAt: Date.now() - 3600000,
      status: "Ready",
      content:
        "Deep-dive discussion between expert hosts analyzing the core themes and principles of AXIOM books.",
    },
    {
      id: "seed-artifact-slides-sanctuary",
      sample: true,
      title: "Slide Deck Summary — Sanctuary Protocol",
      kind: "slides",
      sourceCount: 2,
      createdAt: Date.now() - 7200000,
      status: "Ready",
      content:
        "Slide 1: Introduction to Sanctuary Protocols.\nSlide 2: Autonomous Agent Security.\nSlide 3: Key Takeaways.",
    },
    {
      id: "seed-artifact-mindmap-kinetic",
      sample: true,
      title: "Mind Map — Kinetic Energy Propagation",
      kind: "mindmap",
      sourceCount: 4,
      createdAt: Date.now() - 14400000,
      status: "Ready",
      content:
        "Central Node: Kinetic Energy\n- Branch A: Velocity Vectors\n- Branch B: Resonance Circuits\n- Branch C: Mass Acceleration",
    },
  ];
}

export function normalizeSources(page: Page): SourceItem[] {
  if (Array.isArray(page.sources)) {
    return page.sources;
  }
  return defaultSources();
}

export function normalizeArtifacts(page: Page): StudioArtifact[] {
  if (Array.isArray(page.artifacts)) {
    return page.artifacts;
  }
  return defaultArtifacts();
}

export function normalizeWhiteboard(page: Page): WhiteboardData {
  if (page.whiteboard && Array.isArray(page.whiteboard.elements)) {
    return {
      elements: page.whiteboard.elements,
      showInNotebook: page.whiteboard.showInNotebook ?? true,
    };
  }
  return createEmptyWhiteboard();
}

export function normalizeHighlights(page: Page): SavedHighlight[] {
  if (Array.isArray(page.highlights)) {
    return page.highlights;
  }
  return [];
}

export function countAllBlocks(columns: WorkspaceColumn[]): number {
  let total = 0;
  for (const c of columns) {
    total += c.blocks.length;
  }
  return total;
}

export function ago(t: number) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}

export function todayISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function makeDebouncer(ms: number) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return (key: string, fn: () => void) => {
    const t = timers.get(key);
    if (t) clearTimeout(t);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        fn();
      }, ms),
    );
  };
}
