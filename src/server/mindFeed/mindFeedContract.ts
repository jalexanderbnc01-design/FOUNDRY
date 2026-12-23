/**
 * Mind Feed Contract v1 — strict, versioned payload shapes for the real
 * persisted course feed. Server-authoritative: identity, tenant, publication
 * state and timestamps are injected by the service, never trusted from clients.
 *
 * Author types are closed: Slate AI Teacher is always `slate_ai_teacher` with
 * a mandatory automation disclosure — it can never be labeled as a human.
 */

export const MIND_FEED_CONTRACT_VERSION = "1.0.0";

export const MIND_FEED_AUTHOR_TYPES = [
  "human_teacher",
  "slate_ai_teacher",
  "institution",
  "course_system",
] as const;
export type MindFeedAuthorType = (typeof MIND_FEED_AUTHOR_TYPES)[number];

export const MIND_FEED_POST_CATEGORIES = [
  "general_class_update",
  "assignment_reminder",
  "deadline",
  "new_lesson",
  "study_tip",
  "exam_preparation",
  "course_resource",
  "schedule_change",
  "achievement",
  "institution_notice",
  "study_recommendation",
] as const;
export type MindFeedPostCategory = (typeof MIND_FEED_POST_CATEGORIES)[number];

export const MIND_FEED_PUBLICATION_STATES = [
  "draft",
  "awaiting_approval",
  "scheduled",
  "published",
  "rejected",
  "expired",
  "archived",
] as const;
export type MindFeedPublicationState = (typeof MIND_FEED_PUBLICATION_STATES)[number];

/** `course` posts are visible to enrolled students; `student` posts are private to targetStudentId. */
export const MIND_FEED_VISIBILITIES = ["course", "student"] as const;
export type MindFeedVisibility = (typeof MIND_FEED_VISIBILITIES)[number];

export const MIND_FEED_REACTIONS = ["like", "helpful"] as const;
export type MindFeedReaction = (typeof MIND_FEED_REACTIONS)[number];

export const SLATE_AI_TEACHER_IDENTITY = {
  authorType: "slate_ai_teacher" as const,
  authorId: "slate-ai-teacher",
  displayName: "Slate AI Teacher",
  roleLabel: "Automated course assistant",
  disclosure: "Generated from verified course data",
  onlyVisibleToYouLabel: "Only visible to you",
} as const;

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_TITLE = 200;
const MAX_BODY = 8000;
const MAX_SHORT = 300;
const MAX_REFS = 25;
const MAX_TAGS = 10;

export interface MindFeedInteractionSettings {
  allowReactions: boolean;
  allowedReactions: MindFeedReaction[];
  allowComments: boolean;
  allowBookmarks: boolean;
}

export const DEFAULT_INTERACTION_SETTINGS: MindFeedInteractionSettings = {
  allowReactions: true,
  allowedReactions: ["like"],
  allowComments: true,
  allowBookmarks: true,
};

export interface MindFeedSourceRef {
  kind: string;
  id: string;
}

export interface MindFeedProvenance {
  generatedBy: "human" | "slate_ai_template" | "system";
  templateId?: string;
  eventKind?: string;
  approvalRef?: string;
}

export interface MindFeedPostDraft {
  courseId: string;
  sectionId?: string;
  authorType: MindFeedAuthorType;
  authorId: string;
  authorDisplayName: string;
  automationDisclosure?: string;
  category: MindFeedPostCategory;
  title: string;
  body: string;
  mediaPresetId?: string;
  mediaAltText?: string;
  sourceRefs?: MindFeedSourceRef[];
  visibility?: MindFeedVisibility;
  targetStudentId?: string;
  scheduledAt?: string;
  expiresAt?: string;
  interactionSettings?: Partial<MindFeedInteractionSettings>;
  provenance?: MindFeedProvenance;
}

export type ContractResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function safeText(v: unknown, field: string, max: number, errors: string[], required = true): string | undefined {
  if (v === undefined || v === null) {
    if (required) errors.push(`${field} is required`);
    return undefined;
  }
  if (typeof v !== "string") { errors.push(`${field} must be a string`); return undefined; }
  const t = v.trim();
  if (required && !t) { errors.push(`${field} must not be empty`); return undefined; }
  if (t.length > max) { errors.push(`${field} exceeds ${max} characters`); return undefined; }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(t)) { errors.push(`${field} contains control characters`); return undefined; }
  return t;
}

function safeId(v: unknown, field: string, errors: string[], required = true): string | undefined {
  const t = safeText(v, field, MAX_SHORT, errors, required);
  if (t === undefined) return undefined;
  if (!ID_PATTERN.test(t)) { errors.push(`${field} has an unsafe format`); return undefined; }
  return t;
}

function optIso(v: unknown, field: string, errors: string[]): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) { errors.push(`${field} must be an ISO-8601 timestamp`); return undefined; }
  return new Date(v).toISOString();
}

const ALLOWED_DRAFT_KEYS = new Set([
  "courseId", "sectionId", "authorType", "authorId", "authorDisplayName",
  "automationDisclosure", "category", "title", "body", "mediaPresetId",
  "mediaAltText", "sourceRefs", "visibility", "targetStudentId",
  "scheduledAt", "expiresAt", "interactionSettings", "provenance",
]);

/**
 * Validate a post draft supplied by an authoring caller. Identity fields
 * (authorType/authorId/displayName) are still part of the draft because the
 * service — not the client — decides which author may claim them; the service
 * overwrites them from the authenticated actor for human authors and forces
 * the Slate AI identity for generated posts.
 */
export function validateMindFeedPostDraft(raw: unknown): ContractResult<MindFeedPostDraft> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ["post must be an object"] };
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_DRAFT_KEYS.has(key)) errors.push(`unknown field: ${key}`);
  }
  if (errors.length) return { ok: false, errors };

  const courseId = safeId(raw.courseId, "courseId", errors);
  const sectionId = safeId(raw.sectionId, "sectionId", errors, false);
  const authorType = safeText(raw.authorType, "authorType", 40, errors) as MindFeedAuthorType | undefined;
  if (authorType && !(MIND_FEED_AUTHOR_TYPES as readonly string[]).includes(authorType)) {
    errors.push(`authorType must be one of ${MIND_FEED_AUTHOR_TYPES.join(", ")}`);
  }
  const authorId = safeId(raw.authorId, "authorId", errors);
  const authorDisplayName = safeText(raw.authorDisplayName, "authorDisplayName", MAX_SHORT, errors);
  const automationDisclosure = safeText(raw.automationDisclosure, "automationDisclosure", MAX_SHORT, errors, false);
  const category = safeText(raw.category, "category", 60, errors) as MindFeedPostCategory | undefined;
  if (category && !(MIND_FEED_POST_CATEGORIES as readonly string[]).includes(category)) {
    errors.push(`category must be one of ${MIND_FEED_POST_CATEGORIES.join(", ")}`);
  }
  const title = safeText(raw.title, "title", MAX_TITLE, errors);
  const body = safeText(raw.body, "body", MAX_BODY, errors);
  const mediaPresetId = safeId(raw.mediaPresetId, "mediaPresetId", errors, false);
  const mediaAltText = safeText(raw.mediaAltText, "mediaAltText", MAX_SHORT, errors, false);
  const visibility = safeText(raw.visibility, "visibility", 20, errors, false) as MindFeedVisibility | undefined;
  if (visibility && !(MIND_FEED_VISIBILITIES as readonly string[]).includes(visibility)) {
    errors.push(`visibility must be one of ${MIND_FEED_VISIBILITIES.join(", ")}`);
  }
  const targetStudentId = safeId(raw.targetStudentId, "targetStudentId", errors, false);
  const scheduledAt = optIso(raw.scheduledAt, "scheduledAt", errors);
  const expiresAt = optIso(raw.expiresAt, "expiresAt", errors);
  if (scheduledAt && expiresAt && Date.parse(scheduledAt) >= Date.parse(expiresAt)) {
    errors.push("scheduledAt must be before expiresAt");
  }

  let sourceRefs: MindFeedSourceRef[] | undefined;
  if (raw.sourceRefs !== undefined) {
    if (!Array.isArray(raw.sourceRefs) || raw.sourceRefs.length > MAX_REFS) {
      errors.push(`sourceRefs must be an array of at most ${MAX_REFS} entries`);
    } else {
      sourceRefs = [];
      for (const ref of raw.sourceRefs) {
        if (!isRecord(ref)) { errors.push("sourceRefs entries must be objects"); continue; }
        const kind = safeId(ref.kind, "sourceRefs[].kind", errors, false);
        const id = safeId(ref.id, "sourceRefs[].id", errors);
        if (kind && id) sourceRefs.push({ kind, id });
      }
    }
  }

  let interactionSettings: MindFeedInteractionSettings | undefined;
  if (raw.interactionSettings !== undefined) {
    if (!isRecord(raw.interactionSettings)) {
      errors.push("interactionSettings must be an object");
    } else {
      const s = raw.interactionSettings;
      const allowed = new Set<string>(MIND_FEED_REACTIONS);
      const allowedReactions = Array.isArray(s.allowedReactions)
        ? s.allowedReactions.filter((r): r is MindFeedReaction => typeof r === "string" && allowed.has(r))
        : [...DEFAULT_INTERACTION_SETTINGS.allowedReactions];
      if (Array.isArray(s.allowedReactions) && allowedReactions.length !== s.allowedReactions.length) {
        errors.push(`allowedReactions must be a subset of ${MIND_FEED_REACTIONS.join(", ")}`);
      }
      interactionSettings = {
        allowReactions: s.allowReactions !== false,
        allowedReactions,
        allowComments: s.allowComments !== false,
        allowBookmarks: s.allowBookmarks !== false,
      };
    }
  }

  let provenance: MindFeedProvenance | undefined;
  if (raw.provenance !== undefined) {
    if (!isRecord(raw.provenance)) {
      errors.push("provenance must be an object");
    } else {
      const p = raw.provenance;
      const generatedBy = safeText(p.generatedBy, "provenance.generatedBy", 40, errors) as MindFeedProvenance["generatedBy"] | undefined;
      if (generatedBy && !["human", "slate_ai_template", "system"].includes(generatedBy)) {
        errors.push("provenance.generatedBy must be human, slate_ai_template or system");
      }
      const templateId = safeId(p.templateId, "provenance.templateId", errors, false);
      const eventKind = safeId(p.eventKind, "provenance.eventKind", errors, false);
      const approvalRef = safeId(p.approvalRef, "provenance.approvalRef", errors, false);
      provenance = { generatedBy: generatedBy ?? "human", templateId, eventKind, approvalRef };
    }
  }

  // Slate AI posts must always carry the disclosure; non-AI posts may not
  // claim one they did not earn (the service enforces the identity itself).
  if (authorType === "slate_ai_teacher" && !automationDisclosure) {
    errors.push("automationDisclosure is required for slate_ai_teacher posts");
  }
  if (visibility === "student" && !targetStudentId) {
    errors.push("targetStudentId is required for student-visibility posts");
  }
  if (visibility !== "student" && targetStudentId) {
    errors.push("targetStudentId is only allowed for student-visibility posts");
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      courseId: courseId!,
      sectionId,
      authorType: authorType!,
      authorId: authorId!,
      authorDisplayName: authorDisplayName!,
      automationDisclosure,
      category: category!,
      title: title!,
      body: body!,
      mediaPresetId,
      mediaAltText,
      sourceRefs,
      visibility: visibility ?? "course",
      targetStudentId,
      scheduledAt,
      expiresAt,
      interactionSettings,
      provenance,
    },
  };
}

/** Strict validation for student interaction payloads. */
export function validateReactionInput(raw: unknown): ContractResult<{ reaction: MindFeedReaction; active: boolean }> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ["body must be an object"] };
  const reaction = safeText(raw.reaction, "reaction", 20, errors) as MindFeedReaction | undefined;
  if (reaction && !(MIND_FEED_REACTIONS as readonly string[]).includes(reaction)) {
    errors.push(`reaction must be one of ${MIND_FEED_REACTIONS.join(", ")}`);
  }
  if (typeof raw.active !== "boolean") errors.push("active must be a boolean");
  if (errors.length || !reaction) return { ok: false, errors: errors.length ? errors : ["reaction is required"] };
  return { ok: true, value: { reaction: reaction!, active: raw.active as boolean } };
}

export function validateCommentInput(raw: unknown): ContractResult<{ body: string }> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ["body must be an object"] };
  const body = safeText(raw.body ?? raw.text, "body", 1000, errors);
  if (errors.length || body === undefined) return { ok: false, errors: errors.length ? errors : ["body is required"] };
  return { ok: true, value: { body: body! } };
}

export function validateBookmarkInput(raw: unknown): ContractResult<{ active: boolean }> {
  const errors: string[] = [];
  if (!isRecord(raw)) return { ok: false, errors: ["body must be an object"] };
  if (typeof raw.active !== "boolean") errors.push("active must be a boolean");
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { active: raw.active as boolean } };
}
