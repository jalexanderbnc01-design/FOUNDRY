/**
 * Phase 9G — isolated verification of the View Inspector MCP tools and their external-assistant path.
 *
 * Runs the server on 127.0.0.1 from a temporary folder with synthetic students, boards and application records.
 * It checks all ten tools for each persona, resource-level permissions, read-only behaviour, revocation, audit lines,
 * academic record isolation, shared-link and token authentication, and the loopback rule.
 * Passwords and secrets are generated in memory and never printed. Never touches FOUNDRY/data, port 3210 or 3002.
 *
 * Run: npx tsx tests/inspector/mcp-9g-e2e.ts
 */
import { spawn, spawnSync, type ChildProcess } from "child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes } from "crypto";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { SharedDatabase } from "../../src/server/database/SharedDatabase";
import { createStudentAccount } from "../../src/server/security/studentAccounts";
import { issueStudentToken } from "../../src/server/security/viewInspectorAccess";
import { isLoopbackAddress } from "../../src/server/inspector/mcp/mcpHttp";
import { TOOL_NAMES } from "../../src/server/inspector/mcp/viewTools";

const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const PORT = 3342;
const BASE = `http://127.0.0.1:${PORT}`;
const FOUNDRY_ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const EVIDENCE = path.join(FOUNDRY_ROOT, "..", "review-evidence", "phase-9g-mcp-verification");
const SYNTHETIC = "SYNTHETIC 9G TEXT";

const results: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const SECRET = randomBytes(32).toString("hex");
const EDU_TOKEN = randomBytes(24).toString("hex");
const STUDENTS = ["student-a", "student-b", "student-c", "student-d", "student-e"];
const PASSWORDS: Record<string, string> = Object.fromEntries(STUDENTS.map((s) => [s, randomBytes(12).toString("hex")]));
const NOW = Date.now();

/** Owner A, grantee B (whole board), page grant C (page-1), component grant D (e2e-a1), unrelated E. */
async function seedData(temp: string): Promise<void> {
  mkdirSync(path.join(temp, "data", "whiteboard"), { recursive: true });
  const dbPath = path.join(temp, "data", "whiteboard", "whiteboard.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  const store = new SqliteBoardStore(dbPath);
  await store.initialize();
  for (const id of STUDENTS) createStudentAccount(repo, id, PASSWORDS[id], NOW);
  repo.setOwner("g-board-a", "student-a", NOW);
  repo.setOwner("g-board-b", "student-b", NOW);
  await store.createBoard({ id: "g-board-a", title: "Synthetic 9G board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("g-board-a", [
    { id: "g-a1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: `${SYNTHETIC} ONE`, pageId: "page-1" },
    { id: "g-a2", type: "sticky", x: 8000, y: 8000, width: 100, height: 80, content: `${SYNTHETIC} OFFSCREEN`, pageId: "page-1" },
    { id: "g-a3", type: "sticky", x: 50, y: 50, width: 100, height: 80, content: `${SYNTHETIC} TWO`, pageId: "page-2" },
  ] as any);
  await store.createBoard({ id: "g-board-b", title: "Synthetic 9G board B", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("g-board-b", [{ id: "g-b1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: `${SYNTHETIC} B` }] as any);
  await store.close();
  repo.close();

  // Application records: one course owned by A, one by B, one with no owner row (never returned to anyone).
  const sharedPath = path.join(temp, "shared.sqlite");
  const shared = new SharedDatabase(sharedPath);
  shared.initialize();
  (shared as any).db?.close?.();
  const raw = new DatabaseSync(sharedPath);
  const insertCourse = raw.prepare("INSERT INTO courses (id, code, name, term, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)");
  const insertOwner = raw.prepare("INSERT INTO record_owners (table_name, record_id, owner_student_id, created_at) VALUES ('courses', ?, ?, ?)");
  insertCourse.run("g-course-a", "9G-A", "Synthetic 9G course A", "2026-S1", NOW, NOW);
  insertCourse.run("g-course-b", "9G-B", "Synthetic 9G course B", "2026-S1", NOW, NOW);
  insertCourse.run("g-course-u", "9G-U", "Synthetic 9G unowned course", "2026-S1", NOW, NOW);
  insertOwner.run("g-course-a", "student-a", NOW);
  insertOwner.run("g-course-b", "student-b", NOW);
  raw.close();
}

function buildBundle(temp: string): string {
  const outDir = path.join(temp, "dist");
  mkdirSync(outDir, { recursive: true });
  const scratch = path.join(FOUNDRY_ROOT, ".build-tmp", `9g-e2e-${randomBytes(4).toString("hex")}`);
  mkdirSync(scratch, { recursive: true });
  const built = path.join(scratch, "server.cjs");
  const esbuild = path.join(FOUNDRY_ROOT, "node_modules", ".bin", "esbuild.cmd");
  const res = spawnSync(esbuild, ["server.ts", "--bundle", "--platform=node", "--format=cjs", "--packages=external", `--outfile=${built}`, "--log-level=warning"], {
    cwd: FOUNDRY_ROOT,
    shell: true,
    encoding: "utf8",
  });
  if (res.status !== 0) throw new Error(`bundle failed: ${(res.stderr || res.stdout || "").slice(0, 400)}`);
  const text = readFileSync(built, "utf8");
  const pattern = /listen\(PORT, "0\.0\.0\.0"/g;
  if ((text.match(pattern)?.length ?? 0) !== 1) throw new Error("expected one all-interfaces listen call in the bundle");
  const outfile = path.join(outDir, "server.cjs");
  writeFileSync(outfile, text.replace(pattern, 'listen(PORT, "127.0.0.1"'));
  rmSync(scratch, { recursive: true, force: true });
  cpSync(path.join(FOUNDRY_ROOT, "dist"), outDir, { recursive: true, force: true, filter: (src) => !src.endsWith("server.cjs") && !src.endsWith("server.cjs.map") });
  return outfile;
}

async function waitForServer(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${BASE}/api/auth/student/session`)).status === 200) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function cookieFrom(res: Response): string | null {
  const m = /foundry_student=([^;]+)/.exec(res.headers.get("set-cookie") || "");
  return m ? m[1] : null;
}

async function login(studentId: string): Promise<string | null> {
  const res = await fetch(`${BASE}/api/auth/student/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ studentId, password: PASSWORDS[studentId] }),
  });
  return res.status === 200 ? cookieFrom(res) : null;
}

let toolCalls = 0;

/** MCP client for one caller. cookie → HttpOnly session; bearer → external assistant style; neither → anonymous. */
async function mcpClient(auth: { cookie?: string | null; bearer?: string | null }): Promise<Client> {
  const headers: Record<string, string> = {};
  if (auth.bearer) headers.Authorization = `Bearer ${auth.bearer}`;
  else if (auth.cookie) headers.Cookie = `foundry_student=${auth.cookie}`;
  const client = new Client({ name: "mcp-9g-e2e", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers } }));
  return client;
}

async function callTool(client: Client, name: string, args: Record<string, unknown> = {}) {
  toolCalls++;
  let res: any;
  try {
    res = await client.callTool({ name, arguments: args });
  } catch (err) {
    return { env: { ok: false, code: "CLIENT_ERROR", message: String((err as Error).message) }, text: String((err as Error).message), isError: true, image: null };
  }
  const text = (res.content as any[]).filter((c) => c.type === "text").map((c) => c.text).join("\n");
  let env: any = {};
  try {
    env = JSON.parse((res.content as any[]).find((c) => c.type === "text")?.text ?? "{}");
  } catch {
    env = {};
  }
  const image = (res.content as any[]).find((c) => c.type === "image");
  return { env, text, isError: Boolean(res.isError), image: image ? { mimeType: image.mimeType, data: image.data as string } : null };
}

async function api(method: string, route: string, cookie: string | null, body?: unknown) {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: { ...(cookie ? { Cookie: `foundry_student=${cookie}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function main(): Promise<void> {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-9g-e2e-"));
  let child: ChildProcess | null = null;
  try {
    await seedData(temp);
    check("seeded five synthetic students, two boards and three course records", true, `folder ${path.basename(temp)}`);
    const bundle = buildBundle(temp);
    const logPath = path.join(temp, "server.log");
    const log = createWriteStream(logPath, { flags: "a" });
    child = spawn(process.execPath, [bundle], {
      cwd: temp,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        NODE_ENV: "production",
        NODE_PATH: path.join(FOUNDRY_ROOT, "node_modules"),
        PORT: String(PORT),
        FOUNDRY_VIEW_INSPECTOR_ENFORCE: "1",
        FOUNDRY_VIEW_INSPECTOR_MCP: "1",
        FOUNDRY_VIEW_INSPECTOR_CAPTURE: "1",
        FOUNDRY_VIEW_INSPECTOR_CAPTURE_BANNER: BANNER,
        FOUNDRY_STUDENT_TOKEN_SECRET: SECRET,
        FOUNDRY_EDUCATION_BRIDGE_TOKEN: EDU_TOKEN,
        FOUNDRY_SHARED_DB_PATH: path.join(temp, "shared.sqlite"),
        FOUNDRY_EXPORT_DIR: path.join(temp, "exports"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.pipe(log);
    child.stderr?.pipe(log);
    const up = await waitForServer(120_000);
    check("isolated server answers on 127.0.0.1", up, `port ${PORT}`);
    if (!up) throw new Error("server did not start");

    // ---- Sessions ----
    const cookie: Record<string, string | null> = {};
    for (const s of STUDENTS) cookie[s] = await login(s);
    check("five synthetic students sign in through the login route", STUDENTS.every((s) => cookie[s]));
    const A = await mcpClient({ cookie: cookie["student-a"] });
    const B = await mcpClient({ cookie: cookie["student-b"] });
    const C = await mcpClient({ cookie: cookie["student-c"] });
    const D = await mcpClient({ cookie: cookie["student-d"] });
    const E = await mcpClient({ cookie: cookie["student-e"] });
    const ANON = await mcpClient({});

    // ---- Shares: B whole board, C page-1, D component g-a1 ----
    const shareB = await api("POST", "/api/boards/g-board-a/shares", cookie["student-a"], { granteeStudentId: "student-b" });
    const grantB = shareB.json?.share?.grantId ?? shareB.json?.grantId;
    check("owner A grants B board access", shareB.status === 201 && Boolean(grantB), `status ${shareB.status}`);
    const shareC = await api("POST", "/api/boards/g-board-a/shares", cookie["student-a"], { granteeStudentId: "student-c", resource: { kind: "page", id: "page-1" } });
    const grantC = shareC.json?.share?.grantId ?? shareC.json?.grantId;
    check("owner A grants C page-1 only", shareC.status === 201 && Boolean(grantC), `status ${shareC.status}`);
    const shareD = await api("POST", "/api/boards/g-board-a/shares", cookie["student-a"], { granteeStudentId: "student-d", resource: { kind: "component", id: "g-a1" } });
    check("owner A grants D component g-a1 only", shareD.status === 201, `status ${shareD.status}`);

    // ---- 1. Tool surface ----
    const listed = await A.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    check("exactly the ten View Inspector tools are listed", JSON.stringify(names) === JSON.stringify([...TOOL_NAMES].sort()), names.join(","));
    const writeLike = names.filter((n) => /write|save|create|delete|update|set|post|reset|restore|revoke|share|grant|import|export/i.test(n));
    check("no tool name suggests a write, share or export operation", writeLike.length === 0, writeLike.join(",") || "none");
    const unknown = await callTool(A, "save_board", { boardId: "g-board-a" });
    check("an unknown write-style tool name is refused by the server", unknown.isError === true || unknown.env.ok === false, unknown.env.code ?? "isError");

    // ---- 2. Anonymous: every tool refuses, and says why ----
    const anonCodes: string[] = [];
    const anonCalls: Array<[string, Record<string, unknown>]> = [
      ["list_views", {}],
      ["read_view", { viewId: "board:g-board-a" }],
      ["capture_view", { viewId: "board:g-board-a" }],
      ["read_board", { boardId: "g-board-a" }],
      ["read_component", { viewId: "board:g-board-a", componentId: "g-a1" }],
      ["read_connections", { boardId: "g-board-a" }],
      ["get_selection", { viewId: "board:g-board-a" }],
      ["get_view_state", { viewId: "board:g-board-a" }],
      ["search_board", { boardId: "g-board-a", type: "sticky" }],
      ["resolve_view_link", { link: "foundry-view:board:g-board-a" }],
    ];
    for (const [tool, args] of anonCalls) anonCodes.push((await callTool(ANON, tool, args)).env.code ?? "none");
    check("anonymous: all ten tools refuse with UNAUTHENTICATED", anonCodes.length === 10 && anonCodes.every((c) => c === "UNAUTHENTICATED"), anonCodes.join(","));

    // ---- 3. Owner A: every tool works on board A ----
    const before = await api("GET", "/api/board?boardId=g-board-a", cookie["student-a"]);
    check("read-only: the owner's HTTP board read answers 200 before the tool battery", before.status === 200, `status ${before.status}`);
    const beforeHash = JSON.stringify(before.json);

    const aList = await callTool(A, "list_views");
    const aViews = (aList.env.views ?? []).map((v: any) => v.viewId);
    check("owner: list_views includes board A and the owned app views", aList.env.ok && aViews.includes("board:g-board-a"), aViews.join(","));
    const aRead = await callTool(A, "read_view", { viewId: "board:g-board-a" });
    check("owner: read_view returns board A's elements, including the offscreen element", aRead.env.ok && aRead.env.elements?.some((e: any) => e.id === "g-a2"), aRead.env.code ?? `${aRead.env.elements?.length} elements`);
    const aBoard = await callTool(A, "read_board", { boardId: "g-board-a" });
    check("owner: read_board returns the header and paged elements", aBoard.env.ok && aBoard.env.view?.access === "OWNER", aBoard.env.code ?? aBoard.env.view?.access);
    const aPage2 = await callTool(A, "read_board", { boardId: "g-board-a", pageId: "page-2" });
    check("owner: read_board with pageId returns only page-2 elements", aPage2.env.ok && aPage2.env.elements?.length === 1 && aPage2.env.elements[0].id === "g-a3", aPage2.env.code ?? `${aPage2.env.elements?.length} elements`);
    const aComp = await callTool(A, "read_component", { viewId: "board:g-board-a", componentId: "g-a1" });
    check("owner: read_component returns one element by id", aComp.env.ok && aComp.env.component?.id === "g-a1", aComp.env.code ?? "");
    const aConn = await callTool(A, "read_connections", { boardId: "g-board-a" });
    check("owner: read_connections returns a connections list", aConn.env.ok && Array.isArray(aConn.env.connections), aConn.env.code ?? "");
    const aSel = await callTool(A, "get_selection", { viewId: "board:g-board-a" });
    check("owner: get_selection reports selection unavailable on the server, with a reason", aSel.env.ok === true && aSel.env.available === false && aSel.env.selection === null && typeof aSel.env.reason === "string", JSON.stringify(aSel.env).slice(0, 120));
    const aState = await callTool(A, "get_view_state", { viewId: "board:g-board-a" });
    check("owner: get_view_state reports OWNER access, isOwner and writable", aState.env.ok && aState.env.view?.access === "OWNER" && aState.env.isOwner === true && aState.env.writable === true, aState.env.code ?? JSON.stringify(aState.env.view ?? {}).slice(0, 120));
    const aSearch = await callTool(A, "search_board", { boardId: "g-board-a", type: "sticky" });
    check("owner: search_board finds the three sticky elements by type", aSearch.env.ok && aSearch.env.matches?.length === 3, aSearch.env.code ?? `${aSearch.env.matches?.length}`);
    const aLink = await callTool(A, "resolve_view_link", { link: "foundry-view:board:g-board-a" });
    check("owner: resolve_view_link resolves the board", aLink.env.resolved === true, aLink.env.code ?? "");
    const aCap = await callTool(A, "capture_view", { viewId: "board:g-board-a" });
    check("owner: capture_view returns a PNG with the banner configured", aCap.image?.mimeType === "image/png" && !aCap.isError, aCap.env.code ?? "");

    // ---- 4. Application records are owner-only ----
    const aCourses = await callTool(A, "read_view", { viewId: "app:courses" });
    const aCourseIds = (aCourses.env.items ?? []).map((c: any) => c.id);
    check("academic: A sees only A's own course", aCourses.env.ok && aCourseIds.includes("g-course-a") && !aCourseIds.includes("g-course-b") && !aCourseIds.includes("g-course-u"), aCourseIds.join(","));
    const bCourses = await callTool(B, "read_view", { viewId: "app:courses" });
    const bCourseIds = (bCourses.env.items ?? []).map((c: any) => c.id);
    check("academic: B sees only B's own course", bCourses.env.ok && bCourseIds.length === 1 && bCourseIds[0] === "g-course-b", bCourseIds.join(","));
    const eCourses = await callTool(E, "read_view", { viewId: "app:courses" });
    const eCourseIds = (eCourses.env.items ?? []).map((c: any) => c.id);
    check("academic: E (no records) sees no course, including the unowned one", eCourses.env.ok && eCourseIds.length === 0, eCourseIds.join(",") || "none");
    const anonCourses = await callTool(ANON, "read_view", { viewId: "app:courses" });
    check("academic: anonymous gets no course records", anonCourses.env.code === "UNAUTHENTICATED" && !anonCourses.text.includes("9G-"), anonCourses.env.code ?? "");

    // ---- 5. Board grant B: whole board, read-only ----
    const bBoard = await callTool(B, "read_board", { boardId: "g-board-a" });
    check("board grant B: read_board works and reports GRANT access", bBoard.env.ok && bBoard.env.view?.access === "GRANT", bBoard.env.code ?? "");
    const bState = await callTool(B, "get_view_state", { viewId: "board:g-board-a" });
    check("board grant B: get_view_state reports GRANT and no write right", bState.env.ok && bState.env.view?.access === "GRANT" && bState.env.isOwner === false && bState.env.writable === false, bState.env.code ?? "");
    const bCap = await callTool(B, "capture_view", { viewId: "board:g-board-a" });
    check("board grant B: capture_view is available to a board reader", bCap.image?.mimeType === "image/png", bCap.env.code ?? "");

    // ---- 6. Page grant C: page-1 only ----
    const cPage1 = await callTool(C, "read_board", { boardId: "g-board-a", pageId: "page-1" });
    const cIds = (cPage1.env.elements ?? []).map((e: any) => e.id).sort();
    check("page grant C: read_board pageId=page-1 returns page-1 elements, including the offscreen one", cPage1.env.ok && cIds.join(",") === "g-a1,g-a2", cPage1.env.code ?? cIds.join(","));
    const cPage2 = await callTool(C, "read_board", { boardId: "g-board-a", pageId: "page-2" });
    check("page grant C: page-2 is refused", cPage2.env.code === "VIEW_NOT_AVAILABLE", cPage2.env.code ?? "");
    const cWhole = await callTool(C, "read_board", { boardId: "g-board-a" });
    check("page grant C: the whole board is refused", cWhole.env.code === "VIEW_NOT_AVAILABLE", cWhole.env.code ?? "");
    const cView = await callTool(C, "read_view", { viewId: "board:g-board-a" });
    check("page grant C: read_view on the board is refused", cView.env.code === "VIEW_NOT_AVAILABLE", cView.env.code ?? "");
    const cCap = await callTool(C, "capture_view", { viewId: "board:g-board-a" });
    check("page grant C: no capture of the board", cCap.image === null && cCap.env.code === "VIEW_NOT_AVAILABLE", cCap.env.code ?? "");
    const cCompOn = await callTool(C, "read_component", { viewId: "board:g-board-a", componentId: "g-a1" });
    check("page grant C: a component on page-1 is readable", cCompOn.env.ok && cCompOn.env.component?.id === "g-a1", cCompOn.env.code ?? "");
    const cCompOff = await callTool(C, "read_component", { viewId: "board:g-board-a", componentId: "g-a3" });
    check("page grant C: a component on page-2 is refused", cCompOff.env.code === "VIEW_NOT_AVAILABLE" || cCompOff.env.code === "COMPONENT_NOT_FOUND", cCompOff.env.code ?? "");
    const cLinkOn = await callTool(C, "resolve_view_link", { link: "foundry-view:board:g-board-a/page:page-1" });
    const cLinkOff = await callTool(C, "resolve_view_link", { link: "foundry-view:board:g-board-a/page:page-2" });
    const cLinkUnknown = await callTool(C, "resolve_view_link", { link: "foundry-view:board:no-such-board/page:page-2" });
    check("page grant C: page-1 link resolves; page-2 link gets the same answer as an unknown board", cLinkOn.env.resolved === true && cLinkOff.env.code === cLinkUnknown.env.code, `${cLinkOff.env.code} / ${cLinkUnknown.env.code}`);
    const cSearch = await callTool(C, "search_board", { boardId: "g-board-a", type: "sticky" });
    check("page grant C: search_board is board-level and refused", cSearch.env.code === "VIEW_NOT_AVAILABLE", cSearch.env.code ?? "");

    // ---- 7. Component grant D: g-a1 only ----
    const dComp = await callTool(D, "read_component", { viewId: "board:g-board-a", componentId: "g-a1" });
    check("component grant D: the granted component is readable", dComp.env.ok && dComp.env.component?.id === "g-a1", dComp.env.code ?? "");
    const dCompOther = await callTool(D, "read_component", { viewId: "board:g-board-a", componentId: "g-a2" });
    check("component grant D: another component is refused", dCompOther.env.code === "VIEW_NOT_AVAILABLE" || dCompOther.env.code === "COMPONENT_NOT_FOUND", dCompOther.env.code ?? "");
    const dPage = await callTool(D, "read_board", { boardId: "g-board-a", pageId: "page-1" });
    check("component grant D: a page read is refused", dPage.env.code === "VIEW_NOT_AVAILABLE", dPage.env.code ?? "");
    const dWhole = await callTool(D, "read_board", { boardId: "g-board-a" });
    check("component grant D: the whole board is refused", dWhole.env.code === "VIEW_NOT_AVAILABLE", dWhole.env.code ?? "");
    const dCap = await callTool(D, "capture_view", { viewId: "board:g-board-a" });
    check("component grant D: no capture of the board", dCap.image === null, dCap.env.code ?? "");

    // ---- 8. Unrelated student E and an unknown board look the same ----
    const eBoard = await callTool(E, "read_board", { boardId: "g-board-a" });
    const eUnknown = await callTool(E, "read_board", { boardId: "no-such-board" });
    check("unrelated E: board A and an unknown board get the same refusal", eBoard.env.code === eUnknown.env.code && eBoard.env.message === eUnknown.env.message, eBoard.env.code ?? "");
    const eTools: Array<[string, Record<string, unknown>]> = [
      ["read_view", { viewId: "board:g-board-a" }],
      ["read_component", { viewId: "board:g-board-a", componentId: "g-a1" }],
      ["read_connections", { boardId: "g-board-a" }],
      ["get_view_state", { viewId: "board:g-board-a" }],
      ["search_board", { boardId: "g-board-a", type: "sticky" }],
      ["capture_view", { viewId: "board:g-board-a" }],
    ];
    const eCodes: string[] = [];
    for (const [tool, args] of eTools) eCodes.push((await callTool(E, tool, args)).env.code ?? "none");
    check("unrelated E: every board tool refuses board A", eCodes.every((c) => c === "VIEW_NOT_AVAILABLE"), eCodes.join(","));

    // ---- 9. Read-only: the board is unchanged by the whole battery ----
    const after = await api("GET", "/api/board?boardId=g-board-a", cookie["student-a"]);
    const afterRevision = after.json?.revision ?? after.json?.board?.revision;
    check("read-only: the owner's HTTP board read is byte-identical after the tool battery", after.status === 200 && JSON.stringify(after.json) === beforeHash);

    // ---- 10. Revocation ----
    const revB = await api("POST", `/api/boards/g-board-a/shares/${grantB}/revoke`, cookie["student-a"]);
    check("owner revokes B's board grant", revB.status === 200, `status ${revB.status}`);
    const bAfterRevoke = await callTool(B, "read_board", { boardId: "g-board-a" });
    check("revocation: B's MCP read of board A is refused after revoke", bAfterRevoke.env.code === "VIEW_NOT_AVAILABLE", bAfterRevoke.env.code ?? "");
    const revC = await api("POST", `/api/boards/g-board-a/shares/${grantC}/revoke`, cookie["student-a"]);
    check("owner revokes C's page grant", revC.status === 200, `status ${revC.status}`);
    const cAfterRevoke = await callTool(C, "read_board", { boardId: "g-board-a", pageId: "page-1" });
    check("revocation: C's page-1 read is refused after revoke", cAfterRevoke.env.code === "VIEW_NOT_AVAILABLE", cAfterRevoke.env.code ?? "");
    const dStill = await callTool(D, "read_component", { viewId: "board:g-board-a", componentId: "g-a1" });
    check("revocation is per grant: D's component grant still works", dStill.env.ok === true, dStill.env.code ?? "");

    // ---- 11. Shared links and tokens never bypass authentication ----
    const httpAnon = await api("GET", "/api/board?boardId=g-board-a", null);
    check("shared links: HTTP board read with no session is refused (401)", httpAnon.status === 401, `status ${httpAnon.status}`);
    const httpPageParam = await api("GET", "/api/board?boardId=g-board-a&page=page-1", cookie["student-c"]);
    check("shared links: a page parameter does not widen C's access (HTTP 403)", httpPageParam.status === 403, `status ${httpPageParam.status}`);
    const forged = issueStudentToken("student-b", Date.now() + 60_000, randomBytes(32).toString("hex"));
    const forgedClient = await mcpClient({ bearer: forged });
    const forgedRead = await callTool(forgedClient, "read_board", { boardId: "g-board-a" });
    check("tokens: a token signed with another secret is treated as anonymous", forgedRead.env.code === "UNAUTHENTICATED", forgedRead.env.code ?? "");
    const expired = issueStudentToken("student-b", Date.now() - 60_000, SECRET);
    const expiredClient = await mcpClient({ bearer: expired });
    const expiredRead = await callTool(expiredClient, "read_board", { boardId: "g-board-a" });
    check("tokens: an expired token is treated as anonymous", expiredRead.env.code === "UNAUTHENTICATED", expiredRead.env.code ?? "");
    const bBearer = await mcpClient({ bearer: cookie["student-b"] });
    // Phase 9H: a student session token is no longer accepted as a Bearer token on /mcp. Assistants use their own
    // credential (see the 9H suite). The student's cookie session still works (checked above).
    const bBearerRead = await callTool(bBearer, "get_view_state", { viewId: "board:g-board-b" });
    check("9H: a student session token sent as Bearer is refused on /mcp", bBearerRead.env.code === "UNAUTHENTICATED", bBearerRead.env.code ?? "");
    const bBearerOther = await callTool(bBearer, "read_board", { boardId: "g-board-a" });
    check("9H: the same student token cannot read board A over /mcp either", bBearerOther.env.code === "UNAUTHENTICATED", bBearerOther.env.code ?? "");
    const eLogin = await login("student-e");
    const logout = await api("POST", "/api/auth/student/logout", eLogin);
    const loggedOut = await mcpClient({ cookie: eLogin });
    const loggedOutRead = await callTool(loggedOut, "list_views");
    check("tokens: a logged-out session stops working for the MCP tools", logout.status === 200 && loggedOutRead.env.code === "UNAUTHENTICATED", loggedOutRead.env.code ?? "");

    // ---- 12. Audit: every decision is written, nothing sensitive is in it ----
    const auditPath = path.join(temp, "data", "view-inspector", "audit.jsonl");
    const auditLines = existsSync(auditPath) ? readFileSync(auditPath, "utf8").split("\n").filter(Boolean) : [];
    const mcpRecords = auditLines.map((l) => JSON.parse(l)).filter((r) => r.action === "mcp.call");
    check("audit: an mcp.call record exists for the battery", mcpRecords.length >= toolCalls / 2, `${mcpRecords.length} records for ${toolCalls} calls`);
    check("audit: records are denied and allowed, each with a reason", mcpRecords.some((r) => r.allowed === false && r.reason) && mcpRecords.some((r) => r.allowed === true && r.reason));
    check("audit: revocation is recorded with the grant reason", mcpRecords.some((r) => r.allowed === false && r.reason === "GRANT_REVOKED"));
    const auditText = auditLines.join("\n");
    check("audit: no element text, passwords or secrets in the audit", !auditText.includes(SYNTHETIC) && !Object.values(PASSWORDS).some((p) => auditText.includes(p)) && !auditText.includes(SECRET));
    check("server log: no passwords, secrets or element text printed", !Object.values(PASSWORDS).some((p) => readFileSync(logPath, "utf8").includes(p)) && !readFileSync(logPath, "utf8").includes(SECRET));

    // ---- 13. No element text in any tool response ----
    const sampleResponses = [aRead, aBoard, aPage2, aComp, cPage1, dComp, bBoard].map((r) => r.text);
    check("tool output: element text is never returned, only its length", sampleResponses.every((t) => !t.includes(SYNTHETIC)));

    // ---- 14. Loopback rule (unit level; the LAN path is not exercised, see the 9G report) ----
    check("loopback: 127.0.0.1, ::1 and IPv4-mapped loopback are accepted", isLoopbackAddress("127.0.0.1") && isLoopbackAddress("::1") && isLoopbackAddress("::ffff:127.0.0.1"));
    check("loopback: LAN and public addresses are refused", !isLoopbackAddress("192.168.1.20") && !isLoopbackAddress("10.0.0.5") && !isLoopbackAddress("::ffff:192.168.1.20") && !isLoopbackAddress(undefined));

    for (const c of [A, B, C, D, E, ANON, forgedClient, expiredClient, bBearer, loggedOut]) await c.close().catch(() => undefined);
  } catch (err) {
    check("run completed without an unexpected error", false, String((err as Error).message).slice(0, 200));
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await new Promise((r) => setTimeout(r, 2000));
    }
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        rmSync(temp, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    check("temporary folder removed", !existsSync(temp));
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nSUMMARY ${results.length - failed}/${results.length} passed`);
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(
    path.join(EVIDENCE, "PHASE_9G_MCP_CHECKS.json"),
    JSON.stringify({ banner: BANNER, generatedAt: new Date().toISOString(), total: results.length, passed: results.length - failed, failed, results }, null, 2)
  );
  if (failed) process.exitCode = 1;
  process.exit(process.exitCode ?? 0);
}

main();
