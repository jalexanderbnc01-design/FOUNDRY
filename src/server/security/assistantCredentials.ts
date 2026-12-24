/**
 * Dedicated assistant credentials (Phase 9H).
 *
 *   - An assistant (Claude, Codex, Slate AI) gets its own credential, separate from any student session. The token
 *     is random, shown once at creation, and stored only as a SHA-256 hash.
 *   - A credential has one assistant kind, an owner (the student who issued it), explicit scopes (whole boards, or
 *     named pages or components on boards the owner owns), and a required expiry. Revocation is immediate.
 *   - On the MCP endpoint, a student session token in a Bearer header is refused. Assistants use only their own
 *     credential. Student web sessions (the HttpOnly cookie) keep their existing meaning.
 *   - An assistant never reads application records (courses, assignments, documents) and never captures a board.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { BoardAccessRepository } from "./boardAccessRepository";
import { principalFromRequest, sessionTokenFromRequest } from "./boardReadGate";
import {
  type AssistantKind,
  type AssistantPrincipal,
  type AssistantScope,
  type Principal,
} from "./viewInspectorAccess";

export const ASSISTANT_KINDS: readonly AssistantKind[] = ["claude", "codex", "slate-ai"];
export const ASSISTANT_TOKEN_PREFIX = "fia_";
/** Longest credential lifetime: 30 days. Every credential expires; none is open-ended. */
export const MAX_ASSISTANT_MINUTES = 30 * 24 * 60;
export const MAX_ASSISTANT_SCOPES = 20;
export const ASSISTANT_LABEL = /^[A-Za-z0-9 _.-]{1,64}$/;

/** Why a presented assistant token was refused. Used as the audit reason as ASSISTANT_CREDENTIAL_<failure>. */
export type AssistantCredentialFailure = "MALFORMED" | "UNKNOWN" | "REVOKED" | "EXPIRED" | "OWNER_DISABLED";

export function generateAssistantToken(): string {
  return `${ASSISTANT_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function hashAssistantToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newCredentialId(): string {
  return randomUUID();
}

/** Looks up a presented assistant token and checks it on every call. */
export function resolveAssistantPrincipal(
  repo: BoardAccessRepository,
  token: string,
  nowMs: number
): { ok: true; principal: AssistantPrincipal } | { ok: false; failure: AssistantCredentialFailure } {
  if (!token.startsWith(ASSISTANT_TOKEN_PREFIX) || token.length < 40 || token.length > 128) {
    return { ok: false, failure: "MALFORMED" };
  }
  const row = repo.assistantCredentialByTokenHash(hashAssistantToken(token));
  if (!row) return { ok: false, failure: "UNKNOWN" };
  if (row.revokedAt !== null) return { ok: false, failure: "REVOKED" };
  if (row.expiresAt <= nowMs) return { ok: false, failure: "EXPIRED" };
  const owner = repo.accountFor(row.ownerStudentId);
  if (!owner || owner.disabledAt !== null) return { ok: false, failure: "OWNER_DISABLED" };
  if (!ASSISTANT_KINDS.includes(row.assistantKind as AssistantKind)) return { ok: false, failure: "MALFORMED" };
  const scopes: AssistantScope[] = repo.scopesForAssistantCredential(row.credentialId);
  return {
    ok: true,
    principal: {
      kind: "assistant",
      credentialId: row.credentialId,
      assistantKind: row.assistantKind as AssistantKind,
      ownerStudentId: row.ownerStudentId,
      scopes,
    },
  };
}

export interface McpPrincipalResult {
  principal: Principal;
  /** Set when a presented credential was refused. Written to the audit reason of the refused call. */
  credentialFailure: string | null;
}

/**
 * Principal for one MCP request.
 *   - An Authorization header is authoritative. Only `Bearer fia_...` is accepted; any other Bearer value is refused.
 *   - With no Authorization header, the student web session cookie is read exactly as before.
 */
export function mcpPrincipalFromRequest(
  req: Pick<IncomingMessage, "headers">,
  secret: string,
  nowMs: number,
  repo: BoardAccessRepository
): McpPrincipalResult {
  const auth = req.headers.authorization;
  if (auth !== undefined) {
    const match = /^Bearer (\S+)$/.exec(String(auth));
    if (!match) return { principal: { kind: "anonymous" }, credentialFailure: "ASSISTANT_CREDENTIAL_MALFORMED" };
    const token = match[1];
    if (!token.startsWith(ASSISTANT_TOKEN_PREFIX)) {
      // A student session token, or any other Bearer value, is not an assistant credential.
      return { principal: { kind: "anonymous" }, credentialFailure: "ASSISTANT_CREDENTIAL_NOT_ASSISTANT" };
    }
    const resolved = resolveAssistantPrincipal(repo, token, nowMs);
    if ("failure" in resolved) return { principal: { kind: "anonymous" }, credentialFailure: `ASSISTANT_CREDENTIAL_${resolved.failure}` };
    return { principal: resolved.principal, credentialFailure: null };
  }
  const principal = principalFromRequest({ headers: { cookie: req.headers.cookie } }, secret, nowMs, repo);
  return { principal, credentialFailure: null };
}

/** The student web session cookie, for a capture run as that student. Never set for an assistant. */
export function studentSessionCookieFor(req: Pick<IncomingMessage, "headers">, principal: Principal): string | null {
  if (principal.kind !== "student") return null;
  if (req.headers.authorization !== undefined) return null;
  return sessionTokenFromRequest({ headers: { cookie: req.headers.cookie } });
}
