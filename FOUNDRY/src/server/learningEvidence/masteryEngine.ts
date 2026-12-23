/**
 * Phase 5 — deterministic, explainable objective-mastery engine.
 *
 * Pure function of canonical evidence rows: same inputs → same snapshot,
 * always. No AI, no hidden state, no grades. Official grades are untouched —
 * mastery is advisory learning evidence only.
 *
 * Weighting rules (documented contract):
 *  - Engagement (opens, starts, completions without correctness) moves a
 *    student to `introduced` at most — it can NEVER establish mastery.
 *  - Evaluated evidence (question_answered, practice_completed) carries the
 *    core score; incorrect answers subtract.
 *  - Assessment/assignment results scale by score ratio.
 *  - Teacher-verified evidence carries more confidence than self-reports.
 *  - Student self-checks are capped at `developing`.
 *  - AI-assisted evidence (delegationId present) is discounted ×0.8 and can
 *    never be the sole basis for `proficient`.
 */

export type MasteryState =
  | 'not_started'
  | 'introduced'
  | 'practicing'
  | 'developing'
  | 'proficient'
  | 'review_needed';

export type EvidenceClass =
  | 'engagement'
  | 'practice'
  | 'evaluated'
  | 'assessment'
  | 'assignment'
  | 'teacher'
  | 'selfcheck';

export interface MasteryEvidenceRow {
  evidenceId: string;
  activityType: string;
  result?: string | null;
  resultValue?: number | null;
  maxValue?: number | null;
  occurredAt: string;
  delegationId?: string | null;
  source?: string | null;
}

export interface MasterySnapshot {
  objectiveId: string;
  state: MasteryState;
  /** Normalized score 0..1 (signed contributions clamped). */
  score: number;
  /** 0..1 confidence in the snapshot itself. */
  confidence: number;
  evidenceCount: number;
  supportingEvidenceIds: string[];
  lastActivityAt: string | null;
  reasonCodes: string[];
  packageRevision: number | null;
}

/** Days without meaningful activity before a developed objective decays to review. */
export const REVIEW_DECAY_DAYS = 14;
/** Days window for "recent incorrect" detection. */
export const RECENT_INCORRECT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

const TYPE_CLASS: Record<string, EvidenceClass> = {
  lesson_opened: 'engagement',
  resource_opened: 'engagement',
  practice_started: 'engagement',
  lesson_completed: 'engagement',
  component_completed: 'practice',
  notebook_activity_completed: 'practice',
  practice_completed: 'practice',
  student_self_check: 'selfcheck',
  question_answered: 'evaluated',
  assessment_submitted: 'assessment',
  assignment_submitted: 'assignment',
  teacher_feedback_received: 'teacher',
};

function evidenceClass(row: MasteryEvidenceRow): EvidenceClass {
  return TYPE_CLASS[row.activityType] ?? 'practice';
}

function isAiAssisted(row: MasteryEvidenceRow): boolean {
  return Boolean(row.delegationId) || row.source === 'ai';
}

/** Signed score contribution of one evidence row before clamping. */
function contribution(row: MasteryEvidenceRow): number {
  const cls = evidenceClass(row);
  let w = 0;
  switch (cls) {
    case 'engagement':
      w = row.activityType === 'lesson_completed' ? 0.10 : 0.05;
      break;
    case 'practice':
      w = 0.20;
      if (row.result === 'incorrect') w = -0.10;
      else if (row.result === 'partial') w = 0.10;
      break;
    case 'selfcheck':
      w = row.result === 'self-check-fail' ? -0.05 : 0.15;
      break;
    case 'evaluated':
      if (row.result === 'correct') w = 0.50;
      else if (row.result === 'partial') w = 0.25;
      else if (row.result === 'incorrect') w = -0.30;
      else w = 0; // manual-review pending — no score yet
      break;
    case 'assessment':
    case 'assignment': {
      const ratio = typeof row.resultValue === 'number' && typeof row.maxValue === 'number' && row.maxValue > 0
        ? Math.min(1, Math.max(0, row.resultValue / row.maxValue))
        : null;
      if (ratio === null) w = 0;
      else w = cls === 'assessment' ? ratio * 1.0 - (1 - ratio) * 0.2 : ratio * 0.8;
      break;
    }
    case 'teacher':
      w = 0.60;
      break;
  }
  if (isAiAssisted(row)) w *= 0.8;
  return w;
}

function daysBetween(later: number, earlier: number): number {
  return (later - earlier) / DAY_MS;
}

/**
 * Compute the mastery snapshot for one objective from its canonical evidence.
 * `rows` may arrive in any order — they are sorted deterministically inside.
 */
export function computeObjectiveMastery(
  objectiveId: string,
  rows: MasteryEvidenceRow[],
  nowMs: number,
  packageRevision: number | null = null,
): MasterySnapshot {
  const sorted = [...rows].sort((a, b) =>
    a.occurredAt === b.occurredAt ? a.evidenceId.localeCompare(b.evidenceId) : a.occurredAt.localeCompare(b.occurredAt),
  );

  const reasonCodes: string[] = [];
  if (!sorted.length) {
    return {
      objectiveId, state: 'not_started', score: 0, confidence: 0,
      evidenceCount: 0, supportingEvidenceIds: [], lastActivityAt: null,
      reasonCodes: ['NO_EVIDENCE'], packageRevision,
    };
  }

  const classes = new Set<EvidenceClass>();
  let rawScore = 0;
  let absWeight = 0;
  let nonEngagementCount = 0;
  let aiOnly = true;
  let selfCheckOnlyCap = true;
  let hasVerified = false;
  let lastActivityMs = -Infinity;
  let lastActivityAt: string | null = null;
  let recentIncorrect = 0;
  let lastCorrectMs = -Infinity;
  const supporting: string[] = [];

  for (const row of sorted) {
    const cls = evidenceClass(row);
    classes.add(cls);
    const w = contribution(row);
    rawScore += w;
    absWeight += Math.abs(w);
    if (cls !== 'engagement') nonEngagementCount += 1;
    if (!isAiAssisted(row)) aiOnly = false;
    if (cls !== 'selfcheck' && cls !== 'engagement') selfCheckOnlyCap = false;
    if (cls === 'teacher' || cls === 'assessment' || cls === 'assignment') hasVerified = true;
    const t = Date.parse(row.occurredAt);
    if (Number.isFinite(t)) {
      if (t > lastActivityMs) { lastActivityMs = t; lastActivityAt = row.occurredAt; }
      if (cls === 'evaluated' && row.result === 'incorrect' && daysBetween(nowMs, t) <= RECENT_INCORRECT_DAYS) recentIncorrect += 1;
      if ((cls === 'evaluated' && row.result === 'correct') || cls === 'teacher') lastCorrectMs = Math.max(lastCorrectMs, t);
    }
    if (w !== 0 || cls !== 'engagement') supporting.push(row.evidenceId);
  }

  const score = Math.min(1, Math.max(0, rawScore));
  const engagementOnly = nonEngagementCount === 0;

  // --- state ---
  let state: MasteryState;
  if (engagementOnly) {
    state = 'introduced';
    reasonCodes.push('ENGAGEMENT_ONLY');
  } else if (score >= 0.70 && (classes.has('assessment') || classes.has('teacher') || classes.has('assignment') || classes.size >= 3) && !(aiOnly && !hasVerified)) {
    state = 'proficient';
    reasonCodes.push('STRONG_EVIDENCE');
  } else if (score >= 0.40) {
    state = 'developing';
    reasonCodes.push('MODERATE_SCORE');
  } else if (score >= 0.15) {
    state = 'practicing';
    reasonCodes.push('EARLY_PRACTICE');
  } else {
    state = 'introduced';
    reasonCodes.push('LOW_SCORE');
  }

  if (aiOnly && state === 'proficient') {
    state = 'developing';
    reasonCodes.push('AI_ASSISTED_CAP');
  }
  const evaluatedClasses = new Set([...classes].filter((c) => c === 'selfcheck' || c === 'engagement'));
  if (selfCheckOnlyCap && state === 'proficient' && evaluatedClasses.size === classes.size) {
    state = 'developing';
    reasonCodes.push('SELF_CHECK_CAP');
  }

  // review decay: previously-developing objective with no recent activity,
  // or recent incorrect answers outnumbering the last correct response.
  const decayDays = Number.isFinite(lastActivityMs) ? daysBetween(nowMs, lastActivityMs) : Infinity;
  if ((state === 'developing' || state === 'proficient') && decayDays > REVIEW_DECAY_DAYS) {
    state = 'review_needed';
    reasonCodes.push('REVIEW_DECAY');
  }
  if (recentIncorrect >= 2 && lastCorrectMs < lastActivityMs) {
    state = 'review_needed';
    reasonCodes.push('RECENT_INCORRECT');
  }
  if (engagementOnly) reasonCodes.push('NO_MASTERY_EVIDENCE');
  if (classes.has('teacher')) reasonCodes.push('TEACHER_VERIFIED');
  if (classes.has('selfcheck')) reasonCodes.push('SELF_REPORTED');
  if (aiOnly) reasonCodes.push('AI_ASSISTED_ONLY');

  // --- confidence ---
  let confidence = Math.min(1, absWeight / 4);
  if (hasVerified) confidence = Math.min(1, confidence + 0.15);
  if (classes.has('selfcheck') && !hasVerified) confidence = Math.min(confidence, 0.5);
  if (aiOnly) confidence = Math.min(confidence, 0.7);
  if (engagementOnly) confidence = Math.min(confidence, 0.3);
  confidence = Math.round(confidence * 1000) / 1000;

  return {
    objectiveId,
    state,
    score: Math.round(score * 1000) / 1000,
    confidence,
    evidenceCount: sorted.length,
    supportingEvidenceIds: supporting.slice(-50),
    lastActivityAt,
    reasonCodes: [...new Set(reasonCodes)],
    packageRevision,
  };
}
