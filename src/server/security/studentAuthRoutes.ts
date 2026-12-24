/**
 * Local student sign-in routes. Available only when the board-read gate is enforced
 * (FOUNDRY_VIEW_INSPECTOR_ENFORCE=1). Otherwise every route here returns 404.
 *
 *   GET  /sign-in                      plain sign-in page (no app styling)
 *   POST /api/auth/student/login       {studentId, password} -> HttpOnly session cookie
 *   POST /api/auth/student/logout      clears the session cookie
 *   GET  /api/auth/student/session     {authenticated, studentId}
 *
 * The session cookie is HttpOnly and SameSite=Strict. Login attempts are written to the audit log.
 * Passwords are never logged.
 */
import type { Express, Request, Response } from "express";
import express from "express";
import {
  hashToken,
  principalFromRequest,
  SESSION_COOKIE,
  sessionTokenFromRequest,
  writeAudit,
  type BoardReadGateConfig,
} from "./boardReadGate";
import { loginStudent, SESSION_TTL_MS } from "./studentAccounts";

const SIGN_IN_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Foundry sign-in</title>
</head>
<body>
<h1>Foundry student sign-in</h1>
<form id="signin" method="post" action="/api/auth/student/login">
  <label>Student ID <input name="studentId" id="studentId" autocomplete="username" required maxlength="64"></label>
  <label>Password <input name="password" id="password" type="password" autocomplete="current-password" required maxlength="256"></label>
  <button type="submit">Sign in</button>
</form>
<p id="status" role="status"></p>
<script>
document.getElementById("signin").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.getElementById("status");
  status.textContent = "Signing in…";
  const response = await fetch("/api/auth/student/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      studentId: document.getElementById("studentId").value,
      password: document.getElementById("password").value,
    }),
  });
  document.getElementById("password").value = "";
  if (response.ok) {
    window.location.href = "/";
    return;
  }
  const body = await response.json().catch(() => ({}));
  status.textContent = body.code === "LOCKED_OUT"
    ? "Too many attempts. Try again later."
    : "Sign-in failed. Check your student ID and password.";
});
</script>
</body>
</html>
`;

function audit(gate: BoardReadGateConfig, event: Record<string, unknown>, nowMs: number): void {
  writeAudit(gate.auditPath, { at: nowMs, ...event });
}

export function registerStudentAuthRoutes(app: Express, getGate: () => BoardReadGateConfig | null): void {
  app.get("/sign-in", (_req: Request, res: Response) => {
    if (!getGate()) return res.status(404).json({ error: "NOT_FOUND" });
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(SIGN_IN_PAGE);
  });

  app.post("/api/auth/student/login", express.json({ limit: "4kb" }), (req: Request, res: Response) => {
    const gate = getGate();
    if (!gate) return res.status(404).json({ error: "NOT_FOUND" });
    const nowMs = (gate.now ?? Date.now)();
    const body = (req.body ?? {}) as { studentId?: unknown; password?: unknown };
    if (typeof body.studentId !== "string" || typeof body.password !== "string") {
      audit(gate, { type: "student_login", outcome: "MALFORMED" }, nowMs);
      return res.status(400).json({ ok: false, code: "MALFORMED" });
    }
    const result = loginStudent(gate.repo, body.studentId, body.password, gate.secret, nowMs);
    if (result.ok === false) {
      const failure: "INVALID_CREDENTIALS" | "LOCKED_OUT" = result.code;
      audit(gate, { type: "student_login", studentId: body.studentId, outcome: failure }, nowMs);
      const status = failure === "LOCKED_OUT" ? 429 : 401;
      return res.status(status).json({ ok: false, code: failure });
    }
    audit(gate, { type: "student_login", studentId: body.studentId, outcome: "OK" }, nowMs);
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=${result.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    );
    res.json({ ok: true, studentId: result.studentId, expiresAt: result.expiresAt });
  });

  app.post("/api/auth/student/logout", (req: Request, res: Response) => {
    const gate = getGate();
    if (!gate) return res.status(404).json({ error: "NOT_FOUND" });
    const nowMs = (gate.now ?? Date.now)();
    const token = sessionTokenFromRequest(req);
    // Revoke on the server as well, so a copied cookie stops working at logout, not at expiry.
    if (token) gate.repo.revokeSession(hashToken(token), nowMs + SESSION_TTL_MS, nowMs);
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
    res.json({ ok: true });
  });

  app.get("/api/auth/student/session", (req: Request, res: Response) => {
    const gate = getGate();
    if (!gate) return res.status(404).json({ error: "NOT_FOUND" });
    const principal = principalFromRequest(req, gate.secret, (gate.now ?? Date.now)(), gate.repo);
    if (principal.kind === "student") {
      return res.json({ authenticated: true, studentId: principal.studentId });
    }
    res.json({ authenticated: false, studentId: null });
  });
}
