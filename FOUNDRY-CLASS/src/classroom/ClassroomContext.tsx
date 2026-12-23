import React, { createContext, useContext, useEffect, useReducer, useRef, useState } from 'react';
import { toast } from 'sonner';
import { accentOptions, createDefaultModules, seedAssessments, seedAssignments, seedChapters, seedCourses, seedActivities, seedLessons, seedPerformance, seedResources } from './data';
import { fetchFoundryAcademicSnapshot, isSeedCourseId, mapFoundryAcademic, type SyncedAcademicData } from './foundrySync';
import { createPackageClient, PackageClientError, type PackageClient, type PackageClientErrorKind } from './packageClient';
import { mapPackageToAcademic, PackageCatalog, type PackageAcademicData, type PackageDocumentEntry } from './packageCatalog';
import { createEvidenceProducer, type EvidenceProducer, type EvidenceSyncStatus } from './evidenceProducer';
import { createEvidenceClient, type EvidenceClient } from './evidenceClient';
import { getSlateEduBridge } from '../lib/slateEduBridge';
import type { ClassroomSection, ClassroomState, Course, CourseModule, CourseView, ModuleId } from './types';

interface NewCourseInput {
  title: string;
  code: string;
  description: string;
  icon: string;
  accent: string;
}

export type ClassroomAction =
  | { type: 'SET_SECTION'; section: ClassroomSection }
  | { type: 'SET_COURSE'; courseId: string }
  | { type: 'SET_VIEW'; view: CourseView }
  | { type: 'TOGGLE_COURSE_TREE'; courseId: string }
  | { type: 'ADD_COURSE'; input: NewCourseInput; id: string }
  | { type: 'UPDATE_COURSE'; courseId: string; updates: Partial<Course> }
  | { type: 'TOGGLE_MODULE'; courseId: string; moduleId: ModuleId }
  | { type: 'MOVE_MODULE'; courseId: string; moduleId: ModuleId; direction: -1 | 1 }
  | { type: 'CONFIGURE_MODULE'; courseId: string; moduleId: ModuleId; updates: Partial<Pick<CourseModule, 'title' | 'size'>> }
  | { type: 'SET_QUESTION_OPEN'; open: boolean }
  | { type: 'SET_ACTIVITY_RENDERER_OPEN'; open: boolean; activityId?: string }
  | { type: 'SET_LESSON_WORKSPACE'; lessonId?: string }
  | { type: 'SYNC_ACADEMIC'; payload: SyncedAcademicData }
  | { type: 'SYNC_PACKAGES'; payload: PackageAcademicData };

export const initialClassroomState: ClassroomState = {
  courses: seedCourses,
  chapters: seedChapters,
  lessons: seedLessons,
  assignments: seedAssignments,
  resources: seedResources,
  activities: seedActivities,
  assessments: seedAssessments,
  performance: seedPerformance,
  activeCourseId: seedCourses[0].id,
  section: 'course',
  activeView: 'overview',
  expandedCourseIds: [seedCourses[0].id],
  questionOpen: false,
  activityRendererOpen: false,
  activityRendererId: undefined,
  lessonWorkspaceLessonId: undefined,
};

export function classroomReducer(state: ClassroomState, action: ClassroomAction): ClassroomState {
  switch (action.type) {
    case 'SET_SECTION':
      return { ...state, section: action.section };
    case 'SET_COURSE':
      return {
        ...state,
        activeCourseId: action.courseId,
        section: 'course',
        activeView: 'overview',
        expandedCourseIds: state.expandedCourseIds.includes(action.courseId) ? state.expandedCourseIds : [...state.expandedCourseIds, action.courseId],
      };
    case 'SET_VIEW':
      return { ...state, section: 'course', activeView: action.view };
    case 'TOGGLE_COURSE_TREE':
      return { ...state, expandedCourseIds: state.expandedCourseIds.includes(action.courseId) ? state.expandedCourseIds.filter(id => id !== action.courseId) : [...state.expandedCourseIds, action.courseId] };
    case 'ADD_COURSE': {
      const course: Course = {
        id: action.id,
        title: action.input.title.trim(),
        code: action.input.code.trim() || 'NEW COURSE',
        description: action.input.description.trim() || 'A new learning space, ready for your curriculum.',
        instructor: 'Course teacher',
        icon: action.input.icon,
        accent: action.input.accent,
        wallpaper: seedCourses[0].wallpaper,
        theme: 'frosted',
        layout: 'grid',
        progress: 0,
        modules: createDefaultModules(),
        createdAt: new Date().toISOString(),
        origin: 'local',
      };
      return { ...state, courses: [...state.courses, course], activeCourseId: course.id, section: 'course', activeView: 'overview', expandedCourseIds: [...state.expandedCourseIds, course.id] };
    }
    case 'UPDATE_COURSE':
      return { ...state, courses: state.courses.map(course => course.id === action.courseId ? { ...course, ...action.updates, userEdited: true } : course) };
    case 'TOGGLE_MODULE':
      return updateModules(state, action.courseId, modules => modules.map(module => module.id === action.moduleId ? { ...module, enabled: !module.enabled } : module));
    case 'MOVE_MODULE':
      return updateModules(state, action.courseId, modules => {
        const from = modules.findIndex(module => module.id === action.moduleId);
        const to = from + action.direction;
        if (from < 0 || to < 0 || to >= modules.length) return modules;
        const next = [...modules];
        [next[from], next[to]] = [next[to], next[from]];
        return next;
      });
    case 'CONFIGURE_MODULE':
      return updateModules(state, action.courseId, modules => modules.map(module => module.id === action.moduleId ? { ...module, ...action.updates, title: action.updates.title?.trim() || module.title } : module));
    case 'SET_QUESTION_OPEN':
      return { ...state, questionOpen: action.open };
    case 'SET_ACTIVITY_RENDERER_OPEN':
      return { ...state, activityRendererOpen: action.open, activityRendererId: action.activityId };
    case 'SET_LESSON_WORKSPACE':
      return { ...state, lessonWorkspaceLessonId: action.lessonId };
    case 'SYNC_ACADEMIC': {
      // CONNECT-02: merge authoritative FOUNDRY records with preserved local
      // records. Demonstration seeds are replaced; user-created courses and
      // user-edited records survive untouched.
      const synced = action.payload;
      const syncedIds = new Set(synced.courses.map(course => course.id));
      const previousById = new Map(state.courses.map(course => [course.id, course]));

      const mergedCourses = synced.courses.map(foundryCourse => {
        const previous = previousById.get(foundryCourse.id);
        if (!previous) return foundryCourse;
        // Keep the user's classroom presentation config for a re-synced course.
        return {
          ...foundryCourse,
          modules: previous.modules,
          theme: previous.theme,
          layout: previous.layout,
          wallpaper: previous.wallpaper,
          icon: previous.icon,
          accent: previous.accent,
        };
      });

      const preservedCourses = state.courses.filter(course => {
        if (course.origin === 'local') return true;
        if (syncedIds.has(course.id)) return false; // superseded by the synced record
        if (course.userEdited === true) return true;
        return !isSeedCourseId(course.id);
      });

      const courses = [...mergedCourses, ...preservedCourses];
      const liveCourseIds = new Set(courses.map(course => course.id));
      const preservedIds = new Set(preservedCourses.map(course => course.id));

      // Children of preserved local courses keep their existing records;
      // children of synced courses come from FOUNDRY only (no duplicates).
      const mergeChildren = <T extends { courseId: string }>(syncedItems: T[], localItems: T[]): T[] => [
        ...syncedItems,
        ...localItems.filter(item => preservedIds.has(item.courseId) && !syncedIds.has(item.courseId)),
      ];

      return {
        ...state,
        courses,
        chapters: mergeChildren(synced.chapters, state.chapters),
        lessons: mergeChildren(synced.lessons, state.lessons),
        assignments: mergeChildren(synced.assignments, state.assignments),
        resources: mergeChildren(synced.resources, state.resources),
        activities: mergeChildren(synced.activities, state.activities),
        assessments: mergeChildren(synced.assessments, state.assessments),
        performance: mergeChildren(synced.performance, state.performance),
        activeCourseId: liveCourseIds.has(state.activeCourseId) ? state.activeCourseId : courses[0]?.id ?? state.activeCourseId,
        expandedCourseIds: state.expandedCourseIds.filter(id => liveCourseIds.has(id)),
      };
    }
    case 'SYNC_PACKAGES': {
      // Phase 3: replace the package-owned slice wholesale. Every record mapped
      // from an applied package carries packageRef / origin 'package', so local
      // courses, FOUNDRY-synced courses and user edits are never touched.
      const synced = action.payload;
      const previousById = new Map(state.courses.map(course => [course.id, course]));
      const courses = [
        ...state.courses.filter(course => course.origin !== 'package'),
        ...synced.courses.map(packageCourse => {
          const previous = previousById.get(packageCourse.id);
          if (!previous) return packageCourse;
          return {
            ...packageCourse,
            modules: previous.modules,
            theme: previous.theme,
            layout: previous.layout,
            wallpaper: previous.wallpaper,
            icon: previous.icon,
            accent: previous.accent,
            userEdited: previous.userEdited,
          };
        }),
      ];
      const liveCourseIds = new Set(courses.map(course => course.id));
      const lessons = [...state.lessons.filter(lesson => !lesson.packageRef), ...synced.lessons];
      const liveLessonIds = new Set(lessons.map(lesson => lesson.id));
      return {
        ...state,
        courses,
        chapters: [...state.chapters.filter(chapter => !chapter.packageRef), ...synced.chapters],
        lessons,
        resources: [...state.resources.filter(resource => !resource.packageRef), ...synced.resources],
        activeCourseId: liveCourseIds.has(state.activeCourseId) ? state.activeCourseId : courses[0]?.id ?? state.activeCourseId,
        expandedCourseIds: state.expandedCourseIds.filter(id => liveCourseIds.has(id)),
        // A removed lesson closes the workspace instead of showing stale content.
        lessonWorkspaceLessonId: state.lessonWorkspaceLessonId && liveLessonIds.has(state.lessonWorkspaceLessonId)
          ? state.lessonWorkspaceLessonId
          : undefined,
      };
    }
    default:
      return state;
  }
}

function updateModules(state: ClassroomState, courseId: string, update: (modules: CourseModule[]) => CourseModule[]) {
  return { ...state, courses: state.courses.map(course => course.id === courseId ? { ...course, modules: update(course.modules), userEdited: true } : course) };
}

function loadClassroomState(): ClassroomState {
  try {
    const saved = localStorage.getItem('foundry-classroom-state');
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<ClassroomState>;
      const savedCourses = Array.isArray(parsed.courses) ? parsed.courses : initialClassroomState.courses;
      return {
        ...initialClassroomState,
        ...parsed,
        courses: savedCourses.map(course => ({
          ...course,
          accent: course.accent || accentOptions[0].id,
          modules: createDefaultModules().map(defaultModule => ({
            ...defaultModule,
            ...course.modules?.find(module => module.id === defaultModule.id),
          })),
        })),
        questionOpen: false,
        activityRendererOpen: false,
        activityRendererId: undefined,
        lessonWorkspaceLessonId: undefined,
      };
    }
  } catch {
    // A malformed local draft should not prevent the classroom from opening.
  }
  return initialClassroomState;
}

export type PackageSyncStatus = 'pending' | 'synced' | 'empty' | 'unavailable' | 'error';

interface ClassroomContextValue {
  state: ClassroomState;
  dispatch: React.Dispatch<ClassroomAction>;
  activeCourse: Course;
  /** Phase 3: applied package documents keyed by packageId (in-memory only,
   *  never persisted to localStorage). */
  packageCatalog: PackageCatalog;
  packageSync: PackageSyncStatus;
  /** Why the last package sync failed, when packageSync is unavailable/error. */
  packageSyncError: PackageClientErrorKind | null;
  /** Phase 8A-01: true when package access was refused (403/404, or 401). Local and sample course content must not be shown. Display-only; stored records are not changed. */
  accessBlocked: boolean;
  /** Re-fetch student packages/structures and re-sync. Safe to call anytime. */
  refreshPackages: () => Promise<void>;
  /** Phase 5: queued, idempotent learning-evidence producer (never blocks UI). */
  evidenceProducer: EvidenceProducer | null;
  /** Phase 5: evidence upload queue status for the sync banner. */
  evidenceSync: EvidenceSyncStatus;
  /** Phase 5: typed read/write client for mastery, recommendations and the
   *  evidence timeline — exposes real data for later UI phases. */
  evidenceClient: EvidenceClient;
}

const ClassroomContext = createContext<ClassroomContextValue | undefined>(undefined);

function mergePackageAcademic(parts: PackageAcademicData[]): PackageAcademicData {
  return {
    courses: parts.flatMap(part => part.courses),
    chapters: parts.flatMap(part => part.chapters),
    lessons: parts.flatMap(part => part.lessons),
    resources: parts.flatMap(part => part.resources),
    revisions: Object.assign({}, ...parts.map(part => part.revisions)),
  };
}

export function ClassroomProvider({ children, packageClient }: { children: React.ReactNode; packageClient?: PackageClient }) {
  const [state, dispatch] = useReducer(classroomReducer, undefined, loadClassroomState);
  const [academicSync, setAcademicSync] = useState<'pending' | 'synced' | 'local'>('pending');
  const [packageSync, setPackageSync] = useState<PackageSyncStatus>('pending');
  const [packageSyncError, setPackageSyncError] = useState<PackageClientErrorKind | null>(null);
  const packageCatalogRef = useRef(new PackageCatalog());
  const packageClientRef = useRef<PackageClient | null>(null);
  if (!packageClientRef.current) packageClientRef.current = packageClient ?? createPackageClient();
  const [eduStatus, setEduStatus] = useState<string>('disconnected');
  const [evidenceSync, setEvidenceSync] = useState<EvidenceSyncStatus>({ state: 'idle', pending: 0, lastSyncAt: null, lastError: null });
  const evidenceProducerRef = useRef<EvidenceProducer | null>(null);
  if (!evidenceProducerRef.current) {
    evidenceProducerRef.current = createEvidenceProducer({ onStatus: setEvidenceSync });
  }
  const evidenceClientRef = useRef<EvidenceClient | null>(null);
  if (!evidenceClientRef.current) evidenceClientRef.current = createEvidenceClient();
  const stateRef = useRef(state);
  stateRef.current = state;
  const pendingContextCourseRef = useRef<string | null>(null);
  const lastPublishedCourseRef = useRef<string | null>(null);
  const accessBlocked = packageSync === 'unavailable' && (packageSyncError === 'forbidden' || packageSyncError === 'not-found' || packageSyncError === 'unauthorized');
  const activeCourse = state.courses.find(course => course.id === state.activeCourseId) || state.courses[0] || seedCourses[0];

  useEffect(() => {
    try {
      localStorage.setItem('foundry-classroom-state', JSON.stringify({ ...state, questionOpen: false, activityRendererOpen: false, activityRendererId: undefined }));
    } catch {
      toast.error('Classroom changes could not be saved in this browser.');
    }
  }, [state]);

  // CONNECT-02: pull authoritative academic records from FOUNDRY through
  // Slate's read-only proxy. Failure → stay in standalone/local mode.
  useEffect(() => {
    let cancelled = false;
    fetchFoundryAcademicSnapshot()
      .then(snapshot => {
        if (cancelled) return;
        dispatch({ type: 'SYNC_ACADEMIC', payload: mapFoundryAcademic(snapshot) });
        setAcademicSync('synced');
      })
      .catch(() => { if (!cancelled) setAcademicSync('local'); });
    return () => { cancelled = true; };
  }, []);

  // Phase 3: load applied educational packages for the current student through
  // the read-only FOUNDRY API. Failure states are explicit — fixture data is
  // never substituted for a failed package read.
  const refreshPackages = React.useCallback(async () => {
    const client = packageClientRef.current;
    if (!client) { setPackageSync('unavailable'); return; }
    try {
      const summaries = await client.listCourses();
      const packageIds = [...new Set(summaries.map(summary => summary.packageId))].sort();
      if (!packageIds.length) {
        packageCatalogRef.current.applyStructures([]);
        dispatch({ type: 'SYNC_PACKAGES', payload: { courses: [], chapters: [], lessons: [], resources: [], revisions: {} } });
        setPackageSyncError(null);
        setPackageSync('empty');
        return;
      }
      const structures = await Promise.all(packageIds.map(packageId => client.getStructure(packageId)));
      const entries: PackageDocumentEntry[] = structures.map(structure => ({
        packageId: structure.packageId,
        currentRevision: structure.currentRevision,
        package: structure.package,
      }));
      packageCatalogRef.current.applyStructures(entries);
      const parts = entries.map(entry => mapPackageToAcademic(entry, (packageCourseId) =>
        summaries.find(summary => summary.packageId === entry.packageId && summary.packageCourseId === packageCourseId)?.courseId
      ));
      dispatch({ type: 'SYNC_PACKAGES', payload: mergePackageAcademic(parts) });
      setPackageSyncError(null);
      setPackageSync('synced');
    } catch (error) {
      // Keep previously synced package data; surface the failure state only.
      setPackageSyncError(error instanceof PackageClientError ? error.kind : 'network');
      setPackageSync(current => (current === 'pending' ? 'unavailable' : 'error'));
    }
  }, []);

  useEffect(() => { void refreshPackages(); }, [refreshPackages]);

  // Revision watch: poll the lightweight course list; only re-fetch full
  // structures when a package's current revision actually changed.
  useEffect(() => {
    const client = packageClientRef.current;
    if (!client) return;
    const timer = window.setInterval(() => {
      void client.listCourses()
        .then(summaries => {
          const revisions: Record<string, number> = {};
          for (const summary of summaries) revisions[summary.packageId] = summary.revision;
          const known = packageCatalogRef.current.revisionsSnapshot();
          const changed = Object.keys(revisions).some(id => known[id] !== revisions[id])
            || Object.keys(known).some(id => revisions[id] === undefined);
          if (changed) void refreshPackages();
        })
        .catch(() => { /* transient poll failure — keep last good data */ });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [refreshPackages]);

  // CONNECT-02: apply shared education-context course selections arriving from
  // FOUNDRY / FOUNDRY Notebook (slate-edu:context window events).
  useEffect(() => {
    const applyContextCourse = (courseId: unknown) => {
      if (typeof courseId !== 'string' || !courseId || courseId.startsWith('local:') || courseId.startsWith('class:')) return;
      const current = stateRef.current;
      if (current.courses.some(course => course.id === courseId)) {
        pendingContextCourseRef.current = null;
        if (current.activeCourseId !== courseId) dispatch({ type: 'SET_COURSE', courseId });
      } else {
        // Course may arrive before the academic sync completes — retry then.
        pendingContextCourseRef.current = courseId;
      }
    };
    const onContext = (event: Event) => {
      const detail = (event as CustomEvent).detail as { context?: { courseId?: unknown } } | undefined;
      applyContextCourse(detail?.context?.courseId);
    };
    window.addEventListener('slate-edu:context', onContext);
    return () => window.removeEventListener('slate-edu:context', onContext);
  }, []);

  // Retry a pending context course once synced courses are available.
  useEffect(() => {
    const pending = pendingContextCourseRef.current;
    if (!pending) return;
    if (state.courses.some(course => course.id === pending)) {
      pendingContextCourseRef.current = null;
      if (state.activeCourseId !== pending) dispatch({ type: 'SET_COURSE', courseId: pending });
    }
  }, [state.courses, state.activeCourseId]);

  // CONNECT-02: track bridge status so context writes only happen when Slate
  // is actually reachable (standalone mode never writes).
  useEffect(() => {
    const bridge = getSlateEduBridge();
    if (!bridge) { setEduStatus('disconnected'); return; }
    setEduStatus(bridge.status);
    return bridge.subscribe((status) => setEduStatus(status));
  }, []);

  // CONNECT-02: publish the active course selection to the shared education
  // context once academic sync has settled (synced or confirmed local-only).
  useEffect(() => {
    if (academicSync === 'pending' || eduStatus !== 'connected') return;
    const bridge = getSlateEduBridge();
    if (!bridge) return;
    const course = state.courses.find(item => item.id === state.activeCourseId);
    if (!course) return;
    const courseRef = course.origin === 'foundry' ? course.id : `local:${course.id}`;
    if (lastPublishedCourseRef.current === courseRef) return;
    lastPublishedCourseRef.current = courseRef;
    void bridge.updateContext({
      courseId: courseRef,
      classId: `class:${courseRef}`,
      activeApp: 'foundry-class',
      activeAppId: 'foundry-class',
    });
  }, [state.activeCourseId, state.courses, academicSync, eduStatus]);

  // Phase 5: evidence producer lifetime — dispose timers on unmount; the
  // localStorage queue survives so a remount resumes pending uploads.
  useEffect(() => () => evidenceProducerRef.current?.dispose(), []);

  return <ClassroomContext.Provider value={{ state, dispatch, activeCourse, packageCatalog: packageCatalogRef.current, packageSync, packageSyncError, accessBlocked, refreshPackages, evidenceProducer: evidenceProducerRef.current, evidenceSync, evidenceClient: evidenceClientRef.current }}>{children}</ClassroomContext.Provider>;
}

export function useClassroom() {
  const context = useContext(ClassroomContext);
  if (!context) throw new Error('useClassroom must be used within ClassroomProvider');
  return context;
}
