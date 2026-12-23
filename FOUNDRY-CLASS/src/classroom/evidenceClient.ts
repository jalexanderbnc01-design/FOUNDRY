/**
 * Phase 5 — typed client for the FOUNDRY student learning-evidence API.
 *
 * Same transport and conventions as `packageClient`: same-origin `/slate-api`
 * proxy → Slate academic proxy → FOUNDRY `/api/academic/student/*`. HTTP only,
 * server-derived identity, timeout + cancellation, typed errors. This module
 * exposes the real mastery / recommendation / timeline data for later UI
 * phases — it performs no UI work itself.
 */
import { PackageClientError, type PackageClientErrorKind } from './packageClient';

export const STUDENT_EVIDENCE_API_BASE = '/slate-api/api/education/academic/student';

export type MasteryState =
  | 'not_started' | 'introduced' | 'practicing'
  | 'developing' | 'proficient' | 'review_needed';

export interface ObjectiveMastery {
  packageId: string;
  objectiveId: string;
  state: MasteryState;
  confidence: number;
  evidenceCount: number;
  score: number;
  supportingEvidenceIds: string[];
  lastActivityAt: string | null;
  reasonCodes: string[];
  packageRevision: number;
  updatedAt: string;
}

export type RecommendationType =
  | 'continue_lesson' | 'review_objective' | 'practice_objective'
  | 'review_prerequisite' | 'complete_assignment' | 'prepare_for_assessment'
  | 'revisit_teacher_feedback' | 'ask_for_help';

export interface StudyRecommendation {
  recommendationId: string;
  packageId: string;
  packageRevision: number;
  type: RecommendationType;
  targetKind: string;
  targetId: string;
  priority: number;
  reasonCodes: string[];
  evidenceRefs: string[];
  status: 'active' | 'dismissed' | 'completed' | 'stale';
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceTimelineEvent {
  evidenceId: string;
  idempotencyKey: string;
  packageId: string;
  packageRevision: number;
  courseId?: string;
  moduleId?: string;
  chapterId?: string;
  lessonId?: string;
  objectiveRefs: string[];
  activityType: string;
  source: string;
  attemptNumber: number;
  result?: string;
  resultValue?: number;
  maxValue?: number;
  durationMs?: number;
  occurredAt: string;
  receivedAt: string;
}

export interface EvidenceClientOptions {
  apiBase?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface EvidenceClient {
  listMastery(packageId?: string, signal?: AbortSignal): Promise<ObjectiveMastery[]>;
  listRecommendations(signal?: AbortSignal): Promise<StudyRecommendation[]>;
  getTimeline(opts?: { packageId?: string; lessonId?: string; limit?: number }, signal?: AbortSignal): Promise<EvidenceTimelineEvent[]>;
  dismissRecommendation(recommendationId: string, signal?: AbortSignal): Promise<void>;
  completeRecommendation(recommendationId: string, signal?: AbortSignal): Promise<void>;
  rebuildMastery(signal?: AbortSignal): Promise<{ objectives: number; packages: number }>;
}

const DEFAULT_TIMEOUT_MS = 8000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorKindForStatus(status: number): PackageClientErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 499) return 'cancelled';
  if (status >= 500) return 'server';
  return 'invalid-response';
}

export function createEvidenceClient(options: EvidenceClientOptions = {}): EvidenceClient {
  const apiBase = (options.apiBase ?? STUDENT_EVIDENCE_API_BASE).replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request(method: 'GET' | 'POST', path: string, signal?: AbortSignal): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const onAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) { clearTimeout(timer); throw new PackageClientError('cancelled', 'Evidence request was cancelled.'); }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    let response: Response;
    try {
      response = await fetchImpl(`${apiBase}${path}`, {
        method,
        headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
        ...(method === 'POST' ? { body: '{}' } : {}),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof PackageClientError) throw error;
      if (timedOut) throw new PackageClientError('network', 'Evidence request timed out.');
      if (signal?.aborted || controller.signal.aborted) throw new PackageClientError('cancelled', 'Evidence request was cancelled.');
      throw new PackageClientError('network', `Evidence request failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    let body: unknown = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok) {
      const code = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
      const message = isRecord(body) && typeof body.error === 'string' ? body.error : `Evidence request failed (HTTP ${response.status}).`;
      throw new PackageClientError(errorKindForStatus(response.status), message, response.status, code);
    }
    if (!isRecord(body) || body.ok !== true) {
      throw new PackageClientError('invalid-response', 'Evidence API returned an invalid response envelope.', response.status);
    }
    return body;
  }

  return {
    async listMastery(packageId, signal) {
      const qs = packageId ? `?packageId=${encodeURIComponent(packageId)}` : '';
      const body = await request('GET', `/mastery${qs}`, signal);
      const mastery = (body as Record<string, unknown>).mastery;
      if (!Array.isArray(mastery)) throw new PackageClientError('invalid-response', 'Mastery response is missing the mastery array.');
      return mastery as ObjectiveMastery[];
    },
    async listRecommendations(signal) {
      const body = await request('GET', '/recommendations', signal);
      const recommendations = (body as Record<string, unknown>).recommendations;
      if (!Array.isArray(recommendations)) throw new PackageClientError('invalid-response', 'Recommendations response is missing the recommendations array.');
      return recommendations as StudyRecommendation[];
    },
    async getTimeline(opts = {}, signal) {
      const params = new URLSearchParams();
      if (opts.packageId) params.set('packageId', opts.packageId);
      if (opts.lessonId) params.set('lessonId', opts.lessonId);
      if (opts.limit !== undefined) params.set('limit', String(opts.limit));
      const qs = params.toString();
      const body = await request('GET', `/evidence${qs ? `?${qs}` : ''}`, signal);
      const evidence = (body as Record<string, unknown>).evidence;
      if (!Array.isArray(evidence)) throw new PackageClientError('invalid-response', 'Timeline response is missing the evidence array.');
      return evidence as EvidenceTimelineEvent[];
    },
    async dismissRecommendation(recommendationId, signal) {
      await request('POST', `/recommendations/${encodeURIComponent(recommendationId)}/dismiss`, signal);
    },
    async completeRecommendation(recommendationId, signal) {
      await request('POST', `/recommendations/${encodeURIComponent(recommendationId)}/complete`, signal);
    },
    async rebuildMastery(signal) {
      const body = await request('POST', '/mastery/rebuild', signal);
      const record = body as Record<string, unknown>;
      return {
        objectives: typeof record.objectives === 'number' ? record.objectives : 0,
        packages: typeof record.packages === 'number' ? record.packages : 0,
      };
    },
  };
}
