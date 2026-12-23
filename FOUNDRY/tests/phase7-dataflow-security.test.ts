import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { ConnectedDataflowService } from "../src/server/canvas/ConnectedDataflowService";
import { sha256 } from "../src/services/canvas/ConnectedDataflow";

const actor = { actorId: "teacher-7", institutionId: "tenant-7", role: "teacher" as const, caller: "test" };
const otherActor = { actorId: "teacher-other", institutionId: "tenant-7", role: "teacher" as const, caller: "test" };

function setup(owner = actor) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-phase7-flow-"));
  const db = new SharedDatabase(path.join(dir, "flow.sqlite"));
  db.initialize();
  db.upsertCanvasRelationship({ id: "edge-secure", boardId: "workspace-secure", fromId: "lesson-panel", toId: "survey-panel", type: "input", sourcePort: "lesson", destinationPort: "inputs", sourcePortType: "lesson_context", destinationPortType: "survey_configuration", status: "approved", connectionStatus: "ready", ownerInstitutionId: owner.institutionId, ownerActorId: owner.actorId, ownerStudentId: "student-a" });
  return { dir, db, service: new ConnectedDataflowService(db) };
}

function transfer(service: ConnectedDataflowService, currentActor = actor) {
  const payload = { lessonTitle: "Revision boundary", objectives: ["obj-1"] };
  return service.publish({ workspaceId: "workspace-secure", connectionId: "edge-secure", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: ["lesson:1"], permissionClassification: "public_course" }, currentActor);
}

test("Phase 7 dataflow security gate rejects forged endpoints and ports", () => {
  const { dir, service } = setup();
  try {
    assert.throws(() => service.publish({ ...transferRequest(), sourcePanelId: "forged-panel" }, actor), /endpoints/);
    assert.throws(() => service.publish({ ...transferRequest(), sourcePort: "forged-port" }, actor), /ports/);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
  function transferRequest() { const payload = { x: 1 }; return { workspaceId: "workspace-secure", connectionId: "edge-secure", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: ["lesson:1"], permissionClassification: "public_course" }; }
});

test("Phase 7 dataflow security gate enforces owner, tenant, workspace and student boundaries", () => {
  const { dir, service } = setup();
  try {
    assert.throws(() => transfer(service, otherActor), /ownership/);
    assert.throws(() => transfer(service, { ...actor, institutionId: "other-tenant" }), /ownership/);
    assert.throws(() => transfer(service, { ...actor, studentId: "student-b" } as any), /student/);
    assert.throws(() => service.generateDraft({ workspaceId: "other-workspace" }, actor), /connected input/);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});

test("Phase 7 dataflow security gate rejects expired, disconnected and blocked transfers", () => {
  const { dir, db, service } = setup();
  try {
    transfer(service);
    db.withTransaction((raw) => raw.prepare("UPDATE connected_data_transfers SET expires_at = 0").run());
    assert.throws(() => service.generateDraft({ workspaceId: "workspace-secure" }, actor), /connected input/);
    transfer(service);
    db.upsertCanvasRelationship({ id: "edge-secure", boardId: "workspace-secure", fromId: "lesson-panel", toId: "survey-panel", type: "input", sourcePort: "lesson", destinationPort: "inputs", sourcePortType: "lesson_context", destinationPortType: "survey_configuration", status: "approved", connectionStatus: "blocked", ownerInstitutionId: actor.institutionId, ownerActorId: actor.actorId, ownerStudentId: "student-a" });
    assert.throws(() => service.generateDraft({ workspaceId: "workspace-secure" }, actor), /connected input/);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});

test("Phase 7 dataflow security gate makes duplicate delivery idempotent and blocks cross-owner draft updates", () => {
  const { dir, service } = setup();
  try {
    const first = transfer(service); const second = transfer(service);
    assert.equal(second.idempotent, true); assert.equal(second.transferId, first.transferId);
    const draft = service.generateDraft({ workspaceId: "workspace-secure" }, actor);
    assert.throws(() => service.updateDraft(draft.draftId, { questions: [] }, otherActor), /not owned/);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});
