// Attempt store: records question attempts in localStorage.
// No academic records are created or transmitted; syncStatus reflects
// the future integration path (pending → synchronized/rejected/offline).

export interface QuestionAttempt {
  id: string;
  questionId: string;
  courseRef?: string;
  lessonRef?: string;
  sessionId: string;
  result: 'correct' | 'incorrect' | 'partial' | 'manual-review';
  hintUsed: boolean;
  attemptedAt: number;
  evidenceKind: 'evaluated' | 'practice' | 'manual-review' | 'demonstration';
  /** Explicit source provenance. Legacy records without this field are not authoritative. */
  provenance?: 'authoritative' | 'fixture' | 'demonstration';
  syncStatus: 'pending' | 'synchronized' | 'rejected' | 'offline';
  response?: string | string[];
  /** Seconds spent on the question before submitting (advisory, not proctored). */
  durationSeconds?: number;
  /** Educational package identifier when the question came from a package. */
  packageId?: string;
  /** Educational component identifier (componentContract id) when known. */
  componentId?: string;
  /** Learning objective references attached to the question/activity. */
  objectiveIds?: string[];
}

const STORE_KEY = 'foundry-question-attempts-v1';
const MAX_STORED = 500;

function loadAttempts(): QuestionAttempt[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    return raw ? (JSON.parse(raw) as QuestionAttempt[]) : [];
  } catch {
    return [];
  }
}

function saveAttempts(attempts: QuestionAttempt[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORE_KEY, JSON.stringify(attempts.slice(-MAX_STORED)));
  } catch {
    // quota exceeded — silent, non-fatal
  }
}

export function recordAttempt(attempt: QuestionAttempt): void {
  const attempts = loadAttempts();
  attempts.push(attempt);
  saveAttempts(attempts);
}

export function getAllAttempts(): QuestionAttempt[] {
  return loadAttempts();
}

export function getAttemptsByQuestion(questionId: string): QuestionAttempt[] {
  return loadAttempts().filter(a => a.questionId === questionId);
}

export function getAttemptsBySession(sessionId: string): QuestionAttempt[] {
  return loadAttempts().filter(a => a.sessionId === sessionId);
}

export function getAttemptsByCourse(courseId: string): QuestionAttempt[] {
  return loadAttempts().filter(a => a.courseRef === courseId);
}

export function clearSession(sessionId: string): void {
  const remaining = loadAttempts().filter(a => a.sessionId !== sessionId);
  saveAttempts(remaining);
}

export function generateAttemptId(): string {
  return `atmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateSessionId(): string {
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
