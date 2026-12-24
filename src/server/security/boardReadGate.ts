/**
 * Route-level gate for board access. Behind a flag that is OFF by default: with the flag off,
 * every route behaves exactly as before. With the flag on:
 *   - reads need a verified student token and an owner or grant (decideBoardRead);
 *   - writes need a verified student token and ownership (decideBoardWrite); grants never allow writes.
 * Every decision is appended to an audit log. If the audit write fails, the access is denied (fail closed).
 */
import { createHash } from "crypto";
import { appendFileSync, mkdirSync } from "fs";
import path from "path";
import type { Request, Response } from "express";
import type { IncomingMessage } from "http";
import type { BoardAccessRepository } from "./boardAccessRepository";
import {
  buildAuditRecord,
  decideBoardRead,
  decideBoardWrite,
  verifyStudentToken,
  type AccessDecision,
  type BoardRecord,
  type Principal,
} from "./viewInspectorAccess";

export type BoardAccessLevel = "read" | "write";

export interface BoardReadGateConfig {
  enforce: boolean;
  /** Signing secret for student tokens. Empty string means no principal can be verified. */
  secret: string;
  auditPath: string;
  repo: BoardAccessRepository;
  now?: () => number;
}

export function gateConfigFromEnv(repo: BoardAccessRepository, cwd: string = process.cwd()): BoardReadGateConfig {
  return {
    enforce: process.env.FOUNDRY_VIEW_INSPECTOR_ENFORCE === "1",
    secret: String(process.env.FOUNDRY_STUDENT_TOKEN_SECRET || "").trim(),
    auditPath: path.join(cwd, "data", "view-inspector", "audit.jsonl"),
    repo,
  };
}

export const SESSION_COOKIE = "foundry_student";

/** Reads a named cookie from a Cookie header. Returns null when absent. */
export function cookieValue(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return null;
}

/** Session token from the Authorization header (Bearer) or the HttpOnly session cookie. */
export function sessionTokenFromRequest(req: Pick<IncomingMessage, "headers">): string | null {
  const match = /^Bearer (\S+)$/.exec(String(req.headers.authorization || ""));
  if (match) return match[1];
  return cookieValue(req.headers.cookie, SESSION_COOKIE);
}

/** Stored instead of the raw token, so the revocation table holds no usable session. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function principalFromRequest(
  req: Pick<IncomingMessage, "headers">,
  secret: string,
  nowMs: number,
  repo?: BoardAccessRepository
): Principal {
  if (!secret) return { kind: "anonymous" };
  const token = sessionTokenFromRequest(req);
  if (!token) return { kind: "anonymous" };
  const verified = verifyStudentToken(token, secret, nowMs);
  if (!verified.ok) return { kind: "anonymous" };
  if (repo && repo.isSessionRevoked(hashToken(token))) return { kind: "anonymous" };
  return verified.principal;
}

export function writeAudit(auditPath: string, line: object): boolean {
  try {
    mkdirSync(path.dirname(auditPath), { recursive: true });
    appendFileSync(auditPath, `${JSON.stringify(line)}\n`, "utf8");
    return true;
  } catch {
    return false;
  }
}

function decide(
  cfg: BoardReadGateConfig,
  principal: Principal,
  boardId: string,
  level: BoardAccessLevel,
  nowMs: number
): AccessDecision {
  const board: BoardRecord = { id: boardId, ownerStudentId: cfg.repo.ownerOf(boardId) };
  if (level === "write") return decideBoardWrite(principal, board);
  const grants = principal.kind === "student" ? cfg.repo.grantsForBoard(boardId) : [];
  return decideBoardRead(principal, board, grants, nowMs);
}

function decideAndAudit(
  cfg: BoardReadGateConfig,
  principal: Principal,
  boardId: string,
  level: BoardAccessLevel,
  nowMs: number
): AccessDecision {
  const decision = decide(cfg, principal, boardId, level, nowMs);
  const action = level === "write" ? "board.write" : "board.read";
  const recorded = writeAudit(cfg.auditPath, buildAuditRecord(principal, boardId, decision, nowMs, action));
  // Fail closed: if the audit line cannot be written, the access is not allowed.
  return recorded ? decision : { allowed: false, reason: "NOT_PERMITTED" };
}

/**
 * Returns true when the request may proceed. When it returns false, the response has already been sent.
 * With enforcement off, returns true and changes nothing.
 */
export function enforceBoardAccess(
  cfg: BoardReadGateConfig,
  req: Request,
  res: Response,
  boardId: string,
  level: BoardAccessLevel = "read"
): boolean {
  if (!cfg.enforce) return true;
  const nowMs = (cfg.now ?? Date.now)();
  const principal = principalFromRequest(req, cfg.secret, nowMs, cfg.repo);
  const decision = decideAndAudit(cfg, principal, boardId, level, nowMs);
  if (decision.allowed) return true;
  if (decision.reason === "UNAUTHENTICATED") {
    res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "A signed student token is required." });
  } else {
    res.status(403).json({
      ok: false,
      code: decision.reason,
      error: level === "write" ? "Only the board owner can change this board." : "Access to this board is not permitted.",
    });
  }
  return false;
}

/** Read-only form of enforceBoardAccess, kept for existing call sites. */
export function enforceBoardRead(cfg: BoardReadGateConfig, req: Request, res: Response, boardId: string): boolean {
  return enforceBoardAccess(cfg, req, res, boardId, "read");
}

/** Requires a signed-in student for routes that are not tied to one board. Sends 401 otherwise. */
export function requireSignedIn(cfg: BoardReadGateConfig, req: Request, res: Response): boolean {
  if (!cfg.enforce) return true;
  const principal = principalFromRequest(req, cfg.secret, (cfg.now ?? Date.now)(), cfg.repo);
  if (principal.kind === "student") return true;
  res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "A signed student token is required." });
  return false;
}

/**
 * Makes the signed-in student the owner of a board they just created. Without an owner, a board is
 * unreadable under enforcement, so creation must claim it. Does nothing when enforcement is off.
 */
export function claimBoardForRequester(cfg: BoardReadGateConfig, req: Request, boardId: string): void {
  if (!cfg.enforce) return;
  const principal = principalFromRequest(req, cfg.secret, (cfg.now ?? Date.now)(), cfg.repo);
  if (principal.kind !== "student") return;
  cfg.repo.setOwner(boardId, principal.studentId, (cfg.now ?? Date.now)());
}

/** Filter a board list to the boards the caller may read. With enforcement off, returns the list unchanged. */
export function filterReadableBoards<T extends { id: string }>(
  cfg: BoardReadGateConfig,
  req: Request,
  boards: T[]
): T[] {
  if (!cfg.enforce) return boards;
  const nowMs = (cfg.now ?? Date.now)();
  const principal = principalFromRequest(req, cfg.secret, nowMs, cfg.repo);
  return boards.filter((b) => decideAndAudit(cfg, principal, b.id, "read", nowMs).allowed);
}

/**
 * Board decision for a WebSocket connection, from the upgrade request's cookie.
 * Audits only when asked (denials), because a socket can ask many times per second.
 * Callers check cfg.enforce before calling this.
 */
export function authorizeSocketBoard(
  cfg: BoardReadGateConfig,
  req: Pick<IncomingMessage, "headers">,
  boardId: string,
  auditDenial: boolean,
  level: BoardAccessLevel = "read"
): AccessDecision {
  const nowMs = (cfg.now ?? Date.now)();
  const principal = principalFromRequest(req, cfg.secret, nowMs, cfg.repo);
  const decision = decide(cfg, principal, boardId, level, nowMs);
  if (!decision.allowed && auditDenial) {
    const action = level === "write" ? "board.write" : "board.read";
    writeAudit(cfg.auditPath, buildAuditRecord(principal, boardId, decision, nowMs, action));
  }
  return decision;
}
