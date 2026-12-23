import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyFailure,
  isSimulationRow,
  mapFeedPosts,
  mapMastery,
  mapRecommendations,
  mapStudentCourses,
  mapLessonStructure,
  masteryStateLabel,
  presentAssignment,
  realRows,
  recommendationReason,
  resolveSelectedCourse,
} from "../src/services/studentHub/studentHubModel";
import { fetchStudentSource, loadStudentSnapshot } from "../src/services/studentHub/studentHubClient";

// ---- real-data mapping ----------------------------------------------------

test("maps real package courses with stable keys and revision", () => {
  const courses = mapStudentCourses({
    courses: [{ packageId: "pkg-1", packageCourseId: "c-7", courseId: "MATH-7", revision: 3, title: "Algebra II", description: "Linear systems" }],
  });
  assert.equal(courses.length, 1);
  assert.equal(courses[0].key, "pkg-1/c-7");
  assert.equal(courses[0].courseId, "MATH-7");
  assert.equal(courses[0].revision, 3);
  assert.equal(courses[0].title, "Algebra II");
  assert.equal(courses[0].description, "Linear systems");
});

// ---- missing-field behaviour ----------------------------------------------

test("missing fields stay null or fall back honestly, never invented", () => {
  const [course] = mapStudentCourses({ courses: [{ packageId: "p", packageCourseId: "c-1" }] });
  assert.equal(course.title, "c-1", "title falls back to the package course id, not a guess");
  assert.equal(course.description, null);
  assert.equal(course.revision, null);
  assert.equal(course.courseId, "c-1");
});

test("drops course rows that lack a package identity", () => {
  assert.equal(mapStudentCourses({ courses: [{ title: "No ids" }] }).length, 0);
});

test("mastery with no confidence or activity reports null, not zero", () => {
  const [m] = mapMastery({ mastery: [{ packageId: "p", objectiveId: "o", state: "in_progress", evidenceCount: 2 }] });
  assert.equal(m.confidencePercent, null);
  assert.equal(m.lastActivityAt, null);
  assert.equal(m.evidenceCount, 2);
});

test("unknown or absent mastery state is labelled, not guessed", () => {
  assert.equal(masteryStateLabel(undefined), "Not yet estimated");
  assert.equal(masteryStateLabel("custom_state"), "custom state");
});

// ---- no demo fallback / simulation exclusion ------------------------------

test("simulation rows are detected by both isDemo and is_demo flags", () => {
  assert.equal(isSimulationRow({ isDemo: true }), true);
  assert.equal(isSimulationRow({ is_demo: 1 }), true);
  assert.equal(isSimulationRow({ isDemo: false }), false);
  assert.equal(isSimulationRow(null), false);
});

test("a payload made only of simulation rows yields no courses and no demo data", () => {
  const demoOnly = { courses: [{ packageId: "p", packageCourseId: "demo", isDemo: true }] };
  assert.deepEqual(mapStudentCourses(demoOnly), []);
  assert.deepEqual(realRows([{ isDemo: true }, { isDemo: true }]), { rows: [], excluded: 2 });
});

test("feed drops simulation posts and posts without a real timestamp or author", () => {
  const { posts, dropped } = mapFeedPosts({
    posts: [
      { postId: "a", isDemo: true, publishedAt: "2026-12-01T00:00:00Z", authorDisplayName: "X" },
      { postId: "b", publishedAt: null, authorDisplayName: "Teacher" },
      { postId: "c", publishedAt: "2026-12-02T00:00:00Z", authorDisplayName: "Dr. Real", title: "Real", body: "Body", courseId: "c-1" },
    ],
  });
  assert.equal(dropped, 2);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].postId, "c");
});

// ---- sensitive-field visibility -------------------------------------------

test("course view model exposes no contact or identity fields", () => {
  const [course] = mapStudentCourses({
    courses: [{ packageId: "p", packageCourseId: "c", email: "a@b.c", studentId: "S-1", avatar: "x.png", courseId: "c" }],
  });
  const keys = Object.keys(course);
  for (const forbidden of ["email", "studentId", "avatar"]) {
    assert.equal(keys.includes(forbidden), false, `${forbidden} must not reach the course model`);
  }
});

// ---- course switching ------------------------------------------------------

test("course switching keeps a still-valid selection and falls back when it disappears", () => {
  const courses = mapStudentCourses({
    courses: [
      { packageId: "p", packageCourseId: "a", title: "A" },
      { packageId: "p", packageCourseId: "b", title: "B" },
    ],
  });
  assert.equal(resolveSelectedCourse(courses, "p/b")?.title, "B");
  assert.equal(resolveSelectedCourse(courses, "p/gone")?.title, "A", "stale selection falls back to first course");
  assert.equal(resolveSelectedCourse([], "p/a"), null);
});

// ---- mastery versus grade --------------------------------------------------

test("mastery is never an official grade", () => {
  const [m] = mapMastery({ mastery: [{ packageId: "p", objectiveId: "o", state: "mastered", confidence: 0.9, evidenceCount: 4 }] });
  assert.equal(m.isOfficialGrade, false);
  assert.equal(m.confidencePercent, 90);
});

// ---- recommendation actions and copy --------------------------------------

test("a recommendation without an identifier cannot be completed or dismissed", () => {
  const [rec] = mapRecommendations({
    recommendations: [{ type: "review_objective", packageId: "p", targetKind: "objective", targetId: "o", priority: 92, reasonCodes: ["REVIEW_DECAY"], evidenceRefs: ["e1", "e2"] }],
  });
  assert.equal(rec.canAct, false);
  assert.equal(rec.id, null);
  assert.equal(rec.priorityLabel, "High");
  assert.equal(rec.supportingEvidenceCount, 2);
  assert.equal(rec.typeLabel, "Review objective");
});

test("a recommendation with an identifier can be acted on and explains its reason in plain language", () => {
  const [rec] = mapRecommendations({
    recommendations: [{ recommendationId: "rec-1", type: "practice_objective", packageId: "p", targetKind: "objective", targetId: "o", priority: 70, reasonCodes: ["RECENT_INCORRECT"], updatedAt: "2026-12-20T10:00:00Z" }],
  });
  assert.equal(rec.canAct, true);
  assert.equal(rec.reason, "Your recent answers on this were incorrect.");
  assert.equal(rec.priorityLabel, "Medium");
  assert.equal(rec.updatedAt, "2026-12-20T10:00:00Z");
});

test("unrecognised reason codes fall back to a generic plain-language reason", () => {
  assert.equal(recommendationReason(["SOMETHING_NEW"]), "Suggested from your recent learning activity.");
});

// ---- assignment status presentation ---------------------------------------

test("submission is shown only from an explicit state, and overdue requires not-submitted", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  const past = Date.parse("2026-12-20T12:00:00Z");
  const future = Date.parse("2026-12-25T12:00:00Z");
  assert.equal(presentAssignment("not-submitted", past, now).overdue, true);
  assert.equal(presentAssignment("submitted", past, now).overdue, false);
  assert.equal(presentAssignment("not-submitted", future, now).overdue, false);
  assert.equal(presentAssignment("unavailable", past, now).submission, "Submission status unavailable");
  assert.equal(presentAssignment("not-submitted", null, now).dueLabel, "No due date provided");
});

// ---- failure classification and cross-student rejection -------------------

test("identity not configured is distinct from unauthorised", () => {
  assert.equal(classifyFailure(403, { code: "STUDENT_IDENTITY_NOT_CONFIGURED" }).state, "identity-not-configured");
  assert.equal(classifyFailure(401, {}).state, "unauthorized");
  assert.equal(classifyFailure(403, { code: "FORBIDDEN" }).state, "unauthorized");
  assert.equal(classifyFailure(0, null).state, "offline");
  assert.equal(classifyFailure(500, {}).state, "error");
});

test("a cross-student rejection is presented as unauthorised and carries no data", async () => {
  const fetchStub = (async () =>
    new Response(JSON.stringify({ ok: false, error: "Not permitted" }), { status: 403, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  const original = globalThis.fetch;
  globalThis.fetch = fetchStub;
  try {
    const result = await fetchStudentSource("/api/academic/student/mastery", mapMastery, (d) => d.length === 0);
    assert.equal(result.state, "unauthorized");
    assert.equal(result.data, null);
  } finally {
    globalThis.fetch = original;
  }
});

// ---- partial failure, stale responses, abort ------------------------------

test("partial API failure: one source fails while the others still load", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/mastery")) return new Response("boom", { status: 500 });
    if (url.includes("/courses")) {
      return new Response(JSON.stringify({ courses: [{ packageId: "p", packageCourseId: "c", title: "C" }] }), { status: 200 });
    }
    return new Response(JSON.stringify({ mastery: [], recommendations: [], posts: [] }), { status: 200 });
  }) as typeof fetch;
  try {
    const snap = await loadStudentSnapshot({ now: () => 1000 });
    assert.equal(snap.courses.state, "ok");
    assert.equal(snap.mastery.state, "error");
    assert.equal(snap.mastery.data, null, "failed source must not return partial data");
    assert.equal(snap.recommendations.state, "empty");
    assert.equal(snap.feed.state, "empty");
  } finally {
    globalThis.fetch = original;
  }
});

test("an aborted (stale) request is re-thrown so the caller can discard it", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;
  try {
    const controller = new AbortController();
    const pending = fetchStudentSource("/api/academic/student/courses", mapStudentCourses, (d) => d.length === 0, { signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, (err: unknown) => err instanceof DOMException && err.name === "AbortError");
  } finally {
    globalThis.fetch = original;
  }
});

test("an unreachable server is reported as offline, not as data", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  try {
    const result = await fetchStudentSource("/api/academic/student/courses", mapStudentCourses, (d) => d.length === 0);
    assert.equal(result.state, "offline");
    assert.equal(result.data, null);
  } finally {
    globalThis.fetch = original;
  }
});

// ---- exact Phase 3–5 response contracts (copied from the serialisers) -----
// Sources: StudentPackageService.listCourses / structure, LearningEvidenceService
// mastery / recommendations / timeline, MindFeedService.serializePost, and the
// denial envelope from server.ts studentActor.

test("contract: student courses envelope (StudentPackageService.listCourses)", () => {
  const body = { ok: true, studentId: "s", institutionId: "i", courses: [
    { packageId: "pkg", packageCourseId: "c-1", courseId: "MATH-1", revision: 2, title: "Algebra", description: null },
  ] };
  const [c] = mapStudentCourses(body);
  assert.deepEqual([c.key, c.courseId, c.revision, c.title, c.description], ["pkg/c-1", "MATH-1", 2, "Algebra", null]);
});

test("contract: mastery rows use the real field names and real state names", () => {
  const body = { ok: true, studentId: "s", institutionId: "i", mastery: [
    { packageId: "pkg", objectiveId: "obj-1", state: "review_needed", confidence: 0.4, evidenceCount: 3, score: 0.4,
      supportingEvidenceIds: [], lastActivityAt: "2026-12-20T10:00:00.000Z", reasonCodes: ["REVIEW_NEEDED"], packageRevision: 2, updatedAt: "2026-12-21T00:00:00.000Z" },
    { packageId: "pkg", objectiveId: "obj-2", state: "introduced", confidence: 0.1, evidenceCount: 1, score: 0.1,
      supportingEvidenceIds: [], lastActivityAt: null, reasonCodes: [], packageRevision: 2, updatedAt: "2026-12-21T00:00:00.000Z" },
  ] };
  const rows = mapMastery(body);
  assert.equal(rows[0].stateLabel, "Review needed");
  assert.equal(rows[1].stateLabel, "Introduced");
  assert.equal(rows[0].confidencePercent, 40);
  assert.equal(rows.every((r) => r.isOfficialGrade === false), true);
});

test("contract: recommendation rows expose recommendationId, so actions are available", () => {
  const body = { ok: true, studentId: "s", institutionId: "i", recommendations: [
    { recommendationId: "lrec_1", packageId: "pkg", packageRevision: 2, type: "review_prerequisite", targetKind: "objective",
      targetId: "obj-9", priority: 70, reasonCodes: ["REVIEW_DECAY"], evidenceRefs: ["ev1"], status: "active",
      createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-21T09:00:00.000Z" },
  ] };
  const [r] = mapRecommendations(body);
  assert.equal(r.id, "lrec_1");
  assert.equal(r.canAct, true);
  assert.equal(r.typeLabel, "Review prerequisite");
  assert.equal(r.updatedAt, "2026-12-21T09:00:00.000Z");
  assert.equal(r.supportingEvidenceCount, 1);
});

test("contract: lesson structure is read from package.lessons, never a top-level lessons key", () => {
  const body = {
    ok: true, studentId: "s", institutionId: "i", packageId: "pkg", currentRevision: 2,
    package: { revision: 2, title: "Pkg", description: null, courses: [], objectives: [],
      lessons: [
        { id: "les-1", courseId: "c-1", moduleId: "m-1", chapterId: null, title: "Solving systems", learningObjectives: ["obj-1"], prerequisiteLessonRefs: [] },
        { id: "les-2", courseId: "c-1", moduleId: "m-1", chapterId: null, title: "Graphing", learningObjectives: [], prerequisiteLessonRefs: ["les-1"] },
      ], components: [], resources: [] },
  };
  const s = mapLessonStructure(body);
  assert.equal(s.packageId, "pkg");
  assert.equal(s.currentRevision, 2);
  assert.deepEqual(s.lessons.map((l) => l.title), ["Solving systems", "Graphing"]);
  assert.deepEqual(s.lessons[1].prerequisiteLessonIds, ["les-1"]);
  assert.deepEqual(s.lessons[0].objectiveIds, ["obj-1"]);

  const wrongShape = mapLessonStructure({ ok: true, lessons: [{ id: "x", title: "Wrong place" }] });
  assert.equal(wrongShape.lessons.length, 0, "top-level lessons are not part of the contract");
});

test("contract: a lesson without a title falls back to its id, never invented text", () => {
  const s = mapLessonStructure({ package: { lessons: [{ id: "les-z", courseId: "c" }] } });
  assert.equal(s.lessons[0].title, "les-z");
});

test("contract: feed post keys from MindFeedService.serializePost map as published", () => {
  const body = { ok: true, enrolledCourseIds: ["c-1"], nextCursor: null, posts: [
    { postId: "p1", courseId: "c-1", sectionId: undefined, authorType: "slate_ai_teacher", authorId: "a",
      authorDisplayName: "Slate AI Teacher", roleLabel: "Slate AI Teacher", automationDisclosure: "Generated from verified course data",
      category: "announcement", title: "Hello", body: "World", media: null, sourceRefs: [], visibility: "course",
      personalized: false, publicationState: "published", publishedAt: "2026-12-21T08:00:00.000Z" },
  ] };
  const { posts, dropped } = mapFeedPosts(body);
  assert.equal(dropped, 0);
  assert.equal(posts[0].isSlateAi, true);
  assert.equal(posts[0].disclosure, "Generated from verified course data");
  assert.equal(posts[0].publishedAt, "2026-12-21T08:00:00.000Z");
});

test("contract: identity denial envelope maps to identity-not-configured, not to data", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({ ok: false, code: "STUDENT_IDENTITY_NOT_CONFIGURED", error: "No student identity is configured for this deployment." }), { status: 403, headers: { "Content-Type": "application/json" } })) as typeof fetch;
  try {
    const res = await fetchStudentSource("/api/academic/student/courses", mapStudentCourses, (d) => d.length === 0);
    assert.equal(res.state, "identity-not-configured");
    assert.equal(res.data, null);
  } finally {
    globalThis.fetch = original;
  }
});
