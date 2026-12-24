/**
 * Stable view links (Phase 9E).
 *
 * A link is a reference to an object by its canonical id. It is not a capability: it grants nothing by itself.
 * Every resolution is checked again against the caller's current access (Phase 9B owner, grants, expiry and
 * revocation), so a link to a board the caller cannot read resolves to the same refusal as an unknown id.
 *
 * Forms (the `foundry-view:` prefix is optional on input and always present on output):
 *   foundry-view:board:<boardId>
 *   foundry-view:board:<boardId>/page:<pageId>
 *   foundry-view:board:<boardId>/component:<elementId>
 *   foundry-view:app:courses | app:assignments | app:documents   (application panels)
 *
 * Titles are not part of a link, so renaming a board or page does not break it.
 */

export const LINK_PREFIX = "foundry-view:";

export type AppSection = "courses" | "assignments" | "documents";

export type LinkRef =
  | { kind: "board"; boardId: string }
  | { kind: "page"; boardId: string; pageId: string }
  | { kind: "component"; boardId: string; componentId: string }
  | { kind: "app"; section: AppSection };

const BOARD_ID = "[A-Za-z0-9._-]{1,120}";
const OBJECT_ID = "[A-Za-z0-9._:-]{1,160}";

const BOARD_LINK = new RegExp(`^board:(${BOARD_ID})$`);
const PAGE_LINK = new RegExp(`^board:(${BOARD_ID})/page:(${OBJECT_ID})$`);
const COMPONENT_LINK = new RegExp(`^board:(${BOARD_ID})/component:(${OBJECT_ID})$`);
const APP_LINK = /^app:(courses|assignments|documents)$/;

/** Parses a link. Returns null for anything that is not one of the forms above. Never throws. */
export function parseLink(raw: string): LinkRef | null {
  if (typeof raw !== "string") return null;
  const body = raw.trim().replace(/^foundry-view:/, "");
  if (body.length === 0 || body.length > 400) return null;
  let m = PAGE_LINK.exec(body);
  if (m) return { kind: "page", boardId: m[1], pageId: m[2] };
  m = COMPONENT_LINK.exec(body);
  if (m) return { kind: "component", boardId: m[1], componentId: m[2] };
  m = BOARD_LINK.exec(body);
  if (m) return { kind: "board", boardId: m[1] };
  m = APP_LINK.exec(body);
  if (m) return { kind: "app", section: m[1] as AppSection };
  return null;
}

/** Formats a reference as a stable link. Throws on ids that would not parse back, so a bad link is never issued. */
export function formatLink(ref: LinkRef): string {
  let body: string;
  if (ref.kind === "board") body = `board:${ref.boardId}`;
  else if (ref.kind === "page") body = `board:${ref.boardId}/page:${ref.pageId}`;
  else if (ref.kind === "component") body = `board:${ref.boardId}/component:${ref.componentId}`;
  else body = `app:${ref.section}`;
  const link = `${LINK_PREFIX}${body}`;
  const back = parseLink(link);
  if (!back || JSON.stringify(back) !== JSON.stringify(ref)) throw new TypeError("Link would not resolve to the same object.");
  return link;
}
