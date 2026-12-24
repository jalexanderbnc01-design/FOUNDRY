import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "fs";
import { randomBytes } from "crypto";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { BoardAccessRepository } from "../src/server/security/boardAccessRepository";
import { enforceBoardRead, filterReadableBoards, type BoardReadGateConfig } from "../src/server/security/boardReadGate";
import { issueStudentToken } from "../src/server/security/viewInspectorAccess";

// Local-only. Every database here is a COPY in a temporary folder. The live store is only read (to copy it).
// Synthetic student IDs and a per-run random secret.
const LIVE_STORE = path.join(process.cwd(), "data", "whiteboard", "whiteboard.sqlite");
const SECRET = randomBytes(32).toString("hex");
const NOW = Date.parse("2026-12-24T12:00:00Z");
const A = "student-test-a";
const B = "student-test-b";

function scratch(): string {
  return mkdtempSync(path.join(os.tmpdir(), "vi-wiring-"));
}

function copyOfLiveStore(dir: string): string {
  const dest = path.join(dir, "whiteboard.sqlite");
  copyFileSync(LIVE_STORE, dest);
  return dest;
}

function fakeReq(authorization?: string): any {
  return { headers: authorization ? { authorization } : {} };
}

function fakeRes() {
  const res: any = { statusCode: 200, body: undefined };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  return res;
}

function gate(repo: BoardAccessRepository, auditPath: string, enforce = true): BoardReadGateConfig {
  return { enforce, secret: SECRET, auditPath, repo, now: () => NOW };
}

test("repository adds access tables to a copy of the live store and leaves board rows unchanged", () => {
  const dir = scratch();
  const dbPath = copyOfLiveStore(dir);
  const before = new DatabaseSync(dbPath, { readOnly: true });
  const boardsBefore = before.prepare("SELECT COUNT(*) n FROM boards").get() as { n: number };
  const rowsBefore = before.prepare("SELECT id, title, updated_at FROM boards ORDER BY id").all();
  before.close();

  const repo = new BoardAccessRepository(dbPath);
  repo.close();

  const after = new DatabaseSync(dbPath, { readOnly: true });
  const tables = after.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r: any) => r.name);
  assert.ok(tables.includes("board_owners"));
  assert.ok(tables.includes("board_grants"));
  assert.deepEqual(after.prepare("SELECT COUNT(*) n FROM boards").get(), boardsBefore);
  assert.deepEqual(after.prepare("SELECT id, title, updated_at FROM boards ORDER BY id").all(), rowsBefore);
  after.close();
});

test("owner and grant rows round-trip through the repository", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  assert.equal(repo.ownerOf("board-a"), A);
  assert.equal(repo.ownerOf("board-none"), null);
  repo.createGrant({ grantId: "g1", boardId: "board-a", granteeStudentId: B, expiresAt: NOW + 1000, nowMs: NOW });
  const [g] = repo.grantsForBoard("board-a");
  assert.deepEqual(g, { boardId: "board-a", granteeStudentId: B, scopes: ["read"], expiresAt: NOW + 1000, revokedAt: null });
  assert.equal(repo.revokeGrant("g1", NOW + 5), true);
  assert.equal(repo.revokeGrant("g1", NOW + 6), false);
  assert.equal(repo.grantsForStudent(B)[0].revokedAt, NOW + 5);
  assert.throws(() => repo.setOwner("board-a", "bad id;", NOW), TypeError);
  repo.close();
});

test("with enforcement off the gate changes nothing and never touches the repository", () => {
  const throwingRepo = new Proxy({}, { get() { throw new Error("repository must not be used when enforcement is off"); } }) as BoardAccessRepository;
  const res = fakeRes();
  assert.equal(enforceBoardRead(gate(throwingRepo, "unused", false), fakeReq(), res, "board-a"), true);
  assert.equal(res.body, undefined);
});

test("enforcement on: no token gets 401 and the decision is audited", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  const auditPath = path.join(dir, "audit.jsonl");
  const res = fakeRes();
  assert.equal(enforceBoardRead(gate(repo, auditPath), fakeReq(), res, "board-a"), false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, "UNAUTHENTICATED");
  const line = JSON.parse(readFileSync(auditPath, "utf8").trim());
  assert.equal(line.principal, "anonymous");
  assert.equal(line.allowed, false);
  repo.close();
});

test("enforcement on: owner token allowed; another student denied with 403; grant then allows", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  const auditPath = path.join(dir, "audit.jsonl");
  const cfg = gate(repo, auditPath);
  const tokenA = `Bearer ${issueStudentToken(A, NOW + 3600_000, SECRET)}`;
  const tokenB = `Bearer ${issueStudentToken(B, NOW + 3600_000, SECRET)}`;

  assert.equal(enforceBoardRead(cfg, fakeReq(tokenA), fakeRes(), "board-a"), true);

  const denied = fakeRes();
  assert.equal(enforceBoardRead(cfg, fakeReq(tokenB), denied, "board-a"), false);
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.body.code, "NOT_PERMITTED");

  repo.createGrant({ grantId: "g2", boardId: "board-a", granteeStudentId: B, expiresAt: null, nowMs: NOW });
  assert.equal(enforceBoardRead(cfg, fakeReq(tokenB), fakeRes(), "board-a"), true);

  repo.revokeGrant("g2", NOW + 1);
  const revoked = fakeRes();
  assert.equal(enforceBoardRead(cfg, fakeReq(tokenB), revoked, "board-a"), false);
  assert.equal(revoked.body.code, "GRANT_REVOKED");

  const lines = readFileSync(auditPath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.map((l) => l.allowed), [true, false, true, false]);
  assert.ok(lines.every((l) => !("title" in l) && !("elements" in l)), "audit lines must not hold board content");
  repo.close();
});

test("a tampered or wrong-secret token is treated as anonymous", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  const forged = `Bearer ${issueStudentToken(A, NOW + 3600_000, randomBytes(32).toString("hex"))}`;
  const res = fakeRes();
  assert.equal(enforceBoardRead(gate(repo, path.join(dir, "a.jsonl")), fakeReq(forged), res, "board-a"), false);
  assert.equal(res.statusCode, 401);
  repo.close();
});

test("audit failure fails closed: the read is denied even for the owner", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  const blocker = path.join(dir, "not-a-folder");
  writeFileSync(blocker, "x");
  const badAudit = path.join(blocker, "audit.jsonl");
  const res = fakeRes();
  const token = `Bearer ${issueStudentToken(A, NOW + 3600_000, SECRET)}`;
  assert.equal(enforceBoardRead(gate(repo, badAudit), fakeReq(token), res, "board-a"), false);
  assert.equal(res.statusCode, 403);
  assert.equal(existsSync(badAudit), false);
  repo.close();
});

test("list filter returns only the boards the caller may read; unowned boards are hidden", () => {
  const dir = scratch();
  const repo = new BoardAccessRepository(copyOfLiveStore(dir));
  repo.setOwner("board-a", A, NOW);
  repo.setOwner("board-b", B, NOW);
  const cfg = gate(repo, path.join(dir, "list.jsonl"));
  const token = `Bearer ${issueStudentToken(A, NOW + 3600_000, SECRET)}`;
  const boards = [{ id: "board-a" }, { id: "board-b" }, { id: "legacy-unowned" }];
  assert.deepEqual(filterReadableBoards(cfg, fakeReq(token), boards), [{ id: "board-a" }]);
  assert.deepEqual(filterReadableBoards({ ...cfg, enforce: false }, fakeReq(), boards), boards);
  repo.close();
});
