/**
 * Pagination, cursors, response budget and redaction for the View Inspector MCP tools (Phase 9D).
 * Pure functions. Nothing here reads or writes application data.
 *
 * Cursors are opaque to the client. Each cursor records a scope (which tool and which view or filter it was
 * made for) and a revision. A cursor used against another scope is refused (INVALID_CURSOR). A cursor whose
 * revision no longer matches the board is refused (STALE_CURSOR), so a page is never stitched from two versions.
 */

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;
/** Serialized size of one tool result. Larger pages are split smaller until they fit. */
export const MAX_RESPONSE_BYTES = 96 * 1024;
/** Longest free-text field returned (titles, course names). Longer values are clipped. */
export const MAX_TEXT = 120;

export type CursorErrorCode = "INVALID_CURSOR" | "STALE_CURSOR";

interface CursorPayload {
  v: 1;
  scope: string;
  rev: number;
  offset: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
  nextCursor: string | null;
}

export function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(raw: string): CursorPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<CursorPayload>;
    if (parsed.v !== 1 || typeof parsed.scope !== "string") return null;
    if (!Number.isInteger(parsed.rev) || !Number.isInteger(parsed.offset) || (parsed.offset as number) < 0) return null;
    return parsed as CursorPayload;
  } catch {
    return null;
  }
}

/**
 * Returns one page of `all`. `scope` names the tool and the view or filter; `revision` is the board revision
 * (0 for lists that have none).
 */
export function pageOf<T>(
  all: T[],
  scope: string,
  revision: number,
  cursor: string | undefined,
  limit: number | undefined
): { ok: true; page: Page<T> } | { ok: false; code: CursorErrorCode } {
  let offset = 0;
  if (cursor) {
    const decoded = decodeCursor(cursor);
    if (!decoded || decoded.scope !== scope) return { ok: false, code: "INVALID_CURSOR" };
    if (decoded.rev !== revision) return { ok: false, code: "STALE_CURSOR" };
    offset = decoded.offset;
  }
  const size = clampLimit(limit);
  const items = all.slice(offset, offset + size);
  const end = offset + size;
  return {
    ok: true,
    page: {
      items,
      total: all.length,
      offset,
      limit: size,
      nextCursor: end < all.length ? encodeCursor({ v: 1, scope, rev: revision, offset: end }) : null,
    },
  };
}

/**
 * Like pageOf, but halves the page size while its items would exceed the response budget. The cursor in the
 * smaller page points at the first item left out, so nothing is lost. Cursor errors come back unchanged.
 */
export function pageWithinBudget<T>(
  all: T[],
  scope: string,
  revision: number,
  cursor: string | undefined,
  limit: number | undefined
): { ok: true; page: Page<T> } | { ok: false; code: CursorErrorCode } {
  const first = pageOf(all, scope, revision, cursor, limit);
  if (!first.ok) return first;
  let size = first.page.limit;
  let page = first.page;
  while (JSON.stringify(page.items).length > MAX_RESPONSE_BYTES && size > 1) {
    size = Math.max(1, Math.ceil(size / 2));
    const again = pageOf(all, scope, revision, cursor, size);
    if (!again.ok) return again;
    page = again.page;
  }
  return { ok: true, page };
}

/**
 * Redacts free text the same way the 9C structural layer does: email addresses and 6+ digit runs are replaced,
 * whitespace is collapsed, and the result is clipped.
 */
export function redactText(value: unknown, max: number = MAX_TEXT): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/\d{6,}/g, "[redacted-number]")
    .trim();
  return text.length > max ? `${text.slice(0, max)}...` : text;
}
