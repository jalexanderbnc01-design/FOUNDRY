/**
 * Phase 9H — isolated verification of dedicated assistant credentials for the View Inspector.
 *
 * Runs the server on 127.0.0.1 from a temporary folder with synthetic students and boards. Three assistant
 * identities (Claude, Codex, Slate AI) each get their own credential with explicit scopes. Checks cover issuance,
 * scope enforcement, deny-by-default, read-only behaviour, credential isolation, expiry (real time), revocation,
 * owner-account disablement, audit lines, and real client connections (Slate AI MCP client, Claude Code CLI, Codex CLI).
 *
 * Credentials and passwords are generated in memory and never printed. Never touches FOUNDRY/data, port 3210,
 * port 3002 or the live MCP setting.
 *
 * Run: npx tsx tests/inspector/assistant-9h-e2e.ts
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
import { AssistantMcpClient, connectSlateAi } from "../../src/server/inspector/assistantClient/mcpAssistantClient";

const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const PORT = 3343;
const BASE = `http://127.0.0.1:${PORT}`;
const FOUNDRY_ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const EVIDENCE = path.join(FOUNDRY_ROOT, "..", "review-evidence", "phase-9h-assistant-connections");
const SYNTHETIC = "SYNTHETIC 9H TEXT";

const results: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const SECRET = randomBytes(32).toString("hex");
const EDU_TOKEN = randomBytes(24).toString("hex");
const STUDENTS = ["student-a", "student-b", "student-c", "student-e"];
const PASSWORDS: Record<string, string> = Object.fromEntries(STUDENTS.map((s) => [s, randomBytes(12).toString("hex")]));
const NOW = Date.now();
const secretsToKeepOut: string[] = [...Object.values(PASSWORDS), SECRET, EDU_TOKEN];

async function seedData(temp: string): Promise<void> {
  mkdirSync(path.join(temp, "data", "whiteboard"), { recursive: true });
  const dbPath = path.join(temp, "data", "whiteboard", "whiteboard.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  const store = new SqliteBoardStore(dbPath);
  await store.initialize();
  for (const id of STUDENTS) createStudentAccount(repo, id, PASSWORDS[id], NOW);
  repo.setOwner("h-board-a", "student-a", NOW);
  repo.setOwner("h-board-b", "student-b", NOW);
  await store.createBoard({ id: "h-board-a", title: "Synthetic 9H board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("h-board-a", [
    { id: "h-a1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: `${SYNTHETIC} ONE`, pageId: "page-1" },
    { id: "h-a2", type: "sticky", x: 8000, y: 8000, width: 100, height: 80, content: `${SYNTHETIC} OFFSCREEN`, pageId: "page-1" },
    { id: "h-a3", type: "sticky", x: 50, y: 50, width: 100, height: 80, content: `${SYNTHETIC} TWO`, pageId: "page-2" },
  ] as any);
  await store.createBoard({ id: "h-board-b", title: "Synthetic 9H board B", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("h-board-b", [{ id: "h-b1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: `${SYNTHETIC} B` }] as any);
  await store.close();
  repo.close();

  const sharedPath = path.join(temp, "shared.sqlite");
  const shared = new SharedDatabase(sharedPath);
  shared.initialize();
  (shared as any).db?.close?.();
  const raw = new DatabaseSync(sharedPath);
  const insertCourse = raw.prepare("INSERT INTO courses (id, code, name, term, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)");
  const insertOwner = raw.prepare("INSERT INTO record_owners (table_name, record_id, owner_student_id, created_at) VALUES ('courses', ?, ?, ?)");
  insertCourse.run("h-course-a", "9H-A", "Synthetic 9H course A", "2026-S1", NOW, NOW);
  insertCourse.run("h-course-b", "9H-B", "Synthetic 9H course B", "2026-S1", NOW, NOW);
  insertOwner.run("h-course-a", "student-a", NOW);
  insertOwner.run("h-course-b", "student-b", NOW);
  raw.close();
}

function buildBundle(temp: string): string {
  const outDir = path.join(temp, "dist");
  mkdirSync(outDir, { recursive: true });
  const scratch = path.join(FOUNDRY_ROOT, ".build-tmp", `9h-e2e-${randomBytes(4).toString("hex")}`);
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

async function api(method: string, route: string, auth: { cookie?: string | null; bearer?: string | null }, body?: unknown) {
  const headers: Record<string, string> = {};
  if (auth.bearer) headers.Authorization = `Bearer ${auth.bearer}`;
  if (auth.cookie) headers.Cookie = `foundry_student=${auth.cookie}`;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${route}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

/** A raw MCP client, used for requests that the assistant client refuses by design (for example a student token). */
async function rawClient(auth: { bearer?: string | null; cookie?: string | null }): Promise<Client> {
  const headers: Record<string, string> = {};
  if (auth.bearer) headers.Authorization = `Bearer ${auth.bearer}`;
  if (auth.cookie) headers.Cookie = `foundry_student=${auth.cookie}`;
  const client = new Client({ name: "raw-9h-e2e", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers } }));
  return client;
}

async function rawCall(client: Client, name: string, args: Record<string, unknown> = {}): Promise<any> {
  try {
    const res: any = await client.callTool({ name, arguments: args });
    const text = (res.content as any[]).find((c) => c.type === "text")?.text ?? "{}";
    return JSON.parse(text);
  } catch (err) {
    return { ok: false, code: "CLIENT_ERROR", message: String((err as Error).message) };
  }
}

/** Calls a read tool through the assistant client and returns the envelope. */
async function ac(c: AssistantMcpClient, name: string, args: Record<string, unknown> = {}): Promise<any> {
  return (await c.callReadTool(name, args)).envelope;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Changes one character near the end of a token so its hash no longer matches anything. */
function tamper(token: string): string {
  const last = token.slice(-1);
  return token.slice(0, -1) + (last === "A" ? "B" : "A");
}

async function main(): Promise<void> {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-9h-e2e-"));
  let child: ChildProcess | null = null;
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};
  let cliDirs: string[] = [];
  try {
    await seedData(temp);
    check("seeded four synthetic students, two boards and two course records", true, `folder ${path.basename(temp)}`);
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

    const cookie: Record<string, string | null> = {};
    for (const s of STUDENTS) cookie[s] = await login(s);
    check("four synthetic students sign in through the login route", STUDENTS.every((s) => cookie[s]));
    const A = { cookie: cookie["student-a"] };
    const B = { cookie: cookie["student-b"] };
    const C = { cookie: cookie["student-c"] };

    // ---- 1. Issuance: three identities, each with its own scopes ----
    const claude = await api("POST", "/api/assistants", A, {
      assistantKind: "claude",
      label: "Claude review",
      expiresInMinutes: 30,
      scopes: [{ boardId: "h-board-a" }],
    });
    check("owner A creates a Claude credential for the whole of board A", claude.status === 201 && claude.json?.credential?.state === "active", `status ${claude.status}`);
    tokens.claude = claude.json?.token;
    ids.claude = claude.json?.credential?.credentialId;
    const codex = await api("POST", "/api/assistants", A, {
      assistantKind: "codex",
      label: "Codex page check",
      expiresInMinutes: 30,
      scopes: [{ boardId: "h-board-a", resource: { kind: "page", id: "page-1" } }],
    });
    check("owner A creates a Codex credential for page-1 of board A only", codex.status === 201, `status ${codex.status}`);
    tokens.codex = codex.json?.token;
    ids.codex = codex.json?.credential?.credentialId;
    const slate = await api("POST", "/api/assistants", A, {
      assistantKind: "slate-ai",
      label: "Slate AI component",
      expiresInMinutes: 30,
      scopes: [{ boardId: "h-board-a", resource: { kind: "component", id: "h-a1" } }],
    });
    check("owner A creates a Slate AI credential for component h-a1 only", slate.status === 201, `status ${slate.status}`);
    tokens.slate = slate.json?.token;
    ids.slate = slate.json?.credential?.credentialId;
    const shortLived = await api("POST", "/api/assistants", A, {
      assistantKind: "codex",
      label: "Codex short lived",
      expiresInMinutes: 1,
      scopes: [{ boardId: "h-board-a", resource: { kind: "page", id: "page-2" } }],
    });
    tokens.short = shortLived.json?.token;
    ids.short = shortLived.json?.credential?.credentialId;
    const shortExpiresAt = Date.parse(shortLived.json?.credential?.expiresAt ?? "");

    check("each credential is a fia_ token, distinct from the others", [tokens.claude, tokens.codex, tokens.slate, tokens.short].every((t) => typeof t === "string" && t.startsWith("fia_")) && new Set([tokens.claude, tokens.codex, tokens.slate, tokens.short]).size === 4);
    check("each identity has its own credential id", new Set([ids.claude, ids.codex, ids.slate, ids.short]).size === 4);

    // Issuance refusals
    const noExpiry = await api("POST", "/api/assistants", A, { assistantKind: "claude", label: "x", scopes: [{ boardId: "h-board-a" }] });
    check("a credential with no expiry is refused (every credential expires)", noExpiry.status === 400 && noExpiry.json?.code === "INVALID_EXPIRY", `status ${noExpiry.status}`);
    const longExpiry = await api("POST", "/api/assistants", A, { assistantKind: "claude", label: "x", expiresInMinutes: 999999, scopes: [{ boardId: "h-board-a" }] });
    check("a credential longer than 30 days is refused", longExpiry.status === 400 && longExpiry.json?.code === "INVALID_EXPIRY", `status ${longExpiry.status}`);
    const badKind = await api("POST", "/api/assistants", A, { assistantKind: "gemini", label: "x", expiresInMinutes: 5, scopes: [{ boardId: "h-board-a" }] });
    check("an unknown assistant kind is refused", badKind.status === 400 && badKind.json?.code === "INVALID_ASSISTANT_KIND", `status ${badKind.status}`);
    const badLabel = await api("POST", "/api/assistants", A, { assistantKind: "claude", label: "<script>", expiresInMinutes: 5, scopes: [{ boardId: "h-board-a" }] });
    check("a label with markup is refused", badLabel.status === 400 && badLabel.json?.code === "INVALID_LABEL", `status ${badLabel.status}`);
    const noScopes = await api("POST", "/api/assistants", A, { assistantKind: "claude", label: "x", expiresInMinutes: 5, scopes: [] });
    check("a credential with no scopes is refused", noScopes.status === 400 && noScopes.json?.code === "INVALID_SCOPES", `status ${noScopes.status}`);
    const notOwner = await api("POST", "/api/assistants", A, { assistantKind: "claude", label: "x", expiresInMinutes: 5, scopes: [{ boardId: "h-board-b" }] });
    check("owner A cannot give an assistant access to board B (not owned)", notOwner.status === 403 && notOwner.json?.code === "NOT_BOARD_OWNER", `status ${notOwner.status}`);
    const bToA = await api("POST", "/api/assistants", B, { assistantKind: "claude", label: "x", expiresInMinutes: 5, scopes: [{ boardId: "h-board-a" }] });
    check("student B cannot give an assistant access to board A", bToA.status === 403, `status ${bToA.status}`);
    const anonIssue = await api("POST", "/api/assistants", {}, { assistantKind: "claude", label: "x", expiresInMinutes: 5, scopes: [{ boardId: "h-board-a" }] });
    check("an anonymous caller cannot create a credential", anonIssue.status === 401, `status ${anonIssue.status}`);
    const assistantIssue = await api("POST", "/api/assistants", { bearer: tokens.claude }, { assistantKind: "claude", label: "x", expiresInMinutes: 5, scopes: [{ boardId: "h-board-a" }] });
    check("an assistant credential cannot create credentials (no escalation)", assistantIssue.status === 401, `status ${assistantIssue.status}`);

    // Listing never returns a token
    const listA = await api("GET", "/api/assistants", A);
    const listedTokens = listA.text;
    check("owner A lists four credentials and no token appears in the listing", listA.status === 200 && listA.json?.credentials?.length === 4 && !Object.values(tokens).some((t) => listedTokens.includes(t)), `status ${listA.status}`);
    const listB = await api("GET", "/api/assistants", B);
    check("student B lists none of A's credentials", listB.status === 200 && listB.json?.credentials?.length === 0, `status ${listB.status}`);

    // ---- 2. Real assistant connections ----
    const claudeC = await AssistantMcpClient.connect({ baseUrl: BASE, token: tokens.claude, clientName: "claude" });
    const codexC = await AssistantMcpClient.connect({ baseUrl: BASE, token: tokens.codex, clientName: "codex" });
    const slateC = await connectSlateAi(BASE, tokens.slate);
    const shortC = await AssistantMcpClient.connect({ baseUrl: BASE, token: tokens.short, clientName: "codex-short" });

    // Claude: whole board A, no records, no capture
    const cList = await ac(claudeC, "list_views");
    const cViews = (cList.views ?? []).map((v: any) => v.viewId);
    check("Claude: list_views shows board A and no application views", cList.ok && cViews.includes("board:h-board-a") && !cViews.some((v: string) => v.startsWith("app:")) && !cViews.includes("board:h-board-b"), cViews.join(","));
    const cRead = await ac(claudeC, "read_board", { boardId: "h-board-a" });
    check("Claude: whole-board read includes the offscreen element", cRead.ok && cRead.elements?.some((e: any) => e.id === "h-a2"), cRead.code ?? `${cRead.elements?.length} elements`);
    const cState = await ac(claudeC, "get_view_state", { viewId: "board:h-board-a" });
    check("Claude: view state is GRANT, not owner, not writable", cState.ok && cState.view?.access === "GRANT" && cState.isOwner === false && cState.writable === false, cState.code ?? "");
    const cConn = await ac(claudeC, "read_connections", { boardId: "h-board-a" });
    check("Claude: relationships are readable on its board", cConn.ok === true, cConn.code ?? "");
    const cCap = await ac(claudeC, "capture_view", { viewId: "board:h-board-a" });
    check("Claude: capture is refused (no student session to run it as)", cCap.ok === false && cCap.code === "CAPTURE_UNAVAILABLE" && !cCap.image, cCap.code ?? "");
    const cB = await ac(claudeC, "read_board", { boardId: "h-board-b" });
    const cUnknown = await ac(claudeC, "read_board", { boardId: "h-no-such-board" });
    check("Claude: board B (not scoped) and an unknown board get the same refusal", cB.code === "VIEW_NOT_AVAILABLE" && cUnknown.code === "VIEW_NOT_AVAILABLE" && cB.message === cUnknown.message, cB.code ?? "");
    const cCourses = await ac(claudeC, "read_view", { viewId: "app:courses" });
    check("Claude: application records are refused by default", cCourses.code === "VIEW_NOT_AVAILABLE", cCourses.code ?? "");
    const cCompApp = await ac(claudeC, "read_component", { viewId: "app:courses", componentId: "h-course-a" });
    check("Claude: a single application record is refused too", cCompApp.code === "VIEW_NOT_AVAILABLE", cCompApp.code ?? "");

    // Codex: page-1 of board A only
    const xList = await ac(codexC, "list_views");
    check("Codex: list_views shows no board and no application views (page scope only)", xList.ok && (xList.views ?? []).length === 0, `${(xList.views ?? []).length} views`);
    const xPage1 = await ac(codexC, "read_board", { boardId: "h-board-a", pageId: "page-1" });
    const xIds = (xPage1.elements ?? []).map((e: any) => e.id).sort().join(",");
    check("Codex: page-1 read returns page-1 elements, including the offscreen one", xPage1.ok && xIds === "h-a1,h-a2", xPage1.code ?? xIds);
    const xPage2 = await ac(codexC, "read_board", { boardId: "h-board-a", pageId: "page-2" });
    check("Codex: page-2 is refused", xPage2.code === "VIEW_NOT_AVAILABLE", xPage2.code ?? "");
    const xWhole = await ac(codexC, "read_board", { boardId: "h-board-a" });
    check("Codex: the whole board is refused", xWhole.code === "VIEW_NOT_AVAILABLE", xWhole.code ?? "");
    const xComp = await ac(codexC, "read_component", { viewId: "board:h-board-a", componentId: "h-a3" });
    check("Codex: a component on page-2 is refused", xComp.code === "VIEW_NOT_AVAILABLE" || xComp.code === "COMPONENT_NOT_FOUND", xComp.code ?? "");
    const xCourses = await ac(codexC, "read_view", { viewId: "app:courses" });
    check("Codex: application records are refused", xCourses.code === "VIEW_NOT_AVAILABLE", xCourses.code ?? "");

    // Slate AI: component h-a1 only
    const sComp = await ac(slateC, "read_component", { viewId: "board:h-board-a", componentId: "h-a1" });
    check("Slate AI: its granted component is readable", sComp.ok && sComp.component?.id === "h-a1", sComp.code ?? "");
    const sCompOther = await ac(slateC, "read_component", { viewId: "board:h-board-a", componentId: "h-a2" });
    check("Slate AI: another component on the same page is refused", sCompOther.code === "VIEW_NOT_AVAILABLE" || sCompOther.code === "COMPONENT_NOT_FOUND", sCompOther.code ?? "");
    const sPage = await ac(slateC, "read_board", { boardId: "h-board-a", pageId: "page-1" });
    check("Slate AI: a page read is refused", sPage.code === "VIEW_NOT_AVAILABLE", sPage.code ?? "");
    const sSearch = await ac(slateC, "search_board", { boardId: "h-board-a", type: "sticky" });
    check("Slate AI: a board-level search is refused", sSearch.code === "VIEW_NOT_AVAILABLE", sSearch.code ?? "");

    // Read-only: the client refuses any non-read tool locally, and the board is unchanged
    let writeRefused = false;
    try {
      await claudeC.callReadTool("save_board", { boardId: "h-board-a" });
    } catch {
      writeRefused = true;
    }
    check("read-only: a write-style tool name is refused by the client before anything is sent", writeRefused);

    // Identity is the credential, not the handshake name
    const spoof = await AssistantMcpClient.connect({ baseUrl: BASE, token: tokens.claude, clientName: "slate-ai" });
    const spoofList = await ac(spoof, "list_views");
    check("identity: a client that calls itself slate-ai with Claude's token is still Claude", spoofList.ok === true && (spoofList.views ?? []).some((v: any) => v.viewId === "board:h-board-a"));
    await spoof.close();

    // ---- 3. Credential isolation ----
    const bogus = await AssistantMcpClient.connect({ baseUrl: BASE, token: tamper(tokens.claude), clientName: "claude" });
    const bogusRead = await ac(bogus, "read_board", { boardId: "h-board-a" });
    check("isolation: a tampered token is treated as anonymous", bogusRead.code === "UNAUTHENTICATED", bogusRead.code ?? "");
    await bogus.close();
    const shortMalformed = await AssistantMcpClient.connect({ baseUrl: BASE, token: "fia_short", clientName: "claude" });
    const malformedRead = await ac(shortMalformed, "list_views");
    check("isolation: a malformed assistant token is treated as anonymous", malformedRead.code === "UNAUTHENTICATED", malformedRead.code ?? "");
    await shortMalformed.close();
    const studentBearer = await rawClient({ bearer: cookie["student-a"] });
    const studentBearerRead = await rawCall(studentBearer, "read_board", { boardId: "h-board-a" });
    check("isolation: a student session token sent as Bearer is refused on /mcp", studentBearerRead.code === "UNAUTHENTICATED", studentBearerRead.code ?? "");
    await studentBearer.close();
    const assistantAsCookie = await rawClient({ cookie: tokens.claude });
    const cookieRead = await rawCall(assistantAsCookie, "read_board", { boardId: "h-board-a" });
    check("isolation: an assistant token placed in the student cookie is anonymous", cookieRead.code === "UNAUTHENTICATED", cookieRead.code ?? "");
    await assistantAsCookie.close();
    const httpBoard = await api("GET", "/api/board?boardId=h-board-a", { bearer: tokens.claude });
    check("isolation: an assistant token does not open the HTTP board API", httpBoard.status === 401, `status ${httpBoard.status}`);
    const httpShare = await api("POST", "/api/boards/h-board-a/shares", { bearer: tokens.claude }, { granteeStudentId: "student-c" });
    check("isolation: an assistant token cannot create a board share", httpShare.status === 401, `status ${httpShare.status}`);
    const httpListCreds = await api("GET", "/api/assistants", { bearer: tokens.codex });
    check("isolation: an assistant token cannot list credentials", httpListCreds.status === 401, `status ${httpListCreds.status}`);
    const otherRevoke = await api("POST", `/api/assistants/${ids.codex}/revoke`, B);
    check("isolation: student B cannot revoke A's credential (not found)", otherRevoke.status === 404, `status ${otherRevoke.status}`);
    const codexStill = await ac(codexC, "read_board", { boardId: "h-board-a", pageId: "page-1" });
    check("isolation: Codex is unaffected by B's refused revoke attempt", codexStill.ok === true, codexStill.code ?? "");

    // Student authentication still works beside the assistant credentials
    const aHttp = await api("GET", "/api/board?boardId=h-board-a", A);
    check("student auth preserved: owner A's cookie reads board A over HTTP", aHttp.status === 200, `status ${aHttp.status}`);
    const bHttp = await api("GET", "/api/board?boardId=h-board-a", B);
    check("student auth preserved: unshared B is still refused board A over HTTP", bHttp.status === 403, `status ${bHttp.status}`);
    const aMcpCookie = await rawClient({ cookie: cookie["student-a"] });
    const aMcpList = await rawCall(aMcpCookie, "list_views");
    check("student auth preserved: owner A's cookie still lists its own views over MCP", aMcpList.ok === true && (aMcpList.views ?? []).some((v: any) => v.viewId === "app:courses"));
    await aMcpCookie.close();

    // Owner view of the board is unchanged by the assistant reads
    const beforeHash = JSON.stringify((await api("GET", "/api/board?boardId=h-board-a", A)).json);

    // ---- 4. Real client connections (CLIs, no model calls) ----
    const cliResults = runCliChecks(temp, tokens, cliDirs);
    for (const r of cliResults) check(r.name, r.ok, r.detail);

    // Read-only, server side: the endpoint lists only the ten read tools, and a write-style call with a real assistant
    // credential is refused by the server (not just by the client). The board is unchanged after the assistant reads.
    const claudeRaw = await rawClient({ bearer: tokens.claude });
    const toolNames = ((await claudeRaw.listTools()).tools ?? []).map((t) => t.name).sort();
    const readNames = ["capture_view", "get_selection", "get_view_state", "list_views", "read_board", "read_component", "read_connections", "read_view", "resolve_view_link", "search_board"];
    check("read-only: the endpoint lists exactly the ten read tools to an assistant", JSON.stringify(toolNames) === JSON.stringify(readNames), toolNames.join(","));
    const writeTry = await rawCall(claudeRaw, "save_board", { boardId: "h-board-a", elements: [] });
    check("read-only: a write-style call with an assistant credential is refused by the server", writeTry.ok !== true, writeTry.code ?? writeTry.message ?? "");
    await claudeRaw.close();
    const afterHash = JSON.stringify((await api("GET", "/api/board?boardId=h-board-a", A)).json);
    check("read-only: the owner's board is byte-identical after all assistant reads and refused writes", afterHash === beforeHash);

    // ---- 5. Revocation ----
    const revoke = await api("POST", `/api/assistants/${ids.claude}/revoke`, A);
    check("owner A revokes the Claude credential", revoke.status === 200 && revoke.json?.revoked === true, `status ${revoke.status}`);
    const claudeAfter = await ac(claudeC, "read_board", { boardId: "h-board-a" });
    check("revocation: the Claude token is refused on its next request", claudeAfter.code === "UNAUTHENTICATED", claudeAfter.code ?? "");
    const revokeAgain = await api("POST", `/api/assistants/${ids.claude}/revoke`, A);
    check("revocation is idempotent (second revoke reports already revoked)", revokeAgain.status === 200 && revokeAgain.json?.alreadyRevoked === true, `status ${revokeAgain.status}`);
    const codexAfter = await ac(codexC, "read_board", { boardId: "h-board-a", pageId: "page-1" });
    check("revocation is per credential: Codex still works", codexAfter.ok === true, codexAfter.code ?? "");
    const slateAfter = await ac(slateC, "read_component", { viewId: "board:h-board-a", componentId: "h-a1" });
    check("revocation is per credential: Slate AI still works", slateAfter.ok === true, slateAfter.code ?? "");
    const listAfterRevoke = await api("GET", "/api/assistants", A);
    const claudeRow = (listAfterRevoke.json?.credentials ?? []).find((c: any) => c.credentialId === ids.claude);
    check("the listing shows the Claude credential as revoked", claudeRow?.state === "revoked" && claudeRow?.revokedAt !== null, claudeRow?.state ?? "missing");

    // ---- 6. Expiry (real time) ----
    const shortBefore = await ac(shortC, "read_board", { boardId: "h-board-a", pageId: "page-2" });
    check("expiry: the one-minute credential works before it expires", shortBefore.ok === true, shortBefore.code ?? "");
    const waitMs = Math.max(0, shortExpiresAt - Date.now()) + 1500;
    if (waitMs > 0) await sleep(waitMs);
    const shortAfter = await ac(shortC, "read_board", { boardId: "h-board-a", pageId: "page-2" });
    check("expiry: the same token is refused once it has expired", shortAfter.code === "UNAUTHENTICATED", shortAfter.code ?? "");
    const listAfterExpiry = await api("GET", "/api/assistants", A);
    const shortRow = (listAfterExpiry.json?.credentials ?? []).find((c: any) => c.credentialId === ids.short);
    check("the listing shows the short credential as expired", shortRow?.state === "expired", shortRow?.state ?? "missing");
    await shortC.close();

    // ---- 7. Owner account disabled ----
    const dbPath = path.join(temp, "data", "whiteboard", "whiteboard.sqlite");
    const raw = new DatabaseSync(dbPath);
    raw.exec("PRAGMA busy_timeout = 5000");
    raw.prepare("UPDATE student_accounts SET disabled_at = ? WHERE student_id = 'student-a'").run(Date.now());
    raw.close();
    const slateOwnerGone = await ac(slateC, "read_component", { viewId: "board:h-board-a", componentId: "h-a1" });
    check("owner disabled: the Slate AI credential stops working when its owner's account is disabled", slateOwnerGone.code === "UNAUTHENTICATED", slateOwnerGone.code ?? "");
    const codexOwnerGone = await ac(codexC, "read_board", { boardId: "h-board-a", pageId: "page-1" });
    check("owner disabled: the Codex credential stops working too", codexOwnerGone.code === "UNAUTHENTICATED", codexOwnerGone.code ?? "");

    // ---- 8. Audit history ----
    const auditPath = path.join(temp, "data", "view-inspector", "audit.jsonl");
    const auditLines = existsSync(auditPath) ? readFileSync(auditPath, "utf8").split("\n").filter(Boolean) : [];
    const records = auditLines.map((l) => JSON.parse(l));
    const creates = records.filter((r) => r.action === "assistant.credential.create");
    const revokes = records.filter((r) => r.action === "assistant.credential.revoke");
    check("audit: each credential creation is recorded (four creations)", creates.length === 4, `${creates.length} creation records`);
    check("audit: the revocation is recorded", revokes.length >= 1, `${revokes.length} revocation records`);
    const calls = records.filter((r) => r.action === "mcp.call");
    const labelFor = (kind: string) => `assistant:${kind}:${ids[kind]}`;
    const slateLabel = `assistant:slate-ai:${ids.slate}`;
    check("audit: Claude, Codex and Slate AI calls each carry their own identity label", calls.some((r) => r.principal === labelFor("claude")) && calls.some((r) => r.principal === labelFor("codex")) && calls.some((r) => r.principal === slateLabel), "");
    check("audit: the spoofed slate-ai client was recorded as Claude", calls.some((r) => r.principal === labelFor("claude") && r.tool === "list_views"));
    const reasons = new Set(calls.filter((r) => r.allowed === false).map((r) => r.reason));
    const needed = ["ASSISTANT_RECORDS_DENIED", "ASSISTANT_CAPTURE_DENIED", "ASSISTANT_CREDENTIAL_UNKNOWN", "ASSISTANT_CREDENTIAL_MALFORMED", "ASSISTANT_CREDENTIAL_NOT_ASSISTANT", "ASSISTANT_CREDENTIAL_REVOKED", "ASSISTANT_CREDENTIAL_EXPIRED", "ASSISTANT_CREDENTIAL_OWNER_DISABLED"];
    const missing = needed.filter((n) => !reasons.has(n));
    check("audit: every refusal reason in the 9H model appears in the audit history", missing.length === 0, missing.length ? `missing ${missing.join(",")}` : `${needed.length} reasons`);
    const auditText = auditLines.join("\n");
    check("audit: no token, password or secret appears in the audit file", !Object.values(tokens).some((t) => auditText.includes(t)) && !secretsToKeepOut.some((s) => auditText.includes(s)));
    const logText = readFileSync(logPath, "utf8");
    check("server log: no token, password or secret printed", !Object.values(tokens).some((t) => logText.includes(t)) && !secretsToKeepOut.some((s) => logText.includes(s)));
    check("audit: element text never appears in the audit", !auditText.includes(SYNTHETIC));

    for (const c of [claudeC, codexC, slateC]) await c.close().catch(() => undefined);
  } catch (err) {
    check("run completed without an unexpected error", false, String((err as Error).message).slice(0, 200));
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await new Promise((r) => setTimeout(r, 2000));
    }
    for (const dir of cliDirs) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        /* removed with the temp folder if locked */
      }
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
    path.join(EVIDENCE, "PHASE_9H_ASSISTANT_CHECKS.json"),
    JSON.stringify({ banner: BANNER, generatedAt: new Date().toISOString(), total: results.length, passed: results.length - failed, failed, results }, null, 2)
  );
  if (failed) process.exitCode = 1;
  process.exit(process.exitCode ?? 0);
}

/**
 * Real CLI clients (Phase 9H). Each runs in its own throwaway folder with its own configuration, so nothing is written
 * to the user's own Claude or Codex settings. Tokens are passed through the child process environment only.
 * Returns one result per check; a check the CLI cannot perform is reported as such, never as a pass.
 */
function runCliChecks(temp: string, tokens: Record<string, string>, cliDirs: string[]): Array<{ name: string; ok: boolean; detail: string }> {
  const out: Array<{ name: string; ok: boolean; detail: string }> = [];
  const shownOf = (s: string) => s.replace(/fia_[A-Za-z0-9_-]+/g, "fia_***");

  // Claude Code: its own configuration folder (CLAUDE_CONFIG_DIR), so the user's Claude settings are not touched.
  // A user-scope server in that folder is health-checked without the approval a project .mcp.json server needs.
  const claudeDir = path.join(temp, "cli-claude");
  const claudeConfig = path.join(temp, "cli-claude-config");
  mkdirSync(claudeDir, { recursive: true });
  mkdirSync(claudeConfig, { recursive: true });
  cliDirs.push(claudeDir, claudeConfig);
  const claudeEnv = { ...process.env, CLAUDE_CONFIG_DIR: claudeConfig };
  const claudeAdd = spawnSync(
    "claude",
    ["mcp", "add", "--transport", "http", "-s", "user", "foundry-claude", `${BASE}/mcp`, "--header", `Authorization: Bearer ${tokens.claude}`],
    { cwd: claudeDir, env: claudeEnv, encoding: "utf8", timeout: 60_000 }
  );
  out.push({ name: "CLI: Claude Code adds the foundry-claude server in an isolated config folder", ok: claudeAdd.status === 0, detail: `exit ${claudeAdd.status}` });
  const claudeRun = spawnSync("claude", ["mcp", "list"], {
    cwd: claudeDir,
    env: claudeEnv,
    encoding: "utf8",
    timeout: 90_000,
  });
  const claudeText = `${claudeRun.stdout ?? ""}${claudeRun.stderr ?? ""}`;
  out.push({
    name: "CLI: Claude Code finds the foundry-claude server and reads its config",
    ok: claudeText.includes("foundry-claude"),
    detail: shownOf(claudeText.split("\n").filter((l) => l.includes("foundry-claude")).join(" | ")).slice(0, 180) || `exit ${claudeRun.status}`,
  });
  out.push({
    name: "CLI: Claude Code reports the server as connected (health check)",
    ok: /foundry-claude.*Connected/i.test(claudeText),
    detail: /Pending approval/i.test(claudeText) ? "server is pending approval in Claude Code (not connected)" : shownOf(claudeText.split("\n").filter((l) => /foundry-claude/.test(l)).join(" | ")).slice(0, 180),
  });
  out.push({
    name: "CLI: the Claude Code output does not contain the credential",
    ok: !claudeText.includes(tokens.claude),
    detail: "",
  });

  // Codex: an isolated CODEX_HOME, so the user's Codex configuration is not touched.
  const codexHome = path.join(temp, "cli-codex-home");
  mkdirSync(codexHome, { recursive: true });
  cliDirs.push(codexHome);
  const codexEnv = { ...process.env, CODEX_HOME: codexHome, FOUNDRY_CODEX_CREDENTIAL: tokens.codex };
  const codexAdd = spawnSync("codex", ["mcp", "add", "foundry-codex", "--url", `${BASE}/mcp`, "--bearer-token-env-var", "FOUNDRY_CODEX_CREDENTIAL"], {
    env: codexEnv,
    encoding: "utf8",
    timeout: 60_000,
    shell: true,
  });
  out.push({ name: "CLI: Codex adds the foundry-codex server in an isolated CODEX_HOME", ok: codexAdd.status === 0, detail: `exit ${codexAdd.status}` });
  const codexList = spawnSync("codex", ["mcp", "list"], { env: codexEnv, encoding: "utf8", timeout: 60_000, shell: true });
  const codexListText = `${codexList.stdout ?? ""}${codexList.stderr ?? ""}`;
  out.push({
    name: "CLI: Codex lists the foundry-codex server from its own configuration",
    ok: codexList.status === 0 && codexListText.includes("foundry-codex"),
    detail: shownOf(codexListText.split("\n").filter((l) => l.includes("foundry-codex")).join(" | ")).slice(0, 180) || `exit ${codexList.status}`,
  });
  out.push({
    name: "CLI: the Codex output does not contain the credential",
    ok: !codexListText.includes(tokens.codex),
    detail: "",
  });
  return out;
}

main();
