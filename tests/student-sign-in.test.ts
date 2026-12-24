import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "fs";
import { randomBytes } from "crypto";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { BoardAccessRepository } from "../src/server/security/boardAccessRepository";
import {
  createStudentAccount,
  hashPassword,
  LOCKOUT_MS,
  loginStudent,
  MAX_FAILURES,
  passwordMatches,
  resetLockoutsForTests,
} from "../src/server/security/studentAccounts";
import { cookieValue, sessionTokenFromRequest } from "../src/server/security/boardReadGate";
import { verifyStudentToken } from "../src/server/security/viewInspectorAccess";

// Synthetic accounts only. Passwords are obviously fake test values generated per run.
const SECRET = randomBytes(32).toString("hex");
const NOW = Date.parse("2026-12-24T12:00:00Z");
const PASS = "isolated-test-pass-A1";

function freshRepo(): BoardAccessRepository {
  const dir = mkdtempSync(path.join(os.tmpdir(), "signin-test-"));
  return new BoardAccessRepository(path.join(dir, "store.sqlite"));
}

test("hashing round-trips and rejects a wrong password", () => {
  const { salt, hash } = hashPassword(PASS);
  assert.equal(passwordMatches(PASS, salt, hash), true);
  assert.equal(passwordMatches(PASS + "x", salt, hash), false);
  assert.notEqual(hashPassword(PASS).hash, hash, "each hash uses a fresh salt");
});

test("account creation rejects short passwords and unsafe student IDs", () => {
  const repo = freshRepo();
  assert.throws(() => createStudentAccount(repo, "student-test-a", "short", NOW), RangeError);
  assert.throws(() => createStudentAccount(repo, "bad id;", PASS, NOW), TypeError);
  repo.close();
});

test("account row stores a hash, never the password", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "signin-row-"));
  const dbPath = path.join(dir, "store.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  repo.close();
  const raw = new DatabaseSync(dbPath, { readOnly: true });
  const row = raw.prepare("SELECT password_salt, password_hash FROM student_accounts WHERE student_id = 'student-test-a'").get() as { password_salt: string; password_hash: string };
  raw.close();
  assert.equal(row.password_hash.includes(PASS), false);
  assert.equal(row.password_salt.length, 32);
  assert.equal(row.password_hash.length, 128);
});

test("correct password returns a session token for that student only", () => {
  resetLockoutsForTests();
  const repo = freshRepo();
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  const result = loginStudent(repo, "student-test-a", PASS, SECRET, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const verified = verifyStudentToken(result.token, SECRET, NOW);
  assert.equal(verified.ok, true);
  if (verified.ok) assert.deepEqual(verified.principal, { kind: "student", studentId: "student-test-a" });
  repo.close();
});

test("wrong password, unknown student and disabled account all return the same code", () => {
  resetLockoutsForTests();
  const repo = freshRepo();
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  const wrong = loginStudent(repo, "student-test-a", "not-the-password-1", SECRET, NOW);
  const unknown = loginStudent(repo, "student-test-zz", PASS, SECRET, NOW);
  assert.deepEqual(wrong, { ok: false, code: "INVALID_CREDENTIALS" });
  assert.deepEqual(unknown, { ok: false, code: "INVALID_CREDENTIALS" });
  repo.close();
});

test("five failures lock the student out, even with the right password, until the lock expires", () => {
  resetLockoutsForTests();
  const repo = freshRepo();
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  let last: ReturnType<typeof loginStudent> | null = null;
  for (let i = 0; i < MAX_FAILURES; i++) last = loginStudent(repo, "student-test-a", "wrong-password-xyz", SECRET, NOW);
  assert.deepEqual(last, { ok: false, code: "LOCKED_OUT" });
  assert.deepEqual(loginStudent(repo, "student-test-a", PASS, SECRET, NOW + 1000), { ok: false, code: "LOCKED_OUT" });
  const after = loginStudent(repo, "student-test-a", PASS, SECRET, NOW + LOCKOUT_MS + 1);
  assert.equal(after.ok, true);
  repo.close();
});

test("a disabled account cannot sign in even with the right password", () => {
  resetLockoutsForTests();
  const dir = mkdtempSync(path.join(os.tmpdir(), "signin-disabled-"));
  const dbPath = path.join(dir, "store.sqlite");
  const repo = new BoardAccessRepository(dbPath);
  createStudentAccount(repo, "student-test-e", PASS, NOW);
  repo.close();
  const writer = new DatabaseSync(dbPath);
  writer.prepare("UPDATE student_accounts SET disabled_at = ? WHERE student_id = ?").run(NOW, "student-test-e");
  writer.close();
  const repo2 = new BoardAccessRepository(dbPath);
  assert.deepEqual(loginStudent(repo2, "student-test-e", PASS, SECRET, NOW), { ok: false, code: "INVALID_CREDENTIALS" });
  repo2.close();
});

test("no signing secret means no login succeeds", () => {
  resetLockoutsForTests();
  const repo = freshRepo();
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  assert.deepEqual(loginStudent(repo, "student-test-a", PASS, "", NOW), { ok: false, code: "INVALID_CREDENTIALS" });
  repo.close();
});

test("cookie reader finds the session cookie among others", () => {
  assert.equal(cookieValue("theme=dark; foundry_student=abc.def; other=1", "foundry_student"), "abc.def");
  assert.equal(cookieValue("theme=dark", "foundry_student"), null);
  assert.equal(cookieValue(undefined, "foundry_student"), null);
});

test("session token is read from Bearer first, then from the cookie", () => {
  const bearer = { headers: { authorization: "Bearer from-header", cookie: "foundry_student=from-cookie" } } as any;
  const cookieOnly = { headers: { cookie: "foundry_student=from-cookie" } } as any;
  const neither = { headers: {} } as any;
  assert.equal(sessionTokenFromRequest(bearer), "from-header");
  assert.equal(sessionTokenFromRequest(cookieOnly), "from-cookie");
  assert.equal(sessionTokenFromRequest(neither), null);
});

test("a logged-out session token is rejected by the gate, even before it expires", async () => {
  resetLockoutsForTests();
  const { principalFromRequest, hashToken } = await import("../src/server/security/boardReadGate");
  const repo = freshRepo();
  createStudentAccount(repo, "student-test-a", PASS, NOW);
  const result = loginStudent(repo, "student-test-a", PASS, SECRET, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const req = { headers: { cookie: `foundry_student=${result.token}` } } as any;
  assert.equal(principalFromRequest(req, SECRET, NOW + 1000, repo).kind, "student");
  repo.revokeSession(hashToken(result.token), result.expiresAt, NOW + 2000);
  assert.equal(principalFromRequest(req, SECRET, NOW + 3000, repo).kind, "anonymous");
  repo.close();
});
