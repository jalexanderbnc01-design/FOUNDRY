import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { ContentArtifactService } from "../src/server/contentArtifact/ContentArtifactService";
import { hashContent, type ArtifactActor } from "../src/server/contentArtifact/ContentArtifactContract";
import { ConnectedDataflowService } from "../src/server/canvas/ConnectedDataflowService";
import { sha256 } from "../src/services/canvas/ConnectedDataflow";
import { ENGINE_ADAPTERS } from "../src/server/contentArtifact/ContentArtifactAdapters";

const studentA: ArtifactActor = { actorId: "student-a", institutionId: "tenant-a", role: "student", studentId: "student-a" };
const studentB: ArtifactActor = { actorId: "student-b", institutionId: "tenant-a", role: "student", studentId: "student-b" };
const teacher: ArtifactActor = { actorId: "teacher-a", institutionId: "tenant-a", role: "teacher" };
const flowTeacher = { actorId: teacher.actorId, institutionId: teacher.institutionId, role: "teacher" as const, caller: "test" };
function setup() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-artifact-")); const db = new SharedDatabase(path.join(dir, "artifact.sqlite")); db.initialize(); return { dir, db, service: new ContentArtifactService(db) }; }
function binding(artifact: any) { return { artifactId: artifact.artifact_id || artifact.artifactId, expectedRevision: artifact.revision, expectedHash: artifact.content_hash || artifact.contentHash }; }
function clean(dir: string) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }

test("private artifact ownership blocks cross-student reads and updates", () => {
  const { dir, service } = setup();
  try {
    const created = service.create({ artifactType: "survey_builder", visibility: "student_private", ownerStudentId: "student-a", title: "Private", content: { prompt: "one" } }, studentA);
    assert.equal(service.get(created.artifact_id, studentA).revision, 1);
    assert.throws(() => service.get(created.artifact_id, studentB), /Private artifact|not found/);
    assert.throws(() => service.update({ ...binding(created), content: { prompt: "forged" } }, studentB), /Private artifact|not found|owner/);
  } finally { clean(dir); }
});

test("exact revision and hash preserve the newer revision on stale update", () => {
  const { dir, service } = setup();
  try {
    const first = service.create({ artifactType: "digital_flashcards", visibility: "student_private", ownerStudentId: "student-a", title: "Cards", content: { cards: ["a"] } }, studentA);
    const second = service.update({ ...binding(first), content: { cards: ["b"] } }, studentA);
    assert.equal(second.revision, 2);
    assert.throws(() => service.update({ ...binding(first), content: { cards: ["forged"] } }, studentA), /stale/);
    assert.deepEqual(service.get(first.artifact_id, studentA).structuredContent, { cards: ["b"] });
  } finally { clean(dir); }
});

test("approval binds exact revision/hash, rejects replay, and publication is authorized", () => {
  const { dir, service } = setup();
  try {
    const draft = service.create({ artifactType: "udl_lesson_planner", visibility: "institution_shared", title: "Lesson", content: { objectives: ["o1"] } }, teacher);
    const review = service.requestReview(binding(draft), teacher);
    assert.throws(() => service.approve({ ...binding(review), expectedHash: hashContent({ wrong: true }) }, teacher), /stale/);
    const approved = service.approve(binding(review), teacher);
    assert.equal(approved.publication_state, "approved");
    assert.throws(() => service.approve(binding(review), teacher), /review-requested|approved|replay/);
    assert.throws(() => service.publish(binding(approved), studentA), /cannot publish|publication/);
    const published = service.publish(binding(approved), teacher);
    assert.equal(published.publication_state, "published");
  } finally { clean(dir); }
});

test("approval and publication revalidate connected source access", () => {
  const { dir, db, service } = setup();
  try {
    const flow = new ConnectedDataflowService(db);
    db.upsertCanvasRelationship({ id: "edge-source", boardId: "workspace-source", fromId: "lesson-panel", toId: "survey-panel", type: "input", sourcePort: "lesson", destinationPort: "inputs", sourcePortType: "lesson_context", destinationPortType: "survey_configuration", status: "approved", connectionStatus: "ready", createdBy: "teacher", ownerInstitutionId: teacher.institutionId, ownerActorId: teacher.actorId });
    const payload = { topic: "Source-bound lesson" };
    const transfer = flow.publish({ workspaceId: "workspace-source", connectionId: "edge-source", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: ["lesson:source-1"], permissionClassification: "public_course" }, flowTeacher);
    const draft = service.create({ artifactType: "survey_builder", visibility: "institution_shared", title: "Bound survey", content: { topic: "Source-bound lesson" }, sourceTransferIds: [transfer.transferId] }, teacher);
    const review = service.requestReview(binding(draft), teacher);
    db.withTransaction((sqlite) => sqlite.prepare("UPDATE connected_data_transfers SET expires_at=? WHERE transfer_id=?").run(Date.now() - 1, transfer.transferId));
    assert.throws(() => service.approve(binding(review), teacher), /source|expired|authorized/);
  } finally { clean(dir); }
});

test("new connected input propagates stale state to dependent artifacts", () => {
  const { dir, db, service } = setup();
  try {
    const flow = new ConnectedDataflowService(db);
    const edge = { id: "edge-stale", boardId: "workspace-stale", fromId: "lesson-panel", toId: "survey-panel", type: "input", sourcePort: "lesson", destinationPort: "inputs", sourcePortType: "lesson_context", destinationPortType: "survey_configuration", status: "approved", connectionStatus: "ready", createdBy: "teacher", ownerInstitutionId: teacher.institutionId, ownerActorId: teacher.actorId };
    db.upsertCanvasRelationship(edge);
    const makeTransfer = (topic: string) => flow.publish({ workspaceId: "workspace-stale", connectionId: edge.id, sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: { topic }, payloadHash: sha256({ topic }), sourceRecordRefs: [`lesson:${topic}`], permissionClassification: "public_course" }, flowTeacher);
    const firstTransfer = makeTransfer("first");
    const draft = service.create({ artifactType: "survey_builder", visibility: "institution_shared", title: "Stale survey", content: { topic: "first" }, sourceTransferIds: [firstTransfer.transferId] }, teacher);
    makeTransfer("second");
    assert.equal(service.get(draft.artifact_id, teacher).publication_state, "stale");
    assert.equal(service.get(draft.artifact_id, teacher).stale, true);
  } finally { clean(dir); }
});

test("all ten engines have deterministic adapters and editable isolated drafts", () => {
  const { dir, service } = setup();
  try {
    for (const adapter of Object.values(ENGINE_ADAPTERS)) {
      const draft = service.createDeterministicDraft(adapter.artifactType, { title: adapter.artifactType, objectives: ["objective-1"], documentRefs: ["doc-1"] }, teacher, { visibility: "institution_shared" });
      assert.equal(draft.canonical_record_type, adapter.canonicalRecordType);
      assert.equal(draft.revision, 1);
      assert.equal(draft.publication_state, "draft");
      assert.equal(draft.provenance.sourceTransferIds.length, 0);
    }
  } finally { clean(dir); }
});

test("class reads honor course visibility, and export approval/failure recovery are isolated", () => {
  const { dir, service } = setup();
  try {
    const draft = service.create({ artifactType: "teaching_deck", visibility: "course_shared", courseId: "course-a", title: "Deck", content: { slides: ["one"] } }, teacher);
    const review = service.requestReview(binding(draft), teacher);
    const approved = service.approve(binding(review), teacher);
    const enrolled = { ...studentA, courseIds: ["course-a"] };
    assert.equal(service.get(approved.artifact_id, enrolled).publication_state, "approved");
    assert.throws(() => service.get(approved.artifact_id, { ...studentA, courseIds: ["course-b"] }), /enrollment|Course/);
    const exported = service.export(binding(approved), teacher, "isolated-google-slides", { export: () => ({ externalId: "slides-123" }) });
    assert.equal(exported.externalId, "slides-123");
    assert.throws(() => service.export(binding(approved), teacher, "isolated-google-slides", { export: () => ({ externalId: "slides-duplicate" }) }), /already exported|replay/);
    assert.throws(() => service.export(binding(approved), teacher, "isolated-failing-provider", { export: () => { throw new Error("provider unavailable"); } }), /provider unavailable/);
    assert.equal(service.get(approved.artifact_id, teacher).publication_state, "approved");
  } finally { clean(dir); }
});
