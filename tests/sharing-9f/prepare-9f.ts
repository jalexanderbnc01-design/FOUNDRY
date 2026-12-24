// Phase 9F isolated UI fixture: synthetic students, two boards, bundled server bound to 127.0.0.1.
// Test passwords are obviously fake and are not printed. Never touches FOUNDRY/data, port 3210 or 3002.
import { mkdirSync, readFileSync, writeFileSync, cpSync, rmSync } from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { createStudentAccount } from "../../src/server/security/studentAccounts";

const ROOT = process.cwd();
const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const folder = path.join(ROOT, ".build-tmp", `9f-ui-${Date.now().toString(36)}`);
const data = path.join(folder, "data", "whiteboard");
mkdirSync(data, { recursive: true });
const dbPath = path.join(data, "whiteboard.sqlite");
const NOW = Date.now();
const PW: Record<string, string> = { "student-a": "Synthetic-9F-only-a", "student-b": "Synthetic-9F-only-b", "student-c": "Synthetic-9F-only-c" };

async function seed() {
  const repo = new BoardAccessRepository(dbPath);
  const store = new SqliteBoardStore(dbPath);
  await store.initialize();
  for (const id of Object.keys(PW)) createStudentAccount(repo, id, PW[id], NOW);
  repo.setOwner("9f-board-a", "student-a", NOW);
  repo.setOwner("9f-board-c", "student-c", NOW);
  await store.createBoard({ id: "9f-board-a", title: "Synthetic 9F board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.createBoard({ id: "9f-board-c", title: "Synthetic 9F board C", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  const meta = (pages: Array<{ id: string; name: string }>) => ({ id: "__foundry_board_pages_meta__", type: "page-meta", x: 0, y: 0, width: 0, height: 0, pages: pages.map((p, i) => ({ ...p, order: i, createdAt: NOW, updatedAt: NOW })) });
  await store.replaceBoardElements("9f-board-a", [
    meta([{ id: "page-1", name: "Page one" }, { id: "page-2", name: "Page two" }]),
    { id: "9f-a1", type: "sticky", pageId: "page-1", x: 10, y: 10, width: 100, height: 80, content: `${BANNER} | SYNTHETIC 9F PAGE ONE` },
    { id: "9f-a2", type: "sticky", pageId: "page-2", x: 200, y: 10, width: 100, height: 80, content: "SYNTHETIC 9F PAGE TWO" },
  ] as any);
  await store.replaceBoardElements("9f-board-c", [
    meta([{ id: "page-1", name: "Page one" }]),
    { id: "9f-c1", type: "sticky", pageId: "page-1", x: 10, y: 10, width: 100, height: 80, content: "SYNTHETIC 9F BOARD C" },
  ] as any);
}

function bundle(): string {
  const built = path.join(folder, "server.cjs");
  const esbuild = path.join(ROOT, "node_modules", ".bin", "esbuild.cmd");
  const res = spawnSync(esbuild, ["server.ts", "--bundle", "--platform=node", "--format=cjs", "--packages=external", `--outfile=${built}`, "--log-level=warning"], { cwd: ROOT, shell: true, encoding: "utf8" });
  if (res.status !== 0) throw new Error("bundle failed");
  const text = readFileSync(built, "utf8");
  const pattern = /listen\(PORT, "0\.0\.0\.0"/g;
  if ((text.match(pattern) || []).length !== 1) throw new Error("listen pattern count mismatch");
  writeFileSync(built, text.replace(pattern, 'listen(PORT, "127.0.0.1"'));
  const vite = spawnSync(path.join(ROOT, "node_modules", ".bin", "vite.cmd"), ["build", "--outDir", path.join(folder, "dist"), "--emptyOutDir"], { cwd: ROOT, shell: true, encoding: "utf8", env: { ...process.env, TEMP: path.join(ROOT, ".build-tmp"), TMP: path.join(ROOT, ".build-tmp") } });
  if (vite.status !== 0) throw new Error("client build failed");
  return built;
}

(async () => {
  await seed();
  const bundlePath = bundle();
  writeFileSync(path.join(folder, "run.json"), JSON.stringify({ bundle: bundlePath, folder, passwords: PW }, null, 0));
  console.log("FOLDER", folder);
})().catch((e) => { console.error("PREP FAILED", e.message); process.exit(1); });
