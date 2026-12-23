// Performance adapter: bridges QuestionAttempt records (attemptStore) to the
// Evidence type expected by performanceEngine.analyzePerformance().
// No AI inference. No automatic academic grading.

import type { Evidence } from './performanceEngine';
import { analyzePerformance } from './performanceEngine';
import type { QuestionAttempt } from './attemptStore';
import { getAllAttempts, getAttemptsByCourse } from './attemptStore';

export type EvidenceSource = 'question-panel' | 'activity-renderer' | 'unknown';

export interface AdaptedEvidence extends Evidence {
  attemptId: string;
  questionId: string;
  sessionId: string;
  source: EvidenceSource;
  classification: 'evaluated' | 'practice' | 'manual-review' | 'demonstration';
  packageId?: string;
  componentId?: string;
  courseId?: string;
}

/** Convert a single QuestionAttempt to the Evidence shape performanceEngine expects. */
export function attemptToEngineEvidence(attempt: QuestionAttempt): AdaptedEvidence | null {
  // Older records did not carry provenance. Treat them conservatively as
  // demonstration data so they cannot silently become academic performance.
  if (attempt.provenance !== 'authoritative') return null;
  // Map evidenceKind to Evidence.kind:
  //   'evaluated'      → 'evaluated'  (counts toward accuracy)
  //   'practice'       → 'observed'   (counts toward study time / coverage, not accuracy)
  //   'manual-review'  → 'student-reported'
  const kind: Evidence['kind'] =
    attempt.evidenceKind === 'practice' ? 'observed' :
    attempt.evidenceKind === 'manual-review' ? 'student-reported' :
    'evaluated';

  return {
    kind,
    ...(attempt.durationSeconds != null && { durationSeconds: attempt.durationSeconds }),
    ...(attempt.result === 'correct' ? { correct: true as const } :
        attempt.result === 'incorrect' ? { correct: false as const } : {}),
    hintUsed: attempt.hintUsed,
    ...(attempt.objectiveIds?.[0] != null && { objectiveId: attempt.objectiveIds![0] }),
    at: attempt.attemptedAt,
    // AdaptedEvidence extensions
    attemptId: attempt.id,
    questionId: attempt.questionId,
    sessionId: attempt.sessionId,
    source: 'question-panel' as const,
    classification: (
      attempt.evidenceKind === 'practice' ? 'practice' :
      attempt.evidenceKind === 'manual-review' ? 'manual-review' :
      'evaluated') as 'evaluated' | 'practice' | 'manual-review' | 'demonstration',
    ...(attempt.packageId != null && { packageId: attempt.packageId }),
    ...(attempt.componentId != null && { componentId: attempt.componentId }),
    ...(attempt.courseRef != null && { courseId: attempt.courseRef }),
  };
}

export interface CoursePerformanceResult {
  performance: ReturnType<typeof analyzePerformance>;
  evidence: AdaptedEvidence[];
}

export function getPerformanceForCourse(courseId: string, objectiveIds: string[] = []): CoursePerformanceResult {
  const attempts = getAttemptsByCourse(courseId);
  const evidence = attempts.map(attemptToEngineEvidence).filter((item): item is AdaptedEvidence => item !== null);
  return { performance: analyzePerformance(evidence, objectiveIds), evidence };
}

export function getPerformanceForAllCourses(objectiveIds: string[] = []): CoursePerformanceResult {
  const attempts = getAllAttempts();
  const evidence = attempts.map(attemptToEngineEvidence).filter((item): item is AdaptedEvidence => item !== null);
  return { performance: analyzePerformance(evidence, objectiveIds), evidence };
}

export function getPerformanceByPackage(packageId: string, objectiveIds: string[] = []): CoursePerformanceResult {
  const attempts = getAllAttempts().filter(a => a.packageId === packageId);
  const evidence = attempts.map(attemptToEngineEvidence).filter((item): item is AdaptedEvidence => item !== null);
  return { performance: analyzePerformance(evidence, objectiveIds), evidence };
}

export function getPerformanceByComponent(componentId: string, objectiveIds: string[] = []): CoursePerformanceResult {
  const attempts = getAllAttempts().filter(a => a.componentId === componentId);
  const evidence = attempts.map(attemptToEngineEvidence).filter((item): item is AdaptedEvidence => item !== null);
  return { performance: analyzePerformance(evidence, objectiveIds), evidence };
}

export function getPerformanceByObjective(objectiveId: string): CoursePerformanceResult {
  const attempts = getAllAttempts().filter(a => a.objectiveIds?.includes(objectiveId));
  const evidence = attempts.map(attemptToEngineEvidence).filter((item): item is AdaptedEvidence => item !== null);
  return { performance: analyzePerformance(evidence, [objectiveId]), evidence };
}

export interface EvidenceSummary {
  total: number;
  evaluated: number;
  practice: number;
  manualReview: number;
  observation: 'last-30-days' | 'all-time';
  oldestAt: number | null;
  newestAt: number | null;
}

export function summarizeEvidence(evidence: AdaptedEvidence[]): EvidenceSummary {
  if (!evidence.length) {
    return {
      total: 0, evaluated: 0, practice: 0, manualReview: 0,
      observation: 'all-time', oldestAt: null, newestAt: null,
    };
  }
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
  const recent = evidence.filter(e => e.at >= thirtyDaysAgo);
  const subset = recent.length > 0 ? recent : evidence;
  return {
    total: subset.length,
    evaluated: subset.filter(e => e.classification === 'evaluated').length,
    practice: subset.filter(e => e.classification === 'practice').length,
    manualReview: subset.filter(e => e.classification === 'manual-review').length,
    observation: recent.length > 0 ? 'last-30-days' : 'all-time',
    oldestAt: Math.min(...subset.map(e => e.at)),
    newestAt: Math.max(...subset.map(e => e.at)),
  };
}
