/**
 * Centralized security limits and content policies for educational package
 * validation. Shared by the v2 contract validator and the CLI pipeline.
 * All limits are configurable via PackageValidationOptions.
 */

export interface PackageValidationOptions {
  /** Max serialized package file size in bytes (default 5 MiB). */
  maxPackageFileBytes?: number;
  /** Max bytes for a single inline resource `content` string/structure (default 1 MiB; a 2.5 MB payload must fail). */
  maxResourceContentBytes?: number;
  /** Max serialized bytes per component (default 200_000 — matches the legacy component source policy). */
  maxComponentBytes?: number;
  /** Max JSON object/array nesting depth (default 32). */
  maxDepth?: number;
  /** Entity count ceilings. */
  maxCourses?: number;
  maxModules?: number;
  maxChapters?: number;
  maxLessons?: number;
  maxObjectives?: number;
  maxComponents?: number;
  maxResources?: number;
  /** Max entries per extension-point array (default 100). */
  maxExtensions?: number;
  /**
   * Trusted-development policy: when true, loopback/private/link-local
   * resource URLs are permitted. Default false — such URLs are rejected.
   */
  allowPrivateUrls?: boolean;
}

export const PACKAGE_LIMITS = {
  maxPackageFileBytes: 5 * 1024 * 1024,
  maxResourceContentBytes: 1024 * 1024,
  maxComponentBytes: 200_000,
  maxDepth: 32,
  maxCourses: 50,
  maxModules: 200,
  maxChapters: 500,
  maxLessons: 500,
  maxObjectives: 1_000,
  maxComponents: 500,
  maxResources: 500,
  maxExtensions: 100,
  allowPrivateUrls: false,
} as const;

export function resolveLimits(options?: PackageValidationOptions) {
  return { ...PACKAGE_LIMITS, ...(options ?? {}) };
}

// ─── Dangerous keys (prototype pollution) ────────────────────────────────────

const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export function isDangerousKey(key: string): boolean {
  return DANGEROUS_KEYS.has(key);
}

// ─── ID policy ────────────────────────────────────────────────────────────────

/** Stable, markup-free identifier: no whitespace, angle brackets, quotes, or control chars. */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$/;

export function isValidPackageId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

// ─── Text / markup policy ─────────────────────────────────────────────────────

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Active content that must never appear in trusted plain text. */
const ACTIVE_MARKUP = /<\s*(script|iframe|object|embed|form|meta|link|base)\b|javascript\s*:|data\s*:\s*text\/html|\son\w+\s*=|<\s*\/\s*(script|iframe|object|embed)/i;

export interface TextCheck {
  ok: boolean;
  reason?: 'CONTROL_CHARACTERS' | 'ACTIVE_MARKUP' | 'NOT_A_STRING';
}

/**
 * True when a string contains NUL or prohibited control characters.
 * Tab, LF, and CR are permitted per the documented text policy.
 */
export function hasUnsafeControlChars(value: string): boolean {
  return CONTROL_CHAR.test(value);
}

/** Human-readable text: string, no control characters, no active markup. */
export function checkPlainText(value: unknown): TextCheck {
  if (typeof value !== 'string') return { ok: false, reason: 'NOT_A_STRING' };
  if (CONTROL_CHAR.test(value)) return { ok: false, reason: 'CONTROL_CHARACTERS' };
  if (ACTIVE_MARKUP.test(value)) return { ok: false, reason: 'ACTIVE_MARKUP' };
  return { ok: true };
}

/**
 * sanitized-html content: markup is permitted but active content is not.
 * The runtime sanitizer remains the second line of defense; the contract
 * requires pre-sanitized input.
 */
export function checkSanitizedHtml(value: unknown): TextCheck {
  if (typeof value !== 'string') return { ok: false, reason: 'NOT_A_STRING' };
  if (CONTROL_CHAR.test(value)) return { ok: false, reason: 'CONTROL_CHARACTERS' };
  if (ACTIVE_MARKUP.test(value)) return { ok: false, reason: 'ACTIVE_MARKUP' };
  return { ok: true };
}

// ─── Path policy ──────────────────────────────────────────────────────────────

/** Local storage/path references: no traversal, null bytes, or control chars. */
export function checkLocalPath(value: string): { ok: boolean; reason?: string } {
  if (value.includes('\u0000')) return { ok: false, reason: 'NULL_BYTE' };
  if (CONTROL_CHAR.test(value)) return { ok: false, reason: 'CONTROL_CHARACTERS' };
  if (value.includes('..')) return { ok: false, reason: 'PATH_TRAVERSAL' };
  if (/^[a-zA-Z]:[\\/]/.test(value)) return { ok: false, reason: 'DRIVE_ABSOLUTE_PATH' };
  if (value.startsWith('\\\\')) return { ok: false, reason: 'UNC_PATH' };
  return { ok: true };
}

// ─── URL policy ───────────────────────────────────────────────────────────────

const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
const ALLOWED_SCHEMES = new Set(['https:', 'http:']);

function isPrivateOrLocalIpv4(h: string): boolean {
  if (h === '0.0.0.0') return true;
  if (h.startsWith('127.') || h.startsWith('169.254.') || h.startsWith('10.') || h.startsWith('192.168.')) return true;
  if (h.startsWith('172.')) {
    const second = Number(h.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

/**
 * Expand an IPv6 literal (no brackets, lowercased, dotted-quad tail allowed)
 * into its 8 hextets, or null when malformed. No dependencies.
 */
function ipv6Hextets(h: string): number[] | null {
  let s = h;
  const v4 = s.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const n = v4.slice(1).map(Number);
    if (n.length !== 4 || n.some((x) => x > 255)) return null;
    const [a, b, c, d] = n as [number, number, number, number];
    const hi = ((a << 8) | b).toString(16);
    const lo = ((c << 8) | d).toString(16);
    s = `${s.slice(0, v4.index)}${hi}:${lo}`;
  }
  if (!s.includes(':')) return null;
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const parse = (part: string): number[] => {
    if (part === '') return [];
    return part.split(':').map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  };
  const head = parse(halves[0] ?? '');
  const tail = halves.length === 2 ? parse(halves[1] ?? '') : [];
  if (head.some(Number.isNaN) || tail.some(Number.isNaN)) return null;
  if (halves.length === 2) {
    const missing = 8 - head.length - tail.length;
    if (missing < 1) return null;
    const groups = [...head, ...Array<number>(missing).fill(0), ...tail];
    return groups.length === 8 ? groups : null;
  }
  return head.length === 8 ? head : null;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  let h = hostname.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  h = h.replace(/\.+$/, ''); // trailing-dot normalization: "localhost." == "localhost"
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h.includes(':')) {
    const g = ipv6Hextets(h);
    if (!g) return true; // unparseable IPv6-looking host → treat as unsafe
    if (g.every((x) => x === 0)) return true; // :: unspecified
    const g6 = g[6];
    const g7 = g[7];
    if (g.slice(0, 7).every((x) => x === 0) && g7 === 1) return true; // ::1 loopback
    // IPv4-mapped IPv6 ::ffff:a.b.c.d → classify the embedded IPv4.
    if (g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0xffff && g6 !== undefined && g7 !== undefined) {
      return isPrivateOrLocalIpv4(`${g6 >> 8}.${g6 & 255}.${g7 >> 8}.${g7 & 255}`);
    }
    const h0 = g[0] ?? 0;
    if ((h0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local/private
    return false;
  }
  return isPrivateOrLocalIpv4(h);
}

export interface UrlCheck {
  ok: boolean;
  kind: 'url' | 'local-path' | 'invalid';
  reason?:
    | 'UNSUPPORTED_SCHEME'
    | 'FILE_SCHEME'
    | 'PRIVATE_OR_LOOPBACK_URL'
    | 'URL_CREDENTIALS'
    | 'MALFORMED_URL'
    | 'PATH_TRAVERSAL'
    | 'NULL_BYTE'
    | 'CONTROL_CHARACTERS'
    | 'DRIVE_ABSOLUTE_PATH'
    | 'UNC_PATH'
    | undefined;
}

/**
 * Classify and check a URL-bearing field. Never fetches the URL.
 * `allowPrivateUrls` is the explicit trusted-development opt-in.
 */
export function checkResourceUrl(value: string, allowPrivateUrls = false): UrlCheck {
  const schemeMatch = value.match(SCHEME_PATTERN);
  if (schemeMatch) {
    const scheme = `${schemeMatch[1]}:`.toLowerCase();
    if (scheme === 'file:') return { ok: false, kind: 'url', reason: 'FILE_SCHEME' };
    if (!ALLOWED_SCHEMES.has(scheme)) return { ok: false, kind: 'url', reason: 'UNSUPPORTED_SCHEME' };
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return { ok: false, kind: 'url', reason: 'MALFORMED_URL' };
    }
    if (url.username || url.password) return { ok: false, kind: 'url', reason: 'URL_CREDENTIALS' };
    if (!allowPrivateUrls && isPrivateOrLocalHostname(url.hostname)) {
      return { ok: false, kind: 'url', reason: 'PRIVATE_OR_LOOPBACK_URL' };
    }
    return { ok: true, kind: 'url' };
  }
  // No scheme → treat as a local storage/path reference.
  const pathCheck = checkLocalPath(value);
  if (!pathCheck.ok) return { ok: false, kind: 'local-path', reason: pathCheck.reason as UrlCheck['reason'] };
  return { ok: true, kind: 'local-path' };
}

// ─── JSON depth ───────────────────────────────────────────────────────────────

/** Maximum nesting depth of a parsed JSON value (objects + arrays). */
export function jsonDepth(value: unknown, limit: number = PACKAGE_LIMITS.maxDepth): number {
  let max = 0;
  const stack: Array<{ v: unknown; d: number }> = [{ v: value, d: 1 }];
  while (stack.length) {
    const { v, d } = stack.pop()!;
    if (d > max) max = d;
    if (d > limit) return max; // early exit; caller compares against limit
    if (Array.isArray(v)) {
      for (const item of v) stack.push({ v: item, d: d + 1 });
    } else if (v && typeof v === 'object') {
      for (const key of Object.keys(v)) stack.push({ v: (v as Record<string, unknown>)[key], d: d + 1 });
    }
  }
  return max;
}
