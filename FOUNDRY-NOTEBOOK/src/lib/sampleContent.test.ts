import { describe, expect, it, beforeEach } from "vitest";
import { createSamplePages, makeBlankPage, markSamplePages, resolveStoredPages } from "./samplePages";
import {
  SAMPLE_ARTIFACT_IDS,
  SAMPLE_KB_FILE_IDS,
  SAMPLE_PAGE_ID,
  SAMPLE_PAGE_IDS,
  SAMPLE_SOURCE_IDS,
  markSampleItems,
  readDeletedSamplePageIds,
  recordDeletedSamplePage,
} from "./sampleContent";
import { defaultArtifacts, defaultSources, createBlock, type Page } from "./blocks";
import { createSeedKbState, loadKbState, KB_STORE_KEY } from "./knowledgeBase";

const samplePageFixture = (over: Partial<Page> = {}): Page => ({
  id: SAMPLE_PAGE_ID.gettingStarted,
  title: "Getting started",
  icon: "📘",
  updated: 1,
  layout: { columns: [{ id: "c1", title: "Notes", width: 420, blocks: [createBlock("text", { text: "Original" })] }] },
  ...over,
});

const userPage = (over: Partial<Page> = {}): Page => ({
  id: "user-page-1",
  title: "Getting started",
  icon: "📄",
  updated: 2,
  layout: { columns: [{ id: "u1", title: "Mine", width: 420, blocks: [createBlock("text", { text: "My notes" })] }] },
  ...over,
});

// This jsdom build exposes no localStorage; install a minimal Storage stub (same pattern as slateEduBridge.test.ts).
const memory = new Map<string, string>();
const storageStub = {
  getItem: (k: string) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: (i: number) => Array.from(memory.keys())[i] ?? null,
  get length() { return memory.size; },
};
beforeEach(() => {
  memory.clear();
  Object.defineProperty(window, "localStorage", { value: storageStub, configurable: true });
});

describe("fresh seed labelling", () => {
  it("labels every built-in example page with its stable ID and the sample flag", () => {
    const pages = createSamplePages();
    expect(pages.map((p) => p.id)).toEqual(SAMPLE_PAGE_IDS);
    expect(pages.every((p) => p.sample === true)).toBe(true);
  });

  it("labels the built-in sources and studio artifacts with stable IDs", () => {
    expect(defaultSources().map((s) => s.id)).toEqual(SAMPLE_SOURCE_IDS);
    expect(defaultSources().every((s) => s.sample === true)).toBe(true);
    expect(defaultArtifacts().map((a) => a.id)).toEqual(SAMPLE_ARTIFACT_IDS);
    expect(defaultArtifacts().every((a) => a.sample === true)).toBe(true);
  });

  it("labels seeded Knowledge Base files but not the root folder", () => {
    const kb = createSeedKbState();
    const sampleFiles = kb.files.filter((f) => f.sample === true).map((f) => f.id);
    expect(sampleFiles.sort()).toEqual([...SAMPLE_KB_FILE_IDS].sort());
    expect(kb.folders.find((f) => f.id === "kb-root")?.sample).toBeUndefined();
  });
});

describe("existing seed migration", () => {
  it("marks a stored canonical page as sample and changes nothing else", () => {
    const stored = samplePageFixture();
    const { pages, changed } = markSamplePages([stored]);
    expect(changed).toBe(true);
    expect(pages[0]).toEqual({ ...stored, sample: true });
  });

  it("marks stored sources and artifacts whose IDs are canonical, keeping their content", () => {
    const stored = samplePageFixture({
      sources: [{ id: SAMPLE_SOURCE_IDS[0] as string, title: "AXIOM — Book 1: Sin Armageddon", kind: "pdf", content: "kept", selected: false, category: "Textbooks", updatedAt: 1 }],
      artifacts: [{ id: SAMPLE_ARTIFACT_IDS[0] as string, title: "Audio", kind: "audio", sourceCount: 1, createdAt: 1, status: "Ready", content: "kept" }],
    });
    const { pages } = markSamplePages([stored]);
    expect(pages[0]?.sources?.[0]).toMatchObject({ sample: true, content: "kept", selected: false });
    expect(pages[0]?.artifacts?.[0]).toMatchObject({ sample: true, content: "kept" });
  });

  it("labels stored Knowledge Base items by stable ID when loading an existing store", () => {
    const kb = createSeedKbState();
    const stored = {
      ...kb,
      files: kb.files.map(({ sample: _sample, ...rest }) => ({ ...rest, editedTextContent: "student edit" })),
      folders: kb.folders.map(({ sample: _sample, ...rest }) => rest),
    };
    localStorage.setItem(KB_STORE_KEY, JSON.stringify(stored));
    const loaded = loadKbState();
    expect(loaded.files.filter((f) => f.sample === true)).toHaveLength(SAMPLE_KB_FILE_IDS.length);
    expect(loaded.files.find((f) => f.id === SAMPLE_KB_FILE_IDS[0])?.editedTextContent).toBe("student edit");
  });
});

describe("migration idempotency", () => {
  it("a second run changes nothing and returns equal pages", () => {
    const first = markSamplePages([samplePageFixture(), userPage()]);
    const second = markSamplePages(first.pages);
    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(second.pages).toEqual(first.pages);
  });

  it("resolving the same stored store twice gives the same pages", () => {
    const raw = JSON.stringify([samplePageFixture(), userPage()]);
    const once = resolveStoredPages(raw, []);
    const twice = resolveStoredPages(JSON.stringify(once), []);
    expect(twice.map((p) => [p.id, p.sample])).toEqual(once.map((p) => [p.id, p.sample]));
  });

  it("markSampleItems returns the same content when every item is already labelled", () => {
    const items = [{ id: SAMPLE_KB_FILE_IDS[0] as string, sample: true as boolean | undefined }];
    expect(markSampleItems(items, SAMPLE_KB_FILE_IDS).changed).toBe(false);
  });
});

describe("user-created pages", () => {
  it("never labels a page the student created, even when its title matches an example", () => {
    const { pages } = markSamplePages([userPage()]);
    expect(pages[0]?.sample).toBeUndefined();
    const resolved = resolveStoredPages(JSON.stringify([userPage()]), []);
    expect(resolved[0]?.sample).toBeUndefined();
  });
});

describe("edited seed content", () => {
  it("keeps the student's edits to a labelled example page", () => {
    const edited = samplePageFixture({
      title: "My own study plan",
      layout: { columns: [{ id: "c1", title: "Mine", width: 300, blocks: [createBlock("text", { text: "I changed this" })] }] },
    });
    const resolved = resolveStoredPages(JSON.stringify([edited]), []);
    expect(resolved[0]).toMatchObject({ id: SAMPLE_PAGE_ID.gettingStarted, title: "My own study plan", sample: true });
    expect(resolved[0]?.layout?.columns[0]?.title).toBe("Mine");
    expect(resolved[0]?.layout?.columns[0]?.blocks[0]?.text).toBe("I changed this");
  });
});

describe("deleted example pages", () => {
  it("does not recreate a deleted example page when the store still has other pages", () => {
    const resolved = resolveStoredPages(JSON.stringify([userPage()]), [SAMPLE_PAGE_ID.gettingStarted]);
    expect(resolved.map((p) => p.id)).toEqual(["user-page-1"]);
  });

  it("keeps deleted example pages out of the first load even when there is no stored page list", () => {
    const deleted = [SAMPLE_PAGE_ID.gettingStarted, SAMPLE_PAGE_ID.careerLaunch];
    const resolved = resolveStoredPages(null, deleted);
    expect(resolved.map((p) => p.id)).toEqual([SAMPLE_PAGE_ID.jobTracker]);
  });

  it("creates a blank student page, not example content, when every example page was deleted", () => {
    const resolved = resolveStoredPages(null, SAMPLE_PAGE_IDS);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.sample).toBeUndefined();
    expect(SAMPLE_PAGE_IDS).not.toContain(resolved[0]?.id);
  });

  it("records a deleted example page once and reads it back", () => {
    recordDeletedSamplePage(SAMPLE_PAGE_ID.jobTracker);
    recordDeletedSamplePage(SAMPLE_PAGE_ID.jobTracker);
    expect(readDeletedSamplePageIds()).toEqual([SAMPLE_PAGE_ID.jobTracker]);
  });

  it("ignores IDs that are not example pages", () => {
    recordDeletedSamplePage("user-page-1");
    expect(readDeletedSamplePageIds()).toEqual([]);
  });

  it("makes a blank page the student owns", () => {
    expect(makeBlankPage().sample).toBeUndefined();
  });
});
