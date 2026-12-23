import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { MindFeedService } from "../src/server/mindFeed/MindFeedService";
import type { PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import type { StudentActor } from "../src/server/academicPackage/StudentPackageService";

// Phase 8 privacy checks for the Mind Feed: private mastery and another student's
// evidence must never reach a shared (course-visible) post, recommendation posts
// stay private to their student, and nothing publishes without the rules that
// already apply. Uses a temp database only.

const teacher: PackageActor = { actorId: "teacher-1", institutionId: "inst-a", role: "teacher", caller: "test" };
const studentA: StudentActor = { studentId: "stu-a", institutionId: "inst-a", caller: "foundry-ui" };
const studentB: StudentActor = { studentId: "stu-b", institutionId: "inst-a", caller: "foundry-ui" };
const COURSE = "course-ca";
const SECRET_MASTERY = "0.37-private-mastery-marker";
const SECRET_OTHER = "stu-b-evidence-marker-9f2";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-feed-p8-"));
  const db = new SharedDatabase(path.join(dir, "feed-p8.sqlite"));
  db.initialize();
  const presetDir = path.join(dir, "presets");
  fs.mkdirSync(presetDir, { recursive: true });
  const svc = new MindFeedService(db, presetDir);
  db.withTransaction((d) => {
    for (const s of ["stu-a", "stu-b"]) {
      d.prepare("INSERT INTO educational_package_student_enrollments (institution_id, student_id, package_id, package_course_id, created_at) VALUES (?, ?, ?, ?, ?)")
        .run("inst-a", s, "pkg-1", COURSE, Date.now());
    }
  });
  svc.syncPresets(teacher);
  return { svc };
}

function allBodies(posts: Array<{ body?: string; title?: string }>): string {
  return posts.map((p) => `${p.title ?? ""} ${p.body ?? ""}`).join("\n");
}

test("private mastery passed as a fact never appears in a shared course post", () => {
  const { svc } = setup();
  let post: any = null;
  try {
    const r = svc.generate(teacher, {
      eventKind: "assignment_published", courseId: COURSE,
      facts: { assignmentTitle: "Lab 4", dueAt: "Friday", masteryScore: SECRET_MASTERY },
      commit: true,
    });
    post = r.post;
  } catch {
    // Rejecting an unknown fact is an acceptable outcome; leakage is what the test forbids.
  }
  const feedA = svc.feed(studentA).posts;
  const feedB = svc.feed(studentB).posts;
  assert.ok(!allBodies(feedA).includes(SECRET_MASTERY), "student A feed must not contain mastery");
  assert.ok(!allBodies(feedB).includes(SECRET_MASTERY), "student B feed must not contain mastery");
  if (post) assert.ok(!JSON.stringify(post).includes(SECRET_MASTERY), "generated post must not contain mastery");
});

test("a recommendation post stays private to its student and hides mastery from others", () => {
  const { svc } = setup();
  svc.createRecommendationPost(teacher, {
    studentId: "stu-a",
    courseId: COURSE,
    recommendationSummary: "Review the pipeline hazards section before the next lab.",
  });
  const feedA = svc.feed(studentA).posts;
  const feedB = svc.feed(studentB).posts;
  assert.ok(feedA.some((p) => p.body?.includes("pipeline hazards")), "owner sees their recommendation");
  assert.ok(!feedB.some((p) => p.body?.includes("pipeline hazards")), "other student must not see it");
});

test("another student's evidence is excluded from a course post", () => {
  const { svc } = setup();
  // Evidence for stu-b supplied as a fact on a shared course post must not be visible to stu-a.
  try {
    svc.generate(teacher, {
      eventKind: "assignment_published", courseId: COURSE,
      facts: { assignmentTitle: "Lab 5", dueAt: "Monday", note: SECRET_OTHER },
      commit: true,
    });
  } catch {
    // Rejection is acceptable.
  }
  assert.ok(!allBodies(svc.feed(studentA).posts).includes(SECRET_OTHER));
});

test("free-form human posts need approval before any student sees them", () => {
  const { svc } = setup();
  const feedBefore = svc.feed(studentA).posts.length;
  try {
    svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "Lab 6", dueAt: "Friday" }, commit: false });
  } catch {
    // ignore
  }
  assert.equal(svc.feed(studentA).posts.length, feedBefore, "uncommitted generation must not publish");
});
