/**
 * CONNECT-03 — FOUNDRY Notebook academic integration.
 *
 * Read-only view of FOUNDRY's authoritative academic records through Slate's
 * allowlisted academic proxy (`/slate-api/api/education/academic/*`), plus the
 * association model that links notebook Pages to stable academic IDs.
 *
 * Ownership rules:
 *  - FOUNDRY owns academic records; this module never writes them.
 *  - The notebook owns its pages/documents/artifacts (localStorage + IndexedDB).
 *  - Associations are references only — no academic content is duplicated.
 *  - `local:` / `class:`-prefixed context refs belong to other apps and are
 *    ignored here, matching the FOUNDRY-side guard.
 */
import {
  createBlock,
  newId,
  type Page,
  type PageAcademicRef,
  type WorkspaceColumn,
} from "@/lib/blocks";
import { createEmptyWhiteboard } from "@/lib/whiteboard";

export const ACADEMIC_API_BASE = "/slate-api/api/education/academic";

export interface AcademicCourse {
  id: string;
  code?: string | undefined;
  name?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  instructor?: string | undefined;
  term?: string | undefined;
  credits?: number | undefined;
  active?: boolean | undefined;
  is_demo?: boolean | undefined;
  isDemo?: boolean | undefined;
  currentGrade?: number | undefined;
  [key: string]: unknown;
}

export interface AcademicLessonPlan {
  id: string;
  title?: string | undefined;
  courseId?: string | undefined;
  objectives?: unknown;
  activities?: unknown;
  materials?: unknown;
  is_demo?: boolean | undefined;
  isDemo?: boolean | undefined;
  [key: string]: unknown;
}

export interface AcademicAssignment {
  id: string;
  title?: string | undefined;
  courseId?: string | undefined;
  dueDate?: string | undefined;
  due_date?: string | undefined;
  points?: number | undefined;
  status?: string | undefined;
  description?: string | undefined;
  is_demo?: boolean | undefined;
  isDemo?: boolean | undefined;
  [key: string]: unknown;
}

export interface AcademicExam {
  id: string;
  title?: string | undefined;
  courseId?: string | undefined;
  kind?: string | undefined;
  date?: string | undefined;
  dateLabel?: string | undefined;
  weight?: number | undefined;
  isDemo?: boolean | undefined;
  [key: string]: unknown;
}

export interface AcademicSnapshot {
  courses: AcademicCourse[];
  lessonPlans: AcademicLessonPlan[];
  assignments: AcademicAssignment[];
  exams: AcademicExam[];
}

export interface EducationContextLike {
  courseId?: string | null | undefined;
  classId?: string | null | undefined;
  lessonId?: string | null | undefined;
  assignmentId?: string | null | undefined;
  sessionId?: string | null | undefined;
  [key: string]: unknown;
}

/* ------------------------------ fetching ------------------------------ */

async function getJson(path: string, fetchImpl: typeof fetch): Promise<any> {
  const res = await fetchImpl(`${ACADEMIC_API_BASE}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`ACADEMIC_READ_${res.status}`);
  const body = await res.json().catch(() => null);
  if (!body || body.ok === false) throw new Error(body?.error || "ACADEMIC_READ_FAILED");
  return body;
}

/**
 * Fetch the authoritative academic snapshot via Slate's read-only proxy.
 * Throws when Slate/FOUNDRY is unreachable — callers keep local state.
 */
export async function fetchAcademicSnapshot(
  fetchImpl: typeof fetch = fetch,
): Promise<AcademicSnapshot> {
  const [courses, lessonPlans, assignments, exams] = await Promise.all([
    getJson("/courses", fetchImpl),
    getJson("/lesson-plans", fetchImpl),
    getJson("/assignments", fetchImpl),
    getJson("/exams", fetchImpl).catch(() => ({ exams: [] })),
  ]);
  return {
    courses: Array.isArray(courses?.courses) ? courses.courses : [],
    lessonPlans: Array.isArray(lessonPlans?.lessonPlans) ? lessonPlans.lessonPlans : [],
    assignments: Array.isArray(assignments?.assignments) ? assignments.assignments : [],
    exams: Array.isArray(exams?.exams) ? exams.exams : [],
  };
}

/* --------------------------- reference helpers ------------------------ */

/** `local:`/`class:` refs are owned by FOUNDRY Class — never treated as FOUNDRY academic IDs. */
export function isExternalAcademicRef(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && !id.startsWith("local:") && !id.startsWith("class:");
}

export function courseDisplayName(course: AcademicCourse | undefined, fallbackId: string): string {
  if (!course) return fallbackId;
  const name = course.name || course.title || course.code || fallbackId;
  const code = course.code && course.code !== name ? ` — ${course.code}` : "";
  return `${name}${code}`;
}

/**
 * Courses shown in the connected academic view: active FOUNDRY records.
 * `isDemo` marks seed provenance in FOUNDRY (the user's active course CS-304
 * carries it too), so it is NOT a visibility filter — `active !== false` is,
 * matching the CONNECT-02 Class sync semantics exactly.
 */
export function visibleAcademicCourses(snapshot: AcademicSnapshot | null): AcademicCourse[] {
  if (!snapshot) return [];
  return snapshot.courses.filter((c) => c && c.active !== false);
}

// Child records follow the same scope rule as CONNECT-02 Class sync:
// everything attached to a visible (active) course is part of the synced
// academic view. FOUNDRY's isDemo flag denotes seed provenance, not validity.
export function lessonsForCourse(snapshot: AcademicSnapshot | null, courseId: string): AcademicLessonPlan[] {
  return (snapshot?.lessonPlans ?? []).filter((p) => p && p.courseId === courseId);
}

export function assignmentsForCourse(snapshot: AcademicSnapshot | null, courseId: string): AcademicAssignment[] {
  return (snapshot?.assignments ?? []).filter((a) => a && a.courseId === courseId);
}

export function examsForCourse(snapshot: AcademicSnapshot | null, courseId: string): AcademicExam[] {
  return (snapshot?.exams ?? []).filter((e) => e && e.courseId === courseId);
}

/* ------------------------- association model -------------------------- */

/**
 * Stable dedupe key for an academic association. Mirrors the page's own refs
 * so `findAcademicPage` and `ensureAcademicPage` never create duplicates.
 */
export function academicKey(ref: PageAcademicRef): string {
  if (ref.assignmentId) return `assignment:${ref.assignmentId}`;
  if (ref.examId) return `exam:${ref.examId}`;
  if (ref.lessonId) return `lesson:${ref.courseId ?? ""}:${ref.lessonId}`;
  if (ref.courseId) return `course:${ref.courseId}`;
  return "";
}

function refMatches(page: Page, ref: PageAcademicRef): boolean {
  const a = page.academic;
  if (!a) return false;
  if (ref.assignmentId) return a.assignmentId === ref.assignmentId;
  if (ref.examId) return a.examId === ref.examId;
  if (ref.lessonId) {
    return a.lessonId === ref.lessonId && (!ref.courseId || a.courseId === ref.courseId);
  }
  if (ref.courseId) {
    // Course notebook: matches the course-level page only (no lesson/assignment scope).
    return a.courseId === ref.courseId && !a.lessonId && !a.assignmentId && !a.examId;
  }
  return false;
}

/** Find the existing page associated with an academic reference, if any. */
export function findAcademicPage(pages: Page[], ref: PageAcademicRef): Page | undefined {
  if (!academicKey(ref)) return undefined;
  return pages.find((p) => refMatches(p, ref));
}

export interface AcademicPageMeta {
  title: string;
  icon?: string;
  courseId?: string | undefined;
  classId?: string | undefined;
  sessionId?: string | undefined;
  resourceIds?: string[] | undefined;
}

/**
 * Build the academic ref stored on a new page. `notebookId` is the page's own
 * stable ID — pages are never duplicated for the same academic key.
 */
export function buildPageAcademicRef(ref: PageAcademicRef, meta: AcademicPageMeta, pageId: string): PageAcademicRef {
  return {
    ...(ref.courseId ? { courseId: ref.courseId } : {}),
    ...(ref.classId || meta.classId ? { classId: ref.classId ?? meta.classId } : {}),
    ...(ref.lessonId ? { lessonId: ref.lessonId } : {}),
    ...(ref.assignmentId ? { assignmentId: ref.assignmentId } : {}),
    ...(ref.examId ? { examId: ref.examId } : {}),
    ...(meta.sessionId ? { sessionId: meta.sessionId } : {}),
    ...(meta.resourceIds?.length ? { resourceIds: [...meta.resourceIds] } : {}),
    notebookId: pageId,
  };
}

function pageColumnsFor(title: string): WorkspaceColumn[] {
  return [
    {
      id: newId(),
      title: "Notes",
      width: 420,
      blocks: [createBlock("h1", { text: title }), createBlock("text")],
    },
    {
      id: newId(),
      title: "References",
      width: 420,
      blocks: [createBlock("text")],
    },
  ];
}

/**
 * Return the associated page or a freshly built (not yet inserted) page.
 * Callers must only invoke this from an explicit user action — the function
 * itself never mutates `pages`.
 */
export function ensureAcademicPage(
  pages: Page[],
  ref: PageAcademicRef,
  meta: AcademicPageMeta,
): { page: Page; created: boolean } {
  const existing = findAcademicPage(pages, ref);
  if (existing) return { page: existing, created: false };

  const now = Date.now();
  const id = newId();
  const page: Page = {
    id,
    title: meta.title.trim() || "Untitled",
    icon: meta.icon ?? "🎓",
    updated: now,
    createdAt: now,
    academic: buildPageAcademicRef(ref, meta, id),
    layout: { columns: pageColumnsFor(meta.title) },
    workspaceMode: "notebook",
    whiteboard: createEmptyWhiteboard(),
  };
  return { page, created: true };
}

/**
 * Convert a shared education context into an academic page reference.
 * Returns null for empty or externally-owned (`local:`/`class:`) course refs.
 */
export function contextToAcademicRef(ctx: EducationContextLike | null | undefined): PageAcademicRef | null {
  if (!ctx) return null;
  const courseId = isExternalAcademicRef(ctx.courseId) ? ctx.courseId : null;
  if (!courseId) return null;
  const ref: PageAcademicRef = { courseId };
  if (typeof ctx.classId === "string" && ctx.classId) ref.classId = ctx.classId;
  if (typeof ctx.lessonId === "string" && ctx.lessonId) ref.lessonId = ctx.lessonId;
  if (isExternalAcademicRef(ctx.assignmentId)) ref.assignmentId = ctx.assignmentId;
  if (typeof ctx.sessionId === "string" && ctx.sessionId) ref.sessionId = ctx.sessionId;
  return ref;
}

/** Human-readable label for a context-derived association. */
export function describeAcademicRef(
  ref: PageAcademicRef,
  snapshot: AcademicSnapshot | null,
): { title: string; subtitle: string; kind: "course" | "lesson" | "assignment" | "exam" } {
  const course = snapshot?.courses.find((c) => c.id === ref.courseId);
  const courseLabel = courseDisplayName(course, ref.courseId ?? "Course");
  if (ref.assignmentId) {
    const a = snapshot?.assignments.find((x) => x.id === ref.assignmentId);
    return { title: a?.title || ref.assignmentId, subtitle: `${courseLabel} · Assignment`, kind: "assignment" };
  }
  if (ref.examId) {
    const e = snapshot?.exams.find((x) => x.id === ref.examId);
    return { title: e?.title || ref.examId, subtitle: `${courseLabel} · Exam`, kind: "exam" };
  }
  if (ref.lessonId) {
    const l = snapshot?.lessonPlans.find((x) => x.id === ref.lessonId);
    return { title: l?.title || ref.lessonId, subtitle: `${courseLabel} · Lesson`, kind: "lesson" };
  }
  return { title: courseLabel, subtitle: "Course notebook", kind: "course" };
}
