import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { sharedDatabase } from "../database/SharedDatabase";
import { PackageServiceError, type PackageActor } from "../academicPackage/AcademicPackageService";
import type { StudentActor } from "../academicPackage/StudentPackageService";
import {
  DEFAULT_INTERACTION_SETTINGS,
  SLATE_AI_TEACHER_IDENTITY,
  validateBookmarkInput,
  validateCommentInput,
  validateMindFeedPostDraft,
  validateReactionInput,
  type MindFeedInteractionSettings,
  type MindFeedPostDraft,
  type MindFeedPublicationState,
  type MindFeedReaction,
} from "./mindFeedContract";
import { generateSlateAiPost, listSlateAiTemplates, SlateAiTemplateError, type SlateAiEventKind } from "./slateAiTeacher";
import { defaultPresetDir, PresetRegistry, selectPreset, type PresetRecord } from "./presetMedia";

/**
 * Phase 5B — real Mind Feed authority.
 *
 * Tenant isolation is structural: every query is scoped by institution_id.
 * Student reads are additionally scoped to enrolled package course ids and
 * student-private target ids — both derived from the server actor, never the
 * request. Only `published` posts are student-visible; drafts, scheduled,
 * awaiting_approval, rejected and archived posts are unreachable. Personal
 * learning evidence never enters this service — feed facts come from course
 * structure and explicit authoring input only.
 */

export type FeedActor = StudentActor | PackageActor;

const FEED_DEFAULT_LIMIT = 20;
const FEED_MAX_LIMIT = 50;
const COMMENT_LIMIT = 50;

function parseJson(value: unknown, fallback: any = null): any {
  try { return typeof value === "string" ? JSON.parse(value) : value ?? fallback; } catch { return fallback; }
}
function newId(prefix: string): string { return `${prefix}_${crypto.randomUUID()}`; }
function sha256(s: string): string { return crypto.createHash("sha256").update(s).digest("hex"); }
function isStudentActor(actor: FeedActor): actor is StudentActor {
  return typeof (actor as StudentActor).studentId === "string";
}

interface PostRow {
  post_id: string; institution_id: string; course_id: string; section_id: string | null;
  author_type: string; author_id: string; author_display_name: string; automation_disclosure: string | null;
  category: string; title: string; body: string; media_preset_id: string | null; media_alt_text: string | null;
  source_refs_json: string; visibility: string; target_student_id: string | null;
  publication_state: string; generation_key: string | null; scheduled_at: string | null;
  published_at: string | null; expires_at: string | null; revision: number;
  interaction_settings_json: string; provenance_json: string; created_by: string;
  created_at: number; updated_at: number;
}

function actorId(actor: FeedActor): string {
  return isStudentActor(actor) ? actor.studentId : actor.actorId;
}

/** Authoring/preset operations require a teacher or institution role — never a student. */
function assertAuthorActor(actor: FeedActor): asserts actor is PackageActor {
  if (isStudentActor(actor) || !(actor as PackageActor).role) {
    throw new PackageServiceError("FEED_ROLE_FORBIDDEN", 403, "This operation requires a teacher or institution role.");
  }
}

export class MindFeedService {
  private readonly presets: PresetRegistry;

  constructor(
    private readonly db = sharedDatabase,
    presetDir: string = defaultPresetDir(),
  ) {
    this.presets = new PresetRegistry(presetDir);
  }

  get presetRegistry(): PresetRegistry { return this.presets; }

  // ------------------------------------------------------------------ utils

  private audit(db: DatabaseSync, actor: FeedActor, eventType: string, subjectId: string | null, detail?: string): void {
    db.prepare("INSERT INTO mind_feed_audit_events (id, institution_id, actor_id, event_type, subject_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(newId("mfaudit"), actor.institutionId, actorId(actor), eventType, subjectId, detail ? detail.slice(0, 300) : null, Date.now());
  }

  /** Flip scheduled posts whose time arrived and expire published posts past expires_at. */
  private materialize(db: DatabaseSync, institutionId: string): void {
    const now = new Date().toISOString();
    db.prepare(`UPDATE mind_feed_posts SET publication_state='published', published_at=COALESCE(published_at, ?), updated_at=?
      WHERE institution_id=? AND publication_state='scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?`)
      .run(now, Date.now(), institutionId, now);
    db.prepare(`UPDATE mind_feed_posts SET publication_state='expired', updated_at=?
      WHERE institution_id=? AND publication_state IN ('published','scheduled') AND expires_at IS NOT NULL AND expires_at <= ?`)
      .run(Date.now(), institutionId, now);
  }

  /** Course ids the student is enrolled in (any applied package revision). */
  private studentCourseIds(db: DatabaseSync, actor: StudentActor): Set<string> {
    const rows = db.prepare("SELECT DISTINCT package_course_id FROM educational_package_student_enrollments WHERE institution_id = ? AND student_id = ?")
      .all(actor.institutionId, actor.studentId) as any[];
    return new Set(rows.map((r) => String(r.package_course_id)));
  }

  private postVisibleToStudent(db: DatabaseSync, row: PostRow, actor: StudentActor): boolean {
    if (row.publication_state !== "published") return false;
    if (row.expires_at && row.expires_at <= new Date().toISOString()) return false;
    if (row.visibility === "student") return row.target_student_id === actor.studentId;
    return this.studentCourseIds(db, actor).has(row.course_id);
  }

  private getPostRow(db: DatabaseSync, institutionId: string, postId: string): PostRow | undefined {
    return db.prepare("SELECT * FROM mind_feed_posts WHERE institution_id = ? AND post_id = ?")
      .get(institutionId, postId) as unknown as PostRow | undefined;
  }

  /** Resolve live preset media; inactive/missing/invalid presets degrade to text-only. */
  private resolveMedia(db: DatabaseSync, row: PostRow): { url: string; altText: string; presetId: string; width?: number; height?: number; mimeType?: string; aspectRatio?: string } | null {
    if (!row.media_preset_id) return null;
    const rec = db.prepare("SELECT * FROM mind_feed_media_presets WHERE preset_id = ?").get(row.media_preset_id) as any;
    if (!rec || rec.active !== 1) return null;
    return {
      url: `/api/academic/feed/media/${encodeURIComponent(row.media_preset_id)}`,
      altText: row.media_alt_text || rec.alt_text || "",
      presetId: row.media_preset_id,
      width: rec.width ?? undefined,
      height: rec.height ?? undefined,
      mimeType: rec.mime_type ?? undefined,
      aspectRatio: rec.aspect_ratio ?? undefined,
    };
  }

  private interactionState(db: DatabaseSync, institutionId: string, postId: string, studentId: string) {
    const rows = db.prepare("SELECT kind, reaction FROM mind_feed_interactions WHERE institution_id = ? AND post_id = ? AND student_id = ?")
      .all(institutionId, postId, studentId) as any[];
    const reactions: Record<string, number> = {};
    let bookmarked = false;
    let read = false;
    for (const r of rows) {
      if (r.kind === "reaction" && r.reaction) reactions[r.reaction] = (reactions[r.reaction] ?? 0) + 1;
      if (r.kind === "bookmark") bookmarked = true;
      if (r.kind === "read") read = true;
    }
    return { reactions, bookmarked, read };
  }

  private reactionCounts(db: DatabaseSync, institutionId: string, postId: string): Record<string, number> {
    const rows = db.prepare("SELECT reaction, COUNT(DISTINCT student_id) AS c FROM mind_feed_interactions WHERE institution_id = ? AND post_id = ? AND kind='reaction' GROUP BY reaction")
      .all(institutionId, postId) as any[];
    const out: Record<string, number> = {};
    for (const r of rows) if (r.reaction) out[r.reaction] = Number(r.c);
    return out;
  }

  private commentsFor(db: DatabaseSync, institutionId: string, postId: string) {
    return (db.prepare("SELECT comment_id, author_display_name, body, created_at FROM mind_feed_comments WHERE institution_id = ? AND post_id = ? ORDER BY created_at, comment_id LIMIT ?")
      .all(institutionId, postId, COMMENT_LIMIT) as any[]).map((c) => ({
        id: c.comment_id,
        author: c.author_display_name,
        body: c.body,
        createdAt: new Date(c.created_at).toISOString(),
      }));
  }

  private serializePost(db: DatabaseSync, row: PostRow, actor: StudentActor) {
    const settings = { ...DEFAULT_INTERACTION_SETTINGS, ...parseJson(row.interaction_settings_json, {}) } as MindFeedInteractionSettings;
    const mine = this.interactionState(db, row.institution_id, row.post_id, actor.studentId);
    const counts = this.reactionCounts(db, row.institution_id, row.post_id);
    return {
      postId: row.post_id,
      courseId: row.course_id,
      sectionId: row.section_id ?? undefined,
      authorType: row.author_type,
      authorId: row.author_id,
      authorDisplayName: row.author_display_name,
      roleLabel: row.author_type === "slate_ai_teacher" ? SLATE_AI_TEACHER_IDENTITY.roleLabel : undefined,
      automationDisclosure: row.automation_disclosure ?? undefined,
      category: row.category,
      title: row.title,
      body: row.body,
      media: this.resolveMedia(db, row),
      sourceRefs: parseJson(row.source_refs_json, []),
      visibility: row.visibility,
      personalized: row.visibility === "student",
      onlyVisibleToYou: row.visibility === "student" ? SLATE_AI_TEACHER_IDENTITY.onlyVisibleToYouLabel : undefined,
      publicationState: row.publication_state,
      publishedAt: row.published_at ?? undefined,
      scheduledAt: row.scheduled_at ?? undefined,
      expiresAt: row.expires_at ?? undefined,
      revision: row.revision,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      interactionSettings: settings,
      provenance: parseJson(row.provenance_json, {}),
      interactions: {
        reactions: counts,
        liked: Boolean(mine.reactions.like),
        bookmarked: mine.bookmarked,
        read: mine.read,
      },
      comments: this.commentsFor(db, row.institution_id, row.post_id),
    };
  }

  // ------------------------------------------------------------ student API

  feed(actor: StudentActor, opts: { courseId?: string; cursor?: string; limit?: number } = {}) {
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const limit = Math.min(Math.max(1, opts.limit ?? FEED_DEFAULT_LIMIT), FEED_MAX_LIMIT);
      const courseIds = this.studentCourseIds(db, actor);
      const clauses = ["p.institution_id = ?", "p.publication_state = 'published'",
        "(p.expires_at IS NULL OR p.expires_at > ?)",
        "((p.visibility = 'student' AND p.target_student_id = ?) OR (p.visibility = 'course' AND p.course_id IN (SELECT package_course_id FROM educational_package_student_enrollments WHERE institution_id = ? AND student_id = ?)))"];
      const params: any[] = [actor.institutionId, new Date().toISOString(), actor.studentId, actor.institutionId, actor.studentId];
      if (opts.courseId) { clauses.push("p.course_id = ?"); params.push(opts.courseId); }
      if (opts.cursor) {
        const [pub, pid] = opts.cursor.split("|");
        if (pub && pid) { clauses.push("(p.published_at < ? OR (p.published_at = ? AND p.post_id < ?))"); params.push(pub, pub, pid); }
      }
      const rows = db.prepare(`SELECT p.* FROM mind_feed_posts p WHERE ${clauses.join(" AND ")} ORDER BY p.published_at DESC, p.post_id DESC LIMIT ?`)
        .all(...params, limit + 1) as unknown as PostRow[];
      void courseIds;
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      return {
        ok: true as const,
        posts: page.map((r) => this.serializePost(db, r, actor)),
        nextCursor: rows.length > limit && last ? `${last.published_at}|${last.post_id}` : null,
        enrolledCourseIds: [...courseIds].sort(),
      };
    });
  }

  post(actor: StudentActor, postId: string) {
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row || !this.postVisibleToStudent(db, row, actor)) {
        throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      }
      return { ok: true as const, post: this.serializePost(db, row, actor) };
    });
  }

  markRead(actor: StudentActor, postId: string) {
    return this.mutateInteraction(actor, postId, "read", null, true);
  }

  setBookmark(actor: StudentActor, postId: string, active: boolean) {
    const checked = validateBookmarkInput({ active });
    if (checked.ok === false) throw new PackageServiceError("FEED_INPUT_INVALID", 422, checked.errors.join(", "));
    return this.mutateInteraction(actor, postId, "bookmark", null, checked.value.active);
  }

  setReaction(actor: StudentActor, postId: string, reaction: string, active: boolean) {
    const checked = validateReactionInput({ reaction, active });
    if (checked.ok === false) throw new PackageServiceError("FEED_INPUT_INVALID", 422, checked.errors.join(", "));
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row || !this.postVisibleToStudent(db, row, actor)) {
        throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      }
      const settings = { ...DEFAULT_INTERACTION_SETTINGS, ...parseJson(row.interaction_settings_json, {}) };
      if (!settings.allowReactions || !settings.allowedReactions.includes(checked.value.reaction as MindFeedReaction)) {
        throw new PackageServiceError("FEED_INTERACTION_DISABLED", 403, "Reactions are not enabled for this post.");
      }
      return this.finishInteraction(db, actor, row, "reaction", checked.value.reaction, checked.value.active);
    });
  }

  addComment(actor: StudentActor, postId: string, rawBody: unknown) {
    const checked = validateCommentInput(rawBody);
    if (checked.ok === false) throw new PackageServiceError("FEED_INPUT_INVALID", 422, checked.errors.join(", "));
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row || !this.postVisibleToStudent(db, row, actor)) {
        throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      }
      const settings = { ...DEFAULT_INTERACTION_SETTINGS, ...parseJson(row.interaction_settings_json, {}) };
      if (!settings.allowComments) throw new PackageServiceError("FEED_INTERACTION_DISABLED", 403, "Comments are not enabled for this post.");
      const commentId = newId("mfcomment");
      db.prepare("INSERT INTO mind_feed_comments (comment_id, institution_id, post_id, student_id, author_display_name, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(commentId, actor.institutionId, postId, actor.studentId, actor.studentId, checked.value.body, Date.now());
      return { ok: true as const, comment: { id: commentId, author: actor.studentId, body: checked.value.body, createdAt: new Date().toISOString() } };
    });
  }

  listComments(actor: StudentActor, postId: string) {
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row || !this.postVisibleToStudent(db, row, actor)) {
        throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      }
      return { ok: true as const, comments: this.commentsFor(db, actor.institutionId, postId) };
    });
  }

  private mutateInteraction(actor: StudentActor, postId: string, kind: "read" | "bookmark", _reaction: null, active: boolean) {
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row || !this.postVisibleToStudent(db, row, actor)) {
        throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      }
      if (kind === "bookmark") {
        const settings = { ...DEFAULT_INTERACTION_SETTINGS, ...parseJson(row.interaction_settings_json, {}) };
        if (!settings.allowBookmarks) throw new PackageServiceError("FEED_INTERACTION_DISABLED", 403, "Bookmarks are not enabled for this post.");
      }
      return this.finishInteraction(db, actor, row, kind, null, active);
    });
  }

  private finishInteraction(db: DatabaseSync, actor: StudentActor, row: PostRow, kind: "read" | "bookmark" | "reaction", reaction: string | null, active: boolean) {
    const key = { institutionId: actor.institutionId, postId: row.post_id, studentId: actor.studentId, kind, reaction: reaction ?? "" };
    if (active) {
      db.prepare(`INSERT OR IGNORE INTO mind_feed_interactions (institution_id, post_id, student_id, kind, reaction, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(key.institutionId, key.postId, key.studentId, kind, key.reaction, Date.now());
    } else {
      db.prepare(`DELETE FROM mind_feed_interactions WHERE institution_id=? AND post_id=? AND student_id=? AND kind=? AND reaction=?`)
        .run(key.institutionId, key.postId, key.studentId, kind, key.reaction);
    }
    return { ok: true as const, post: this.serializePost(db, row, actor) };
  }

  // --------------------------------------------------------- authoring API

  /** Human/institution/course_system authors create posts. Slate AI identity is reserved for generate(). */
  createPost(actor: PackageActor, rawDraft: unknown, opts: { publish?: boolean; generationKey?: string } = {}) {
    assertAuthorActor(actor);
    const checked = validateMindFeedPostDraft(rawDraft);
    if (checked.ok === false) throw new PackageServiceError("FEED_CONTRACT_INVALID", 422, `Post contract validation failed: ${checked.errors.slice(0, 5).join(", ")}`);
    const draft = checked.value;
    if (draft.authorType === "slate_ai_teacher") {
      throw new PackageServiceError("FEED_AUTHOR_FORBIDDEN", 403, "The Slate AI Teacher identity can only be used by the automated generator.");
    }
    if (draft.authorDisplayName.trim().toLowerCase() === SLATE_AI_TEACHER_IDENTITY.displayName.toLowerCase()) {
      throw new PackageServiceError("FEED_AUTHOR_IMPERSONATION", 403, "This display name is reserved for the automated Slate AI Teacher.");
    }
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      this.assertPresetUsable(db, draft.mediaPresetId, draft.category, draft.courseId);
      const postId = newId("mfpost");
      const now = Date.now();
      const state: MindFeedPublicationState = opts.publish ? "published" : draft.scheduledAt && Date.parse(draft.scheduledAt) > now ? "scheduled" : "draft";
      const publishedAt = state === "published" ? new Date(now).toISOString() : null;
      db.prepare(`INSERT INTO mind_feed_posts
        (post_id, institution_id, course_id, section_id, author_type, author_id, author_display_name, automation_disclosure,
         category, title, body, media_preset_id, media_alt_text, source_refs_json, visibility, target_student_id,
         publication_state, generation_key, scheduled_at, published_at, expires_at, revision, interaction_settings_json,
         provenance_json, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
        .run(postId, actor.institutionId, draft.courseId, draft.sectionId ?? null, draft.authorType, draft.authorId,
          draft.authorDisplayName, draft.automationDisclosure ?? null, draft.category, draft.title, draft.body,
          draft.mediaPresetId ?? null, draft.mediaAltText ?? null, JSON.stringify(draft.sourceRefs ?? []),
          draft.visibility ?? "course", draft.targetStudentId ?? null, state, opts.generationKey ?? null,
          draft.scheduledAt ?? null, publishedAt, draft.expiresAt ?? null,
          JSON.stringify(draft.interactionSettings ?? DEFAULT_INTERACTION_SETTINGS),
          JSON.stringify(draft.provenance ?? { generatedBy: "human" }), actorId(actor), now, now);
      this.audit(db, actor, "post.create", postId, `${draft.authorType}:${draft.category}`);
      return { ok: true as const, post: this.serializeAuthorPost(db, postId, actor.institutionId) };
    });
  }

  /** Edit creates a revision snapshot — published history is never silently replaced. */
  updatePost(actor: PackageActor, postId: string, rawDraft: unknown) {
    assertAuthorActor(actor);
    const checked = validateMindFeedPostDraft(rawDraft);
    if (checked.ok === false) throw new PackageServiceError("FEED_CONTRACT_INVALID", 422, `Post contract validation failed: ${checked.errors.slice(0, 5).join(", ")}`);
    const draft = checked.value;
    if (draft.authorType === "slate_ai_teacher") {
      throw new PackageServiceError("FEED_AUTHOR_FORBIDDEN", 403, "The Slate AI Teacher identity can only be used by the automated generator.");
    }
    if (draft.authorDisplayName.trim().toLowerCase() === SLATE_AI_TEACHER_IDENTITY.displayName.toLowerCase()) {
      throw new PackageServiceError("FEED_AUTHOR_IMPERSONATION", 403, "This display name is reserved for the automated Slate AI Teacher.");
    }
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row) throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      if (row.publication_state === "archived") throw new PackageServiceError("FEED_POST_ARCHIVED", 409, "Archived posts cannot be edited.");
      this.assertPresetUsable(db, draft.mediaPresetId, draft.category, draft.courseId);
      const nextRevision = row.revision + 1;
      db.prepare(`INSERT INTO mind_feed_post_revisions (institution_id, post_id, revision, snapshot_json, edited_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`)
        .run(actor.institutionId, postId, row.revision, JSON.stringify(this.rowToDraft(row)), actorId(actor), Date.now());
      db.prepare(`UPDATE mind_feed_posts SET course_id=?, section_id=?, author_type=?, author_id=?, author_display_name=?,
        automation_disclosure=?, category=?, title=?, body=?, media_preset_id=?, media_alt_text=?, source_refs_json=?,
        visibility=?, target_student_id=?, scheduled_at=?, expires_at=?, revision=?, interaction_settings_json=?,
        provenance_json=?, updated_at=? WHERE institution_id=? AND post_id=?`)
        .run(draft.courseId, draft.sectionId ?? null, draft.authorType, draft.authorId, draft.authorDisplayName,
          draft.automationDisclosure ?? null, draft.category, draft.title, draft.body, draft.mediaPresetId ?? null,
          draft.mediaAltText ?? null, JSON.stringify(draft.sourceRefs ?? []), draft.visibility ?? "course",
          draft.targetStudentId ?? null, draft.scheduledAt ?? null, draft.expiresAt ?? null, nextRevision,
          JSON.stringify(draft.interactionSettings ?? DEFAULT_INTERACTION_SETTINGS),
          JSON.stringify(draft.provenance ?? { generatedBy: "human" }), Date.now(), actor.institutionId, postId);
      this.audit(db, actor, "post.update", postId, `revision ${nextRevision}`);
      return { ok: true as const, post: this.serializeAuthorPost(db, postId, actor.institutionId) };
    });
  }

  private rowToDraft(row: PostRow): MindFeedPostDraft {
    return {
      courseId: row.course_id, sectionId: row.section_id ?? undefined, authorType: row.author_type as any,
      authorId: row.author_id, authorDisplayName: row.author_display_name, automationDisclosure: row.automation_disclosure ?? undefined,
      category: row.category as any, title: row.title, body: row.body, mediaPresetId: row.media_preset_id ?? undefined,
      mediaAltText: row.media_alt_text ?? undefined, sourceRefs: parseJson(row.source_refs_json, []),
      visibility: row.visibility as any, targetStudentId: row.target_student_id ?? undefined,
      scheduledAt: row.scheduled_at ?? undefined, expiresAt: row.expires_at ?? undefined,
      interactionSettings: parseJson(row.interaction_settings_json, DEFAULT_INTERACTION_SETTINGS),
      provenance: parseJson(row.provenance_json, {}),
    };
  }

  /** Publication lifecycle transitions. approve/reject only apply to awaiting_approval. */
  transition(actor: PackageActor, postId: string, action: "publish" | "schedule" | "archive" | "reject" | "approve" | "reopen") {
    assertAuthorActor(actor);
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const row = this.getPostRow(db, actor.institutionId, postId);
      if (!row) throw new PackageServiceError("FEED_POST_NOT_FOUND", 404, "Post not found.");
      const now = new Date().toISOString();
      const nowMs = Date.now();
      const setState = (state: string, publishedAt: string | null = null) => {
        db.prepare("UPDATE mind_feed_posts SET publication_state=?, published_at=COALESCE(?, published_at), updated_at=? WHERE institution_id=? AND post_id=?")
          .run(state, publishedAt, nowMs, actor.institutionId, postId);
      };
      switch (action) {
        case "publish":
          if (!["draft", "awaiting_approval", "rejected", "scheduled"].includes(row.publication_state)) {
            throw new PackageServiceError("FEED_STATE_INVALID", 409, `Cannot publish from state ${row.publication_state}.`);
          }
          setState("published", now);
          break;
        case "schedule":
          if (row.publication_state === "archived") throw new PackageServiceError("FEED_STATE_INVALID", 409, "Archived posts cannot be scheduled.");
          if (!row.scheduled_at || Date.parse(row.scheduled_at) <= nowMs) {
            throw new PackageServiceError("FEED_SCHEDULE_INVALID", 422, "A future scheduledAt is required before scheduling.");
          }
          setState("scheduled");
          break;
        case "archive":
          setState("archived");
          break;
        case "reject":
          if (row.publication_state !== "awaiting_approval") {
            throw new PackageServiceError("FEED_STATE_INVALID", 409, "Only awaiting_approval posts can be rejected.");
          }
          setState("rejected");
          break;
        case "approve":
          if (row.publication_state !== "awaiting_approval") {
            throw new PackageServiceError("FEED_STATE_INVALID", 409, "Only awaiting_approval posts can be approved.");
          }
          // Approval publishes now, or schedules when a future time was set.
          if (row.scheduled_at && Date.parse(row.scheduled_at) > nowMs) setState("scheduled");
          else setState("published", now);
          break;
        case "reopen":
          if (row.publication_state !== "rejected" && row.publication_state !== "archived") {
            throw new PackageServiceError("FEED_STATE_INVALID", 409, "Only rejected or archived posts can be reopened.");
          }
          setState("draft");
          break;
      }
      this.audit(db, actor, `post.${action}`, postId, `from ${row.publication_state}`);
      return { ok: true as const, post: this.serializeAuthorPost(db, postId, actor.institutionId) };
    });
  }

  listAuthorPosts(actor: PackageActor, opts: { state?: string; courseId?: string; limit?: number } = {}) {
    assertAuthorActor(actor);
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const clauses = ["institution_id = ?"];
      const params: any[] = [actor.institutionId];
      if (opts.state) { clauses.push("publication_state = ?"); params.push(opts.state); }
      if (opts.courseId) { clauses.push("course_id = ?"); params.push(opts.courseId); }
      const rows = db.prepare(`SELECT post_id FROM mind_feed_posts WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
        .all(...params, Math.min(opts.limit ?? 100, 200)) as any[];
      return { ok: true as const, posts: rows.map((r) => this.serializeAuthorPost(db, r.post_id, actor.institutionId)) };
    });
  }

  private serializeAuthorPost(db: DatabaseSync, postId: string, institutionId: string) {
    const row = this.getPostRow(db, institutionId, postId)!;
    return {
      postId: row.post_id, courseId: row.course_id, sectionId: row.section_id ?? undefined,
      authorType: row.author_type, authorId: row.author_id, authorDisplayName: row.author_display_name,
      automationDisclosure: row.automation_disclosure ?? undefined,
      category: row.category, title: row.title, body: row.body,
      mediaPresetId: row.media_preset_id ?? undefined, mediaAltText: row.media_alt_text ?? undefined,
      sourceRefs: parseJson(row.source_refs_json, []), visibility: row.visibility,
      targetStudentId: row.target_student_id ?? undefined,
      publicationState: row.publication_state, generationKey: row.generation_key ?? undefined,
      scheduledAt: row.scheduled_at ?? undefined, publishedAt: row.published_at ?? undefined,
      expiresAt: row.expires_at ?? undefined, revision: row.revision,
      interactionSettings: parseJson(row.interaction_settings_json, DEFAULT_INTERACTION_SETTINGS),
      provenance: parseJson(row.provenance_json, {}),
      createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  // ------------------------------------------------------- Slate AI Teacher

  /**
   * Generate a Slate AI post. `commit:false` previews without persisting.
   * Auto-mode templates publish immediately; approval-mode templates land in
   * awaiting_approval. generationKey makes event→post generation idempotent.
   */
  generate(actor: PackageActor, input: {
    eventKind?: SlateAiEventKind; templateId?: string; courseId: string; sectionId?: string;
    facts?: unknown; targetStudentId?: string; sourceRefs?: Array<{ kind: string; id: string }>;
    expiresAt?: string; generationKey?: string; commit?: boolean;
  }): any {
    assertAuthorActor(actor);
    let generated;
    try {
      generated = generateSlateAiPost(input);
    } catch (e: any) {
      if (e instanceof SlateAiTemplateError) throw new PackageServiceError(e.code, 422, e.message);
      throw e;
    }
    const draft = generated.draft;
    const key = input.generationKey ?? sha256(JSON.stringify({
      t: generated.templateId, c: input.courseId, s: input.sectionId ?? null,
      f: input.facts ?? null, st: input.targetStudentId ?? null,
    }));
    if (input.commit === false) {
      return { ok: true as const, mode: generated.mode, preview: true as const, draft, generationKey: key };
    }
    return this.db.withTransaction((db) => {
      this.materialize(db, actor.institutionId);
      const existing = db.prepare("SELECT post_id FROM mind_feed_posts WHERE institution_id = ? AND generation_key = ?")
        .get(actor.institutionId, key) as any;
      if (existing) {
        return { ok: true as const, mode: generated.mode, duplicate: true as const, post: this.serializeAuthorPost(db, existing.post_id, actor.institutionId) };
      }
      this.assertPresetUsable(db, draft.mediaPresetId, draft.category, draft.courseId);
      const postId = newId("mfpost");
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const state: MindFeedPublicationState = generated.mode === "auto" ? "published" : "awaiting_approval";
      // Deterministic preset selection — same input always picks the same preset;
      // no usable preset means a text-only post.
      const preset = selectPreset(this.presets.list(db), { category: draft.category, courseId: draft.courseId });
      db.prepare(`INSERT INTO mind_feed_posts
        (post_id, institution_id, course_id, section_id, author_type, author_id, author_display_name, automation_disclosure,
         category, title, body, media_preset_id, media_alt_text, source_refs_json, visibility, target_student_id,
         publication_state, generation_key, scheduled_at, published_at, expires_at, revision, interaction_settings_json,
         provenance_json, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
        .run(postId, actor.institutionId, draft.courseId, draft.sectionId ?? null, draft.authorType, draft.authorId,
          draft.authorDisplayName, draft.automationDisclosure, draft.category, draft.title, draft.body,
          preset?.presetId ?? null, preset?.altText ?? draft.mediaAltText ?? null, JSON.stringify(draft.sourceRefs ?? []),
          draft.visibility ?? "course", draft.targetStudentId ?? null, state, key, draft.scheduledAt ?? null,
          state === "published" ? nowIso : null, draft.expiresAt ?? null,
          JSON.stringify(draft.interactionSettings ?? DEFAULT_INTERACTION_SETTINGS),
          JSON.stringify({ ...draft.provenance, generationKey: key }), actorId(actor), now, now);
      this.audit(db, actor, generated.mode === "auto" ? "slate_ai.publish" : "slate_ai.awaiting_approval", postId, generated.templateId);
      return { ok: true as const, mode: generated.mode, duplicate: false as const, post: this.serializeAuthorPost(db, postId, actor.institutionId) };
    });
  }

  /** Student-private recommendation post from a persisted study recommendation (privacy-safe wording only). */
  createRecommendationPost(actor: PackageActor, input: { studentId: string; courseId: string; recommendationSummary: string; sourceRefs?: Array<{ kind: string; id: string }> }) {
    return this.generate(actor, {
      eventKind: "study_recommendation",
      courseId: input.courseId,
      targetStudentId: input.studentId,
      facts: { recommendationSummary: input.recommendationSummary.slice(0, 280) },
      sourceRefs: input.sourceRefs,
      commit: true,
    });
  }

  listSlateAiTemplates() {
    return { ok: true as const, templates: listSlateAiTemplates() };
  }

  // ------------------------------------------------------------- preset API

  syncPresets(actor: PackageActor) {
    assertAuthorActor(actor);
    return this.db.withTransaction((db) => {
      const result = this.presets.sync(db);
      this.audit(db, actor, "presets.sync", null, `${result.synced} synced, ${result.rejected} rejected`);
      const { errors } = this.presets.loadManifest();
      return { ok: true as const, ...result, errors };
    });
  }

  listPresets() {
    return this.db.withTransaction((db) => ({ ok: true as const, presets: this.presets.list(db) }));
  }

  setPresetActive(actor: PackageActor, presetId: string, active: boolean) {
    assertAuthorActor(actor);
    return this.db.withTransaction((db) => {
      const preset = this.presets.setActive(db, presetId, active);
      this.audit(db, actor, active ? "presets.activate" : "presets.disable", presetId);
      return { ok: true as const, preset };
    });
  }

  testPresetSelection(actor: PackageActor, input: { category: string; courseId?: string }) {
    assertAuthorActor(actor);
    return this.db.withTransaction((db) => {
      const presets = this.presets.list(db);
      const selected = selectPreset(presets, { category: input.category, courseId: input.courseId });
      this.audit(db, actor, "presets.test_select", null, `${input.category}${input.courseId ? `/${input.courseId}` : ""}`);
      return { ok: true as const, selected: selected ? { presetId: selected.presetId, file: selected.file, altText: selected.altText } : null, mode: selected ? "preset" : "text_only" };
    });
  }

  /** Serve-time lookup: re-validates path containment; caller streams the file. */
  presetFile(presetId: string): { path: string; mimeType: string; preset: PresetRecord } {
    return this.db.withTransaction((db) => {
      const row = db.prepare("SELECT * FROM mind_feed_media_presets WHERE preset_id = ?").get(presetId) as any;
      if (!row || row.active !== 1) throw new PackageServiceError("PRESET_NOT_FOUND", 404, "Preset not found or inactive.");
      const preset: PresetRecord = {
        presetId: row.preset_id, file: row.file_path, category: row.category, altText: row.alt_text,
        mimeType: row.mime_type, sha256: row.sha256, active: true, allowedCategories: JSON.parse(row.allowed_categories_json || "[]"),
        validatedAt: row.validated_at,
      };
      return { path: this.presets.filePathFor(preset), mimeType: preset.mimeType, preset };
    });
  }

  // ------------------------------------------------------------- internals

  /** A referenced preset must exist and be active+compatible, else reject the post. */
  private assertPresetUsable(db: DatabaseSync, presetId: string | undefined, category: string, courseId: string): void {
    if (!presetId) return;
    const row = db.prepare("SELECT active, allowed_categories_json, course_id FROM mind_feed_media_presets WHERE preset_id = ?").get(presetId) as any;
    if (!row || row.active !== 1) throw new PackageServiceError("FEED_PRESET_UNUSABLE", 422, "Referenced preset is missing or inactive.");
    const allowed = parseJson(row.allowed_categories_json, []);
    if (Array.isArray(allowed) && allowed.length && !allowed.includes(category)) {
      throw new PackageServiceError("FEED_PRESET_CATEGORY", 422, "Preset is not allowed for this post category.");
    }
    if (row.course_id && row.course_id !== courseId) {
      throw new PackageServiceError("FEED_PRESET_COURSE", 422, "Preset is restricted to a different course.");
    }
  }
}

export const mindFeedService = new MindFeedService();
