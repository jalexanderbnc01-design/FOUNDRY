// Structured AI feedback contract — machine-readable performance report.
// Defines the format for performance analysis requests that Slate AI will
// process in a future phase. No AI inference at generation time.

export const FEEDBACK_CONTRACT_VERSION = '1.0.0';

export interface ObjectiveCoverageRecord {
  objectiveId: string;
  evidenceCount: number;
  accuracy: number | null;
  status: 'covered' | 'partial' | 'uncovered' | 'manual-review';
}

export interface DifficultySignal {
  questionId: string;
  componentId?: string;
  lessonId?: string;
  attempts: number;
  accuracy: number | null;
  hintsUsed: number;
  note: string;
}

export interface ActivityParticipationRecord {
  activityId: string;
  componentId?: string;
  courseId?: string;
  participationStatus: 'completed' | 'partial' | 'started' | 'not-started';
  repeatedAttempts: number;
}

export interface FoundryPerformanceFeedback {
  schemaVersion: string;           // '1.0.0'
  generatedAt: number;
  courseId: string;
  observationPeriod: 'last-30-days' | 'all-time';
  evidenceCount: number;
  evaluatedCount: number;
  practiceCount: number;

  contentAttempted: {
    questionIds: string[];
    activityIds: string[];
    lessonIds: string[];
    objectiveIds: string[];
  };

  objectiveCoverage: ObjectiveCoverageRecord[];
  difficultySignals: DifficultySignal[];
  activityParticipation: ActivityParticipationRecord[];
  insufficientEvidence: string[];  // objective / lesson IDs with no evaluated evidence

  suggestedRevisions: Array<{
    targetId: string;
    targetType: 'question' | 'activity' | 'lesson' | 'objective' | 'resource';
    suggestion: string;
    supportingEvidence: string;
    priority: 'high' | 'medium' | 'low';
  }>;

  warnings: string[];
}

export interface FeedbackGenerationParams {
  courseId: string;
  evidence: Array<{
    questionId: string;
    result: 'correct' | 'incorrect' | 'partial' | 'manual-review';
    hintUsed: boolean;
    objectiveIds?: string[];
    lessonId?: string;
    componentId?: string;
    at: number;
    durationSeconds?: number;
    classification: 'evaluated' | 'practice' | 'manual-review' | 'demonstration';
  }>;
  objectiveIds?: string[];
}

export function generateFeedback(params: FeedbackGenerationParams): FoundryPerformanceFeedback {
  const { courseId, evidence, objectiveIds = [] } = params;
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
  const recent = evidence.filter(e => e.at >= thirtyDaysAgo);
  const subset = recent.length > 0 ? recent : evidence;
  const observation: 'last-30-days' | 'all-time' = recent.length > 0 ? 'last-30-days' : 'all-time';

  const evaluated = subset.filter(e => e.classification === 'evaluated');
  const practice = subset.filter(e => e.classification === 'practice');

  const questionIds = [...new Set(subset.map(e => e.questionId))];
  const lessonIdsAttempted = [...new Set(subset.map(e => e.lessonId).filter((x): x is string => !!x))];
  const objectiveIdsAttempted = [...new Set(subset.flatMap(e => e.objectiveIds ?? []))];

  // Objective coverage
  const objectiveCoverage: ObjectiveCoverageRecord[] = objectiveIds.map(oid => {
    const oevidences = evaluated.filter(e => e.objectiveIds?.includes(oid));
    if (!oevidences.length) {
      return { objectiveId: oid, evidenceCount: 0, accuracy: null, status: 'uncovered' };
    }
    const correct = oevidences.filter(e => e.result === 'correct').length;
    const accuracy = correct / oevidences.length;
    const hasManualReview = oevidences.some(e => e.result === 'manual-review');
    return {
      objectiveId: oid,
      evidenceCount: oevidences.length,
      accuracy,
      status: hasManualReview ? 'manual-review' : accuracy >= 0.7 ? 'covered' : 'partial',
    };
  });

  // Difficulty signals: accuracy < 0.5 or hint rate > 0.5
  const byQuestion = new Map<string, typeof subset>();
  for (const e of evaluated) {
    const list = byQuestion.get(e.questionId) ?? [];
    list.push(e);
    byQuestion.set(e.questionId, list);
  }
  const difficultySignals: DifficultySignal[] = [];
  for (const [qid, records] of byQuestion.entries()) {
    const correct = records.filter(e => e.result === 'correct').length;
    const accuracy = correct / records.length;
    const hintsUsed = records.filter(e => e.hintUsed).length;
    if (accuracy < 0.5 || hintsUsed / records.length > 0.5) {
      const first = records[0];
      difficultySignals.push({
        questionId: qid,
        ...(first?.componentId != null && { componentId: first.componentId }),
        ...(first?.lessonId != null && { lessonId: first.lessonId }),
        attempts: records.length,
        accuracy,
        hintsUsed,
        note: accuracy < 0.5 ? 'Low accuracy on evaluated attempts' : 'High hint usage',
      });
    }
  }

  const insufficientEvidence = objectiveIds.filter(oid =>
    !evaluated.some(e => e.objectiveIds?.includes(oid))
  );

  const suggestedRevisions: FoundryPerformanceFeedback['suggestedRevisions'] = [];
  for (const ds of difficultySignals) {
    suggestedRevisions.push({
      targetId: ds.questionId,
      targetType: 'question',
      suggestion: ds.accuracy !== null && ds.accuracy < 0.5
        ? 'Consider supporting materials or scaffolding for this question'
        : 'Review hint clarity — high hint usage may indicate unclear hints',
      supportingEvidence: `${ds.attempts} attempts, accuracy ${ds.accuracy !== null ? Math.round(ds.accuracy * 100) : 'N/A'}%, hints used ${ds.hintsUsed}`,
      priority: ds.accuracy !== null && ds.accuracy < 0.3 ? 'high' : 'medium',
    });
  }
  for (const oid of insufficientEvidence) {
    suggestedRevisions.push({
      targetId: oid,
      targetType: 'objective',
      suggestion: 'No evaluated evidence for this objective — consider adding a knowledge check or activity',
      supportingEvidence: 'Zero evaluated attempts on record',
      priority: 'medium',
    });
  }

  const warnings: string[] = [];
  if (practice.length > evaluated.length) {
    warnings.push('Majority of evidence is practice/demonstration — results may not reflect authoritative performance');
  }
  if (!evaluated.length) {
    warnings.push('No evaluated evidence available — accuracy and recommendation metrics are unavailable');
  }

  return {
    schemaVersion: FEEDBACK_CONTRACT_VERSION,
    generatedAt: now,
    courseId,
    observationPeriod: observation,
    evidenceCount: subset.length,
    evaluatedCount: evaluated.length,
    practiceCount: practice.length,
    contentAttempted: {
      questionIds,
      activityIds: [],
      lessonIds: lessonIdsAttempted,
      objectiveIds: objectiveIdsAttempted,
    },
    objectiveCoverage,
    difficultySignals,
    activityParticipation: [],
    insufficientEvidence,
    suggestedRevisions,
    warnings,
  };
}
