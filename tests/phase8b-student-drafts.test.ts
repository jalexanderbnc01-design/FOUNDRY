import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { ContentArtifactService } from "../src/server/contentArtifact/ContentArtifactService";
import type { ArtifactActor } from "../src/server/contentArtifact/ContentArtifactContract";

// Phase 8B: student draft list, duplicate prevention and workspace/ownership isolation.
// Uses an isolated temporary database per test. No production data, no real student records.

const studentA: ArtifactActor = { actorId: "student:student-a", institutionId: "tenant-a", role: "student", studentId: "student-a" };
const studentB: ArtifactActor = { actorId: "student:student-b", institutionId: "tenant-a", role: "student", studentId: "student-b" };
const studentOtherWorkspace: ArtifactActor = { actorId: "student:student-a", institutionId: "tenant-b", role: "student", studentId: "student-a" };
const teacher: ArtifactActor = { actorId: "teacher-a", institutionId: "tenant-a", role: "teacher" };

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-8b-drafts-"));
  const db = new SharedDatabase(path.join(dir, "drafts.sqlite"));
  db.initialize();
  return { dir, db, service: new ContentArtifactService(db) };
}
function clean(dir: string) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }

const practice = (title: string, prompt: string) => ({
  artifactType: "practice_activity" as const,
  visibility: "student_private" as const,
  ownerStudentId: "student-a",
  title,
  content: { generatedBy: "student", officialAssessment: false, objectives: [], questions: [{ prompt, answer: "" }] },
  canonicalRecordType: "quiz_questions",
});

test("student list returns only that student's drafts of the two student engines", () => {
  const { dir, service } = setup();
  try {
    service.create(practice("Fractions", "What is 1/2 + 1/4?"), studentA);
    service.create({ ...practice("Reading pack", "x"), artifactType: "resource_collection", content: { documentRefs: ["doc-1"], ordering: [0], notes: [], tags: [], objectiveMapping: {}, availability: "draft" }, canonicalRecordType: "documents" }, studentA);
    // A non-student-engine draft by the same student must not appear in the student-draft list.
    service.create({ artifactType: "survey_builder", visibility: "student_private", ownerStudentId: "student-a", title: "Survey", content: { prompt: "p" } }, studentA);
    const listed = service.listStudentDrafts(studentA);
    assert.equal(listed.length, 2);
    assert.deepEqual(listed.map((row: any) => row.artifact_type).sort(), ["practice_activity", "resource_collection"]);
    assert.ok(listed.every((row: any) => typeof row.content_hash === "string" && row.content_hash.length === 64), "list carries the revision hash needed for PATCH");
  } finally { clean(dir); }
});

test("drafts survive a reload: the list reads from the database, not from session memory", () => {
  const { dir, service } = setup();
  try {
    const created = service.create(practice("Reload check", "Question one"), studentA);
    const afterReload = new SharedDatabase(path.join(dir, "drafts.sqlite"));
    afterReload.initialize();
    const listed = new ContentArtifactService(afterReload).listStudentDrafts(studentA, { artifactType: "practice_activity" });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].artifact_id, created.artifact_id);
  } finally { clean(dir); }
});

test("another student in the same workspace sees none of this student's drafts", () => {
  const { dir, service } = setup();
  try {
    service.create(practice("Private to A", "secret"), studentA);
    assert.equal(service.listStudentDrafts(studentB).length, 0);
  } finally { clean(dir); }
});

test("a student in another workspace (institution) sees none of this draft list", () => {
  const { dir, service } = setup();
  try {
    service.create(practice("Workspace A only", "p"), studentA);
    assert.equal(service.listStudentDrafts(studentOtherWorkspace).length, 0);
  } finally { clean(dir); }
});

test("teachers and anonymous actors cannot use the student draft list", () => {
  const { dir, service } = setup();
  try {
    assert.throws(() => service.listStudentDrafts(teacher), /Only a student|403|forbidden/i);
  } finally { clean(dir); }
});

test("unsupported draft types are rejected by the list filter", () => {
  const { dir, service } = setup();
  try {
    assert.throws(() => service.listStudentDrafts(studentA, { artifactType: "survey_builder" }), /Unsupported/);
  } finally { clean(dir); }
});

test("an identical resubmitted draft returns the existing draft and inserts nothing", () => {
  const { dir, service } = setup();
  try {
    const first = service.create(practice("Fractions", "What is 1/2 + 1/4?"), studentA) as any;
    const second = service.create(practice("Fractions", "What is 1/2 + 1/4?"), studentA) as any;
    assert.equal(first.duplicate, undefined);
    assert.equal(second.duplicate, true);
    assert.equal(second.artifact_id, first.artifact_id);
    assert.equal(service.listStudentDrafts(studentA).length, 1);
  } finally { clean(dir); }
});

test("title differing only in case or surrounding spaces is still the same draft", () => {
  const { dir, service } = setup();
  try {
    const first = service.create(practice("Fractions", "Same content"), studentA) as any;
    const second = service.create(practice("  fractions ", "Same content"), studentA) as any;
    assert.equal(second.duplicate, true);
    assert.equal(second.artifact_id, first.artifact_id);
  } finally { clean(dir); }
});

test("same title with different content is a new draft, not a duplicate", () => {
  const { dir, service } = setup();
  try {
    service.create(practice("Fractions", "Question A"), studentA);
    const second = service.create(practice("Fractions", "Question B"), studentA) as any;
    assert.equal(second.duplicate, undefined);
    assert.equal(service.listStudentDrafts(studentA).length, 2);
  } finally { clean(dir); }
});

test("a different student with an identical draft is not treated as a duplicate", () => {
  const { dir, service } = setup();
  try {
    service.create(practice("Fractions", "Same"), studentA);
    const bDraft = service.create({ ...practice("Fractions", "Same"), ownerStudentId: "student-b" }, studentB) as any;
    assert.equal(bDraft.duplicate, undefined);
    assert.equal(bDraft.owner_student_id, "student-b");
  } finally { clean(dir); }
});

test("the owner's draft can still be opened and saved after a duplicate attempt", () => {
  const { dir, service } = setup();
  try {
    const first = service.create(practice("Fractions", "Same"), studentA) as any;
    service.create(practice("Fractions", "Same"), studentA);
    const opened = service.get(first.artifact_id, studentA);
    assert.equal(opened.revision, 1);
    const saved = service.update({ artifactId: first.artifact_id, expectedRevision: 1, expectedHash: opened.content_hash, content: { questions: [{ prompt: "Edited", answer: "" }] } }, studentA);
    assert.equal(saved.revision, 2);
  } finally { clean(dir); }
});
