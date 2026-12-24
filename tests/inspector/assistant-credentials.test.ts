/**
 * Phase 9H unit tests: assistant credential decisions, token handling and principal resolution.
 * Uses a temporary repository file only. No server, no network.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import {
  ASSISTANT_TOKEN_PREFIX,
  generateAssistantToken,
  hashAssistantToken,
  mcpPrincipalFromRequest,
  resolveAssistantPrincipal,
} from "../../src/server/security/assistantCredentials";
import {
  decideAssistantBoardRead,
  decideAssistantResourceRead,
  decideBoardRead,
  decideResourceRead,
  issueStudentToken,
  principalLabelOf,
  type AssistantPrincipal,
} from "../../src/server/security/viewInspectorAccess";

const NOW = 1_800_000_000_000;
const SECRET = "x".repeat(40);

function principal(scopes: AssistantPrincipal["scopes"], owner = "student-a"): AssistantPrincipal {
  return { kind: "assistant", credentialId: "cred-1", assistantKind: "claude", ownerStudentId: owner, scopes };
}

test("token format: prefixed, long, unique and never equal to its hash", () => {
  const a = generateAssistantToken();
  const b = generateAssistantToken();
  assert.ok(a.startsWith(ASSISTANT_TOKEN_PREFIX));
  assert.ok(a.length >= 40 && a.length <= 128);
  assert.notEqual(a, b);
  assert.match(hashAssistantToken(a), /^[0-9a-f]{64}$/);
  assert.notEqual(hashAssistantToken(a), a);
});

test("board read: a whole-board scope allows that board only", () => {
  const p = principal([{ boardId: "b1", resource: null }]);
  assert.deepEqual(decideAssistantBoardRead(p, { id: "b1", ownerStudentId: "student-a" }), { allowed: true, reason: "GRANT" });
  assert.equal(decideAssistantBoardRead(p, { id: "b2", ownerStudentId: "student-a" }).allowed, false);
});

test("board read: a page or component scope never allows the whole board", () => {
  const p = principal([{ boardId: "b1", resource: { kind: "page", id: "page-1" } }]);
  assert.equal(decideAssistantBoardRead(p, { id: "b1", ownerStudentId: "student-a" }).allowed, false);
});

test("board read: no owner, or an owner other than the issuing student, is refused", () => {
  const p = principal([{ boardId: "b1", resource: null }]);
  assert.equal(decideAssistantBoardRead(p, { id: "b1", ownerStudentId: null }).reason, "NO_OWNER");
  assert.equal(decideAssistantBoardRead(p, { id: "b1", ownerStudentId: "student-b" }).reason, "NOT_PERMITTED");
});

test("resource read: a page scope allows exactly that page", () => {
  const p = principal([{ boardId: "b1", resource: { kind: "page", id: "page-1" } }]);
  const board = { id: "b1", ownerStudentId: "student-a" };
  assert.equal(decideAssistantResourceRead(p, board, { kind: "page", id: "page-1" }).allowed, true);
  assert.equal(decideAssistantResourceRead(p, board, { kind: "page", id: "page-2" }).allowed, false);
});

test("resource read: a component scope allows that component, and a page with the same id is not allowed", () => {
  const p = principal([{ boardId: "b1", resource: { kind: "component", id: "x1" } }]);
  const board = { id: "b1", ownerStudentId: "student-a" };
  assert.equal(decideAssistantResourceRead(p, board, { kind: "component", id: "x1" }).allowed, true);
  assert.equal(decideAssistantResourceRead(p, board, { kind: "page", id: "x1" }).allowed, false);
  assert.equal(decideAssistantResourceRead(p, board, { kind: "component", id: "x2" }).allowed, false);
});

test("resource read: a named scope does not apply once the owner has changed", () => {
  const p = principal([{ boardId: "b1", resource: { kind: "page", id: "page-1" } }]);
  assert.equal(decideAssistantResourceRead(p, { id: "b1", ownerStudentId: "student-b" }, { kind: "page", id: "page-1" }).allowed, false);
});

test("the shared dispatchers route assistant principals to the assistant rules", () => {
  const p = principal([{ boardId: "b1", resource: null }]);
  const board = { id: "b1", ownerStudentId: "student-a" };
  assert.equal(decideBoardRead(p, board, [], NOW).reason, "GRANT");
  assert.equal(decideResourceRead(p, board, { kind: "page", id: "any" }, [], [], NOW).allowed, true);
});

test("principal labels identify the assistant and carry no token", () => {
  assert.equal(principalLabelOf(principal([])), "assistant:claude:cred-1");
  assert.equal(principalLabelOf({ kind: "student", studentId: "s1" }), "student:s1");
  assert.equal(principalLabelOf({ kind: "anonymous" }), "anonymous");
});

test("resolution: a live credential resolves; revoked, expired, unknown and malformed do not", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "foundry-9h-unit-"));
  try {
    const dbPath = path.join(dir, "access.sqlite");
    const repo = new BoardAccessRepository(dbPath);
    repo.createStudentAccount({ studentId: "student-a", passwordSalt: "s", passwordHash: "h", nowMs: NOW });
    repo.setOwner("b1", "student-a", NOW);
    repo.setOwner("b2", "student-a", NOW);
    repo.createAssistantCredential({
      credentialId: "live",
      assistantKind: "codex",
      label: "live",
      ownerStudentId: "student-a",
      tokenHash: hashAssistantToken("fia_live_token_live_token_live_token_0000000"),
      createdAt: NOW,
      expiresAt: NOW + 60_000,
      scopes: [{ boardId: "b1", resource: null }, { boardId: "b2", resource: { kind: "page", id: "page-1" } }],
    });
    repo.createAssistantCredential({
      credentialId: "revoked",
      assistantKind: "codex",
      label: "revoked",
      ownerStudentId: "student-a",
      tokenHash: hashAssistantToken("fia_rev_token_rev_token_rev_token_000000000000"),
      createdAt: NOW,
      expiresAt: NOW + 60_000,
      scopes: [{ boardId: "b1", resource: null }],
    });
    repo.revokeAssistantCredential("revoked", NOW);
    repo.createAssistantCredential({
      credentialId: "old",
      assistantKind: "claude",
      label: "old",
      ownerStudentId: "student-a",
      tokenHash: hashAssistantToken("fia_old_token_old_token_old_token_00000000000000"),
      createdAt: NOW - 120_000,
      expiresAt: NOW - 60_000,
      scopes: [{ boardId: "b1", resource: null }],
    });

    const live = resolveAssistantPrincipal(repo, "fia_live_token_live_token_live_token_0000000", NOW);
    assert.equal(live.ok, true);
    if (live.ok) {
      assert.equal(live.principal.assistantKind, "codex");
      assert.equal(live.principal.scopes.length, 2);
      assert.deepEqual(live.principal.scopes[1], { boardId: "b2", resource: { kind: "page", id: "page-1" } });
    }
    assert.deepEqual(resolveAssistantPrincipal(repo, "fia_rev_token_rev_token_rev_token_000000000000", NOW), { ok: false, failure: "REVOKED" });
    assert.deepEqual(resolveAssistantPrincipal(repo, "fia_old_token_old_token_old_token_00000000000000", NOW), { ok: false, failure: "EXPIRED" });
    assert.deepEqual(resolveAssistantPrincipal(repo, "fia_nobody_nobody_nobody_nobody_nobody_00000", NOW), { ok: false, failure: "UNKNOWN" });
    assert.deepEqual(resolveAssistantPrincipal(repo, "fia_short", NOW), { ok: false, failure: "MALFORMED" });
    assert.deepEqual(resolveAssistantPrincipal(repo, "not-an-assistant-token-at-all-but-long-enough", NOW), { ok: false, failure: "MALFORMED" });

    // Owner account disabled (the account exists and was valid above)
    repo.close();
    const raw = new DatabaseSync(dbPath);
    raw.prepare("UPDATE student_accounts SET disabled_at = ? WHERE student_id = 'student-a'").run(NOW);
    raw.close();
    const reopened = new BoardAccessRepository(dbPath);
    assert.deepEqual(resolveAssistantPrincipal(reopened, "fia_live_token_live_token_live_token_0000000", NOW), { ok: false, failure: "OWNER_DISABLED" });
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("MCP principal: a student session token as Bearer is refused, and the cookie path is unchanged", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "foundry-9h-unit-"));
  try {
    const repo = new BoardAccessRepository(path.join(dir, "access.sqlite"));
    const studentToken = issueStudentToken("student-a", NOW + 60_000, SECRET);

    const asBearer = mcpPrincipalFromRequest({ headers: { authorization: `Bearer ${studentToken}` } }, SECRET, NOW, repo);
    assert.deepEqual(asBearer, { principal: { kind: "anonymous" }, credentialFailure: "ASSISTANT_CREDENTIAL_NOT_ASSISTANT" });

    const asCookie = mcpPrincipalFromRequest({ headers: { cookie: `foundry_student=${studentToken}` } }, SECRET, NOW, repo);
    assert.deepEqual(asCookie, { principal: { kind: "student", studentId: "student-a" }, credentialFailure: null });

    const noAuth = mcpPrincipalFromRequest({ headers: {} }, SECRET, NOW, repo);
    assert.deepEqual(noAuth, { principal: { kind: "anonymous" }, credentialFailure: null });

    const oddAuth = mcpPrincipalFromRequest({ headers: { authorization: "Basic abc" } }, SECRET, NOW, repo);
    assert.deepEqual(oddAuth, { principal: { kind: "anonymous" }, credentialFailure: "ASSISTANT_CREDENTIAL_MALFORMED" });
    repo.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
