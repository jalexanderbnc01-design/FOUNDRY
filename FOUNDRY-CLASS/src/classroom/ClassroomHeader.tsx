import { useState } from 'react';
import { CloudOff, Menu, MessageCircleQuestion, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { useClassroom } from './ClassroomContext';
import type { Activity } from '@shared-engines/activityEngine';
import { saveActivity } from '@shared-engines/activityStore';
import { ComponentBay } from './ComponentBay';
import { EducationAppsMenu } from './EducationAppsMenu';
import { CourseCustomizationDialog } from './CourseDialogs';
import { cn } from '@/lib/utils';
import type { CourseView } from './types';

export const courseViews: { id: CourseView; label: string }[] = [
  { id: 'overview', label: 'Classroom Overview' },
  { id: 'curriculum', label: 'Curriculum' },
  { id: 'lessons', label: 'Lessons' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'activities', label: 'Learning Activities' },
  { id: 'resources', label: 'Resources' },
  { id: 'assessments', label: 'Assessments' },
  { id: 'performance', label: 'Student Performance' },
];

export function ClassroomHeader() {
  const { state: appState, dispatch: appDispatch } = useApp();
  const { state, dispatch, activeCourse, packageSync, packageSyncError, refreshPackages } = useClassroom();
  const [customizationOpen, setCustomizationOpen] = useState(false);
  const [bayOpen, setBayOpen] = useState(false);

  function handlePreviewActivity(activity: Activity) {
    saveActivity({ ...activity, courseId: activeCourse.id });
    dispatch({ type: 'SET_ACTIVITY_RENDERER_OPEN', open: true, activityId: activity.id });
    setBayOpen(false);
  }

  return (
    <>
      <div className="mb-5 pl-12 md:pl-0">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {!appState.sidebarOpen && (
              <button onClick={() => appDispatch({ type: 'TOGGLE_SIDEBAR' })} className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-tint-12 bg-card/75 text-foreground backdrop-blur-xl md:flex" aria-label="Open sidebar">
                <Menu className="h-4 w-4" />
              </button>
            )}
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl sg-surface sg-layer-raised text-2xl">{activeCourse.icon}</span>
            <div className="min-w-0">
              <p className="wallpaper-subtitle">{activeCourse.code}</p>
              <h1 className="wallpaper-title break-words text-3xl font-bold leading-tight tracking-[-0.04em] md:text-[38px] md:leading-[1.2]">{activeCourse.title}</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EducationAppsMenu />
            <button onClick={() => setBayOpen(true)} className="flex h-10 items-center gap-2 rounded-full border border-tint-12 bg-card/85 px-4 text-sm font-semibold text-foreground shadow-sm backdrop-blur-xl transition-colors hover:bg-card">
              <SlidersHorizontal className="h-4 w-4" /> Customize
            </button>
            <button onClick={() => dispatch({ type: 'SET_QUESTION_OPEN', open: true })} className="flex h-10 items-center gap-2 rounded-full bg-course px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90">
              <MessageCircleQuestion className="h-4 w-4" /> <span className="hidden sm:inline">Ask a question</span><span className="sm:hidden">Practice</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-1 rounded-2xl border border-tint-12 bg-card/80 p-1.5 shadow-sm backdrop-blur-xl" role="tablist" aria-label="Classroom views">
        {courseViews.map(view => (
          <button
            key={view.id}
            onClick={() => dispatch({ type: 'SET_VIEW', view: view.id })}
            className={cn('shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition-colors', state.activeView === view.id ? 'bg-foreground text-background shadow-sm' : 'text-muted-foreground hover:bg-accent hover:text-foreground')}
            role="tab"
            aria-selected={state.activeView === view.id}
          >
            {view.label}
          </button>
        ))}
      </div>

      {packageSync !== 'synced' && (
        <div className={cn('mb-4 flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-semibold backdrop-blur-xl',
          packageSync === 'error' || packageSync === 'unavailable'
            ? 'border-amber-300/60 bg-amber-50/80 text-amber-900'
            : 'border-tint-12 bg-card/80 text-muted-foreground')}>
          {packageSync === 'error' || packageSync === 'unavailable' ? <CloudOff className="h-3.5 w-3.5 shrink-0" /> : <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />}
          <span className="min-w-0 flex-1">
            {packageSync === 'pending' && 'Loading stored package content…'}
            {packageSync === 'empty' && 'No educational packages are assigned to you yet.'}
            {(packageSync === 'unavailable' || packageSync === 'error') && (
              <span>
                {packageSyncError === 'unauthorized' || packageSyncError === 'forbidden'
                  ? 'Package access was denied. Sign-in or enrollment may be required.'
                  : packageSyncError === 'invalid-response'
                    ? 'The package service returned an invalid response.'
                    : packageSyncError === 'not-found'
                      ? 'No package content is published for you yet.'
                      : 'Stored package content is unavailable right now.'}
                {' '}Showing local classroom records, not confirmed package content. Nothing was replaced with substitute data.
              </span>
            )}
          </span>
          {(packageSync === 'unavailable' || packageSync === 'error') && (
            <button onClick={() => void refreshPackages()} className="flex shrink-0 items-center gap-1 rounded-lg border border-current/30 px-2.5 py-1 text-[11px] font-bold">
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      )}

      <ComponentBay open={bayOpen} onOpenChange={setBayOpen} onAppearance={() => { setBayOpen(false); setCustomizationOpen(true); }} onPreviewActivity={handlePreviewActivity} />
      <CourseCustomizationDialog open={customizationOpen} onOpenChange={setCustomizationOpen} />
    </>
  );
}
