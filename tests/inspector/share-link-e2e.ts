/**
 * Phase 9E — isolated end-to-end check: stable links, owner sharing, expiry, revocation, cross-student isolation,
 * and capture_view on an explicitly selected board.
 *
 * Builds server.ts into a temporary folder and runs it on 127.0.0.1 with its own data. Three synthetic students
 * (A owns board A, B and C are others). Passwords and secrets are generated in memory and never printed.
 * Never touches FOUNDRY/data, the live database, port 3210 or port 3002. The temporary folder is removed.
 *
 * Run: npx tsx tests/inspector/share-link-e2e.ts
 */
import { spawn, spawnSync, type ChildProcess } from "child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes } from "crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { SharedDatabase } from "../../src/server/database/SharedDatabase";
import { createStudentAccount } from "../../src/server/security/studentAccounts";

const FOUNDRY_ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const PORT = 3341;
const BASE = `http://127.0.0.1:${PORT}`;
const EVIDENCE = "evidence/phase-9e-shareable-links";
const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const SECRET = randomBytes(32).toString("hex");
const EDU_TOKEN = randomBytes(24).toString("hex");
const PASSWORDS: Record<string, string> = {
  "student-a": randomBytes(12).toString("hex"),
  "student-b": randomBytes(12).toString("hex"),
  "student-c": randomBytes(12).toString("hex"),
  "student-d": randomBytes(12).toString("hex"),
  "student-e": randomBytes(12).toString("hex"),
};
const NOW = Date.now();
const SYNTHETIC_TEXT = "SYNTHETIC E2E TEXT 9E";

async function seedData(temp: string): Promise<void> {
  mkdirSync(path.join(temp, "data", "whiteboard"), { recursive: true });
  const dbPath = path.join(temp, "data", "whiteboard", "whiteboard.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  const store = new SqliteBoardStore(dbPath);
  await store.initialize();
  for (const id of Object.keys(PASSWORDS)) createStudentAccount(repo, id, PASSWORDS[id], NOW);
  repo.setOwner("e2e-board-a", "student-a", NOW);
  repo.setOwner("e2e-board-b", "student-b", NOW);
  await store.createBoard({ id: "e2e-board-a", title: "Synthetic e2e board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("e2e-board-a", [
    { id: "e2e-a1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: SYNTHETIC_TEXT, pages: [{ id: "page-1", title: "Page one" }] },
    { id: "e2e-a2", type: "sticky", x: 8000, y: 8000, width: 100, height: 80, content: "offscreen", pages: [{ id: "page-1", title: "Page one" }] },
  ] as any);
  await store.createBoard({ id: "e2e-board-b", title: "Synthetic e2e board B", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("e2e-board-b", [{ id: "e2e-b1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "B" }] as any);
  await store.close();
  repo.close();
  const db = new SharedDatabase(path.join(temp, "shared.sqlite"));
  db.initialize();
  (db as any).db?.close?.();
}

function buildBundle(temp: string): string {
  const outDir = path.join(temp, "dist");
  mkdirSync(outDir, { recursive: true });
  // Built under the project build temp folder (antivirus locks new files in the system temp folder).
  const scratch = path.join(FOUNDRY_ROOT, ".build-tmp", `9e-e2e-${randomBytes(4).toString("hex")}`);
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
  const matches = text.match(pattern)?.length ?? 0;
  if (matches !== 1) throw new Error(`expected one all-interfaces listen call in the bundle, found ${matches}`);
  const outfile = path.join(outDir, "server.cjs");
  writeFileSync(outfile, text.replace(pattern, 'listen(PORT, "127.0.0.1"'));
  rmSync(scratch, { recursive: true, force: true });
  cpSync(path.join(FOUNDRY_ROOT, "dist"), outDir, { recursive: true, force: true, filter: (src) => !src.endsWith("server.cjs") && !src.endsWith("server.cjs.map") });
  return outfile;
}

async function waitForServer(timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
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

async function mcpClient(cookie: string | null): Promise<Client> {
  const headers: Record<string, string> = cookie ? { Cookie: `foundry_student=${cookie}` } : {};
  const client = new Client({ name: "mcp-9e-e2e", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers } }));
  return client;
}

async function callTool(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args });
  const text = (res.content as any[]).find((c) => c.type === "text")?.text ?? "{}";
  let env: any = {};
  try {
    env = JSON.parse(text);
  } catch {
    env = {};
  }
  const image = (res.content as any[]).find((c) => c.type === "image");
  return { env, isError: Boolean(res.isError), image: image ? { mimeType: image.mimeType, data: image.data as string } : null };
}

async function academic(route: string, cookie: string | null, headers: Record<string, string>) {
  const res = await fetch(`${BASE}${route}`, { headers: { ...headers, ...(cookie ? { Cookie: `foundry_student=${cookie}` } : {}) } });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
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
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-9e-e2e-"));
  let child: ChildProcess | null = null;
  try {
    await seedData(temp);
    check("seeded three synthetic students and two boards", true, `folder ${path.basename(temp)}`);
    const bundle = buildBundle(temp);
    check("server bundle built into the temporary folder", existsSync(bundle));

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
        FOUNDRY_STUDENT_ID: "student-a",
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

    const cookieA = await login("student-a");
    const cookieB = await login("student-b");
    const cookieC = await login("student-c");
    const cookieD = await login("student-d");
    const cookieE = await login("student-e");
    check("students A to E sign in through the login route", Boolean(cookieA && cookieB && cookieC && cookieD && cookieE));

    // ---- Stable links (owner) ----
    const anon = await mcpClient(null);
    const clientA = await mcpClient(cookieA);
    const clientB = await mcpClient(cookieB);
    const clientC = await mcpClient(cookieC);
    const clientD = await mcpClient(cookieD);
    const clientE = await mcpClient(cookieE);
    try {
      const boardLink = await callTool(clientA, "resolve_view_link", { link: "foundry-view:board:e2e-board-a" });
      check("link: owner resolves a board link", boardLink.env.resolved === true && boardLink.env.link === "foundry-view:board:e2e-board-a", boardLink.env.code ?? "");
      const pageLink = await callTool(clientA, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      check("link: owner resolves a page link", pageLink.env.resolved === true && pageLink.env.pageId === "page-1");
      const compLink = await callTool(clientA, "resolve_view_link", { link: "board:e2e-board-a/component:e2e-a2" });
      check("link: owner resolves a component link (offscreen element)", compLink.env.resolved === true && compLink.env.componentId === "e2e-a2");
      const missingComp = await callTool(clientA, "resolve_view_link", { link: "board:e2e-board-a/component:no-such" });
      check("link: missing component on an own board is reported as not found", missingComp.env.code === "COMPONENT_NOT_FOUND");
      const appLink = await callTool(clientA, "resolve_view_link", { link: "foundry-view:app:courses" });
      check("link: owner resolves an application panel link", appLink.env.resolved === true && appLink.env.section === "courses");
      const badLink = await callTool(clientA, "resolve_view_link", { link: "foundry-view:app:admin" });
      check("link: unknown form refused as INVALID_LINK", badLink.env.code === "INVALID_LINK");
      const anonLink = await callTool(anon, "resolve_view_link", { link: "foundry-view:board:e2e-board-a" });
      check("link: anonymous resolution refused", anonLink.env.code === "UNAUTHENTICATED");

      // Before any share: B is refused, and a link to A is the same answer as a link to nothing.
      const bBefore = await callTool(clientB, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      const bUnknown = await callTool(clientB, "resolve_view_link", { link: "foundry-view:board:e2e-no-such-board/page:page-1" });
      check("link: B refused a page on A, same answer as an unknown board", bBefore.env.code === "VIEW_NOT_AVAILABLE" && bBefore.env.message === bUnknown.env.message);
      const bComp = await callTool(clientB, "resolve_view_link", { link: "board:e2e-board-a/component:e2e-a1" });
      check("link: B refused a component on A", bComp.env.code === "VIEW_NOT_AVAILABLE");

      // ---- Sharing: owner-only list, create, expiry and revocation ----
      const notOwnerList = await api("GET", "/api/boards/e2e-board-a/shares", cookieB);
      check("share: B cannot list A's shares", notOwnerList.status === 403, `status ${notOwnerList.status}`);
      const anonList = await api("GET", "/api/boards/e2e-board-a/shares", null);
      check("share: anonymous cannot list shares", anonList.status === 401, `status ${anonList.status}`);

      const shareB = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-b" });
      check("share: owner A shares board A with B (no expiry)", shareB.status === 201 && shareB.json?.share?.state === "active", `status ${shareB.status}`);
      const grantB = shareB.json?.share?.grantId as string;

      const notOwnerShare = await api("POST", "/api/boards/e2e-board-a/shares", cookieB, { granteeStudentId: "student-c" });
      check("share: B cannot share board A onward", notOwnerShare.status === 403, `status ${notOwnerShare.status}`);
      const selfShare = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-a" });
      check("share: owner cannot share with themselves", selfShare.status === 400, `status ${selfShare.status}`);
      const ghost = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-nobody" });
      check("share: unknown grantee refused", ghost.status === 404, `status ${ghost.status}`);
      const badExpiry = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-c", expiresInMinutes: 0 });
      check("share: zero-minute expiry refused", badExpiry.status === 400, `status ${badExpiry.status}`);

      // B now reads A through the existing HTTP gate and through links and MCP.
      const bHttp = await api("GET", "/api/board?boardId=e2e-board-a", cookieB);
      check("share: B reads board A after the share (HTTP)", bHttp.status === 200, `status ${bHttp.status}`);
      const bLink = await callTool(clientB, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      check("share: B resolves a page link on A after the share", bLink.env.resolved === true, bLink.env.code ?? "");
      const bRead = await callTool(clientB, "read_board", { boardId: "e2e-board-a" });
      check("share: B reads A through MCP and sees access GRANT", bRead.env.view?.access === "GRANT", bRead.env.code ?? bRead.env.view?.access ?? "");
      check("share: B still gets no element text", !JSON.stringify(bRead.env).includes(SYNTHETIC_TEXT));
      const bWrite = await api("POST", "/api/boards/e2e-board-a/shares", cookieB, { granteeStudentId: "student-c" });
      check("share: a grant does not give write or share rights", bWrite.status === 403);

      // Expiry: C gets a one-minute share.
      const shareC = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-c", expiresInMinutes: 1 });
      check("share: owner gives C a one-minute share", shareC.status === 201 && Boolean(shareC.json?.share?.expiresAt));
      const grantC = shareC.json?.share?.grantId as string;
      const cBefore = await api("GET", "/api/board?boardId=e2e-board-a", cookieC);
      check("expiry: C reads A while the share is live", cBefore.status === 200, `status ${cBefore.status}`);

      const listed = await api("GET", "/api/boards/e2e-board-a/shares", cookieA);
      const rowsByGrant = new Map<string, any>((listed.json?.shares ?? []).map((s: any) => [s.grantId, s]));
      check("share list: owner sees both shares with state", listed.status === 200 && rowsByGrant.get(grantB)?.state === "active" && rowsByGrant.get(grantC)?.state === "active");

      // ---- Revocation (B) ----
      const revokeNotOwner = await api("POST", `/api/boards/e2e-board-a/shares/${grantB}/revoke`, cookieB);
      check("revoke: B cannot revoke A's share", revokeNotOwner.status === 403, `status ${revokeNotOwner.status}`);
      const revoke = await api("POST", `/api/boards/e2e-board-a/shares/${grantB}/revoke`, cookieA);
      check("revoke: owner revokes B's share", revoke.status === 200 && revoke.json?.revoked === true, `status ${revoke.status}`);
      const bAfter = await api("GET", "/api/board?boardId=e2e-board-a", cookieB);
      check("revoke: B is refused A over HTTP after revocation", bAfter.status === 403, `status ${bAfter.status}`);
      const bLinkAfter = await callTool(clientB, "resolve_view_link", { link: "foundry-view:board:e2e-board-a" });
      check("revoke: B's link to A is refused", bLinkAfter.env.code === "VIEW_NOT_AVAILABLE");
      const bReadAfter = await callTool(clientB, "read_board", { boardId: "e2e-board-a" });
      check("revoke: B's MCP read is refused with the same answer as unknown", bReadAfter.env.code === "VIEW_NOT_AVAILABLE" && bReadAfter.env.message === bUnknown.env.message);
      const revokeAgain = await api("POST", `/api/boards/e2e-board-a/shares/${grantB}/revoke`, cookieA);
      check("revoke: revoking twice is harmless", revokeAgain.status === 200 && revokeAgain.json?.alreadyRevoked === true);
      const revokeUnknown = await api("POST", `/api/boards/e2e-board-a/shares/not-a-real-grant/revoke`, cookieA);
      check("revoke: unknown share on own board is not found", revokeUnknown.status === 404);

      // ---- Cross-student isolation: C can read only through its own share, and never sees B's ----
      const cFinal = await api("GET", "/api/board?boardId=e2e-board-b", cookieC);
      check("isolation: C is refused board B (never shared)", cFinal.status === 403, `status ${cFinal.status}`);
      const cList = await callTool(clientC, "list_views");
      const cIds = (cList.env.views ?? []).map((v: any) => v.viewId);
      check("isolation: C's view list has A (shared) and not B", cIds.includes("board:e2e-board-a") && !cIds.includes("board:e2e-board-b"));
      const bOwnList = await api("GET", "/api/boards/e2e-board-b/shares", cookieA);
      check("isolation: A cannot list shares on board B", bOwnList.status === 403, `status ${bOwnList.status}`);

      // ---- capture_view on an explicitly selected board ----
      const capA = await callTool(clientA, "capture_view", { viewId: "board:e2e-board-a", width: 640, height: 400 });
      // The client bundle carries the board-canvas marker (data-board-canvas="true", Canvas.tsx), so the owner gets
      // an image of the board canvas only. The image is saved as isolated test data for inspection.
      const pngHead = capA.image ? Buffer.from(capA.image.data, "base64").subarray(0, 8).toString("hex") : "";
      check("capture: owner gets a PNG of the selected board canvas", capA.image?.mimeType === "image/png" && pngHead === "89504e470d0a1a0a", capA.env.code ?? "");
      check("capture: the image carries the isolated-data banner", capA.env.image?.banner === BANNER, String(capA.env.image?.banner ?? ""));
      if (capA.image) writeFileSync(path.join(EVIDENCE, "capture-view-board-isolated-test-data.png"), Buffer.from(capA.image.data, "base64"));
      const capB = await callTool(clientB, "capture_view", { viewId: "board:e2e-board-a", width: 640, height: 400 });
      check("capture: B (no longer shared) gets no image of A", capB.image === null && capB.env.code === "VIEW_NOT_AVAILABLE", capB.env.code ?? "");
      const capAnon = await callTool(anon, "capture_view", { viewId: "board:e2e-board-a" });
      check("capture: anonymous gets no image", capAnon.image === null && capAnon.env.code === "UNAUTHENTICATED");
      const capApp = await callTool(clientA, "capture_view", { viewId: "app:courses" });
      check("capture: application panels are not captured", capApp.image === null && capApp.env.code === "INVALID_ARGUMENT");

      // Wait out C's one-minute share, then confirm it stops working.
      const waitMs = Math.max(0, Date.parse(shareC.json.share.expiresAt) - Date.now() + 2000);
      await new Promise((r) => setTimeout(r, waitMs));
      const cExpired = await api("GET", "/api/board?boardId=e2e-board-a", cookieC);
      check("expiry: C is refused A after the share expires (HTTP)", cExpired.status === 403, `status ${cExpired.status}`);
      const cExpiredMcp = await callTool(clientC, "read_board", { boardId: "e2e-board-a" });
      check("expiry: C's MCP read is refused after expiry", cExpiredMcp.env.code === "VIEW_NOT_AVAILABLE");
      const listedAfter = await api("GET", "/api/boards/e2e-board-a/shares", cookieA);
      const cRow = (listedAfter.json?.shares ?? []).find((s: any) => s.grantId === grantC);
      check("expiry: owner's list shows C's share as expired", cRow?.state === "expired", cRow?.state ?? "missing");

      // ---- Page and component grants: one page or one component, never the whole board ----
      const pageShare = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-d", resource: { kind: "page", id: "page-1" } });
      check("resource: owner shares page-1 with D", pageShare.status === 201 && pageShare.json?.share?.resource?.kind === "page" && pageShare.json?.share?.resource?.id === "page-1", `status ${pageShare.status}`);
      const grantPage = pageShare.json?.share?.grantId as string;
      const dPageLink = await callTool(clientD, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      check("resource: D resolves page-1 through the page grant", dPageLink.env.resolved === true && dPageLink.env.access === "RESOURCE_GRANT", dPageLink.env.code ?? "");
      const dCompLink = await callTool(clientD, "resolve_view_link", { link: "board:e2e-board-a/component:e2e-a2" });
      check("resource: D resolves a component on page-1 through the page grant", dCompLink.env.resolved === true, dCompLink.env.code ?? "");
      const dBoardLink = await callTool(clientD, "resolve_view_link", { link: "foundry-view:board:e2e-board-a" });
      check("resource: D is refused the whole board by a page grant", dBoardLink.env.code === "VIEW_NOT_AVAILABLE");
      const dOtherPage = await callTool(clientD, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-2" });
      check("resource: D is refused a page the grant does not name", dOtherPage.env.code === "VIEW_NOT_AVAILABLE");
      const dPageRead = await callTool(clientD, "read_board", { boardId: "e2e-board-a", pageId: "page-1" });
      const dPageIds = ((dPageRead.env.elements ?? []) as any[]).map((e) => e.id).sort().join(",");
      check("resource: D reads page-1, including the offscreen element", dPageRead.env.view?.access === "RESOURCE_GRANT" && dPageIds === "e2e-a1,e2e-a2", dPageRead.env.code ?? dPageIds);
      check("resource: D gets no element text from page-1", !JSON.stringify(dPageRead.env).includes(SYNTHETIC_TEXT));
      const dWholeBoard = await callTool(clientD, "read_board", { boardId: "e2e-board-a" });
      check("resource: D cannot read the whole board through MCP", dWholeBoard.env.code === "VIEW_NOT_AVAILABLE");
      const dHttp = await api("GET", "/api/board?boardId=e2e-board-a", cookieD);
      check("resource: D is refused the board over HTTP (a page grant is not board access)", dHttp.status === 403, `status ${dHttp.status}`);
      const dCapture = await callTool(clientD, "capture_view", { viewId: "board:e2e-board-a" });
      check("resource: a page grant gives no capture of the board", dCapture.image === null && dCapture.env.code === "VIEW_NOT_AVAILABLE");
      const dShareOn = await api("POST", "/api/boards/e2e-board-a/shares", cookieD, { granteeStudentId: "student-e" });
      check("resource: D cannot share onward", dShareOn.status === 403, `status ${dShareOn.status}`);
      const badResource = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-e", resource: { kind: "board", id: "x" } });
      check("resource: an unknown resource kind is refused", badResource.status === 400 && badResource.json?.code === "INVALID_RESOURCE", `status ${badResource.status}`);

      const compShare = await api("POST", "/api/boards/e2e-board-a/shares", cookieA, { granteeStudentId: "student-e", resource: { kind: "component", id: "e2e-a1" } });
      check("resource: owner shares component e2e-a1 with E", compShare.status === 201, `status ${compShare.status}`);
      const eOwn = await callTool(clientE, "resolve_view_link", { link: "board:e2e-board-a/component:e2e-a1" });
      check("resource: E resolves the granted component", eOwn.env.resolved === true && eOwn.env.access === "RESOURCE_GRANT", eOwn.env.code ?? "");
      const eOther = await callTool(clientE, "resolve_view_link", { link: "board:e2e-board-a/component:e2e-a2" });
      check("resource: E is refused a different component", eOther.env.code === "VIEW_NOT_AVAILABLE");
      const ePage = await callTool(clientE, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      check("resource: E is refused the page that holds its component", ePage.env.code === "VIEW_NOT_AVAILABLE");
      const eComponent = await callTool(clientE, "read_component", { viewId: "board:e2e-board-a", componentId: "e2e-a1" });
      check("resource: E reads the component without connections", eComponent.env.component?.id === "e2e-a1" && JSON.stringify(eComponent.env.connections?.relationships ?? []) === "[]" && !JSON.stringify(eComponent.env).includes(SYNTHETIC_TEXT));
      const eComponentOther = await callTool(clientE, "read_component", { viewId: "board:e2e-board-a", componentId: "e2e-a2" });
      check("resource: E is refused reading a different component", eComponentOther.env.code === "VIEW_NOT_AVAILABLE");

      // Revocation of D's page grant takes effect at once, and the audit names the revoked grant.
      const revokePage = await api("POST", `/api/boards/e2e-board-a/shares/${grantPage}/revoke`, cookieA);
      check("resource: owner revokes D's page share", revokePage.status === 200 && revokePage.json?.revoked === true, `status ${revokePage.status}`);
      const dAfter = await callTool(clientD, "resolve_view_link", { link: "foundry-view:board:e2e-board-a/page:page-1" });
      check("resource: D's page link is refused after revocation", dAfter.env.code === "VIEW_NOT_AVAILABLE");
      const dAfterRead = await callTool(clientD, "read_board", { boardId: "e2e-board-a", pageId: "page-1" });
      check("resource: D's page read is refused after revocation with the same answer", dAfterRead.env.code === "VIEW_NOT_AVAILABLE" && dAfterRead.env.message === dAfter.env.message);
      const listedRes = await api("GET", "/api/boards/e2e-board-a/shares", cookieA);
      const pageRow = (listedRes.json?.shares ?? []).find((s: any) => s.grantId === grantPage);
      check("resource: the share list names the page and shows it revoked", pageRow?.state === "revoked" && pageRow?.resource?.kind === "page" && pageRow?.resource?.id === "page-1", JSON.stringify(pageRow?.resource ?? null));
      // ---- Academic student routes (Phase 9E stabilization): a browser needs a verified 9B session for the mapped student ----
      const academicRoute = "/api/academic/student/packages";
      const sameOrigin = { "sec-fetch-site": "same-origin" };
      const aNoCookie = await academic(academicRoute, null, sameOrigin);
      check("academic: a same-origin request without a session is refused (401)", aNoCookie.status === 401, `status ${aNoCookie.status}`);
      const aAnon = await academic(academicRoute, null, {});
      check("academic: an anonymous request is refused (401)", aAnon.status === 401, `status ${aAnon.status}`);
      const aA = await academic(academicRoute, cookieA, sameOrigin);
      check("academic: the mapped student with a 9B session gets the feed (200)", aA.status === 200 && aA.json?.ok !== false, `status ${aA.status}`);
      const aB = await academic(academicRoute, cookieB, sameOrigin);
      check("academic: a different signed-in student is refused (403 STUDENT_NOT_MAPPED)", aB.status === 403 && aB.json?.code === "STUDENT_NOT_MAPPED", `status ${aB.status} ${aB.json?.code ?? ""}`);
      const aD = await academic(academicRoute, cookieD, sameOrigin);
      check("academic: another signed-in student with a page grant is refused (403)", aD.status === 403 && aD.json?.code === "STUDENT_NOT_MAPPED", `status ${aD.status}`);
      const bridgeOk = await academic(academicRoute, null, { "x-education-bridge-token": EDU_TOKEN });
      check("academic: the Slate bridge with the shared token gets the feed (200)", bridgeOk.status === 200, `status ${bridgeOk.status}`);
      const bridgeBad = await academic(academicRoute, null, { "x-education-bridge-token": "wrong-token-synthetic" });
      check("academic: a wrong bridge token is refused (401)", bridgeBad.status === 401, `status ${bridgeBad.status}`);
      const artifactsA = await academic("/api/academic/student/artifacts", cookieA, sameOrigin);
      check("academic: the student's own artifact list works through the same gate (200)", artifactsA.status === 200, `status ${artifactsA.status}`);
      const artifactsB = await academic("/api/academic/student/artifacts", cookieB, sameOrigin);
      check("academic: artifact routes refuse a different student (403)", artifactsB.status === 403, `status ${artifactsB.status}`);
      const relogin = await login("student-a");
      const logout = await fetch(`${BASE}/api/auth/student/logout`, { method: "POST", headers: { Cookie: `foundry_student=${relogin}` } });
      check("academic: logout succeeds", logout.status === 200, `status ${logout.status}`);
      const afterLogout = await academic(academicRoute, relogin, sameOrigin);
      check("academic: a logged-out session is refused (401)", afterLogout.status === 401, `status ${afterLogout.status}`);
    } finally {
      await anon.close();
      await clientA.close();
      await clientB.close();
      await clientC.close();
      await clientD.close();
      await clientE.close();
    }

    const auditPath = path.join(temp, "data", "view-inspector", "audit.jsonl");
    const auditText = existsSync(auditPath) ? readFileSync(auditPath, "utf8") : "";
    const audit = auditText.trim() ? auditText.trim().split("\n").map((l) => JSON.parse(l)) : [];
    check("audit: share creation and revocation are recorded", audit.some((l) => l.action === "board.share.create") && audit.some((l) => l.action === "board.share.revoke"));
    check("audit: tool denials are recorded with a reason", audit.some((l) => l.action === "mcp.call" && l.allowed === false && typeof l.reason === "string"));
    check("audit: a revoked resource grant is recorded with its real reason", audit.some((l) => l.action === "mcp.call" && l.allowed === false && l.reason === "GRANT_REVOKED"));
    check("audit: no element text, passwords or secrets in the audit", !auditText.includes(SYNTHETIC_TEXT) && !Object.values(PASSWORDS).some((p) => auditText.includes(p)) && !auditText.includes(SECRET));
    const logText = readFileSync(logPath, "utf8");
    check("server log: no passwords or secrets printed", !Object.values(PASSWORDS).some((p) => logText.includes(p)) && !logText.includes(SECRET));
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
    path.join(EVIDENCE, "PHASE_9E_E2E_CHECKS.json"),
    JSON.stringify({ banner: BANNER, generatedAt: new Date().toISOString(), total: results.length, passed: results.length - failed, failed, results }, null, 2)
  );
  if (failed) process.exitCode = 1;
}

main();
