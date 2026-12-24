/**
 * Board image capture for capture_view (Phase 9E).
 *
 * The image is a structure snapshot of ONE board the caller has already been authorized to read: element
 * shapes, types and positions, and the connectors between them. Element text, raw HTML and document content are
 * never drawn, so nothing private can appear in the picture. The page is rendered from a string built here,
 * with scripts disabled and every network request blocked.
 *
 * The browser is started only when a capture is requested. The tool layer has already checked the caller's access
 * before this runs, so an unreadable board never reaches this function.
 */
import { createRequire } from "node:module";
import path from "node:path";
import type { CaptureAdapter, CaptureResult } from "./viewTools";

export const SNAPSHOT_BANNER = "Board snapshot: shapes and positions only. Text and content are not captured.";
const MAX_SHAPES = 500;
const TIMEOUT_MS = 20_000;

export interface SnapshotShape {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapshotConnector {
  fromId: string;
  toId: string;
}

export interface SnapshotSource {
  loadSnapshot(boardId: string): Promise<{ shapes: SnapshotShape[]; connectors: SnapshotConnector[] } | null>;
}

export interface SnapshotCaptureOptions {
  source: SnapshotSource;
  /** Text drawn above the image. Isolated test captures pass their own banner. */
  banner?: string;
  /** Loads the Playwright module. Overridden in tests; defaults to the copy installed with this app. */
  loadPlaywright?: () => any;
}

function defaultLoadPlaywright(): any {
  const requireFromApp = createRequire(path.join(process.cwd(), "package.json"));
  return requireFromApp("playwright");
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** Scales the shapes to fit a width x height frame. Pure, so it can be tested directly. */
export function layoutSnapshot(
  shapes: SnapshotShape[],
  width: number,
  height: number,
  topReserve: number
): Array<SnapshotShape & { left: number; top: number; w: number; h: number }> {
  if (shapes.length === 0) return [];
  const minX = Math.min(...shapes.map((s) => s.x));
  const minY = Math.min(...shapes.map((s) => s.y));
  const maxX = Math.max(...shapes.map((s) => s.x + s.width));
  const maxY = Math.max(...shapes.map((s) => s.y + s.height));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const avail = { w: width - 24, h: height - topReserve - 24 };
  const scale = Math.min(avail.w / spanX, avail.h / spanY);
  return shapes.map((s) => ({
    ...s,
    left: 12 + (s.x - minX) * scale,
    top: topReserve + 12 + (s.y - minY) * scale,
    w: Math.max(2, s.width * scale),
    h: Math.max(2, s.height * scale),
  }));
}

export function snapshotHtml(
  shapes: SnapshotShape[],
  connectors: SnapshotConnector[],
  size: { width: number; height: number },
  banner: string
): string {
  const topReserve = 40;
  const laid = layoutSnapshot(shapes.slice(0, MAX_SHAPES), size.width, size.height, topReserve);
  const byId = new Map(laid.map((s) => [s.id, s]));
  const boxes = laid
    .map((s) => `<div class="shape" style="left:${s.left.toFixed(1)}px;top:${s.top.toFixed(1)}px;width:${s.w.toFixed(1)}px;height:${s.h.toFixed(1)}px"><span>${esc(s.type).slice(0, 40)}</span></div>`)
    .join("");
  const lines = connectors
    .map((c) => {
      const a = byId.get(c.fromId);
      const b = byId.get(c.toId);
      if (!a || !b) return "";
      const x1 = a.left + a.w / 2;
      const y1 = a.top + a.h / 2;
      const x2 = b.left + b.w / 2;
      const y2 = b.top + b.h / 2;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    })
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;background:#0b0d12;color:#e6e8ee;font:12px system-ui,sans-serif;width:${size.width}px;height:${size.height}px;overflow:hidden}
    .banner{position:absolute;left:0;right:0;top:0;height:${topReserve}px;line-height:${topReserve}px;padding:0 12px;background:#1d2230;border-bottom:1px solid #3a4150;font-weight:600}
    .shape{position:absolute;box-sizing:border-box;border:1px solid #6b7894;background:rgba(120,140,190,.12);border-radius:4px;overflow:hidden}
    .shape span{display:block;padding:2px 4px;color:#9aa6c2;white-space:nowrap}
    svg{position:absolute;left:0;top:0;width:${size.width}px;height:${size.height}px}
    line{stroke:#55627f;stroke-width:1.2}
  </style></head><body>
    <div class="banner">${esc(banner)}</div>
    <svg>${lines}</svg>${boxes}
  </body></html>`;
}

export function createSnapshotCapture(opts: SnapshotCaptureOptions): CaptureAdapter {
  const banner = opts.banner ?? SNAPSHOT_BANNER;
  const loadPlaywright = opts.loadPlaywright ?? defaultLoadPlaywright;
  return {
    async captureBoard(boardId: string, size: { width: number; height: number }): Promise<CaptureResult> {
      const snapshot = await opts.source.loadSnapshot(boardId);
      if (!snapshot) throw new Error("board not available");
      const html = snapshotHtml(snapshot.shapes, snapshot.connectors, size, banner);
      const { chromium } = loadPlaywright();
      const browser = await chromium.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: size, javaScriptEnabled: false, acceptDownloads: false, serviceWorkers: "block" });
        await context.route("**/*", (route: { abort: () => Promise<void> }) => route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(TIMEOUT_MS);
        await page.setContent(html, { waitUntil: "load" });
        const png: Buffer = await page.screenshot({ type: "png", fullPage: false });
        await context.close();
        return { mimeType: "image/png", base64: png.toString("base64"), maskedElements: 0, banner };
      } finally {
        await browser.close();
      }
    },
  };
}
