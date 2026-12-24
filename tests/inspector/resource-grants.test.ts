/**
 * Phase 9E — resource-scoped read decisions, unit tests. Pure functions only: no server, no database.
 * Run: npx tsx --test tests/inspector/resource-grants.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import { decideResourceRead, type BoardGrant, type BoardRecord, type ResourceGrant } from "../../src/server/security/viewInspectorAccess";

const NOW = 1_800_000_000_000;
const board: BoardRecord = { id: "b-1", ownerStudentId: "owner" };
const unowned: BoardRecord = { id: "b-1", ownerStudentId: null };
const student = (studentId: string) => ({ kind: "student" as const, studentId });
const page = { kind: "page" as const, id: "p-1" };
const comp = { kind: "component" as const, id: "c-1" };

function pageGrant(over: Partial<ResourceGrant> = {}): ResourceGrant {
  return { boardId: "b-1", granteeStudentId: "guest", kind: "page", id: "p-1", expiresAt: null, revokedAt: null, ...over };
}

test("the owner reads every resource on the board", () => {
  assert.deepEqual(decideResourceRead(student("owner"), board, page, [], [], NOW), { allowed: true, reason: "OWNER" });
});

test("a page grant allows that page only", () => {
  const grants = [pageGrant()];
  assert.equal(decideResourceRead(student("guest"), board, page, [], grants, NOW).allowed, true);
  assert.equal(decideResourceRead(student("guest"), board, { kind: "page", id: "p-2" }, [], grants, NOW).allowed, false);
});

test("a page grant does not allow the whole board", () => {
  const d = decideResourceRead(student("guest"), board, { kind: "page", id: "p-1" }, [], [pageGrant()], NOW);
  assert.equal(d.allowed, true);
  const boardLevel = decideResourceRead(student("guest"), board, { kind: "page", id: "other" }, [], [pageGrant()], NOW);
  assert.equal(boardLevel.allowed, false);
  assert.equal(boardLevel.reason, "NOT_PERMITTED");
});

test("a component grant does not allow its page, and a page grant does not allow a component", () => {
  const compGrant = [pageGrant({ kind: "component", id: "c-1" })];
  assert.equal(decideResourceRead(student("guest"), board, page, [], compGrant, NOW).allowed, false);
  assert.equal(decideResourceRead(student("guest"), board, comp, [], [pageGrant()], NOW).allowed, false);
  assert.equal(decideResourceRead(student("guest"), board, comp, [], compGrant, NOW).allowed, true);
});

test("a board grant covers every resource on the board", () => {
  const boardGrant: BoardGrant[] = [{ boardId: "b-1", granteeStudentId: "guest", scopes: ["read"], expiresAt: null, revokedAt: null }];
  assert.equal(decideResourceRead(student("guest"), board, page, boardGrant, [], NOW).reason, "GRANT");
  assert.equal(decideResourceRead(student("guest"), board, comp, boardGrant, [], NOW).allowed, true);
});

test("a revoked resource grant is refused with its reason", () => {
  const d = decideResourceRead(student("guest"), board, page, [], [pageGrant({ revokedAt: NOW - 1 })], NOW);
  assert.deepEqual(d, { allowed: false, reason: "GRANT_REVOKED" });
});

test("an expired resource grant is refused with its reason, and a live one at the same time is allowed", () => {
  const expired = decideResourceRead(student("guest"), board, page, [], [pageGrant({ expiresAt: NOW - 1 })], NOW);
  assert.deepEqual(expired, { allowed: false, reason: "GRANT_EXPIRED" });
  const live = decideResourceRead(student("guest"), board, page, [], [pageGrant({ expiresAt: NOW - 1 }), pageGrant({ expiresAt: NOW + 60_000 })], NOW);
  assert.equal(live.allowed, true);
});

test("a grant for another student, or another board, never applies", () => {
  assert.equal(decideResourceRead(student("stranger"), board, page, [], [pageGrant()], NOW).allowed, false);
  assert.equal(decideResourceRead(student("guest"), board, page, [], [pageGrant({ boardId: "b-2" })], NOW).allowed, false);
});

test("an unowned board refuses everyone, including a resource grant", () => {
  assert.equal(decideResourceRead(student("guest"), unowned, page, [], [pageGrant()], NOW).allowed, false);
});

test("anonymous callers are refused whatever grants exist", () => {
  assert.equal(decideResourceRead({ kind: "anonymous" }, board, page, [], [pageGrant()], NOW).allowed, false);
});
