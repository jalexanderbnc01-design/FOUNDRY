// Learning evidence contract v1.0.0
// Versioned contract for FOUNDRY learning evidence records.
// No AI inference at record generation time.

export const EVIDENCE_CONTRACT_VERSION = '1.0.0';

export type EvidenceClassification =
  | 'evaluated'       // answer evaluated by engine (correct / incorrect / partial)
  | 'manual-review'   // flagged for human review (short-answer, etc.)
  | 'practice'        // explicitly labeled practice — not authoritative
  | 'demonstration'   // seeded / fixture data, not from real activity
  | 'student-reported'// self-assessment; cannot be auto-verified
  | 'manual-verified' // reviewed and confirmed by instructor
  | 'assessment';     // formal assessment context

export type EvidenceVerificationStatus =
  | 'unverified'       // recorded but not checked
  | 'verified'         // confirmed as genuine activity
  | 'rejected'         // flagged as invalid (duplicate, test, etc.)
  | 'pending-review';  // awaiting manual review

export type EvidenceSyncStatus =
  | 'local-only'    // stored in browser only
  | 'pending'       // queued for server sync
  | 'synchronized'  // confirmed at server
  | 'offline'       // sync skipped (no connection)
  | 'rejected';     // server rejected the record

export interface LearningEvidence {
  evidenceId: string;
  schemaVersion: string;           // '1.0.0'

  // Source references (optional — use what is known)
  packageId?: string;
  packageRevision?: number;
  componentId?: string;
  courseId?: string;
  lessonId?: string;
  objectiveRefs?: string[];
  sessionId?: string;
  attemptId?: string;

  // Classification
  classification: EvidenceClassification;

  // Result
  result: 'correct' | 'incorrect' | 'partial' | 'manual-review' | 'completed' | 'incomplete';

  // Interaction details
  hintUsed: boolean;
  durationSeconds?: number;
  responseSnapshot?: string;       // anonymized/summarized response (not raw answer)

  // Timestamps
  recordedAt: number;              // ms since epoch

  // Status
  verificationStatus: EvidenceVerificationStatus;
  syncStatus: EvidenceSyncStatus;
}

export function generateEvidenceId(): string {
  return `evid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateEvidence(e: unknown): string[] {
  const x = e as Partial<LearningEvidence>;
  const errors: string[] = [];
  if (!x || typeof x !== 'object') { errors.push('EVIDENCE_REQUIRED'); return errors; }
  if (!x.evidenceId) errors.push('EVIDENCE_ID_REQUIRED');
  if (!x.classification) errors.push('EVIDENCE_CLASSIFICATION_REQUIRED');
  if (!x.result) errors.push('EVIDENCE_RESULT_REQUIRED');
  if (typeof x.hintUsed !== 'boolean') errors.push('EVIDENCE_HINT_REQUIRED');
  if (!x.recordedAt || typeof x.recordedAt !== 'number') errors.push('EVIDENCE_TIMESTAMP_REQUIRED');
  if (!x.verificationStatus) errors.push('EVIDENCE_VERIFICATION_STATUS_REQUIRED');
  if (!x.syncStatus) errors.push('EVIDENCE_SYNC_STATUS_REQUIRED');
  return errors;
}

/** Convert a QuestionAttempt (from attemptStore) to a LearningEvidence record. */
export function attemptToLearningEvidence(attempt: {
  id: string;
  questionId: string;
  courseRef?: string;
  lessonRef?: string;
  sessionId: string;
  result: 'correct' | 'incorrect' | 'partial' | 'manual-review';
  hintUsed: boolean;
  attemptedAt: number;
  evidenceKind: 'evaluated' | 'practice' | 'manual-review';
  syncStatus: 'pending' | 'synchronized' | 'rejected' | 'offline';
  durationSeconds?: number;
  packageId?: string;
  componentId?: string;
  objectiveIds?: string[];
}): LearningEvidence {
  const classification: EvidenceClassification =
    attempt.evidenceKind === 'practice' ? 'practice' :
    attempt.evidenceKind === 'manual-review' ? 'manual-review' :
    'evaluated';

  const syncStatus: EvidenceSyncStatus =
    attempt.syncStatus === 'synchronized' ? 'synchronized' :
    attempt.syncStatus === 'rejected' ? 'rejected' :
    attempt.syncStatus === 'offline' ? 'offline' :
    'pending';

  return {
    evidenceId: `evid-${attempt.id}`,
    schemaVersion: EVIDENCE_CONTRACT_VERSION,
    ...(attempt.packageId != null && { packageId: attempt.packageId }),
    ...(attempt.componentId != null && { componentId: attempt.componentId }),
    ...(attempt.courseRef != null && { courseId: attempt.courseRef }),
    ...(attempt.lessonRef != null && { lessonId: attempt.lessonRef }),
    ...(attempt.objectiveIds != null && { objectiveRefs: attempt.objectiveIds }),
    sessionId: attempt.sessionId,
    attemptId: attempt.id,
    classification,
    result: attempt.result,
    hintUsed: attempt.hintUsed,
    ...(attempt.durationSeconds != null && { durationSeconds: attempt.durationSeconds }),
    recordedAt: attempt.attemptedAt,
    verificationStatus: 'unverified' as const,
    syncStatus,
  };
}
