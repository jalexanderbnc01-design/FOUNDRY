export type ClassroomSection = 'home' | 'today' | 'assignments' | 'calendar' | 'progress' | 'library' | 'course';

export type CourseView =
  | 'overview'
  | 'curriculum'
  | 'lessons'
  | 'assignments'
  | 'activities'
  | 'resources'
  | 'assessments'
  | 'performance';

export type ModuleId =
  | 'course-info'
  | 'continue-learning'
  | 'assignment-list'
  | 'lesson-timeline'
  | 'progress-indicator'
  | 'resource-library'
  | 'interactive-activity'
  | 'assessment'
  | 'study-timer'
  | 'recommendations'
  | 'knowledge-gaps'
  | 'announcements'
  | 'classroom-settings';

export type ModuleSize = 'half' | 'full';

export interface CourseModule {
  id: ModuleId;
  title: string;
  enabled: boolean;
  size: ModuleSize;
}

export interface Course {
  id: string;
  title: string;
  code: string;
  description: string;
  instructor: string;
  icon: string;
  accent: string;
  wallpaper: string;
  theme: 'frosted' | 'solid';
  layout: 'grid' | 'list';
  progress: number;
  modules: CourseModule[];
  createdAt: string;
  /** CONNECT-02: record provenance — 'foundry' = synced from FOUNDRY academic
   *  records, 'local' = created inside FOUNDRY Class, 'package' = mapped from an
   *  applied educational package v2. Absent on legacy seeds. */
  origin?: 'foundry' | 'local' | 'package';
  /** Phase 3: package ownership marker for package-sourced courses. */
  packageRef?: { packageId: string; revision: number; packageCourseId: string };
  /** CONNECT-02: set when the user customized a synced/seed course locally so
   *  academic re-sync preserves the local record instead of overwriting it. */
  userEdited?: boolean;
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  summary: string;
  position: number;
  moduleId?: string;
  /** Phase 3: set on package-sourced chapters. */
  packageRef?: { packageId: string; revision: number; packageCourseId: string };
}

export interface Lesson {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  duration: number;
  status: 'complete' | 'in-progress' | 'not-started';
  type: 'Reading' | 'Video' | 'Workshop' | 'Discussion';
  position: number;
  description?: string;
  objectives?: string[];
  prerequisiteLessonIds?: string[];
  progression?: 'sequential' | 'independent' | 'prerequisite';
  /** Phase 3: set on package-sourced lessons — identifies the applied package
   *  revision and the v2 lesson id inside it. */
  packageRef?: { packageId: string; revision: number; packageCourseId: string; lessonId?: string };
}

export interface Assignment {
  id: string;
  courseId: string;
  title: string;
  dueDate: string;
  points: number;
  status: 'submitted' | 'in-progress' | 'not-started';
  description: string;
}

export interface CourseResource {
  id: string;
  courseId: string;
  chapterId?: string;
  title: string;
  kind: 'PDF' | 'Link' | 'Slides' | 'Dataset';
  detail: string;
  /** LEARN-01C reference-only content metadata; file bytes stay with Notebook/owner. */
  contentType?: 'textbook' | 'pdf' | 'video' | 'image' | 'external' | 'interactive' | 'assessment' | 'document';
  lessonId?: string;
  moduleId?: string;
  collectionId?: string;
  source?: string;
  author?: string;
  license?: string;
  artifactRef?: string;
  tags?: string[];
  estimatedMinutes?: number;
  revision?: number;
  availability?: 'local' | 'cached' | 'remote' | 'unavailable';
  /** Phase 3: set on package-sourced resources. */
  packageRef?: { packageId: string; revision: number; packageCourseId: string };
}

export interface LearningActivity {
  id: string;
  courseId: string;
  title: string;
  kind: 'Scenario' | 'Reflection' | 'Lab' | 'Discussion';
  duration: number;
  status: 'complete' | 'available' | 'locked';
}

export interface Assessment {
  id: string;
  courseId: string;
  title: string;
  questions: number;
  duration: number;
  status: 'complete' | 'available' | 'upcoming';
  score?: number;
}

export interface StudentPerformance {
  id: string;
  courseId: string;
  student: string;
  progress: number;
  score: number;
  submissions: number;
  trend: 'up' | 'steady' | 'down';
  /** 'demonstration': seeded placeholder not from an authoritative academic record */
  origin?: 'foundry' | 'demonstration';
}

export interface ClassroomState {
  courses: Course[];
  chapters: Chapter[];
  lessons: Lesson[];
  assignments: Assignment[];
  resources: CourseResource[];
  activities: LearningActivity[];
  assessments: Assessment[];
  performance: StudentPerformance[];
  activeCourseId: string;
  section: ClassroomSection;
  activeView: CourseView;
  expandedCourseIds: string[];
  questionOpen: boolean;
  activityRendererOpen: boolean;
  activityRendererId?: string;
  lessonWorkspaceLessonId?: string;
}
