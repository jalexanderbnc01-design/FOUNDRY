import { useState } from 'react';
import { ArrowRight, Award, BookOpen, Check, ChevronDown, ChevronRight, Clock3, FileText, FlaskConical, Play } from 'lucide-react';
import { toast } from 'sonner';
import { useClassroom } from './ClassroomContext';
import { CourseCard, EmptyState, StatusBadge } from './ClassroomShared';
import { cn } from '@/lib/utils';
import { courseViews } from './ClassroomHeader';
import { PerformanceDashboard } from './PerformanceDashboard';

export function CourseViewContent() {
  const { state } = useClassroom();
  switch (state.activeView) {
    case 'overview': return null;
    case 'curriculum': return <CurriculumView />;
    case 'lessons': return <LessonsView />;
    case 'assignments': return <AssignmentsView />;
    case 'activities': return <ActivitiesView />;
    case 'resources': return <ResourcesView />;
    case 'assessments': return <AssessmentsView />;
    case 'performance': return <PerformanceView />;
  }
}

function ViewHeading({ description }: { description: string }) {
  const { state } = useClassroom();
  const view = courseViews.find(item => item.id === state.activeView);
  return <div className="mb-5"><h2 className="wallpaper-title text-2xl font-bold tracking-tight">{view?.label}</h2><p className="wallpaper-subtitle mt-1">{description}</p></div>;
}

function CurriculumView() {
  const { activeCourse, state } = useClassroom();
  const [expanded, setExpanded] = useState<string[]>(state.chapters.filter(chapter => chapter.courseId === activeCourse.id).map(chapter => chapter.id));
  const [query, setQuery] = useState('');
  const chapters = state.chapters.filter(chapter => chapter.courseId === activeCourse.id).sort((a, b) => a.position - b.position);
  if (chapters.length === 0) return <EmptyState title="Build your first chapter" description="This course is ready for chapters, lessons, and resources. The reusable records are prepared for a future controller connection." />;
  return <><ViewHeading description="Your course structure, from big ideas to individual lessons." /><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Filter lessons and chapters" className="mb-4 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm" /><div className="space-y-3">{chapters.map(chapter => { const lessons = state.lessons.filter(lesson => lesson.chapterId === chapter.id && (!query || `${chapter.title} ${lesson.title} ${lesson.description||''}`.toLowerCase().includes(query.toLowerCase()))); const resources = state.resources.filter(resource => resource.chapterId === chapter.id); const isOpen = expanded.includes(chapter.id); if(query && !lessons.length && !chapter.title.toLowerCase().includes(query.toLowerCase())) return null; return <CourseCard key={chapter.id} className="p-0"><button onClick={() => setExpanded(ids => ids.includes(chapter.id) ? ids.filter(id => id !== chapter.id) : [...ids, chapter.id])} className="flex w-full items-center gap-4 p-5 text-left" aria-expanded={isOpen}><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-course-soft text-sm font-bold text-course">{chapter.position.toString().padStart(2,'0')}</span><span className="min-w-0 flex-1"><span className="block text-sm font-bold text-foreground">{chapter.title}</span><span className="mt-1 block text-xs text-muted-foreground">{chapter.summary}</span></span><span className="hidden text-[11px] text-muted-foreground sm:block">{lessons.length} lessons · {resources.length} resources</span>{isOpen?<ChevronDown className="h-4 w-4 text-muted-foreground"/>:<ChevronRight className="h-4 w-4 text-muted-foreground"/>}</button>{isOpen&&<div className="border-t border-border px-5 py-3">{lessons.map(lesson=><div key={lesson.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5"><span className={cn('flex h-6 w-6 items-center justify-center rounded-full',lesson.status==='complete'?'bg-success-soft text-success':'bg-accent text-muted-foreground')}>{lesson.status==='complete'?<Check className="h-3 w-3"/>:<BookOpen className="h-3 w-3"/>}</span><span className="flex-1 text-xs font-medium text-foreground">{lesson.title}{lesson.objectives?.length?` · ${lesson.objectives.length} objectives`:''}{lesson.prerequisiteLessonIds?.length?' · prerequisite':''}</span><span className="text-[11px] text-muted-foreground">{lesson.duration} min</span><StatusBadge status={lesson.status}/></div>)}</div>}</CourseCard>})}</div></>;
}

function LessonsView() {
  const { activeCourse, state, dispatch } = useClassroom();
  const lessons = state.lessons.filter(lesson => lesson.courseId === activeCourse.id).sort((a, b) => a.position - b.position);
  if (lessons.length === 0) return <EmptyState title="No lessons yet" description="Add a chapter first, then its lessons will appear in this learning path." />;
  return <><ViewHeading description="Pick up where you left off or revisit an earlier lesson." /><div className="grid gap-3 md:grid-cols-2">{lessons.map((lesson) => <CourseCard key={lesson.id} className="group"><div className="flex items-start gap-4"><span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', lesson.status === 'complete' ? 'bg-success-soft text-success' : 'bg-course-soft text-course')}>{lesson.status === 'complete' ? <Check className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}</span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><p className="text-sm font-bold leading-5 text-foreground">{lesson.title}</p><StatusBadge status={lesson.status} /></div><p className="mt-2 text-xs text-muted-foreground">{lesson.type} · {lesson.duration} min · {state.chapters.find(chapter => chapter.id === lesson.chapterId)?.title}</p><button onClick={() => dispatch({ type: 'SET_LESSON_WORKSPACE', lessonId: lesson.id })} className="mt-4 flex items-center gap-2 text-xs font-bold text-course"><Play className="h-3.5 w-3.5" /> Open integrated lesson</button></div></div></CourseCard>)}</div></>;
}

function AssignmentsView() {
  const { activeCourse, state } = useClassroom();
  const assignments = state.assignments.filter(assignment => assignment.courseId === activeCourse.id);
  if (assignments.length === 0) return <EmptyState title="No assignments yet" description="Assignments added to this course will appear here with due dates and submission status." />;
  return <><ViewHeading description="Plan your work and keep every deadline in view." /><CourseCard className="p-2 sm:p-3">{assignments.map(assignment => <div key={assignment.id} className="flex flex-col gap-3 rounded-2xl p-3 transition-colors hover:bg-accent/60 sm:flex-row sm:items-center"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-course-soft text-course"><FileText className="h-5 w-5" /></span><div className="min-w-0 flex-1"><p className="text-sm font-bold text-foreground">{assignment.title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{assignment.description}</p></div><div className="flex shrink-0 items-center gap-3 pl-14 sm:pl-0"><div className="text-right"><p className="text-xs font-semibold text-foreground">{formatDate(assignment.dueDate)}</p><p className="text-[11px] text-muted-foreground">{assignment.points} points</p></div><StatusBadge status={assignment.status} /></div></div>)}</CourseCard></>;
}

function ActivitiesView() {
  const { activeCourse, state, dispatch } = useClassroom();
  const activities = state.activities.filter(activity => activity.courseId === activeCourse.id);
  if (activities.length === 0) return <EmptyState title="No activities yet" description="Interactive scenarios, labs, and reflections will be ready here." />;
  return <><ViewHeading description="Learn by doing with short, focused practice experiences." /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{activities.map(activity => <CourseCard key={activity.id}><span className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-course-soft text-course"><FlaskConical className="h-5 w-5" /></span><StatusBadge status={activity.status} /><h3 className="mt-3 text-base font-bold leading-6 text-foreground">{activity.title}</h3><p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" /> {activity.kind} · {activity.duration} min</p><button disabled={activity.status === 'locked'} onClick={() => dispatch({ type: 'SET_QUESTION_OPEN', open: true })} className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-course text-xs font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40"><Play className="h-4 w-4" /> {activity.status === 'complete' ? 'Practice again' : activity.status === 'locked' ? 'Complete earlier activity first' : 'Start activity'}</button></CourseCard>)}</div></>;
}

function ResourcesView() {
  const { activeCourse, state } = useClassroom();
  const resources = state.resources.filter(resource => resource.courseId === activeCourse.id);
  if (!resources.length) return <EmptyState title="Your resource shelf is empty" description="Course readings, slides, links, and datasets will be organized here." />;
  return <><ViewHeading description="Collections and references remain owned by their source application." /><CourseCard className="p-3"><p className="mb-2 text-xs font-semibold text-muted-foreground">Course references</p><div className="grid gap-2 md:grid-cols-2">{resources.map(resource => <button key={resource.id} onClick={() => toast.info(`${resource.title} remains a reference owned by its source application.`)} className="flex items-center gap-4 rounded-2xl border border-border/70 p-4 text-left transition-colors hover:bg-accent"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-course-soft text-[10px] font-bold text-course">{resource.contentType || resource.kind}</span><span className="min-w-0 flex-1"><span className="block text-sm font-bold text-foreground">{resource.title}</span><span className="mt-1 block text-xs text-muted-foreground">{resource.detail} · {resource.availability || 'remote'}</span></span></button>)}</div></CourseCard></>;
}

function AssessmentsView() {
  const { activeCourse, state, dispatch } = useClassroom();
  const assessments = state.assessments.filter(assessment => assessment.courseId === activeCourse.id);
  if (assessments.length === 0) return <EmptyState title="No assessments yet" description="Quizzes and knowledge checks will appear here when they are added." />;
  return <><ViewHeading description="Check your understanding and see where to focus next." /><div className="space-y-3">{assessments.map(assessment => <CourseCard key={assessment.id}><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-course-soft text-course"><Award className="h-5 w-5" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold text-foreground">{assessment.title}</h3><StatusBadge status={assessment.status} /></div><p className="mt-1 text-xs text-muted-foreground">{assessment.questions} questions · {assessment.duration} minutes</p></div>{assessment.score !== undefined ? <div className="text-left sm:text-right"><p className="text-2xl font-bold text-course">{assessment.score}%</p><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Latest score</p></div> : <button onClick={() => dispatch({ type: 'SET_QUESTION_OPEN', open: true })} disabled={assessment.status === 'upcoming'} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-course px-4 text-xs font-bold text-primary-foreground disabled:opacity-40">Practice now <ArrowRight className="h-4 w-4" /></button>}</div></CourseCard>)}</div></>;
}

function PerformanceView() {
  return (
    <>
      <ViewHeading description="Your learning progress backed by the FOUNDRY performance engine." />
      <PerformanceDashboard />
    </>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('en', { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`));
}
