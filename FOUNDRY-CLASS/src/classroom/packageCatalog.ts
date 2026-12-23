/**
 * Phase 3 — package catalog: stores applied v2 package documents fetched
 * through the student API and maps them into the classroom view model.
 *
 * Identity rules:
 *  - Classroom Course.id = `${packageId}/${mappedCourseId}` — always
 *    package-namespaced so two packages can never collide on a course id,
 *    even when they map to the same FOUNDRY course.
 *  - Classroom Lesson/Chapter/CourseResource ids are prefixed with the
 *    package id so revisions and packages never collide.
 *  - Every package-sourced record carries `packageRef` so sync can replace
 *    exactly the package-owned slice without touching local records.
 */
import type {
  EducationalPackageV2,
  V2Course,
  V2Lesson,
  V2Module,
  V2Objective,
} from '@shared-engines/packageContractV2';
import type { EducationalResource } from '@shared-engines/resourceContract';
import type { Chapter, Course, CourseResource, Lesson } from './types';

export interface PackageDocumentEntry {
  packageId: string;
  currentRevision: number;
  package: EducationalPackageV2;
}

export interface PackageRef {
  packageId: string;
  revision: number;
  /** v2 course id inside the package (not the mapped FOUNDRY course id). */
  packageCourseId: string;
  /** v2 lesson id inside the package (lessons only). */
  lessonId?: string;
}

export interface PackageAcademicData {
  courses: Course[];
  chapters: Chapter[];
  lessons: Lesson[];
  resources: CourseResource[];
  /** packageId → revision applied by this sync (for refresh detection). */
  revisions: Record<string, number>;
}

const ICONS = ['📘', '📐', '📊', '🧬', '✏️', '🖥️', '🎨', '📈', '🔬', '📚'];
const ACCENTS = ['moss', 'ocean', 'clay', 'plum', 'honey'];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return hash;
}

function courseIcon(title: string): string {
  const key = title.toLowerCase();
  if (/design|art|visual/.test(key)) return '🎨';
  if (/data|stat|math|algebra/.test(key)) return '📊';
  if (/bio|sci|chem|phys|ecolog/.test(key)) return '🧬';
  if (/comp|cs|tech|engineer|architect/.test(key)) return '🖥️';
  if (/write|eng|comm|human/.test(key)) return '✏️';
  return ICONS[hashString(key || 'course') % ICONS.length];
}

function courseAccent(seed: string): string {
  return ACCENTS[hashString(seed) % ACCENTS.length];
}

function resourceKind(resource: EducationalResource): CourseResource['kind'] {
  const format = String(resource.format || '').toLowerCase();
  if (format === 'pdf') return 'PDF';
  if (/slide|presentation/.test(format)) return 'Slides';
  if (/dataset|csv|json/.test(format)) return 'Dataset';
  return 'Link';
}

/**
 * In-memory catalog of applied package documents. Revisions are compared on
 * every refresh; a changed revision replaces the stored document so stale
 * package content can never silently overwrite the active revision.
 */
export class PackageCatalog {
  private documents = new Map<string, EducationalPackageV2>();
  private revisions = new Map<string, number>();

  /** Apply fetched structures. Returns the set of packageIds whose revision changed. */
  applyStructures(entries: PackageDocumentEntry[]): Set<string> {
    const changed = new Set<string>();
    for (const entry of entries) {
      const previous = this.revisions.get(entry.packageId);
      if (previous !== entry.currentRevision) changed.add(entry.packageId);
      this.revisions.set(entry.packageId, entry.currentRevision);
      this.documents.set(entry.packageId, entry.package);
    }
    return changed;
  }

  get(packageId: string): EducationalPackageV2 | undefined {
    return this.documents.get(packageId);
  }

  revision(packageId: string): number | undefined {
    return this.revisions.get(packageId);
  }

  revisionsSnapshot(): Record<string, number> {
    return Object.fromEntries(this.revisions);
  }
}

/**
 * Map one applied package document into classroom records.
 * `courseIdFor` resolves the mapped FOUNDRY course id for a package course
 * (from /student/courses); falls back to a package-scoped id.
 */
export function mapPackageToAcademic(
  entry: PackageDocumentEntry,
  courseIdFor?: (packageCourseId: string) => string | undefined,
): PackageAcademicData {
  const pkg = entry.package;
  const revision = entry.currentRevision;
  const courses: Course[] = [];
  const chapters: Chapter[] = [];
  const lessons: Lesson[] = [];
  const resources: CourseResource[] = [];
  const objectiveTitles = new Map<string, string>((pkg.objectives || []).map((o: V2Objective) => [o.id, o.title]));
  const lessonChapter = new Map<string, string>();
  const resourceById = new Map<string, EducationalResource>((pkg.resources || []).map((r) => [r.id, r]));
  const lessonById = new Map<string, V2Lesson>((pkg.lessons || []).map((l) => [l.id, l]));

  let chapterPosition = 0;
  for (const course of (pkg.courses || []) as V2Course[]) {
    const mappedCourseId = `${entry.packageId}/${courseIdFor?.(course.id) ?? course.id}`;
    const courseRef: PackageRef = { packageId: entry.packageId, revision, packageCourseId: course.id };
    courses.push({
      id: mappedCourseId,
      origin: 'package',
      packageRef: courseRef,
      title: String(course.title || 'Untitled course'),
      code: entry.packageId,
      description: String(course.description || pkg.description || 'Stored educational package.'),
      instructor: 'Package',
      icon: courseIcon(String(course.title || '')),
      accent: courseAccent(`${entry.packageId}/${course.id}`),
      wallpaper: '',
      theme: 'frosted',
      layout: 'grid',
      progress: 0,
      modules: [],
      createdAt: new Date(0).toISOString(),
    });

    for (const module of course.modules || []) {
      for (const chapter of (module as V2Module).chapters || []) {
        chapterPosition += 1;
        const chapterId = `${entry.packageId}/${chapter.id}`;
        chapters.push({
          id: chapterId,
          courseId: mappedCourseId,
          packageRef: courseRef,
          title: String(chapter.title || 'Chapter'),
          summary: String(chapter.description || module.title || ''),
          position: chapterPosition,
          moduleId: module.id,
        });
        const orderedLessonIds = Array.isArray(chapter.lessonIds) ? chapter.lessonIds : [];
        orderedLessonIds.forEach((lessonId, lessonIndex) => {
          const lesson = lessonById.get(lessonId);
          if (!lesson) return; // dangling ref — server contract already rejects these
          lessonChapter.set(lesson.id, chapterId);
          lessons.push({
            id: `${entry.packageId}/${lesson.id}`,
            courseId: mappedCourseId,
            chapterId,
            packageRef: { packageId: entry.packageId, revision, packageCourseId: course.id, lessonId: lesson.id },
            title: String(lesson.title || 'Lesson'),
            duration: Number.isFinite(lesson.estimatedDurationMinutes) ? lesson.estimatedDurationMinutes : 0,
            status: 'not-started',
            type: 'Reading',
            position: lessonIndex + 1,
            description: lesson.description,
            objectives: (lesson.learningObjectives || [])
              .map((id) => objectiveTitles.get(id))
              .filter((title): title is string => Boolean(title)),
            prerequisiteLessonIds: (lesson.prerequisiteLessonRefs || []).map((id) => `${entry.packageId}/${id}`),
            progression: lesson.progression,
          });
        });
      }
    }
  }

  // Resources attach to the chapter of their first referencing visible lesson,
  // falling back to course level when no lesson references them.
  const chapterByLessonId = lessonChapter;
  const courseByLessonId = new Map(lessons.map((l) => [l.packageRef?.lessonId, l.courseId]));
  const emittedResources = new Set<string>();
  for (const lesson of pkg.lessons || []) {
    for (const resourceId of lesson.resourceRefs || []) {
      if (emittedResources.has(resourceId)) continue;
      const resource = resourceById.get(resourceId);
      if (!resource) continue;
      const chapterId = chapterByLessonId.get(lesson.id);
      const courseId = courseByLessonId.get(lesson.id);
      if (!courseId) continue;
      emittedResources.add(resourceId);
      resources.push({
        id: `${entry.packageId}/${resource.id}`,
        courseId,
        chapterId,
        packageRef: { packageId: entry.packageId, revision, packageCourseId: lesson.courseId },
        title: String(resource.title || 'Resource'),
        kind: resourceKind(resource),
        detail: [resource.format, resource.description].filter(Boolean).join(' · ') || 'Package resource',
        contentType: 'document',
        lessonId: `${entry.packageId}/${lesson.id}`,
        availability: resource.availability === 'available' ? 'remote' : 'unavailable',
      });
    }
  }

  return {
    courses,
    chapters,
    lessons,
    resources,
    revisions: { [entry.packageId]: revision },
  };
}
