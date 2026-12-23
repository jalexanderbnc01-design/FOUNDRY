import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AcademicPackageService, type PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import { StudentPackageService, type StudentActor } from "../src/server/academicPackage/StudentPackageService";
import { SharedDatabase } from "../src/server/database/SharedDatabase";

const fixturePath = path.resolve(process.cwd(), "..", "FOUNDRY-NOTEBOOK", "src/lib/fixtures/computer-architecture-lesson-package-v2.json");
const admin: PackageActor = { actorId: "teacher-test", institutionId: "test-institution", role: "teacher", caller: "test" };
const adminOther: PackageActor = { actorId: "teacher-other", institutionId: "other-institution", role: "teacher", caller: "test" };
const studentA: StudentActor = { studentId: "student-a", institutionId: "test-institution", caller: "slate-ai" };
const studentB: StudentActor = { studentId: "student-b", institutionId: "test-institution", caller: "slate-ai" };
const studentOther: StudentActor = { studentId: "student-a", institutionId: "other-institution", caller: "slate-ai" };

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-student-pkg-"));
  const db = new SharedDatabase(path.join(dir, "student-test.sqlite"));
  db.initialize();
  return { academic: new AcademicPackageService(db), student: new StudentPackageService(db), db, dir };
}

function fixture(): any { return JSON.parse(fs.readFileSync(fixturePath, "utf8")); }
function cleanup(dir: string): void { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may retain SQLite handles briefly. */ } }

function applyFixture(academic: AcademicPackageService, actor: PackageActor, mutate?: (doc: any) => void): any {
  const doc = fixture();
  mutate?.(doc);
  const preview = academic.preview(doc, actor, "test");
  academic.approve(preview.operationId, actor, { packageId: doc.packageId, revision: doc.revision, hash: preview.hash });
  academic.apply(preview.operationId, actor);
  return doc;
}

function enroll(db: SharedDatabase, actor: StudentActor, packageId: string, courseIds: string[]): void {
  db.withTransaction((raw) => {
    const stmt = raw.prepare("INSERT OR IGNORE INTO educational_package_student_enrollments (institution_id, student_id, package_id, package_course_id, created_at) VALUES (?, ?, ?, ?, ?)");
    for (const courseId of courseIds) stmt.run(actor.institutionId, actor.studentId, packageId, courseId, Date.now());
  });
}

const COURSE_ID = "course-computer-architecture";

test("student sees only applied packages they are enrolled in, with current revision", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = applyFixture(academic, admin);
    enroll(db, studentA, doc.packageId, [COURSE_ID]);

    const listed = student.listPackages(studentA);
    assert.equal(listed.ok, true);
    assert.equal(listed.packages.length, 1);
    assert.equal(listed.packages[0].packageId, doc.packageId);
    assert.equal(listed.packages[0].currentRevision, doc.revision);
    assert.deepEqual(listed.packages[0].courses.map((c: any) => c.courseId), [COURSE_ID]);

    const courses = student.listCourses(studentA);
    assert.equal(courses.courses.length, 1);
    assert.equal(courses.courses[0].packageId, doc.packageId);
    assert.equal(courses.courses[0].packageCourseId, COURSE_ID);
    assert.equal(courses.courses[0].revision, doc.revision);

    const structure = student.structure(studentA, doc.packageId);
    assert.equal(structure.currentRevision, doc.revision);
    assert.equal(structure.package.packageId, doc.packageId);
    assert.ok(structure.package.courses.length >= 1);
    assert.ok(structure.package.lessons.length > 0);
    assert.ok(structure.package.objectives.length > 0);
    assert.ok(structure.package.components.length > 0);
    assert.ok(structure.package.resources.length > 0);
  } finally { cleanup(dir); }
});

test("awaiting-approval and rejected packages are invisible to students", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = fixture();
    const preview = academic.preview(doc, admin, "test");
    enroll(db, studentA, doc.packageId, [COURSE_ID]);
    // Enrollment exists but package is only awaiting approval — must not leak.
    assert.equal(student.listPackages(studentA).packages.length, 0);
    assert.equal(student.listCourses(studentA).courses.length, 0);
    assert.throws(() => student.structure(studentA, doc.packageId), /not available|not currently applied/);

    academic.reject(preview.operationId, admin, "no");
    assert.equal(student.listPackages(studentA).packages.length, 0);
  } finally { cleanup(dir); }
});

test("tenant isolation: other institution's packages and students are unreachable", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = applyFixture(academic, admin);
    enroll(db, studentA, doc.packageId, [COURSE_ID]);

    // Same student id, different institution → nothing.
    assert.equal(student.listPackages(studentOther).packages.length, 0);
    assert.throws(() => student.structure(studentOther, doc.packageId), /not available|not currently applied/);

    // Same institution, different student without enrollment → nothing.
    assert.equal(student.listPackages(studentB).packages.length, 0);
    assert.throws(() => student.structure(studentB, doc.packageId), /not available|not currently applied/);

    // A package that exists only in the other institution is invisible too.
    applyFixture(academic, adminOther);
    assert.equal(student.listPackages(studentA).packages.length, 1);
    assert.equal(student.listPackages(studentA).packages[0].packageId, doc.packageId);
  } finally { cleanup(dir); }
});

test("enrollment isolation: only enrolled package courses are visible", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = applyFixture(academic, admin);

    // Enroll in a course id that is not mapped → nothing visible.
    enroll(db, studentA, doc.packageId, ["course-not-enrolled"]);
    assert.equal(student.listCourses(studentA).courses.length, 0);
    assert.throws(() => student.structure(studentA, doc.packageId), /not available/);

    // Enroll in the real course → visible; a second student stays empty.
    enroll(db, studentB, doc.packageId, [COURSE_ID]);
    assert.equal(student.listCourses(studentB).courses.length, 1);
    assert.equal(student.listCourses(studentA).courses.length, 0);
  } finally { cleanup(dir); }
});

test("courseId filter: unenrolled course is forbidden, enrolled course returns scoped structure", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = applyFixture(academic, admin);
    enroll(db, studentA, doc.packageId, [COURSE_ID]);

    assert.throws(() => student.structure(studentA, doc.packageId, "course-not-enrolled"), /not enrolled|forbidden|not available/i);
    const scoped = student.structure(studentA, doc.packageId, COURSE_ID);
    assert.deepEqual(scoped.package.courses.map((c: any) => c.id), [COURSE_ID]);
    assert.ok(scoped.package.lessons.every((l: any) => l.courseId === COURSE_ID));
    // No courseId → all enrolled courses (here: the single mapped course).
    const all = student.structure(studentA, doc.packageId);
    assert.deepEqual(all.package.courses.map((c: any) => c.id), [COURSE_ID]);
  } finally { cleanup(dir); }
});

test("revision updates and rollback: students always see only the current applied revision", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = applyFixture(academic, admin);
    enroll(db, studentA, doc.packageId, [COURSE_ID]);

    const rev2 = structuredClone(doc);
    rev2.revision = doc.revision + 1;
    rev2.title = `${doc.title} (revision ${rev2.revision})`;
    rev2.lessons.forEach((lesson: any) => { lesson.packageRevision = rev2.revision; });
    rev2.resources.forEach((resource: any) => { resource.packageRevision = rev2.revision; });
    const p2 = academic.preview(rev2, admin, "test");
    academic.approve(p2.operationId, admin, { packageId: rev2.packageId, revision: rev2.revision, hash: p2.hash });
    academic.apply(p2.operationId, admin);

    let structure = student.structure(studentA, doc.packageId);
    assert.equal(structure.currentRevision, rev2.revision);
    assert.equal(structure.package.revision, rev2.revision);
    assert.equal(structure.package.title, rev2.title);

    academic.rollback(doc.packageId, doc.revision, rev2.revision, admin, "restore");
    structure = student.structure(studentA, doc.packageId);
    assert.equal(structure.currentRevision, doc.revision);
    assert.equal(structure.package.title, doc.title);
    // Historical revision content is never served: lessons all carry the active revision stamp.
    assert.ok(structure.package.lessons.every((l: any) => l.packageRevision === doc.revision));
  } finally { cleanup(dir); }
});

test("structure filters entities to visible lessons only", () => {
  const { academic, student, db, dir } = setup();
  try {
    const doc = fixture();
    applyFixture(academic, admin);
    enroll(db, studentA, doc.packageId, [COURSE_ID]);
    const structure = student.structure(studentA, doc.packageId);
    const lessonIds = new Set(structure.package.lessons.map((l: any) => l.id));
    const objectiveIds = new Set(structure.package.lessons.flatMap((l: any) => l.learningObjectives || []));
    const componentIds = new Set(structure.package.lessons.flatMap((l: any) => l.componentRefs || []));
    const resourceIds = new Set(structure.package.lessons.flatMap((l: any) => l.resourceRefs || []));
    assert.ok(structure.package.objectives.every((o: any) => objectiveIds.has(o.id)));
    assert.ok(structure.package.components.every((c: any) => componentIds.has(c.id)));
    assert.ok(structure.package.resources.every((r: any) => resourceIds.has(r.id)));
    assert.ok(structure.package.lessons.every((l: any) => lessonIds.has(l.id)));
  } finally { cleanup(dir); }
});
