import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AcademicPackageService, type PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import { SharedDatabase } from "../src/server/database/SharedDatabase";

const fixturePath = path.resolve(process.cwd(), "..", "FOUNDRY-NOTEBOOK", "src/lib/fixtures/computer-architecture-lesson-package-v2.json");
const actor: PackageActor = { actorId: "teacher-test", institutionId: "test-institution", role: "teacher", caller: "test" };

function setup(): { service: AcademicPackageService; db: SharedDatabase; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-package-"));
  const db = new SharedDatabase(path.join(dir, "package-test.sqlite"));
  db.initialize();
  return { service: new AcademicPackageService(db), db, dir };
}

function fixture(): any { return JSON.parse(fs.readFileSync(fixturePath, "utf8")); }
function cleanup(dir: string): void { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may retain SQLite handles briefly. */ } }

test("package lifecycle previews without entities, applies atomically, exports exactly, and rolls back", () => {
  const { service, db, dir } = setup();
  try {
    const pkg = fixture();
    const preview = service.preview(pkg, actor, "test");
    assert.equal(preview.state, "awaiting_approval");
    assert.equal(service.query(pkg.packageId, actor).currentRevision, null);
    assert.equal(service.preview(pkg, actor, "test").idempotent, true);
    const approved = service.approve(preview.operationId, actor, { packageId: pkg.packageId, revision: 1, hash: preview.hash });
    assert.equal(approved.state, "approved");
    assert.equal(service.apply(preview.operationId, actor).state, "applied");
    assert.deepEqual(service.export(pkg.packageId, 1, actor), pkg);
    assert.equal(service.apply(preview.operationId, actor).idempotent, true);

    const rev2 = structuredClone(pkg);
    rev2.revision = 2;
    rev2.title = "Computer Architecture Revision 2";
    rev2.lessons.forEach((lesson: any) => { lesson.packageRevision = 2; });
    rev2.resources.forEach((resource: any) => { resource.packageRevision = 2; });
    const p2 = service.preview(rev2, actor, "test");
    service.approve(p2.operationId, actor, { packageId: rev2.packageId, revision: rev2.revision, hash: p2.hash });
    service.apply(p2.operationId, actor);
    assert.equal(service.query(pkg.packageId, actor).currentRevision, 2);
    assert.equal(service.rollback(pkg.packageId, 1, 2, actor, "restore prior approved revision").currentRevision, 1);
    assert.equal(service.query(pkg.packageId, actor).history.length, 2);
  } finally { cleanup(dir); }
});

test("same revision with a different canonical hash conflicts and lower revisions are rejected", () => {
  const { service, dir } = setup();
  try {
    const pkg = fixture();
    const first = service.preview(pkg, actor, "test");
    service.approve(first.operationId, actor, { packageId: pkg.packageId, revision: pkg.revision, hash: first.hash }); service.apply(first.operationId, actor);
    const changed = structuredClone(pkg); changed.title = "different hash";
    assert.throws(() => service.preview(changed, actor, "test"), /different hash|Lower revisions/);
    const lower = structuredClone(pkg); lower.revision = 0;
    assert.throws(() => service.preview(lower, actor, "test"), /valid schema v2/);
  } finally { cleanup(dir); }
});

test("approval requires exact preview binding and query exposes lifecycle status", () => {
  const { service, dir } = setup();
  try {
    const pkg = fixture();
    const preview = service.preview(pkg, actor, "test");
    assert.throws(() => service.approve(preview.operationId, actor, { packageId: pkg.packageId, revision: 1, hash: "wrong" }), /exact preview/);
    const query = service.query(pkg.packageId, actor);
    assert.equal(query.importOperation.operationId, preview.operationId);
    assert.equal(query.importOperation.state, "awaiting_approval");
    assert.equal(query.validation.contract, "v2");
  } finally { cleanup(dir); }
});

test("every apply failure stage leaves the previous revision current and no orphan revision", () => {
  const stages = ["revision_insertion", "course_insertion", "module_insertion", "chapter_insertion", "lesson_insertion", "objective_insertion", "component_insertion", "resource_insertion", "prerequisite_insertion", "course_mapping", "current_revision_update", "audit_write"];
  for (const stage of stages) {
    const { service, db, dir } = setup();
    try {
      const pkg = fixture();
      const p = service.preview(pkg, actor, "test"); service.approve(p.operationId, actor, { packageId: pkg.packageId, revision: pkg.revision, hash: p.hash });
      assert.throws(() => service.apply(p.operationId, actor, stage), /failed and was rolled back/);
      assert.equal(service.query(pkg.packageId, actor).currentRevision, null);
      const counts = db.withTransaction((raw) => raw.prepare("SELECT COUNT(*) AS c FROM educational_package_revisions").get() as any);
      assert.equal(Number(counts.c), 0, stage);
      assert.equal(service.status(p.operationId, actor).state, "failed");
    } finally { cleanup(dir); }
  }
});

test("rollback failure preserves current revision and history", () => {
  const { service, dir } = setup();
  try {
    const p1doc = fixture(); const p1 = service.preview(p1doc, actor, "test"); service.approve(p1.operationId, actor, { packageId: p1doc.packageId, revision: p1doc.revision, hash: p1.hash }); service.apply(p1.operationId, actor);
    const p2doc = fixture(); p2doc.revision = 2; p2doc.lessons.forEach((lesson: any) => { lesson.packageRevision = 2; }); p2doc.resources.forEach((resource: any) => { resource.packageRevision = 2; }); const p2 = service.preview(p2doc, actor, "test"); service.approve(p2.operationId, actor, { packageId: p2doc.packageId, revision: p2doc.revision, hash: p2.hash }); service.apply(p2.operationId, actor);
    assert.throws(() => service.rollback(p2doc.packageId, 1, 2, actor, "test rollback", "rollback_current_revision_update"), /Rollback failed/);
    assert.equal(service.query(p2doc.packageId, actor).currentRevision, 2);
    assert.equal(service.query(p2doc.packageId, actor).history.length, 2);
  } finally { cleanup(dir); }
});

