import { TaskList } from '@/components/app/TaskList';
import { TaskDetailPanel } from '@/components/app/TaskDetailPanel';
import { useApp } from '@/context/AppContext';
import { useClassroom } from './ClassroomContext';
import { ClassroomHeader } from './ClassroomHeader';
import { CourseOverview } from './CourseOverview';
import { CourseViewContent } from './CourseViews';
import { AllAssignmentsPage, CalendarPage, CourseLibraryPage, LearningProgressPage } from './ClassroomPages';
import { PracticePanel } from './PracticePanel';
import { ActivityRendererPanel } from './ActivityRendererPanel';
import { LessonWorkspace } from './LessonWorkspace';
import { ClassroomAccessUnavailable } from './ClassroomAccessUnavailable';

export function ClassroomWorkspace() {
  const { state: appState } = useApp();
  const { state, accessBlocked } = useClassroom();
  // Phase 8A-01: while access is refused, no course-related view renders local or sample content.
  const courseDataSection = state.section !== 'home' && state.section !== 'today';
  if (accessBlocked && courseDataSection) {
    return <ClassroomAccessUnavailable />;
  }

  return (
    <>
      {state.section === 'course' ? (
        <>
          <ClassroomHeader />
          {state.lessonWorkspaceLessonId ? <LessonWorkspace lessonId={state.lessonWorkspaceLessonId} /> : state.activeView === 'overview' ? <CourseOverview /> : <CourseViewContent />}
        </>
      ) : state.section === 'home' || state.section === 'today' ? (
        <div className="mx-auto w-full max-w-[680px] pt-2"><TaskList /></div>
      ) : state.section === 'assignments' ? <AllAssignmentsPage />
        : state.section === 'calendar' ? <CalendarPage />
          : state.section === 'progress' ? <LearningProgressPage />
            : <CourseLibraryPage />}
      {appState.activeTaskId && <TaskDetailPanel />}
      {state.questionOpen && !accessBlocked && <PracticePanel />}
      {state.activityRendererOpen && !accessBlocked && <ActivityRendererPanel />}
    </>
  );
}
