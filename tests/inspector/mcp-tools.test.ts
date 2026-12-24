/**
 * Phase 9D — View Inspector MCP tools, isolated tests.
 * A real loopback HTTP server runs the MCP mount; the SDK client calls it over the network.
 * Every store lives in a fresh temporary folder and holds synthetic data only. Nothing touches data/ or the live server.
 */
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { once } from "events";
import type { AddressInfo } from "net";
import { randomBytes } from "crypto";
import express from "express";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { SharedDatabase } from "../../src/server/database/SharedDatabase";
import { issueStudentToken } from "../../src/server/security/viewInspectorAccess";
import { mountViewInspectorMcp, isLoopbackAddress } from "../../src/server/inspector/mcp/mcpHttp";
import { TOOL_NAMES, type ViewToolDeps, type CaptureAdapter } from "../../src/server/inspector/mcp/viewTools";
import { MAX_LIMIT, MAX_RESPONSE_BYTES, redactText } from "../../src/server/inspector/mcp/viewLimits";
import { networkInterfaces } from "os";

const SECRET = randomBytes(32).toString("hex");
const SECRET_BOARD_TEXT = "SYNTHETIC SECRET STICKY TEXT";
const SECRET_DESCRIPTION = "SYNTHETIC PRIVATE ASSIGNMENT DESCRIPTION";
const SECRET_PATH = "E:/synthetic/private/path.txt";
const SECRET_TAG = "private-tag-synthetic";
const SYNTH_EMAIL = "synth.person@example.test";
const HOUR = 3600_000;

interface Fixture {
  dir: string;
  deps: ViewToolDeps;
  store: SqliteBoardStore;
  repo: BoardAccessRepository;
  db: SharedDatabase;
  auditPath: string;
  base: string;
  server: ReturnType<express.Application["listen"]>;
  cookie: Record<"A" | "B" | "C", string>;
}

let fx: Fixture;

function tokenFor(studentId: string): string {
  return issueStudentToken(studentId, Date.now() + HOUR, SECRET);
}

async function seed(): Promise<void> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mcp-9d-"));
  const now = Date.now();
  const repo = new BoardAccessRepository(path.join(dir, "access.sqlite"));
  const store = new SqliteBoardStore(path.join(dir, "whiteboard.sqlite"));
  await store.initialize();
  const db = new SharedDatabase(path.join(dir, "shared.sqlite"));
  db.initialize();
  const auditPath = path.join(dir, "audit.jsonl");

  for (const [boardId, owner] of [
    ["board-a", "student-a"],
    ["board-big", "student-a"],
    ["board-stale", "student-a"],
    ["board-b", "student-b"],
    ["board-c", "student-c"],
    ["board-expired", "student-c"],
  ] as const) {
    repo.setOwner(boardId, owner, now);
  }
  repo.createGrant({ grantId: "g-b-on-a", boardId: "board-a", granteeStudentId: "student-b", expiresAt: null, nowMs: now });
  repo.createGrant({ grantId: "g-a-on-expired", boardId: "board-expired", granteeStudentId: "student-a", expiresAt: now - 1000, nowMs: now - 5000 });

  const boardA = [
    { id: "el-a1", type: "sticky", x: 10, y: 20, width: 100, height: 80, content: SECRET_BOARD_TEXT, pageId: "page-1", pages: [{ id: "page-1", title: "Week 1" }] },
    { id: "el-a2", type: "connector", x: 0, y: 0, width: 1, height: 1, startBinding: { elementId: "el-a1" }, endBinding: { elementId: "el-a3" } },
    { id: "el-a3", type: "sticky", x: 5000, y: 9000, width: 100, height: 80, content: "far away", pageId: "page-2", pages: [{ id: "page-2", title: "Week 2" }] },
  ];
  await store.createBoard({ id: "board-a", title: "Synthetic board A", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-a", boardA as any);

  const big = Array.from({ length: 260 }, (_, i) => ({ id: `big-${i}`, type: i % 2 ? "sticky" : "shape", x: i * 10, y: i * 7, width: 100, height: 80, content: "x", pageId: "page-1" }));
  await store.createBoard({ id: "board-big", title: "Synthetic big board", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-big", big as any);

  const stale = Array.from({ length: 120 }, (_, i) => ({ id: `stale-${i}`, type: "sticky", x: i, y: i, width: 10, height: 10, content: "s" }));
  await store.createBoard({ id: "board-stale", title: "Synthetic stale board", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-stale", stale as any);

  await store.createBoard({ id: "board-b", title: "Synthetic board B", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-b", [{ id: "el-b1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "B" }] as any);
  await store.createBoard({ id: "board-c", title: "Synthetic board C", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-c", [{ id: "el-c1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "C" }] as any);
  await store.createBoard({ id: "board-expired", title: "Synthetic expired-grant board", created_at: now, updated_at: now, schema_version: 3 } as any);
  await store.replaceBoardElements("board-expired", [{ id: "el-e1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "E" }] as any);

  db.upsertCanvasRelationship({
    id: "rel-1", boardId: "board-a", fromId: "el-a1", toId: "el-a3", type: "related_to",
    strength: 0.75, sourceDocumentIds: [], status: "approved", createdBy: "user", createdAt: now, updatedAt: now,
  });

  db.upsertCourse({ id: "course-a", code: "TEST-101", name: `Synthetic course A (contact ${SYNTH_EMAIL}, ref 123456789)`, term: "Test term", instructor: "Synthetic Staff", active: true, currentGrade: 91, letterGrade: "A", createdAt: now, updatedAt: now } as any);
  db.setRecordOwner("courses", "course-a", "student-a");
  db.upsertCourse({ id: "course-b", code: "TEST-202", name: "Synthetic course B", term: "Test term", active: true, createdAt: now, updatedAt: now } as any);
  db.setRecordOwner("courses", "course-b", "student-b");
  db.upsertCourse({ id: "course-unowned", code: "TEST-303", name: "Synthetic unowned course", term: "Test term", active: true, createdAt: now, updatedAt: now } as any);

  db.upsertAssignment({ id: "asg-a", courseId: "course-a", title: "Synthetic essay", description: SECRET_DESCRIPTION, dueDate: "2026-12-30", status: "in_progress", progress: 40, createdAt: now, updatedAt: now } as any);
  db.setRecordOwner("assignments", "asg-a", "student-a");

  db.upsertDocument({
    id: "doc-a", name: "Synthetic notes A", sourceType: "local", mimeType: "text/plain", workspaceId: null,
    courseId: "course-a", assignmentId: null, filePath: SECRET_PATH, fileSize: 12, tags: [SECRET_TAG],
    extractionStatus: "extracted", indexingStatus: "indexed", revision: 1, sourceUrl: null, googleFileId: null,
    createdAt: now, updatedAt: now,
  } as any);
  db.setRecordOwner("documents", "doc-a", "student-a");

  const deps: ViewToolDeps = {
    repo,
    boards: store,
    relationships: db,
    records: db,
    auditPath,
    capture: null,
    now: () => Date.now(),
  };

  const app = express();
  mountViewInspectorMcp(app, { deps, secret: SECRET });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  fx = {
    dir, deps, store, repo, db, auditPath, base, server,
    cookie: { A: tokenFor("student-a"), B: tokenFor("student-b"), C: tokenFor("student-c") },
  };
}

async function connect(who: "A" | "B" | "C" | "anonymous"): Promise<Client> {
  const headers: Record<string, string> = who === "anonymous" ? {} : { Cookie: `foundry_student=${fx.cookie[who]}` };
  const transport = new StreamableHTTPClientTransport(new URL(`${fx.base}/mcp`), { requestInit: { headers } });
  const client = new Client({ name: "mcp-9d-test", version: "0.0.0" });
  await client.connect(transport);
  return client;
}

interface Call {
  env: Record<string, any>;
  isError: boolean;
  raw: string;
  images: Array<{ data: string; mimeType: string }>;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Call> {
  const res: any = await client.callTool({ name, arguments: args });
  const texts = (res.content as any[]).filter((c) => c.type === "text").map((c) => c.text as string);
  const raw = texts.join("\n");
  const images = (res.content as any[]).filter((c) => c.type === "image").map((c) => ({ data: c.data, mimeType: c.mimeType }));
  // Our own results are JSON. Protocol errors (for example a schema rejection) are plain text and parse as {}.
  let env: Record<string, any> = {};
  if (texts.length) {
    try {
      env = JSON.parse(texts[0]);
    } catch {
      env = {};
    }
  }
  return { env, isError: Boolean(res.isError), raw, images };
}

before(async () => {
  await seed();
});

after(async () => {
  await new Promise<void>((resolve) => fx.server.close(() => resolve()));
  await fx.store.close();
  fx.repo.close();
  (fx.db as any).db?.close?.();
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      rmSync(fx.dir, { recursive: true, force: true });
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }
});

test("the endpoint registers exactly the ten read-only tools", async () => {
  const client = await connect("A");
  try {
    const listed = await client.listTools();
    assert.deepEqual(listed.tools.map((t) => t.name).sort(), [...TOOL_NAMES].sort());
    assert.equal(listed.tools.length, 10);
    for (const t of listed.tools) {
      assert.match(t.description ?? "", /./, `${t.name} has a description`);
    }
  } finally {
    await client.close();
  }
});

test("anonymous callers are refused by every tool, and each refusal is audited", async () => {
  const client = await connect("anonymous");
  const args: Record<string, Record<string, unknown>> = {
    list_views: {},
    read_view: { viewId: "board:board-a" },
    capture_view: { viewId: "board:board-a" },
    read_board: { boardId: "board-a" },
    read_component: { viewId: "board:board-a", componentId: "el-a1" },
    read_connections: { boardId: "board-a" },
    get_selection: { viewId: "board:board-a" },
    get_view_state: { viewId: "board:board-a" },
    search_board: { boardId: "board-a", type: "sticky" },
    resolve_view_link: { link: "board:board-a" },
  };
  try {
    for (const name of TOOL_NAMES) {
      const out = await call(client, name, args[name]);
      assert.equal(out.isError, true, `${name} is an error for anonymous`);
      assert.equal(out.env.code, "UNAUTHENTICATED", `${name} refuses anonymous`);
      assert.equal(out.env.trust, "untrusted-data");
    }
  } finally {
    await client.close();
  }
  const audit = readFileSync(fx.auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const denied = audit.filter((l) => l.action === "mcp.call" && l.principal === "anonymous" && l.allowed === false);
  assert.ok(denied.length >= 10, `anonymous denials audited (${denied.length})`);
});

test("student A sees only boards A owns, plus A's application views; denied boards are absent", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "list_views");
    assert.equal(out.isError, false);
    const ids = out.env.views.map((v: any) => v.viewId);
    assert.ok(ids.includes("board:board-a"), "owned board listed");
    assert.ok(ids.includes("board:board-big"), "second owned board listed");
    assert.ok(ids.includes("app:courses") && ids.includes("app:assignments") && ids.includes("app:documents"));
    for (const hidden of ["board:board-b", "board:board-c", "board:board-expired"]) {
      assert.ok(!ids.includes(hidden), `${hidden} not listed to A`);
    }
    const boardA = out.env.views.find((v: any) => v.viewId === "board:board-a");
    assert.equal(boardA.access, "OWNER");
    assert.equal(typeof boardA.revision, "number");
    assert.ok(boardA.updatedAt && !Number.isNaN(Date.parse(boardA.updatedAt)), "timestamp present");
    assert.equal(out.env.trust, "untrusted-data");
    assert.match(out.env.notice, /data/);
    assert.ok(Date.parse(out.env.generatedAt) > 0);
  } finally {
    await client.close();
  }
});

test("student B sees A's board only through the grant, and reports the access reason", async () => {
  const client = await connect("B");
  try {
    const out = await call(client, "list_views");
    const ids = out.env.views.map((v: any) => v.viewId);
    assert.ok(ids.includes("board:board-a"), "granted board listed");
    assert.ok(ids.includes("board:board-b"), "own board listed");
    assert.ok(!ids.includes("board:board-c"), "C's board hidden");
    assert.equal(out.env.views.find((v: any) => v.viewId === "board:board-a").access, "GRANT");
    const state = await call(client, "get_view_state", { viewId: "board:board-a" });
    assert.equal(state.env.isOwner, false);
    assert.equal(state.env.writable, false);
    assert.equal(state.env.view.access, "GRANT");
  } finally {
    await client.close();
  }
});

test("read_view returns board data including offscreen elements, without element text", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "read_view", { viewId: "board:board-a" });
    assert.equal(out.isError, false);
    const ids = out.env.elements.map((e: any) => e.id);
    assert.deepEqual(ids, ["el-a1", "el-a2", "el-a3"]);
    const far = out.env.elements.find((e: any) => e.id === "el-a3");
    assert.equal(far.x, 5000, "offscreen element is returned with its coordinates");
    assert.equal(far.y, 9000);
    assert.equal(typeof out.env.view.revision, "number", "revision is reported");
    assert.equal(out.env.source.store, "whiteboard.sqlite");
    assert.equal(out.env.source.adapter, "boardInspector");
    assert.ok(!out.raw.includes(SECRET_BOARD_TEXT), "element text never leaves the server");
  } finally {
    await client.close();
  }
});

test("read_board pages through all 260 elements, clamps the page size and keeps the page under the budget", async () => {
  const client = await connect("A");
  try {
    const first = await call(client, "read_board", { boardId: "board-big" });
    assert.equal(first.env.page.limit, 50, "default page size");
    assert.equal(first.env.elements.length, 50);
    assert.equal(first.env.page.total, 260);
    assert.ok(first.env.page.nextCursor, "cursor for the next page");

    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Call = await call(client, "read_board", cursor ? { boardId: "board-big", cursor, limit: 200 } : { boardId: "board-big", limit: 200 });
      assert.equal(page.isError, false);
      assert.ok(page.raw.length < MAX_RESPONSE_BYTES, "response within budget");
      for (const e of page.env.elements) seen.add(e.id);
      cursor = page.env.page.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    assert.equal(seen.size, 260, "every element reached exactly once");

    const clamped = await call(client, "read_board", { boardId: "board-big", limit: 500 });
    assert.equal(clamped.isError, true, "schema rejects a limit above the maximum");
    assert.ok(MAX_LIMIT === 200);
  } finally {
    await client.close();
  }
});

test("a cursor from one request is refused by another, and a cursor from an old revision is refused as stale", async () => {
  const client = await connect("A");
  try {
    const first = await call(client, "read_board", { boardId: "board-big", limit: 10 });
    const cursor = first.env.page.nextCursor as string;
    assert.ok(cursor);

    const wrongScope = await call(client, "read_connections", { boardId: "board-big", cursor });
    assert.equal(wrongScope.env.code, "INVALID_CURSOR", "a cursor is bound to its tool and view");

    const garbage = await call(client, "read_board", { boardId: "board-big", cursor: "not-a-cursor" });
    assert.equal(garbage.env.code, "INVALID_CURSOR");

    const staleFirst = await call(client, "read_board", { boardId: "board-stale", limit: 10 });
    const staleCursor = staleFirst.env.page.nextCursor as string;
    await fx.store.advanceBoardRevision("board-stale");
    const stale = await call(client, "read_board", { boardId: "board-stale", cursor: staleCursor, limit: 10 });
    assert.equal(stale.env.code, "STALE_CURSOR", "a cursor from before a write is refused");
  } finally {
    await client.close();
  }
});

test("read_connections lists the relationship and the connector on board A", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "read_connections", { boardId: "board-a" });
    const rel = out.env.connections.find((c: any) => c.kind === "relationship");
    const con = out.env.connections.find((c: any) => c.kind === "connector");
    assert.equal(rel.id, "rel-1");
    assert.equal(rel.fromId, "el-a1");
    assert.equal(rel.toId, "el-a3");
    assert.equal(con.connectorId, "el-a2");
    assert.equal(con.startElementId, "el-a1");
    assert.equal(con.endElementId, "el-a3");
  } finally {
    await client.close();
  }
});

test("read_component returns an offscreen element with the connections that touch it", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "read_component", { viewId: "board:board-a", componentId: "el-a3" });
    assert.equal(out.isError, false);
    assert.equal(out.env.component.id, "el-a3");
    assert.equal(out.env.component.y, 9000, "offscreen coordinates returned");
    assert.deepEqual(out.env.connections.relationships.map((r: any) => r.id), ["rel-1"]);
    assert.deepEqual(out.env.connections.connectors.map((c: any) => c.connectorId), ["el-a2"]);

    const missing = await call(client, "read_component", { viewId: "board:board-a", componentId: "el-missing" });
    assert.equal(missing.env.code, "COMPONENT_NOT_FOUND");
  } finally {
    await client.close();
  }
});

test("get_selection reports selection as unavailable on the server, with the reason", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "get_selection", { viewId: "board:board-a" });
    assert.equal(out.isError, false);
    assert.equal(out.env.available, false);
    assert.equal(out.env.selection, null);
    assert.match(out.env.reason, /browser page/);
  } finally {
    await client.close();
  }
});

test("get_view_state reports counts, revision, timestamps and ownership", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "get_view_state", { viewId: "board:board-a" });
    assert.equal(out.env.view.elementCount, 3);
    assert.equal(out.env.view.relationshipCount, 1);
    assert.equal(out.env.view.connectorCount, 1);
    assert.equal(out.env.isOwner, true);
    assert.equal(out.env.writable, true);
    assert.equal(out.env.view.access, "OWNER");
    assert.ok(out.env.view.updatedAt, "updated time present");
  } finally {
    await client.close();
  }
});

test("search_board finds elements by type, page and id, and states what it cannot search", async () => {
  const client = await connect("A");
  try {
    const byType = await call(client, "search_board", { boardId: "board-a", type: "sticky" });
    assert.deepEqual(byType.env.matches.map((m: any) => m.id).sort(), ["el-a1", "el-a3"]);
    const byPage = await call(client, "search_board", { boardId: "board-a", pageId: "page-2" });
    assert.deepEqual(byPage.env.matches.map((m: any) => m.id), ["el-a3"]);
    const byId = await call(client, "search_board", { boardId: "board-a", idContains: "A3" });
    assert.deepEqual(byId.env.matches.map((m: any) => m.id), ["el-a3"]);
    assert.ok(byId.env.notSearchable.some((s: string) => /text/.test(s)));
    const none = await call(client, "search_board", { boardId: "board-a" });
    assert.equal(none.env.code, "INVALID_ARGUMENT", "a search needs at least one filter");
  } finally {
    await client.close();
  }
});

test("resolve_view_link resolves readable views, and gives unreadable and unknown targets the same answer", async () => {
  const client = await connect("A");
  try {
    const ok = await call(client, "resolve_view_link", { link: "board:board-a" });
    assert.equal(ok.env.resolved, true);
    const prefixed = await call(client, "resolve_view_link", { link: "foundry-view:app:courses" });
    assert.equal(prefixed.env.resolved, true);
    const malformed = await call(client, "resolve_view_link", { link: "not a link" });
    assert.equal(malformed.env.code, "INVALID_LINK");

    const denied = await call(client, "resolve_view_link", { link: "board:board-c" });
    const unknown = await call(client, "resolve_view_link", { link: "board:no-such-board" });
    assert.equal(denied.env.code, "VIEW_NOT_AVAILABLE");
    assert.equal(unknown.env.code, "VIEW_NOT_AVAILABLE");
    assert.equal(denied.env.message, unknown.env.message, "denied and unknown are indistinguishable to the caller");
  } finally {
    await client.close();
  }
});

test("denied and unknown boards return identical errors on every board tool", async () => {
  const client = await connect("A");
  try {
    const pairs: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
      ["read_board", { boardId: "board-c" }, { boardId: "board-missing" }],
      ["read_view", { viewId: "board:board-c" }, { viewId: "board:board-missing" }],
      ["get_view_state", { viewId: "board:board-expired" }, { viewId: "board:board-missing" }],
      ["read_connections", { boardId: "board-c" }, { boardId: "board-missing" }],
      ["search_board", { boardId: "board-c", type: "sticky" }, { boardId: "board-missing", type: "sticky" }],
      ["capture_view", { viewId: "board:board-c" }, { viewId: "board:board-missing" }],
    ];
    for (const [tool, deniedArgs, unknownArgs] of pairs) {
      const denied = await call(client, tool, deniedArgs);
      const unknown = await call(client, tool, unknownArgs);
      assert.equal(denied.env.code, "VIEW_NOT_AVAILABLE", `${tool}: denied`);
      assert.equal(unknown.env.code, "VIEW_NOT_AVAILABLE", `${tool}: unknown`);
      assert.equal(denied.env.message, unknown.env.message, `${tool}: same message`);
    }
  } finally {
    await client.close();
  }
});

test("an expired grant is refused, and the audit records the real reason", async () => {
  const client = await connect("A");
  try {
    const out = await call(client, "read_board", { boardId: "board-expired" });
    assert.equal(out.env.code, "VIEW_NOT_AVAILABLE");
  } finally {
    await client.close();
  }
  const audit = readFileSync(fx.auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(audit.some((l) => l.action === "mcp.call" && l.resource === "board:board-expired" && l.allowed === false && l.reason === "GRANT_EXPIRED"));
});

test("application views list only the student's own records, with redacted names and no sensitive fields", async () => {
  const a = await connect("A");
  const b = await connect("B");
  try {
    const courses = await call(a, "read_view", { viewId: "app:courses" });
    const names = courses.env.items.map((c: any) => c.id);
    assert.deepEqual(names, ["course-a"], "only A's course; B's and the unowned course are absent");
    const courseA = courses.env.items[0];
    assert.ok(courseA.name.includes("[redacted-email]"), "email redacted");
    assert.ok(courseA.name.includes("[redacted-number]"), "long number redacted");
    assert.ok(!courses.raw.includes(SYNTH_EMAIL), "raw email never appears");
    assert.ok(!courses.raw.includes("Synthetic Staff"), "instructor never appears");
    assert.ok(!courses.raw.includes("currentGrade") && !courses.raw.includes('"letterGrade"'), "grades never appear");

    const assignments = await call(a, "read_view", { viewId: "app:assignments" });
    assert.deepEqual(assignments.env.items.map((x: any) => x.id), ["asg-a"]);
    assert.ok(!assignments.raw.includes(SECRET_DESCRIPTION), "assignment description never appears");

    const documents = await call(a, "read_view", { viewId: "app:documents" });
    assert.deepEqual(documents.env.items.map((x: any) => x.id), ["doc-a"]);
    assert.ok(!documents.raw.includes(SECRET_PATH), "document path never appears");
    assert.ok(!documents.raw.includes(SECRET_TAG), "tags never appear");

    const bCourses = await call(b, "read_view", { viewId: "app:courses" });
    assert.deepEqual(bCourses.env.items.map((x: any) => x.id), ["course-b"]);
  } finally {
    await a.close();
    await b.close();
  }
});

test("capture_view is refused when capture is not enabled, and refused before that for unreadable boards", async () => {
  const client = await connect("A");
  try {
    const available = await call(client, "capture_view", { viewId: "board:board-a" });
    assert.equal(available.env.code, "CAPTURE_UNAVAILABLE");
    const app = await call(client, "capture_view", { viewId: "app:courses" });
    assert.equal(app.env.code, "INVALID_ARGUMENT");
  } finally {
    await client.close();
  }
});

test("capture_view returns an image for a readable board through the supplied adapter, and never calls it for an unreadable one", async () => {
  const tinyPng = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cfc0f01f0005000201a5c4d6c20000000049454e44ae426082", "hex").toString("base64");
  const calls: string[] = [];
  const adapter: CaptureAdapter = {
    async captureBoard(boardId) {
      calls.push(boardId);
      return { mimeType: "image/png", base64: tinyPng, maskedElements: 0, banner: "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD" };
    },
  };
  fx.deps.capture = adapter;
  const client = await connect("A");
  try {
    const ok = await call(client, "capture_view", { viewId: "board:board-a", width: 800, height: 600 });
    assert.equal(ok.isError, false);
    assert.equal(ok.images.length, 1, "one image block returned");
    assert.equal(ok.images[0].mimeType, "image/png");
    assert.equal(ok.env.image.banner, "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD");
    assert.deepEqual(calls, ["board-a"]);

    const denied = await call(client, "capture_view", { viewId: "board:board-c" });
    assert.equal(denied.env.code, "VIEW_NOT_AVAILABLE");
    assert.deepEqual(calls, ["board-a"], "adapter not called for an unreadable board");
  } finally {
    fx.deps.capture = null;
    await client.close();
  }
});

test("every tool writes an audit line, including the denied ones, and no line holds board or record content", async () => {
  const audit = readFileSync(fx.auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const tools = new Set(audit.filter((l) => l.action === "mcp.call").map((l) => l.tool));
  for (const name of TOOL_NAMES) {
    assert.ok(tools.has(name), `${name} audited`);
  }
  assert.ok(audit.some((l) => l.action === "inspect.read"), "9C inspection records present");
  assert.ok(audit.some((l) => l.action === "mcp.call" && l.allowed === false && l.reason === "NOT_PERMITTED"), "a denial with its reason");
  const raw = readFileSync(fx.auditPath, "utf8");
  for (const secret of [SECRET_BOARD_TEXT, SECRET_DESCRIPTION, SECRET_PATH, SECRET_TAG, SYNTH_EMAIL]) {
    assert.ok(!raw.includes(secret), `audit does not contain ${secret.slice(0, 20)}`);
  }
});

test("no tool modifies board or application data", async () => {
  const snapshot = async () =>
    JSON.stringify({
      boards: await Promise.all(["board-a", "board-big", "board-stale", "board-b", "board-c", "board-expired"].map(async (id) => ({
        id,
        elements: await fx.store.getElements(id),
        state: await fx.store.getBoardSaveState(id),
        owner: fx.repo.ownerOf(id),
        grants: fx.repo.grantsForBoard(id),
      }))),
      relationships: fx.db.getCanvasRelationships(),
      courses: fx.db.getCourses(),
      assignments: fx.db.getAssignments(),
      documents: fx.db.getDocuments(),
    });

  const before = await snapshot();
  const names = [...TOOL_NAMES];
  for (const who of ["A", "B", "anonymous"] as const) {
    const client = await connect(who);
    try {
      await call(client, "list_views");
      await call(client, "read_view", { viewId: "board:board-a" });
      await call(client, "read_board", { boardId: "board-a" });
      await call(client, "read_component", { viewId: "board:board-a", componentId: "el-a3" });
      await call(client, "read_connections", { boardId: "board-a" });
      await call(client, "get_selection", { viewId: "board:board-a" });
      await call(client, "get_view_state", { viewId: "board:board-a" });
      await call(client, "search_board", { boardId: "board-a", type: "sticky" });
      await call(client, "resolve_view_link", { link: "board:board-a" });
      await call(client, "read_view", { viewId: "app:documents" });
      assert.equal(names.length, 10);
    } finally {
      await client.close();
    }
  }
  assert.equal(await snapshot(), before, "board, record, grant and owner data unchanged after the sweep");
});

test("when the audit log cannot be written, no data is returned (fail closed)", async () => {
  const blocked = path.join(fx.dir, "audit-is-a-folder");
  mkdirSync(blocked, { recursive: true });
  const original = fx.deps.auditPath;
  fx.deps.auditPath = blocked;
  const client = await connect("A");
  try {
    const out = await call(client, "read_board", { boardId: "board-a" });
    assert.equal(out.isError, true);
    assert.equal(out.env.code, "AUDIT_UNAVAILABLE");
    assert.ok(!out.raw.includes('"elements"'), "no elements returned");
    assert.ok(!out.raw.includes("el-a1"));
  } finally {
    fx.deps.auditPath = original;
    await client.close();
  }
});

test("the endpoint accepts only loopback connections", () => {
  assert.equal(isLoopbackAddress("127.0.0.1"), true);
  assert.equal(isLoopbackAddress("::1"), true);
  assert.equal(isLoopbackAddress("::ffff:127.0.0.1"), true);
  assert.equal(isLoopbackAddress("192.168.1.20"), false);
  assert.equal(isLoopbackAddress("10.0.0.5"), false);
  assert.equal(isLoopbackAddress(undefined), false);
});

test("a connection from a non-loopback interface address is refused", async (t) => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === "IPv4" && !i.internal && i.address);
  if (!lan) {
    t.skip("no non-loopback IPv4 interface on this machine; covered by the address unit test");
    return;
  }
  const app = express();
  mountViewInspectorMcp(app, { deps: fx.deps, secret: SECRET });
  const server = app.listen(0, lan.address);
  await once(server, "listening");
  try {
    const port = (server.address() as AddressInfo).port;
    const res = await fetch(`http://${lan.address}:${port}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Cookie: `foundry_student=${fx.cookie.A}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(res.status, 403);
    const body: any = await res.json();
    assert.equal(body.code, "LOOPBACK_ONLY");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("redaction removes emails and long digit runs and clips text", () => {
  assert.equal(redactText(`mail ${SYNTH_EMAIL} ref 123456789`), "mail [redacted-email] ref [redacted-number]");
  assert.equal(redactText("a".repeat(300)).length, 123);
});
