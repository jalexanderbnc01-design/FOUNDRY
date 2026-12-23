import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { SlateAiTeacherGenerationService } from "../src/server/aiTeacher/SlateAiTeacherGenerationService";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "slate-phase8-"));
const db = new SharedDatabase(path.join(temp, "phase8.sqlite"));
db.initialize();
const service = new SlateAiTeacherGenerationService(db);
const actor = { actorId: "phase8-teacher", institutionId: "phase8-institution", role: "teacher" as const, caller: "foundry" };
const base = {
  idempotencyKey: "phase8-idem-1",
  courseContext: { courseId: "course-phase8" },
  packageId: "package-phase8",
  packageRevision: 1,
  requestedOutput: "course_package",
  sourceReferences: [{ kind: "teacher_document", id: "doc-phase8", title: "Instruction Cycle", summary: "Fetch, decode, execute, and write back are the supplied instruction-cycle stages." }],
  objectiveReferences: ["objective-cycle"],
  connectedTransferIds: [],
  providerMode: "deterministic",
  visibility: "course_shared",
};

test("Phase 8 deterministic package generation is valid, labelled, and idempotent", async () => {
  const first = await service.create(base, actor);
  assert.equal(first.state, "review_required");
  assert.equal(first.provider.mode, "deterministic");
  assert.match(first.draft.description, /Generated from verified course data/);
  assert.equal(first.validation.ok, true);
  assert.equal(first.contentHash.length, 64);
  const second = await service.create(base, actor);
  assert.equal(second.idempotent, true);
  assert.equal(second.requestId, first.requestId);
});

test("approval is bound to exact revision and hash and replay is rejected", async () => {
  const created = await service.create({ ...base, idempotencyKey: "phase8-idem-approval", packageId: "package-phase8-approval" }, actor);
  assert.throws(() => service.approve(created.requestId, actor, { revision: 1, hash: "0".repeat(64) }), (error: any) => error.code === "GENERATION_BINDING_MISMATCH");
  const approved = service.approve(created.requestId, actor, { revision: created.packageRevision, hash: created.contentHash });
  assert.equal(approved.state, "approved");
  assert.throws(() => service.approve(created.requestId, actor, { revision: created.packageRevision, hash: created.contentHash }), (error: any) => error.code === "GENERATION_APPROVAL_REPLAY");
});

test("regeneration preserves prior draft history and invalidates approval", async () => {
  const created = await service.create({ ...base, idempotencyKey: "phase8-idem-regenerate", packageId: "package-phase8-regenerate" }, actor);
  const regenerated = await service.regenerate(created.requestId, actor);
  assert.equal(regenerated.state, "review_required");
  assert.equal(regenerated.packageRevision, 2);
  assert.equal(regenerated.draftHistory.length, 1);
  assert.notEqual(regenerated.contentHash, created.contentHash);
});

test("complete Notebook and unsafe sources are rejected", async () => {
  await assert.rejects(() => service.create({ ...base, idempotencyKey: "phase8-idem-notebook", sourceReferences: [{ kind: "notebook_excerpt", id: "notebook-complete" }] }, actor), (error: any) => error.code === "GENERATION_SOURCE_UNAVAILABLE");
  await assert.rejects(() => service.create({ ...base, idempotencyKey: "phase8-idem-unknown", unknownField: true }, actor), (error: any) => error.code === "GENERATION_UNKNOWN_FIELD");
});

test("Ollama mode reports provider unavailable without fabricated output", async () => {
  const result = await service.create({ ...base, idempotencyKey: "phase8-idem-ollama", packageId: "package-phase8-ollama", providerMode: "ollama" }, actor);
  assert.equal(result.state, "provider_unavailable");
  assert.equal(result.draft, null);
  assert.equal(result.provider.mode, "ollama");
});
