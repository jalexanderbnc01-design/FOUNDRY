/**
 * Assistant credential management (Phase 9H). Student web sessions only; an assistant credential cannot manage
 * credentials.
 *
 *   POST /api/assistants                  create a credential (token returned once)
 *   GET  /api/assistants                  list the caller's credentials (never returns tokens)
 *   POST /api/assistants/:id/revoke       revoke one credential immediately
 *
 * Every change is audited. If a creation's audit line cannot be written, the credential is revoked and the request is
 * refused (fail closed). A revocation takes effect even if its audit line fails; the response then says so.
 */
import type { Express, Request, Response } from "express";
import { principalFromRequest, writeAudit, type BoardReadGateConfig } from "./boardReadGate";
import {
  ASSISTANT_KINDS,
  ASSISTANT_LABEL,
  MAX_ASSISTANT_MINUTES,
  MAX_ASSISTANT_SCOPES,
  generateAssistantToken,
  hashAssistantToken,
  newCredentialId,
} from "./assistantCredentials";
import type { AssistantKind } from "./viewInspectorAccess";

const BOARD_ID = /^[A-Za-z0-9._-]{1,120}$/;
const OBJECT_ID = /^[A-Za-z0-9._:-]{1,160}$/;
const CREDENTIAL_ID = /^[A-Za-z0-9-]{1,64}$/;

type ScopeInput = { boardId: string; resource: { kind: "page" | "component"; id: string } | null };

function enforcementOn(gate: BoardReadGateConfig | null): gate is BoardReadGateConfig {
  return gate !== null && gate.enforce === true;
}

function notEnforced(res: Response) {
  return res.status(409).json({ ok: false, code: "ASSISTANTS_REQUIRE_ENFORCEMENT", error: "Assistant access needs access enforcement to be on." });
}

function stateOf(row: { expiresAt: number; revokedAt: number | null }, nowMs: number): "active" | "expired" | "revoked" {
  if (row.revokedAt !== null) return "revoked";
  if (row.expiresAt <= nowMs) return "expired";
  return "active";
}

/** Validates a create request. Returns the cleaned values or an error for the response. */
function parseCreate(body: unknown): { ok: true; value: { assistantKind: AssistantKind; label: string; expiresInMinutes: number; scopes: ScopeInput[] } } | { ok: false; code: string; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const assistantKind = b.assistantKind;
  if (typeof assistantKind !== "string" || !ASSISTANT_KINDS.includes(assistantKind as AssistantKind)) {
    return { ok: false, code: "INVALID_ASSISTANT_KIND", error: "assistantKind must be claude, codex or slate-ai." };
  }
  const label = typeof b.label === "string" ? b.label.trim() : "";
  if (!ASSISTANT_LABEL.test(label)) {
    return { ok: false, code: "INVALID_LABEL", error: "label must be 1-64 letters, digits, spaces, '.', '_' or '-'." };
  }
  const minutes = Number(b.expiresInMinutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_ASSISTANT_MINUTES) {
    return { ok: false, code: "INVALID_EXPIRY", error: `expiresInMinutes must be a whole number from 1 to ${MAX_ASSISTANT_MINUTES}. Every credential expires.` };
  }
  if (!Array.isArray(b.scopes) || b.scopes.length < 1 || b.scopes.length > MAX_ASSISTANT_SCOPES) {
    return { ok: false, code: "INVALID_SCOPES", error: `scopes must list 1 to ${MAX_ASSISTANT_SCOPES} boards or resources.` };
  }
  const scopes: ScopeInput[] = [];
  for (const raw of b.scopes as Array<Record<string, unknown>>) {
    const boardId = typeof raw?.boardId === "string" ? raw.boardId : "";
    if (!BOARD_ID.test(boardId)) return { ok: false, code: "INVALID_SCOPE", error: "Each scope needs a valid boardId." };
    if (raw.resource === undefined || raw.resource === null) {
      scopes.push({ boardId, resource: null });
      continue;
    }
    const resource = raw.resource as Record<string, unknown>;
    const kind = resource.kind;
    const id = typeof resource.id === "string" ? resource.id.trim() : "";
    if ((kind !== "page" && kind !== "component") || !OBJECT_ID.test(id)) {
      return { ok: false, code: "INVALID_SCOPE", error: "A resource scope must be { kind: 'page' | 'component', id }." };
    }
    scopes.push({ boardId, resource: { kind, id } });
  }
  return { ok: true, value: { assistantKind: assistantKind as AssistantKind, label, expiresInMinutes: minutes, scopes } };
}

export function registerAssistantCredentialRoutes(app: Express, getGate: () => BoardReadGateConfig | null): void {
  app.post("/api/assistants", (req: Request, res: Response) => {
    const gate = getGate();
    if (!enforcementOn(gate)) return notEnforced(res);
    const nowMs = (gate.now ?? Date.now)();
    const principal = principalFromRequest(req, gate.secret, nowMs, gate.repo);
    if (principal.kind !== "student") return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Sign in as a student to manage assistant access." });

    const parsed = parseCreate(req.body);
    if ("code" in parsed) return res.status(400).json({ ok: false, code: parsed.code, error: parsed.error });
    const { assistantKind, label, expiresInMinutes, scopes } = parsed.value;

    // Only the owner of every scoped board may grant assistant access to it.
    for (const scope of scopes) {
      if (gate.repo.ownerOf(scope.boardId) !== principal.studentId) {
        return res.status(403).json({ ok: false, code: "NOT_BOARD_OWNER", error: "Only the board owner can give an assistant access to a board." });
      }
    }

    const credentialId = newCredentialId();
    const token = generateAssistantToken();
    const expiresAt = nowMs + expiresInMinutes * 60_000;
    gate.repo.createAssistantCredential({
      credentialId,
      assistantKind,
      label,
      ownerStudentId: principal.studentId,
      tokenHash: hashAssistantToken(token),
      createdAt: nowMs,
      expiresAt,
      scopes,
    });
    const audited = writeAudit(gate.auditPath, {
      at: new Date(nowMs).toISOString(),
      action: "assistant.credential.create",
      principal: `student:${principal.studentId}`,
      credentialId,
      assistantKind,
      scopes: scopes.map((s) => ({ boardId: s.boardId, resource: s.resource })),
      expiresAt: new Date(expiresAt).toISOString(),
      allowed: true,
    });
    if (!audited) {
      // Fail closed: the credential is not kept if its creation cannot be recorded.
      gate.repo.revokeAssistantCredential(credentialId, nowMs);
      return res.status(503).json({ ok: false, code: "AUDIT_UNAVAILABLE", error: "The credential could not be recorded. Nothing was created." });
    }
    return res.status(201).json({
      ok: true,
      credential: { credentialId, assistantKind, label, createdAt: new Date(nowMs).toISOString(), expiresAt: new Date(expiresAt).toISOString(), state: "active", scopes },
      token,
      notice: "This token is shown once. Store it only in the assistant's own secret store. It cannot be shown again.",
    });
  });

  app.get("/api/assistants", (req: Request, res: Response) => {
    const gate = getGate();
    if (!enforcementOn(gate)) return notEnforced(res);
    const nowMs = (gate.now ?? Date.now)();
    const principal = principalFromRequest(req, gate.secret, nowMs, gate.repo);
    if (principal.kind !== "student") return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Sign in as a student to manage assistant access." });
    const rows = gate.repo.assistantCredentialsForOwner(principal.studentId);
    return res.status(200).json({
      ok: true,
      credentials: rows.map((row) => ({
        credentialId: row.credentialId,
        assistantKind: row.assistantKind,
        label: row.label,
        createdAt: new Date(row.createdAt).toISOString(),
        expiresAt: new Date(row.expiresAt).toISOString(),
        revokedAt: row.revokedAt === null ? null : new Date(row.revokedAt).toISOString(),
        state: stateOf(row, nowMs),
        scopes: gate.repo.scopesForAssistantCredential(row.credentialId),
      })),
    });
  });

  app.post("/api/assistants/:credentialId/revoke", (req: Request, res: Response) => {
    const gate = getGate();
    if (!enforcementOn(gate)) return notEnforced(res);
    const nowMs = (gate.now ?? Date.now)();
    const principal = principalFromRequest(req, gate.secret, nowMs, gate.repo);
    if (principal.kind !== "student") return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Sign in as a student to manage assistant access." });
    const credentialId = req.params.credentialId;
    if (!CREDENTIAL_ID.test(credentialId)) return res.status(400).json({ ok: false, code: "INVALID_CREDENTIAL_ID", error: "Credential id is not valid." });
    const row = gate.repo.assistantCredential(credentialId);
    // Another student's credential looks the same as one that does not exist.
    if (!row || row.ownerStudentId !== principal.studentId) {
      return res.status(404).json({ ok: false, code: "NOT_FOUND", error: "No assistant credential with that id." });
    }
    const revoked = gate.repo.revokeAssistantCredential(credentialId, nowMs);
    const audited = writeAudit(gate.auditPath, {
      at: new Date(nowMs).toISOString(),
      action: "assistant.credential.revoke",
      principal: `student:${principal.studentId}`,
      credentialId,
      assistantKind: row.assistantKind,
      changed: revoked,
      allowed: true,
    });
    // Revocation is applied before the audit line is written. If that line fails, access is still revoked.
    return res.status(audited ? 200 : 503).json({
      ok: audited,
      credentialId,
      revoked: true,
      alreadyRevoked: !revoked,
      ...(audited ? {} : { code: "AUDIT_UNAVAILABLE", error: "The credential is revoked, but the revocation could not be recorded." }),
    });
  });
}
