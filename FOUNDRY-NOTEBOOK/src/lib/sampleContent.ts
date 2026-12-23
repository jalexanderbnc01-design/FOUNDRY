/**
 * Sample (example) content in the Student Notebook.
 *
 * Built-in example pages, sources, artifacts and Knowledge Base items carry a stable
 * ID. Labelling and migration match these IDs only, never titles, so a page the
 * student created with the same title is never labelled as sample.
 */

export const SAMPLE_BADGE_LABEL = "Sample";
export const SAMPLE_TOOLTIP = "Example content — not part of your student records";

export const SAMPLE_PAGE_ID = {
  gettingStarted: "seed-page-getting-started",
  careerLaunch: "seed-page-career-launch",
  jobTracker: "seed-page-job-tracker",
} as const;

export const SAMPLE_PAGE_IDS: readonly string[] = [
  SAMPLE_PAGE_ID.gettingStarted,
  SAMPLE_PAGE_ID.careerLaunch,
  SAMPLE_PAGE_ID.jobTracker,
];

export const SAMPLE_SOURCE_IDS: readonly string[] = [
  "seed-source-axiom-book-1",
  "seed-source-axiom-book-2",
  "seed-source-axiom-book-3",
  "seed-source-axiom-story-dashboard",
];

export const SAMPLE_ARTIFACT_IDS: readonly string[] = [
  "seed-artifact-audio-axiom",
  "seed-artifact-slides-sanctuary",
  "seed-artifact-mindmap-kinetic",
];

export const SAMPLE_KB_FOLDER_IDS: readonly string[] = [
  "kb-courses",
  "kb-physics",
  "kb-research",
  "kb-career",
  "kb-assets",
];

export const SAMPLE_KB_FILE_IDS: readonly string[] = [
  "kb-file-orbital-pdf",
  "kb-file-axiom-pdf",
  "kb-file-study-md",
  "kb-file-interview-docx",
  "kb-file-reading-txt",
  "kb-file-diagram-svg",
];

/**
 * Marks items whose stable ID is in `canonicalIds` as sample. Only the flag changes:
 * content, order and every other field are kept. Returns the same array instance when
 * nothing changed, so running it again is a no-op (idempotent).
 */
export function markSampleItems<T extends { id: string; sample?: boolean | undefined }>(
  items: readonly T[],
  canonicalIds: readonly string[],
): { items: T[]; changed: boolean } {
  let changed = false;
  const out = items.map((item) => {
    if (item.sample === true || !canonicalIds.includes(item.id)) return item;
    changed = true;
    return { ...item, sample: true };
  });
  return { items: changed ? out : [...items], changed };
}

/** Fields that describe identity, timestamps or UI state rather than content. Ignored when comparing with an original seed. */
const NON_CONTENT_KEYS = new Set(["id", "sample", "sampleSeedId", "selected", "updated", "updatedAt", "createdAt"]);

function contentOnly(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(contentOnly);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (NON_CONTENT_KEYS.has(key)) continue;
      out[key] = contentOnly(record[key]);
    }
    return out;
  }
  return value;
}

/** A stable string for the content of an item. Two items with the same content give the same string. */
export function contentFingerprint(value: unknown): string {
  return JSON.stringify(contentOnly(value));
}

/** An original seed: its stable canonical ID and the fingerprint of its unedited content. */
export interface LegacySeed {
  canonicalId: string;
  fingerprint: string;
}

/**
 * Finds stored items whose content is exactly one original seed. Used for stores written before stable seed IDs existed.
 * Conservative: a seed matches only when exactly one item carries its fingerprint, so a copy the student made, or two seeds
 * with the same content, leaves the seed unmatched. Titles are never compared on their own.
 */
export function findUnambiguousSeedMatches<T>(
  items: readonly T[],
  seeds: readonly LegacySeed[],
  fingerprint: (item: T) => string,
): Array<{ index: number; canonicalId: string }> {
  const itemPrints = items.map(fingerprint);
  const matches: Array<{ index: number; canonicalId: string }> = [];
  for (const seed of seeds) {
    if (seeds.filter((other) => other.fingerprint === seed.fingerprint).length !== 1) continue;
    const hits = itemPrints.flatMap((print, index) => (print === seed.fingerprint ? [index] : []));
    const only = hits[0];
    if (hits.length === 1 && only !== undefined) matches.push({ index: only, canonicalId: seed.canonicalId });
  }
  return matches;
}

const DELETED_PAGES_KEY = "foundry-notebook:deleted-sample-pages-v1";

/** Sample pages the student deleted. They are never recreated. */
export function readDeletedSamplePageIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DELETED_PAGES_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function recordDeletedSamplePage(id: string): void {
  if (typeof window === "undefined" || !SAMPLE_PAGE_IDS.includes(id)) return;
  const current = readDeletedSamplePageIds();
  if (current.includes(id)) return;
  try {
    localStorage.setItem(DELETED_PAGES_KEY, JSON.stringify([...current, id]));
  } catch {
    /* storage unavailable: the page is still removed for this session */
  }
}
