/**
 * Phase 9D — isolated end-to-end check of the real server bundle with the MCP endpoint enabled.
 *
 * Builds server.ts into a temporary folder, starts it on 127.0.0.1 with its data in that folder, seeds synthetic
 * students and boards there, and calls the MCP endpoint and the existing HTTP board gate over real HTTP.
 * Never touches FOUNDRY/data, the live database, port 3210 or port 3002. Generated passwords and secrets stay in
 * memory and are never printed. The temporary folder is removed at the end.
 *
 * Run: npx tsx tests/inspector/mcp-isolated-e2e.ts
 */
import { spawn, spawnSync, type ChildProcess } from "child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync, cpSync } from "fs";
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
import { TOOL_NAMES } from "../../src/server/inspector/mcp/viewTools";

const FOUNDRY_ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const PORT = 3340;
const BASE = `http://127.0.0.1:${PORT}`;
const EVIDENCE = "evidence/phase-9d-mcp-integration";
const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const SECRET = randomBytes(32).toString("hex");
const EDU_TOKEN = randomBytes(24).toString("hex");
const PASSWORD_A = randomBytes(12).toString("hex");
const PASSWORD_B = randomBytes(12).toString("hex");
const NOW = Date.now();

async function seedData(temp: string): Promise<void> {
  mkdirSync(path.join(temp, "data", "whiteboard"), { recursive: true });
  const repo = new BoardAccessRepository(path.join(temp, "data", "whiteboard", "whiteboard.sqlite"));
  const store = new SqliteBoardStore(path.join(temp, "data", "whiteboard", "whiteboard.sqlite"));
  await store.initialize();
  createStudentAccount(repo, "student-a", PASSWORD_A, NOW);
  createStudentAccount(repo, "student-b", PASSWORD_B, NOW);
  repo.setOwner("e2e-board-a", "student-a", NOW);
  repo.setOwner("e2e-board-b", "student-b", NOW);
  await store.createBoard({ id: "e2e-board-a", title: "Synthetic e2e board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("e2e-board-a", [
    { id: "e2e-a1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: "SYNTHETIC E2E TEXT" },
    { id: "e2e-a2", type: "sticky", x: 8000, y: 8000, width: 100, height: 80, content: "offscreen" },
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
  // Antivirus locks new files in the system temp folder, so the bundle is written under the project build
  // temp folder (as scripts/build-foundry.mjs does), then copied into the isolated folder and removed.
  const scratch = path.join(FOUNDRY_ROOT, ".build-tmp", `9d-e2e-${randomBytes(4).toString("hex")}`);
  mkdirSync(scratch, { recursive: true });
  const built = path.join(scratch, "server.cjs");
  const esbuild = path.join(FOUNDRY_ROOT, "node_modules", ".bin", "esbuild.cmd");
  const res = spawnSync(
    esbuild,
    ["server.ts", "--bundle", "--platform=node", "--format=cjs", "--packages=external", `--outfile=${built}`, "--log-level=warning"],
    { cwd: FOUNDRY_ROOT, shell: true, encoding: "utf8" }
  );
  if (res.status !== 0) throw new Error(`bundle failed: ${(res.stderr || res.stdout || "").slice(0, 400)}`);
  // Loopback-only listen, in the isolated copy only. The live bundle and the live dist are untouched.
  const text = readFileSync(built, "utf8");
  const pattern = /listen\(PORT, "0\.0\.0\.0"/g;
  const matches = text.match(pattern)?.length ?? 0;
  if (matches !== 1) throw new Error(`expected one all-interfaces listen call in the bundle, found ${matches}`);
  const outfile = path.join(outDir, "server.cjs");
  writeFileSync(outfile, text.replace(pattern, 'listen(PORT, "127.0.0.1"'));
  rmSync(scratch, { recursive: true, force: true });
  // Serve the client as built (static files only), copied into the isolated folder.
  cpSync(path.join(FOUNDRY_ROOT, "dist"), outDir, { recursive: true, force: true, filter: (src) => !src.endsWith("server.cjs") && !src.endsWith("server.cjs.map") });
  return outfile;
}

async function waitForServer(timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(`${BASE}/api/auth/student/session`);
      if (res.status === 200) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function cookieFrom(res: Response): string | null {
  const raw = res.headers.get("set-cookie") || "";
  const m = /foundry_student=([^;]+)/.exec(raw);
  return m ? m[1] : null;
}

async function mcpClient(cookie: string | null): Promise<Client> {
  const headers: Record<string, string> = cookie ? { Cookie: `foundry_student=${cookie}` } : {};
  const client = new Client({ name: "mcp-9d-e2e", version: "0.0.0" });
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
  return { env, isError: Boolean(res.isError) };
}

async function main(): Promise<void> {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-9d-e2e-"));
  let child: ChildProcess | null = null;
  try {
    await seedData(temp);
    check("seeded synthetic students and boards in the temporary folder", true, `folder ${path.basename(temp)}`);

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

    const logText = readFileSync(logPath, "utf8");
    check("server reports the MCP endpoint mounted", /MCP endpoint mounted at \/mcp/.test(logText));

    // Sign in through the real login route, exactly as a browser would. The password is never logged.
    const loginA = await fetch(`${BASE}/api/auth/student/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId: "student-a", password: PASSWORD_A }) });
    const cookieA = cookieFrom(loginA);
    check("student A signs in through the login route", loginA.status === 200 && Boolean(cookieA), `status ${loginA.status}`);
    const loginB = await fetch(`${BASE}/api/auth/student/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId: "student-b", password: PASSWORD_B }) });
    const cookieB = cookieFrom(loginB);
    check("student B signs in through the login route", loginB.status === 200 && Boolean(cookieB), `status ${loginB.status}`);

    // Existing HTTP board gate, for comparison.
    const httpA = await fetch(`${BASE}/api/board?boardId=e2e-board-a`, { headers: { Cookie: `foundry_student=${cookieA}` } });
    const httpBOnA = await fetch(`${BASE}/api/board?boardId=e2e-board-a`, { headers: { Cookie: `foundry_student=${cookieB}` } });
    check("existing HTTP gate: owner A reads board A", httpA.status === 200, `status ${httpA.status}`);
    check("existing HTTP gate: B is refused board A", httpBOnA.status === 403, `status ${httpBOnA.status}`);

    const anon = await mcpClient(null);
    const clientA = await mcpClient(cookieA);
    const clientB = await mcpClient(cookieB);
    try {
      const tools = await clientA.listTools();
      check("MCP lists the ten tools", JSON.stringify(tools.tools.map((t) => t.name).sort()) === JSON.stringify([...TOOL_NAMES].sort()));

      const anonOut = await callTool(anon, "list_views");
      check("MCP: anonymous call refused", anonOut.env.code === "UNAUTHENTICATED", anonOut.env.code);

      const list = await callTool(clientA, "list_views");
      const ids = (list.env.views ?? []).map((v: any) => v.viewId);
      check("MCP: A lists own board, not B's", ids.includes("board:e2e-board-a") && !ids.includes("board:e2e-board-b"));

      const readA = await callTool(clientA, "read_board", { boardId: "e2e-board-a" });
      const far = (readA.env.elements ?? []).find((e: any) => e.id === "e2e-a2");
      check("MCP: A reads board A with the offscreen element", Boolean(far) && far.x === 8000, far ? `x=${far.x}` : "missing");
      check("MCP: element text never returned", !JSON.stringify(readA.env).includes("SYNTHETIC E2E TEXT"));
      check("MCP: result carries untrusted-data marking and a timestamp", readA.env.trust === "untrusted-data" && Boolean(readA.env.generatedAt));

      const deniedB = await callTool(clientB, "read_board", { boardId: "e2e-board-a" });
      const unknownB = await callTool(clientB, "read_board", { boardId: "e2e-no-such-board" });
      check("MCP: B refused board A, same answer as unknown", deniedB.env.code === "VIEW_NOT_AVAILABLE" && deniedB.env.message === unknownB.env.message);

      const capture = await callTool(clientA, "capture_view", { viewId: "board:e2e-board-a" });
      check("MCP: capture reports unavailable in this deployment", capture.env.code === "CAPTURE_UNAVAILABLE", capture.env.code);

      const state = await callTool(clientA, "get_view_state", { viewId: "board:e2e-board-a" });
      check("MCP: get_view_state reports ownership", state.env.isOwner === true && state.env.writable === true);

      const sel = await callTool(clientA, "get_selection", { viewId: "board:e2e-board-a" });
      check("MCP: selection reported unavailable on the server", sel.env.available === false);
    } finally {
      await anon.close();
      await clientA.close();
      await clientB.close();
    }

    const auditPath = path.join(temp, "data", "view-inspector", "audit.jsonl");
    const audit = existsSync(auditPath) ? readFileSync(auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
    check("audit file written in the temporary folder", audit.length > 0, `${audit.length} lines`);
    check("audit has tool calls, including denials", audit.some((l) => l.action === "mcp.call" && l.allowed === true) && audit.some((l) => l.action === "mcp.call" && l.allowed === false));
    check("audit holds no element text", !readFileSync(auditPath, "utf8").includes("SYNTHETIC E2E TEXT"));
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
  writeFileSync(path.join(EVIDENCE, "PHASE_9D_E2E_CHECKS.json"), JSON.stringify({ generatedAt: new Date().toISOString(), total: results.length, passed: results.length - failed, failed, results }, null, 2));
  if (failed) process.exitCode = 1;
}

main();
