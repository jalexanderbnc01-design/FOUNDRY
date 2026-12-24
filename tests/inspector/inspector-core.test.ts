/**
 * Phase 9C — View Inspector core, isolated unit tests.
 * Every database and store is created in a fresh temporary folder with synthetic data only.
 * Nothing here touches the live stores under data/.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { randomBytes, createHash } from "crypto";
import { BoardAccessRepository } from "../../src/server/security/boardAccessRepository";
import { SqliteBoardStore } from "../../src/server/persistence/SqliteBoardStore";
import { SharedDatabase } from "../../src/server/database/SharedDatabase";
import { inspectBoards, type BoardInspectionContext } from "../../src/server/inspector/boardInspector";
import { inspectAppState, type AppStateInspectionContext } from "../../src/server/inspector/appStateInspector";
import { issueStudentToken, type Principal } from "../../src/server/security/viewInspectorAccess";
import { hashToken, principalFromRequest } from "../../src/server/security/boardReadGate";

const SECRET = randomBytes(32).toString("hex");
const NOW = Date.parse("2026-12-24T12:00:00Z");
const HOUR = 3600_000;

const A: Principal = { kind: "student", studentId: "student-test-a" };
const B: Principal = { kind: "student", studentId: "student-test-b" };
const C: Principal = { kind: "student", studentId: "student-test-c" };
const ANON: Principal = { kind: "anonymous" };

const SECRET_BOARD_TEXT = "SYNTHETIC SECRET STICKY TEXT";
const SECRET_DESCRIPTION = "SYNTHETIC PRIVATE ASSIGNMENT DESCRIPTION";
const SECRET_PATH = "E:/synthetic/private/path.txt";

async function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "inspector-core-"));
  const repo = new BoardAccessRepository(path.join(dir, "access.sqlite"));
  const store = new SqliteBoardStore(path.join(dir, "whiteboard.sqlite"));
  await store.initialize();
  const db = new SharedDatabase(path.join(dir, "shared.sqlite"));
  db.initialize();
  const auditPath = path.join(dir, "audit.jsonl");

  repo.setOwner("board-a", "student-test-a", NOW);
  repo.setOwner("board-b", "student-test-b", NOW);
  repo.setOwner("board-c", "student-test-c", NOW);
  repo.createGrant({ grantId: "g-b-on-a", boardId: "board-a", granteeStudentId: "student-test-b", expiresAt: null, nowMs: NOW });

  const elements = [
    { id: "el-a1", type: "sticky", x: 10, y: 20, width: 100, height: 80, content: SECRET_BOARD_TEXT, pageId: "page-1", pages: [{ id: "page-1", title: "Week 1" }] },
    { id: "el-a2", type: "connector", x: 0, y: 0, width: 1, height: 1, startBinding: { elementId: "el-a1" }, endBinding: { elementId: "el-a3" } },
    { id: "el-a3", type: "sticky", x: 5000, y: 5000, width: 100, height: 80, content: "far away", pageId: "page-1", pages: [{ id: "page-1", title: "Week 1" }] },
  ];
  await store.createBoard({ id: "board-a", title: "Synthetic board A", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("board-a", elements as any);
  await store.createBoard({ id: "board-b", title: "Synthetic board B", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("board-b", [{ id: "el-b1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "B" }] as any);
  await store.createBoard({ id: "board-c", title: "Synthetic board C", created_at: NOW, updated_at: NOW, schema_version: 3 } as any);
  await store.replaceBoardElements("board-c", [{ id: "el-c1", type: "sticky", x: 1, y: 1, width: 10, height: 10, content: "C" }] as any);

  db.upsertCanvasRelationship({
    id: "rel-1", boardId: "board-a", fromId: "el-a1", toId: "el-a3", type: "related_to",
    strength: 0.75, sourceDocumentIds: [], status: "approved", createdBy: "user", createdAt: NOW, updatedAt: NOW,
  });

  db.upsertCourse({ id: "course-a", code: "TEST-101", name: "Synthetic course A", term: "Test term", instructor: "Synthetic Staff", active: true, currentGrade: 91, letterGrade: "A", createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("courses", "course-a", "student-test-a");
  db.upsertCourse({ id: "course-b", code: "TEST-202", name: "Synthetic course B", term: "Test term", active: true, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("courses", "course-b", "student-test-b");
  db.upsertCourse({ id: "course-unowned", code: "TEST-303", name: "Synthetic unowned course", term: "Test term", active: true, createdAt: NOW, updatedAt: NOW } as any);

  db.upsertAssignment({ id: "asg-a", courseId: "course-a", title: "Synthetic essay", description: SECRET_DESCRIPTION, dueDate: "2026-12-30", status: "in_progress", progress: 40, createdAt: NOW, updatedAt: NOW } as any);
  db.setRecordOwner("assignments", "asg-a", "student-test-a");

  db.upsertDocument({
    id: "doc-a", name: "Synthetic notes A", sourceType: "local", mimeType: "text/plain", workspaceId: null,
    courseId: "course-a", assignmentId: null, filePath: SECRET_PATH, fileSize: 12, tags: ["private-tag"],
    extractionStatus: "extracted", indexingStatus: "indexed", revision: 1, sourceUrl: null, googleFileId: null,
    createdAt: NOW, updatedAt: NOW,
  } as any);
  db.setRecordOwner("documents", "doc-a", "student-test-a");

  return { dir, repo, store, db, auditPath };
}

function boardCtx(env: Awaited<ReturnType<typeof setup>>, principal: Principal, nowMs = NOW): BoardInspectionContext {
  return { principal, repo: env.repo, boards: env.store as any, relationships: env.db as any, auditPath: env.auditPath, nowMs };
}

function appCtx(env: Awaited<ReturnType<typeof setup>>, principal: Principal): AppStateInspectionContext {
  return { principal, records: env.db as any, auditPath: env.auditPath, nowMs: NOW };
}

function auditLines(auditPath: string): any[] {
  if (!existsSync(auditPath)) return [];
  return readFileSync(auditPath, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

test("board layer: owner gets positions, pages, connectors, relationships and revision", async () => {
  const env = await setup();
  const result = await inspectBoards(boardCtx(env, A), "board-a");
  assert.equal(result.boards.length, 1);
  const board = result.boards[0];
  assert.equal(board.id, "board-a");
  assert.equal(board.title, "Synthetic board A");
  assert.equal(board.elementCount, 3);
  assert.equal(typeof board.revision, "number");
  assert.deepEqual(board.pages, [{ id: "page-1", title: "Week 1" }]);
  const far = board.elements.find((e) => e.id === "el-a3");
  assert.ok(far && far.x === 5000 && far.y === 5000, "offscreen element is included with its position");
  assert.deepEqual(board.connectors, [{ connectorId: "el-a2", startElementId: "el-a1", endElementId: "el-a3" }]);
  assert.equal(board.relationships.length, 1);
  assert.equal(board.relationships[0].fromId, "el-a1");
});

test("board layer: element text is never returned, only its length", async () => {
  const env = await setup();
  const result = await inspectBoards(boardCtx(env, A), "board-a");
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(SECRET_BOARD_TEXT), false);
  const el = result.boards[0].elements.find((e) => e.id === "el-a1");
  assert.equal(el?.content.length, SECRET_BOARD_TEXT.length);
});

test("board layer: grantee reads the granted board and their own, never a stranger's", async () => {
  const env = await setup();
  const forB = await inspectBoards(boardCtx(env, B));
  const idsB = forB.boards.map((b) => b.id).sort();
  assert.deepEqual(idsB, ["board-a", "board-b"]);
  const forC = await inspectBoards(boardCtx(env, C));
  assert.deepEqual(forC.boards.map((b) => b.id), ["board-c"]);
});

test("board layer: an unauthorized board is omitted and its denial is audited", async () => {
  const env = await setup();
  const result = await inspectBoards(boardCtx(env, C), "board-a");
  assert.equal(result.boards.length, 0);
  const denial = auditLines(env.auditPath).find((l) => l.resource === "board:board-a" && l.layer === "board");
  assert.ok(denial, "denial is audited");
  assert.equal(denial.allowed, false);
  assert.equal(denial.reason, "NOT_PERMITTED");
  assert.equal(JSON.stringify(result).includes("Synthetic board A"), false, "title is not disclosed");
});

test("board layer: anonymous caller sees no boards", async () => {
  const env = await setup();
  const result = await inspectBoards(boardCtx(env, ANON));
  assert.equal(result.boards.length, 0);
});

test("board layer: revoked session is treated as anonymous", async () => {
  const env = await setup();
  const token = issueStudentToken("student-test-a", NOW + HOUR, SECRET);
  const principal = principalFromRequest({ headers: { authorization: `Bearer ${token}` } } as any, SECRET, NOW, env.repo);
  assert.equal(principal.kind, "student");
  assert.equal((await inspectBoards(boardCtx(env, principal))).boards.length, 1, "student A owns only board-a");
  env.repo.revokeSession(hashToken(token), NOW + HOUR, NOW);
  const revoked = principalFromRequest({ headers: { authorization: `Bearer ${token}` } } as any, SECRET, NOW, env.repo);
  assert.equal(revoked.kind, "anonymous");
  assert.equal((await inspectBoards(boardCtx(env, revoked))).boards.length, 0);
});

test("board layer: fail closed when the audit line cannot be written", async () => {
  const env = await setup();
  const blocker = path.join(env.dir, "blocker.txt");
  writeFileSync(blocker, "not a folder");
  const control = await inspectBoards(boardCtx(env, A), "board-a");
  assert.equal(control.boards.length, 1, "control: the same read succeeds when the audit path is writable");
  const ctx = { ...boardCtx(env, A), auditPath: path.join(blocker, "audit.jsonl") };
  const result = await inspectBoards(ctx, "board-a");
  assert.equal(result.boards.length, 0, "no data is returned when the audit cannot be recorded");
});

test("app-state layer: owner sees owned course, assignment and document only", async () => {
  const env = await setup();
  const result = inspectAppState(appCtx(env, A));
  assert.deepEqual(result.courses.map((c) => c.id), ["course-a"]);
  assert.deepEqual(result.assignments.map((a) => a.id), ["asg-a"]);
  assert.deepEqual(result.documents.map((d) => d.id), ["doc-a"]);
  assert.equal(result.selections, null);
  assert.equal(result.connectedTabs.available, false);
});

test("app-state layer: grades, staff names, descriptions, file paths and tags are never returned", async () => {
  const env = await setup();
  const result = inspectAppState(appCtx(env, A));
  assert.equal(result.courses.length, 1, "control: owned record is present, so the check below is not vacuous");
  // Check only the returned records. The limitations text legitimately names these categories.
  const records = JSON.stringify({ courses: result.courses, assignments: result.assignments, documents: result.documents });
  for (const forbidden of [SECRET_DESCRIPTION, SECRET_PATH, "private-tag", "Synthetic Staff", "currentGrade", "letterGrade", "instructor", "googleFileId", "sourceUrl", "description", "tags"]) {
    assert.equal(records.includes(forbidden), false, `must not include ${forbidden}`);
  }
});

test("app-state layer: another student's and unowned records are refused and audited", async () => {
  const env = await setup();
  const result = inspectAppState(appCtx(env, A));
  assert.equal(result.courses.some((c) => c.id === "course-b"), false);
  assert.equal(result.courses.some((c) => c.id === "course-unowned"), false);
  const unowned = auditLines(env.auditPath).find((l) => l.resource === "courses:course-unowned");
  assert.equal(unowned?.reason, "NO_OWNER");
  const other = auditLines(env.auditPath).find((l) => l.resource === "courses:course-b");
  assert.equal(other?.reason, "NOT_PERMITTED");
});

test("app-state layer: anonymous caller sees nothing", async () => {
  const env = await setup();
  const result = inspectAppState(appCtx(env, ANON));
  assert.equal(result.courses.length + result.assignments.length + result.documents.length, 0);
});

test("read-only: inspection leaves board, element, relationship and record state unchanged", async () => {
  const env = await setup();
  const snapshot = async () => {
    const boards = await env.store.getAllBoards();
    const out: any[] = [];
    for (const b of boards) {
      out.push({ id: b.id, elements: await env.store.getElements(b.id), revision: (await env.store.getBoardSaveState(b.id)).revision });
    }
    return JSON.stringify({
      boards: out,
      relationships: env.db.getCanvasRelationships(),
      courses: env.db.getCourses().map((c: any) => c.id),
      assignments: env.db.getAssignments().map((a: any) => a.id),
      documents: env.db.getDocuments().map((d: any) => d.id),
    });
  };
  const before = createHash("sha256").update(await snapshot()).digest("hex");
  for (const p of [A, B, C, ANON]) {
    await inspectBoards(boardCtx(env, p));
    inspectAppState(appCtx(env, p));
  }
  const after = createHash("sha256").update(await snapshot()).digest("hex");
  assert.equal(after, before, "inspection must not change any stored state");
  assert.ok(auditLines(env.auditPath).length > 0, "reads are audited");
  assert.ok(auditLines(env.auditPath).every((l) => l.action === "inspect.read"));
});

