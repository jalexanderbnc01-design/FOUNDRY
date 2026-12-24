import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "crypto";
import {
  issueStudentToken,
  verifyStudentToken,
  decideBoardRead,
  buildAuditRecord,
  type BoardGrant,
  type BoardRecord,
} from "../src/server/security/viewInspectorAccess";

// Local-only. Synthetic student IDs and a per-run random secret. No accounts, no network, no real records.
const SECRET = randomBytes(32).toString("hex");
const NOW = Date.parse("2026-12-24T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const A = "student-test-a";
const B = "student-test-b";
const ownedByA: BoardRecord = { id: "board-a", ownerStudentId: A };
const unowned: BoardRecord = { id: "board-legacy", ownerStudentId: null };
const grantToB = (over: Partial<BoardGrant> = {}): BoardGrant => ({
  boardId: "board-a",
  granteeStudentId: B,
  scopes: ["read"],
  expiresAt: NOW + HOUR,
  revokedAt: null,
  ...over,
});

test("token round trip returns the student principal", () => {
  const token = issueStudentToken(A, NOW + HOUR, SECRET);
  const v = verifyStudentToken(token, SECRET, NOW);
  assert.deepEqual(v, { ok: true, principal: { kind: "student", studentId: A } });
});

test("token signed with another secret is rejected", () => {
  const other = randomBytes(32).toString("hex");
  const token = issueStudentToken(A, NOW + HOUR, other);
  assert.deepEqual(verifyStudentToken(token, SECRET, NOW), { ok: false, failure: "BAD_SIGNATURE" });
});

test("tampered payload is rejected", () => {
  const token = issueStudentToken(A, NOW + HOUR, SECRET);
  const [v, , sig] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ sub: B, exp: NOW + HOUR })).toString("base64url");
  assert.deepEqual(verifyStudentToken(`${v}.${forged}.${sig}`, SECRET, NOW), { ok: false, failure: "BAD_SIGNATURE" });
});

test("expired token is rejected", () => {
  const token = issueStudentToken(A, NOW - 1, SECRET);
  assert.deepEqual(verifyStudentToken(token, SECRET, NOW), { ok: false, failure: "EXPIRED" });
});

test("malformed token and short secret are rejected", () => {
  assert.deepEqual(verifyStudentToken("not-a-token", SECRET, NOW), { ok: false, failure: "MALFORMED" });
  assert.deepEqual(verifyStudentToken("", SECRET, NOW), { ok: false, failure: "MALFORMED" });
  assert.deepEqual(verifyStudentToken(issueStudentToken(A, NOW + HOUR, SECRET), "short", NOW), { ok: false, failure: "BAD_SECRET" });
  assert.throws(() => issueStudentToken(A, NOW + HOUR, "short"), TypeError);
});

test("student id with unsafe characters cannot be issued", () => {
  assert.throws(() => issueStudentToken("a b;c", NOW + HOUR, SECRET), TypeError);
});

test("anonymous principal is always denied", () => {
  assert.deepEqual(decideBoardRead({ kind: "anonymous" }, ownedByA, [], NOW), { allowed: false, reason: "UNAUTHENTICATED" });
});

test("owner may read their own board", () => {
  assert.deepEqual(decideBoardRead({ kind: "student", studentId: A }, ownedByA, [], NOW), { allowed: true, reason: "OWNER" });
});

test("student isolation: another student cannot read a board they do not own or hold a grant for", () => {
  assert.deepEqual(decideBoardRead({ kind: "student", studentId: B }, ownedByA, [], NOW), { allowed: false, reason: "NOT_PERMITTED" });
});

test("active read grant allows access; grant for another board does not", () => {
  const p = { kind: "student" as const, studentId: B };
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB()], NOW), { allowed: true, reason: "GRANT" });
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB({ boardId: "board-other" })], NOW), { allowed: false, reason: "NOT_PERMITTED" });
});

test("grant without the read scope does not allow access", () => {
  const p = { kind: "student" as const, studentId: B };
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB({ scopes: [] })], NOW), { allowed: false, reason: "NOT_PERMITTED" });
});

test("expired grant is denied with GRANT_EXPIRED", () => {
  const p = { kind: "student" as const, studentId: B };
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB({ expiresAt: NOW - 1 })], NOW), { allowed: false, reason: "GRANT_EXPIRED" });
});

test("revoked grant is denied with GRANT_REVOKED, even before its expiry", () => {
  const p = { kind: "student" as const, studentId: B };
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB({ revokedAt: NOW - 1 })], NOW), { allowed: false, reason: "GRANT_REVOKED" });
});

test("a grant with no expiry stays active until revoked", () => {
  const p = { kind: "student" as const, studentId: B };
  assert.deepEqual(decideBoardRead(p, ownedByA, [grantToB({ expiresAt: null })], NOW), { allowed: true, reason: "GRANT" });
});

test("board with no owner is denied for every student, including a grantee", () => {
  const p = { kind: "student" as const, studentId: A };
  assert.deepEqual(decideBoardRead(p, unowned, [], NOW), { allowed: false, reason: "NO_OWNER" });
  const g = grantToB({ boardId: unowned.id });
  assert.deepEqual(decideBoardRead({ kind: "student", studentId: B }, unowned, [g], NOW), { allowed: false, reason: "NO_OWNER" });
});

test("audit record holds identifiers and outcome only, never board content", () => {
  const d = decideBoardRead({ kind: "student", studentId: B }, ownedByA, [], NOW);
  const rec = buildAuditRecord({ kind: "student", studentId: B }, ownedByA.id, d, NOW);
  assert.deepEqual(rec, {
    at: "2026-12-24T12:00:00.000Z",
    action: "board.read",
    principal: `student:${B}`,
    boardId: "board-a",
    allowed: false,
    reason: "NOT_PERMITTED",
  });
  assert.equal(Object.keys(rec).length, 6);
});
