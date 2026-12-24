/**
 * Local identity and board-read authorization for the Slate View Inspector (read-only layer).
 *
 * Scope of this module (local only):
 *  - Issues and verifies locally signed student tokens (HMAC-SHA256, Node crypto only).
 *    No external identity provider, no network calls, no dependency added.
 *  - Decides whether a verified principal may read a board. Deny by default.
 *  - Builds audit records for each decision. Records never contain board content.
 *
 * Not in this module: wiring into existing routes, the MCP server, Firebase, or any production data.
 * Boards in the current store have no owner, so they are denied until an owner is assigned.
 */
import { createHmac, timingSafeEqual } from "crypto";

export type StudentPrincipal = { kind: "student"; studentId: string };

/** The assistant products that hold individual credentials (Phase 9H). */
export type AssistantKind = "claude" | "codex" | "slate-ai";

/** One resource an assistant credential may read: a whole board (resource null), or one page or component. */
export interface AssistantScope {
  boardId: string;
  resource: ResourceRef | null;
}

/**
 * An assistant credential, resolved on each request (Phase 9H). Its access comes only from its own scopes; it never
 * inherits the issuing student's access. Revocation and expiry are checked before a principal is built.
 */
export interface AssistantPrincipal {
  kind: "assistant";
  credentialId: string;
  assistantKind: AssistantKind;
  /** The student who issued the credential. Access ends if this student no longer owns the board. */
  ownerStudentId: string;
  scopes: ReadonlyArray<AssistantScope>;
}

export type Principal = StudentPrincipal | AssistantPrincipal | { kind: "anonymous" };

/** Identifier-only label for audit lines. Never contains a token. */
export function principalLabelOf(principal: Principal): string {
  if (principal.kind === "student") return `student:${principal.studentId}`;
  if (principal.kind === "assistant") return `assistant:${principal.assistantKind}:${principal.credentialId}`;
  return "anonymous";
}

export type TokenFailure = "MALFORMED" | "BAD_SIGNATURE" | "EXPIRED" | "BAD_SECRET";

export interface BoardRecord {
  id: string;
  /** Student who owns the board. null means no owner has been assigned: the board is denied. */
  ownerStudentId: string | null;
}

export interface BoardGrant {
  boardId: string;
  granteeStudentId: string;
  scopes: ReadonlyArray<"read">;
  /** Epoch milliseconds, or null for no expiry. */
  expiresAt: number | null;
  /** Epoch milliseconds when revoked, or null if active. */
  revokedAt: number | null;
}

export type AccessReason =
  | "UNAUTHENTICATED"
  | "NO_OWNER"
  | "OWNER"
  | "GRANT"
  | "GRANT_REVOKED"
  | "GRANT_EXPIRED"
  | "NOT_PERMITTED"
  | "RESOURCE_GRANT"
  | "ASSISTANT_RECORDS_DENIED";

export interface AccessDecision {
  allowed: boolean;
  reason: AccessReason;
}

export interface AuditRecord {
  at: string;
  action: "board.read" | "board.write";
  principal: string;
  boardId: string;
  allowed: boolean;
  reason: AccessReason;
}

const TOKEN_VERSION = "v1";
const MIN_SECRET_BYTES = 32;

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(payloadPart: string, secret: string): string {
  return createHmac("sha256", secret).update(`${TOKEN_VERSION}.${payloadPart}`).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function assertSecret(secret: string): void {
  if (Buffer.byteLength(secret, "utf8") < MIN_SECRET_BYTES) {
    throw new TypeError(`Signing secret must be at least ${MIN_SECRET_BYTES} bytes.`);
  }
}

/** Issue a signed token for one student. Caller supplies the secret; it is never stored here. */
export function issueStudentToken(
  studentId: string,
  expiresAtMs: number,
  secret: string
): string {
  assertSecret(secret);
  if (!studentId || !/^[A-Za-z0-9_-]{1,64}$/.test(studentId)) {
    throw new TypeError("studentId must be 1-64 characters of letters, digits, '_' or '-'.");
  }
  const payload = b64url(JSON.stringify({ sub: studentId, exp: expiresAtMs }));
  return `${TOKEN_VERSION}.${payload}.${sign(payload, secret)}`;
}

export function verifyStudentToken(
  token: string,
  secret: string,
  nowMs: number
): { ok: true; principal: StudentPrincipal } | { ok: false; failure: TokenFailure } {
  if (Buffer.byteLength(secret, "utf8") < MIN_SECRET_BYTES) return { ok: false, failure: "BAD_SECRET" };
  const parts = String(token || "").split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) return { ok: false, failure: "MALFORMED" };
  const [, payloadPart, signature] = parts;
  if (!safeEqual(signature, sign(payloadPart, secret))) return { ok: false, failure: "BAD_SIGNATURE" };
  let claims: { sub?: unknown; exp?: unknown };
  try {
    claims = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return { ok: false, failure: "MALFORMED" };
  }
  if (typeof claims.sub !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(claims.sub)) {
    return { ok: false, failure: "MALFORMED" };
  }
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp <= nowMs) {
    return { ok: false, failure: "EXPIRED" };
  }
  return { ok: true, principal: { kind: "student", studentId: claims.sub } };
}

/**
 * Decide whether a principal may read a board. Deny by default.
 * Student isolation: a student sees only boards they own or hold an active, unexpired, read grant for.
 */
export function decideBoardRead(
  principal: Principal,
  board: BoardRecord,
  grants: ReadonlyArray<BoardGrant>,
  nowMs: number
): AccessDecision {
  if (principal.kind === "assistant") return decideAssistantBoardRead(principal, board);
  if (principal.kind !== "student") return { allowed: false, reason: "UNAUTHENTICATED" };
  if (board.ownerStudentId === null) return { allowed: false, reason: "NO_OWNER" };
  if (board.ownerStudentId === principal.studentId) return { allowed: true, reason: "OWNER" };

  const matching = grants.filter(
    (g) => g.boardId === board.id && g.granteeStudentId === principal.studentId && g.scopes.includes("read")
  );
  if (matching.some((g) => g.revokedAt === null && (g.expiresAt === null || g.expiresAt > nowMs))) {
    return { allowed: true, reason: "GRANT" };
  }
  if (matching.some((g) => g.revokedAt !== null)) return { allowed: false, reason: "GRANT_REVOKED" };
  if (matching.some((g) => g.expiresAt !== null && g.expiresAt <= nowMs)) {
    return { allowed: false, reason: "GRANT_EXPIRED" };
  }
  return { allowed: false, reason: "NOT_PERMITTED" };
}

/** Kinds of resource inside a board that can be shared on their own (Phase 9E). */
export type ResourceKind = "page" | "component";

export interface ResourceRef {
  kind: ResourceKind;
  id: string;
}

export interface ResourceGrant extends ResourceRef {
  boardId: string;
  granteeStudentId: string;
  expiresAt: number | null;
  revokedAt: number | null;
}

/**
 * Decide whether a principal may read one page or component of a board.
 * Board access (owner or an active board grant) covers every resource on the board. Otherwise an active,
 * unexpired resource grant for exactly this resource allows it. Anything else is refused with the board reason.
 */
/** Assistant board read: owner still matches the issuing student, and a whole-board scope exists. Deny by default. */
export function decideAssistantBoardRead(principal: AssistantPrincipal, board: BoardRecord): AccessDecision {
  if (board.ownerStudentId === null) return { allowed: false, reason: "NO_OWNER" };
  if (board.ownerStudentId !== principal.ownerStudentId) return { allowed: false, reason: "NOT_PERMITTED" };
  if (principal.scopes.some((s) => s.boardId === board.id && s.resource === null)) {
    return { allowed: true, reason: "GRANT" };
  }
  return { allowed: false, reason: "NOT_PERMITTED" };
}

/** Assistant resource read: a whole-board scope, or a scope naming exactly this page or component. */
export function decideAssistantResourceRead(
  principal: AssistantPrincipal,
  board: BoardRecord,
  resource: ResourceRef
): AccessDecision {
  const onBoard = decideAssistantBoardRead(principal, board);
  if (onBoard.allowed) return onBoard;
  const named = principal.scopes.some(
    (s) => s.boardId === board.id && s.resource !== null && s.resource.kind === resource.kind && s.resource.id === resource.id
  );
  if (named && board.ownerStudentId === principal.ownerStudentId) return { allowed: true, reason: "RESOURCE_GRANT" };
  return onBoard;
}

export function decideResourceRead(
  principal: Principal,
  board: BoardRecord,
  resource: ResourceRef,
  boardGrants: ReadonlyArray<BoardGrant>,
  resourceGrants: ReadonlyArray<ResourceGrant>,
  nowMs: number
): AccessDecision {
  if (principal.kind === "assistant") return decideAssistantResourceRead(principal, board, resource);
  const onBoard = decideBoardRead(principal, board, boardGrants, nowMs);
  if (onBoard.allowed || principal.kind !== "student" || board.ownerStudentId === null) return onBoard;
  const matching = resourceGrants.filter(
    (g) => g.boardId === board.id && g.kind === resource.kind && g.id === resource.id && g.granteeStudentId === principal.studentId
  );
  if (matching.some((g) => g.revokedAt === null && (g.expiresAt === null || g.expiresAt > nowMs))) {
    return { allowed: true, reason: "RESOURCE_GRANT" };
  }
  if (matching.some((g) => g.revokedAt !== null)) return { allowed: false, reason: "GRANT_REVOKED" };
  if (matching.some((g) => g.expiresAt !== null && g.expiresAt <= nowMs)) return { allowed: false, reason: "GRANT_EXPIRED" };
  return onBoard;
}

/**
 * Board write rule: only the board's owner may change it. Grants never confer write access.
 * Anonymous callers, unowned boards and boards owned by someone else are refused.
 */
export function decideBoardWrite(principal: Principal, board: BoardRecord): AccessDecision {
  if (principal.kind !== "student") return { allowed: false, reason: "UNAUTHENTICATED" };
  if (board.ownerStudentId === null) return { allowed: false, reason: "NO_OWNER" };
  if (board.ownerStudentId === principal.studentId) return { allowed: true, reason: "OWNER" };
  return { allowed: false, reason: "NOT_PERMITTED" };
}

/** Build an audit record for one decision. It holds identifiers and the outcome only, never board content. */
export function buildAuditRecord(
  principal: Principal,
  boardId: string,
  decision: AccessDecision,
  nowMs: number,
  action: "board.read" | "board.write" = "board.read"
): AuditRecord {
  return {
    at: new Date(nowMs).toISOString(),
    action,
    principal: principalLabelOf(principal),
    boardId,
    allowed: decision.allowed,
    reason: decision.reason,
  };
}
