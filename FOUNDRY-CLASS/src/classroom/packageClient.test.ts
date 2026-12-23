import { describe, expect, it, vi } from 'vitest';
import { createPackageClient, PackageClientError, STUDENT_PACKAGE_API_BASE } from './packageClient';
import { mapPackageToAcademic, PackageCatalog, type PackageDocumentEntry } from './packageCatalog';
import { classroomReducer, initialClassroomState } from './ClassroomContext';
import type { EducationalPackageV2 } from '@shared-engines/packageContractV2';
import type { ClassroomState } from './types';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const COURSES_BODY = {
  ok: true,
  studentId: 'student-a',
  institutionId: 'inst-1',
  courses: [
    { packageId: 'pkg-1', packageCourseId: 'course-a', courseId: 'mapped-1', revision: 2, title: 'Course A', description: null },
    { packageId: 'pkg-1', packageCourseId: 'course-b', courseId: 'mapped-2', revision: 2, title: 'Course B', description: null },
  ],
};

const STRUCTURE_BODY = {
  ok: true,
  studentId: 'student-a',
  institutionId: 'inst-1',
  packageId: 'pkg-1',
  currentRevision: 2,
  package: minimalPackage(),
};

function minimalPackage(): EducationalPackageV2 {
  return {
    schemaVersion: '2.0.0',
    packageId: 'pkg-1',
    revision: 2,
    title: 'Test Package',
    description: 'desc',
    courses: [
      {
        id: 'course-a', schemaVersion: '2.0.0', title: 'Course A',
        modules: [
          {
            id: 'mod-1', schemaVersion: '2.0.0', title: 'Module 1',
            chapters: [
              { id: 'ch-1', schemaVersion: '2.0.0', title: 'Chapter 1', description: 'c1', lessonIds: ['les-1', 'les-2'] },
            ],
          },
        ],
      },
      {
        id: 'course-b', schemaVersion: '2.0.0', title: 'Course B',
        modules: [
          {
            id: 'mod-2', schemaVersion: '2.0.0', title: 'Module 2',
            chapters: [
              { id: 'ch-2', schemaVersion: '2.0.0', title: 'Chapter 2', lessonIds: ['les-3'] },
            ],
          },
        ],
      },
    ],
    objectives: [
      { id: 'obj-1', schemaVersion: '2.0.0', title: 'Objective One' },
    ],
    lessons: [
      {
        id: 'les-1', schemaVersion: '2.0.0', courseId: 'course-a', moduleId: 'mod-1', chapterId: 'ch-1',
        packageId: 'pkg-1', packageRevision: 2, title: 'Lesson One', description: 'd',
        estimatedDurationMinutes: 10, learningObjectives: ['obj-1'], prerequisiteLessonRefs: [],
        componentRefs: ['cmp-1'], resourceRefs: ['res-1'], notebookRefs: [], assessmentRefs: [],
        progression: 'independent', provenance: { source: 'imported', createdBy: 'test', createdAt: '2026-01-01T00:00:00.000Z' },
        requiredEngineCapabilities: [], availability: 'available', validationStatus: 'valid',
      },
      {
        id: 'les-2', schemaVersion: '2.0.0', courseId: 'course-a', moduleId: 'mod-1', chapterId: 'ch-1',
        packageId: 'pkg-1', packageRevision: 2, title: 'Lesson Two', description: 'd',
        estimatedDurationMinutes: 12, learningObjectives: [], prerequisiteLessonRefs: ['les-1'],
        componentRefs: [], resourceRefs: [], notebookRefs: [], assessmentRefs: [],
        progression: 'prerequisite', provenance: { source: 'imported', createdBy: 'test', createdAt: '2026-01-01T00:00:00.000Z' },
        requiredEngineCapabilities: [], availability: 'available', validationStatus: 'valid',
      },
      {
        id: 'les-3', schemaVersion: '2.0.0', courseId: 'course-b', moduleId: 'mod-2', chapterId: 'ch-2',
        packageId: 'pkg-1', packageRevision: 2, title: 'Lesson Three', description: 'd',
        estimatedDurationMinutes: 8, learningObjectives: [], prerequisiteLessonRefs: [],
        componentRefs: [], resourceRefs: [], notebookRefs: [], assessmentRefs: [],
        progression: 'independent', provenance: { source: 'imported', createdBy: 'test', createdAt: '2026-01-01T00:00:00.000Z' },
        requiredEngineCapabilities: [], availability: 'available', validationStatus: 'valid',
      },
    ],
    components: [
      {
        id: 'cmp-1', schemaVersion: '2.0.0', type: 'reading', title: 'Reading',
        configuration: { renderer: 'markdown', markdown: '# hi' },
        engineRequirements: {}, availability: 'available',
      } as never,
    ],
    resources: [
      {
        id: 'res-1', schemaVersion: '1.0.0', title: 'Resource One', format: 'markdown',
        resourceType: 'reading', availability: 'available', access: 'public',
        content: '# Resource', citations: [], tags: [], provenance: { source: 'imported', createdBy: 'test', createdAt: '2026-01-01T00:00:00.000Z' },
      } as never,
    ],
    prerequisites: [],
    extensions: {},
  } as unknown as EducationalPackageV2;
}

describe('packageClient', () => {
  it('lists courses and fetches structure over HTTP with typed results', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/courses')) return jsonResponse(COURSES_BODY);
      if (url.includes('/structure')) return jsonResponse(STRUCTURE_BODY);
      return jsonResponse({ ok: false, error: 'not found' }, 404);
    }) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl, apiBase: STUDENT_PACKAGE_API_BASE });

    const courses = await client.listCourses();
    expect(courses).toHaveLength(2);
    expect(courses[0].packageId).toBe('pkg-1');
    expect(courses[0].revision).toBe(2);

    const structure = await client.getStructure('pkg-1');
    expect(structure.currentRevision).toBe(2);
    expect(structure.package.packageId).toBe('pkg-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('passes courseId as a query parameter on structure requests', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(STRUCTURE_BODY)) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl });
    await client.getStructure('pkg-1', 'course-a');
    expect(String((fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain('courseId=course-a');
  });

  it('maps HTTP failures to typed errors', async () => {
    for (const [status, kind] of [[401, 'unauthorized'], [403, 'forbidden'], [404, 'not-found'], [500, 'server']] as const) {
      const fetchImpl = vi.fn(async () => jsonResponse({ ok: false, code: 'X', error: 'boom' }, status)) as unknown as typeof fetch;
      const client = createPackageClient({ fetchImpl });
      await expect(client.listCourses()).rejects.toMatchObject({ name: 'PackageClientError', kind, status });
    }
  });

  it('rejects invalid response envelopes', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true, courses: 'nope' })) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl });
    await expect(client.listCourses()).rejects.toBeInstanceOf(PackageClientError);
    await expect(client.listCourses()).rejects.toMatchObject({ kind: 'invalid-response' });
  });

  it('produces a network error when fetch rejects', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('connection refused'); }) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl });
    await expect(client.listCourses()).rejects.toMatchObject({ kind: 'network' });
  });

  it('honours request cancellation', async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl });
    const controller = new AbortController();
    const pending = client.listCourses(controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: 'cancelled' });
  });

  it('times out slow requests', async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })) as unknown as typeof fetch;
    const client = createPackageClient({ fetchImpl, timeoutMs: 10 });
    await expect(client.listCourses()).rejects.toMatchObject({ kind: 'network' });
  });
});

describe('packageCatalog', () => {
  const entry: PackageDocumentEntry = { packageId: 'pkg-1', currentRevision: 2, package: minimalPackage() };

  it('maps the full course→module→chapter→lesson→objective→component→resource hierarchy', () => {
    const data = mapPackageToAcademic(entry, (packageCourseId) => `mapped-${packageCourseId}`);
    expect(data.courses).toHaveLength(2);
    expect(data.courses[0].id).toBe('pkg-1/mapped-course-a');
    expect(data.courses[0].origin).toBe('package');
    expect(data.courses[0].packageRef?.packageCourseId).toBe('course-a');

    expect(data.chapters).toHaveLength(2);
    expect(data.chapters[0].packageRef?.packageId).toBe('pkg-1');

    expect(data.lessons).toHaveLength(3);
    const lessonOne = data.lessons.find((l) => l.packageRef?.lessonId === 'les-1');
    expect(lessonOne?.id).toBe('pkg-1/les-1');
    expect(lessonOne?.objectives).toEqual(['Objective One']);
    expect(lessonOne?.prerequisiteLessonIds).toEqual([]);
    expect(data.lessons.find((l) => l.packageRef?.lessonId === 'les-2')?.prerequisiteLessonIds).toEqual(['pkg-1/les-1']);

    expect(data.resources).toHaveLength(1);
    expect(data.resources[0].id).toBe('pkg-1/res-1');
    expect(data.resources[0].courseId).toBe('pkg-1/mapped-course-a');
    expect(data.revisions).toEqual({ 'pkg-1': 2 });
  });

  it('falls back to package-scoped course ids when no mapping exists', () => {
    const data = mapPackageToAcademic(entry);
    expect(data.courses[0].id).toBe('pkg-1/course-a');
  });

  it('produces deterministic ordering regardless of input array order', () => {
    const reversed = structuredClone(entry.package);
    reversed.courses = [...reversed.courses].reverse();
    reversed.courses.forEach((course) => {
      course.modules.forEach((module) => {
        module.chapters.forEach((chapter) => { chapter.lessonIds = [...chapter.lessonIds].reverse(); });
      });
    });
    const a = mapPackageToAcademic(entry);
    const b = mapPackageToAcademic({ ...entry, package: reversed });
    expect(b.courses.map((c) => c.packageRef?.packageCourseId).sort()).toEqual(a.courses.map((c) => c.packageRef?.packageCourseId).sort());
    // Within each chapter, lesson order follows the chapter's lessonIds order.
    const lessonOrderA = a.lessons.filter((l) => l.courseId === a.courses.find((c) => c.packageRef?.packageCourseId === 'course-a')?.id).map((l) => l.packageRef?.lessonId);
    const lessonOrderB = b.lessons.filter((l) => l.courseId === b.courses.find((c) => c.packageRef?.packageCourseId === 'course-a')?.id).map((l) => l.packageRef?.lessonId);
    expect(lessonOrderB).toEqual([...lessonOrderA].reverse());
  });

  it('detects revision changes and stores documents for the lesson workspace', () => {
    const catalog = new PackageCatalog();
    expect(catalog.applyStructures([entry])).toEqual(new Set(['pkg-1']));
    expect(catalog.get('pkg-1')?.packageId).toBe('pkg-1');
    expect(catalog.revision('pkg-1')).toBe(2);
    // Same revision → no change reported.
    expect(catalog.applyStructures([entry])).toEqual(new Set());
    const rev3 = { ...entry, currentRevision: 3 };
    expect(catalog.applyStructures([rev3])).toEqual(new Set(['pkg-1']));
    expect(catalog.revision('pkg-1')).toBe(3);
  });
});

describe('SYNC_PACKAGES reducer', () => {
  function packagePayload(lessonIds: string[]) {
    const pkg = minimalPackage();
    pkg.lessons = pkg.lessons.filter((lesson) => lessonIds.includes(lesson.id));
    // Rebuild chapter lessonIds to match surviving lessons only.
    for (const course of pkg.courses) for (const module of course.modules) for (const chapter of module.chapters) {
      chapter.lessonIds = chapter.lessonIds.filter((id) => lessonIds.includes(id));
    }
    const data = mapPackageToAcademic({ packageId: 'pkg-1', currentRevision: 2, package: pkg });
    return { ...data, lessons: data.lessons.filter((l) => lessonIds.includes(l.packageRef?.lessonId ?? '')) };
  }

  it('adds package courses and removes them wholesale on empty payload', () => {
    let state: ClassroomState = { ...initialClassroomState };
    const before = state.courses.length;
    state = classroomReducer(state, { type: 'SYNC_PACKAGES', payload: packagePayload(['les-1', 'les-2', 'les-3']) });
    expect(state.courses.length).toBe(before + 2);
    expect(state.courses.filter((c) => c.origin === 'package')).toHaveLength(2);
    expect(state.lessons.filter((l) => l.packageRef)).toHaveLength(3);

    state = classroomReducer(state, { type: 'SYNC_PACKAGES', payload: { courses: [], chapters: [], lessons: [], resources: [], revisions: {} } });
    expect(state.courses.filter((c) => c.origin === 'package')).toHaveLength(0);
    expect(state.lessons.filter((l) => l.packageRef)).toHaveLength(0);
    // Local/seed records survive.
    expect(state.courses.length).toBe(before);
  });

  it('preserves local courses and closes the workspace when the open lesson is removed', () => {
    let state: ClassroomState = { ...initialClassroomState };
    state = classroomReducer(state, { type: 'SYNC_PACKAGES', payload: packagePayload(['les-1', 'les-2', 'les-3']) });
    state = classroomReducer(state, { type: 'SET_LESSON_WORKSPACE', lessonId: 'pkg-1/les-2' });
    expect(state.lessonWorkspaceLessonId).toBe('pkg-1/les-2');

    // Revision drops les-2 → workspace closes instead of showing stale content.
    state = classroomReducer(state, { type: 'SYNC_PACKAGES', payload: packagePayload(['les-1', 'les-3']) });
    expect(state.lessonWorkspaceLessonId).toBeUndefined();
    expect(state.lessons.some((l) => l.id === 'pkg-1/les-2')).toBe(false);

    // Same lesson still present → navigation is preserved.
    state = classroomReducer(state, { type: 'SET_LESSON_WORKSPACE', lessonId: 'pkg-1/les-1' });
    state = classroomReducer(state, { type: 'SYNC_PACKAGES', payload: packagePayload(['les-1', 'les-3']) });
    expect(state.lessonWorkspaceLessonId).toBe('pkg-1/les-1');
  });
});
