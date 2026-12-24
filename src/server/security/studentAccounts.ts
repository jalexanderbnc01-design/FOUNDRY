/**
 * Local student sign-in: password accounts, scrypt hashing, and a per-student lockout.
 * No external identity provider and no new dependency (Node crypto only).
 */
import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import type { BoardAccessRepository } from "./boardAccessRepository";
import { issueStudentToken } from "./viewInspectorAccess";

export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 256;
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;
const STUDENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function hashPassword(password: string, salt: string = randomBytes(16).toString("hex")): { salt: string; hash: string } {
  const key = scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  return { salt, hash: key.toString("hex") };
}

export function passwordMatches(password: string, salt: string, expectedHashHex: string): boolean {
  const actual = scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTIONS);
  const expected = Buffer.from(expectedHashHex, "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export function createStudentAccount(
  repo: BoardAccessRepository,
  studentId: string,
  password: string,
  nowMs: number
): void {
  if (!STUDENT_ID.test(studentId)) throw new TypeError("Invalid student id.");
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new RangeError(`Password must be ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_LENGTH} characters.`);
  }
  const { salt, hash } = hashPassword(password);
  repo.createStudentAccount({ studentId, passwordSalt: salt, passwordHash: hash, nowMs });
}

type Failure = { count: number; lockedUntil: number };
const failures = new Map<string, Failure>();

/** Test hook: clears lockout state. Not used by the server. */
export function resetLockoutsForTests(): void {
  failures.clear();
}

export type LoginResult =
  | { ok: true; token: string; expiresAt: number; studentId: string }
  | { ok: false; code: "INVALID_CREDENTIALS" | "LOCKED_OUT" };

/**
 * Checks a student's password and, on success, issues a signed session token.
 * Unknown students and wrong passwords return the same code, and both run a scrypt check,
 * so timing does not reveal which student IDs exist.
 */
export function loginStudent(
  repo: BoardAccessRepository,
  studentId: string,
  password: string,
  secret: string,
  nowMs: number
): LoginResult {
  if (!secret) return { ok: false, code: "INVALID_CREDENTIALS" };
  if (!STUDENT_ID.test(studentId) || typeof password !== "string" || password.length > MAX_PASSWORD_LENGTH) {
    passwordMatches("dummy-password-for-timing", "00", "00".repeat(KEY_LENGTH));
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }

  const state = failures.get(studentId);
  if (state && state.lockedUntil > nowMs) return { ok: false, code: "LOCKED_OUT" };

  const account = repo.accountFor(studentId);
  let matched = false;
  if (account && account.disabledAt === null) {
    matched = passwordMatches(password, account.passwordSalt, account.passwordHash);
  } else {
    // Same work as a real check, so unknown and disabled students are not faster to reject.
    passwordMatches(password, "00", "00".repeat(KEY_LENGTH));
  }

  if (!matched) {
    // Reaching here means no active lock, so the count is fresh (a lock expiry resets it to 0).
    // Lockout applies to every student ID, known or not, so it does not reveal which IDs exist.
    const count = (state?.count ?? 0) + 1;
    if (count >= MAX_FAILURES) {
      failures.set(studentId, { count: 0, lockedUntil: nowMs + LOCKOUT_MS });
      return { ok: false, code: "LOCKED_OUT" };
    }
    failures.set(studentId, { count, lockedUntil: 0 });
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }

  failures.delete(studentId);
  const expiresAt = nowMs + SESSION_TTL_MS;
  return { ok: true, studentId, expiresAt, token: issueStudentToken(studentId, expiresAt, secret) };
}
