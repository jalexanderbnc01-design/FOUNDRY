/**
 * CONNECT-02 — FOUNDRY Class ↔ FOUNDRY academic record sync.
 *
 * FOUNDRY's SharedDatabase is the academic record authority. This module reads
 * authoritative records through Slate's read-only academic proxy
 * (`/slate-api/api/education/academic/*` → Slate :3002 → FOUNDRY :3210) and maps
 * them into the classroom view-model. It never writes academic records.
 *
 * Preservation rules (see ClassroomContext SYNC_ACADEMIC):
 *  - Courses created locally by the user (`origin: 'local'`) are always kept.
 *  - Courses the user edited (`userEdited`) keep their local record + children.
 *  - Demonstration seed records are replaced by synchronized records.
 *  - When Slate/FOUNDRY is unreachable the fetch fails and nothing changes —
 *    standalone mode is fully preserved.
 */
import { seedCourses, createDefaultModules } from './data';
import type {
  Assessment,
  Assignment,
  Chapter,
  Course,
  CourseResource,
  LearningActivity,
  Lesson,
  StudentPerformance,
} from './types';

export interface FoundryAcademicSnapshot {
  courses: any[];
  lessonPlans: any[];
  assignments: any[];
  studySessions: any[];
  tasks?: any[];
}

export interface SyncedAcademicData {
  courses: Course[];
  chapters: Chapter[];
  lessons: Lesson[];
  assignments: Assignment[];
  resources: CourseResource[];
  activities: LearningActivity[];
  assessments: Assessment[];
  performance: StudentPerformance[];
}

const ACADEMIC_API_BASE = '/slate-api/api/education/academic';

const SEED_COURSE_IDS = new Set(seedCourses.map(course => course.id));
export const isSeedCourseId = (id: string) => SEED_COURSE_IDS.has(id);

const ICONS = ['📘', '📐', '📊', '🧬', '✏️', '🖥️', '🎨', '📈', '🔬', '📚'];
const ACCENTS = ['moss', 'ocean', 'clay', 'plum', 'honey'];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
}

function courseIcon(course: any): string {
  const key = `${course.category || ''} ${course.code || ''} ${course.name || ''}`.toLowerCase();
  if (/design|art|visual/.test(key)) return '🎨';
  if (/data|stat|math|algebra/.test(key)) return '📊';
  if (/bio|sci|chem|phys|ecolog/.test(key)) return '🧬';
  if (/comp|cs|tech|engineer|architect/.test(key)) return '🖥️';
  if (/write|eng|comm|human/.test(key)) return '✏️';
  return ICONS[hashString(key || 'course') % ICONS.length];
}

function courseAccent(course: any): string {
  const color = typeof course.color === 'string' ? course.color : '';
  // Map common FOUNDRY course colors onto the classroom accent palette.
  if (/^#3b82f6|blue/i.test(color)) return 'ocean';
  if (/^#10b981|green|emerald/i.test(color)) return 'moss';
  if (/^#f59e0b|amber|orange/i.test(color)) return 'honey';
  if (/^#8b5cf6|purple|violet/i.test(color)) return 'plum';
  if (/^#ef4444|red|rose/i.test(color)) return 'clay';
  return ACCENTS[hashString(course.id || course.code || 'course') % ACCENTS.length];
}

function mapStatus(status: unknown, kind: 'assignment' | 'lesson' | 'activity' | 'assessment'): string {
  const s = typeof status === 'string' ? status.toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (kind === 'assignment') {
    if (s === 'submitted' || s === 'completed' || s === 'graded') return 'submitted';
    if (s === 'in_progress' || s === 'active') return 'in-progress';
    return 'not-started';
  }
  if (s === 'complete' || s === 'completed' || s === 'done') return 'complete';
  if (s === 'in_progress' || s === 'in-progress') return 'in-progress';
  return 'not-started';
}

function lessonType(category: unknown): Lesson['type'] {
  const c = typeof category === 'string' ? category.toLowerCase() : '';
  if (/video|lecture|recorded/.test(c)) return 'Video';
  if (/workshop|lab|project|build|deliverable/.test(c)) return 'Workshop';
  if (/discussion|seminar|review/.test(c)) return 'Discussion';
  return 'Reading';
}

function parseDurationMinutes(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
  if (typeof value === 'string') {
    const m = value.trim().match(/^(\d+(?:\.\d+)?)\s*(m|min|mins|minutes?|h|hr|hrs|hours?|w|wk|weeks?)?$/i);
    if (m) {
      const n = parseFloat(m[1]);
      const unit = (m[2] || 'm').toLowerCase();
      if (unit.startsWith('h')) return Math.round(n * 60);
      if (unit.startsWith('w')) return Math.round(n * 45); // rough weekly-block estimate
      return Math.round(n);
    }
  }
  return 30;
}

function isoOrFallback(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const t = typeof value === 'number' && Number.isFinite(value) ? value : Date.now();
  return new Date(t).toISOString().slice(0, 10);
}

function materialTitle(material: unknown): string {
  if (typeof material === 'string') return material;
  if (material && typeof material === 'object') {
    const m = material as Record<string, unknown>;
    return String(m['title'] || m['name'] || m['label'] || 'Course material');
  }
  return 'Course material';
}

function materialDetail(material: unknown): string {
  if (material && typeof material === 'object') {
    const m = material as Record<string, unknown>;
    const parts = [m['kind'], m['type'], m['url'] ? 'linked resource' : null].filter(Boolean);
    if (parts.length) return parts.map(String).join(' · ');
  }
  return 'FOUNDRY course material';
}

/**
 * Map a FOUNDRY academic snapshot into classroom collections.
 * Pure function — deterministic, unit-testable with fixture data.
 */
export function mapFoundryAcademic(snapshot: FoundryAcademicSnapshot): SyncedAcademicData {
  const foundryCourses = Array.isArray(snapshot.courses) ? snapshot.courses : [];
  const lessonPlans = Array.isArray(snapshot.lessonPlans) ? snapshot.lessonPlans : [];
  const assignments = Array.isArray(snapshot.assignments) ? snapshot.assignments : [];
  const studySessions = Array.isArray(snapshot.studySessions) ? snapshot.studySessions : [];

  // Children are scoped to courses that will actually appear in the classroom
  // (active !== false), so inactive courses don't leak orphaned records.
  const validCourseIds = new Set(
    foundryCourses.filter((c: any) => c && c.active !== false).map((c: any) => String(c?.id || '')).filter(Boolean)
  );
  const inScope = (courseId: unknown) => validCourseIds.has(String(courseId || ''));

  const courses: Course[] = foundryCourses
    .filter((c: any) => c && (c.active !== false))
    .map((c: any) => {
      const grade = typeof c.currentGrade === 'number' ? c.currentGrade : null;
      return {
        id: String(c.id),
        origin: 'foundry' as const,
        title: String(c.name || c.code || 'Untitled course'),
        code: String(c.code || c.id || 'COURSE'),
        description: String(c.description || [c.term, c.credits ? `${c.credits} credits` : null, c.location].filter(Boolean).join(' · ') || 'Synced from FOUNDRY.'),
        instructor: String(c.instructor || 'FOUNDRY'),
        icon: courseIcon(c),
        accent: courseAccent(c),
        wallpaper: seedCourses[0]?.wallpaper || '',
        theme: 'frosted' as const,
        layout: 'grid' as const,
        progress: grade !== null ? Math.max(0, Math.min(100, Math.round(grade))) : 0,
        modules: createDefaultModules(),
        createdAt: typeof c.createdAt === 'number' ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
      };
    });

  const chapters: Chapter[] = [];
  const lessons: Lesson[] = [];
  const resources: CourseResource[] = [];

  lessonPlans.filter((p: any) => p && inScope(p.courseId)).forEach((plan: any, index: number) => {
    const chapterId = `ch-${plan.id}`;
    const objectives = Array.isArray(plan.objectives) ? plan.objectives.filter((o: unknown) => typeof o === 'string') : [];
    chapters.push({
      id: chapterId,
      courseId: String(plan.courseId),
      title: String(plan.title || 'Lesson plan'),
      summary: objectives.slice(0, 2).join(' · ') || 'Synced lesson plan from FOUNDRY.',
      position: index + 1,
    });

    const activities = Array.isArray(plan.activities) ? plan.activities : [];
    if (activities.length === 0) {
      lessons.push({
        id: `les-${plan.id}`,
        courseId: String(plan.courseId),
        chapterId,
        title: String(plan.title || 'Lesson'),
        duration: 30,
        status: 'not-started',
        type: 'Reading',
        position: 1,
      });
    } else {
      activities.forEach((act: any, actIndex: number) => {
        const actId = act && typeof act === 'object' ? String(act.id || `act-${actIndex}`) : `act-${actIndex}`;
        lessons.push({
          id: `les-${actId}`,
          courseId: String(plan.courseId),
          chapterId,
          title: String(act?.title || `Activity ${actIndex + 1}`),
          duration: parseDurationMinutes(act?.duration),
          status: mapStatus(act?.done === true ? 'complete' : act?.status, 'lesson') as Lesson['status'],
          type: lessonType(act?.category),
          position: actIndex + 1,
        });
      });
    }

    const materials = Array.isArray(plan.materials) ? plan.materials : [];
    materials.forEach((material: unknown, matIndex: number) => {
      resources.push({
        id: `res-${plan.id}-${matIndex}`,
        courseId: String(plan.courseId),
        chapterId,
        title: materialTitle(material),
        kind: 'Link',
        detail: materialDetail(material),
      });
    });
  });

  const mappedAssignments: Assignment[] = assignments
    .filter((a: any) => a && inScope(a.courseId))
    .map((a: any) => ({
      id: String(a.id),
      courseId: String(a.courseId),
      title: String(a.title || 'Assignment'),
      dueDate: isoOrFallback(a.dueDate || a.due_date),
      points: typeof a.points === 'number' && a.points > 0 ? a.points : 100,
      status: mapStatus(a.status, 'assignment') as Assignment['status'],
      description: String(a.description || a.dueLabel || 'Synced assignment from FOUNDRY.'),
    }));

  // Learning activities: FOUNDRY tasks become practice activities.
  const mappedActivities: LearningActivity[] = (Array.isArray(snapshot.tasks) ? snapshot.tasks : [])
    .filter((t: any) => t && inScope(t.courseId))
    .slice(0, 60)
    .map((t: any) => ({
      id: `act-${t.id}`,
      courseId: String(t.courseId),
      title: String(t.title || 'Study task'),
      kind: 'Reflection' as const,
      duration: 15,
      status: (t.status === 'completed' ? 'complete' : 'available') as LearningActivity['status'],
    }));

  // Assessments stay empty for synced courses unless FOUNDRY exposes quiz data;
  // the UI already renders a friendly empty state.
  const mappedAssessments: Assessment[] = [];

  // Performance: aggregate study sessions per course.
  const byCourse = new Map<string, any[]>();
  studySessions.filter((s: any) => s && inScope(s.courseId)).forEach((s: any) => {
    const key = String(s.courseId);
    byCourse.set(key, [...(byCourse.get(key) || []), s]);
  });
  const performance: StudentPerformance[] = Array.from(byCourse.entries()).map(([courseId, sessions]) => {
    const scores = sessions.map((s: any) => (typeof s.score === 'number' ? s.score : null)).filter((v): v is number => v !== null);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    return {
      id: `perf-${courseId}`,
      courseId,
      student: 'Student',
      progress: Math.max(0, Math.min(100, avg)),
      score: avg,
      submissions: sessions.length,
      trend: 'steady' as const,
    };
  });

  return {
    courses,
    chapters,
    lessons,
    assignments: mappedAssignments,
    resources,
    activities: mappedActivities,
    assessments: mappedAssessments,
    performance,
  };
}

/**
 * Fetch the authoritative academic snapshot via Slate's read-only proxy.
 * Throws when Slate/FOUNDRY is unreachable — callers keep local data.
 */
export async function fetchFoundryAcademicSnapshot(fetchImpl: typeof fetch = fetch): Promise<FoundryAcademicSnapshot> {
  const get = async (path: string) => {
    const res = await fetchImpl(`${ACADEMIC_API_BASE}${path}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`ACADEMIC_READ_${res.status}`);
    const body = await res.json().catch(() => null);
    if (!body || body.ok === false) throw new Error(body?.error || 'ACADEMIC_READ_FAILED');
    return body;
  };
  const [courses, lessonPlans, assignments, studySessions, tasks] = await Promise.all([
    get('/courses'),
    get('/lesson-plans'),
    get('/assignments'),
    get('/study-sessions'),
    get('/tasks').catch(() => ({ tasks: [] })),
  ]);
  return {
    courses: courses?.courses || [],
    lessonPlans: lessonPlans?.lessonPlans || [],
    assignments: assignments?.assignments || [],
    studySessions: studySessions?.sessions || [],
    tasks: tasks?.tasks || [],
  };
}

/**
 * Optional migration path (prepared, not executed): converts local-only
 * classroom courses into FOUNDRY `/api/academic/courses` POST payloads.
 * Returns null for courses that already originate from FOUNDRY.
 */
export function buildCourseMigrationPayload(course: Course): Record<string, unknown> | null {
  if (course.origin === 'foundry') return null;
  return {
    code: course.code || 'LOCAL',
    name: course.title,
    term: 'Local',
    instructor: course.instructor,
    description: course.description,
    color: undefined,
    credits: 3,
    isDemo: false,
  };
}
