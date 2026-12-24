import { BoardElement } from "../../types";

export interface CachedThumbnail {
  cacheKey: string;
  etag: string;
  svg: string;
  isEmpty: boolean;
}

const MAX_CACHE_ENTRIES = 100;
const MAX_ELEMENTS_RENDERED = 240;
const MAX_POINTS_PER_PATH = 80;
const BOARD_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidBoardId(boardId: string): boolean {
  return BOARD_ID_PATTERN.test(boardId);
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^rgba?\(\s*[\d.\s,%]+\)$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^hsla?\(\s*[\d.\s,%deg]+\)$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^transparent$/i.test(trimmed)) {
    return "transparent";
  }
  return fallback;
}

function finiteNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function computeContentBounds(elements: BoardElement[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    if (el.type === "connector") {
      if (el.startPoint) {
        minX = Math.min(minX, finiteNum(el.startPoint.x));
        minY = Math.min(minY, finiteNum(el.startPoint.y));
        maxX = Math.max(maxX, finiteNum(el.startPoint.x));
        maxY = Math.max(maxY, finiteNum(el.startPoint.y));
      }
      if (el.endPoint) {
        minX = Math.min(minX, finiteNum(el.endPoint.x));
        minY = Math.min(minY, finiteNum(el.endPoint.y));
        maxX = Math.max(maxX, finiteNum(el.endPoint.x));
        maxY = Math.max(maxY, finiteNum(el.endPoint.y));
      }
      continue;
    }

    if (Array.isArray(el.points) && el.points.length > 0 && (el.type === "draw" || el.type === "freehand")) {
      for (const p of el.points) {
        minX = Math.min(minX, finiteNum(p.x));
        minY = Math.min(minY, finiteNum(p.y));
        maxX = Math.max(maxX, finiteNum(p.x));
        maxY = Math.max(maxY, finiteNum(p.y));
      }
      continue;
    }

    const x = finiteNum(el.x);
    const y = finiteNum(el.y);
    const w = Math.max(12, finiteNum(el.width, 80));
    const h = Math.max(12, finiteNum(el.height, 60));
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { minX: 0, minY: 0, maxX: 800, maxY: 500 };
  }

  const width = Math.max(200, maxX - minX);
  const height = Math.max(125, maxY - minY);
  const padX = Math.max(48, width * 0.1);
  const padY = Math.max(36, height * 0.1);

  return {
    minX: minX - padX,
    minY: minY - padY,
    maxX: maxX + padX,
    maxY: maxY + padY,
  };
}

function downsamplePoints(points: Array<{ x: number; y: number }>, maxCount: number) {
  if (points.length <= maxCount) return points;
  const step = (points.length - 1) / (maxCount - 1);
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < maxCount; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

export function renderBoardThumbnailSvg(
  elements: BoardElement[],
  options: { width?: number; height?: number; theme?: "dark" | "light" } = {}
): { svg: string; isEmpty: boolean } {
  const width = options.width ?? 320;
  const height = options.height ?? 200;
  const isLight = options.theme === "light";

  const bg = isLight ? "#eef1f5" : "#12151a";
  const dotColor = isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.07)";
  const defaultSurface = isLight ? "#ffffff" : "#1f242c";
  const defaultStroke = isLight ? "rgba(15,23,42,0.18)" : "rgba(255,255,255,0.16)";
  const defaultText = isLight ? "rgba(15,23,42,0.45)" : "rgba(241,243,246,0.42)";
  const frameFill = isLight ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.04)";
  const frameStroke = isLight ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.14)";
  const accent = isLight ? "#0b5fa5" : "#bce5f8";

  const visibleElements = (elements || []).filter(
    (el) => el && el.type !== "page-meta" && el.id !== "__foundry_board_pages_meta__"
  );

  if (visibleElements.length === 0) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Empty board preview">
  <defs>
    <pattern id="g" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="0.8" fill="${dotColor}" />
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="${bg}" />
  <rect width="${width}" height="${height}" fill="url(#g)" />
</svg>`;
    return { svg, isEmpty: true };
  }

  const ordered = [...visibleElements]
    .sort((a, b) => finiteNum(a.zIndex) - finiteNum(b.zIndex))
    .slice(0, MAX_ELEMENTS_RENDERED);

  const bounds = computeContentBounds(ordered);
  const contentW = Math.max(1, bounds.maxX - bounds.minX);
  const contentH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min(width / contentW, height / contentH);
  const offsetX = (width - contentW * scale) / 2;
  const offsetY = (height - contentH * scale) / 2;

  const tx = (x: number) => offsetX + (finiteNum(x) - bounds.minX) * scale;
  const ty = (y: number) => offsetY + (finiteNum(y) - bounds.minY) * scale;

  const shapes: string[] = [];

  for (const el of ordered) {
    const op = clamp(finiteNum(el.opacity, 1), 0.15, 1);

    if (el.type === "connector" && el.startPoint && el.endPoint) {
      const x1 = tx(el.startPoint.x).toFixed(1);
      const y1 = ty(el.startPoint.y).toFixed(1);
      const x2 = tx(el.endPoint.x).toFixed(1);
      const y2 = ty(el.endPoint.y).toFixed(1);
      const stroke = safeColor(el.strokeColor || el.color, defaultStroke);
      shapes.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${escapeXml(stroke)}" stroke-width="1.25" stroke-linecap="round" opacity="${op.toFixed(2)}" />`
      );
      continue;
    }

    if ((el.type === "draw" || el.type === "freehand") && Array.isArray(el.points) && el.points.length > 1) {
      const pts = downsamplePoints(el.points, MAX_POINTS_PER_PATH)
        .map((p) => `${tx(p.x).toFixed(1)},${ty(p.y).toFixed(1)}`)
        .join(" ");
      const stroke = safeColor(el.strokeColor || el.color, accent);
      const sw = clamp(finiteNum(el.strokeWidth, 2) * scale, 0.9, 3.2).toFixed(2);
      shapes.push(
        `<polyline points="${pts}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op.toFixed(2)}" />`
      );
      continue;
    }

    const x = tx(el.x);
    const y = ty(el.y);
    const w = Math.max(4, finiteNum(el.width, 80) * scale);
    const h = Math.max(4, finiteNum(el.height, 56) * scale);

    if (el.type === "frame") {
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${frameFill}" stroke="${frameStroke}" stroke-width="1" />`
      );
      continue;
    }

    if (el.type === "sticky") {
      const fill = safeColor(el.color || el.fillColor, "#fef08a");
      const rx = clamp(Math.min(w, h) * 0.08, 1.5, 4);
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${escapeXml(fill)}" opacity="${Math.min(op, 0.96).toFixed(2)}" />`
      );
      if (w >= 18 && h >= 14) {
        const lineY1 = y + Math.min(h * 0.34, 10);
        const lineY2 = y + Math.min(h * 0.56, 16);
        const pad = Math.min(w * 0.16, 6);
        shapes.push(
          `<line x1="${(x + pad).toFixed(1)}" y1="${lineY1.toFixed(1)}" x2="${(x + w - pad).toFixed(1)}" y2="${lineY1.toFixed(1)}" stroke="rgba(15,23,42,0.22)" stroke-width="1.2" stroke-linecap="round" />`
        );
        if (h >= 22) {
          shapes.push(
            `<line x1="${(x + pad).toFixed(1)}" y1="${lineY2.toFixed(1)}" x2="${(x + w * 0.68).toFixed(1)}" y2="${lineY2.toFixed(1)}" stroke="rgba(15,23,42,0.16)" stroke-width="1.2" stroke-linecap="round" />`
          );
        }
      }
      continue;
    }

    if (el.type === "text") {
      const lineH = clamp(h * 0.28, 2.2, 4.2);
      const fill = safeColor(el.color, defaultText);
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(w * 0.92).toFixed(1)}" height="${lineH.toFixed(1)}" rx="1" fill="${escapeXml(fill)}" opacity="${op.toFixed(2)}" />`
      );
      if (h > 10) {
        shapes.push(
          `<rect x="${x.toFixed(1)}" y="${(y + lineH * 1.9).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${(lineH * 0.85).toFixed(1)}" rx="1" fill="${escapeXml(fill)}" opacity="${(op * 0.72).toFixed(2)}" />`
        );
      }
      continue;
    }

    if (el.type === "shape") {
      const fill = safeColor(el.fillColor || el.color, defaultSurface);
      const stroke = safeColor(el.strokeColor, defaultStroke);
      if (el.shapeType === "circle") {
        shapes.push(
          `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1" opacity="${op.toFixed(2)}" />`
        );
      } else if (el.shapeType === "diamond") {
        const pts = `${(x + w / 2).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + h / 2).toFixed(1)} ${(x + w / 2).toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${(y + h / 2).toFixed(1)}`;
        shapes.push(
          `<polygon points="${pts}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1" opacity="${op.toFixed(2)}" />`
        );
      } else if (el.shapeType === "triangle") {
        const pts = `${(x + w / 2).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + h).toFixed(1)} ${x.toFixed(1)},${(y + h).toFixed(1)}`;
        shapes.push(
          `<polygon points="${pts}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1" opacity="${op.toFixed(2)}" />`
        );
      } else {
        const rx = el.shapeType === "rounded-rect" ? 5 : 2;
        shapes.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1" opacity="${op.toFixed(2)}" />`
        );
      }
      continue;
    }

    // Cards (application-card, document-card, html, table, image, file, link, comment, vectorPath)
    const cardFill = safeColor(el.backgroundColor || el.fillColor, defaultSurface);
    const cardStroke = safeColor(el.strokeColor || el.color, defaultStroke);
    shapes.push(
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3.5" fill="${escapeXml(cardFill)}" stroke="${escapeXml(cardStroke)}" stroke-width="1" opacity="${op.toFixed(2)}" />`
    );
    if (el.type === "application-card" || el.type === "document-card" || el.type === "html" || el.type === "table") {
      const barH = clamp(h * 0.14, 2, 5);
      shapes.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${barH.toFixed(1)}" rx="1.5" fill="${escapeXml(cardStroke)}" opacity="0.55" />`
      );
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Board preview">
  <defs>
    <pattern id="g" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="0.75" fill="${dotColor}" />
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="${bg}" />
  <rect width="${width}" height="${height}" fill="url(#g)" />
  ${shapes.join("\n  ")}
</svg>`;

  return { svg, isEmpty: false };
}

export class BoardThumbnailCache {
  private entries = new Map<string, CachedThumbnail>();

  private keyFor(boardId: string, theme: "dark" | "light"): string {
    return `${boardId}::${theme}`;
  }

  public get(boardId: string, theme: "dark" | "light", cacheKey: string): CachedThumbnail | null {
    const k = this.keyFor(boardId, theme);
    const hit = this.entries.get(k);
    if (!hit || hit.cacheKey !== cacheKey) {
      if (hit) this.entries.delete(k);
      return null;
    }
    // LRU touch
    this.entries.delete(k);
    this.entries.set(k, hit);
    return hit;
  }

  public set(boardId: string, theme: "dark" | "light", entry: CachedThumbnail): void {
    const k = this.keyFor(boardId, theme);
    if (this.entries.has(k)) this.entries.delete(k);
    this.entries.set(k, entry);
    while (this.entries.size > MAX_CACHE_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  public invalidate(boardId: string): void {
    this.entries.delete(this.keyFor(boardId, "dark"));
    this.entries.delete(this.keyFor(boardId, "light"));
  }
}

export const boardThumbnailCache = new BoardThumbnailCache();
