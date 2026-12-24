/**
 * Owner-controlled board sharing (Phase 9E).
 *
 * Uses the existing ownership and grant model (boardAccessRepository, viewInspectorAccess):
 *   - only the board's owner can list, create or revoke shares (enforceBoardAccess at "write" level);
 *   - a share is a read grant on one board, with an optional expiry;
 *   - revocation sets revoked_at, and reads check it on every request (GRANT_REVOKED / GRANT_EXPIRED);
 *   - every change is audited; if the audit line cannot be written, the change is undone and refused.
 *
 * Page- and component-level grants are not part of this model yet (see PHASE_9E notes).
 */
import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { enforceBoardAccess, writeAudit, type BoardReadGateConfig } from "./boardReadGate";

/** Longest allowed share, in minutes (90 days). */
export const MAX_SHARE_MINUTES = 90 * 24 * 60;
const STUDENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const BOARD_ID = /^[A-Za-z0-9._-]{1,120}$/;
const GRANT_ID = /^[A-Za-z0-9-]{1,80}$/;
const OBJECT_ID = /^[A-Za-z0-9._:-]{1,160}$/;

function sharingEnabled(gate: BoardReadGateConfig | null): gate is BoardReadGateConfig {
  return gate !== null && gate.enforce === true;
}

function nowOf(gate: BoardReadGateConfig): number {
  return (gate.now ?? Date.now)();
}

export function registerBoardShareRoutes(app: Express, getGate: () => BoardReadGateConfig | null): void {
  app.get("/api/boards/:id/shares", (req: Request, res: Response) => {
    const gate = getGate();
    if (!sharingEnabled(gate)) return res.status(409).json({ ok: false, code: "SHARING_REQUIRES_ENFORCEMENT", error: "Sharing needs access enforcement to be on." });
    const boardId = req.params.id;
    if (!BOARD_ID.test(boardId)) return res.status(400).json({ ok: false, code: "INVALID_BOARD_ID", error: "Board id is not valid." });
    if (!enforceBoardAccess(gate, req, res, boardId, "write")) return;
    const nowMs = nowOf(gate);
    const shares = gate.repo.grantRecordsForBoard(boardId).map((g) => ({
      grantId: g.grantId,
      granteeStudentId: g.granteeStudentId,
      resource: g.resourceKind === "board" ? { kind: "board", id: boardId } : { kind: g.resourceKind, id: g.resourceId },
      createdAt: new Date(g.createdAt).toISOString(),
      expiresAt: g.expiresAt === null ? null : new Date(g.expiresAt).toISOString(),
      revokedAt: g.revokedAt === null ? null : new Date(g.revokedAt).toISOString(),
      state: g.revokedAt !== null ? "revoked" : g.expiresAt !== null && g.expiresAt <= nowMs ? "expired" : "active",
    }));
    return res.json({ ok: true, boardId, shares, generatedAt: new Date(nowMs).toISOString() });
  });

  app.post("/api/boards/:id/shares", (req: Request, res: Response) => {
    const gate = getGate();
    if (!sharingEnabled(gate)) return res.status(409).json({ ok: false, code: "SHARING_REQUIRES_ENFORCEMENT", error: "Sharing needs access enforcement to be on." });
    const boardId = req.params.id;
    if (!BOARD_ID.test(boardId)) return res.status(400).json({ ok: false, code: "INVALID_BOARD_ID", error: "Board id is not valid." });
    if (!enforceBoardAccess(gate, req, res, boardId, "write")) return;

    const body = req.body ?? {};
    const granteeStudentId = typeof body.granteeStudentId === "string" ? body.granteeStudentId.trim() : "";
    if (!STUDENT_ID.test(granteeStudentId)) return res.status(400).json({ ok: false, code: "INVALID_GRANTEE", error: "granteeStudentId is not valid." });
    const owner = gate.repo.ownerOf(boardId);
    if (granteeStudentId === owner) return res.status(400).json({ ok: false, code: "INVALID_GRANTEE", error: "The owner already has full access." });
    const account = gate.repo.accountFor(granteeStudentId);
    if (!account || account.disabledAt !== null) return res.status(404).json({ ok: false, code: "GRANTEE_NOT_FOUND", error: "No active student has that id." });

    // Optional resource: share one page or one component of the board instead of the whole board.
    let resource: { kind: "page" | "component"; id: string } | undefined;
    if (body.resource !== undefined && body.resource !== null) {
      const kind = body.resource?.kind;
      const id = typeof body.resource?.id === "string" ? body.resource.id.trim() : "";
      if ((kind !== "page" && kind !== "component") || !OBJECT_ID.test(id)) {
        return res.status(400).json({ ok: false, code: "INVALID_RESOURCE", error: "resource must be { kind: 'page' | 'component', id }." });
      }
      resource = { kind, id };
    }

    let expiresAt: number | null = null;
    if (body.expiresInMinutes !== undefined && body.expiresInMinutes !== null) {
      const minutes = Number(body.expiresInMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_SHARE_MINUTES) {
        return res.status(400).json({ ok: false, code: "INVALID_EXPIRY", error: `expiresInMinutes must be a whole number from 1 to ${MAX_SHARE_MINUTES}.` });
      }
      expiresAt = nowOf(gate) + minutes * 60_000;
    }

    const nowMs = nowOf(gate);
    const grantId = randomUUID();
    gate.repo.createGrant({ grantId, boardId, granteeStudentId, expiresAt, nowMs, resource });
    const audited = writeAudit(gate.auditPath, {
      at: new Date(nowMs).toISOString(),
      action: "board.share.create",
      boardId,
      ownerStudentId: owner,
      granteeStudentId,
      grantId,
      resource: resource ? { kind: resource.kind, id: resource.id } : { kind: "board", id: boardId },
      expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
      allowed: true,
    });
    if (!audited) {
      // Fail closed: the share is not kept if its audit line cannot be written.
      gate.repo.revokeGrant(grantId, nowMs);
      return res.status(503).json({ ok: false, code: "AUDIT_UNAVAILABLE", error: "The share could not be recorded. Nothing was shared." });
    }
    return res.status(201).json({
      ok: true,
      share: {
        grantId,
        boardId,
        granteeStudentId,
        resource: resource ? { kind: resource.kind, id: resource.id } : { kind: "board", id: boardId },
        expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
        state: "active",
      },
    });
  });

  app.post("/api/boards/:id/shares/:grantId/revoke", (req: Request, res: Response) => {
    const gate = getGate();
    if (!sharingEnabled(gate)) return res.status(409).json({ ok: false, code: "SHARING_REQUIRES_ENFORCEMENT", error: "Sharing needs access enforcement to be on." });
    const boardId = req.params.id;
    const grantId = req.params.grantId;
    if (!BOARD_ID.test(boardId) || !GRANT_ID.test(grantId)) return res.status(400).json({ ok: false, code: "INVALID_ID", error: "Board or share id is not valid." });
    if (!enforceBoardAccess(gate, req, res, boardId, "write")) return;

    const record = gate.repo.grantRecordsForBoard(boardId).find((g) => g.grantId === grantId);
    if (!record) return res.status(404).json({ ok: false, code: "SHARE_NOT_FOUND", error: "No share with that id is on this board." });
    if (record.revokedAt !== null) return res.json({ ok: true, alreadyRevoked: true, grantId });

    const nowMs = nowOf(gate);
    const revoked = gate.repo.revokeGrant(grantId, nowMs);
    const audited = writeAudit(gate.auditPath, {
      at: new Date(nowMs).toISOString(),
      action: "board.share.revoke",
      boardId,
      ownerStudentId: gate.repo.ownerOf(boardId),
      granteeStudentId: record.granteeStudentId,
      grantId,
      allowed: true,
    });
    if (!audited) {
      // The revocation itself is safe to keep; the caller is told the audit line is missing.
      return res.status(503).json({ ok: false, code: "AUDIT_UNAVAILABLE", error: "The share was revoked but the change could not be recorded.", grantId });
    }
    return res.json({ ok: true, revoked, grantId, revokedAt: new Date(nowMs).toISOString() });
  });
}
