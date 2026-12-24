/**
 * Phase 9C — View Inspector browser verification (isolated).
 *
 * Runs against a COPY of the built FOUNDRY server bound to 127.0.0.1:3320, started from a temporary folder
 * that holds only synthetic stores. It does not touch the live server (3210), the live stores under data/,
 * or the production database. The copy's bind address is changed from 0.0.0.0 to 127.0.0.1; the live bundle
 * is not modified.
 *
 * Run:  npx tsx tests/inspector/browser-verification.ts
 * Output: review-evidence/phase-9c-inspector-core/PHASE_9C_BROWSER_CHECKS.json and screenshots.
 *
 * Passwords and secrets are generated in this process, used in memory, and never printed or written.
 */
import { chromium, type Browser, type APIRequestContext, type Page } from "playwright";
import { spawn, type ChildProcess } from "child_process";
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { createHash, randomBytes } from "crypto";

import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SharedDatabase } from "../../src/server/database/SharedDatabase";
import { createStudentAccount } from "../../src/server/security/studentAccounts";
import { inspectBoards } from "../../src/server/inspector/boardInspector";
import { inspectAppState } from "../../src/server/inspector/appStateInspector";
import { inspectStructureForViewer, inspectStructure } from "../../src/server/inspector/structuralInspector";
import {
  captureViewport,
  capturePanel,
  InspectionRefusedError,
  type ViewerGate,
} from "../../src/server/inspector/visualInspector";
import type { InspectionLayer } from "../../src/server/inspector/inspectorCore";
import type { Principal } from "../../src/server/security/viewInspectorAccess";

const FOUNDRY_ROOT = process.cwd(); // run from the repository root
const EVIDENCE = "evidence/phase-9c-inspector-core";
const PORT = 3320;
const BASE = `http://127.0.0.1:${PORT}`;
const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const NOW = Date.now();
const CLIENT_BUILD = process.env.FOUNDRY_9C_CLIENT_BUILD || path.join(os.tmpdir(), "foundry-9c-client");

interface Check {
  layer: string;
  id: string;
  pass: boolean;
  detail: string;
}
const checks: Check[] = [];
function check(layer: string, id: string, pass: boolean, detail: string): void {
  checks.push({ layer, id, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  [${layer}] ${id} — ${detail}`);
}

const SYNTHETIC = {
  studentA: "student-iso-a",
  studentB: "student-iso-b",
  boardA: "board-iso-a",
  boardB: "board-iso-b",
  boardShared: "board-iso-shared",
  stickyText: "ISOLATED SYNTHETIC STICKY NOTE",
  courseA: "course-iso-a",
  courseB: "course-iso-b",
  assignmentA: "asg-iso-a",
  documentA: "doc-iso-a",
  privateNote: "ISOLATED SYNTHETIC PRIVATE DESCRIPTION",
};

function patchBind(file: string): void {
  const buf = readFileSync(file);
  const needle = Buffer.from('listen(PORT, "0.0.0.0"');
  const first = buf.indexOf(needle);
  if (first < 0 || buf.indexOf(needle, first + 1) >= 0) {
    throw new Error("Bind string was not found exactly once in the server copy.");
  }
  const replacement = Buffer.from('listen(PORT, "127.0.0.1"');
  writeFileSync(file, Buffer.concat([buf.subarray(0, first), replacement, buf.subarray(first + needle.length)]));
}

async function seed(dataDir: string, pwA: string, pwB: string): Promise<void> {
  mkdirSync(path.join(dataDir, "whiteboard"), { recursive: true });
  const wbPath = path.join(dataDir, "whiteboard", "whiteboard.sqlite");
  const store = new SqliteBoardStore(wbPath);
  await store.initialize();
  const repo = new BoardAccessRepository(wbPath);
  createStudentAccount(repo, SYNTHETIC.studentA, pwA, NOW);
  createStudentAccount(repo, SYNTHETIC.studentB, pwB, NOW);

  const boards: Array<{ id: string; title: string; owner: string; elements: any[] }> = [
    {
      id: SYNTHETIC.boardA,
      title: "Synthetic board A",
      owner: SYNTHETIC.studentA,
      elements: [
        { id: "el-a-sticky", type: "sticky", x: 120, y: 90, width: 220, height: 160, content: SYNTHETIC.stickyText, pageId: "page-1", pages: [{ id: "page-1", title: "Week 1" }] },
        { id: "el-a-far", type: "sticky", x: 4200, y: 3100, width: 220, height: 160, content: "off-screen", pageId: "page-1", pages: [{ id: "page-1", title: "Week 1" }] },
      ],
    },
    { id: SYNTHETIC.boardB, title: "Synthetic board B", owner: SYNTHETIC.studentB, elements: [{ id: "el-b-1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: "B only" }] },
    { id: SYNTHETIC.boardShared, title: "Synthetic shared board", owner: SYNTHETIC.studentB, elements: [{ id: "el-s-1", type: "sticky", x: 10, y: 10, width: 100, height: 80, content: "shared" }] },
  ];
  for (const b of boards) {
    await store.createBoard({ id: b.id, title: b.title, created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
    await store.replaceBoardElements(b.id, b.elements as any);
    repo.setOwner(b.id, b.owner, NOW);
  }
  repo.createGrant({ grantId: "grant-iso-shared-to-a", boardId: SYNTHETIC.boardShared, granteeStudentId: SYNTHETIC.studentA, expiresAt: null, nowMs: NOW });

  const db = new SharedDatabase(path.join(dataDir, "foundry_shared.sqlite"));
  db.initialize();
  db.upsertCourse({ id: SYNTHETIC.courseA, code: "ISO-101", name: "Synthetic course A", term: "Test term", instructor: "Synthetic Staff", currentGrade: 91, letterGrade: "A", active: true, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("courses", SYNTHETIC.courseA, SYNTHETIC.studentA);
  db.upsertCourse({ id: SYNTHETIC.courseB, code: "ISO-202", name: "Synthetic course B", term: "Test term", active: true, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("courses", SYNTHETIC.courseB, SYNTHETIC.studentB);
  db.upsertAssignment({ id: SYNTHETIC.assignmentA, courseId: SYNTHETIC.courseA, title: "Synthetic essay A", description: SYNTHETIC.privateNote, dueDate: "2026-12-30", status: "in_progress", progress: 40, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("assignments", SYNTHETIC.assignmentA, SYNTHETIC.studentA);
  db.upsertDocument({ id: SYNTHETIC.documentA, name: "Synthetic notes A", sourceType: "local", mimeType: "text/plain", workspaceId: null, courseId: SYNTHETIC.courseA, assignmentId: null, filePath: "E:/synthetic/private/notes.txt", fileSize: 12, tags: ["private-tag"], extractionStatus: "extracted", indexingStatus: "indexed", revision: 1, sourceUrl: null, googleFileId: null, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("documents", SYNTHETIC.documentA, SYNTHETIC.studentA);
  await releaseHandles(store, repo, db);
}

/** Closes SQLite connections opened by this process, so the isolated folder can be removed on Windows. */
async function releaseHandles(...handles: unknown[]): Promise<void> {
  for (const handle of handles) {
    const h = handle as { close?: () => unknown; db?: { close?: () => void } };
    try {
      if (typeof h.close === "function") await h.close();
      else if (h.db && typeof h.db.close === "function") h.db.close();
    } catch {
      // already closed
    }
  }
}

async function stateHash(dataDir: string): Promise<string> {
  const wbPath = path.join(dataDir, "whiteboard", "whiteboard.sqlite");
  const store = new SqliteBoardStore(wbPath);
  await store.initialize();
  const db = new SharedDatabase(path.join(dataDir, "foundry_shared.sqlite"));
  db.initialize();
  const parts: unknown[] = [];
  for (const b of await store.getAllBoards()) {
    parts.push({ id: b.id, title: b.title, elements: await store.getElements(b.id), revision: (await store.getBoardSaveState(b.id)).revision });
  }
  parts.push({
    courses: db.getCourses().map((c: any) => [c.id, c.name]),
    assignments: db.getAssignments().map((a: any) => [a.id, a.title]),
    documents: db.getDocuments().map((d: any) => [d.id, d.name]),
    relationships: db.getCanvasRelationships(),
  });
  await releaseHandles(store, db);
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function startServer(iso: string, secret: string, bridge: string): ChildProcess {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    PORT: String(PORT),
    FOUNDRY_VIEW_INSPECTOR_ENFORCE: "1",
    FOUNDRY_STUDENT_TOKEN_SECRET: secret,
    FOUNDRY_EDUCATION_BRIDGE_TOKEN: bridge,
    FOUNDRY_SHARED_DB_PATH: path.join(iso, "data", "foundry_shared.sqlite"),
    FOUNDRY_EXPORT_DIR: path.join(iso, "exports"),
    NODE_ENV: "production",
    // The bundle loads its packages from the existing install. Nothing is copied into the isolated folder.
    NODE_PATH: path.join(FOUNDRY_ROOT, "node_modules"),
  };
  const child = spawn(process.execPath, [path.join(iso, "dist", "server.cjs")], {
    cwd: iso,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  serverLog = createWriteStream(path.join(iso, "server.log"));
  child.stdout?.pipe(serverLog);
  child.stderr?.pipe(serverLog);
  return child;
}

let serverLog: ReturnType<typeof createWriteStream> | null = null;

async function stopServer(child: ChildProcess | null): Promise<void> {
  if (child && child.exitCode === null) {
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    child.kill();
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10000))]);
  }
  if (serverLog) {
    await new Promise<void>((resolve) => serverLog!.end(() => resolve()));
    serverLog = null;
  }
}

async function removeFolder(dir: string): Promise<void> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch (err) {
      if (attempt === 6) console.log(`WARN  could not remove isolated folder ${dir}: ${(err as Error).message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function waitReady(child: ChildProcess, timeoutMs = 90000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Isolated server exited early with code ${child.exitCode}. See the server log in the isolated folder for details.`);
    }
    try {
      const r = await fetch(`${BASE}/api/auth/student/session`);
      if (r.status === 200) return;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Isolated server did not become ready in time.");
}

async function settle(page: Page): Promise<void> {
  try {
    await page.waitForLoadState("networkidle", { timeout: 15000 });
  } catch {
    // some pages keep polling; the wait below covers the render
  }
  await page.waitForTimeout(1500);
}

function gateFor(api: APIRequestContext, layer: InspectionLayer, auditPath: string, boardId?: string): ViewerGate {
  return { baseUrl: BASE, api, boardId, auditPath, layer, nowMs: Date.now() };
}

async function expectRefused(layer: string, id: string, reasonPrefix: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
    check(layer, id, false, "action was NOT refused");
  } catch (err) {
    if (err instanceof InspectionRefusedError) {
      check(layer, id, err.decision.reason.startsWith(reasonPrefix), `refused with ${err.decision.reason}`);
    } else {
      check(layer, id, false, `unexpected error: ${String((err as Error)?.message ?? err).slice(0, 160)}`);
    }
  }
}

/**
 * Closes the app's "Welcome back" sign-in panel with its own close control. The panel stays open after a
 * local sign-in in this build; the harness closes it so the workspace behind it can be captured.
 * It never submits the form and never clicks Sign in or Continue as guest.
 */
async function dismissWelcome(page: Page): Promise<string> {
  const heading = page.getByText("Welcome back", { exact: false });
  if ((await heading.count()) === 0) return "no welcome panel";
  // The panel's own control is labelled "Close login panel" in AccountLoginPanel.tsx. Other widgets also have
  // close buttons, so only this exact label is used.
  const closers = [page.locator('button[aria-label="Close login panel"]')];
  for (const closer of closers) {
    if ((await closer.count()) === 0) continue;
    await closer.first().click({ timeout: 5000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    if ((await heading.count()) === 0 || !(await heading.first().isVisible())) return "welcome panel dismissed";
  }
  return "welcome panel still open";
}

async function openBoard(page: Page, title: string): Promise<boolean> {
  await dismissWelcome(page);
  const target = page.getByText(title, { exact: false }).first();
  if ((await target.count()) === 0) return false;
  await target.click({ timeout: 10000 });
  await settle(page);
  return true;
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

async function structuralRedactionFixture(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><html><head><title>Fixture</title></head><body>
    <header aria-label="App header"><h1>Weekly planner</h1></header>
    <nav aria-label="Main navigation"><button aria-pressed="true">Week 1</button><button>Save changes</button></nav>
    <aside data-panel="Properties"><label for="pw">Password</label><input id="pw" type="password" value="SYNTH-PW-LEAK-TEST"></aside>
    <main><form><label for="em">Contact</label><input id="em" type="email" value="leak@example.invalid">
      <input id="tx" value="typed-text-value-x"></form>
      <button>Reply to leak2@example.invalid</button>
      <p>Reference 123456789 (not a control, so not collected).</p>
      <section data-inspector-sensitive><button>SENSITIVE-ZONE-TEXT</button></section>
      <div role="region" aria-label="Board">BOARD STICKY NOTE TEXT</div>
    </main></body></html>`);
  const snap = await inspectStructure(page);
  const json = JSON.stringify(snap);
  const L = "structural";
  for (const leaked of ["SYNTH-PW-LEAK-TEST", "leak@example.invalid", "leak2@example.invalid", "typed-text-value-x", "123456789", "SENSITIVE-ZONE-TEXT", "BOARD STICKY NOTE TEXT"]) {
    check(L, `fixture-redaction-no-${leaked.slice(0, 12)}`, !json.includes(leaked), "redacted value absent from snapshot");
  }
  check(L, "fixture-email-marker", json.includes("[redacted-email]"), "email text replaced by marker");
  const labels = snap.nodes.map((n) => n.label);
  check(L, "fixture-labels-from-controls", labels.includes("Save changes") && labels.includes("Weekly planner"), "control and heading labels read");
  const pw = snap.nodes.find((n) => n.inputType === "password");
  check(L, "fixture-password-field", !!pw && pw.hasValue === true && pw.label === "", "password field reports hasValue only, no label");
  const selected = snap.nodes.find((n) => n.label === "Week 1");
  check(L, "fixture-selected-state", !!selected && selected.state.selected === true, "aria-pressed read as selected");
  const panelNames = snap.panels.map((p) => p.name);
  check(L, "fixture-panels", panelNames.includes("Properties") && panelNames.includes("Main navigation"), `panels: ${panelNames.join(", ")}`);
  await page.close();
}

async function main(): Promise<void> {
  ensureDir(path.join(EVIDENCE, "screenshots"));
  const iso = mkdtempSync(path.join(os.tmpdir(), "foundry-9c-iso-"));
  const dataDir = path.join(iso, "data");
  const auditPath = path.join(dataDir, "view-inspector", "audit.jsonl");
  const pwA = `Iso-${randomBytes(4).toString("hex")}-a`;
  const pwB = `Iso-${randomBytes(4).toString("hex")}-b`;
  const secret = randomBytes(32).toString("hex");
  const bridge = randomBytes(24).toString("hex");
  let child: ChildProcess | null = null;
  let browser: Browser | null = null;

  try {
    cpSync(path.join(FOUNDRY_ROOT, "dist"), path.join(iso, "dist"), { recursive: true });
    // The client with the data-panel markers is built into a temporary folder (see the 9C evidence document).
    // It replaces the copied client assets only; the copied server bundle is unchanged.
    if (!existsSync(path.join(CLIENT_BUILD, "index.html"))) {
      throw new Error(`Client build not found at ${CLIENT_BUILD}. Build it first, as described in the 9C evidence document.`);
    }
    cpSync(CLIENT_BUILD, path.join(iso, "dist"), { recursive: true, force: true });
    patchBind(path.join(iso, "dist", "server.cjs"));
    await seed(dataDir, pwA, pwB);
    const seededHash = await stateHash(dataDir);

    child = startServer(iso, secret, bridge);
    await waitReady(child);

    browser = await chromium.launch({ headless: true });
    await structuralRedactionFixture(browser);

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxAnon = await browser.newContext();

    // --- Sign-in (test accounts, isolated server) ---
    const loginA = await ctxA.request.post(`${BASE}/api/auth/student/login`, { data: { studentId: SYNTHETIC.studentA, password: pwA } });
    check("sign-in", "student A signs in with the isolated password", loginA.status() === 200, `status ${loginA.status()}`);
    const loginB = await ctxB.request.post(`${BASE}/api/auth/student/login`, { data: { studentId: SYNTHETIC.studentB, password: pwB } });
    check("sign-in", "student B signs in with the isolated password", loginB.status() === 200, `status ${loginB.status()}`);
    const badLogin = await ctxAnon.request.post(`${BASE}/api/auth/student/login`, { data: { studentId: SYNTHETIC.studentA, password: `${pwA}-wrong` } });
    check("sign-in", "wrong password is refused", badLogin.status() === 401, `status ${badLogin.status()}`);

    const pageA = await ctxA.newPage();
    await pageA.goto(`${BASE}/`, { waitUntil: "load" });
    await settle(pageA);
    const pageB = await ctxB.newPage();
    await pageB.goto(`${BASE}/`, { waitUntil: "load" });
    await settle(pageB);
    const pageAnon = await ctxAnon.newPage();
    await pageAnon.goto(`${BASE}/`, { waitUntil: "load" });
    await settle(pageAnon);

    // --- Layer 2: structural, app shell as student A ---
    const shellA = await inspectStructureForViewer(pageA, gateFor(ctxA.request, "structural", auditPath));
    const shellJson = JSON.stringify(shellA);
    check("structural", "app shell: nodes read from the rendered page", shellA.nodes.length > 0, `${shellA.nodes.length} nodes, total ${shellA.total}`);
    check("structural", "app shell: no node carries a field value", !shellA.nodes.some((n) => "value" in n), "nodes expose hasValue only, never value");
    check("structural", "app shell: password never appears", !shellJson.includes(pwA) && !shellJson.includes(pwB), "password absent");
    writeFileSync(path.join(EVIDENCE, "PHASE_9C_STRUCTURE_APP_SHELL_STUDENT_A.json"), JSON.stringify(shellA, null, 2));

    // --- Layer 1: visual, masking evidence while the sign-in panel is open ---
    const shot0 = await captureViewport(pageA, gateFor(ctxA.request, "visual", auditPath), {
      file: path.join(EVIDENCE, "screenshots", "9c-00-sign-in-panel-masked-student-a.png"),
      banner: BANNER,
    });
    check("visual", "sign-in panel fields are masked in the capture", existsSync(shot0.file) && shot0.maskedElements > 0, `masked ${shot0.maskedElements} sensitive fields, banner applied: ${shot0.bannerApplied}`);
    console.log(`INFO  welcome panel on load: ${await dismissWelcome(pageA)}`);

    // --- Layer 1: visual, app shell after the panel is closed ---
    const shot1 = await captureViewport(pageA, gateFor(ctxA.request, "visual", auditPath), {
      file: path.join(EVIDENCE, "screenshots", "9c-01-app-shell-student-a.png"),
      banner: BANNER,
    });
    check("visual", "app shell viewport captured for signed-in student A", existsSync(shot1.file) && shot1.bannerApplied, `masked ${shot1.maskedElements} sensitive fields, banner applied`);

    // --- Open board A through the sidebar (UI navigation, not inspection) ---
    const opened = await openBoard(pageA, "Synthetic board A");
    check("board-open", "student A opens own board through the sidebar", opened, opened ? "board opened" : "board title not found in the sidebar");

    // Snapshot state after the page and board have loaded, before any inspection call.
    const beforeInspection = await stateHash(dataDir);

    if (opened) {
      const structBoard = await inspectStructureForViewer(pageA, gateFor(ctxA.request, "structural", auditPath, SYNTHETIC.boardA));
      check("structural", "board view: structure read for an authorized board", structBoard.nodes.length > 0, `${structBoard.nodes.length} nodes`);
      const boardText = JSON.stringify(structBoard);
      check("structural", "board view: board object text not in structure", !boardText.includes(SYNTHETIC.stickyText), "sticky text absent from DOM structure");

      const shot2 = await captureViewport(pageA, gateFor(ctxA.request, "visual", auditPath, SYNTHETIC.boardA), {
        file: path.join(EVIDENCE, "screenshots", "9c-02-board-a-student-a.png"),
        banner: BANNER,
      });
      check("visual", "board view captured for authorized student A", existsSync(shot2.file), `resource ${shot2.resource}`);

      // Every panel the structure found, so the evidence shows what is addressable.
      const panelList = structBoard.panels.map((p) => `${p.name ?? "(unnamed)"} [frame ${p.frame}]`);
      console.log(`INFO  panels found on board view: ${panelList.join("; ") || "none"}`);

      // The floating windows that carry data-panel markers. Each is captured if the structure found it.
      const nonMainFrames = pageA.frames().filter((f) => f !== pageA.mainFrame());
      const targets: Array<{ name: string; file: string }> = [
        { name: "Slate AI Teacher", file: "9c-03a-panel-slate-ai-teacher-student-a.png" },
        { name: "Mind Feed", file: "9c-03b-panel-mind-feed-student-a.png" },
        { name: "Education Studio", file: "9c-03c-panel-education-studio-student-a.png" },
      ];
      for (const target of targets) {
        const found = structBoard.nodes.find((n) => n.panel && n.panelName === target.name && n.selector && n.geometry.visible);
        if (!found) {
          check("visual", `panel "${target.name}" is detected and captured`, false, "not found as a visible marked panel in the structure");
          continue;
        }
        const frame = found.frame === 0 ? undefined : nonMainFrames[found.frame - 1];
        try {
          const shot = await capturePanel(
            pageA,
            gateFor(ctxA.request, "visual", auditPath, SYNTHETIC.boardA),
            found.selector as string,
            { file: path.join(EVIDENCE, "screenshots", target.file), banner: BANNER, frame }
          );
          check("visual", `panel "${target.name}" is detected and captured`, existsSync(shot.file), `frame ${found.frame}, ${found.geometry.width}x${found.geometry.height}, masked ${shot.maskedElements}, banner ${shot.bannerApplied}`);
          check("visual", `panel "${target.name}" image carries the isolated-test banner`, shot.bannerApplied === true, `bannerApplied=${shot.bannerApplied}`);
        } catch (err) {
          check("visual", `panel "${target.name}" is detected and captured`, false, `capture failed: ${String((err as Error).message).slice(0, 140)}`);
        }
      }
    }

    // --- Unauthorized access: cross-student and grant boundaries ---
    await pageB.goto(`${BASE}/`, { waitUntil: "load" });
    await settle(pageB);
    await expectRefused("structural", "student B cannot read student A's board", "SERVER_BOARD_GATE_", () =>
      inspectStructureForViewer(pageB, gateFor(ctxB.request, "structural", auditPath, SYNTHETIC.boardA))
    );
    await expectRefused("visual", "student B cannot capture student A's board", "SERVER_BOARD_GATE_", () =>
      captureViewport(pageB, gateFor(ctxB.request, "visual", auditPath, SYNTHETIC.boardA), { file: path.join(iso, "should-not-exist-b.png") })
    );
    check("visual", "refused capture wrote no file", !existsSync(path.join(iso, "should-not-exist-b.png")), "no file written on refusal");
    await expectRefused("visual", "student A cannot capture student B's unshared board", "SERVER_BOARD_GATE_", () =>
      captureViewport(pageA, gateFor(ctxA.request, "visual", auditPath, SYNTHETIC.boardB), { file: path.join(iso, "should-not-exist-a.png") })
    );
    const sharedByA = await inspectStructureForViewer(pageA, gateFor(ctxA.request, "structural", auditPath, SYNTHETIC.boardShared)).catch((e) => e);
    check("structural", "grantee student A can read the granted shared board", !(sharedByA instanceof InspectionRefusedError), sharedByA instanceof InspectionRefusedError ? `refused ${sharedByA.decision.reason}` : "granted board structure read");
    await expectRefused("structural", "anonymous viewer cannot read the app structure", "UNAUTHENTICATED", () =>
      inspectStructureForViewer(pageAnon, gateFor(ctxAnon.request, "structural", auditPath))
    );
    await expectRefused("visual", "anonymous viewer cannot capture a board", "UNAUTHENTICATED", () =>
      captureViewport(pageAnon, gateFor(ctxAnon.request, "visual", auditPath, SYNTHETIC.boardA), { file: path.join(iso, "should-not-exist-anon.png") })
    );

    // --- Revocation: logging out ends inspection rights immediately ---
    const logout = await ctxA.request.post(`${BASE}/api/auth/student/logout`);
    check("sign-in", "student A logs out", logout.status() === 200 || logout.status() === 204, `status ${logout.status()}`);
    await expectRefused("visual", "revoked session cannot capture the board", "UNAUTHENTICATED", () =>
      captureViewport(pageA, gateFor(ctxA.request, "visual", auditPath, SYNTHETIC.boardA), { file: path.join(iso, "should-not-exist-revoked.png") })
    );

    // --- Layers 3 and 4 through the adapters, with the same isolated stores ---
    const wbPath = path.join(dataDir, "whiteboard", "whiteboard.sqlite");
    const store = new SqliteBoardStore(wbPath);
    await store.initialize();
    const repo = new BoardAccessRepository(wbPath);
    const db = new SharedDatabase(path.join(dataDir, "foundry_shared.sqlite"));
    db.initialize();
    const principals: Record<string, Principal> = {
      A: { kind: "student", studentId: SYNTHETIC.studentA },
      B: { kind: "student", studentId: SYNTHETIC.studentB },
      anon: { kind: "anonymous" },
    };
    for (const [who, principal] of Object.entries(principals)) {
      const boards = await inspectBoards({ principal, repo, boards: store as any, relationships: db as any, auditPath, nowMs: Date.now() });
      const ids = boards.boards.map((b) => b.id).sort();
      const expected: Record<string, string[]> = {
        A: [SYNTHETIC.boardA, SYNTHETIC.boardShared],
        B: [SYNTHETIC.boardB, SYNTHETIC.boardShared],
        anon: [],
      };
      check("board", `board layer returns exactly the authorized boards for ${who}`, JSON.stringify(ids) === JSON.stringify([...expected[who]].sort()), `boards: ${ids.join(", ") || "none"}`);
      if (who === "A") {
        const a = boards.boards.find((b) => b.id === SYNTHETIC.boardA);
        check("board", "board layer includes off-screen object with position", !!a && a.elements.some((e) => e.x === 4200 && e.y === 3100), "off-screen element returned with coordinates");
        check("board", "board layer never returns element text", !!a && !JSON.stringify(boards).includes(SYNTHETIC.stickyText), "text reduced to length");
        check("board", "board layer reports a revision and page membership", !!a && typeof a.revision === "number" && a.pages.length === 1, `revision ${a?.revision}, pages ${a?.pages.length}`);
      }
      const app = inspectAppState({ principal, records: db as any, auditPath, nowMs: Date.now() });
      const expectedCourses: Record<string, string[]> = { A: [SYNTHETIC.courseA], B: [SYNTHETIC.courseB], anon: [] };
      check("app-state", `app-state returns only owned courses for ${who}`, JSON.stringify(app.courses.map((c) => c.id)) === JSON.stringify(expectedCourses[who]), `courses: ${app.courses.map((c) => c.id).join(", ") || "none"}`);
      if (who === "A") {
        const blob = JSON.stringify({ courses: app.courses, assignments: app.assignments, documents: app.documents });
        check("app-state", "app-state omits description, file path and tags", !blob.includes(SYNTHETIC.privateNote) && !blob.includes("E:/synthetic") && !blob.includes("private-tag") && !blob.includes("Synthetic Staff"), "sensitive fields absent");
        check("app-state", "app-state omits grades", !blob.includes("currentGrade") && !blob.includes("letterGrade"), "grade fields absent");
        check("app-state", "app-state reports selections and connected tabs as unavailable", app.selections === null && app.connectedTabs.available === false, "documented limitation");
      }
    }

    await releaseHandles(store, repo, db);

    // --- Read-only: no board, element or record changed by inspection ---
    const afterInspection = await stateHash(dataDir);
    check("read-only", "inspection leaves boards, elements, revisions and records unchanged", beforeInspection === afterInspection, `state hash ${beforeInspection === afterInspection ? "unchanged" : "CHANGED"} during inspection`);

    // --- Audit ---
    const auditLines = existsSync(auditPath) ? readFileSync(auditPath, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    check("audit", "every inspection decision is audited", auditLines.length > 0, `${auditLines.length} audit lines`);
    check("audit", "refusals are audited with allowed=false", auditLines.some((l) => l.allowed === false), "denials present");
    check("audit", "no audit line records a secret or password", !readFileSync(auditPath, "utf8").includes(pwA) && !readFileSync(auditPath, "utf8").includes(secret), "no credentials in audit");
    writeFileSync(path.join(EVIDENCE, "PHASE_9C_AUDIT_SAMPLE.jsonl"), auditLines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await stopServer(child);
    await removeFolder(iso);
  }

  const passed = checks.filter((c) => c.pass).length;
  const summary = { generatedAt: new Date().toISOString(), total: checks.length, passed, failed: checks.length - passed };
  writeFileSync(path.join(EVIDENCE, "PHASE_9C_BROWSER_CHECKS.json"), JSON.stringify({ summary, isolation: { port: PORT, bind: "127.0.0.1", dataRoot: "temporary folder, removed after run", liveServerTouched: false, productionDatabaseTouched: false }, banner: BANNER, checks }, null, 2));
  console.log(`\nSUMMARY ${passed}/${checks.length} passed`);
  process.exitCode = passed === checks.length ? 0 : 1;
}

main().catch((err) => {
  console.error("HARNESS ERROR", (err as Error).message);
  process.exit(2);
});
