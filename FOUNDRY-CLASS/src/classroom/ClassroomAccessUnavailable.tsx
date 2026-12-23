import { useState } from 'react';
import { ArrowLeft, CloudOff, RefreshCw } from 'lucide-react';
import { useClassroom } from './ClassroomContext';

// Phase 8A-01: one honest access-unavailable screen. Shown in place of every
// course-related view when package access is refused. It names no course,
// teacher, assignment, lesson, grade or submission, because none of those are
// shown while access is refused.
export function ClassroomAccessUnavailable() {
  const { dispatch, refreshPackages, packageSync } = useClassroom();
  const [helpOpen, setHelpOpen] = useState(false);
  const retrying = packageSync === 'pending';

  return (
    <section aria-labelledby="access-unavailable-title" className="mx-auto mt-8 w-full max-w-[560px] rounded-2xl border border-amber-300/60 bg-card/90 p-6 shadow-sm backdrop-blur-xl">
      <div className="flex items-start gap-3">
        <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="access-unavailable-title" className="text-lg font-bold text-foreground">Course access is unavailable</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Your course records could not be loaded for this account. Nothing from local or sample data is shown in their place.
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void refreshPackages()}
          disabled={retrying}
          className="flex h-10 items-center gap-2 rounded-full bg-course px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          <RefreshCw className={retrying ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} aria-hidden="true" />
          {retrying ? 'Retrying…' : 'Retry'}
        </button>
        <button
          type="button"
          onClick={() => dispatch({ type: 'SET_SECTION', section: 'home' })}
          className="flex h-10 items-center gap-2 rounded-full border border-tint-12 bg-card/85 px-4 text-sm font-semibold text-foreground transition-colors hover:bg-card"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        <button
          type="button"
          onClick={() => setHelpOpen(open => !open)}
          aria-expanded={helpOpen}
          aria-controls="access-unavailable-help"
          className="flex h-10 items-center rounded-full border border-tint-12 bg-card/85 px-4 text-sm font-semibold text-foreground transition-colors hover:bg-card"
        >
          Connection Help
        </button>
      </div>

      {helpOpen && (
        <div id="access-unavailable-help" className="mt-4 rounded-xl border border-border bg-background/70 p-4 text-sm text-muted-foreground">
          <ul className="list-disc space-y-1 pl-5">
            <li>Check that you are signed in to the account enrolled in this course.</li>
            <li>Confirm your enrollment is active for the current term.</li>
            <li>Select Retry after the institution's systems are back.</li>
            <li>If the problem continues, contact your institution's support desk.</li>
          </ul>
        </div>
      )}
    </section>
  );
}
