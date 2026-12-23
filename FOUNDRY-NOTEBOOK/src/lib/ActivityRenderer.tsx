// Shared Activity Renderer — supports quiz, fill-blank, matching, ordering, flashcards.
// Unsupported activity types (drag-drop, interactive-image, timeline, presentation, sequence)
// render an unavailable state. No AI inference. No automatic academic grading.
// Import via: @shared-engines/ActivityRenderer

import React, { useState, useEffect, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  BookOpen,
  X,
  AlertCircle,
  Clock,
} from 'lucide-react';
import type { Activity, ActivityState } from './activityEngine';
import { validateActivity, transitionActivity } from './activityEngine';
import { QuestionPanel } from './QuestionPanel';
import type { QuestionWithOptions } from './QuestionPanel';

// ─── Storage ──────────────────────────────────────────────────────────────────

const ACTIVITY_STATE_KEY = 'foundry-activity-state-v1';

function loadActivityState(activityId: string): ActivityState | null {
  try {
    const raw = localStorage.getItem(ACTIVITY_STATE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, ActivityState>;
    return all[activityId] ?? null;
  } catch {
    return null;
  }
}

function saveActivityState(state: ActivityState): void {
  try {
    const raw = localStorage.getItem(ACTIVITY_STATE_KEY);
    const all: Record<string, ActivityState> = raw ? JSON.parse(raw) : {};
    all[state.activityId] = state;
    localStorage.setItem(ACTIVITY_STATE_KEY, JSON.stringify(all));
  } catch {
    // localStorage unavailable — state lives in memory only
  }
}

function clearActivityState(activityId: string): void {
  try {
    const raw = localStorage.getItem(ACTIVITY_STATE_KEY);
    if (!raw) return;
    const all = JSON.parse(raw) as Record<string, ActivityState>;
    delete all[activityId];
    localStorage.setItem(ACTIVITY_STATE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

function makeIdleState(activityId: string): ActivityState {
  return { activityId, status: 'idle', index: 0, responses: {}, updatedAt: Date.now() };
}

// ─── Supported types ──────────────────────────────────────────────────────────

const SUPPORTED_ACTIVITY_TYPES = new Set([
  'quiz', 'fill-blank', 'matching', 'ordering', 'flashcards',
]);

// ─── Flashcard renderer ───────────────────────────────────────────────────────

interface FlashcardProps {
  questions: QuestionWithOptions[];
  index: number;
  onNext: () => void;
  onPrev: () => void;
}

function FlashcardRenderer({ questions, index, onNext, onPrev }: FlashcardProps) {
  const [flipped, setFlipped] = useState(false);
  const q = questions[index];

  useEffect(() => { setFlipped(false); }, [index]);

  if (!q) return null;

  return (
    <div className="flex flex-col gap-4">
      <div
        className="cursor-pointer rounded-2xl border border-tint-12 bg-card p-6 min-h-[160px] flex items-center justify-center text-center select-none"
        onClick={() => setFlipped(f => !f)}
        role="button"
        aria-label={flipped ? 'Show front' : 'Flip card'}
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
            {flipped ? 'Answer' : 'Question'}
          </p>
          <p className="text-base font-medium text-foreground">
            {flipped ? q.answers[0] : q.prompt}
          </p>
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground">Tap card to flip</p>
      <div className="flex items-center justify-between">
        <button
          onClick={onPrev}
          disabled={index === 0}
          className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" /> Prev
        </button>
        <span className="text-sm text-muted-foreground">{index + 1} / {questions.length}</span>
        <button
          onClick={onNext}
          disabled={index === questions.length - 1}
          className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-accent disabled:opacity-30"
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Unavailable state ────────────────────────────────────────────────────────

function UnavailableRenderer({ type }: { type: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <AlertCircle className="h-10 w-10 text-muted-foreground/50" />
      <p className="text-sm font-medium text-muted-foreground">
        Activity type <span className="font-mono text-foreground">{type}</span> is not yet available.
      </p>
      <p className="text-xs text-muted-foreground/70">
        Support for this activity type is planned for a future release.
      </p>
    </div>
  );
}

// ─── Review panel ─────────────────────────────────────────────────────────────

function ReviewPanel({
  activity,
  state,
  onReset,
}: {
  activity: Activity;
  state: ActivityState;
  onReset: () => void;
}) {
  const questions = activity.questions ?? [];
  const answered = Object.keys(state.responses).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl bg-tint-soft/60 p-4">
        <p className="text-sm font-semibold text-foreground">Session complete</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {answered} of {questions.length} question{questions.length !== 1 ? 's' : ''} answered
        </p>
      </div>
      {questions.map(q => {
        const resp = state.responses[q.id];
        return (
          <div key={q.id} className="rounded-lg border border-tint-12 p-3">
            <p className="text-xs text-muted-foreground mb-1">{q.type}</p>
            <p className="text-sm font-medium text-foreground mb-2">{q.prompt}</p>
            {resp !== undefined ? (
              <p className="text-xs text-tint-foreground bg-tint-soft/60 rounded px-2 py-1">
                Your answer: {Array.isArray(resp) ? resp.join(', ') : resp}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground/60">Not answered</p>
            )}
          </div>
        );
      })}
      <button
        onClick={onReset}
        className="flex items-center justify-center gap-2 rounded-xl border border-tint-12 px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent"
      >
        <RotateCcw className="h-4 w-4" /> Start over
      </button>
    </div>
  );
}

// ─── ActivityRenderer ─────────────────────────────────────────────────────────

export interface ActivityRendererProps {
  activity: Activity;
  courseRef?: string;
  lessonRef?: string;
  sessionId?: string;
  onClose?: () => void;
}

export function ActivityRenderer({
  activity,
  courseRef,
  lessonRef,
  sessionId,
  onClose,
}: ActivityRendererProps) {
  const errors = validateActivity(activity);

  const [actState, setActState] = useState<ActivityState>(() => {
    const saved = loadActivityState(activity.id);
    return saved ?? makeIdleState(activity.id);
  });

  const [showReview, setShowReview] = useState(false);

  const transition = useCallback(
    (action: 'start' | 'pause' | 'resume' | 'reset' | 'complete', response?: string | string[]) => {
      setActState(prev => {
        const next = transitionActivity(activity, prev, action, response);
        saveActivityState(next);
        return next;
      });
    },
    [activity]
  );

  const handleReset = useCallback(() => {
    clearActivityState(activity.id);
    setActState(makeIdleState(activity.id));
    setShowReview(false);
  }, [activity.id]);

  const handlePrev = useCallback(() => {
    setActState(prev => {
      if (prev.index === 0) return prev;
      const next = { ...prev, index: prev.index - 1, updatedAt: Date.now() };
      saveActivityState(next);
      return next;
    });
  }, []);

  const handleNext = useCallback(() => {
    const questions = activity.questions ?? [];
    setActState(prev => {
      if (prev.index >= questions.length - 1) return prev;
      const next = { ...prev, index: prev.index + 1, updatedAt: Date.now() };
      saveActivityState(next);
      return next;
    });
  }, [activity.questions]);

  const isSupported = SUPPORTED_ACTIVITY_TYPES.has(activity.type);
  const questions = (activity.questions ?? []) as QuestionWithOptions[];
  const hasRestoredSession = actState.status !== 'idle' && actState.updatedAt < Date.now() - 1000;

  if (errors.length > 0) {
    return (
      <div className="flex flex-col gap-2 p-4">
        <p className="text-sm font-semibold text-destructive">Invalid activity</p>
        <ul className="text-xs text-muted-foreground list-disc list-inside">
          {errors.map(e => <li key={e}>{e}</li>)}
        </ul>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0">
      {/* Header */}
      <div className="flex items-start gap-3 pb-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-tint-soft text-tint-foreground">
          <BookOpen className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            {activity.type}
          </p>
          <h3 className="text-base font-bold text-foreground">{activity.title}</h3>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
            aria-label="Close activity"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Instructions */}
      {activity.instructions && actState.status === 'idle' && (
        <p className="text-sm text-muted-foreground mb-4">{activity.instructions}</p>
      )}

      {/* Restored session banner */}
      {hasRestoredSession && actState.status === 'paused' && (
        <div className="mb-4 flex items-center gap-2 rounded-xl bg-tint-soft/60 px-3 py-2 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" />
          Session paused — resume or start over
        </div>
      )}

      {/* Idle state */}
      {actState.status === 'idle' && (
        <button
          onClick={() => transition('start')}
          className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <Play className="h-4 w-4" /> Start activity
        </button>
      )}

      {/* Active / paused state */}
      {(actState.status === 'active' || actState.status === 'paused') && !showReview && (
        <>
          {/* Lifecycle controls */}
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-1">
              {actState.status === 'active' ? (
                <button
                  onClick={() => transition('pause')}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
              ) : (
                <button
                  onClick={() => transition('resume')}
                  className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-accent"
                >
                  <Play className="h-3.5 w-3.5" /> Resume
                </button>
              )}
              <button
                onClick={handleReset}
                className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
            <button
              onClick={() => { transition('complete'); setShowReview(true); }}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
            >
              <CheckSquare className="h-3.5 w-3.5" /> Complete
            </button>
          </div>

          {/* Paused overlay */}
          {actState.status === 'paused' && (
            <div className="mb-4 flex flex-col items-center gap-2 rounded-xl bg-tint-soft/40 py-6">
              <Pause className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">Activity paused</p>
              <button
                onClick={() => transition('resume')}
                className="mt-1 flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <Play className="h-3 w-3" /> Resume
              </button>
            </div>
          )}

          {/* Content area */}
          {actState.status === 'active' && (
            <>
              {!isSupported && <UnavailableRenderer type={activity.type} />}

              {isSupported && activity.type === 'flashcards' && questions.length > 0 && (
                <FlashcardRenderer
                  questions={questions}
                  index={actState.index}
                  onNext={handleNext}
                  onPrev={handlePrev}
                />
              )}

              {isSupported && activity.type !== 'flashcards' && questions.length > 0 && (
                <QuestionPanel
                  questions={questions}
                  {...(courseRef !== undefined && { courseRef })}
                  {...(lessonRef !== undefined && { lessonRef })}
                  {...(sessionId !== undefined && { sessionId })}
                  provenance="demonstration"
                />
              )}

              {isSupported && questions.length === 0 && (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <AlertCircle className="h-8 w-8 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No questions configured for this activity.</p>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Review / completed state */}
      {(actState.status === 'completed' || showReview) && (
        <ReviewPanel
          activity={activity}
          state={actState}
          onReset={handleReset}
        />
      )}
    </div>
  );
}
