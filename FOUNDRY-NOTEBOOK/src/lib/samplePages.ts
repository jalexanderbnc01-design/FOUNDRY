import {
  createBlock,
  defaultArtifacts,
  defaultColumns,
  defaultSources,
  newId,
  normalizeArtifacts,
  normalizeHighlights,
  normalizePageLayout,
  normalizeSources,
  normalizeWhiteboard,
  type Page,
} from "./blocks";
import { createEmptyWhiteboard } from "./whiteboard";
import {
  SAMPLE_ARTIFACT_IDS,
  SAMPLE_PAGE_ID,
  SAMPLE_PAGE_IDS,
  SAMPLE_SOURCE_IDS,
  contentFingerprint,
  findUnambiguousSeedMatches,
  markSampleItems,
  readDeletedSamplePageIds,
  type LegacySeed,
} from "./sampleContent";

/** Built-in example pages, built fresh each time so every seeded page is independent. */
export const buildSeedPages = (): Page[] => [
  {
    id: SAMPLE_PAGE_ID.gettingStarted,
    title: "Getting started",
    icon: "📘",
    updated: Date.now(),
    layout: {
      columns: defaultColumns(),
    },
  },
  {
    id: SAMPLE_PAGE_ID.careerLaunch,
    title: "Career launch system",
    icon: "🚀",
    updated: Date.now(),
    layout: {
      columns: [
        {
          id: newId(),
          title: "Career Strategy",
          width: 420,
          blocks: [
            createBlock("h1", { text: "Target Roles & Goals" }),
            createBlock("todo", { text: "Update resume with latest impact metrics" }),
            createBlock("todo", { text: "Draft portfolio case study" }),
          ],
        },
        {
          id: newId(),
          title: "Pipeline & Tracker",
          width: 420,
          blocks: [createBlock("h2", { text: "Application Metrics" }), createBlock("chart")],
        },
      ],
    },
  },
  {
    id: SAMPLE_PAGE_ID.jobTracker,
    title: "Job tracker",
    icon: "📋",
    updated: Date.now(),
    layout: {
      columns: [
        {
          id: newId(),
          title: "Active Applications",
          width: 440,
          blocks: [createBlock("h1", { text: "Company Pipeline" }), createBlock("table")],
        },
      ],
    },
  },
];

/** Example pages with the sample flag set and any page the student deleted left out. */
export function createSamplePages(deletedSampleIds: readonly string[] = []): Page[] {
  return buildSeedPages()
    .filter((page) => !deletedSampleIds.includes(page.id))
    .map((page) => ({ ...page, sample: true }));
}

/** A new, empty page the student owns. Used when nothing else is left to show. */
export function makeBlankPage(): Page {
  return {
    id: newId(),
    title: "",
    icon: "📄",
    updated: Date.now(),
    workspaceMode: "notebook",
    whiteboard: createEmptyWhiteboard(),
    layout: {
      columns: [
        {
          id: newId(),
          title: "Column 1",
          width: 420,
          blocks: [createBlock("text")],
        },
      ],
    },
  };
}

/** The example content of a page: title, icon and layout. Sources, artifacts and sample flags are not part of it. */
const pageContent = (page: Page) => ({ title: page.title, icon: page.icon, layout: page.layout });

const legacyPageSeeds = (): LegacySeed[] =>
  buildSeedPages().map((page) => ({
    canonicalId: page.id,
    fingerprint: contentFingerprint(pageContent(page)),
  }));

const legacySourceSeeds = (): LegacySeed[] =>
  defaultSources().map((source) => ({ canonicalId: source.id, fingerprint: contentFingerprint(source) }));

const legacyArtifactSeeds = (): LegacySeed[] =>
  defaultArtifacts().map((artifact) => ({
    canonicalId: artifact.id,
    fingerprint: contentFingerprint(artifact),
  }));

/**
 * Labels items (sources or artifacts within one page) whose content is exactly an original seed.
 * The item keeps its own ID and content; only `sample` is set. Returns the same array when nothing changed.
 */
function labelLegacyItems<T extends { id: string; sample?: boolean | undefined }>(
  items: T[],
  seeds: readonly LegacySeed[],
): { items: T[]; changed: boolean } {
  const out = [...items];
  let changed = false;
  for (const match of findUnambiguousSeedMatches(items, seeds, (item) => contentFingerprint(item))) {
    const item = out[match.index];
    if (!item || item.sample === true) continue;
    out[match.index] = { ...item, sample: true };
    changed = true;
  }
  return changed ? { items: out, changed } : { items, changed };
}

/** Labels one page's sources and artifacts: canonical IDs first, then unambiguous content matches. */
function labelPageItems(page: Page): Page {
  let next = page;
  if (page.sources) {
    const canonical = markSampleItems(page.sources, SAMPLE_SOURCE_IDS);
    const legacy = labelLegacyItems(canonical.items, legacySourceSeeds());
    if (canonical.changed || legacy.changed) next = { ...next, sources: legacy.items };
  }
  if (page.artifacts) {
    const canonical = markSampleItems(page.artifacts, SAMPLE_ARTIFACT_IDS);
    const legacy = labelLegacyItems(canonical.items, legacyArtifactSeeds());
    if (canonical.changed || legacy.changed) next = { ...next, artifacts: legacy.items };
  }
  return next;
}

/**
 * Labels stored pages that are example content. Titles are never used on their own.
 * - A page whose ID is a canonical seed ID is labelled.
 * - A page from a store written before stable IDs is labelled only when its content is exactly one unedited
 *   original seed and no other page has that content. Its own ID and content are kept, and `sampleSeedId` records
 *   which example it is, so deleting it still prevents the example from coming back.
 * Content, layout and student edits are kept; only the sample markers can change.
 * Idempotent: a labelled page is returned unchanged.
 */
export function markSamplePages(pages: readonly Page[]): { pages: Page[]; changed: boolean } {
  const canonical = pages.map((page) =>
    page.sample !== true && SAMPLE_PAGE_IDS.includes(page.id) ? { ...page, sample: true } : page,
  );
  const labelled = [...canonical];
  for (const match of findUnambiguousSeedMatches(canonical, legacyPageSeeds(), (page) =>
    contentFingerprint(pageContent(page)),
  )) {
    const page = labelled[match.index];
    if (!page || page.sample === true || SAMPLE_PAGE_IDS.includes(page.id)) continue;
    labelled[match.index] = { ...page, sample: true, sampleSeedId: match.canonicalId };
  }
  const out = labelled.map(labelPageItems);
  const changed = out.some((page, index) => page !== pages[index]);
  return { pages: changed ? out : [...pages], changed };
}

/**
 * Resolves the Notebook page list at startup.
 * - Stored pages are kept as they are, then labelled where their content or IDs match an original example.
 * - With no usable store, the example pages are shown except any the student deleted.
 * - If nothing is left, a blank page the student owns is created. A deleted example page is never recreated.
 */
export function resolveStoredPages(raw: string | null, deletedSampleIds: readonly string[]): Page[] {
  let stored: Page[] | null = null;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) stored = parsed as Page[];
    } catch {
      stored = null;
    }
  }
  const base: Page[] = stored
    ? stored.map((p) => ({
        ...p,
        layout: normalizePageLayout(p),
        sources: normalizeSources(p),
        artifacts: normalizeArtifacts(p),
        highlights: normalizeHighlights(p),
        whiteboard: normalizeWhiteboard(p),
        workspaceMode: p.workspaceMode ?? "notebook",
      }))
    : createSamplePages(deletedSampleIds);
  return markSamplePages(base.length ? base : [makeBlankPage()]).pages;
}

export { readDeletedSamplePageIds };
