// FOUNDRY Class Practice Panel — thin wrapper around the shared QuestionPanel.
// All question-type rendering, attempt recording, and interaction logic lives
// in QuestionPanel (FOUNDRY-NOTEBOOK/src/lib), accessed via @shared-engines alias.

import { MessageCircleQuestion, X } from 'lucide-react';
import { useClassroom } from './ClassroomContext';
import { QuestionPanel } from '@shared-engines/QuestionPanel';
import { fixtureQuestions } from './practiceFixtures';

export function PracticePanel() {
  const { dispatch, activeCourse } = useClassroom();

  return (
    <section
      className="fixed bottom-4 right-4 z-50 flex max-h-[calc(100vh-32px)] w-[min(440px,calc(100vw-32px))] flex-col overflow-y-auto rounded-[24px] border border-tint-12 bg-card/95 p-5 shadow-2xl backdrop-blur-2xl animate-scale-in"
      aria-label="Interactive practice question"
    >
      {/* Course-branded header */}
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-course-soft text-course">
          <MessageCircleQuestion className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-course">
            Practice with {activeCourse.title}
          </p>
          <h2 className="mt-0.5 text-lg font-bold tracking-tight text-foreground">
            Question workspace
          </h2>
        </div>
        <button
          onClick={() => dispatch({ type: 'SET_QUESTION_OPEN', open: false })}
          className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Close question panel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Shared QuestionPanel with all 8 type renderers */}
      <QuestionPanel
        questions={fixtureQuestions}
        courseRef={activeCourse.id}
        courseTitle={activeCourse.title}
        provenance="demonstration"
      />
    </section>
  );
}
