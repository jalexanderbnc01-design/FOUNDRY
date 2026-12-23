import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import { SharedDatabase } from "../src/server/database/SharedDatabase";
import { MindFeedService } from "../src/server/mindFeed/MindFeedService";
import { validateMindFeedPostDraft, SLATE_AI_TEACHER_IDENTITY } from "../src/server/mindFeed/mindFeedContract";
import { generateSlateAiPost, SlateAiTemplateError } from "../src/server/mindFeed/slateAiTeacher";
import { validatePresetEntry, selectPreset, resolvePresetPath, readImageDimensions } from "../src/server/mindFeed/presetMedia";
import type { PackageActor } from "../src/server/academicPackage/AcademicPackageService";
import type { StudentActor } from "../src/server/academicPackage/StudentPackageService";

// ------------------------------------------------------------------ helpers

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** Minimal valid RGB PNG of the given size (solid color). */
function makePng(width: number, height: number, rgb: [number, number, number] = [40, 90, 160]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      raw[row + 1 + x * 3] = rgb[0]; raw[row + 2 + x * 3] = rgb[1]; raw[row + 3 + x * 3] = rgb[2];
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const teacher: PackageActor = { actorId: "teacher-1", institutionId: "inst-a", role: "teacher", caller: "test" };
const adminB: PackageActor = { actorId: "admin-2", institutionId: "inst-b", role: "institution_admin", caller: "test" };
const studentA: StudentActor = { studentId: "stu-a", institutionId: "inst-a", caller: "foundry-ui" };
const studentB: StudentActor = { studentId: "stu-b", institutionId: "inst-a", caller: "foundry-ui" };
const studentOther: StudentActor = { studentId: "stu-a", institutionId: "inst-b", caller: "foundry-ui" };
const COURSE = "course-ca";

function setup(withPresets = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-feed-"));
  const db = new SharedDatabase(path.join(dir, "feed-test.sqlite"));
  db.initialize();
  const presetDir = path.join(dir, "presets");
  fs.mkdirSync(presetDir, { recursive: true });
  const svc = new MindFeedService(db, presetDir);
  // Enroll students in COURSE under inst-a.
  db.withTransaction((d) => {
    for (const s of ["stu-a", "stu-b"]) {
      d.prepare("INSERT INTO educational_package_student_enrollments (institution_id, student_id, package_id, package_course_id, created_at) VALUES (?, ?, ?, ?, ?)")
        .run("inst-a", s, "pkg-1", COURSE, Date.now());
    }
  });
  if (withPresets) seedPresets(presetDir);
  svc.syncPresets(teacher);
  return { dir, db, svc, presetDir };
}

function sha(buf: Buffer) { return crypto.createHash("sha256").update(buf).digest("hex"); }

function seedPresets(dir: string) {
  const png = makePng(64, 36);
  fs.writeFileSync(path.join(dir, "assignment.png"), png);
  const png2 = makePng(64, 36, [120, 60, 160]);
  fs.writeFileSync(path.join(dir, "generic.png"), png2);
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ presets: [
    {
      presetId: "preset-assignment", file: "assignment.png", category: "assignment_reminder",
      altText: "Checklist and project materials on a desk", mimeType: "image/png", sha256: sha(png),
      width: 64, height: 36, allowedCategories: ["assignment_reminder", "deadline"],
    },
    {
      presetId: "preset-generic", file: "generic.png", category: "general_class_update",
      altText: "Neutral study workspace", mimeType: "image/png", sha256: sha(png2),
      width: 64, height: 36,
    },
  ] }));
}

function draft(over: Record<string, unknown> = {}) {
  return {
    courseId: COURSE,
    authorType: "human_teacher",
    authorId: "teacher-1",
    authorDisplayName: "Prof. Rivera",
    category: "general_class_update",
    title: "Office hours",
    body: "Office hours move to Friday this week.",
    ...over,
  };
}

function code(fn: () => unknown): string {
  try { fn(); } catch (e: any) { return e?.code || String(e); }
  return "NO_ERROR";
}

// ------------------------------------------------------------------ contract

test("contract accepts a valid draft and rejects unknown fields", () => {
  const ok = validateMindFeedPostDraft(draft());
  assert.equal(ok.ok, true);
  const bad = validateMindFeedPostDraft(draft({ hackerField: 1 }));
  assert.equal(bad.ok, false);
  if (bad.ok === false) assert.ok(bad.errors.some((e) => e.includes("unknown field")));
});

test("contract rejects unsafe strings, bad enums and missing disclosure", () => {
  assert.equal(validateMindFeedPostDraft(draft({ title: "x".repeat(500) })).ok, false);
  assert.equal(validateMindFeedPostDraft(draft({ category: "not_a_category" })).ok, false);
  assert.equal(validateMindFeedPostDraft(draft({ authorType: "slate_ai_teacher" })).ok, false); // no disclosure
  assert.equal(validateMindFeedPostDraft(draft({ visibility: "student" })).ok, false); // no target
  assert.equal(validateMindFeedPostDraft(draft({ authorType: "robot" })).ok, false);
});

// ------------------------------------------------------------------ presets

test("preset validation: traversal, SVG, bad hash, mime mismatch, missing alt", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-presets-"));
  const png = makePng(32, 32);
  fs.writeFileSync(path.join(dir, "ok.png"), png);
  fs.writeFileSync(path.join(dir, "evil.svg"), "<svg onload='x()'></svg>");
  const base = { presetId: "p1", file: "ok.png", category: "study_tip", altText: "alt", mimeType: "image/png", sha256: sha(png) };
  assert.equal(validatePresetEntry(dir, base).ok, true);
  assert.equal(validatePresetEntry(dir, { ...base, file: "../outside.png" }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, file: "C:/abs.png" }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, file: "evil.svg", mimeType: "image/svg+xml", sha256: sha(fs.readFileSync(path.join(dir, "evil.svg"))) }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, sha256: "0".repeat(64) }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, mimeType: "image/jpeg" }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, altText: "" }).ok, false);
  assert.equal(validatePresetEntry(dir, { ...base, extra: true }).ok, false);
  assert.throws(() => resolvePresetPath(dir, "a/../../b.png"));
});

test("preset dimensions are read from file signature, not manifest claims", () => {
  const png = makePng(48, 27);
  const dims = readImageDimensions(png, "image/png");
  assert.deepEqual(dims, { width: 48, height: 27 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-presets-"));
  fs.writeFileSync(path.join(dir, "x.png"), png);
  const bad = validatePresetEntry(dir, { presetId: "p", file: "x.png", category: "study_tip", altText: "a", mimeType: "image/png", sha256: sha(png), width: 999, height: 999 });
  assert.equal(bad.ok, false);
});

test("deterministic preset selection: category, course-specific, fallback, none", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-presets-"));
  const a = makePng(32, 32); const b = makePng(32, 32, [1, 2, 3]); const c = makePng(32, 32, [9, 9, 9]);
  fs.writeFileSync(path.join(dir, "a.png"), a); fs.writeFileSync(path.join(dir, "b.png"), b); fs.writeFileSync(path.join(dir, "c.png"), c);
  const mk = (id: string, file: string, buf: Buffer, cats: string[], courseId?: string) => ({
    presetId: id, file, category: cats[0], altText: id, mimeType: "image/png" as const, sha256: sha(buf), allowedCategories: cats, courseId,
  });
  const results = [mk("z-generic", "c.png", c, ["study_tip"]), mk("a-course", "a.png", a, ["study_tip"], "course-1"), mk("m-generic", "b.png", b, ["study_tip"])]
    .map((e) => validatePresetEntry(dir, e)).filter((r) => r.ok).map((r) => r.record!);
  assert.equal(selectPreset(results, { category: "study_tip", courseId: "course-1" })?.presetId, "a-course");
  // No course-specific match -> generic fallback picks lowest presetId.
  assert.equal(selectPreset(results, { category: "study_tip", courseId: "course-2" })?.presetId, "m-generic");
  assert.equal(selectPreset(results, { category: "study_tip" })?.presetId, "m-generic");
  assert.equal(selectPreset(results, { category: "deadline" }), null);
  // Same input -> same preset every time.
  assert.equal(selectPreset(results, { category: "study_tip", courseId: "course-1" })?.presetId, "a-course");
});

// ------------------------------------------------------------------ service

test("empty feed is honest: no posts, no fixtures", () => {
  const { svc } = setup(false);
  const res = svc.feed(studentA);
  assert.equal(res.posts.length, 0);
  assert.equal(res.nextCursor, null);
});

test("drafts are invisible; publish makes post visible to enrolled students only", () => {
  const { svc } = setup(false);
  const created = svc.createPost(teacher, draft());
  assert.equal(created.post.publicationState, "draft");
  assert.equal(svc.feed(studentA).posts.length, 0);
  svc.transition(teacher, created.post.postId, "publish");
  const feed = svc.feed(studentA);
  assert.equal(feed.posts.length, 1);
  assert.equal(feed.posts[0].authorDisplayName, "Prof. Rivera");
  // stu-b is enrolled too; inst-b student is not.
  assert.equal(svc.feed(studentB).posts.length, 1);
  assert.equal(svc.feed(studentOther).posts.length, 0);
  // Unenrolled course post invisible even to enrolled student.
  svc.createPost(teacher, draft({ courseId: "course-other", title: "Other", body: "b" }), { publish: true });
  assert.equal(svc.feed(studentA).posts.length, 1);
});

test("publication lifecycle: awaiting_approval hidden until approve; reject path", () => {
  const { svc } = setup(false);
  const p = svc.createPost(teacher, draft({ title: "Pending" }));
  svc.transition(teacher, p.post.postId, "publish"); // publish draft directly
  const q = svc.createPost(teacher, draft({ title: "Needs approval" }));
  // Move draft -> awaiting via generate approval path instead: simulate by direct transition? Use generate.
  const gen = svc.generate(teacher, { eventKind: "course_week_preview", courseId: COURSE, facts: { weekLabel: "Week 3" }, commit: true });
  assert.equal(gen.post?.publicationState, "awaiting_approval");
  assert.equal(svc.feed(studentA).posts.some((x) => x.postId === gen.post?.postId), false);
  svc.transition(teacher, gen.post!.postId, "approve");
  assert.equal(svc.feed(studentA).posts.some((x) => x.postId === gen.post?.postId), true);
  // reject only from awaiting_approval
  const r = svc.generate(teacher, { eventKind: "course_week_preview", courseId: COURSE, facts: { weekLabel: "Week 4" }, commit: true });
  assert.equal(code(() => svc.transition(teacher, p.post.postId, "reject")), "FEED_STATE_INVALID");
  svc.transition(teacher, r.post!.postId, "reject");
  assert.equal(svc.feed(studentA).posts.some((x) => x.postId === r.post!.postId), false);
});

test("edit creates a revision snapshot and bumps revision", () => {
  const { svc, db } = setup(false);
  const p = svc.createPost(teacher, draft(), { publish: true });
  const upd = svc.updatePost(teacher, p.post.postId, draft({ title: "Office hours v2", body: "Now Thursday." }));
  assert.equal(upd.post.revision, 2);
  const revs = db.withTransaction((d) => d.prepare("SELECT * FROM mind_feed_post_revisions WHERE post_id = ?").all(p.post.postId)) as any[];
  assert.equal(revs.length, 1);
  assert.equal(revs[0].revision, 1);
  assert.ok(JSON.parse(revs[0].snapshot_json).title === "Office hours");
  // Feed still shows the updated published post.
  assert.equal(svc.feed(studentA).posts[0].title, "Office hours v2");
});

test("scheduling and expiration states gate visibility", () => {
  const { svc, db } = setup(false);
  const future = new Date(Date.now() + 3600_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  const s = svc.createPost(teacher, draft({ title: "Scheduled", scheduledAt: future }), { publish: false });
  svc.transition(teacher, s.post.postId, "schedule");
  assert.equal(svc.feed(studentA).posts.length, 0);
  // Force its schedule into the past; next read materializes it.
  db.withTransaction((d) => d.prepare("UPDATE mind_feed_posts SET scheduled_at = ? WHERE post_id = ?").run(past, s.post.postId));
  assert.equal(svc.feed(studentA).posts.some((p) => p.postId === s.post.postId), true);
  // Expired post disappears and state flips.
  const e = svc.createPost(teacher, draft({ title: "Expired", expiresAt: past }), { publish: true });
  assert.equal(svc.feed(studentA).posts.some((p) => p.postId === e.post.postId), false);
  const state = db.withTransaction((d) => (d.prepare("SELECT publication_state FROM mind_feed_posts WHERE post_id = ?").get(e.post.postId) as any).publication_state);
  assert.equal(state, "expired");
});

test("reactions, bookmarks, comments persist real per-student records", () => {
  const { svc } = setup(false);
  const p = svc.createPost(teacher, draft(), { publish: true });
  const id = p.post.postId;
  svc.setReaction(studentA, id, "like", true);
  svc.setBookmark(studentA, id, true);
  svc.addComment(studentA, id, { body: "See you there" });
  svc.setReaction(studentB, id, "like", true);
  const mine = svc.feed(studentA).posts.find((x) => x.postId === id)!;
  assert.equal(mine.interactions.reactions.like, 2);
  assert.equal(mine.interactions.liked, true);
  assert.equal(mine.interactions.bookmarked, true);
  assert.equal(mine.comments.length, 1);
  assert.equal(mine.comments[0].author, "stu-a");
  const bView = svc.feed(studentB).posts.find((x) => x.postId === id)!;
  assert.equal(bView.interactions.liked, true);
  assert.equal(bView.interactions.bookmarked, false); // per-student state
  // Unlike removes exactly one count.
  svc.setReaction(studentA, id, "like", false);
  assert.equal(svc.feed(studentB).posts.find((x) => x.postId === id)!.interactions.reactions.like, 1);
  // Invalid reaction rejected.
  assert.equal(code(() => svc.setReaction(studentA, id, "wow", true)), "FEED_INPUT_INVALID");
});

test("interaction settings are enforced (recommendation posts disable reactions/comments)", () => {
  const { svc } = setup(false);
  const rec = svc.createRecommendationPost(teacher, { studentId: "stu-a", courseId: COURSE, recommendationSummary: "Review objective obj-1 this week." });
  assert.equal(rec.post?.publicationState, "published");
  const id = rec.post!.postId;
  assert.equal(code(() => svc.setReaction(studentA, id, "like", true)), "FEED_INTERACTION_DISABLED");
  assert.equal(code(() => svc.addComment(studentA, id, { body: "hi" })), "FEED_INTERACTION_DISABLED");
  assert.equal(svc.setBookmark(studentA, id, true).ok, true);
  // Other student cannot even see it.
  assert.equal(code(() => svc.post(studentB, id)), "FEED_POST_NOT_FOUND");
  assert.equal(svc.feed(studentB).posts.length, 0);
  const mine = svc.feed(studentA).posts.find((x) => x.postId === id)!;
  assert.equal(mine.personalized, true);
  assert.equal(mine.onlyVisibleToYou, "Only visible to you");
});

test("cross-tenant isolation: other institution sees nothing", () => {
  const { svc } = setup(false);
  svc.createPost(teacher, draft(), { publish: true });
  svc.createRecommendationPost(teacher, { studentId: "stu-a", courseId: COURSE, recommendationSummary: "x" });
  assert.equal(svc.feed(studentOther).posts.length, 0);
  const p = svc.feed(studentA).posts[0];
  assert.equal(code(() => svc.post(studentOther, p.postId)), "FEED_POST_NOT_FOUND");
});

test("course filter and pagination work", () => {
  const { svc } = setup(false);
  svc.createPost(teacher, draft({ courseId: COURSE, title: "c1" }), { publish: true });
  svc.createPost(teacher, draft({ courseId: COURSE, title: "c2" }), { publish: true });
  svc.createPost(teacher, draft({ courseId: "course-2", title: "other" }), { publish: true });
  // Enroll stu-a in course-2 as well so all three posts are visible.
  (svc as any).db.withTransaction((d: any) => d.prepare("INSERT INTO educational_package_student_enrollments (institution_id, student_id, package_id, package_course_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run("inst-a", "stu-a", "pkg-1", "course-2", Date.now()));
  const page1 = svc.feed(studentA, { limit: 2 });
  assert.equal(page1.posts.length, 2);
  assert.ok(page1.nextCursor);
  const page2 = svc.feed(studentA, { limit: 2, cursor: page1.nextCursor! });
  assert.equal(page2.posts.length, 1); // only enrolled-course posts; course-2 not enrolled
  const filtered = svc.feed(studentA, { courseId: COURSE });
  assert.ok(filtered.posts.every((p) => p.courseId === COURSE));
});

// ------------------------------------------------------------------ Slate AI

test("slate ai auto post publishes with disclosure and deterministic preset", () => {
  const { svc } = setup(true);
  const r1 = svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "Lab 4", dueAt: "Friday" }, commit: true });
  assert.equal(r1.mode, "auto");
  assert.equal(r1.duplicate, false);
  const post = r1.post!;
  assert.equal(post.publicationState, "published");
  assert.equal(post.authorType, "slate_ai_teacher");
  assert.equal(post.authorDisplayName, "Slate AI Teacher");
  assert.equal(post.automationDisclosure, "Generated from verified course data");
  assert.equal(post.mediaPresetId, "preset-assignment"); // deterministic pick
  const feed = svc.feed(studentA).posts.find((p) => p.postId === post.postId)!;
  assert.equal(feed.authorType, "slate_ai_teacher");
  assert.ok(feed.media?.url.startsWith("/api/academic/feed/media/"));
  assert.equal(feed.media?.altText, "Checklist and project materials on a desk");
  // Same input -> idempotent duplicate.
  const r2 = svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "Lab 4", dueAt: "Friday" }, commit: true });
  assert.equal(r2.duplicate, true);
  assert.equal(r2.post?.postId, post.postId);
});

test("slate ai rejects unsupported/missing facts and unknown templates", () => {
  const { svc } = setup(false);
  assert.equal(code(() => svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "X", studentGpa: 4.0 }, commit: true })), "AI_FACT_UNSUPPORTED");
  assert.equal(code(() => svc.generate(teacher, { eventKind: "deadline_approaching", courseId: COURSE, facts: { assignmentTitle: "X" }, commit: true })), "AI_FACT_MISSING");
  assert.equal(code(() => svc.generate(teacher, { templateId: "ai.nonexistent", courseId: COURSE, commit: true })), "AI_TEMPLATE_UNKNOWN");
  assert.equal(code(() => generateSlateAiPost({ eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "", dueAt: "x" } })), "AI_FACT_MISSING");
});

test("approval-required template cannot bypass approval", () => {
  const { svc } = setup(false);
  const r = svc.generate(teacher, { eventKind: "course_week_preview", courseId: COURSE, facts: { weekLabel: "W1", assignmentTitle: "A" }, commit: true });
  assert.equal(r.mode, "approval");
  assert.equal(r.post?.publicationState, "awaiting_approval");
  assert.equal(svc.feed(studentA).posts.length, 0);
  // Student cannot approve; only packageActor path exists.
  assert.equal(code(() => (svc as any).transition(studentA as any, r.post!.postId, "approve")), "FEED_ROLE_FORBIDDEN");
});

test("human authors cannot claim the Slate AI identity or name", () => {
  const { svc } = setup(false);
  assert.equal(code(() => svc.createPost(teacher, draft({ authorType: "slate_ai_teacher", automationDisclosure: "Generated from verified course data" }))), "FEED_AUTHOR_FORBIDDEN");
  assert.equal(code(() => svc.createPost(teacher, draft({ authorDisplayName: "Slate AI Teacher" }))), "FEED_AUTHOR_IMPERSONATION");
  assert.equal(code(() => svc.createPost(teacher, draft({ authorDisplayName: "slate ai teacher" }))), "FEED_AUTHOR_IMPERSONATION");
});

test("preset disable yields text-only post; re-enable restores media", () => {
  const { svc } = setup(true);
  const r = svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "L4" }, commit: true });
  const id = r.post!.postId;
  assert.ok(svc.feed(studentA).posts.find((p) => p.postId === id)!.media);
  svc.setPresetActive(teacher, "preset-assignment", false);
  const after = svc.feed(studentA).posts.find((p) => p.postId === id)!;
  assert.equal(after.media, null); // text-only fallback, post still served
  // New generation falls back to generic preset for the category? assignment_reminder only allowed on disabled preset -> text-only.
  const r2 = svc.generate(teacher, { eventKind: "assignment_published", courseId: COURSE, facts: { assignmentTitle: "L5" }, commit: true });
  assert.equal(r2.post?.mediaPresetId ?? null, null);
  svc.setPresetActive(teacher, "preset-assignment", true);
  assert.ok(svc.feed(studentA).posts.find((p) => p.postId === id)!.media);
});

test("text-only post when no preset exists", () => {
  const { svc } = setup(false);
  const r = svc.generate(teacher, { eventKind: "new_lesson_available", courseId: COURSE, facts: { lessonTitle: "Lesson 9" }, commit: true });
  assert.equal(r.post?.mediaPresetId ?? null, null);
  const feed = svc.feed(studentA).posts.find((p) => p.postId === r.post!.postId)!;
  assert.equal(feed.media, null);
  assert.ok(feed.body.includes("Lesson 9"));
});

test("audit events recorded for lifecycle and preset ops", () => {
  const { svc, db } = setup(true);
  const p = svc.createPost(teacher, draft(), { publish: true });
  svc.transition(teacher, p.post.postId, "archive");
  svc.syncPresets(teacher);
  const events = db.withTransaction((d) => d.prepare("SELECT event_type FROM mind_feed_audit_events WHERE institution_id = 'inst-a' ORDER BY created_at").all()) as any[];
  const types = events.map((e) => e.event_type);
  assert.ok(types.includes("post.create"));
  assert.ok(types.includes("post.publish") || types.includes("post.archive"));
  assert.ok(types.includes("presets.sync"));
});

test("student cannot read another student's private post or drafts", () => {
  const { svc } = setup(false);
  const priv = svc.createRecommendationPost(teacher, { studentId: "stu-a", courseId: COURSE, recommendationSummary: "Private tip" });
  assert.equal(code(() => svc.post(studentB, priv.post!.postId)), "FEED_POST_NOT_FOUND");
  const draftPost = svc.createPost(teacher, draft({ title: "Secret draft" }));
  assert.equal(code(() => svc.post(studentA, draftPost.post.postId)), "FEED_POST_NOT_FOUND");
});

test("media file serving path is contained and requires active preset", () => {
  const { svc } = setup(true);
  const found = svc.presetFile("preset-assignment");
  assert.ok(found.path.endsWith("assignment.png"));
  assert.equal(found.mimeType, "image/png");
  svc.setPresetActive(teacher, "preset-assignment", false);
  assert.equal(code(() => svc.presetFile("preset-assignment")), "PRESET_NOT_FOUND");
});
