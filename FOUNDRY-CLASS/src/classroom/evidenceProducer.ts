/**
 * Phase 5 — FOUNDRY-CLASS learning-evidence producer.
 *
 * Records meaningful lesson activity as Learning Evidence Contract v1 events
 * and ships them to the FOUNDRY student evidence API through the Slate
 * `/slate-api` proxy. Design rules from the phase spec:
 *
 *  - Engagement events fire once per meaningful action, never per render.
 *  - Idempotency keys are deterministic — a retried queue flush or a repeated
 *    action produces the SAME key, so the server dedupes instead of doubling.
 *  - Uploads never block rendering: events queue to localStorage and flush in
 *    the background; failures keep the queue for the next flush.
 *  - `reset()` drops pending work on logout/tenant change.
 *  - No prompts, answers text, or document content is ever placed in evidence —
 *    only contract-allowlisted metadata keys.
 */
import {
  LEARNING_EVIDENCE_CONTRACT_VERSION,
  validateLearningEvidence,
  type EvidenceActivityType,
  type EvidenceResult,
} from "@shared-engines/learningEvidenceContract";

export const EVIDENCE_API_BASE = '/slate-api/api/education/academic/student';
const QUEUE_STORAGE_KEY = 'foundry-class-evidence-queue-v1';
const STATUS_STORAGE_KEY = 'foundry-class-evidence-status-v1';
const MAX_QUEUE = 200;
const FLUSH_DELAY_MS = 1500;
const FLUSH_TIMEOUT_MS = 8000;

export interface EvidenceSyncStatus {
  state: 'idle' | 'syncing' | 'offline' | 'error';
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface EvidenceContext {
  packageId: string;
  packageRevision: number;
  packageCourseId: string;
  moduleId?: string;
  chapterId?: string;
  lessonId?: string;
  objectiveRefs?: string[];
}

interface QueuedEvent {
  payload: Record<string, unknown>;
  attempts: number;
}

export interface EvidenceProducerOptions {
  apiBase?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage | null;
  now?: () => number;
  flushDelayMs?: number;
  onStatus?: (status: EvidenceSyncStatus) => void;
}

function uuid(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Deterministic key material — output must satisfy the contract's ID_PATTERN
 *  (`[A-Za-z0-9._~-]`; underscores are NOT allowed). */
function keyPart(value: string): string {
  return value.replace(/[^A-Za-z0-9._~-]/g, '-').slice(0, 80);
}

export function createEvidenceProducer(options: EvidenceProducerOptions = {}) {
  const apiBase = (options.apiBase ?? EVIDENCE_API_BASE).replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = options.now ?? (() => Date.now());
  const flushDelayMs = options.flushDelayMs ?? FLUSH_DELAY_MS;
  const storage = options.storage === undefined
    ? (typeof localStorage !== 'undefined' ? localStorage : null)
    : options.storage;

  let queue: QueuedEvent[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let disposed = false;
  let status: EvidenceSyncStatus = { state: 'idle', pending: 0, lastSyncAt: null, lastError: null };
  try {
    const raw = storage?.getItem(STATUS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EvidenceSyncStatus>;
      status = { ...status, ...parsed, pending: 0 };
    }
    const queued = storage?.getItem(QUEUE_STORAGE_KEY);
    if (queued) {
      const parsed = JSON.parse(queued) as QueuedEvent[];
      if (Array.isArray(parsed)) queue = parsed.slice(-MAX_QUEUE);
    }
  } catch { /* corrupted storage → start clean */ }
  status.pending = queue.length;

  const emitStatus = () => {
    status = { ...status, pending: queue.length };
    try { storage?.setItem(STATUS_STORAGE_KEY, JSON.stringify(status)); } catch { /* ignore */ }
    options.onStatus?.(status);
  };

  const persistQueue = () => {
    try { storage?.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE))); } catch { /* ignore */ }
  };

  const scheduleFlush = () => {
    if (disposed || flushTimer) return;
    flushTimer = setTimeout(() => { flushTimer = null; void flush(); }, flushDelayMs);
  };

  async function flush(): Promise<void> {
    if (disposed || flushing || !queue.length) return;
    flushing = true;
    status = { ...status, state: 'syncing' };
    emitStatus();
    const batch = queue.slice(0, 100).map((item) => item.payload);
    // AbortSignal.timeout is unavailable in some DOM test environments —
    // fall back to a manual AbortController so flush still works.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FLUSH_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${apiBase}/evidence/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ events: batch }),
        signal: controller.signal,
      });
      if (!res.ok) {
        // 4xx contract/auth failures: keep queue (server may recover); surface error.
        status = { ...status, state: res.status >= 500 ? 'offline' : 'error', lastError: `HTTP_${res.status}` };
        emitStatus();
        return;
      }
      const body = await res.json().catch(() => null) as { rejected?: Array<{ index: number; errors: string[] }> } | null;
      if (!body || typeof body !== 'object') {
        status = { ...status, state: 'error', lastError: 'INVALID_RESPONSE' };
        emitStatus();
        return;
      }
      // The batch is one server transaction: every sent item was either
      // accepted, recognized as a duplicate, or rejected for a permanent
      // contract/policy reason (bad revision, unknown course, teacher-only
      // type). None of those can succeed on retry, so the whole sent prefix
      // leaves the queue; only never-sent items remain.
      const rejectedCount = Array.isArray(body.rejected) ? body.rejected.length : 0;
      queue = queue.slice(batch.length);
      status = {
        ...status,
        state: 'idle',
        lastSyncAt: new Date(now()).toISOString(),
        lastError: rejectedCount ? `${rejectedCount}_REJECTED` : null,
      };
      persistQueue();
      emitStatus();
      if (queue.length) scheduleFlush();
    } catch {
      status = { ...status, state: 'offline', lastError: 'NETWORK' };
      emitStatus();
    } finally {
      clearTimeout(timeout);
      flushing = false;
    }
  }

  /**
   * Record one evidence event. Returns the deterministic idempotency key.
   * The event is queued immediately; upload happens in the background.
   */
  function record(input: {
    ctx: EvidenceContext;
    activityType: EvidenceActivityType;
    result?: EvidenceResult;
    resultValue?: number;
    maxValue?: number;
    attemptNumber?: number;
    durationMs?: number;
    occurredAt?: string;
    idempotencyDiscriminator?: string;
    delegationId?: string;
    objectiveRefs?: string[];
    metadata?: Record<string, string | number | boolean>;
  }): string | null {
    if (disposed) return null;
    const { ctx } = input;
    if (!ctx.packageId || !ctx.packageCourseId || !ctx.lessonId) return null;
    const attempt = input.attemptNumber ?? 1;
    const discriminator = input.idempotencyDiscriminator
      ? `-${keyPart(input.idempotencyDiscriminator)}`
      : '';
    const idempotencyKey = `cls-${keyPart(ctx.lessonId)}-${input.activityType}-${attempt}${discriminator}`;
    const payload = {
      schemaVersion: LEARNING_EVIDENCE_CONTRACT_VERSION,
      evidenceId: `ev-${keyPart(idempotencyKey)}`,
      idempotencyKey,
      packageId: ctx.packageId,
      packageRevision: ctx.packageRevision,
      courseId: ctx.packageCourseId,
      ...(ctx.moduleId ? { moduleId: ctx.moduleId } : {}),
      ...(ctx.chapterId ? { chapterId: ctx.chapterId } : {}),
      lessonId: ctx.lessonId,
      ...((input.objectiveRefs ?? ctx.objectiveRefs)?.length
        ? { objectiveRefs: input.objectiveRefs ?? ctx.objectiveRefs }
        : { objectiveRefs: [] }),
      activityType: input.activityType,
      source: 'foundry-class',
      attemptNumber: attempt,
      ...(input.result ? { result: input.result } : {}),
      ...(input.resultValue !== undefined ? { resultValue: input.resultValue } : {}),
      ...(input.maxValue !== undefined ? { maxValue: input.maxValue } : {}),
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      occurredAt: input.occurredAt ?? new Date(now()).toISOString(),
      provenance: { kind: 'client-device' },
      ...(input.delegationId ? { delegationId: input.delegationId } : {}),
      metadata: input.metadata ?? {},
    };
    // Never queue something the contract would reject — fail silently to the UI.
    if (!validateLearningEvidence(payload).ok) return null;
    // In-session dedupe: identical pending key → don't double-queue.
    if (queue.some((item) => (item.payload as { idempotencyKey?: string }).idempotencyKey === idempotencyKey)) {
      return idempotencyKey;
    }
    queue.push({ payload, attempts: 0 });
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    persistQueue();
    emitStatus();
    scheduleFlush();
    return idempotencyKey;
  }

  /** Drop all pending work — call on logout or institution/tenant change. */
  function reset(): void {
    queue = [];
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    try { storage?.removeItem(QUEUE_STORAGE_KEY); } catch { /* ignore */ }
    status = { ...status, state: 'idle', pending: 0, lastError: null };
    emitStatus();
  }

  function dispose(): void {
    disposed = true;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  }

  function getStatus(): EvidenceSyncStatus {
    return { ...status, pending: queue.length };
  }

  return { record, flush, reset, dispose, getStatus };
}

export type EvidenceProducer = ReturnType<typeof createEvidenceProducer>;
