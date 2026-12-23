// Shared Question Panel — reusable across FOUNDRY-CLASS, FOUNDRY-NOTEBOOK, and future apps.
// Import via: @shared-engines/QuestionPanel (Vite alias → FOUNDRY-NOTEBOOK/src/lib)
// Supports all 8 engine question types. No AI inference. No automatic academic grading.
// Attempt records are stored locally (attemptStore); syncStatus tracks future integration.

import React, { useState, useEffect } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Lightbulb,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { evaluateQuestion } from './questionEngine';
import type { Question } from './questionEngine';
import {
  recordAttempt,
  generateAttemptId,
  generateSessionId,
  getAttemptsByQuestion,
  clearSession,
} from './attemptStore';
import type { QuestionAttempt } from './attemptStore';

// Extends Question with optional selectable choices for multiple-choice/multiple-selection.
// The engine only stores correct answers; callers supply the full option set.
export interface QuestionWithOptions extends Question {
  options?: string[];
}

export type { QuestionAttempt };

export interface QuestionPanelProps {
  questions: QuestionWithOptions[];
  sourceLabel?: string;
  courseRef?: string;
  lessonRef?: string;
  sessionId?: string;
  onAttempt?: (attempt: QuestionAttempt) => void;
  onClose?: () => void;
  courseTitle?: string;
  /** Test and demonstration attempts remain outside authoritative performance. */
  provenance?: 'authoritative' | 'fixture' | 'demonstration';
}

// --- internal phase types ---

interface AnsweringPhase {
  kind: 'answering';
  hintOpen: boolean;
  selectedSingle: string;
  selectedMulti: string[];
  written: string;
  numericInput: string;
  matchMap: Record<string, string>;
  orderedItems: string[];
}

interface ResultPhase {
  kind: 'result';
  status: 'correct' | 'incorrect' | 'partial' | 'manual-review';
  explanation?: string;
  next?: string;
  hintUsed: boolean;
}

interface ManualReviewPhase {
  kind: 'manual-review';
  hintUsed: boolean;
}

type Phase = AnsweringPhase | ResultPhase | ManualReviewPhase;

// --- helpers ---

function clsn(...args: (string | false | undefined | null)[]): string {
  return args.filter(Boolean).join(' ');
}

function idSeed(id: string): number {
  return id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
}

function deterministicShuffle<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.abs((seed * 2654435769 + i) % (i + 1));
    const left = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = left;
  }
  return copy;
}

function initialPhase(q: QuestionWithOptions): Phase {
  return {
    kind: 'answering',
    hintOpen: false,
    selectedSingle: '',
    selectedMulti: [],
    written: '',
    numericInput: '',
    matchMap: {},
    orderedItems:
      q.type === 'ordering'
        ? deterministicShuffle([...q.answers], idSeed(q.id))
        : [],
  };
}

function getDisplayOptions(q: QuestionWithOptions): string[] {
  if (q.options && q.options.length > 0) return q.options;
  if (q.type === 'true-false') return ['True', 'False'];
  return q.answers;
}

function extractMatchParts(answers: string[]): { terms: string[]; defs: string[] } {
  return {
    terms: answers.map(a => a.split('=')[0]?.trim() ?? a),
    defs: answers.map(a => a.split('=')[1]?.trim() ?? a),
  };
}

function typeLabel(type: string): string {
  const labels: Record<string, string> = {
    'multiple-choice': 'Multiple choice',
    'multiple-selection': 'Select all that apply',
    'true-false': 'True or false',
    'short-answer': 'Short answer',
    'numerical': 'Numerical',
    'fill-blank': 'Fill in the blank',
    'matching': 'Matching',
    'ordering': 'Ordering',
  };
  return labels[type] ?? type;
}

// --- main component ---

export function QuestionPanel({
  questions,
  sourceLabel = 'Practice fixture · Not authoritative course material',
  courseRef,
  lessonRef,
  sessionId: extSessionId,
  onAttempt,
  onClose,
  courseTitle,
  provenance = 'demonstration',
}: QuestionPanelProps) {
  const [sessionId] = useState(() => extSessionId ?? generateSessionId());
  const [qIdx, setQIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>(() => initialPhase(questions[0]!));
  const [history, setHistory] = useState<QuestionAttempt[]>([]);

  const q = questions[qIdx] ?? questions[0]!;
  const opts = getDisplayOptions(q);
  const seed = idSeed(q.id);
  const { terms, defs } = q.type === 'matching' ? extractMatchParts(q.answers) : { terms: [], defs: [] };
  const shuffledDefs = defs.length ? deterministicShuffle([...defs], seed) : [];

  useEffect(() => {
    setHistory(getAttemptsByQuestion(q.id));
  }, [q.id, qIdx]);

  const ap = phase as AnsweringPhase;
  const rp = phase as ResultPhase;
  const isAnswering = phase.kind === 'answering';

  function buildResponse(): string | string[] {
    switch (q.type) {
      case 'multiple-choice':
      case 'true-false':
        return ap.selectedSingle;
      case 'multiple-selection':
        return [...ap.selectedMulti].sort();
      case 'short-answer':
        return ap.written;
      case 'numerical':
        return ap.numericInput;
      case 'fill-blank':
        return ap.written;
      case 'matching':
        return terms.map(t => `${t}=${ap.matchMap[t] ?? ''}`);
      case 'ordering':
        return ap.orderedItems;
      default:
        return ap.written;
    }
  }

  function canSubmit(): boolean {
    if (phase.kind !== 'answering') return false;
    switch (q.type) {
      case 'multiple-choice':
      case 'true-false':
        return !!ap.selectedSingle;
      case 'multiple-selection':
        return ap.selectedMulti.length > 0;
      case 'short-answer':
      case 'fill-blank':
        return ap.written.trim().length > 0;
      case 'numerical':
        return ap.numericInput.trim().length > 0 && !isNaN(Number(ap.numericInput));
      case 'matching':
        return terms.length > 0 && terms.every(t => !!ap.matchMap[t]);
      case 'ordering':
        return ap.orderedItems.length === q.answers.length;
      default:
        return false;
    }
  }

  function makeAttempt(
    result: QuestionAttempt['result'],
    hintUsed: boolean,
    response: string | string[],
  ): QuestionAttempt {
    return {
      id: generateAttemptId(),
      questionId: q.id,
      ...(courseRef !== undefined && { courseRef }),
      ...(lessonRef !== undefined && { lessonRef }),
      sessionId,
      result,
      hintUsed,
      attemptedAt: Date.now(),
      evidenceKind: provenance === 'demonstration' || provenance === 'fixture'
        ? 'demonstration'
        : result === 'manual-review' ? 'manual-review' : 'evaluated',
      ...(provenance !== undefined && { provenance }),
      syncStatus: 'offline',
      response,
    };
  }

  function submit() {
    if (!canSubmit()) return;
    const response = buildResponse();
    const hintUsed = ap.hintOpen;

    if (q.type === 'short-answer') {
      const attempt = makeAttempt('manual-review', hintUsed, response);
      recordAttempt(attempt);
      onAttempt?.(attempt);
      setHistory(h => [...h, attempt]);
      setPhase({ kind: 'manual-review', hintUsed });
      return;
    }

    const result = evaluateQuestion(q, response);
    const attempt = makeAttempt(result.status, hintUsed, response);
    recordAttempt(attempt);
    onAttempt?.(attempt);
    setHistory(h => [...h, attempt]);

    if (result.status === 'manual-review') {
      setPhase({ kind: 'manual-review', hintUsed });
    } else {
      setPhase({
        kind: 'result',
        status: result.status,
        ...(result.explanation !== undefined && { explanation: result.explanation }),
        ...(result.next !== undefined && { next: result.next }),
        hintUsed,
      });
    }
  }

  function goNext() {
    const branchId = phase.kind === 'result' ? phase.next : undefined;
    const byBranch = branchId ? questions.findIndex(q2 => q2.id === branchId) : -1;
    const nextIdx = byBranch >= 0 ? byBranch : (qIdx + 1) % questions.length;
    setQIdx(nextIdx);
    setPhase(initialPhase(questions[nextIdx]!));
  }

  function retry() {
    setPhase(initialPhase(q));
  }

  function resetSession() {
    clearSession(sessionId);
    setQIdx(0);
    setPhase(initialPhase(questions[0]!));
    setHistory([]);
  }

  function moveOrder(idx: number, dir: -1 | 1) {
    if (phase.kind !== 'answering') return;
    const items = [...ap.orderedItems];
    const swap = idx + dir;
    if (swap < 0 || swap >= items.length) return;
    const current = items[idx]!;
    items[idx] = items[swap]!;
    items[swap] = current;
    setPhase({ ...ap, orderedItems: items });
  }

  const isCorrect = phase.kind === 'result' && rp.status === 'correct';
  const isPartial = phase.kind === 'result' && rp.status === 'partial';

  return (
    <div className="flex flex-col gap-3">
      {/* Source badge */}
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-700">
        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
        {sourceLabel}
      </div>

      {/* Question type label */}
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {typeLabel(q.type)}
      </p>

      {/* Prompt — fill-blank gets inline input, others get plain text */}
      <div className="text-[15px] font-semibold leading-6 text-foreground">
        {q.type === 'fill-blank' ? (
          <FillBlankPrompt
            prompt={q.prompt}
            value={isAnswering ? ap.written : ''}
            onChange={v => isAnswering && setPhase({ ...ap, written: v })}
            readonly={!isAnswering}
          />
        ) : (
          <span>{q.prompt}</span>
        )}
      </div>

      {/* Tolerance hint for numerical */}
      {q.type === 'numerical' && q.tolerance !== undefined && (
        <p className="text-[11px] text-muted-foreground">Acceptable range: ±{q.tolerance}</p>
      )}

      {/* --- Answer inputs (answering phase only) --- */}
      {isAnswering && (
        <>
          {/* multiple-choice and true-false */}
          {(q.type === 'multiple-choice' || q.type === 'true-false') && (
            <div className="space-y-2" role="radiogroup" aria-label="Answer choices">
              {opts.map((opt, i) => (
                <button
                  key={opt}
                  onClick={() => setPhase({ ...ap, selectedSingle: opt })}
                  className={clsn(
                    'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                    ap.selectedSingle === opt
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border hover:bg-accent',
                  )}
                  role="radio"
                  aria-checked={ap.selectedSingle === opt}
                >
                  <span
                    className={clsn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                      ap.selectedSingle === opt
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-accent text-muted-foreground',
                    )}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  {opt}
                </button>
              ))}
            </div>
          )}

          {/* multiple-selection */}
          {q.type === 'multiple-selection' && (
            <div className="space-y-2" role="group" aria-label="Select all that apply">
              {opts.map(opt => {
                const checked = ap.selectedMulti.includes(opt);
                return (
                  <button
                    key={opt}
                    onClick={() =>
                      setPhase({
                        ...ap,
                        selectedMulti: checked
                          ? ap.selectedMulti.filter(o => o !== opt)
                          : [...ap.selectedMulti, opt],
                      })
                    }
                    className={clsn(
                      'flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                      checked
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border hover:bg-accent',
                    )}
                    role="checkbox"
                    aria-checked={checked}
                  >
                    <span
                      className={clsn(
                        'flex h-6 w-6 shrink-0 items-center justify-center rounded-xl text-xs',
                        checked
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-accent text-muted-foreground',
                      )}
                    >
                      {checked ? '✓' : ''}
                    </span>
                    {opt}
                  </button>
                );
              })}
            </div>
          )}

          {/* short-answer */}
          {q.type === 'short-answer' && (
            <>
              <textarea
                value={ap.written}
                onChange={e => setPhase({ ...ap, written: e.target.value })}
                rows={4}
                placeholder="Explain your thinking in a few sentences…"
                className="w-full resize-none rounded-xl border border-border bg-background/60 p-3 text-sm leading-6 outline-none focus:ring-2 focus:ring-primary"
              />
              <p className="text-[11px] text-muted-foreground">
                Open answers require manual review. No academic record is created.
              </p>
            </>
          )}

          {/* numerical */}
          {q.type === 'numerical' && (
            <input
              type="number"
              value={ap.numericInput}
              onChange={e => setPhase({ ...ap, numericInput: e.target.value })}
              placeholder="Enter a number…"
              className="w-full rounded-xl border border-border bg-background/60 p-3 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          )}

          {/* matching */}
          {q.type === 'matching' && (
            <div className="space-y-2.5">
              {terms.map(term => (
                <div key={term} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-sm font-medium text-foreground">{term}</span>
                  <span className="text-muted-foreground">→</span>
                  <select
                    value={ap.matchMap[term] ?? ''}
                    onChange={e =>
                      setPhase({ ...ap, matchMap: { ...ap.matchMap, [term]: e.target.value } })
                    }
                    className="flex-1 rounded-xl border border-border bg-background p-2 text-sm outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="">Select…</option>
                    {shuffledDefs.map(def => (
                      <option key={def} value={def}>
                        {def}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          )}

          {/* ordering */}
          {q.type === 'ordering' && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-muted-foreground">
                Use the arrows to arrange items in the correct order.
              </p>
              {ap.orderedItems.map((item, idx) => (
                <div
                  key={item}
                  className="flex items-center gap-2 rounded-xl border border-border bg-accent/40 px-3 py-2"
                >
                  <span className="w-5 text-xs font-bold text-muted-foreground">{idx + 1}</span>
                  <span className="flex-1 text-sm text-foreground">{item}</span>
                  <div className="flex flex-col">
                    <button
                      onClick={() => moveOrder(idx, -1)}
                      disabled={idx === 0}
                      className="h-5 px-1 text-muted-foreground hover:text-foreground disabled:opacity-30 transition-opacity"
                      aria-label={`Move ${item} up`}
                    >
                      <ChevronUp className="h-3 w-3" />
                    </button>
                    <button
                      onClick={() => moveOrder(idx, 1)}
                      disabled={idx === ap.orderedItems.length - 1}
                      className="h-5 px-1 text-muted-foreground hover:text-foreground disabled:opacity-30 transition-opacity"
                      aria-label={`Move ${item} down`}
                    >
                      <ChevronDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Manual review result */}
      {phase.kind === 'manual-review' && (
        <div className="rounded-xl border border-border/60 bg-accent/50 p-4">
          <p className="text-sm font-semibold text-foreground">Saved for review</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Open-answer responses require manual review. Not recorded as an academic grade.
          </p>
          {q.explanation && (
            <div className="mt-3 flex gap-2 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
              <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                <strong className="text-foreground">Context:</strong> {q.explanation}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Evaluated result */}
      {phase.kind === 'result' && (
        <div
          className={clsn(
            'rounded-xl border p-3',
            isCorrect
              ? 'border-green-200 bg-green-50'
              : isPartial
              ? 'border-blue-200 bg-blue-50'
              : 'border-orange-200 bg-orange-50',
          )}
          role="status"
        >
          <div className="flex gap-2 text-sm leading-5 text-foreground">
            {isCorrect ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
            ) : (
              <XCircle
                className={clsn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  isPartial ? 'text-blue-500' : 'text-orange-500',
                )}
              />
            )}
            <span>
              {isCorrect
                ? 'Correct!'
                : isPartial
                ? 'Partially correct.'
                : 'Not quite — try again or move on.'}
            </span>
          </div>
          {rp.explanation && (
            <div className="mt-3 flex gap-2 border-t border-border/40 pt-3 text-xs leading-5 text-muted-foreground">
              <BookOpenCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                <strong className="text-foreground">Explanation:</strong> {rp.explanation}
              </span>
            </div>
          )}
          {rp.hintUsed && (
            <p className="mt-1.5 text-[10px] text-muted-foreground">Hint was used for this attempt.</p>
          )}
        </div>
      )}

      {/* Hint (shown when hintOpen in answering phase) */}
      {isAnswering && q.hints && q.hints.length > 0 && ap.hintOpen && (
        <div className="flex gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-700">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Hint:</strong> {q.hints[0]}
          </span>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-2">
        {isAnswering && q.hints && q.hints.length > 0 && (
          <button
            onClick={() => setPhase({ ...ap, hintOpen: !ap.hintOpen })}
            className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            aria-pressed={ap.hintOpen}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            {ap.hintOpen ? 'Hide hint' : 'Hint'}
          </button>
        )}

        {(phase.kind === 'result' || phase.kind === 'manual-review') && (
          <>
            <button
              onClick={retry}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Try again"
              title="Try again"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              onClick={goNext}
              className="ml-auto flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}

        {isAnswering && (
          <>
            <button
              onClick={resetSession}
              className="ml-auto text-[10px] text-muted-foreground hover:text-foreground transition-colors mr-2"
              title="Reset this practice session"
            >
              Reset session
            </button>
            <button
              onClick={submit}
              disabled={!canSubmit()}
              className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Check answer
            </button>
          </>
        )}
      </div>

      {/* Attempt history (mini — last 5 for this question in session) */}
      {history.length > 0 && (
        <div className="border-t border-border pt-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Attempts on this question: {history.length}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {history.slice(-5).map(a => (
              <span
                key={a.id}
                className={clsn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px]',
                  a.result === 'correct'
                    ? 'bg-green-100 text-green-700'
                    : a.result === 'manual-review'
                    ? 'bg-blue-100 text-blue-700'
                    : 'bg-orange-100 text-orange-700',
                )}
              >
                {a.result === 'correct' ? '✓' : a.result === 'manual-review' ? '?' : '✗'}
                {a.hintUsed ? ' +hint' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Progress */}
      <p className="text-center text-[10px] text-muted-foreground">
        {qIdx + 1} / {questions.length}
      </p>
    </div>
  );
}

// --- FillBlankPrompt sub-component ---
// Splits the prompt on "___" and renders an inline text input at the blank position.

function FillBlankPrompt({
  prompt,
  value,
  onChange,
  readonly,
}: {
  prompt: string;
  value: string;
  onChange: (v: string) => void;
  readonly: boolean;
}) {
  const parts = prompt.split('___');
  if (parts.length < 2) return <span>{prompt}</span>;

  return (
    <>
      {parts[0]}
      {readonly ? (
        <span className="inline-block min-w-[80px] rounded border-b-2 border-primary px-1 font-medium text-primary">
          {value || '___'}
        </span>
      ) : (
        <input
          type="text"
          value={value}
          onChange={e => onChange(e.target.value)}
          className="mx-1 inline-block w-32 rounded-lg border border-border bg-background px-2 py-0.5 text-sm outline-none focus:ring-2 focus:ring-primary"
          aria-label="Fill in the blank"
        />
      )}
      {parts.slice(1).join('___')}
    </>
  );
}
