/**
 * View Inspector core (Phase 9C). Read-only. Nothing in this module writes board or application state.
 *
 * Authorization reuses Phase 9B rules:
 *   - board resources: owner or read grant (decideBoardRead, same as the HTTP gate);
 *   - application records (courses, assignments, documents): owner only, via record_owners.
 *     Records without an owner row are never shown. Grants do not apply to application records in 9C.
 * Every resource decision, allowed or denied, is appended to the audit log with action "inspect.read".
 * If the audit line cannot be written, the resource is not returned (fail closed).
 */
import type { BoardAccessRepository } from "../security/boardAccessRepository";
import { writeAudit } from "../security/boardReadGate";
import { decideBoardRead, principalLabelOf, type AccessDecision, type Principal } from "../security/viewInspectorAccess";

export type InspectionLayer = "visual" | "structural" | "board" | "app-state";

export interface InspectionRecord {
  at: string;
  action: "inspect.read";
  layer: InspectionLayer;
  principal: string;
  resource: string;
  allowed: boolean;
  reason: string;
}

/**
 * A decision as the inspector records it. Board and record rules produce AccessDecision (Phase 9B reasons).
 * Browser captures also carry the server's gate status, so the reason is a plain string here.
 */
export interface InspectionDecision {
  allowed: boolean;
  reason: string;
}

export function principalLabel(principal: Principal): string {
  return principalLabelOf(principal);
}

/** Writes one audit line. Returns false when the line could not be written; callers must then withhold the data. */
export function recordInspection(
  auditPath: string,
  principal: Principal,
  layer: InspectionLayer,
  resource: string,
  decision: InspectionDecision,
  nowMs: number
): boolean {
  const line: InspectionRecord = {
    at: new Date(nowMs).toISOString(),
    action: "inspect.read",
    layer,
    principal: principalLabel(principal),
    resource,
    allowed: decision.allowed,
    reason: decision.reason,
  };
  return writeAudit(auditPath, line);
}

/** Board access: the same decision the HTTP board gate uses. */
export function boardDecision(repo: BoardAccessRepository, principal: Principal, boardId: string, nowMs: number): AccessDecision {
  const board = { id: boardId, ownerStudentId: repo.ownerOf(boardId) };
  const grants = principal.kind === "student" ? repo.grantsForBoard(boardId) : [];
  return decideBoardRead(principal, board, grants, nowMs);
}

/** Application record access: owner only. */
export function recordDecision(
  owners: { getRecordOwner(tableName: string, recordId: string): string | null },
  principal: Principal,
  tableName: string,
  recordId: string
): AccessDecision {
  // Assistant credentials never read application records in Phase 9H (deny by default).
  if (principal.kind === "assistant") return { allowed: false, reason: "ASSISTANT_RECORDS_DENIED" };
  if (principal.kind !== "student") return { allowed: false, reason: "UNAUTHENTICATED" };
  const owner = owners.getRecordOwner(tableName, recordId);
  if (owner === null) return { allowed: false, reason: "NO_OWNER" };
  if (owner === principal.studentId) return { allowed: true, reason: "OWNER" };
  return { allowed: false, reason: "NOT_PERMITTED" };
}

/** Text is never returned by the inspector. Only its length is, so content stays with the student. */
export function textSummary(value: unknown): { length: number } {
  return { length: typeof value === "string" ? value.length : 0 };
}
