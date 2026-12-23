import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchFoundryAcademicSnapshot, mapFoundryAcademic, buildCourseMigrationPayload, type FoundryAcademicSnapshot } from './foundrySync';
import { classroomReducer, initialClassroomState } from './ClassroomContext';
import type { ClassroomState } from './types';

const fixture: FoundryAcademicSnapshot = {
  courses: [
    {
      id: 'CS-304', code: 'CS-304', name: 'Computer Architecture', term: 'Fall 2026',
      instructor: 'Dr. Ryan Chen', description: 'Pipelining and cache coherence.',
      color: '#3b82f6', credits: 3, currentGrade: 88, active: true, createdAt: 1795856400000,
    },
    { id: 'MATH-240', code: 'MATH-240', name: 'Linear Algebra', active: false, createdAt: 1 },
  ],
  lessonPlans: [
    {
      id: 'plan_1', courseId: 'CS-304', title: 'Pipelined Processor Design',
      objectives: ['Analyze data hazards', 'Apply forwarding'],
      materials: ['Simulator', 'Logic diagrams'],
      activities: [
        { id: 'a1', title: 'Lecture Review', duration: '1w', category: 'Lecture', done: true },
        { id: 'a2', title: 'Cache Quiz', duration: '90m', category: 'Deliverable', done: false },
      ],
    },
    { id: 'plan_2', courseId: 'UNKNOWN-999', title: 'Orphaned plan', objectives: [], materials: [], activities: [] },
  ],
  assignments: [
    { id: 'asg_1', courseId: 'CS-304', title: 'Cache Coherence Quiz', dueDate: '2026-12-10', points: 40, status: 'in_progress', description: 'MESI transitions.' },
    { id: 'asg_2', courseId: 'MATH-240', title: 'Inactive course work', dueDate: '2026-12-01', points: 50, status: 'submitted' },
  ],
  studySessions: [
    { id: 's1', courseId: 'CS-304', score: 90, durationSeconds: 600 },
    { id: 's2', courseId: 'CS-304', score: 80, durationSeconds: 300 },
    { id: 's3', courseId: 'CS-304', score: null, durationSeconds: 100 },
  ],
  tasks: [
    { id: 't1', courseId: 'CS-304', title: 'Trace MESI transitions', status: 'pending' },
    { id: 't2', courseId: 'CS-304', title: 'Finished review', status: 'completed' },
  ],
};

describe('mapFoundryAcademic', () => {
  it('maps FOUNDRY courses into classroom courses with provenance', () => {
    const result = mapFoundryAcademic(fixture);
    expect(result.courses).toHaveLength(1); // inactive course filtered out
    const course = result.courses[0];
    expect(course.id).toBe('CS-304');
    expect(course.origin).toBe('foundry');
    expect(course.title).toBe('Computer Architecture');
    expect(course.code).toBe('CS-304');
    expect(course.progress).toBe(88);
    expect(course.modules.length).toBeGreaterThan(0);
  });

  it('maps lesson plans to chapters, lessons and resources; ignores orphaned plans', () => {
    const result = mapFoundryAcademic(fixture);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].courseId).toBe('CS-304');
    expect(result.lessons).toHaveLength(2);
    expect(result.lessons[0].status).toBe('complete');
    expect(result.lessons[1].status).toBe('not-started');
    expect(result.lessons[1].type).toBe('Workshop'); // Deliverable category
    expect(result.resources).toHaveLength(2);
    expect(result.resources[0].kind).toBe('Link');
  });

  it('maps assignments with status normalization and points', () => {
    const result = mapFoundryAcademic(fixture);
    expect(result.assignments).toHaveLength(1); // MATH-240 filtered (inactive course)
    expect(result.assignments[0].status).toBe('in-progress');
    expect(result.assignments[0].points).toBe(40);
  });

  it('aggregates study sessions into per-course performance', () => {
    const result = mapFoundryAcademic(fixture);
    expect(result.performance).toHaveLength(1);
    expect(result.performance[0].courseId).toBe('CS-304');
    expect(result.performance[0].submissions).toBe(3);
    expect(result.performance[0].score).toBe(85); // avg of 90, 80
  });

  it('maps FOUNDRY tasks to learning activities', () => {
    const result = mapFoundryAcademic(fixture);
    expect(result.activities).toHaveLength(2);
    expect(result.activities[0].status).toBe('available');
    expect(result.activities[1].status).toBe('complete');
  });
});

describe('fetchFoundryAcademicSnapshot', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches all academic endpoints through the Slate proxy', async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (input: any) => {
      const url = String(input);
      calls.push(url);
      const key = url.includes('/courses') ? 'courses' : url.includes('/lesson-plans') ? 'lessonPlans' : url.includes('/assignments') ? 'assignments' : url.includes('/study-sessions') ? 'sessions' : 'tasks';
      const map: Record<string, any> = {
        courses: { ok: true, courses: fixture.courses },
        lessonPlans: { ok: true, lessonPlans: fixture.lessonPlans },
        assignments: { ok: true, assignments: fixture.assignments },
        sessions: { ok: true, sessions: fixture.studySessions },
        tasks: { ok: true, tasks: fixture.tasks },
      };
      return new Response(JSON.stringify(map[key]), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;

    const snapshot = await fetchFoundryAcademicSnapshot(mockFetch);
    expect(calls.every(url => url.startsWith('/slate-api/api/education/academic/'))).toBe(true);
    expect(snapshot.courses).toHaveLength(2);
    expect(snapshot.tasks).toHaveLength(2);
  });

  it('throws when the proxy is unreachable so callers keep local data', async () => {
    const mockFetch = vi.fn(async () => new Response('nope', { status: 503 })) as unknown as typeof fetch;
    await expect(fetchFoundryAcademicSnapshot(mockFetch)).rejects.toThrow('ACADEMIC_READ_503');
  });
});

describe('SYNC_ACADEMIC reducer merge', () => {
  const synced = mapFoundryAcademic(fixture);

  function stateWithLocalCourse(): ClassroomState {
    const localCourse = {
      ...initialClassroomState.courses[0],
      id: 'my-elective',
      title: 'My Elective',
      origin: 'local' as const,
      createdAt: new Date().toISOString(),
    };
    return {
      ...initialClassroomState,
      courses: [...initialClassroomState.courses, localCourse],
      chapters: [...initialClassroomState.chapters, { id: 'my-ch', courseId: 'my-elective', title: 'Local chapter', summary: '', position: 1 }],
      activeCourseId: 'my-elective',
    };
  }

  it('replaces seed courses with synced records and preserves local courses', () => {
    const state = stateWithLocalCourse();
    const next = classroomReducer(state, { type: 'SYNC_ACADEMIC', payload: synced });
    const ids = next.courses.map(c => c.id);
    expect(ids).toContain('CS-304');
    expect(ids).toContain('my-elective');
    expect(ids).not.toContain('biology-101'); // demo seed replaced
    expect(next.activeCourseId).toBe('my-elective'); // still valid → kept
    expect(next.chapters.some(c => c.courseId === 'my-elective')).toBe(true); // local children preserved
    expect(next.chapters.some(c => c.courseId === 'CS-304')).toBe(true); // synced children added
    expect(next.chapters.some(c => c.courseId === 'biology-101')).toBe(false); // orphaned seed children dropped
  });

  it('falls back to a synced course when the active course disappears', () => {
    const state = { ...initialClassroomState, activeCourseId: 'biology-101' };
    const next = classroomReducer(state, { type: 'SYNC_ACADEMIC', payload: synced });
    expect(next.activeCourseId).toBe('CS-304');
  });

  it('preserves user-edited seed courses with their children', () => {
    const edited = {
      ...initialClassroomState,
      courses: initialClassroomState.courses.map(c => c.id === 'biology-101' ? { ...c, userEdited: true } : c),
    };
    const next = classroomReducer(edited, { type: 'SYNC_ACADEMIC', payload: synced });
    expect(next.courses.some(c => c.id === 'biology-101')).toBe(true);
    expect(next.lessons.some(l => l.courseId === 'biology-101')).toBe(true);
  });

  it('inherits presentation config for a re-synced course', () => {
    const withPrev = {
      ...initialClassroomState,
      courses: [{
        ...initialClassroomState.courses[0],
        id: 'CS-304',
        modules: initialClassroomState.courses[0].modules.map((m, i) => i === 0 ? { ...m, enabled: false } : m),
        theme: 'solid' as const,
      }],
    };
    const next = classroomReducer(withPrev, { type: 'SYNC_ACADEMIC', payload: synced });
    const course = next.courses.find(c => c.id === 'CS-304');
    expect(course?.theme).toBe('solid');
    expect(course?.modules[0].enabled).toBe(false);
    expect(course?.origin).toBe('foundry');
  });
});

describe('buildCourseMigrationPayload', () => {
  it('returns a FOUNDRY course payload for local courses only', () => {
    const local = { ...initialClassroomState.courses[0], id: 'x', origin: 'local' as const };
    const foundry = { ...initialClassroomState.courses[0], id: 'CS-304', origin: 'foundry' as const };
    expect(buildCourseMigrationPayload(local)).not.toBeNull();
    expect(buildCourseMigrationPayload(foundry)).toBeNull();
  });
});
