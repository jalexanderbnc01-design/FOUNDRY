/**
 * Phase 9E — stable link parsing and the board snapshot renderer, unit tests.
 * No server, no browser: the Playwright module is replaced by a recording fake.
 * Run: npx tsx --test tests/inspector/links-snapshot.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import { formatLink, parseLink } from "../../src/server/inspector/mcp/links";
import { createSnapshotCapture, layoutSnapshot, snapshotHtml, SNAPSHOT_BANNER } from "../../src/server/inspector/mcp/snapshotCapture";

test("links: board, page, component and app forms parse", () => {
  assert.deepEqual(parseLink("foundry-view:board:b-1"), { kind: "board", boardId: "b-1" });
  assert.deepEqual(parseLink("board:b-1/page:p.1"), { kind: "page", boardId: "b-1", pageId: "p.1" });
  assert.deepEqual(parseLink("foundry-view:board:b-1/component:el-wemtous-mxthr0kb"), {
    kind: "component",
    boardId: "b-1",
    componentId: "el-wemtous-mxthr0kb",
  });
  assert.deepEqual(parseLink("foundry-view:app:courses"), { kind: "app", section: "courses" });
});

test("links: anything else is refused, never thrown", () => {
  const bad = [
    "",
    "foundry-view:",
    "foundry-view:app:admin",
    "foundry-view:board:",
    "foundry-view:board:has space",
    "foundry-view:board:b-1/page:",
    "foundry-view:board:b-1/page:p/component:c",
    "foundry-view:board:../../etc",
    "https://example.test/board:b-1",
    "board:b-1?token=abc",
    "x".repeat(401),
  ];
  for (const raw of bad) assert.equal(parseLink(raw), null, `expected refusal for ${JSON.stringify(raw.slice(0, 40))}`);
  assert.equal(parseLink(undefined as unknown as string), null);
});

test("links: formatting round-trips and refuses ids that would not parse back", () => {
  const link = formatLink({ kind: "component", boardId: "b-1", componentId: "c-9" });
  assert.equal(link, "foundry-view:board:b-1/component:c-9");
  assert.deepEqual(parseLink(link), { kind: "component", boardId: "b-1", componentId: "c-9" });
  assert.throws(() => formatLink({ kind: "board", boardId: "bad id" }), TypeError);
  assert.throws(() => formatLink({ kind: "app", section: "admin" as any }), TypeError);
});

test("snapshot layout: fits every shape inside the frame", () => {
  const laid = layoutSnapshot(
    [
      { id: "a", type: "sticky", x: -3000, y: -500, width: 200, height: 100 },
      { id: "b", type: "frame", x: 9000, y: 4000, width: 800, height: 600 },
    ],
    1280,
    720,
    40
  );
  assert.equal(laid.length, 2);
  for (const s of laid) {
    assert.ok(s.left >= 0 && s.left + s.w <= 1280, `x inside frame: ${s.left}+${s.w}`);
    assert.ok(s.top >= 40 && s.top + s.h <= 720, `y inside frame: ${s.top}+${s.h}`);
  }
  assert.deepEqual(layoutSnapshot([], 800, 600, 40), []);
});

test("snapshot html: escapes labels and banner, draws no element text, skips unknown connector ends", () => {
  const html = snapshotHtml(
    [
      { id: "a", type: "<img onerror=x>", x: 0, y: 0, width: 100, height: 50 },
      { id: "b", type: "sticky", x: 200, y: 0, width: 100, height: 50 },
    ],
    [
      { fromId: "a", toId: "b" },
      { fromId: "a", toId: "missing" },
    ],
    { width: 800, height: 600 },
    "banner <script>"
  );
  assert.ok(!html.includes("<img onerror"), "type label is escaped");
  assert.ok(html.includes("&lt;img onerror=x&gt;"));
  assert.ok(html.includes("banner &lt;script&gt;"), "banner is escaped");
  assert.equal((html.match(/<line /g) ?? []).length, 1, "connector with a missing end is not drawn");
  assert.ok(!/<script>/.test(html), "no script element in the page");
});

test("capture: refuses before any browser starts when the board is unavailable", async () => {
  let launched = 0;
  const adapter = createSnapshotCapture({
    source: { loadSnapshot: async () => null },
    loadPlaywright: () => ({ chromium: { launch: async () => (launched++, {}) } }),
  });
  await assert.rejects(() => adapter.captureBoard("missing", { width: 800, height: 600 }), /not available/);
  assert.equal(launched, 0);
});

test("capture: blocks network, disables scripts, returns a PNG and closes the browser", async () => {
  const calls: string[] = [];
  let routeHandler: ((route: { abort: () => Promise<void> }) => Promise<void>) | null = null;
  let contextOptions: any = null;
  const fakePng = Buffer.from("89504e470d0a1a0a", "hex");
  const adapter = createSnapshotCapture({
    source: {
      loadSnapshot: async () => ({
        shapes: [{ id: "a", type: "sticky", x: 0, y: 0, width: 100, height: 60 }],
        connectors: [],
      }),
    },
    loadPlaywright: () => ({
      chromium: {
        launch: async () => ({
          newContext: async (opts: any) => {
            contextOptions = opts;
            return {
              route: async (_pattern: string, handler: any) => {
                routeHandler = handler;
              },
              newPage: async () => ({
                setDefaultTimeout: () => undefined,
                setContent: async (html: string) => {
                  calls.push(`content:${html.length > 0}`);
                },
                screenshot: async () => fakePng,
              }),
              close: async () => calls.push("context-closed"),
            };
          },
          close: async () => calls.push("browser-closed"),
        }),
      },
    }),
  });
  const result = await adapter.captureBoard("b-1", { width: 800, height: 600 });
  assert.equal(result.mimeType, "image/png");
  assert.equal(Buffer.from(result.base64, "base64").subarray(0, 4).toString("hex"), "89504e47");
  assert.equal(result.banner, SNAPSHOT_BANNER);
  assert.equal(contextOptions.javaScriptEnabled, false);
  assert.ok(routeHandler, "a network route handler was installed");
  let aborted = false;
  await routeHandler!({ abort: async () => void (aborted = true) });
  assert.ok(aborted, "requests are aborted");
  assert.deepEqual(calls, ["content:true", "context-closed", "browser-closed"]);
});

test("capture: closes the browser even when rendering fails", async () => {
  let closed = false;
  const adapter = createSnapshotCapture({
    source: { loadSnapshot: async () => ({ shapes: [], connectors: [] }) },
    loadPlaywright: () => ({
      chromium: {
        launch: async () => ({
          newContext: async () => ({
            route: async () => undefined,
            newPage: async () => ({
              setDefaultTimeout: () => undefined,
              setContent: async () => {
                throw new Error("render failed");
              },
            }),
            close: async () => undefined,
          }),
          close: async () => {
            closed = true;
          },
        }),
      },
    }),
  });
  await assert.rejects(() => adapter.captureBoard("b-1", { width: 800, height: 600 }), /render failed/);
  assert.equal(closed, true);
});
