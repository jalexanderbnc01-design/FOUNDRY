/**
 * Student Hub — pure view-model layer (Phase 6B).
 *
 * Maps REAL student-facing API payloads into view models. This module never
 * fetches, never invents data, and never uses simulation rows:
 *   - Any row flagged `isDemo === true` (or `is_demo === 1`) is excluded.
 *   - Official grades are never derived from mastery; mastery is always labelled
 *     as an estimate, not a grade.
 *   - Missing fields stay null so the UI can say "not provided" honestly.
 */

export type SourceState =
  | "loading"
  | "ok"
  | "empty"
  | "partial"
  | "not-connected"
  | "identity-not-configured"
  | "unauthorized"
  | "offline"
  | "error"
  | "stale";

export interface SourceResult<T> {
  state: SourceState;
  data: T | null;
  fetchedAt: number | null;
  detail: string;
}

export const NOT_CONNECTED_COPY = {
  institution: "Institution data is not connected to this deployment.",
  identity: "Student identity is not configured for this deployment.",
  financial: "Financial information is not connected to this institution.",
  actionItems: "Institution action items are not connected.",
  holds: "Holds are not connected to this institution.",
  appointments: "Appointments are not connected to this institution.",
  documents: "Institutional documents are not connected to this institution.",
  personal: "Personal records from the institution are not connected.",
} as const;

/** True when a row is simulation data. These rows must never reach the UI. */
export function isSimulationRow(row: unknown): boolean {
  if (!row || typeof row !== "object") return false;
  const r = row as Record<string, unknown>;
  return r.isDemo === true || r.isDemo === 1 || r.is_demo === 1 || r.is_demo === true;
}

/** Keeps only real rows. `excluded` counts what was removed, for honest copy. */
export function realRows<T>(rows: readonly T[] | null | undefined): { rows: T[]; excluded: number } {
  if (!Array.isArray(rows)) return { rows: [], excluded: 0 };
  const kept = rows.filter((row) => !isSimulationRow(row));
  return { rows: kept, excluded: rows.length - kept.length };
}

/** Classifies a failed HTTP response from a student-scoped route. */
export function classifyFailure(
  status: number,
  body: unknown,
): { state: SourceState; detail: string } {
  const code = body && typeof body === "object" ? (body as { code?: unknown }).code : undefined;
  if (status === 0) return { state: "offline", detail: "The FOUNDRY server did not respond." };
  if (status === 403 && code === "STUDENT_IDENTITY_NOT_CONFIGURED") {
    return { state: "identity-not-configured", detail: NOT_CONNECTED_COPY.identity };
  }
  if (status === 401 || status === 403) {
    return { state: "unauthorized", detail: "You are not authorised to view this student data." };
  }
  if (status === 404) return { state: "not-connected", detail: "This student data source is not available." };
  return { state: "error", detail: `The source could not be loaded (HTTP ${status}).` };
}

// ---------------------------------------------------------------------------
// Courses (real: Phase 3 package courses, identity-gated)
// ---------------------------------------------------------------------------

export interface HubCourse {
  /** Stable selection key: package and package course id. */
  key: string;
  packageId: string;
  packageCourseId: string;
  courseId: string;
  revision: number | null;
  title: string;
  /** Null when the package does not provide a description. */
  description: string | null;
}

export function mapStudentCourses(payload: unknown): HubCourse[] {
  const list = (payload as { courses?: unknown[] } | null)?.courses;
  const { rows } = realRows(Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []);
  return rows
    .map((c) => {
      const packageId = String(c.packageId ?? "");
      const packageCourseId = String(c.packageCourseId ?? "");
      return {
        key: `${packageId}/${packageCourseId}`,
        packageId,
        packageCourseId,
        courseId: String(c.courseId ?? packageCourseId),
        revision: typeof c.revision === "number" ? c.revision : null,
        title: typeof c.title === "string" && c.title.trim() ? c.title : packageCourseId,
        description: typeof c.description === "string" && c.description.trim() ? c.description : null,
      };
    })
    .filter((c) => c.packageId && c.packageCourseId);
}

/**
 * Keeps the selected course when it still exists after a reload, otherwise
 * falls back to the first course. Prevents a stale selection after switching.
 */
export function resolveSelectedCourse(courses: HubCourse[], selectedKey: string | null): HubCourse | null {
  if (courses.length === 0) return null;
  return courses.find((c) => c.key === selectedKey) ?? courses[0];
}

// ---------------------------------------------------------------------------
// Mastery (real: Phase 5 derived estimate — NOT an official grade)
// ---------------------------------------------------------------------------

export interface HubMastery {
  packageId: string;
  objectiveId: string;
  stateLabel: string;
  confidencePercent: number | null;
  evidenceCount: number;
  lastActivityAt: string | null;
  reasons: string[];
  /** Always false: mastery is an estimate and never an official grade. */
  isOfficialGrade: false;
}

/** Exact states emitted by LearningEvidenceService (masteryEngine.ts). */
const MASTERY_STATE_LABELS: Record<string, string> = {
  not_started: "Not started",
  introduced: "Introduced",
  developing: "Developing",
  practicing: "Practising",
  proficient: "Proficient",
  review_needed: "Review needed",
};

export function masteryStateLabel(state: unknown): string {
  if (typeof state !== "string" || !state) return "Not yet estimated";
  return MASTERY_STATE_LABELS[state] ?? state.replace(/_/g, " ");
}

export function mapMastery(payload: unknown): HubMastery[] {
  const list = (payload as { mastery?: unknown[] } | null)?.mastery;
  const { rows } = realRows(Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []);
  return rows.map((r) => ({
    packageId: String(r.packageId ?? ""),
    objectiveId: String(r.objectiveId ?? ""),
    stateLabel: masteryStateLabel(r.state),
    confidencePercent: typeof r.confidence === "number" ? Math.round(r.confidence * 100) : null,
    evidenceCount: typeof r.evidenceCount === "number" ? r.evidenceCount : 0,
    lastActivityAt: typeof r.lastActivityAt === "string" ? r.lastActivityAt : null,
    reasons: Array.isArray(r.reasonCodes) ? r.reasonCodes.map(String) : [],
    isOfficialGrade: false,
  }));
}

// ---------------------------------------------------------------------------
// Recommendations (real: Phase 5 engine, identity-gated)
// ---------------------------------------------------------------------------

export type RecommendationType =
  | "continue_lesson"
  | "review_objective"
  | "practice_objective"
  | "review_prerequisite"
  | "ask_for_help";

const RECOMMENDATION_TYPE_LABELS: Record<string, string> = {
  continue_lesson: "Continue lesson",
  review_objective: "Review objective",
  practice_objective: "Practise objective",
  review_prerequisite: "Review prerequisite",
  ask_for_help: "Ask for help",
};

const REASON_COPY: Record<string, string> = {
  REVIEW_DECAY: "Your understanding of this has faded since you last practised it.",
  MASTERY_DECAYED: "Your understanding of this has faded since you last practised it.",
  RECENT_INCORRECT: "Your recent answers on this were incorrect.",
  NEEDS_PRACTICE: "More practice will help you build this skill.",
  BUILD_MASTERY: "You are part-way through this objective.",
  IN_PROGRESS: "You are part-way through this objective.",
  REPEATED_INCORRECT: "Several attempts have not yet resolved this.",
  NO_RECOVERY: "Several attempts have not yet resolved this.",
};

export function recommendationReason(reasonCodes: readonly string[]): string {
  for (const code of reasonCodes) {
    if (REASON_COPY[code]) return REASON_COPY[code];
  }
  return "Suggested from your recent learning activity.";
}

export function priorityBand(priority: number): "High" | "Medium" | "Low" {
  if (priority >= 85) return "High";
  if (priority >= 60) return "Medium";
  return "Low";
}

export interface HubRecommendation {
  /** Null when the engine did not return an identifier; actions are then disabled. */
  id: string | null;
  packageId: string;
  type: string;
  typeLabel: string;
  targetKind: string;
  targetId: string;
  reason: string;
  priority: number;
  priorityLabel: "High" | "Medium" | "Low";
  supportingEvidenceCount: number;
  updatedAt: string | null;
  canAct: boolean;
}

export function mapRecommendations(payload: unknown): HubRecommendation[] {
  const list = (payload as { recommendations?: unknown[] } | null)?.recommendations;
  const { rows } = realRows(Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []);
  return rows.map((r) => {
    const reasonCodes = Array.isArray(r.reasonCodes) ? r.reasonCodes.map(String) : [];
    const priority = typeof r.priority === "number" ? r.priority : 0;
    // The real contract field is recommendationId (LearningEvidenceService.recommendations).
    const id = typeof r.recommendationId === "string" && r.recommendationId ? r.recommendationId : null;
    const type = String(r.type ?? "");
    return {
      id,
      packageId: String(r.packageId ?? ""),
      type,
      typeLabel: RECOMMENDATION_TYPE_LABELS[type] ?? "Recommendation",
      targetKind: String(r.targetKind ?? ""),
      targetId: String(r.targetId ?? ""),
      reason: recommendationReason(reasonCodes),
      priority,
      priorityLabel: priorityBand(priority),
      supportingEvidenceCount: Array.isArray(r.evidenceRefs) ? r.evidenceRefs.length : 0,
      updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : null,
      canAct: id !== null,
    };
  });
}

// ---------------------------------------------------------------------------
// Assignments — submission and overdue presentation
// ---------------------------------------------------------------------------

export type SubmissionState = "not-submitted" | "submitted" | "graded" | "unavailable";

export interface AssignmentPresentation {
  submission: string;
  overdue: boolean;
  dueLabel: string;
}

/**
 * Presents an official assignment. Submission is only shown from an explicit
 * submission state. It is never inferred from lesson engagement.
 */
export function presentAssignment(
  submission: SubmissionState,
  dueAt: number | null,
  now: number,
): AssignmentPresentation {
  const submissionLabel: Record<SubmissionState, string> = {
    "not-submitted": "Not submitted",
    submitted: "Submitted",
    graded: "Graded",
    unavailable: "Submission status unavailable",
  };
  const overdue = dueAt !== null && submission === "not-submitted" && dueAt < now;
  return {
    submission: submissionLabel[submission],
    overdue,
    dueLabel: dueAt === null ? "No due date provided" : new Date(dueAt).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Mind Feed (real: identity-gated published posts)
// ---------------------------------------------------------------------------

export interface HubFeedPost {
  postId: string;
  courseId: string;
  title: string;
  body: string;
  authorDisplayName: string;
  isSlateAi: boolean;
  /** Shown whenever Slate AI authored the post, or the post carries a disclosure. */
  disclosure: string | null;
  publishedAt: string;
  personalized: boolean;
}

export function mapFeedPosts(payload: unknown): { posts: HubFeedPost[]; dropped: number } {
  const list = (payload as { posts?: unknown[] } | null)?.posts;
  const raw = Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
  const posts: HubFeedPost[] = [];
  let dropped = 0;
  for (const p of raw) {
    if (isSimulationRow(p)) { dropped += 1; continue; }
    // A post without a real publish timestamp or author identity is not shown.
    if (typeof p.publishedAt !== "string" || !p.publishedAt || typeof p.authorDisplayName !== "string") {
      dropped += 1;
      continue;
    }
    const isSlateAi = p.authorType === "slate_ai_teacher";
    posts.push({
      postId: String(p.postId ?? ""),
      courseId: String(p.courseId ?? ""),
      title: String(p.title ?? ""),
      body: String(p.body ?? ""),
      authorDisplayName: p.authorDisplayName,
      isSlateAi,
      disclosure:
        typeof p.automationDisclosure === "string" && p.automationDisclosure
          ? p.automationDisclosure
          : isSlateAi
            ? "Generated by Slate AI automation."
            : null,
      publishedAt: p.publishedAt,
      personalized: p.personalized === true,
    });
  }
  return { posts, dropped };
}

// ---------------------------------------------------------------------------
// Lesson structure (real: StudentPackageService.structure, identity-gated)
// Contract: { ok, studentId, institutionId, packageId, currentRevision,
//   package: { revision, title, description, courses, objectives,
//              lessons: [{ id, courseId, moduleId, chapterId, title,
//                          learningObjectives, prerequisiteLessonRefs }], ... } }
// ---------------------------------------------------------------------------

export interface HubLesson {
  id: string;
  courseId: string;
  title: string;
  objectiveIds: string[];
  prerequisiteLessonIds: string[];
}

export interface HubLessonStructure {
  packageId: string | null;
  currentRevision: number | null;
  lessons: HubLesson[];
}

export function mapLessonStructure(payload: unknown): HubLessonStructure {
  const body = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const pkg = (body.package && typeof body.package === "object" ? body.package : {}) as Record<string, unknown>;
  const raw = Array.isArray(pkg.lessons) ? (pkg.lessons as Array<Record<string, unknown>>) : [];
  const { rows } = realRows(raw);
  return {
    packageId: typeof body.packageId === "string" ? body.packageId : null,
    currentRevision: typeof body.currentRevision === "number" ? body.currentRevision : null,
    lessons: rows
      .filter((l) => typeof l.id === "string" && l.id)
      .map((l) => ({
        id: String(l.id),
        courseId: String(l.courseId ?? ""),
        title: typeof l.title === "string" && l.title.trim() ? l.title : String(l.id),
        objectiveIds: Array.isArray(l.learningObjectives) ? l.learningObjectives.map(String) : [],
        prerequisiteLessonIds: Array.isArray(l.prerequisiteLessonRefs) ? l.prerequisiteLessonRefs.map(String) : [],
      })),
  };
}
