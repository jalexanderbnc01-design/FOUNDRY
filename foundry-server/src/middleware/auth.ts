/**
 * Foundry Education Server — Authentication Middleware
 * Validates JWT access tokens, checks database session revocation, confirms active account & institution status,
 * and resolves live user roles.
 */
import { Request, Response, NextFunction } from "express";
import { verifyAccessToken } from "../security/tokens.js";
import { db } from "../database/index.js";
import { UserRecord, SessionRecord, RoleRecord } from "../database/schema.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  organizationId: string;
  role: string;
  firstName: string;
  lastName: string;
  displayName: string;
  status: string;
  sessionId: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

async function resolveAuthenticatedUser(token: string): Promise<{
  ok: true;
  user: AuthenticatedUser;
} | {
  ok: false;
  statusCode: number;
  error: string;
}> {
  const verification = verifyAccessToken(token);

  if (!verification.valid || !verification.payload) {
    return {
      ok: false,
      statusCode: 401,
      error: `Invalid or expired token: ${verification.error || "Verification failed"}`,
    };
  }

  const { sub: userId, sessionId } = verification.payload;

  const session = await db.queryOne<SessionRecord>(
    `SELECT id, user_id as userId, organization_id as organizationId,
            token_hash as tokenHash, refresh_token_hash as refreshTokenHash,
            ip_address as ipAddress, user_agent as userAgent,
            expires_at as expiresAt, refresh_expires_at as refreshExpiresAt,
            is_revoked as isRevoked, created_at as createdAt, last_used_at as lastUsedAt
     FROM sessions WHERE id = ? AND user_id = ? AND is_revoked = 0;`,
    [sessionId, userId]
  );

  if (!session) {
    return {
      ok: false,
      statusCode: 401,
      error: "Session has expired, was revoked, or does not exist.",
    };
  }

  const user = await db.queryOne<UserRecord>(
    `SELECT id, organization_id as organizationId, email, password_hash as passwordHash,
            first_name as firstName, last_name as lastName, display_name as displayName,
            avatar_url as avatarUrl, status, created_at as createdAt, updated_at as updatedAt,
            last_login_at as lastLoginAt
     FROM users WHERE id = ?;`,
    [userId]
  );

  if (!user || user.status !== "active") {
    return {
      ok: false,
      statusCode: 403,
      error: "User account is suspended or no longer active.",
    };
  }

  const org = await db.queryOne<{ id: string; status: string }>(
    `SELECT id, status FROM organizations WHERE id = ?;`,
    [user.organizationId]
  );
  if (!org || org.status === "suspended" || org.status === "archived") {
    return {
      ok: false,
      statusCode: 403,
      error: "Institution access is currently suspended or archived.",
    };
  }

  // Resolve current authoritative role from DB so role revocations/changes take effect immediately
  const roleRow = await db.queryOne<RoleRecord>(
    `SELECT r.id, r.name, r.description, r.created_at as createdAt FROM roles r
     INNER JOIN user_roles ur ON ur.role_id = r.id
     WHERE ur.user_id = ?
     LIMIT 1;`,
    [user.id]
  );
  const currentRole = roleRow ? roleRow.name : verification.payload.role;

  await db.execute("UPDATE sessions SET last_used_at = ? WHERE id = ?;", [Date.now(), sessionId]);

  return {
    ok: true,
    user: {
      id: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: currentRole,
      firstName: user.firstName,
      lastName: user.lastName,
      displayName: user.displayName,
      status: user.status,
      sessionId: session.id,
    },
  };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      ok: false,
      error: "Authentication required. Missing or malformed Bearer token.",
    });
  }

  const token = authHeader.substring(7).trim();
  const resolved = await resolveAuthenticatedUser(token);
  if (resolved.ok === false) {
    const failure = resolved as { ok: false; statusCode: number; error: string };
    return res.status(failure.statusCode).json({
      ok: false,
      error: failure.error,
    });
  }

  req.user = resolved.user;
  next();
}

export async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    const resolved = await resolveAuthenticatedUser(token).catch(() => null);
    if (resolved && resolved.ok) {
      req.user = resolved.user;
    }
  }
  next();
}
