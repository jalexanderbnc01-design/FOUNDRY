import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "fs";
import { randomBytes } from "crypto";
import os from "os";
import path from "path";
import { BoardAccessRepository } from "../src/server/security/boardAccessRepository";
import { authorizeSocketBoard, hashToken, type BoardReadGateConfig } from "../src/server/security/boardReadGate";
import { issueStudentToken } from "../src/server/security/viewInspectorAccess";

// Synthetic IDs and a per-run random secret only.
const SECRET = randomBytes(32).toString("hex");
const NOW = Date.parse("2026-12-24T12:00:00Z");
const HOUR = 3600_000;

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "socket-gate-"));
  const repo = new BoardAccessRepository(path.join(dir, "store.sqlite"));
  repo.setOwner("board-a", "student-test-a", NOW);
  repo.setOwner("board-b", "student-test-b", NOW);
  repo.setOwner("board-c", "student-test-c", NOW);
  repo.createGrant({ grantId: "g-b-on-a", boardId: "board-a", granteeStudentId: "student-test-b", expiresAt: null, nowMs: NOW });
  repo.createGrant({ grantId: "g-b-on-c", boardId: "board-c", granteeStudentId: "student-test-b", expiresAt: null, nowMs: NOW });
  repo.revokeGrant("g-b-on-c", NOW);
  const cfg: BoardReadGateConfig = { enforce: true, secret: SECRET, auditPath: path.join(dir, "audit.jsonl"), repo, now: () => NOW };
  return { repo, cfg };
}

function handshakeFor(studentId: string | null, expiresAt = NOW + HOUR) {
  if (!studentId) return { headers: {} };
  return { headers: { cookie: `foundry_student=${issueStudentToken(studentId, expiresAt, SECRET)}` } };
}

test("owner socket may use its own board and not another student's", () => {
  const { cfg } = setup();
  assert.equal(authorizeSocketBoard(cfg, handshakeFor("student-test-a"), "board-a", false).allowed, true);
  const denied = authorizeSocketBoard(cfg, handshakeFor("student-test-a"), "board-b", false);
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, "NOT_PERMITTED");
});

test("grantee socket may use the granted board, and a revoked grant is refused", () => {
  const { cfg } = setup();
  assert.equal(authorizeSocketBoard(cfg, handshakeFor("student-test-b"), "board-a", false).allowed, true);
  const revoked = authorizeSocketBoard(cfg, handshakeFor("student-test-b"), "board-c", false);
  assert.equal(revoked.allowed, false);
  assert.equal(revoked.reason, "GRANT_REVOKED");
});

test("a socket with no session cookie may use no board", () => {
  const { cfg } = setup();
  assert.equal(authorizeSocketBoard(cfg, handshakeFor(null), "board-a", false).allowed, false);
});

test("an expired token is refused on a socket", () => {
  const { cfg } = setup();
  assert.equal(authorizeSocketBoard(cfg, handshakeFor("student-test-a", NOW - 1000), "board-a", false).allowed, false);
});

test("a logged-out token is refused on a socket", () => {
  const { cfg, repo } = setup();
  const hs = handshakeFor("student-test-a");
  assert.equal(authorizeSocketBoard(cfg, hs, "board-a", false).allowed, true);
  const token = hs.headers.cookie.slice("foundry_student=".length);
  repo.revokeSession(hashToken(token), NOW + HOUR, NOW);
  assert.equal(authorizeSocketBoard(cfg, hs, "board-a", false).allowed, false);
});

test("write: owner may write; a grantee may not write even with a valid grant", () => {
  const { cfg } = setup();
  assert.equal(authorizeSocketBoard(cfg, handshakeFor("student-test-a"), "board-a", false, "write").allowed, true);
  const granteeWrite = authorizeSocketBoard(cfg, handshakeFor("student-test-b"), "board-a", false, "write");
  assert.equal(granteeWrite.allowed, false);
  assert.equal(granteeWrite.reason, "NOT_PERMITTED");
  // The same grantee can still read the board.
  assert.equal(authorizeSocketBoard(cfg, handshakeFor("student-test-b"), "board-a", false, "read").allowed, true);
});

test("write: an anonymous socket may not write any board", () => {
  const { cfg } = setup();
  const anon = authorizeSocketBoard(cfg, handshakeFor(null), "board-a", false, "write");
  assert.equal(anon.allowed, false);
  assert.equal(anon.reason, "UNAUTHENTICATED");
});

test("write: a board with no owner cannot be written by anyone", () => {
  const { cfg } = setup();
  const decision = authorizeSocketBoard(cfg, handshakeFor("student-test-a"), "board-unowned", false, "write");
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, "NO_OWNER");
});
