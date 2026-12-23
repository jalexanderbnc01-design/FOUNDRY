import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { ConnectedDataflowService } from "../src/server/canvas/ConnectedDataflowService";
import { sha256 } from "../src/services/canvas/ConnectedDataflow";

const actor = { actorId: "teacher-flow", institutionId: "flow-tenant", role: "teacher" as const, caller: "test" };
test("existing canvas edge carries a typed transfer and generates an editable draft", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-flow-"));
  try {
    const db = new SharedDatabase(path.join(dir, "flow.sqlite")); db.initialize(); const service = new ConnectedDataflowService(db);
    db.upsertCanvasRelationship({ id: "edge-1", boardId: "workspace-1", fromId: "lesson-panel", toId: "survey-panel", type: "input", sourcePort: "lesson", destinationPort: "inputs", sourcePortType: "lesson_context", destinationPortType: "survey_configuration", status: "approved", createdBy: "user", ownerInstitutionId: actor.institutionId, ownerActorId: actor.actorId });
    const payload = { topic: "Instruction cycle", objectives: ["obj-1"], lessonTitle: "Fetch and decode" }; const transfer = service.publish({ workspaceId: "workspace-1", connectionId: "edge-1", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: ["lesson:l-1"], permissionClassification: "public_course" }, actor); assert.equal(transfer.processingStatus, "received"); assert.equal(service.publish({ workspaceId: "workspace-1", connectionId: "edge-1", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "lesson_context", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "lesson_context", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: ["lesson:l-1"], permissionClassification: "public_course" }, actor).idempotent, true);
    const draft = service.generateDraft({ workspaceId: "workspace-1", settings: { questionCount: 3 } }, actor); assert.equal(draft.status, "draft"); assert.equal(draft.published, false); assert.equal(draft.questions.length, 3); assert.equal(draft.provenance.sourcePanels[0], "lesson-panel"); assert.throws(() => service.publish({ workspaceId: "workspace-1", connectionId: "edge-1", sourcePanelId: "lesson-panel", sourcePort: "lesson", sourcePortType: "media_reference", destinationPanelId: "survey-panel", destinationPort: "inputs", destinationPortType: "survey_configuration", dataType: "media_reference", inlinePayload: payload, payloadHash: sha256(payload), sourceRecordRefs: [], permissionClassification: "public_course" }, actor), /differs|incompatible/);
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
});
