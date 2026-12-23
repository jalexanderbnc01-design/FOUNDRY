import { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleGauge,
  FileText,
  GraduationCap,
  Home,
  Layers3,
  Library,
  Menu,
  Plus,
  Settings,
  PanelLeftClose,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { useClassroom } from './ClassroomContext';
import { AddCourseDialog } from './CourseDialogs';
import { SettingsDialog } from '@/components/app/SettingsDialog';
import { cn } from '@/lib/utils';
import type { ClassroomSection, CourseView } from './types';

const navigation: { id: Exclude<ClassroomSection, 'course'>; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'assignments', label: 'Assignments', icon: FileText },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'progress', label: 'Learning Progress', icon: CircleGauge },
  { id: 'library', label: 'Course Library', icon: Library },
];

export function ClassroomSidebar() {
  const { state: appState, dispatch: appDispatch } = useApp();
  const { state, dispatch, activeCourse, accessBlocked } = useClassroom();
  const isMobile = useIsMobile();
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const selectSection = (section: ClassroomSection) => {
    dispatch({ type: 'SET_SECTION', section });
    if (section === 'home') appDispatch({ type: 'SET_ACTIVE_LIST', payload: 'inbox' });
    if (section === 'today') appDispatch({ type: 'SET_ACTIVE_LIST', payload: 'today' });
    if (isMobile && appState.sidebarOpen) appDispatch({ type: 'TOGGLE_SIDEBAR' });
  };

  const selectCourse = (courseId: string, view?: CourseView) => {
    dispatch({ type: 'SET_COURSE', courseId });
    if (view) dispatch({ type: 'SET_VIEW', view });
    if (isMobile && appState.sidebarOpen) appDispatch({ type: 'TOGGLE_SIDEBAR' });
  };

  return (
    <>
      <button
        onClick={() => appDispatch({ type: 'TOGGLE_SIDEBAR' })}
        className={cn('fixed top-4 z-50 flex h-10 w-10 items-center justify-center rounded-full border border-tint-12 bg-card/85 text-foreground shadow-lg backdrop-blur-xl transition-[left] duration-300 md:hidden', appState.sidebarOpen ? 'left-[204px]' : 'left-4')}
        aria-label="Toggle classroom menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {appState.sidebarOpen && (
        <button
          className="fixed inset-0 z-30 bg-foreground/20 md:hidden"
          onClick={() => appDispatch({ type: 'TOGGLE_SIDEBAR' })}
          aria-label="Close classroom menu"
        />
      )}

      <aside
        className={cn(
          'fixed bottom-3 left-3 top-3 z-40 flex w-[248px] flex-col overflow-hidden rounded-[22px] border border-tint-12 bg-card/90 shadow-xl backdrop-blur-2xl transition-transform duration-300',
          appState.sidebarOpen ? 'translate-x-0' : '-translate-x-[calc(100%+16px)]',
        )}
        aria-label="Classroom navigation"
      >
        <div className="flex items-center gap-3 px-5 pb-5 pt-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-background">
            <Layers3 className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold tracking-[-0.02em] text-foreground">FOUNDRY</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Education</p>
          </div>
          <button
            onClick={() => appDispatch({ type: 'TOGGLE_SIDEBAR' })}
            className="hidden h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:flex"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <div className="space-y-1">
            {navigation.map(item => {
              const active = state.section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectSection(item.id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors',
                    active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                  )}
                  aria-current={active ? 'page' : undefined}
                >
                  <item.icon className="h-[17px] w-[17px]" />
                  <span className="flex-1">{item.label}</span>
                  {item.id === 'assignments' && !accessBlocked && (
                    <span className="rounded-full bg-course-soft px-2 py-0.5 text-[11px] font-bold text-course">
                      {state.assignments.filter(assignment => assignment.status !== 'submitted').length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!accessBlocked && (<>
          <div className="mx-3 my-5 h-px bg-border" />
          <div className="mb-2 flex items-center justify-between px-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-muted-foreground">My Courses</p>
            <button
              onClick={() => setAddOpen(true)}
              className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="Add Course"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-1">
            {state.courses.map(course => {
              const expanded = state.expandedCourseIds.includes(course.id);
              const active = state.section === 'course' && activeCourse.id === course.id;
              const chapters = state.chapters.filter(chapter => chapter.courseId === course.id);
              return (
                <div key={course.id}>
                  <div className={cn('group flex items-center rounded-xl transition-colors', active ? 'bg-accent' : 'hover:bg-accent/60')}>
                    <button
                      onClick={() => dispatch({ type: 'TOGGLE_COURSE_TREE', courseId: course.id })}
                      className="flex h-10 w-7 shrink-0 items-center justify-center text-muted-foreground"
                      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${course.title}`}
                      aria-expanded={expanded}
                    >
                      {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      onClick={() => selectCourse(course.id)}
                      className="flex h-10 min-w-0 flex-1 items-center gap-2 pr-3 text-left"
                      aria-current={active ? 'page' : undefined}
                    >
                      <span className="text-base" aria-hidden="true">{course.icon}</span>
                      <span className={cn('truncate text-[13px] font-medium', active ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground')}>{course.title}</span>
                    </button>
                  </div>
                  {expanded && (
                    <div className="ml-[26px] border-l border-border py-1 pl-3">
                      {chapters.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">No chapters yet</p>}
                      {chapters.map(chapter => {
                        const lessons = state.lessons.filter(lesson => lesson.chapterId === chapter.id);
                        const resources = state.resources.filter(resource => resource.chapterId === chapter.id);
                        return (
                          <div key={chapter.id} className="py-1">
                            <button
                              onClick={() => selectCourse(course.id, 'curriculum')}
                              className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-foreground/80 transition-colors hover:bg-accent"
                            >
                              {chapter.title}
                            </button>
                            <div className="ml-2 mt-0.5 space-y-0.5">
                              {lessons.slice(0, 2).map(lesson => (
                                <button
                                  key={lesson.id}
                                  onClick={() => selectCourse(course.id, 'lessons')}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                >
                                  <BookOpen className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{lesson.title}</span>
                                </button>
                              ))}
                              {resources.length > 0 && (
                                <button
                                  onClick={() => selectCourse(course.id, 'resources')}
                                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                >
                                  <Library className="h-3 w-3 shrink-0" />
                                  {resources.length} course resources
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={() => setAddOpen(true)}
            className="mt-3 flex h-10 w-full items-center gap-3 rounded-xl border border-dashed border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-4 w-4" />
            Add Course
          </button>
          </>)}
        </nav>

        <div className="border-t border-border p-3">
          <button
            onClick={() => setSettingsOpen(true)}
            className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Settings className="h-[17px] w-[17px]" />
            Settings
          </button>
          <div className="mt-2 flex items-center gap-3 rounded-xl bg-accent/60 px-3 py-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-course text-xs font-bold text-primary-foreground">JH</span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">Jamie Hernandez</p>
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><GraduationCap className="h-3 w-3" /> Learner workspace</p>
            </div>
          </div>
        </div>
      </aside>

      <AddCourseDialog open={addOpen} onOpenChange={setAddOpen} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
