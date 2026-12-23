/**
 * Foundry Education Server — Token Management (JWT / Sessions)
 * Generates and validates cryptographically signed JWT access tokens and opaque refresh tokens.
 * Supports graceful key rotation via optional JWT_PREVIOUS_SECRET verification window.
 */
import crypto from "node:crypto";
import { config } from "../config/index.js";

export interface TokenPayload {
  sub: string; // userId
  email: string;
  organizationId: string;
  role: string;
  sessionId: string;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  return Buffer.from(base64, "base64").toString("utf8");
}

function signWithSecret(input: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(input)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function signAccessToken(payload: Omit<TokenPayload, "iat" | "exp">): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: TokenPayload = {
    ...payload,
    iss: config.jwt.issuer,
    aud: config.jwt.audience,
    iat: now,
    exp: now + config.jwt.expiresInSeconds,
  };

  const header = { alg: "HS256", typ: "JWT" };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = signWithSecret(`${encodedHeader}.${encodedPayload}`, config.jwt.secret);

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

export function verifyAccessToken(token: string): {
  valid: boolean;
  payload?: TokenPayload;
  rotatedKeyUsed?: boolean;
  error?: string;
} {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) {
      return { valid: false, error: "Malformed token format" };
    }

    const [encodedHeader, encodedPayload, signature] = parts;
    const header = JSON.parse(base64UrlDecode(encodedHeader));
    if (!header || header.alg !== "HS256" || header.typ !== "JWT") {
      return { valid: false, error: "Unsupported JWT header or algorithm" };
    }

    const sigBuffer = Buffer.from(signature);
    const signingInput = `${encodedHeader}.${encodedPayload}`;

    const primaryExpected = Buffer.from(signWithSecret(signingInput, config.jwt.secret));
    let signatureMatched =
      sigBuffer.length === primaryExpected.length && crypto.timingSafeEqual(sigBuffer, primaryExpected);
    let rotatedKeyUsed = false;

    if (!signatureMatched && config.jwt.previousSecret) {
      const prevExpected = Buffer.from(signWithSecret(signingInput, config.jwt.previousSecret));
      if (sigBuffer.length === prevExpected.length && crypto.timingSafeEqual(sigBuffer, prevExpected)) {
        signatureMatched = true;
        rotatedKeyUsed = true;
      }
    }

    if (!signatureMatched) {
      return { valid: false, error: "Invalid token signature" };
    }

    const payload: TokenPayload = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);

    if (!payload.sub || !payload.sessionId) {
      return { valid: false, error: "Token missing required subject or session claims" };
    }

    if (payload.exp && payload.exp < now) {
      return { valid: false, error: "Token has expired" };
    }

    return { valid: true, payload, rotatedKeyUsed };
  } catch {
    return { valid: false, error: "Failed to parse token" };
  }
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(40).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
