// Floating ActivityRenderer panel — same z-50 overlay as PracticePanel.
// Renders a stored authored activity. When the stored activity is absent or
// invalid, shows an explicit error state with an opt-in practice mode that
// clearly labels the fixture as a demonstration (not an authored activity).

import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useClassroom } from './ClassroomContext';
import { ActivityRenderer } from '@shared-engines/ActivityRenderer';
import { getActivitiesForCourse } from '@shared-engines/activityStore';
import { validateActivity } from '@shared-engines/activityEngine';
import { fixtureActivity } from './practiceFixtures';

export function ActivityRendererPanel() {
  const { dispatch, state, activeCourse } = useClassroom();
  const [practiceMode, setPracticeMode] = useState(false);

  const activities = getActivitiesForCourse(activeCourse.id);
  const target = state.activityRendererId
    ? activities.find(a => a.id === state.activityRendererId)
    : activities[0];

  const validationErrors = target ? validateActivity(target) : [];
  const isValid = target != null && validationErrors.length === 0;

  function onClose() {
    dispatch({ type: 'SET_ACTIVITY_RENDERER_OPEN', open: false });
    setPracticeMode(false);
  }

  const panelClass =
    'fixed bottom-4 right-4 z-50 flex max-h-[calc(100vh-32px)] w-[min(460px,calc(100vw-32px))] flex-col overflow-y-auto rounded-[24px] border border-tint-12 bg-card/95 p-5 shadow-2xl backdrop-blur-2xl animate-scale-in';

  // Happy path: authored activity is valid — render it directly.
  if (isValid && !practiceMode) {
    return (
      <section className={panelClass} aria-label="Interactive activity">
        <ActivityRenderer
          activity={target!}
          courseRef={activeCourse.id}
          onClose={onClose}
        />
      </section>
    );
  }

  // Practice mode: explicitly labeled fixture.
  if (practiceMode) {
    return (
      <section className={panelClass} aria-label="Practice mode — demonstration fixture">
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span><strong className="text-foreground">Practice mode</strong> — this is a demonstration fixture, not your authored activity. Results are not recorded as authoritative evidence.</span>
        </div>
        <ActivityRenderer
          activity={fixtureActivity(activeCourse.id, activeCourse.title)}
          courseRef={activeCourse.id}
          onClose={onClose}
        />
      </section>
    );
  }

  // Error state: no activity or invalid activity.
  const reason = !target
    ? 'No activity has been authored for this course yet.'
    : `The authored activity has validation issues: ${validationErrors.join(', ')}.`;

  return (
    <section className={panelClass} aria-label="Activity unavailable">
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-warning/10 text-warning">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <div>
          <p className="text-sm font-bold text-foreground">Activity not configured</p>
          <p className="mt-2 max-w-xs text-xs text-muted-foreground leading-5">{reason}</p>
        </div>
        <div className="flex flex-col gap-2 w-full">
          <button
            onClick={() => setPracticeMode(true)}
            className="rounded-xl border border-border px-4 py-2.5 text-xs font-medium text-muted-foreground hover:bg-accent"
          >
            Use practice mode (demonstration fixture)
          </button>
          <button
            onClick={onClose}
            className="text-xs text-muted-foreground/70 hover:text-muted-foreground"
          >
            Close
          </button>
        </div>
      </div>
    </section>
  );
}
