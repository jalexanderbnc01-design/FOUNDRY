/**
 * Server-side authorization for FOUNDRY presentation operations.
 *
 * FOUNDRY is a single-user local application with no login session. Identity is therefore
 * established from transport facts the server can check itself:
 *
 *  - "slate-ai":  a cross-system caller that presents the configured education bridge token
 *                 (FOUNDRY_EDUCATION_BRIDGE_TOKEN, injected by the Slate host). This is the same
 *                 shared secret the existing /api/education/bridge/request guard uses.
 *  - "foundry-ui": a browser request from FOUNDRY's own origin (Sec-Fetch-Site: same-origin).
 *                  Browsers set this header; page script cannot forge it for a cross-site request.
 *  - "anonymous": anything else. Always denied.
 *
 * Each operation has a per-caller policy state using the same vocabulary as the client
 * PermissionManager (allow | ask_first | deny). The client policy is advisory only; these
 * server rules are the enforcement point.
 */
import { timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";

export type PresentationOperation = "read" | "generate" | "create" | "modify" | "delete" | "export" | "export-external";
export type PresentationCaller = "foundry-ui" | "slate-ai" | "anonymous";
export type PolicyState = "allow" | "ask_first" | "deny";

/**
 * Policy table. `slate-ai` modify is allowed because the Slate host's tool registry already
 * requires a single-use, argument-bound approval (validateAndConsume) before it runs any
 * mutating tool, and only then calls FOUNDRY. FOUNDRY cannot consume that approval itself.
 * Delete is denied for every caller unless the operator sets FOUNDRY_PRESENTATION_DELETE_GRANT=1.
 */
export const PRESENTATION_POLICY: Record<PresentationOperation, Record<PresentationCaller, PolicyState>> = {
  read: { "foundry-ui": "allow", "slate-ai": "allow", anonymous: "deny" },
  generate: { "foundry-ui": "allow", "slate-ai": "allow", anonymous: "deny" },
  create: { "foundry-ui": "allow", "slate-ai": "allow", anonymous: "deny" },
  modify: { "foundry-ui": "allow", "slate-ai": "allow", anonymous: "deny" },
  delete: { "foundry-ui": "deny", "slate-ai": "deny", anonymous: "deny" },
  export: { "foundry-ui": "allow", "slate-ai": "allow", anonymous: "deny" },
  // Writes data to a third-party service (Google Slides). Requires the owning system's approval
  // flow, which is not wired to this server, so it is denied for every caller.
  "export-external": { "foundry-ui": "deny", "slate-ai": "deny", anonymous: "deny" },
};

function tokensEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function classifyPresentationCaller(req: Request): PresentationCaller {
  const expected = (process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN || "").trim();
  const provided = req.header("x-education-bridge-token") || "";
  if (expected && provided && tokensEqual(provided, expected)) return "slate-ai";
  if (req.header("sec-fetch-site") === "same-origin") return "foundry-ui";
  return "anonymous";
}

export function evaluatePresentationPolicy(
  operation: PresentationOperation,
  caller: PresentationCaller
): { allowed: boolean; state: PolicyState; reason: string } {
  const state = PRESENTATION_POLICY[operation][caller];
  if (operation === "delete" && caller === "foundry-ui" && process.env.FOUNDRY_PRESENTATION_DELETE_GRANT === "1") {
    return { allowed: true, state: "allow", reason: "Delete granted by operator (FOUNDRY_PRESENTATION_DELETE_GRANT=1)." };
  }
  if (state === "allow") return { allowed: true, state, reason: "Allowed by presentation policy." };
  if (caller === "anonymous") return { allowed: false, state, reason: "Unauthenticated caller; not a FOUNDRY UI request or an authorized Slate bridge call." };
  return { allowed: false, state, reason: `${operation} is ${state} for ${caller}.` };
}

/** Express middleware: deny unless the caller's policy state for the operation is allow. */
export function requirePresentationPermission(operation: PresentationOperation) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const caller = classifyPresentationCaller(req);
    const decision = evaluatePresentationPolicy(operation, caller);
    if (decision.allowed) {
      next();
      return;
    }
    console.warn(`[presentation-authz] DENY operation=${operation} caller=${caller} method=${req.method} path=${req.path}: ${decision.reason}`);
    res.status(403).json({
      ok: false,
      code: "PERMISSION_DENIED",
      operation,
      caller,
      state: decision.state,
      error: decision.reason,
    });
  };
}

/**
 * Write routes: an anonymous caller gets 401 UNAUTHENTICATED. A caller whose policy for the operation is not "allow" gets 403.
 * "modify" is used for teacher and system writes, including deletes, because the FOUNDRY UI deletes through it; the "delete"
 * policy is denied for the UI unless the operator grants it, which would break ordinary editing.
 */
export function requireWriteAuthentication(operation: PresentationOperation) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const caller = classifyPresentationCaller(req);
    if (caller === "anonymous") {
      res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Authentication is required." });
      return;
    }
    const decision = evaluatePresentationPolicy(operation, caller);
    if (decision.allowed) {
      next();
      return;
    }
    console.warn(`[presentation-authz] DENY write operation=${operation} caller=${caller} method=${req.method} path=${req.path}: ${decision.reason}`);
    res.status(403).json({ ok: false, code: "FORBIDDEN", error: decision.reason });
  };
}
