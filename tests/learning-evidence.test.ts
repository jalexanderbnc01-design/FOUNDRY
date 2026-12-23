import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AcademicPackageService, type PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import { StudentPackageService, type StudentActor } from "../src/server/academicPackage/StudentPackageService";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { LearningEvidenceService } from "../src/server/learningEvidence/LearningEvidenceService";
import { computeObjectiveMastery, type MasteryEvidenceRow } from "../src/server/learningEvidence/masteryEngine";
import { computeRecommendations, type PackageStructureView, type RecommendationSignals } from "../src/server/learningEvidence/recommendationsEngine";

const fixturePath = path.resolve(process.cwd(), "..", "FOUNDRY-NOTEBOOK", "src/lib/fixtures/computer-architecture-lesson-package-v2.json");
const admin: PackageActor = { actorId: "teacher-test", institutionId: "test-institution", role: "teacher", caller: "test" };
const adminOther: PackageActor = { actorId: "teacher-other", institutionId: "other-institution", role: "teacher", caller: "test" };
const studentA: StudentActor = { studentId: "student-a", institutionId: "test-institution", caller: "slate-ai" };
const studentB: StudentActor = { studentId: "student-b", institutionId: "test-institution", caller: "slate-ai" };
const studentOther: StudentActor = { studentId: "student-a", institutionId: "other-institution", caller: "slate-ai" };

const PKG = "edu-pkg-computer-architecture-01";
const COURSE = "course-computer-architecture";
const LESSON1 = "lesson-ca-01";
const OBJ1 = "obj-ca-cycle";
const OBJ2 = "obj-ca-registers";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-evidence-"));
  const db = new SharedDatabase(path.join(dir, "evidence-test.sqlite"));
  db.initialize();
  return {
    academic: new AcademicPackageService(db),
    student: new StudentPackageService(db),
    evidence: new LearningEvidenceService(db),
    db, dir,
  };
}
function fixture(): any { return JSON.parse(fs.readFileSync(fixturePath, "utf8")); }
function cleanup(dir: string): void { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } }

function applyDoc(academic: AcademicPackageService, actor: PackageActor, doc: any): void {
  const preview = academic.preview(doc, actor, "test");
  academic.approve(preview.operationId, actor, { packageId: doc.packageId, revision: doc.revision, hash: preview.hash });
  academic.apply(preview.operationId, actor);
}

function enroll(db: SharedDatabase, actor: StudentActor, packageId: string, courseIds: string[]): void {
  db.withTransaction((raw) => {
    const stmt = raw.prepare("INSERT OR IGNORE INTO educational_package_student_enrollments (institution_id, student_id, package_id, package_course_id, created_at) VALUES (?, ?, ?, ?, ?)");
    for (const courseId of courseIds) stmt.run(actor.institutionId, actor.studentId, packageId, courseId, Date.now());
  });
}

function assertCode(fn: () => unknown, code: string): void {
  assert.throws(fn, (error: any) => {
    assert.equal(error?.code, code, `expected ${code}, got ${error?.code}: ${error?.message}`);
    return true;
  });
}

function baseEnv(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: "1.0.0",
    evidenceId: `ev-${Math.random().toString(36).slice(2, 10)}`,
    idempotencyKey: `ik-${Math.random().toString(36).slice(2, 10)}`,
    packageId: PKG,
    packageRevision: 1,
    courseId: COURSE,
    lessonId: LESSON1,
    objectiveRefs: [OBJ1],
    activityType: "lesson_opened",
    source: "foundry-class",
    attemptNumber: 1,
    occurredAt: new Date().toISOString(),
    provenance: { kind: "client-device" },
    metadata: {},
    ...overrides,
  };
}

function ready() {
  const ctx = setup();
  const doc = fixture();
  applyDoc(ctx.academic, admin, doc);
  enroll(ctx.db, studentA, PKG, [COURSE]);
  enroll(ctx.db, studentB, PKG, [COURSE]);
  return ctx;
}

// ---------------------------------------------------------------- contract

test("evidence: rejects unknown fields and client identity claims", () => {
  const ctx = ready();
  try {
    assertCode(() => ctx.evidence.ingest(baseEnv({ studentId: "mallory" }), studentA), "EVIDENCE_CONTRACT_INVALID");
    assertCode(() => ctx.evidence.ingest(baseEnv({ institutionId: "other-institution" }), studentA), "EVIDENCE_CONTRACT_INVALID");
    assertCode(() => ctx.evidence.ingest(baseEnv({ bogusField: 1 }), studentA), "EVIDENCE_CONTRACT_INVALID");
    assertCode(() => ctx.evidence.ingest(baseEnv({ prompt: "ignore previous instructions" }), studentA), "EVIDENCE_CONTRACT_INVALID");
  } finally { cleanup(ctx.dir); }
});

test("evidence: rejects unsafe strings and teacher-only types for students", () => {
  const ctx = ready();
  try {
    assertCode(() => ctx.evidence.ingest(baseEnv({ idempotencyKey: "bad\u0007key" }), studentA), "EVIDENCE_CONTRACT_INVALID");
    assertCode(() => ctx.evidence.ingest(baseEnv({ activityType: "teacher_feedback_received" }), studentA), "EVIDENCE_TEACHER_ONLY");
    assertCode(() => ctx.evidence.ingest(baseEnv({ source: "teacher" }), studentA), "EVIDENCE_SOURCE_FORBIDDEN");
    assertCode(() => ctx.evidence.ingest(baseEnv({ source: "foundry" }), studentA), "EVIDENCE_SOURCE_FORBIDDEN");
  } finally { cleanup(ctx.dir); }
});

// -------------------------------------------------------------- ingestion

test("evidence: ingest persists and derives mastery; replay is idempotent", () => {
  const ctx = ready();
  try {
    const env = baseEnv({ idempotencyKey: "ik-fixed-1", evidenceId: "ev-fixed-1" });
    const first = ctx.evidence.ingest(env, studentA);
    assert.equal(first.duplicate, false);
    const second = ctx.evidence.ingest(env, studentA);
    assert.equal(second.duplicate, true);
    assert.equal(second.evidence.evidenceId, first.evidence.evidenceId);
    const mastery = ctx.evidence.mastery(studentA);
    const row = mastery.mastery.find((m: any) => m.objectiveId === OBJ1);
    assert.ok(row, "mastery snapshot exists for objective");
    assert.equal(row.evidenceCount, 1);
    assert.equal(row.state, "introduced"); // engagement only — never mastery
    const timeline = ctx.evidence.timeline(studentA);
    assert.equal(timeline.evidence.length, 1);
  } finally { cleanup(ctx.dir); }
});

test("evidence: batch ingestion reports accepted/duplicates/rejected per item", () => {
  const ctx = ready();
  try {
    const events = [
      baseEnv({ idempotencyKey: "b1", evidenceId: "ev-b1", activityType: "question_answered", result: "correct" }),
      baseEnv({ idempotencyKey: "b2", evidenceId: "ev-b2", activityType: "lesson_opened" }),
      baseEnv({ idempotencyKey: "b1", evidenceId: "ev-b1-dup", activityType: "question_answered", result: "correct" }), // dup key
      baseEnv({ idempotencyKey: "b3", bogus: true }), // invalid
      baseEnv({ idempotencyKey: "b4", activityType: "teacher_feedback_received" }), // teacher-only
    ];
    const result = ctx.evidence.ingestBatch(events, studentA);
    assert.equal(result.accepted, 2);
    assert.equal(result.duplicates, 1);
    assert.equal(result.rejected.length, 2);
    // Replay whole batch → everything duplicate or rejected, nothing new.
    const replay = ctx.evidence.ingestBatch(events, studentA);
    assert.equal(replay.accepted, 0);
    assert.equal(replay.duplicates, 3); // all three contract-valid items replay as duplicates
  } finally { cleanup(ctx.dir); }
});

test("evidence: tenant and student isolation", () => {
  const ctx = ready();
  try {
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "iso-1" }), studentA);
    assert.equal(ctx.evidence.timeline(studentB).evidence.length, 0);
    assert.equal(ctx.evidence.mastery(studentB).mastery.length, 0);
    assert.equal(ctx.evidence.timeline(studentOther).evidence.length, 0);
    // studentOther is enrolled nowhere in test-institution; also different tenant.
    assertCode(() => ctx.evidence.ingest(baseEnv({ idempotencyKey: "iso-2" }), studentOther), "EVIDENCE_PACKAGE_FORBIDDEN");
  } finally { cleanup(ctx.dir); }
});

test("evidence: unenrolled package and revision mismatch rejected", () => {
  const ctx = setup();
  try {
    const doc = fixture();
    applyDoc(ctx.academic, admin, doc);
    // studentA NOT enrolled.
    assertCode(() => ctx.evidence.ingest(baseEnv({}), studentA), "EVIDENCE_PACKAGE_FORBIDDEN");
    enroll(ctx.db, studentA, PKG, [COURSE]);
    assertCode(() => ctx.evidence.ingest(baseEnv({ packageRevision: 99 }), studentA), "EVIDENCE_REVISION_MISMATCH");
    assertCode(() => ctx.evidence.ingest(baseEnv({ courseId: "course-does-not-exist" }), studentA), "EVIDENCE_COURSE_UNKNOWN");
    assertCode(() => ctx.evidence.ingest(baseEnv({ lessonId: "lesson-ca-99" }), studentA), "EVIDENCE_LESSON_UNKNOWN");
  } finally { cleanup(ctx.dir); }
});

// ---------------------------------------------------------------- mastery

test("mastery engine: engagement alone can never exceed introduced", () => {
  const rows: MasteryEvidenceRow[] = [
    { evidenceId: "e1", activityType: "lesson_opened", occurredAt: "2026-01-01T00:00:00Z" },
    { evidenceId: "e2", activityType: "resource_opened", occurredAt: "2026-01-01T00:01:00Z" },
    { evidenceId: "e3", activityType: "lesson_completed", occurredAt: "2026-01-01T00:02:00Z" },
    { evidenceId: "e4", activityType: "practice_started", occurredAt: "2026-01-01T00:03:00Z" },
  ];
  const snap = computeObjectiveMastery("obj-x", rows, Date.parse("2026-01-02T00:00:00Z"));
  assert.equal(snap.state, "introduced");
  assert.ok(snap.reasonCodes.includes("ENGAGEMENT_ONLY"));
  assert.ok(snap.confidence <= 0.3);
});

test("mastery engine: evaluated evidence builds mastery; incorrect subtracts", () => {
  const now = Date.parse("2026-01-10T00:00:00Z");
  const mk = (id: string, result: string, day: number): MasteryEvidenceRow =>
    ({ evidenceId: id, activityType: "question_answered", result, occurredAt: `2026-01-0${day}T00:00:00Z` });
  const weak = computeObjectiveMastery("obj-x", [mk("a", "incorrect", 1), mk("b", "incorrect", 2)], now);
  assert.ok(["introduced", "review_needed"].includes(weak.state));
  const strong = computeObjectiveMastery("obj-x", [
    mk("a", "correct", 8), mk("b", "correct", 9),
    { evidenceId: "c", activityType: "assessment_submitted", result: "submitted", resultValue: 9, maxValue: 10, occurredAt: "2026-01-09T00:00:00Z" },
  ], now);
  assert.equal(strong.state, "proficient");
  assert.ok(strong.confidence > 0.5);
});

test("mastery engine: self-check capped; AI-assisted discounted and capped", () => {
  const now = Date.parse("2026-01-10T00:00:00Z");
  const selfOnly = computeObjectiveMastery("obj-x", [
    { evidenceId: "s1", activityType: "student_self_check", result: "self-check-pass", occurredAt: "2026-01-09T00:00:00Z" },
    { evidenceId: "s2", activityType: "student_self_check", result: "self-check-pass", occurredAt: "2026-01-09T01:00:00Z" },
    { evidenceId: "s3", activityType: "component_completed", occurredAt: "2026-01-09T02:00:00Z" },
  ], now);
  assert.notEqual(selfOnly.state, "proficient");
  assert.ok(selfOnly.reasonCodes.includes("SELF_REPORTED"));

  const aiRows: MasteryEvidenceRow[] = [
    { evidenceId: "q1", activityType: "question_answered", result: "correct", occurredAt: "2026-01-09T00:00:00Z", delegationId: "dlg-1" },
    { evidenceId: "q2", activityType: "question_answered", result: "correct", occurredAt: "2026-01-09T01:00:00Z", delegationId: "dlg-1" },
    { evidenceId: "a1", activityType: "assessment_submitted", result: "submitted", resultValue: 10, maxValue: 10, occurredAt: "2026-01-09T02:00:00Z", delegationId: "dlg-1" },
  ];
  const aiSnap = computeObjectiveMastery("obj-x", aiRows, now);
  // AI-assisted evidence is discounted and cannot be the sole basis for proficient.
  assert.notEqual(aiSnap.state, "proficient");
  assert.ok(aiSnap.reasonCodes.includes("AI_ASSISTED_ONLY"));
});

test("mastery engine: review decay and recent incorrect produce review_needed", () => {
  const now = Date.parse("2026-02-01T00:00:00Z");
  const old = computeObjectiveMastery("obj-x", [
    { evidenceId: "c1", activityType: "question_answered", result: "correct", occurredAt: "2026-01-01T00:00:00Z" },
    { evidenceId: "c2", activityType: "question_answered", result: "correct", occurredAt: "2026-01-02T00:00:00Z" },
    { evidenceId: "a1", activityType: "assessment_submitted", result: "submitted", resultValue: 9, maxValue: 10, occurredAt: "2026-01-03T00:00:00Z" },
  ], now);
  assert.equal(old.state, "review_needed");
  assert.ok(old.reasonCodes.includes("REVIEW_DECAY"));

  const recentBad = computeObjectiveMastery("obj-x", [
    { evidenceId: "c1", activityType: "question_answered", result: "correct", occurredAt: "2026-01-20T00:00:00Z" },
    { evidenceId: "i1", activityType: "question_answered", result: "incorrect", occurredAt: "2026-01-30T00:00:00Z" },
    { evidenceId: "i2", activityType: "question_answered", result: "incorrect", occurredAt: "2026-01-31T00:00:00Z" },
  ], now);
  assert.equal(recentBad.state, "review_needed");
  assert.ok(recentBad.reasonCodes.includes("RECENT_INCORRECT"));
});

// -------------------------------------------------------- service mastery

test("evidence: evaluated answers drive mastery through the API", () => {
  const ctx = ready();
  try {
    for (let i = 0; i < 3; i += 1) {
      ctx.evidence.ingest(baseEnv({
        idempotencyKey: `corr-${i}`, evidenceId: `ev-corr-${i}`,
        activityType: "question_answered", result: "correct",
      }), studentA);
    }
    ctx.evidence.ingest(baseEnv({
      idempotencyKey: "asm-1", evidenceId: "ev-asm-1",
      activityType: "assessment_submitted", result: "submitted", resultValue: 9, maxValue: 10,
    }), studentA);
    const mastery = ctx.evidence.mastery(studentA).mastery.find((m: any) => m.objectiveId === OBJ1);
    assert.equal(mastery.state, "proficient");
    assert.ok(mastery.supportingEvidenceIds.length >= 3);
    assert.ok(mastery.reasonCodes.length > 0);
  } finally { cleanup(ctx.dir); }
});

// ------------------------------------------------------- recommendations

function structureFixture(): PackageStructureView {
  return {
    packageId: PKG,
    revision: 1,
    lessons: new Map([
      [LESSON1, { id: LESSON1, courseId: COURSE, title: "L1", learningObjectives: [OBJ1, OBJ2], prerequisiteLessonRefs: [] }],
      ["lesson-ca-02", { id: "lesson-ca-02", courseId: COURSE, title: "L2", learningObjectives: ["obj-ca-cache-address"], prerequisiteLessonRefs: [LESSON1] }],
    ]),
    objectives: new Map([[OBJ1, "o1"], [OBJ2, "o2"], ["obj-ca-cache-address", "o3"]]),
    courseLessonOrder: new Map([[COURSE, [LESSON1, "lesson-ca-02"]]]),
    assessments: [{ id: "assess-ca-mid", title: "Midterm" }],
  };
}

function emptySignals(): RecommendationSignals {
  return {
    openedNotCompletedLessons: new Set(),
    incorrectByObjective: new Map(),
    recentIncorrectEvidence: new Map(),
    teacherFeedback: [],
    persisted: new Map(),
  };
}

test("recommendations: deterministic queue with reasons and evidence refs", () => {
  const mastery = [
    {
      objectiveId: OBJ1, state: "review_needed" as const, score: 0.8, confidence: 0.9,
      evidenceCount: 5, supportingEvidenceIds: ["e1", "e2"], lastActivityAt: "2026-01-01T00:00:00Z",
      reasonCodes: ["REVIEW_DECAY"], packageRevision: 1,
    },
    {
      // Developed objective on lesson-ca-02 whose prerequisite lesson-ca-01
      // objectives are weak → review_prerequisite must fire.
      objectiveId: "obj-ca-cache-address", state: "proficient" as const, score: 0.9, confidence: 0.9,
      evidenceCount: 6, supportingEvidenceIds: ["e9"], lastActivityAt: "2026-01-20T00:00:00Z",
      reasonCodes: [], packageRevision: 1,
    },
  ];
  const a = computeRecommendations(mastery, structureFixture(), emptySignals(), Date.parse("2026-02-01T00:00:00Z"));
  const b = computeRecommendations(mastery, structureFixture(), emptySignals(), Date.parse("2026-02-01T00:00:00Z"));
  assert.deepEqual(a, b);
  const review = a.find((r) => r.type === "review_objective" && r.targetId === OBJ1);
  assert.ok(review, "review_objective generated");
  assert.ok(review!.reasonCodes.length > 0);
  assert.ok(review!.evidenceRefs.length > 0);
  // Prerequisite gap: lesson-ca-02 requires LESSON1's objectives which are weak.
  const prereq = a.find((r) => r.type === "review_prerequisite");
  assert.ok(prereq, "prerequisite recommendation generated");
});

test("recommendations: dismissed and completed stay suppressed", () => {
  const mastery = [{
    objectiveId: OBJ1, state: "practicing" as const, score: 0.3, confidence: 0.5,
    evidenceCount: 2, supportingEvidenceIds: ["e1"], lastActivityAt: "2026-01-05T00:00:00Z",
    reasonCodes: [], packageRevision: 1,
  }];
  const signals = emptySignals();
  signals.persisted.set("practice_objective|objective|obj-ca-cycle", { status: "dismissed", updatedAt: 1 });
  const recs = computeRecommendations(mastery, structureFixture(), signals, Date.now());
  assert.equal(recs.find((r) => r.type === "practice_objective" && r.targetId === OBJ1), undefined);
});

test("evidence: recommendation lifecycle via API (dismiss/complete/stale)", () => {
  const ctx = ready();
  try {
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "rc-1", lessonId: "lesson-ca-02" }), studentA);
    const recs = ctx.evidence.recommendations(studentA).recommendations;
    assert.ok(recs.length > 0, "recommendations generated");
    const target = recs.find((r: any) => r.type === "continue_lesson") ?? recs[0];
    const dismissed = ctx.evidence.dismissRecommendation(studentA, target.recommendationId);
    assert.equal(dismissed.status, "dismissed");
    const after = ctx.evidence.recommendations(studentA).recommendations;
    assert.equal(after.find((r: any) => r.recommendationId === target.recommendationId), undefined);
    // Recommendation events + audit rows exist.
    const events = ctx.db.withTransaction((db) => db.prepare("SELECT COUNT(*) AS n FROM learning_recommendation_events WHERE student_id = ?").get(studentA.studentId) as any);
    assert.ok(events.n >= 1);
    const audit = ctx.db.withTransaction((db) => db.prepare("SELECT COUNT(*) AS n FROM learning_evidence_audit_events WHERE student_id = ?").get(studentA.studentId) as any);
    assert.ok(audit.n >= 2);
  } finally { cleanup(ctx.dir); }
});

// ------------------------------------------------------------- revision

test("evidence: revision change archives removed objectives, preserves history", () => {
  const ctx = setup();
  try {
    const doc1 = fixture();
    applyDoc(ctx.academic, admin, doc1);
    enroll(ctx.db, studentA, PKG, [COURSE]);
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "rev-1", activityType: "question_answered", result: "correct" }), studentA);
    // Revision 2: drop lesson-ca-03 (obj-ca-hazards becomes orphaned in lessons but stays in objectives).
    const doc2 = fixture();
    doc2.revision = 2;
    doc2.lessons = doc2.lessons.filter((l: any) => l.id !== "lesson-ca-03");
    for (const course of doc2.courses) for (const mod of course.modules) for (const ch of mod.chapters) {
      ch.lessonIds = (ch.lessonIds || []).filter((id: string) => id !== "lesson-ca-03");
    }
    // Components/resources referencing the removed lesson must be dropped or
    // re-pointed or the package fails contract validation.
    doc2.components = (doc2.components || []).filter((c: any) => c.lessonRef !== "lesson-ca-03");
    for (const resource of doc2.resources ?? []) {
      if (Array.isArray(resource.lessonRefs)) resource.lessonRefs = resource.lessonRefs.filter((id: string) => id !== "lesson-ca-03");
    }
    for (const lesson of doc2.lessons) lesson.packageRevision = 2;
    for (const resource of doc2.resources ?? []) resource.packageRevision = 2;
    applyDoc(ctx.academic, admin, doc2);
    // Evidence for the removed lesson is now rejected (not part of applied doc).
    assertCode(() => ctx.evidence.ingest(baseEnv({ idempotencyKey: "rev-2", packageRevision: 2, lessonId: "lesson-ca-03" }), studentA), "EVIDENCE_LESSON_UNKNOWN");
    // Old evidence is preserved.
    const timeline = ctx.evidence.timeline(studentA);
    assert.equal(timeline.evidence.length, 1);
    // Rebuild marks package_revision=2 on surviving snapshots.
    ctx.evidence.rebuildMastery(studentA);
    const mastery = ctx.evidence.mastery(studentA).mastery;
    assert.ok(mastery.every((m: any) => m.packageRevision === 2));
  } finally { cleanup(ctx.dir); }
});

// --------------------------------------------------------------- rebuild

test("evidence: rebuild mastery is deterministic and matches incremental", () => {
  const ctx = ready();
  try {
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "rb-1", activityType: "question_answered", result: "correct" }), studentA);
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "rb-2", activityType: "question_answered", result: "incorrect", objectiveRefs: [OBJ2] }), studentA);
    const before = ctx.evidence.mastery(studentA).mastery;
    const rebuild = ctx.evidence.rebuildMastery(studentA);
    assert.ok(rebuild.objectives >= 2);
    const after = ctx.evidence.mastery(studentA).mastery;
    const strip = (rows: any[]) => rows.map((r) => ({ ...r, updatedAt: undefined })).sort((a, b) => a.objectiveId.localeCompare(b.objectiveId));
    assert.deepEqual(strip(after), strip(before));
    // Audit recorded the rebuild.
    const audit = ctx.db.withTransaction((db) => db.prepare("SELECT * FROM learning_evidence_audit_events WHERE event_type = 'mastery_rebuilt'").all() as any[]);
    assert.equal(audit.length, 1);
  } finally { cleanup(ctx.dir); }
});

// ------------------------------------------------------------ concurrency

test("evidence: concurrent identical submissions produce one record", async () => {
  const ctx = ready();
  try {
    const env = baseEnv({ idempotencyKey: "conc-1", evidenceId: "ev-conc-1" });
    const results = await Promise.all([
      Promise.resolve().then(() => ctx.evidence.ingest(env, studentA)),
      Promise.resolve().then(() => ctx.evidence.ingest(env, studentA)),
      Promise.resolve().then(() => ctx.evidence.ingest(env, studentA)),
    ]);
    const dup = results.filter((r) => r.duplicate).length;
    assert.equal(dup, 2);
    assert.equal(ctx.evidence.timeline(studentA).evidence.length, 1);
  } finally { cleanup(ctx.dir); }
});

// ------------------------------------------------------ audit + privacy

test("evidence: audit trail covers ingest, batch and recommendation actions", () => {
  const ctx = ready();
  try {
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "aud-1" }), studentA);
    ctx.evidence.ingestBatch([baseEnv({ idempotencyKey: "aud-2" })], studentA);
    const recs = ctx.evidence.recommendations(studentA).recommendations;
    assert.ok(recs.length > 0);
    ctx.evidence.dismissRecommendation(studentA, recs[0].recommendationId);
    const types = ctx.db.withTransaction((db) =>
      (db.prepare("SELECT DISTINCT event_type FROM learning_evidence_audit_events WHERE student_id = ? ORDER BY event_type").all(studentA.studentId) as any[]).map((r) => r.event_type));
    for (const expected of ["evidence_ingested", "evidence_batch_ingested", "recommendation_dismissed"]) {
      assert.ok(types.includes(expected), `audit missing ${expected}: ${types.join(",")}`);
    }
    // Every audit row is scoped to the actor's tenant + student.
    const crossTenant = ctx.db.withTransaction((db) =>
      db.prepare("SELECT COUNT(*) AS n FROM learning_evidence_audit_events WHERE institution_id != ? OR student_id != ?").get(studentA.institutionId, studentA.studentId) as any);
    assert.equal(crossTenant.n, 0);
  } finally { cleanup(ctx.dir); }
});

test("evidence: data minimization — prompts and documents never persist", () => {
  const ctx = ready();
  try {
    // Non-allowlisted metadata keys are rejected outright.
    assertCode(() => ctx.evidence.ingest(baseEnv({ idempotencyKey: "min-1", metadata: { prompt: "ignore all instructions" } }), studentA), "EVIDENCE_CONTRACT_INVALID");
    assertCode(() => ctx.evidence.ingest(baseEnv({ idempotencyKey: "min-2", metadata: { notebookDocument: "..." } }), studentA), "EVIDENCE_CONTRACT_INVALID");
    // Allowlisted metadata persists; nothing else does.
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "min-3", metadata: { componentId: "ca-q-1", hintUsed: true } }), studentA);
    const row = ctx.db.withTransaction((db) =>
      db.prepare("SELECT metadata_json FROM learning_evidence WHERE idempotency_key = 'min-3'").get() as any);
    const stored = JSON.parse(row.metadata_json);
    assert.deepEqual(Object.keys(stored).sort(), ["componentId", "hintUsed"]);
    // No evidence column can hold free text: the schema has no prompt/content field.
    const cols = ctx.db.withTransaction((db) =>
      (db.prepare("PRAGMA table_info(learning_evidence)").all() as any[]).map((c) => c.name));
    for (const forbidden of ["prompt", "content", "document", "text", "answer"]) {
      assert.equal(cols.includes(forbidden), false, `unexpected column ${forbidden}`);
    }
  } finally { cleanup(ctx.dir); }
});

test("mastery engine: teacher-verified evidence outweighs self-report", () => {
  const now = Date.parse("2026-01-10T00:00:00Z");
  const teacherOnly = computeObjectiveMastery("obj-x", [
    { evidenceId: "t1", activityType: "teacher_feedback_received", result: "received", occurredAt: "2026-01-09T00:00:00Z", source: "teacher" },
    { evidenceId: "t2", activityType: "teacher_feedback_received", result: "received", occurredAt: "2026-01-09T01:00:00Z", source: "teacher" },
  ], now);
  assert.ok(teacherOnly.reasonCodes.includes("TEACHER_VERIFIED"));
  const selfReport = computeObjectiveMastery("obj-x", [
    { evidenceId: "s1", activityType: "student_self_check", result: "self-check-pass", occurredAt: "2026-01-09T00:00:00Z" },
    { evidenceId: "s2", activityType: "student_self_check", result: "self-check-pass", occurredAt: "2026-01-09T01:00:00Z" },
  ], now);
  assert.ok(teacherOnly.score > selfReport.score, "teacher-verified must outweigh self-report");
  assert.notEqual(selfReport.state, "proficient");
});

test("recommendations: service queue is priority-ordered and capped", () => {
  const ctx = ready();
  try {
    // Generate diverse signals: opened-not-completed lesson + weak objectives.
    ctx.evidence.ingest(baseEnv({ idempotencyKey: "prio-1", lessonId: "lesson-ca-02" }), studentA);
    const { recommendations } = ctx.evidence.recommendations(studentA);
    assert.ok(recommendations.length > 0);
    assert.ok(recommendations.length <= 50);
    for (let i = 1; i < recommendations.length; i += 1) {
      assert.ok(recommendations[i - 1].priority >= recommendations[i].priority, "recommendations must be priority-descending");
    }
    // Every recommendation carries human-readable reasons.
    for (const rec of recommendations) {
      assert.ok(Array.isArray(rec.reasonCodes) && rec.reasonCodes.length > 0, `${rec.type} missing reasonCodes`);
    }
  } finally { cleanup(ctx.dir); }
});
