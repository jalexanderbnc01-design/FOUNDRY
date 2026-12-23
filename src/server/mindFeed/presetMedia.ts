import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { MIND_FEED_POST_CATEGORIES, type MindFeedPostCategory } from "./mindFeedContract";
import { PackageServiceError } from "../academicPackage/AcademicPackageService";

/**
 * Slate AI Teacher preset media authority.
 *
 * Presets are user-supplied local image files described by a manifest. Every
 * entry is validated before use: the file must live inside the preset
 * directory (no traversal), match a supported MIME type by magic-byte
 * signature (not extension), match its declared SHA-256, stay within size and
 * dimension limits, carry alt text, and only serve categories it declares.
 * SVG is rejected outright. There is no remote URL and no image generation.
 */

export const PRESET_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type PresetMime = (typeof PRESET_MIME_TYPES)[number];

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DIMENSION = 4096;
const MIN_DIMENSION = 16;
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

export interface PresetManifestEntry {
  presetId: string;
  file: string;
  category: string;
  altText: string;
  aspectRatio?: string;
  width?: number;
  height?: number;
  mimeType: PresetMime;
  sha256: string;
  active?: boolean;
  allowedCategories?: string[];
  courseId?: string;
  theme?: string;
  attribution?: string;
}

export interface PresetRecord extends PresetManifestEntry {
  active: boolean;
  validatedAt: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function detectMime(buf: Buffer): PresetMime | null {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Parse pixel dimensions from PNG/JPEG/WebP headers. Returns null when unparseable. */
export function readImageDimensions(buf: Buffer, mime: PresetMime): { width: number; height: number } | null {
  try {
    if (mime === "image/png" && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
    if (mime === "image/jpeg") {
      let off = 2;
      while (off + 9 < buf.length) {
        if (buf[off] !== 0xff) { off++; continue; }
        const marker = buf[off + 1];
        const len = buf.readUInt16BE(off + 2);
        // SOF markers carry dimensions
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
        }
        off += 2 + len;
      }
      return null;
    }
    if (mime === "image/webp") {
      const fmt = buf.toString("ascii", 12, 16);
      if (fmt === "VP8X" && buf.length >= 30) {
        return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
      }
      if (fmt === "VP8 " && buf.length >= 30) {
        return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      }
      if (fmt === "VP8L" && buf.length >= 25) {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
    }
  } catch { /* fall through */ }
  return null;
}

/** Resolve a manifest `file` value inside the preset dir; rejects traversal/absolute/odd names. */
export function resolvePresetPath(dir: string, file: string): string {
  if (typeof file !== "string" || !file.trim()) throw new PackageServiceError("PRESET_PATH_INVALID", 422, "Preset file is required.");
  const rel = file.trim().replace(/\\/g, "/");
  if (path.isAbsolute(rel) || rel.startsWith("/") || rel.includes("..") || rel.includes("\0")) {
    throw new PackageServiceError("PRESET_PATH_TRAVERSAL", 422, "Preset file path must stay inside the preset directory.");
  }
  const base = path.resolve(dir);
  const abs = path.resolve(base, rel);
  if (!abs.startsWith(base + path.sep) && abs !== base) {
    throw new PackageServiceError("PRESET_PATH_TRAVERSAL", 422, "Preset file path escapes the preset directory.");
  }
  if (!SAFE_NAME.test(path.basename(abs))) {
    throw new PackageServiceError("PRESET_NAME_UNSAFE", 422, "Preset filename is not safe.");
  }
  return abs;
}

export interface PresetValidationResult {
  ok: boolean;
  errors: string[];
  record?: PresetRecord;
}

/** Full file-level validation for one manifest entry. */
export function validatePresetEntry(dir: string, raw: unknown): PresetValidationResult {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ["preset entry must be an object"] };
  const allowedKeys = new Set(["presetId", "file", "category", "altText", "aspectRatio", "width", "height", "mimeType", "sha256", "active", "allowedCategories", "courseId", "theme", "attribution"]);
  for (const k of Object.keys(raw)) if (!allowedKeys.has(k)) errors.push(`unknown field: ${k}`);

  const presetId = typeof raw.presetId === "string" && SAFE_NAME.test(raw.presetId) ? raw.presetId : null;
  if (!presetId) errors.push("presetId must be a safe identifier");
  if (typeof raw.category !== "string" || !(MIND_FEED_POST_CATEGORIES as readonly string[]).includes(raw.category)) {
    errors.push(`category must be one of ${MIND_FEED_POST_CATEGORIES.join(", ")}`);
  }
  if (typeof raw.altText !== "string" || !raw.altText.trim() || raw.altText.length > 300) {
    errors.push("altText is required (max 300 chars)");
  }
  if (typeof raw.mimeType !== "string" || !(PRESET_MIME_TYPES as readonly string[]).includes(raw.mimeType)) {
    errors.push(`mimeType must be one of ${PRESET_MIME_TYPES.join(", ")} (SVG is not supported)`);
  }
  if (typeof raw.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(raw.sha256)) {
    errors.push("sha256 must be a 64-char hex digest");
  }
  let allowedCategories: string[] | undefined;
  if (raw.allowedCategories !== undefined) {
    if (!Array.isArray(raw.allowedCategories) || raw.allowedCategories.length === 0 ||
        !raw.allowedCategories.every((c) => typeof c === "string" && (MIND_FEED_POST_CATEGORIES as readonly string[]).includes(c))) {
      errors.push("allowedCategories must be a non-empty subset of post categories");
    } else {
      allowedCategories = [...new Set(raw.allowedCategories as string[])];
    }
  }
  for (const dim of ["width", "height"] as const) {
    if (raw[dim] !== undefined && (typeof raw[dim] !== "number" || !Number.isInteger(raw[dim]) || (raw[dim] as number) < MIN_DIMENSION || (raw[dim] as number) > MAX_DIMENSION)) {
      errors.push(`${dim} must be an integer between ${MIN_DIMENSION} and ${MAX_DIMENSION}`);
    }
  }
  if (errors.length || !presetId) return { ok: false, errors };

  let abs: string;
  try {
    abs = resolvePresetPath(dir, String(raw.file));
  } catch (e: any) {
    return { ok: false, errors: [e?.message || "invalid preset path"] };
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    return { ok: false, errors: [`preset file not found: ${raw.file}`] };
  }
  const buf = fs.readFileSync(abs);
  if (buf.length === 0 || buf.length > MAX_FILE_BYTES) {
    return { ok: false, errors: [`preset file must be 1 byte to ${MAX_FILE_BYTES} bytes`] };
  }
  const mime = detectMime(buf);
  if (!mime) return { ok: false, errors: ["preset file signature is not a supported raster image (PNG/JPEG/WebP)"] };
  if (mime !== raw.mimeType) return { ok: false, errors: [`mimeType ${raw.mimeType} does not match file signature ${mime}`] };
  const hash = crypto.createHash("sha256").update(buf).digest("hex");
  if (hash !== String(raw.sha256).toLowerCase()) {
    return { ok: false, errors: ["sha256 does not match file contents"] };
  }
  const dims = readImageDimensions(buf, mime);
  if (!dims) return { ok: false, errors: ["could not read image dimensions"] };
  if (dims.width > MAX_DIMENSION || dims.height > MAX_DIMENSION || dims.width < MIN_DIMENSION || dims.height < MIN_DIMENSION) {
    return { ok: false, errors: [`dimensions ${dims.width}x${dims.height} outside allowed range`] };
  }
  if (typeof raw.width === "number" && raw.width !== dims.width) errors.push(`declared width ${raw.width} != actual ${dims.width}`);
  if (typeof raw.height === "number" && raw.height !== dims.height) errors.push(`declared height ${raw.height} != actual ${dims.height}`);
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    record: {
      presetId,
      file: String(raw.file).trim().replace(/\\/g, "/"),
      category: raw.category as string,
      altText: (raw.altText as string).trim(),
      aspectRatio: typeof raw.aspectRatio === "string" ? raw.aspectRatio : undefined,
      width: dims.width,
      height: dims.height,
      mimeType: mime,
      sha256: hash,
      active: raw.active !== false,
      allowedCategories: allowedCategories ?? [raw.category as string],
      courseId: typeof raw.courseId === "string" ? raw.courseId : undefined,
      theme: typeof raw.theme === "string" ? raw.theme : undefined,
      attribution: typeof raw.attribution === "string" ? raw.attribution : undefined,
      validatedAt: Date.now(),
    },
  };
}

/** Deterministic preset selection: category → course-specific → active → stable id order → generic fallback. */
export function selectPreset(
  presets: PresetRecord[],
  opts: { category: MindFeedPostCategory | string; courseId?: string },
): PresetRecord | null {
  const category = String(opts.category);
  const courseId = opts.courseId ? String(opts.courseId) : undefined;
  const eligible = presets.filter((p) =>
    p.active === true &&
    (p.allowedCategories || []).includes(category) &&
    (!p.courseId || !courseId || p.courseId === courseId),
  );
  if (!eligible.length) return null;
  const courseSpecific = courseId ? eligible.filter((p) => p.courseId === courseId) : [];
  const pool = courseSpecific.length ? courseSpecific : eligible.filter((p) => !p.courseId);
  const fallback = pool.length ? pool : eligible;
  return [...fallback].sort((a, b) => a.presetId.localeCompare(b.presetId))[0] ?? null;
}

export class PresetRegistry {
  constructor(private readonly dir: string) {}

  get directory(): string { return this.dir; }

  /** Read + strictly validate the manifest. Invalid entries are reported, never silently used. */
  loadManifest(): { entries: PresetRecord[]; errors: Array<{ presetId?: string; errors: string[] }> } {
    const manifestPath = path.join(this.dir, "manifest.json");
    if (!fs.existsSync(manifestPath)) return { entries: [], errors: [] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch {
      return { entries: [], errors: [{ errors: ["manifest.json is not valid JSON"] }] };
    }
    const list = isRecord(parsed) && Array.isArray(parsed.presets) ? parsed.presets : Array.isArray(parsed) ? parsed : null;
    if (!list) return { entries: [], errors: [{ errors: ["manifest must be { presets: [...] } or an array"] }] };
    const entries: PresetRecord[] = [];
    const errors: Array<{ presetId?: string; errors: string[] }> = [];
    for (const item of list) {
      const result = validatePresetEntry(this.dir, item);
      if (result.ok && result.record) entries.push(result.record);
      else errors.push({ presetId: isRecord(item) ? String(item.presetId ?? "") : undefined, errors: result.errors });
    }
    return { entries, errors };
  }

  /** Upsert validated presets into the shared DB, preserving operator-set active flags. */
  sync(db: DatabaseSync): { synced: number; rejected: number } {
    const { entries, errors } = this.loadManifest();
    const upsert = db.prepare(`INSERT INTO mind_feed_media_presets
      (preset_id, file_path, category, alt_text, aspect_ratio, width, height, mime_type, sha256, active, allowed_categories_json, course_id, theme, attribution, validated_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(preset_id) DO UPDATE SET
        file_path=excluded.file_path, category=excluded.category, alt_text=excluded.alt_text,
        aspect_ratio=excluded.aspect_ratio, width=excluded.width, height=excluded.height,
        mime_type=excluded.mime_type, sha256=excluded.sha256,
        allowed_categories_json=excluded.allowed_categories_json, course_id=excluded.course_id,
        theme=excluded.theme, attribution=excluded.attribution,
        validated_at=excluded.validated_at, updated_at=excluded.updated_at`);
    const now = Date.now();
    for (const e of entries) {
      upsert.run(
        e.presetId, e.file, e.category, e.altText, e.aspectRatio ?? null, e.width ?? null, e.height ?? null,
        e.mimeType, e.sha256,
        // Preserve existing active flag; new presets take manifest value.
        (db.prepare("SELECT active FROM mind_feed_media_presets WHERE preset_id = ?").get(e.presetId) as any)?.active ?? (e.active ? 1 : 0),
        JSON.stringify(e.allowedCategories ?? [e.category]), e.courseId ?? null, e.theme ?? null, e.attribution ?? null,
        e.validatedAt, now,
      );
    }
    return { synced: entries.length, rejected: errors.length };
  }

  list(db: DatabaseSync): PresetRecord[] {
    const rows = db.prepare("SELECT * FROM mind_feed_media_presets ORDER BY preset_id").all() as any[];
    return rows.map((r) => ({
      presetId: r.preset_id,
      file: r.file_path,
      category: r.category,
      altText: r.alt_text,
      aspectRatio: r.aspect_ratio ?? undefined,
      width: r.width ?? undefined,
      height: r.height ?? undefined,
      mimeType: r.mime_type,
      sha256: r.sha256,
      active: r.active === 1,
      allowedCategories: JSON.parse(r.allowed_categories_json || "[]"),
      courseId: r.course_id ?? undefined,
      theme: r.theme ?? undefined,
      attribution: r.attribution ?? undefined,
      validatedAt: r.validated_at,
    }));
  }

  setActive(db: DatabaseSync, presetId: string, active: boolean): PresetRecord {
    const row = db.prepare("SELECT * FROM mind_feed_media_presets WHERE preset_id = ?").get(presetId) as any;
    if (!row) throw new PackageServiceError("PRESET_NOT_FOUND", 404, "Preset not found.");
    // Re-validate the file before re-activating so a swapped/corrupt file can't go live.
    if (active) {
      const check = validatePresetEntry(this.dir, {
        presetId: row.preset_id, file: row.file_path, category: row.category, altText: row.alt_text,
        aspectRatio: row.aspect_ratio ?? undefined, width: row.width ?? undefined, height: row.height ?? undefined,
        mimeType: row.mime_type, sha256: row.sha256, allowedCategories: JSON.parse(row.allowed_categories_json || "[]"),
        courseId: row.course_id ?? undefined, theme: row.theme ?? undefined, attribution: row.attribution ?? undefined,
      });
      if (!check.ok) throw new PackageServiceError("PRESET_REVALIDATION_FAILED", 422, `Preset failed re-validation: ${check.errors.join("; ")}`);
    }
    db.prepare("UPDATE mind_feed_media_presets SET active = ?, updated_at = ? WHERE preset_id = ?").run(active ? 1 : 0, Date.now(), presetId);
    return this.list(db).find((p) => p.presetId === presetId)!;
  }

  /** Absolute path for serving, re-checked against traversal rules every time. */
  filePathFor(preset: PresetRecord): string {
    return resolvePresetPath(this.dir, preset.file);
  }
}

export function defaultPresetDir(): string {
  return process.env.FOUNDRY_MIND_FEED_PRESET_DIR
    ? path.resolve(process.env.FOUNDRY_MIND_FEED_PRESET_DIR)
    : path.join(process.cwd(), "public", "media", "mind-feed", "presets");
}
