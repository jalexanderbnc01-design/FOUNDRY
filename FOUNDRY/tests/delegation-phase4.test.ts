import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AcademicPackageService, type PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import { DelegationService } from "../src/server/delegation/DelegationService";
import { SharedDatabase } from "../src/server/database/SharedDatabase";

const fixturePath = path.resolve(process.cwd(), "..", "FOUNDRY-NOTEBOOK", "src/lib/fixtures/computer-architecture-lesson-package-v2.json");
const actor: PackageActor = { actorId: "teacher-delegation-test", institutionId: "delegation-test", role: "teacher", caller: "test" };
const otherTenant: PackageActor = { ...actor, institutionId: "other-tenant" };
function setup() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-delegation-")); const db = new SharedDatabase(path.join(dir, "delegation.sqlite")); db.initialize(); return { dir, db, packages: new AcademicPackageService(db), delegations: new DelegationService(db) }; }
function cleanup(dir: string) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
function fixture() { return JSON.parse(fs.readFileSync(fixturePath, "utf8")); }
function applied(packages: AcademicPackageService, pkg: any, identity = actor) { const preview = packages.preview(pkg, identity, "test"); packages.approve(preview.operationId, identity, { packageId: pkg.packageId, revision: pkg.revision, hash: preview.hash }); packages.apply(preview.operationId, identity); }
function createInput(pkg: any) { const lesson = pkg.lessons[0]; return { idempotencyKey: "same-request", packageId: pkg.packageId, packageRevision: pkg.revision, requestingApplication: "foundry-class", sourceAgent: "class-agent", targetAgent: "notebook-agent", requestedCapability: "education.reference.read", context: { courseId: lesson.courseId, moduleId: lesson.moduleId, chapterId: lesson.chapterId, lessonId: lesson.id }, inputReferences: [`lesson:${lesson.id}`], expectedOutputType: "generated-reference" }; }

test("delegation lifecycle, receipt verification, rendering confirmation, and replay rejection", () => {
  const { dir, db, packages, delegations } = setup();
  try {
    const pkg = fixture(); applied(packages, pkg);
    const input = createInput(pkg); const created = delegations.create(input, actor); assert.equal(created.status, "authorized"); assert.equal(delegations.create(input, actor).idempotent, true);
    assert.throws(() => delegations.confirmRendering(created.delegationId, { rendererIdentity: "foundry-class", renderSurface: "class-lesson", outputReference: "out:1", outputHash: "a".repeat(64) }, actor), /before execution/);
    const completed = delegations.complete(created.delegationId, { outputReference: "out:1", outputHash: "a".repeat(64) }, actor); assert.equal(completed.status, "completed"); assert.equal(completed.renderingStatus, "pending");
    const confirmation = delegations.confirmRendering(created.delegationId, { rendererIdentity: "foundry-class", renderSurface: "class-lesson", outputReference: "out:1", outputHash: "a".repeat(64) }, actor); assert.equal(confirmation.renderingResult, "rendered");
    assert.throws(() => delegations.confirmRendering(created.delegationId, { rendererIdentity: "foundry-class", renderSurface: "class-lesson", outputReference: "out:1", outputHash: "a".repeat(64) }, actor), /already recorded|replay/);
    assert.throws(() => delegations.complete(created.delegationId, { outputReference: "out:2", outputHash: "b".repeat(64) }, actor), /active/);
    const receipt = delegations.status(created.delegationId, actor).executionReceipt; assert.equal(receipt.packageRevision, 1); assert.equal(receipt.outputReferenceHashes[0], "a".repeat(64));
    const audit = db.withTransaction((raw) => raw.prepare("SELECT event_type FROM educational_delegation_audit_events WHERE delegation_id = ? ORDER BY created_at").all(created.delegationId) as any[]).map((row) => row.event_type); assert.deepEqual(audit, ["delegation_authorized", "execution_completed", "rendering_confirmed"]);
  } finally { cleanup(dir); }
});

test("tenant isolation, permission narrowing, depth, cancellation, and revision staleness", () => {
  const { dir, packages, delegations } = setup();
  try {
    const pkg = fixture(); applied(packages, pkg); assert.throws(() => delegations.create(createInput(pkg), otherTenant), /revision/);
    const parent = delegations.create({ ...createInput(pkg), idempotencyKey: "parent", requestedCapability: "education.reference.read" }, actor);
    assert.throws(() => delegations.create({ ...createInput(pkg), idempotencyKey: "child", parentDelegationId: parent.delegationId, requestedCapability: "education.lesson.render" }, actor), /permission/);
    assert.equal(delegations.cancel(parent.delegationId, actor).status, "cancelled"); assert.throws(() => delegations.complete(parent.delegationId, { outputReference: "out", outputHash: "c".repeat(64) }, actor), /active/);
    const rendered = delegations.create({ ...createInput(pkg), idempotencyKey: "rendered" }, actor); delegations.complete(rendered.delegationId, { outputReference: "out:rendered", outputHash: "d".repeat(64) }, actor); delegations.confirmRendering(rendered.delegationId, { rendererIdentity: "foundry-class", renderSurface: "class-lesson", outputReference: "out:rendered", outputHash: "d".repeat(64) }, actor);
    const rev2 = structuredClone(pkg); rev2.revision = 2; rev2.lessons.forEach((lesson: any) => lesson.packageRevision = 2); rev2.resources.forEach((resource: any) => resource.packageRevision = 2); applied(packages, rev2);
    assert.equal(delegations.status(rendered.delegationId, actor).renderingStatus, "stale");
    assert.throws(() => delegations.create({ ...createInput(rev2), packageRevision: 1, idempotencyKey: "bad-revision" }, actor), /revision/);
  } finally { cleanup(dir); }
});

test("untrusted renderer, forged output hash, and blocked placeholder are rejected", () => {
  const { dir, packages, delegations } = setup();
  try {
    const pkg = fixture(); applied(packages, pkg); const created = delegations.create({ ...createInput(pkg), idempotencyKey: "security" }, actor);
    assert.throws(() => delegations.complete(created.delegationId, { outputReference: "out", outputHash: "not-a-hash" }, actor), /hash/);
    delegations.complete(created.delegationId, { outputReference: "out:good", outputHash: "e".repeat(64) }, actor);
    assert.throws(() => delegations.confirmRendering(created.delegationId, { rendererIdentity: "student-script", renderSurface: "class-lesson", outputReference: "out:good", outputHash: "e".repeat(64) }, actor), /trusted/);
    assert.throws(() => delegations.confirmRendering(created.delegationId, { rendererIdentity: "foundry-class", renderSurface: "class-lesson", outputReference: "fallback-placeholder", outputHash: "e".repeat(64) }, actor), /placeholder/);
  } finally { cleanup(dir); }
});
