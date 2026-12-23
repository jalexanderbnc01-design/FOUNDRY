import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Clock3,
  FileText,
  FlaskConical,
  Info,
  Lightbulb,
  Megaphone,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { useClassroom } from './ClassroomContext';
import { CardHeading, CourseCard, EmptyState, ProgressBar, StatusBadge, TextLink } from './ClassroomShared';
import { cn } from '@/lib/utils';
import type { CourseModule } from './types';

export function CourseOverview() {
  const { activeCourse } = useClassroom();
  const modules = activeCourse.modules.filter(module => module.enabled);
  if (modules.length === 0) return <EmptyState title="Your classroom is a blank canvas" description="Open Customize to enable course information, lessons, assignments, and other learning components." />;

  return (
    <div className={cn('gap-4', activeCourse.layout === 'grid' ? 'grid grid-cols-1 lg:grid-cols-2' : 'flex flex-col')}>
      {modules.map(module => (
        <div key={module.id} className={cn(activeCourse.layout === 'grid' && module.size === 'full' && 'lg:col-span-2')}>
          <ModuleContent module={module} />
        </div>
      ))}
    </div>
  );
}

function ModuleContent({ module }: { module: CourseModule }) {
  switch (module.id) {
    case 'course-info': return <CourseInformation title={module.title} />;
    case 'continue-learning': return <ContinueLearning title={module.title} />;
    case 'assignment-list': return <AssignmentList title={module.title} />;
    case 'lesson-timeline': return <LessonTimeline title={module.title} />;
    case 'progress-indicator': return <ProgressIndicator title={module.title} />;
    case 'resource-library': return <ResourceLibrary title={module.title} />;
    case 'interactive-activity': return <InteractiveActivity title={module.title} />;
    case 'assessment': return <AssessmentModule title={module.title} />;
    case 'study-timer': return <StudyTimer title={module.title} />;
    case 'recommendations': return <Recommendations title={module.title} />;
    case 'knowledge-gaps': return <KnowledgeGaps title={module.title} />;
    case 'announcements': return <Announcements title={module.title} />;
    case 'classroom-settings': return <ClassroomSettings title={module.title} />;
  }
}

function CourseInformation({ title }: { title: string }) {
  const { activeCourse, state } = useClassroom();
  const lessons = state.lessons.filter(lesson => lesson.courseId === activeCourse.id);
  const resources = state.resources.filter(resource => resource.courseId === activeCourse.id);
  return (
    <CourseCard className="relative overflow-hidden">
      <div className="absolute right-0 top-0 h-28 w-28 rounded-bl-[80px] bg-course-soft opacity-70" />
      <div className="relative">
        <CardHeading eyebrow="Welcome back" title={title} />
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{activeCourse.description}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-course text-[10px] font-bold text-primary-foreground">MC</span><div><p className="text-xs font-semibold text-foreground">{activeCourse.instructor}</p><p className="text-[10px] text-muted-foreground">Course teacher</p></div></div>
          <div><p className="text-xs font-semibold text-foreground">{lessons.length} lessons</p><p className="text-[10px] text-muted-foreground">Guided learning</p></div>
          <div><p className="text-xs font-semibold text-foreground">{resources.length} resources</p><p className="text-[10px] text-muted-foreground">Ready to explore</p></div>
        </div>
      </div>
    </CourseCard>
  );
}

function ContinueLearning({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const lesson = state.lessons.find(item => item.courseId === activeCourse.id && item.status === 'in-progress') || state.lessons.find(item => item.courseId === activeCourse.id && item.status === 'not-started');
  if (!lesson) return null;
  return (
    <CourseCard className="bg-course text-primary-foreground">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-foreground/15"><BookOpen className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-primary-foreground/70">{title}</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">{lesson.title}</h2>
          <p className="mt-1 text-xs text-primary-foreground/75">{lesson.type} · {lesson.duration} min · Chapter {state.chapters.find(chapter => chapter.id === lesson.chapterId)?.position}</p>
        </div>
        <button onClick={() => dispatch({ type: 'SET_VIEW', view: 'lessons' })} className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-foreground px-4 text-xs font-bold text-course transition-transform hover:scale-[1.02]">Resume lesson <ArrowRight className="h-4 w-4" /></button>
      </div>
    </CourseCard>
  );
}

function AssignmentList({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const assignments = state.assignments.filter(item => item.courseId === activeCourse.id).slice(0, 3);
  return (
    <CourseCard className="h-full">
      <CardHeading title={title} action={<TextLink onClick={() => dispatch({ type: 'SET_VIEW', view: 'assignments' })}>View all</TextLink>} />
      <div className="space-y-2">
        {assignments.map(assignment => <button key={assignment.id} onClick={() => dispatch({ type: 'SET_VIEW', view: 'assignments' })} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors hover:bg-accent"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-course-soft text-course"><FileText className="h-4 w-4" /></span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-foreground">{assignment.title}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">Due {formatShortDate(assignment.dueDate)} · {assignment.points} pts</span></span><StatusBadge status={assignment.status} /></button>)}
        {assignments.length === 0 && <p className="py-4 text-sm text-muted-foreground">No assignments have been added yet.</p>}
      </div>
    </CourseCard>
  );
}

function LessonTimeline({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const lessons = state.lessons.filter(item => item.courseId === activeCourse.id).sort((a, b) => a.position - b.position).slice(0, 4);
  return (
    <CourseCard>
      <CardHeading title={title} action={<TextLink onClick={() => dispatch({ type: 'SET_VIEW', view: 'lessons' })}>Full curriculum</TextLink>} />
      <div className="grid gap-2 md:grid-cols-2">
        {lessons.map((lesson, index) => <button key={lesson.id} onClick={() => dispatch({ type: 'SET_VIEW', view: 'lessons' })} className="flex items-center gap-3 rounded-xl border border-border/70 p-3 text-left transition-colors hover:bg-accent"><span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold', lesson.status === 'complete' ? 'bg-success-soft text-success' : lesson.status === 'in-progress' ? 'bg-course text-primary-foreground' : 'bg-accent text-muted-foreground')}>{lesson.status === 'complete' ? <Check className="h-4 w-4" /> : index + 1}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-foreground">{lesson.title}</span><span className="mt-0.5 block text-[11px] text-muted-foreground">{lesson.duration} min · {lesson.type}</span></span></button>)}
      </div>
    </CourseCard>
  );
}

function ProgressIndicator({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const lessons = state.lessons.filter(item => item.courseId === activeCourse.id);
  const complete = lessons.filter(item => item.status === 'complete').length;
  return (
    <CourseCard className="h-full">
      <CardHeading title={title} action={<TrendingUp className="h-4 w-4 text-course" />} />
      <div className="flex items-center gap-5">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(hsl(var(--course-accent)) ${activeCourse.progress}%, hsl(var(--muted)) 0)` }}>
          <div className="flex h-[76px] w-[76px] flex-col items-center justify-center rounded-full bg-card"><span className="text-2xl font-bold tracking-tight text-foreground">{activeCourse.progress}%</span><span className="text-[9px] uppercase tracking-wider text-muted-foreground">complete</span></div>
        </div>
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground">Steady progress</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{complete} of {lessons.length} lessons complete. Keep your learning rhythm going.</p><button onClick={() => dispatch({ type: 'SET_SECTION', section: 'progress' })} className="mt-3 text-xs font-bold text-course">View learning progress →</button></div>
      </div>
    </CourseCard>
  );
}

function ResourceLibrary({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const resources = state.resources.filter(item => item.courseId === activeCourse.id).slice(0, 3);
  return (
    <CourseCard className="h-full">
      <CardHeading title={title} action={<TextLink onClick={() => dispatch({ type: 'SET_VIEW', view: 'resources' })}>Library</TextLink>} />
      <div className="space-y-1">
        {resources.map(resource => <button key={resource.id} onClick={() => toast.info(`${resource.title} is ready for a future content connection.`)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-accent"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-[9px] font-bold text-course">{resource.kind}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-foreground">{resource.title}</span><span className="text-[10px] text-muted-foreground">{resource.detail}</span></span><ArrowRight className="h-3.5 w-3.5 text-muted-foreground" /></button>)}
      </div>
    </CourseCard>
  );
}

function InteractiveActivity({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const activity = state.activities.find(item => item.courseId === activeCourse.id && item.status === 'available');
  return <CourseCard className="h-full"><CardHeading title={title} action={<FlaskConical className="h-4 w-4 text-course" />} />{activity ? <><p className="text-sm font-semibold text-foreground">{activity.title}</p><p className="mt-1 text-xs text-muted-foreground">{activity.kind} · {activity.duration} minutes</p><button onClick={() => dispatch({ type: 'SET_ACTIVITY_RENDERER_OPEN', open: true })} className="mt-4 flex h-10 items-center gap-2 rounded-xl bg-course px-4 text-xs font-bold text-primary-foreground"><Play className="h-4 w-4" /> Start activity</button></> : <button onClick={() => dispatch({ type: 'SET_ACTIVITY_RENDERER_OPEN', open: true })} className="mt-2 flex h-10 items-center gap-2 rounded-xl bg-course px-4 text-xs font-bold text-primary-foreground"><Play className="h-4 w-4" /> Start practice</button>}</CourseCard>;
}

function AssessmentModule({ title }: { title: string }) {
  const { activeCourse, state, dispatch } = useClassroom();
  const assessment = state.assessments.find(item => item.courseId === activeCourse.id && item.status === 'available');
  return <CourseCard className="h-full"><CardHeading title={title} action={<Target className="h-4 w-4 text-course" />} />{assessment ? <><p className="text-sm font-semibold text-foreground">{assessment.title}</p><p className="mt-1 text-xs text-muted-foreground">{assessment.questions} questions · {assessment.duration} minutes</p><button onClick={() => dispatch({ type: 'SET_QUESTION_OPEN', open: true })} className="mt-4 text-xs font-bold text-course">Try a practice question →</button></> : <p className="text-sm text-muted-foreground">No assessment is currently available.</p>}</CourseCard>;
}

function StudyTimer({ title }: { title: string }) {
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setSeconds(value => {
      if (value <= 1) { setRunning(false); return 0; }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = (seconds % 60).toString().padStart(2, '0');
  return <CourseCard className="h-full"><CardHeading title={title} action={<Timer className="h-4 w-4 text-course" />} /><div className="flex items-center justify-between gap-3"><div><p className="text-3xl font-bold tabular-nums tracking-tight text-foreground">{minutes}:{remainder}</p><p className="mt-1 text-[11px] text-muted-foreground">A quiet focus session</p></div><div className="flex gap-2"><button onClick={() => setRunning(value => !value)} className="flex h-10 w-10 items-center justify-center rounded-full bg-course text-primary-foreground" aria-label={running ? 'Pause study timer' : 'Start study timer'}>{running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button><button onClick={() => { setRunning(false); setSeconds(25 * 60); }} className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-muted-foreground" aria-label="Reset study timer"><RotateCcw className="h-4 w-4" /></button></div></div></CourseCard>;
}

function Recommendations({ title }: { title: string }) {
  const { dispatch } = useClassroom();
  return <CourseCard className="h-full"><CardHeading title={title} action={<Sparkles className="h-4 w-4 text-course" />} /><div className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-course-soft text-course"><Lightbulb className="h-4 w-4" /></span><div><p className="text-xs font-semibold leading-5 text-foreground">Revisit trophic levels before your field journal.</p><p className="mt-1 text-xs leading-5 text-muted-foreground">A short review will help you explain energy transfer more confidently.</p><button onClick={() => dispatch({ type: 'SET_VIEW', view: 'resources' })} className="mt-3 text-xs font-bold text-course">Open recommended reading →</button></div></div></CourseCard>;
}

function KnowledgeGaps({ title }: { title: string }) {
  const topics = [{ name: 'Trophic level transfer', value: 62 }, { name: 'Energy pyramids', value: 74 }, { name: 'Ecosystem resilience', value: 48 }];
  return <CourseCard className="h-full"><CardHeading title={title} action={<Target className="h-4 w-4 text-course" />} /><div className="space-y-3">{topics.map(topic => <div key={topic.name}><div className="mb-1.5 flex justify-between text-xs"><span className="text-foreground">{topic.name}</span><span className="font-semibold text-muted-foreground">{topic.value}%</span></div><ProgressBar value={topic.value} /></div>)}</div><p className="mt-4 flex items-center gap-1.5 text-[11px] text-muted-foreground"><Clock3 className="h-3.5 w-3.5" /> Based on recent practice results</p></CourseCard>;
}

function Announcements({ title }: { title: string }) {
  return (
    <CourseCard className="h-full">
      <CardHeading title={title} action={<Megaphone className="h-4 w-4 text-course" />} />
      <div className="flex flex-col items-center justify-center py-6 text-center">
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-accent text-muted-foreground">
          <Megaphone className="h-5 w-5" />
        </span>
        <p className="text-sm font-semibold text-foreground">No announcements</p>
        <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
          Course notices from the authoritative classroom record will appear here when available.
        </p>
      </div>
    </CourseCard>
  );
}

function ClassroomSettings({ title }: { title: string }) {
  const { activeCourse } = useClassroom();
  const enabledCount = activeCourse.modules.filter(module => module.enabled).length;
  return (
    <CourseCard className="h-full">
      <CardHeading title={title} action={<Settings2 className="h-4 w-4 text-course" />} />
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-xl bg-accent/60 px-3 py-2.5">
          <Info className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">
            Use <strong className="text-foreground">Customize</strong> in the header to reorder, enable, or configure components.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-border/70 p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Layout</p>
            <p className="mt-1 font-semibold capitalize text-foreground">{activeCourse.layout}</p>
          </div>
          <div className="rounded-xl border border-border/70 p-3">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Theme</p>
            <p className="mt-1 font-semibold capitalize text-foreground">{activeCourse.theme}</p>
          </div>
          <div className="rounded-xl border border-border/70 p-3 col-span-2">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Visible components</p>
            <p className="mt-1 font-semibold text-foreground">{enabledCount} of {activeCourse.modules.length} enabled</p>
          </div>
        </div>
      </div>
    </CourseCard>
  );
}

function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
}
