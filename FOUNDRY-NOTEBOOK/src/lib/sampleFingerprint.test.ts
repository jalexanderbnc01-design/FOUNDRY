import { describe, expect, it } from "vitest";
import { defaultArtifacts, defaultSources, newId, type Page } from "./blocks";
import { buildSeedPages, markSamplePages, resolveStoredPages } from "./samplePages";
import { contentFingerprint, findUnambiguousSeedMatches } from "./sampleContent";

/**
 * A copy as an older build would have stored it: every ID is random and the sample markers are absent.
 * Only identifiers change, so the content is exactly the original seed's.
 */
function legacyCopy<T>(value: T): T {
  const remap = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(remap);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(v)) {
        if (key === "sample" || key === "sampleSeedId") continue;
        out[key] = key === "id" ? newId() : remap(val);
      }
      return out;
    }
    return v;
  };
  return remap(value) as T;
}

const seedByTitle = (title: string): Page => {
  const found = buildSeedPages().find((p) => p.title === title);
  if (!found) throw new Error(`no seed titled ${title}`);
  return found;
};

describe("legacy example pages from stores without stable IDs", () => {
  it("labels an unedited legacy copy of each example and keeps its own ID and content", () => {
    const stored = buildSeedPages().map((page) => legacyCopy(page));
    const { pages } = markSamplePages(stored);
    for (const page of pages) {
      const original = stored.find((p) => p.id === page.id);
      expect(original).toBeDefined();
      expect(page.sample).toBe(true);
      expect(page.sampleSeedId).toBeDefined();
      expect(contentFingerprint(page)).toBe(contentFingerprint(original));
    }
    expect(pages.map((p) => p.sampleSeedId).sort()).toEqual(buildSeedPages().map((p) => p.id).sort());
  });

  it("does not label a legacy example whose content the student edited", () => {
    const stored = buildSeedPages().map((page) => legacyCopy(page));
    const jobTracker = stored.find((p) => p.title === "Job tracker");
    const firstBlock = jobTracker?.layout?.columns[0]?.blocks[0];
    if (!firstBlock) throw new Error("fixture missing");
    firstBlock.text = "Company Pipeline — my notes";
    const { pages } = markSamplePages(stored);
    expect(pages.find((p) => p.title === "Job tracker")?.sample).toBeUndefined();
    expect(pages.find((p) => p.title === "Getting started")?.sample).toBe(true);
  });

  it("does not label a page that only shares an example's title", () => {
    const sameTitleOwnContent: Page = {
      id: newId(),
      title: "Job tracker",
      icon: "📋",
      updated: Date.now(),
      layout: { columns: [{ id: newId(), title: "Mine", width: 400, blocks: [] }] },
    };
    const { pages } = markSamplePages([sameTitleOwnContent]);
    expect(pages[0]?.sample).toBeUndefined();
    expect(pages[0]?.sampleSeedId).toBeUndefined();
  });

  it("leaves an example unlabelled when two stored pages have the same content", () => {
    const seed = seedByTitle("Job tracker");
    const stored = [legacyCopy(seed), legacyCopy(seed)];
    const { pages } = markSamplePages(stored);
    expect(pages.every((p) => p.sample === undefined)).toBe(true);
  });

  it("is idempotent: a second pass changes nothing", () => {
    const stored = buildSeedPages().map((page) => legacyCopy(page));
    const first = markSamplePages(stored);
    expect(first.changed).toBe(true);
    const second = markSamplePages(first.pages);
    expect(second.changed).toBe(false);
    expect(second.pages).toEqual(first.pages);
  });

  it("keeps a student's content untouched when labelling", () => {
    const stored = buildSeedPages().map((page) => legacyCopy(page));
    const before = JSON.stringify(stored.map((p) => ({ ...p, sample: undefined })));
    const { pages } = markSamplePages(stored);
    const after = JSON.stringify(pages.map((p) => ({ ...p, sample: undefined, sampleSeedId: undefined })));
    expect(after).toBe(before);
  });

  it("labels legacy sources and artifacts inside a page, and leaves duplicated copies alone", () => {
    const page: Page = {
      ...legacyCopy(seedByTitle("Getting started")),
      sources: legacyCopy(defaultSources()),
      artifacts: legacyCopy(defaultArtifacts()),
    };
    const labelled = markSamplePages([page]).pages[0];
    expect(labelled?.sources?.every((s) => s.sample === true)).toBe(true);
    expect(labelled?.artifacts?.every((a) => a.sample === true)).toBe(true);

    const first = defaultSources()[0];
    if (!first || !labelled?.sources) throw new Error("fixture missing");
    const duplicated: Page = {
      ...page,
      sources: [legacyCopy(first), legacyCopy(first)],
    };
    const dup = markSamplePages([duplicated]).pages[0];
    expect(dup?.sources?.every((s) => s.sample === undefined)).toBe(true);
  });

  it("resolves a stored legacy store at startup with the same labelling", () => {
    const raw = JSON.stringify(buildSeedPages().map((page) => legacyCopy(page)));
    const pages = resolveStoredPages(raw, []);
    expect(pages.filter((p) => p.sample === true)).toHaveLength(3);
  });
});

describe("findUnambiguousSeedMatches", () => {
  const seeds = [
    { canonicalId: "a", fingerprint: contentFingerprint({ title: "A" }) },
    { canonicalId: "b", fingerprint: contentFingerprint({ title: "B" }) },
  ];
  it("matches a seed only when exactly one item carries its content", () => {
    const matches = findUnambiguousSeedMatches(
      [{ title: "B" }, { title: "C" }],
      seeds,
      (item) => contentFingerprint(item),
    );
    expect(matches).toEqual([{ index: 0, canonicalId: "b" }]);
  });
  it("ignores seeds whose content is shared by two seeds", () => {
    const shared = [
      { canonicalId: "x", fingerprint: "same" },
      { canonicalId: "y", fingerprint: "same" },
    ];
    expect(findUnambiguousSeedMatches([{ title: "anything" }], shared, () => "same")).toEqual([]);
  });
});
