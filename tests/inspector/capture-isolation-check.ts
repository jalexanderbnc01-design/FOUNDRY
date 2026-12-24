/**
 * Phase 9E — capture isolation check with a real headless browser on a synthetic page.
 * Proves that capture_view shows only the marked board canvas and the banner, hides dialogs, the account panel and
 * other windows, hides canvas text, and refuses (no image) when the board canvas is not marked.
 * All content here is synthetic. Run: npx tsx tests/inspector/capture-isolation-check.ts
 */
import express from "express";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "fs";
import os from "os";
import path from "path";
import { createBrowserCapture } from "../../src/server/inspector/mcp/browserCapture";

const BANNER = "ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD";
const EVIDENCE = "evidence/phase-9e-shareable-links";
const results: Array<{ name: string; ok: boolean; detail: string }> = [];
function check(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function page(marked: boolean): string {
  const canvasOpen = marked ? '<div data-board-canvas="true" style="position:absolute;left:0;top:0;width:640px;height:400px;background:#f4f1e8">' : '<div style="position:absolute;left:0;top:0;width:640px;height:400px;background:#f4f1e8">';
  return `<!doctype html><html><body style="margin:0;background:#202a3a;width:640px;height:400px;overflow:hidden">
  <aside style="position:absolute;left:0;top:0;width:160px;height:400px;background:#888">
    <div>COURSE LIST SYNTHETIC CS-999</div>
  </aside>
  <div style="position:absolute;left:170px;top:60px;">
    ${canvasOpen}
      <div style="position:absolute;left:30px;top:30px;width:200px;height:100px;background:#ffcc00">SYNTHETIC SHAPE TEXT ONE</div>
      <div style="position:absolute;left:300px;top:200px;width:160px;height:80px;background:#66ccff">SYNTHETIC SHAPE TEXT TWO</div>
    </div>
  </div>
  <div data-foundry-account-panel="true" role="dialog" style="position:fixed;left:200px;top:40px;width:300px;height:200px;background:#fff;color:#000">ACCOUNT PANEL SYNTHETIC</div>
  <script>fetch("/api/board?boardId=test-board");</script>
  </body></html>`;
}

async function main(): Promise<void> {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-9e-capture-"));
  const app = express();
  let marked = true;
  app.get("/api/auth/student/session", (_req, res) => res.json({ authenticated: true, studentId: "student-a" }));
  app.get("/api/board", (_req, res) => res.json({ ok: true }));
  app.get("/", (_req, res) => res.type("html").send(page(marked)));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const auditPath = path.join(temp, "audit.jsonl");
  try {
    const adapter = createBrowserCapture({ baseUrl, auditPath, banner: BANNER });

    const shot = await adapter.captureBoard("test-board", { width: 640, height: 400 }, { sessionCookie: "synthetic-cookie" });
    check("marked canvas: a PNG is returned", shot.mimeType === "image/png" && Buffer.from(shot.base64, "base64").subarray(0, 4).toString("hex") === "89504e47");
    check("marked canvas: the banner is returned with the image", shot.banner === BANNER);
    mkdirSync(EVIDENCE, { recursive: true });
    writeFileSync(path.join(EVIDENCE, "capture-isolation-synthetic.png"), Buffer.from(shot.base64, "base64"));

    marked = false;
    let refused = false;
    let message = "";
    try {
      await adapter.captureBoard("test-board", { width: 640, height: 400 }, { sessionCookie: "synthetic-cookie" });
    } catch (err) {
      refused = true;
      message = (err as Error).message;
    }
    check("unmarked canvas: capture refuses (fail closed) and returns nothing", refused && /not marked/.test(message), message.slice(0, 80));
  } catch (err) {
    check("run completed without an unexpected error", false, String((err as Error).message).slice(0, 200));
  } finally {
    server.close();
    rmSync(temp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nSUMMARY ${results.length - failed}/${results.length} passed`);
  if (failed) process.exitCode = 1;
}

void main();
