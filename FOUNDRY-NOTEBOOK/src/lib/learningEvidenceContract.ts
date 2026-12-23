/**
 * Learning Evidence Contract v1 — strict, versioned ingestion contract.
 *
 * Server authority rules baked into the contract:
 *  - Student identity, institution and role are NEVER accepted from the
 *    client. Supplying them is a contract violation, not a ignored field.
 *  - Unknown fields are rejected at every level (top level + metadata).
 *  - All strings pass the shared unsafe-text policy (no NUL/control chars,
 *    no dangerous keys, bounded lengths).
 *
 * Engagement evidence (lesson_opened, resource_opened, …) records that a
 * student interacted; it is NOT proof of mastery. The mastery engine applies
 * its own weighting — see FOUNDRY LearningEvidenceService.
 */
import { hasUnsafeControlChars, isDangerousKey, isValidPackageId } from './packageSecurity';

export const LEARNING_EVIDENCE_CONTRACT_VERSION = '1.0.0' as const;

export const EVIDENCE_ACTIVITY_TYPES = [
  'lesson_opened',
  'lesson_completed',
  'component_completed',
  'resource_opened',
  'practice_started',
  'practice_completed',
  'question_answered',
  'assessment_submitted',
  'assignment_submitted',
  'teacher_feedback_received',
  'notebook_activity_completed',
  'student_self_check',
] as const;
export type EvidenceActivityType = (typeof EVIDENCE_ACTIVITY_TYPES)[number];

/** Activity types a student-facing producer may never submit. Teacher-only
 *  evidence requires the teacher actor surface (not yet exposed). */
export const TEACHER_ONLY_ACTIVITY_TYPES: readonly EvidenceActivityType[] = ['teacher_feedback_received'];

export const EVIDENCE_SOURCES = ['foundry-class', 'foundry-notebook', 'foundry', 'teacher'] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];

export const EVIDENCE_RESULTS = [
  'correct', 'incorrect', 'partial', 'completed', 'incomplete',
  'self-check-pass', 'self-check-fail', 'submitted', 'received',
] as const;
export type EvidenceResult = (typeof EVIDENCE_RESULTS)[number];

/** Metadata keys a producer may attach. Anything else is rejected — evidence
 *  must never carry prompts, notebook documents, or free-form student text. */
export const EVIDENCE_METADATA_ALLOWLIST = [
  'activityId', 'componentId', 'componentType', 'hintUsed',
  'sessionRef', 'rendererIdentity', 'renderSurface', 'durationHint',
] as const;
export type EvidenceMetadataKey = (typeof EVIDENCE_METADATA_ALLOWLIST)[number];

export interface LearningEvidenceV1 {
  schemaVersion: typeof LEARNING_EVIDENCE_CONTRACT_VERSION;
  evidenceId: string;
  idempotencyKey: string;
  packageId: string;
  packageRevision: number;
  courseId: string;
  moduleId?: string;
  chapterId?: string;
  lessonId?: string;
  componentId?: string;
  objectiveRefs: string[];
  activityType: EvidenceActivityType;
  source: EvidenceSource;
  attemptNumber: number;
  result?: EvidenceResult;
  resultValue?: number;
  maxValue?: number;
  durationMs?: number;
  occurredAt: string; // ISO-8601
  confidence?: number; // 0..1 hint; server recomputes authoritative confidence
  provenance: { kind: 'client-device' | 'server' | 'import'; reference?: string };
  delegationId?: string;
  metadata: Partial<Record<EvidenceMetadataKey, string | number | boolean>>;
}

const TOP_LEVEL_KEYS = new Set([
  'schemaVersion', 'evidenceId', 'idempotencyKey', 'packageId', 'packageRevision',
  'courseId', 'moduleId', 'chapterId', 'lessonId', 'componentId', 'objectiveRefs',
  'activityType', 'source', 'attemptNumber', 'result', 'resultValue', 'maxValue',
  'durationMs', 'occurredAt', 'confidence', 'provenance', 'delegationId', 'metadata',
]);

/** Fields that would assert identity/authority — always forbidden from clients. */
const FORBIDDEN_IDENTITY_KEYS = new Set([
  'studentId', 'student_id', 'institutionId', 'institution_id', 'tenantId',
  'role', 'actorId', 'actor_id', 'student', 'institution', 'userId', 'user_id',
  'grades', 'officialGrade', 'official_grade', 'score', 'mastery', 'masteryState',
]);

const MAX_STRING = 512;
const MAX_IDEMPOTENCY_KEY = 256;
const MAX_OBJECTIVE_REFS = 64;
const MAX_METADATA_KEYS = 16;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeString(value: unknown, field: string, errors: string[], max = MAX_STRING): value is string {
  if (typeof value !== 'string' || !value.length) { errors.push(`EVIDENCE_${field}_REQUIRED`); return false; }
  if (value.length > max) { errors.push(`EVIDENCE_${field}_TOO_LONG`); return false; }
  if (hasUnsafeControlChars(value)) { errors.push(`EVIDENCE_${field}_UNSAFE`); return false; }
  return true;
}

function safeId(value: unknown, field: string, errors: string[]): value is string {
  if (!safeString(value, field, errors)) return false;
  if (!isValidPackageId(value)) { errors.push(`EVIDENCE_${field}_INVALID`); return false; }
  return true;
}

function optionalSafeString(value: unknown, field: string, errors: string[]): void {
  if (value === undefined) return;
  safeString(value, field, errors);
}

function optionalSafeId(value: unknown, field: string, errors: string[]): void {
  if (value === undefined) return;
  safeId(value, field, errors);
}

function optionalNumber(value: unknown, field: string, errors: string[], min: number, max: number): void {
  if (value === undefined) return;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    errors.push(`EVIDENCE_${field}_RANGE`);
  }
}

/**
 * Validate an untrusted evidence submission. Returns stable error codes with
 * no payload echo. On success returns the normalized record (defaults applied);
 * identity fields are never part of the output — the server injects them.
 */
export function validateLearningEvidence(input: unknown): { ok: true; evidence: LearningEvidenceV1 } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isPlainObject(input)) return { ok: false, errors: ['EVIDENCE_OBJECT_REQUIRED'] };
  // `data` is the same record with `any` values so property access stays terse;
  // every field is still validated below before use.
  const data: any = input;

  for (const key of Object.keys(input)) {
    if (FORBIDDEN_IDENTITY_KEYS.has(key)) errors.push(`EVIDENCE_IDENTITY_FORBIDDEN:${key}`);
    else if (!TOP_LEVEL_KEYS.has(key)) errors.push(`EVIDENCE_UNKNOWN_FIELD:${key}`);
    else if (isDangerousKey(key)) errors.push(`EVIDENCE_DANGEROUS_FIELD:${key}`);
  }
  if (errors.length) return { ok: false, errors };

  if (data.schemaVersion !== LEARNING_EVIDENCE_CONTRACT_VERSION) errors.push('EVIDENCE_SCHEMA_VERSION');
  safeId(data.evidenceId, 'EVIDENCE_ID', errors);
  safeString(data.idempotencyKey, 'IDEMPOTENCY_KEY', errors, MAX_IDEMPOTENCY_KEY);
  safeId(data.packageId, 'PACKAGE_ID', errors);
  optionalNumber(data.packageRevision, 'PACKAGE_REVISION', errors, 1, Number.MAX_SAFE_INTEGER);
  if (data.packageRevision === undefined) errors.push('EVIDENCE_PACKAGE_REVISION_REQUIRED');
  safeId(data.courseId, 'COURSE_ID', errors);
  optionalSafeId(data.moduleId, 'MODULE_ID', errors);
  optionalSafeId(data.chapterId, 'CHAPTER_ID', errors);
  optionalSafeId(data.lessonId, 'LESSON_ID', errors);
  optionalSafeId(data.componentId, 'COMPONENT_ID', errors);
  optionalSafeId(data.delegationId, 'DELEGATION_ID', errors);

  if (!Array.isArray(data.objectiveRefs)) {
    errors.push('EVIDENCE_OBJECTIVE_REFS_REQUIRED');
  } else if (data.objectiveRefs.length > MAX_OBJECTIVE_REFS) {
    errors.push('EVIDENCE_OBJECTIVE_REFS_TOO_MANY');
  } else {
    const seen = new Set<string>();
    data.objectiveRefs.forEach((ref: unknown, index: number) => {
      if (!safeId(ref, `OBJECTIVE_REF_${index}`, errors)) return;
      if (seen.has(ref)) errors.push(`EVIDENCE_DUPLICATE_OBJECTIVE_REF:${ref}`);
      seen.add(ref);
    });
  }

  if (typeof data.activityType !== 'string' || !(EVIDENCE_ACTIVITY_TYPES as readonly string[]).includes(data.activityType)) {
    errors.push('EVIDENCE_ACTIVITY_TYPE');
  }
  if (typeof data.source !== 'string' || !(EVIDENCE_SOURCES as readonly string[]).includes(data.source)) {
    errors.push('EVIDENCE_SOURCE');
  }
  optionalNumber(data.attemptNumber, 'ATTEMPT_NUMBER', errors, 1, 1000);
  if (data.attemptNumber === undefined) errors.push('EVIDENCE_ATTEMPT_NUMBER_REQUIRED');
  if (data.result !== undefined && (typeof data.result !== 'string' || !(EVIDENCE_RESULTS as readonly string[]).includes(data.result))) {
    errors.push('EVIDENCE_RESULT');
  }
  optionalNumber(data.resultValue, 'RESULT_VALUE', errors, -1e9, 1e9);
  optionalNumber(data.maxValue, 'MAX_VALUE', errors, 0, 1e9);
  if (typeof data.maxValue === 'number' && data.maxValue <= 0) {
    errors.push('EVIDENCE_MAX_VALUE');
  }
  optionalNumber(data.durationMs, 'DURATION_MS', errors, 0, 24 * 60 * 60 * 1000);
  if (typeof data.occurredAt !== 'string' || Number.isNaN(Date.parse(data.occurredAt))) {
    errors.push('EVIDENCE_OCCURRED_AT');
  } else if (data.occurredAt.length > 64) {
    errors.push('EVIDENCE_OCCURRED_AT_TOO_LONG');
  }
  optionalNumber(data.confidence, 'CONFIDENCE', errors, 0, 1);

  if (!isPlainObject(data.provenance)) {
    errors.push('EVIDENCE_PROVENANCE_REQUIRED');
  } else {
    for (const key of Object.keys(data.provenance)) {
      if (key !== 'kind' && key !== 'reference') errors.push(`EVIDENCE_PROVENANCE_UNKNOWN:${key}`);
    }
    if (!['client-device', 'server', 'import'].includes(String(data.provenance.kind))) {
      errors.push('EVIDENCE_PROVENANCE_KIND');
    }
    optionalSafeString(data.provenance.reference, 'PROVENANCE_REFERENCE', errors);
  }

  if (data.metadata !== undefined) {
    if (!isPlainObject(data.metadata)) {
      errors.push('EVIDENCE_METADATA_OBJECT');
    } else {
      const keys = Object.keys(data.metadata);
      if (keys.length > MAX_METADATA_KEYS) errors.push('EVIDENCE_METADATA_TOO_MANY');
      for (const key of keys) {
        if (!(EVIDENCE_METADATA_ALLOWLIST as readonly string[]).includes(key)) {
          errors.push(`EVIDENCE_METADATA_UNKNOWN:${key}`);
          continue;
        }
        const val = data.metadata[key];
        if (typeof val === 'string') {
          if (val.length > MAX_STRING || hasUnsafeControlChars(val)) errors.push(`EVIDENCE_METADATA_UNSAFE:${key}`);
        } else if (typeof val !== 'number' && typeof val !== 'boolean') {
          errors.push(`EVIDENCE_METADATA_TYPE:${key}`);
        } else if (typeof val === 'number' && !Number.isFinite(val)) {
          errors.push(`EVIDENCE_METADATA_TYPE:${key}`);
        }
      }
    }
  }

  if (errors.length) return { ok: false, errors };

  const provenance = data.provenance as { kind: string; reference?: unknown };
  const evidence: LearningEvidenceV1 = {
    schemaVersion: LEARNING_EVIDENCE_CONTRACT_VERSION,
    evidenceId: data.evidenceId as string,
    idempotencyKey: data.idempotencyKey as string,
    packageId: data.packageId as string,
    packageRevision: data.packageRevision as number,
    courseId: data.courseId as string,
    objectiveRefs: [...(data.objectiveRefs as string[])],
    activityType: data.activityType as EvidenceActivityType,
    source: data.source as EvidenceSource,
    attemptNumber: data.attemptNumber as number,
    occurredAt: new Date(data.occurredAt as string).toISOString(),
    provenance: {
      kind: provenance.kind as 'client-device' | 'server' | 'import',
      ...(typeof provenance.reference === 'string' ? { reference: provenance.reference } : {}),
    },
    metadata: isPlainObject(data.metadata)
      ? Object.fromEntries(Object.entries(data.metadata).filter(([k]) => (EVIDENCE_METADATA_ALLOWLIST as readonly string[]).includes(k))) as LearningEvidenceV1['metadata']
      : {},
    ...(typeof data.moduleId === 'string' ? { moduleId: data.moduleId } : {}),
    ...(typeof data.chapterId === 'string' ? { chapterId: data.chapterId } : {}),
    ...(typeof data.lessonId === 'string' ? { lessonId: data.lessonId } : {}),
    ...(typeof data.componentId === 'string' ? { componentId: data.componentId } : {}),
    ...(typeof data.delegationId === 'string' ? { delegationId: data.delegationId } : {}),
    ...(typeof data.result === 'string' ? { result: data.result as EvidenceResult } : {}),
    ...(typeof data.resultValue === 'number' ? { resultValue: data.resultValue } : {}),
    ...(typeof data.maxValue === 'number' ? { maxValue: data.maxValue } : {}),
    ...(typeof data.durationMs === 'number' ? { durationMs: data.durationMs } : {}),
    ...(typeof data.confidence === 'number' ? { confidence: data.confidence } : {}),
  };
  return { ok: true, evidence };
}
