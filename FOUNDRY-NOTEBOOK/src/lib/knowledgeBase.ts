import { newId } from "@/lib/blocks";
import { buildMinimalDocxBlob, buildMinimalPdfBlob, putKbBinary } from "@/lib/kbBinaryStore";

import { markSampleItems, SAMPLE_KB_FILE_IDS, SAMPLE_KB_FOLDER_IDS } from "./sampleContent";

export type KBFolder = {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
  sample?: boolean | undefined;
};

export type KBFileKind = "pdf" | "docx" | "doc" | "markdown" | "text" | "image" | "other";

export type KBFile = {
  id: string;
  name: string;
  kind: KBFileKind;
  ext: string;
  mimeType: string;
  sizeBytes: number;
  sizeLabel: string;
  folderId: string;
  tags: string[];
  addedBy: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  lastPdfPage?: number;
  textContent?: string;
  editedTextContent?: string;
  hasBinary?: boolean;
  sample?: boolean | undefined;
};

export type KBState = {
  folders: KBFolder[];
  files: KBFile[];
  activeFolderId: string;
  selectedFileId: string | null;
  openFileIds: string[];
  activeViewerFileId: string | null;
  viewerOpen: boolean;
  viewerWidth: number;
  viewerMaximized: boolean;
  sidebarWidth: number;
  expandedFolderIds: string[];
  sidebarTab: "folders" | "tags";
  libraryViewMode: "grid" | "list";
  recentlyOpenedIds: string[];
};

export const KB_ROOT_ID = "kb-root";
export const KB_STORE_KEY = "student-notebook-kb-v1";

export function formatKbSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function detectKbFileKind(name: string, mimeType = ""): KBFileKind {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf" || mimeType === "application/pdf") return "pdf";
  if (ext === "docx" || mimeType.includes("wordprocessingml")) return "docx";
  if (ext === "doc" || mimeType === "application/msword") return "doc";
  if (ext === "md" || ext === "markdown" || mimeType === "text/markdown") return "markdown";
  if (ext === "txt" || ext === "text" || mimeType === "text/plain") return "text";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext) || mimeType.startsWith("image/")) {
    return "image";
  }
  return "other";
}

export function getKbExt(name: string): string {
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop()!.toUpperCase() : "FILE";
}

export function isDescendantFolder(
  folders: KBFolder[],
  candidateChildId: string,
  targetParentId: string,
): boolean {
  if (candidateChildId === targetParentId) return true;
  let cursor = folders.find((f) => f.id === candidateChildId);
  while (cursor && cursor.parentId) {
    if (cursor.parentId === targetParentId) return true;
    cursor = folders.find((f) => f.id === cursor!.parentId);
  }
  return false;
}

export function getFolderBreadcrumbs(folders: KBFolder[], folderId: string): KBFolder[] {
  const path: KBFolder[] = [];
  let cursor = folders.find((f) => f.id === folderId) ?? folders.find((f) => f.id === KB_ROOT_ID);
  const guard = new Set<string>();
  while (cursor && !guard.has(cursor.id)) {
    guard.add(cursor.id);
    path.unshift(cursor);
    cursor = cursor.parentId ? folders.find((f) => f.id === cursor!.parentId) : undefined;
  }
  return path;
}

export function getDirectFolderCounts(
  folders: KBFolder[],
  files: KBFile[],
  folderId: string,
): { filesCount: number; subfoldersCount: number } {
  const filesCount = files.filter((f) => f.folderId === folderId).length;
  const subfoldersCount = folders.filter((f) => f.parentId === folderId).length;
  return { filesCount, subfoldersCount };
}

/** Example Knowledge Base content, labelled as sample. */
export function createSeedKbState(): KBState {
  const seed = buildSeedKbState();
  return {
    ...seed,
    folders: markSampleItems(seed.folders, SAMPLE_KB_FOLDER_IDS).items,
    files: markSampleItems(seed.files, SAMPLE_KB_FILE_IDS).items,
  };
}

function buildSeedKbState(): KBState {
  const now = Date.now();
  const folders: KBFolder[] = [
    { id: KB_ROOT_ID, name: "Knowledge Base", parentId: null, createdAt: now, updatedAt: now },
    {
      id: "kb-courses",
      name: "Course Notes",
      parentId: KB_ROOT_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-physics",
      name: "Physics & Mechanics",
      parentId: "kb-courses",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-research",
      name: "Research Papers",
      parentId: KB_ROOT_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-career",
      name: "Career Launch",
      parentId: KB_ROOT_ID,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-assets",
      name: "Reference Diagrams",
      parentId: KB_ROOT_ID,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const mdOverview = `# Orbital Mechanics & Study Reference

## Core Equations

- **Vis-viva equation**: \`v^2 = GM (2/r - 1/a)\`
- **Angular momentum**: \`h = r x v\` (conserved in central-force motion)
- **Escape velocity**: \`v_esc = sqrt(2GM / r)\`

## Key Takeaways

1. Specific orbital energy depends strictly on the semi-major axis \`a\`.
2. Hohmann transfer orbits minimize delta-v between coplanar circular orbits.
3. Resonance circuits stabilize feedback gains across multi-stage trajectories.

> Tip: Edit this Markdown note directly in the split viewer, toggle Rendered preview, or drag it from the file tree into a notebook column.`;

  const txtNotes = `AXIOM Reading Log — Session Notes
==================================

- Book 1: Sin Armageddon — Focus on kinetic propagation derivations (Chapter 3 & 4).
- Book 2: The Man We Left Behind — Orbital resonance transfer case study.
- Book 3: The Sanctuary Protocol — Ethical constraints and verification checkpoints.

Follow-up checklist:
[ ] Cross-check delta-v calculations in Column 2
[ ] Export clean Markdown study brief`;

  const docxParagraphs = [
    "Career Launch — Technical Interview Prep",
    "1. System Design Framework: Clarify constraints, throughput targets, storage model, and failure modes before drawing components.",
    "2. Behavioral Stories (STAR): Quantify baseline, bottleneck, engineering trade-off, and measurable outcome.",
    "3. Portfolio Checklist: Include live interactive artifacts, concise architecture notes, and performance benchmarks.",
  ];

  const files: KBFile[] = [
    {
      id: "kb-file-orbital-pdf",
      name: "Orbital_Mechanics_Lecture_Notes.pdf",
      kind: "pdf",
      ext: "PDF",
      mimeType: "application/pdf",
      sizeBytes: 18432,
      sizeLabel: "18 KB",
      folderId: "kb-physics",
      tags: ["Physics", "Lecture"],
      addedBy: "You",
      createdAt: now - 86400000 * 3,
      updatedAt: now - 86400000 * 2,
      lastPdfPage: 1,
      textContent:
        "Orbital Mechanics & Central Force Motion. Vis-viva equation, Kepler's laws, Hohmann transfers, and specific orbital energy.",
      hasBinary: true,
    },
    {
      id: "kb-file-axiom-pdf",
      name: "AXIOM_Sanctuary_Protocol_Brief.pdf",
      kind: "pdf",
      ext: "PDF",
      mimeType: "application/pdf",
      sizeBytes: 14200,
      sizeLabel: "14 KB",
      folderId: "kb-research",
      tags: ["Protocols", "Research"],
      addedBy: "You",
      createdAt: now - 86400000 * 4,
      updatedAt: now - 86400000,
      lastPdfPage: 1,
      textContent:
        "AXIOM Book 3: The Sanctuary Protocol. Autonomous verification rules, source provenance, and review checkpoints.",
      hasBinary: true,
    },
    {
      id: "kb-file-study-md",
      name: "Orbital_Study_Guide.md",
      kind: "markdown",
      ext: "MD",
      mimeType: "text/markdown",
      sizeBytes: new Blob([mdOverview]).size,
      sizeLabel: formatKbSize(new Blob([mdOverview]).size),
      folderId: "kb-physics",
      tags: ["Study Guide", "Physics"],
      addedBy: "You",
      createdAt: now - 86400000 * 2,
      updatedAt: now - 3600000 * 5,
      textContent: mdOverview,
    },
    {
      id: "kb-file-interview-docx",
      name: "Interview_Prep_Playbook.docx",
      kind: "docx",
      ext: "DOCX",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: 6144,
      sizeLabel: "6 KB",
      folderId: "kb-career",
      tags: ["Career", "Interview"],
      addedBy: "You",
      createdAt: now - 86400000 * 5,
      updatedAt: now - 86400000,
      textContent: docxParagraphs.join("\n"),
      hasBinary: true,
    },
    {
      id: "kb-file-reading-txt",
      name: "AXIOM_Reading_Log.txt",
      kind: "text",
      ext: "TXT",
      mimeType: "text/plain",
      sizeBytes: new Blob([txtNotes]).size,
      sizeLabel: formatKbSize(new Blob([txtNotes]).size),
      folderId: "kb-courses",
      tags: ["Notes", "AXIOM"],
      addedBy: "You",
      createdAt: now - 86400000 * 6,
      updatedAt: now - 3600000 * 12,
      textContent: txtNotes,
    },
    {
      id: "kb-file-diagram-svg",
      name: "System_Architecture_Schematic.svg",
      kind: "image",
      ext: "SVG",
      mimeType: "image/svg+xml",
      sizeBytes: 1240,
      sizeLabel: "2 KB",
      folderId: "kb-assets",
      tags: ["Diagram", "Architecture"],
      addedBy: "You",
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000,
      hasBinary: true,
    },
  ];

  return {
    folders,
    files,
    activeFolderId: KB_ROOT_ID,
    selectedFileId: null,
    openFileIds: [],
    activeViewerFileId: null,
    viewerOpen: false,
    viewerWidth: 520,
    viewerMaximized: false,
    sidebarWidth: 268,
    expandedFolderIds: [KB_ROOT_ID, "kb-courses", "kb-physics", "kb-research", "kb-career"],
    sidebarTab: "folders",
    libraryViewMode: "grid",
    recentlyOpenedIds: [],
  };
}

let seededBinariesDone = false;

/**
 * Ensures seeded binary files (PDFs, DOCX, SVG diagram) exist in IndexedDB so
 * clicking them immediately renders real documents in the AXISTRATUM viewer.
 */
export async function ensureSeedBinaries(files: KBFile[]): Promise<void> {
  if (seededBinariesDone || typeof window === "undefined") return;
  seededBinariesDone = true;

  const { getKbBinary } = await import("@/lib/kbBinaryStore");

  const orbitalPdf = files.find((f) => f.id === "kb-file-orbital-pdf");
  if (orbitalPdf && !(await getKbBinary(orbitalPdf.id))) {
    const blob = buildMinimalPdfBlob("Orbital Mechanics Lecture Notes", [
      {
        heading: "1. Central-Force Motion & Orbital Energy",
        lines: [
          "Specific mechanical energy epsilon = v^2 / 2 - mu / r = -mu / (2a).",
          "Angular momentum vector h = r x v remains constant in magnitude and direction.",
          "Kepler's Third Law links orbital period T^2 = (4 * pi^2 / mu) * a^3.",
          "Searchable keyword: Hohmann transfer efficiency and resonance stability.",
        ],
        linkUrl: "https://en.wikipedia.org/wiki/Orbital_mechanics",
        linkLabel: "Reference: Orbital mechanics overview (external link)",
      },
      {
        heading: "2. Hohmann Transfer Orbit Derivation",
        lines: [
          "To move between circular coplanar radii r1 and r2, apply two tangential impulses:",
          "Delta-v1 raises apoapsis from r1 to r2 using transfer semi-major axis a_t = (r1 + r2) / 2.",
          "Delta-v2 circularizes velocity at apoapsis r2 to match v_c2 = sqrt(mu / r2).",
          "Total delta-v = Delta-v1 + Delta-v2 minimizes fuel for most transfers below r2/r1 = 11.94.",
        ],
      },
    ]);
    await putKbBinary(orbitalPdf.id, blob);
  }

  const axiomPdf = files.find((f) => f.id === "kb-file-axiom-pdf");
  if (axiomPdf && !(await getKbBinary(axiomPdf.id))) {
    const blob = buildMinimalPdfBlob("AXIOM Sanctuary Protocol Brief", [
      {
        heading: "AXIOM — Book 3: The Sanctuary Protocol",
        lines: [
          "Abstract: Autonomous agent networks require verifiable source provenance.",
          "Every synthesized claim maps back to a stable document identifier and page anchor.",
          "Human review checkpoints preserve original artifacts alongside working annotations.",
        ],
        linkUrl: "https://example.org/sanctuary-protocol",
        linkLabel: "Protocol specification reference",
      },
      {
        heading: "Verification & Source Integrity",
        lines: [
          "1. Immutable source blobs remain separated from derived summaries.",
          "2. Exporting edited notes creates a new copy without altering source records.",
        ],
      },
    ]);
    await putKbBinary(axiomPdf.id, blob);
  }

  const interviewDocx = files.find((f) => f.id === "kb-file-interview-docx");
  if (interviewDocx && !(await getKbBinary(interviewDocx.id))) {
    const blob = buildMinimalDocxBlob([
      "Career Launch — Technical Interview Prep",
      "1. System Design Framework: Clarify constraints, throughput targets, storage model, and failure modes before drawing components.",
      "2. Behavioral Stories (STAR): Quantify baseline, bottleneck, engineering trade-off, and measurable outcome.",
      "3. Portfolio Checklist: Include live interactive artifacts, concise architecture notes, and performance benchmarks.",
    ]);
    await putKbBinary(interviewDocx.id, blob);
  }

  const diagramSvg = files.find((f) => f.id === "kb-file-diagram-svg");
  if (diagramSvg && !(await getKbBinary(diagramSvg.id))) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 360" width="720" height="360">
  <rect width="720" height="360" fill="#18191d"/>
  <g stroke="#3a3d46" stroke-width="1">
    <line x1="0" y1="90" x2="720" y2="90"/><line x1="0" y1="180" x2="720" y2="180"/><line x1="0" y1="270" x2="720" y2="270"/>
    <line x1="180" y1="0" x2="180" y2="360"/><line x1="360" y1="0" x2="360" y2="360"/><line x1="540" y1="0" x2="540" y2="360"/>
  </g>
  <rect x="60" y="130" width="160" height="84" rx="10" fill="#23262e" stroke="#6293d6" stroke-width="2"/>
  <text x="140" y="166" fill="#eef1f6" font-family="sans-serif" font-size="14" font-weight="600" text-anchor="middle">Knowledge Base</text>
  <text x="140" y="188" fill="#9ca3af" font-family="sans-serif" font-size="11" text-anchor="middle">Folders · Tags · Blobs</text>
  <rect x="280" y="130" width="160" height="84" rx="10" fill="#23262e" stroke="#6293d6" stroke-width="2"/>
  <text x="360" y="166" fill="#eef1f6" font-family="sans-serif" font-size="14" font-weight="600" text-anchor="middle">Notebook Columns</text>
  <text x="360" y="188" fill="#9ca3af" font-family="sans-serif" font-size="11" text-anchor="middle">References · Blocks</text>
  <rect x="500" y="130" width="160" height="84" rx="10" fill="#23262e" stroke="#6293d6" stroke-width="2"/>
  <text x="580" y="166" fill="#eef1f6" font-family="sans-serif" font-size="14" font-weight="600" text-anchor="middle">Document Viewer</text>
  <text x="580" y="188" fill="#9ca3af" font-family="sans-serif" font-size="11" text-anchor="middle">PDF · MD · DOCX · IMG</text>
  <line x1="220" y1="172" x2="278" y2="172" stroke="#6293d6" stroke-width="2"/>
  <line x1="440" y1="172" x2="498" y2="172" stroke="#6293d6" stroke-width="2"/>
</svg>`;
    await putKbBinary(diagramSvg.id, new Blob([svg], { type: "image/svg+xml" }));
  }
}

export function loadKbState(): KBState {
  if (typeof window === "undefined") return createSeedKbState();
  const raw = localStorage.getItem(KB_STORE_KEY);
  if (!raw) return createSeedKbState();
  try {
    const parsed = JSON.parse(raw) as Partial<KBState>;
    const seed = createSeedKbState();
    return {
      // Stored items are labelled by stable ID only. Their content and any student edits are unchanged.
      folders: markSampleItems(
        Array.isArray(parsed.folders) && parsed.folders.length ? parsed.folders : seed.folders,
        SAMPLE_KB_FOLDER_IDS,
      ).items,
      files: markSampleItems(
        Array.isArray(parsed.files) ? parsed.files : seed.files,
        SAMPLE_KB_FILE_IDS,
      ).items,
      activeFolderId: parsed.activeFolderId || KB_ROOT_ID,
      selectedFileId: parsed.selectedFileId ?? null,
      openFileIds: Array.isArray(parsed.openFileIds) ? parsed.openFileIds : [],
      activeViewerFileId: parsed.activeViewerFileId ?? null,
      viewerOpen: Boolean(parsed.viewerOpen),
      viewerWidth: typeof parsed.viewerWidth === "number" ? parsed.viewerWidth : 520,
      viewerMaximized: Boolean(parsed.viewerMaximized),
      sidebarWidth: typeof parsed.sidebarWidth === "number" ? parsed.sidebarWidth : 268,
      expandedFolderIds: Array.isArray(parsed.expandedFolderIds)
        ? parsed.expandedFolderIds
        : seed.expandedFolderIds,
      sidebarTab: parsed.sidebarTab === "tags" ? "tags" : "folders",
      libraryViewMode: parsed.libraryViewMode === "list" ? "list" : "grid",
      recentlyOpenedIds: Array.isArray(parsed.recentlyOpenedIds) ? parsed.recentlyOpenedIds : [],
    };
  } catch {
    return createSeedKbState();
  }
}

export function saveKbState(state: KBState): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(KB_STORE_KEY, JSON.stringify(state));
}

export function createKbFolder(name: string, parentId: string): KBFolder {
  const now = Date.now();
  return {
    id: `folder-${newId()}`,
    name: name.trim() || "Untitled folder",
    parentId,
    createdAt: now,
    updatedAt: now,
  };
}
