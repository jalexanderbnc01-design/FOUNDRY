import { addDays, format } from 'date-fns';
import { wallpapers } from '@/data/wallpapers';
import type {
  Assessment,
  Assignment,
  Chapter,
  Course,
  CourseModule,
  CourseResource,
  LearningActivity,
  Lesson,
  ModuleId,
  StudentPerformance,
} from './types';

export const moduleCatalog: { id: ModuleId; title: string; description: string }[] = [
  { id: 'course-info', title: 'Course information', description: 'Course description, teacher, and key details.' },
  { id: 'continue-learning', title: 'Continue learning', description: 'Return to the current lesson with one click.' },
  { id: 'assignment-list', title: 'Assignment list', description: 'Upcoming work, due dates, and submission status.' },
  { id: 'lesson-timeline', title: 'Lesson timeline', description: 'A chronological path through course lessons.' },
  { id: 'progress-indicator', title: 'Progress indicator', description: 'Completion and recent learning momentum.' },
  { id: 'resource-library', title: 'Resource library', description: 'Readings, slides, links, and datasets.' },
  { id: 'interactive-activity', title: 'Interactive activity', description: 'Practice scenarios and reflection prompts.' },
  { id: 'assessment', title: 'Assessment', description: 'Available quizzes and recent assessment scores.' },
  { id: 'study-timer', title: 'Study timer', description: 'A focused timer for independent study sessions.' },
  { id: 'recommendations', title: 'Teacher recommendations', description: 'Suggested next steps and useful materials.' },
  { id: 'knowledge-gaps', title: 'Knowledge-gap summary', description: 'Topics that would benefit from another review.' },
  { id: 'announcements', title: 'Announcements', description: 'Course notices from the authoritative classroom record.' },
  { id: 'classroom-settings', title: 'Classroom settings', description: 'Display and module configuration for this classroom.' },
];

export const createDefaultModules = (): CourseModule[] => moduleCatalog.map((module, index) => ({
  id: module.id,
  title: module.title,
  enabled: ['course-info', 'continue-learning', 'assignment-list', 'lesson-timeline', 'progress-indicator', 'resource-library', 'recommendations'].includes(module.id),
  size: ['course-info', 'continue-learning', 'lesson-timeline'].includes(module.id) || index === 0 ? 'full' : 'half',
}));

export const accentOptions = [
  { id: 'moss', name: 'Moss', value: '155 32% 34%' },
  { id: 'ocean', name: 'Ocean', value: '202 64% 42%' },
  { id: 'clay', name: 'Clay', value: '14 58% 48%' },
  { id: 'plum', name: 'Plum', value: '282 32% 44%' },
  { id: 'honey', name: 'Honey', value: '38 76% 43%' },
];

const date = (days: number) => format(addDays(new Date(), days), 'yyyy-MM-dd');
const createdAt = new Date().toISOString();

export const seedCourses: Course[] = [
  {
    id: 'biology-101',
    title: 'Biology 101',
    code: 'BIO 101 · Fall 2026',
    description: 'Explore how living systems connect, adapt, and maintain balance — from individual cells to entire ecosystems.',
    instructor: 'Dr. Maya Chen',
    icon: '🌿',
    accent: 'moss',
    wallpaper: wallpapers[0],
    theme: 'frosted',
    layout: 'grid',
    progress: 68,
    modules: createDefaultModules(),
    createdAt,
  },
  {
    id: 'design-history',
    title: 'Design History',
    code: 'DES 214 · Fall 2026',
    description: 'Trace the ideas, movements, and people that shaped modern visual culture.',
    instructor: 'Prof. Adrian Bell',
    icon: '🎨',
    accent: 'clay',
    wallpaper: wallpapers[2],
    theme: 'frosted',
    layout: 'grid',
    progress: 42,
    modules: createDefaultModules().map(module => ({ ...module, enabled: ['course-info', 'continue-learning', 'assignment-list', 'progress-indicator', 'resource-library', 'study-timer'].includes(module.id) })),
    createdAt,
  },
  {
    id: 'data-literacy',
    title: 'Data Literacy',
    code: 'DAT 120 · Fall 2026',
    description: 'Read, question, and communicate with data using practical analytical habits.',
    instructor: 'Dr. Lena Ortiz',
    icon: '📊',
    accent: 'ocean',
    wallpaper: wallpapers[5],
    theme: 'solid',
    layout: 'list',
    progress: 81,
    modules: createDefaultModules(),
    createdAt,
  },
];

export const seedChapters: Chapter[] = [
  { id: 'bio-ch-1', courseId: 'biology-101', title: 'Foundations of Ecology', summary: 'Energy, organisms, and the systems they inhabit.', position: 1 },
  { id: 'bio-ch-2', courseId: 'biology-101', title: 'Ecosystems & Energy', summary: 'Follow matter and energy through living networks.', position: 2 },
  { id: 'bio-ch-3', courseId: 'biology-101', title: 'Biodiversity & Change', summary: 'Understand resilience, adaptation, and human impact.', position: 3 },
  { id: 'des-ch-1', courseId: 'design-history', title: 'The Modernist Movement', summary: 'Function, form, and a new visual language.', position: 1 },
  { id: 'des-ch-2', courseId: 'design-history', title: 'Postmodern Responses', summary: 'How designers challenged modernist certainty.', position: 2 },
  { id: 'dat-ch-1', courseId: 'data-literacy', title: 'Asking Better Questions', summary: 'Frame useful, measurable questions.', position: 1 },
  { id: 'dat-ch-2', courseId: 'data-literacy', title: 'Reading Visual Evidence', summary: 'Interpret charts without being misled.', position: 2 },
];

export const seedLessons: Lesson[] = [
  { id: 'bio-l-1', courseId: 'biology-101', chapterId: 'bio-ch-1', title: 'What makes an ecosystem?', duration: 18, status: 'complete', type: 'Video', position: 1 },
  { id: 'bio-l-2', courseId: 'biology-101', chapterId: 'bio-ch-1', title: 'Producers, consumers, decomposers', duration: 24, status: 'complete', type: 'Reading', position: 2 },
  { id: 'bio-l-3', courseId: 'biology-101', chapterId: 'bio-ch-2', title: 'Energy flow and trophic levels', duration: 32, status: 'in-progress', type: 'Workshop', position: 3 },
  { id: 'bio-l-4', courseId: 'biology-101', chapterId: 'bio-ch-2', title: 'Food webs: field observations', duration: 20, status: 'not-started', type: 'Discussion', position: 4 },
  { id: 'bio-l-5', courseId: 'biology-101', chapterId: 'bio-ch-3', title: 'Why biodiversity matters', duration: 26, status: 'not-started', type: 'Video', position: 5 },
  { id: 'des-l-1', courseId: 'design-history', chapterId: 'des-ch-1', title: 'Bauhaus: a school of ideas', duration: 28, status: 'in-progress', type: 'Video', position: 1 },
  { id: 'des-l-2', courseId: 'design-history', chapterId: 'des-ch-1', title: 'The grid and universal form', duration: 22, status: 'not-started', type: 'Reading', position: 2 },
  { id: 'dat-l-1', courseId: 'data-literacy', chapterId: 'dat-ch-1', title: 'From curiosity to a research question', duration: 20, status: 'complete', type: 'Workshop', position: 1 },
  { id: 'dat-l-2', courseId: 'data-literacy', chapterId: 'dat-ch-2', title: 'Choosing an honest chart', duration: 25, status: 'in-progress', type: 'Reading', position: 2 },
];

export const seedAssignments: Assignment[] = [
  { id: 'bio-a-1', courseId: 'biology-101', title: 'Ecosystem field journal', dueDate: date(2), points: 40, status: 'in-progress', description: 'Document interactions in a local ecosystem using notes and sketches.' },
  { id: 'bio-a-2', courseId: 'biology-101', title: 'Food web analysis', dueDate: date(7), points: 60, status: 'not-started', description: 'Trace energy through a food web and predict the effect of one change.' },
  { id: 'bio-a-3', courseId: 'biology-101', title: 'Ecology vocabulary check', dueDate: date(-3), points: 20, status: 'submitted', description: 'Define and apply the foundational vocabulary of ecology.' },
  { id: 'des-a-1', courseId: 'design-history', title: 'Modernist poster analysis', dueDate: date(4), points: 50, status: 'not-started', description: 'Analyze the visual principles in a modernist poster.' },
  { id: 'dat-a-1', courseId: 'data-literacy', title: 'Chart critique', dueDate: date(1), points: 30, status: 'submitted', description: 'Critique a published chart and propose a clearer alternative.' },
];

export const seedResources: CourseResource[] = [
  { id: 'bio-r-1', courseId: 'biology-101', chapterId: 'bio-ch-1', title: 'Ecology field guide', kind: 'PDF', detail: '32 pages · Core reading' },
  { id: 'bio-r-2', courseId: 'biology-101', chapterId: 'bio-ch-2', title: 'Energy flow diagrams', kind: 'Slides', detail: '18 slides · Lesson companion' },
  { id: 'bio-r-3', courseId: 'biology-101', chapterId: 'bio-ch-2', title: 'Local species observations', kind: 'Dataset', detail: '240 records · Field dataset' },
  { id: 'bio-r-4', courseId: 'biology-101', chapterId: 'bio-ch-3', title: 'Biodiversity in cities', kind: 'Link', detail: '12 min read · Extension' },
  { id: 'des-r-1', courseId: 'design-history', chapterId: 'des-ch-1', title: 'Bauhaus archive primer', kind: 'PDF', detail: '24 pages · Core reading' },
  { id: 'dat-r-1', courseId: 'data-literacy', chapterId: 'dat-ch-2', title: 'Chart choice worksheet', kind: 'PDF', detail: '8 pages · Practice' },
];

export const seedActivities: LearningActivity[] = [
  { id: 'bio-act-1', courseId: 'biology-101', title: 'Build a balanced food web', kind: 'Scenario', duration: 15, status: 'available' },
  { id: 'bio-act-2', courseId: 'biology-101', title: 'Field notes reflection', kind: 'Reflection', duration: 10, status: 'complete' },
  { id: 'bio-act-3', courseId: 'biology-101', title: 'Ecosystem disturbance lab', kind: 'Lab', duration: 25, status: 'locked' },
  { id: 'des-act-1', courseId: 'design-history', title: 'Modernist or postmodernist?', kind: 'Discussion', duration: 15, status: 'available' },
  { id: 'dat-act-1', courseId: 'data-literacy', title: 'Spot the misleading axis', kind: 'Scenario', duration: 12, status: 'available' },
];

export const seedAssessments: Assessment[] = [
  { id: 'bio-q-1', courseId: 'biology-101', title: 'Ecology foundations quiz', questions: 10, duration: 15, status: 'complete', score: 88 },
  { id: 'bio-q-2', courseId: 'biology-101', title: 'Energy & ecosystems check', questions: 8, duration: 12, status: 'available' },
  { id: 'bio-q-3', courseId: 'biology-101', title: 'Biodiversity unit assessment', questions: 20, duration: 30, status: 'upcoming' },
  { id: 'des-q-1', courseId: 'design-history', title: 'Modernism knowledge check', questions: 12, duration: 20, status: 'available' },
  { id: 'dat-q-1', courseId: 'data-literacy', title: 'Visual evidence quiz', questions: 10, duration: 15, status: 'complete', score: 92 },
];

export const seedPerformance: StudentPerformance[] = [
  { id: 'bio-p-1', courseId: 'biology-101', student: 'Jamie Hernandez', progress: 68, score: 88, submissions: 7, trend: 'up', origin: 'demonstration' },
  { id: 'bio-p-2', courseId: 'biology-101', student: 'Sofia Martinez', progress: 84, score: 94, submissions: 9, trend: 'up', origin: 'demonstration' },
  { id: 'bio-p-3', courseId: 'biology-101', student: 'Noah Williams', progress: 61, score: 79, submissions: 6, trend: 'steady', origin: 'demonstration' },
  { id: 'bio-p-4', courseId: 'biology-101', student: 'Ava Thompson', progress: 73, score: 91, submissions: 8, trend: 'up', origin: 'demonstration' },
  { id: 'bio-p-5', courseId: 'biology-101', student: 'Ethan Brown', progress: 45, score: 72, submissions: 4, trend: 'down', origin: 'demonstration' },
];
