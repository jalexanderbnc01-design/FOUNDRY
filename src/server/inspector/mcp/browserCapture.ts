/**
 * Real board capture for capture_view (Phase 9E).
 *
 * Opens the real workspace in a headless browser as the requester, selects the one board named in the request
 * (?boardId=...), and takes a screenshot of the viewport. Nothing else is captured: no other board, no other
 * window, no other page.
 *
 * Authorization is checked twice and never widened:
 *   1. authorizeViewer asks the running server, with the requester's own session cookie, whether that student may
 *      read the board (GET /api/board). A refusal writes an audit line and no image is taken.
 *   2. The browser carries the same cookie, so the page shows exactly what the requester is allowed to see.
 *
 * Privacy: all text, images, frames and media in the page are made invisible before the screenshot, so the image
 * shows only layout and shapes. Form fields and anything marked sensitive are masked as well. Requests to any
 * origin other than the server itself are blocked. Scripts run only from the server.
 */
import { createRequire } from "node:module";
import path from "node:path";
import type { CaptureAdapter, CaptureResult } from "./viewTools";
import { authorizeViewer, SENSITIVE_MASK_SELECTOR } from "../visualInspector";

/** Hides every piece of text and every embedded or media element, so the image shows layout and shapes only. */
export const CONTENT_HIDING_CSS = `
  * { color: transparent !important; text-shadow: none !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important; }
  img, video, canvas, svg image, iframe, object, embed { visibility: hidden !important; }
  input, textarea, select { color: transparent !important; }
  [data-capture-banner], [data-capture-banner] * { color: #e6e8ee !important; -webkit-text-fill-color: #e6e8ee !important; }
`;

/**
 * Shows only the marked board canvas and the capture banner. Everything else in the page, including dialogs, the
 * account panel, course lists and other windows, is hidden before the screenshot.
 */
export const ISOLATION_CSS = `
  body * { visibility: hidden !important; }
  [data-board-canvas="true"], [data-board-canvas="true"] *, [data-capture-banner], [data-capture-banner] * { visibility: visible !important; }
  [data-board-canvas="true"] canvas, [data-board-canvas="true"] img, [data-board-canvas="true"] video, [data-board-canvas="true"] iframe, [data-board-canvas="true"] svg image { visibility: hidden !important; }
`;

export const BOARD_CANVAS_SELECTOR = '[data-board-canvas="true"]';

const SETTLE_MS = 1500;
const LOAD_TIMEOUT_MS = 20_000;
const COOKIE = "foundry_student";

export interface BrowserCaptureOptions {
  /** Base URL of the running server, for example http://127.0.0.1:3210. Only this origin is loaded. */
  baseUrl: string;
  /** Audit file for capture decisions. */
  auditPath: string;
  /** Text drawn across the top of the image. */
  banner: string;
  /** Loads the Playwright module. Overridden in tests. */
  loadPlaywright?: () => any;
}

/**
 * Resolves Playwright from the bundle's own location (the server is bundled with packages external), so it works
 * from the production build folder and from an isolated test folder alike.
 */
function defaultLoadPlaywright(): any {
  // The production bundle is CommonJS (require exists). Under tsx in an ESM test, resolve from the project folder.
  const req = typeof require === "function" ? require : createRequire(path.join(process.cwd(), "package.json"));
  return req("playwright");
}

export function createBrowserCapture(opts: BrowserCaptureOptions): CaptureAdapter {
  const loadPlaywright = opts.loadPlaywright ?? defaultLoadPlaywright;
  const origin = new URL(opts.baseUrl).origin;

  return {
    async captureBoard(boardId, size, viewer): Promise<CaptureResult> {
      if (!viewer.sessionCookie) throw new Error("A signed-in session is required for a capture.");
      const { chromium, request } = loadPlaywright();
      const api = await request.newContext({ baseURL: origin, extraHTTPHeaders: { cookie: `${COOKIE}=${viewer.sessionCookie}` } });
      try {
        const decision = await authorizeViewer({ baseUrl: origin, api, boardId, auditPath: opts.auditPath, layer: "visual" });
        if (!decision.decision.allowed) throw new Error(`Capture refused: ${decision.decision.reason}`);

        const browser = await chromium.launch({ headless: true });
        try {
          const context = await browser.newContext({ viewport: size, acceptDownloads: false, serviceWorkers: "block" });
          await context.addCookies([{ name: COOKIE, value: viewer.sessionCookie, url: origin }]);
          await context.route("**/*", (route: any) => {
            const url: string = route.request().url();
            return url.startsWith(origin) || url.startsWith("data:") || url.startsWith("blob:") ? route.continue() : route.abort();
          });
          const page = await context.newPage();
          page.setDefaultTimeout(LOAD_TIMEOUT_MS);
          const boardLoaded = page.waitForResponse(
            (r: any) => r.url().includes("/api/board?boardId=") && r.request().method() === "GET",
            { timeout: LOAD_TIMEOUT_MS }
          );
          await page.goto(`${origin}/?boardId=${encodeURIComponent(boardId)}`, { waitUntil: "domcontentloaded" });
          const response = await boardLoaded;
          if (response.status() !== 200) throw new Error(`Board did not load (${response.status()}).`);
          await page.waitForTimeout(SETTLE_MS);

          // Fail closed: without a marked board canvas, nothing is captured (no full-page fallback).
          const marked = await page.locator(BOARD_CANVAS_SELECTOR).count();
          if (marked !== 1) throw new Error("Board canvas is not marked for capture. Nothing was captured.");

          await page.addStyleTag({ content: CONTENT_HIDING_CSS });
          await page.evaluate((text: string) => {
            const bar = document.createElement("div");
            bar.setAttribute("data-capture-banner", "1");
            bar.textContent = text;
            bar.style.cssText =
              "position:fixed;left:0;right:0;top:0;z-index:2147483647;padding:6px 12px;background:#1d2230;color:#e6e8ee;font:600 13px system-ui,sans-serif;";
            document.body.appendChild(bar);
          }, opts.banner);

          await page.addStyleTag({ content: ISOLATION_CSS });
          const masks = page.locator(SENSITIVE_MASK_SELECTOR);
          const maskedElements = await masks.count();
          const png: Buffer = await page.screenshot({
            type: "png",
            mask: [masks],
            maskColor: "#202020",
            animations: "disabled",
          });
          await context.close();
          return { mimeType: "image/png", base64: png.toString("base64"), maskedElements, banner: opts.banner };
        } finally {
          await browser.close();
        }
      } finally {
        await api.dispose();
      }
    },
  };
}
