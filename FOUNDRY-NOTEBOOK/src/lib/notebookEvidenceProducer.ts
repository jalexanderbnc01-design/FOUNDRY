/**
 * Phase 5 — FOUNDRY-NOTEBOOK learning-evidence producer.
 *
 * Same contract and transport as the FOUNDRY-CLASS producer: deterministic
 * idempotency keys, localStorage offline queue, background batch flush through
 * `/slate-api`, never blocks the editor. Notebook reports ONLY meaningful,
 * explicit student actions (study to-do completion on a package-linked page) —
 * typing, scrolling and merely opening Notebook produce no evidence.
 */
import {
  LEARNING_EVIDENCE_CONTRACT_VERSION,
  validateLearningEvidence,
  type EvidenceActivityType,
  type EvidenceResult,
} from "./learningEvidenceContract";
import { getPackageStudyContext, type PackageStudyContext } from "./packageStudyContext";

export const NOTEBOOK_EVIDENCE_API_BASE = "/slate-api/api/education/academic/student";
const QUEUE_STORAGE_KEY = "foundry-notebook-evidence-queue-v1";
const STATUS_STORAGE_KEY = "foundry-notebook-evidence-status-v1";
const MAX_QUEUE = 200;
const FLUSH_DELAY_MS = 1500;
const FLUSH_TIMEOUT_MS = 8000;

export interface NotebookEvidenceStatus {
  state: "idle" | "syncing" | "offline" | "error";
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

interface QueuedEvent {
  payload: Record<string, unknown>;
  attempts: number;
}

export interface NotebookEvidenceProducerOptions {
  apiBase?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage | null;
  now?: () => number;
  flushDelayMs?: number;
  onStatus?: (status: NotebookEvidenceStatus) => void;
}

function keyPart(value: string): string {
  return value.replace(/[^A-Za-z0-9._~-]/g, "-").slice(0, 80);
}

export function createNotebookEvidenceProducer(options: NotebookEvidenceProducerOptions = {}) {
  const apiBase = (options.apiBase ?? NOTEBOOK_EVIDENCE_API_BASE).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const now = options.now ?? (() => Date.now());
  const flushDelayMs = options.flushDelayMs ?? FLUSH_DELAY_MS;
  const storage = options.storage === undefined
    ? (typeof localStorage !== "undefined" ? localStorage : null)
    : options.storage;

  let queue: QueuedEvent[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let disposed = false;
  let status: NotebookEvidenceStatus = { state: "idle", pending: 0, lastSyncAt: null, lastError: null };
  try {
    const raw = storage?.getItem(STATUS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<NotebookEvidenceStatus>;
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
    status = { ...status, state: "syncing" };
    emitStatus();
    const batch = queue.slice(0, 100).map((item) => item.payload);
    // AbortSignal.timeout is unavailable in some DOM test environments —
    // fall back to a manual AbortController so flush still works.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FLUSH_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${apiBase}/evidence/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ events: batch }),
        signal: controller.signal,
      });
      if (!res.ok) {
        status = { ...status, state: res.status >= 500 ? "offline" : "error", lastError: `HTTP_${res.status}` };
        emitStatus();
        return;
      }
      const body = await res.json().catch(() => null) as { rejected?: Array<{ index: number; errors: string[] }> } | null;
      if (!body || typeof body !== "object") {
        status = { ...status, state: "error", lastError: "INVALID_RESPONSE" };
        emitStatus();
        return;
      }
      const rejectedCount = Array.isArray(body.rejected) ? body.rejected.length : 0;
      queue = queue.slice(batch.length);
      status = {
        ...status,
        state: "idle",
        lastSyncAt: new Date(now()).toISOString(),
        lastError: rejectedCount ? `${rejectedCount}_REJECTED` : null,
      };
      persistQueue();
      emitStatus();
      if (queue.length) scheduleFlush();
    } catch {
      status = { ...status, state: "offline", lastError: "NETWORK" };
      emitStatus();
    } finally {
      clearTimeout(timeout);
      flushing = false;
    }
  }

  /**
   * Record one Notebook evidence event against the active package study
   * context. Returns the idempotency key, or null when no package context is
   * active or the payload fails local contract validation.
   */
  function record(input: {
    activityType: EvidenceActivityType;
    result?: EvidenceResult;
    attemptNumber?: number;
    durationMs?: number;
    occurredAt?: string;
    idempotencyDiscriminator: string;
    metadata?: Record<string, string | number | boolean>;
    context?: PackageStudyContext | null;
  }): string | null {
    if (disposed) return null;
    const ctx = input.context === undefined ? getPackageStudyContext() : input.context;
    if (!ctx?.packageId || !ctx.courseId || !ctx.lessonId) return null;
    const idempotencyKey = `nb-${keyPart(ctx.lessonId)}-${input.activityType}-${input.attemptNumber ?? 1}-${keyPart(input.idempotencyDiscriminator)}`;
    const payload = {
      schemaVersion: LEARNING_EVIDENCE_CONTRACT_VERSION,
      evidenceId: `ev-${keyPart(idempotencyKey)}`,
      idempotencyKey,
      packageId: ctx.packageId,
      packageRevision: ctx.packageRevision,
      courseId: ctx.courseId,
      ...(ctx.moduleId ? { moduleId: ctx.moduleId } : {}),
      ...(ctx.chapterId ? { chapterId: ctx.chapterId } : {}),
      lessonId: ctx.lessonId,
      objectiveRefs: [],
      activityType: input.activityType,
      source: "foundry-notebook",
      attemptNumber: input.attemptNumber ?? 1,
      ...(input.result ? { result: input.result } : {}),
      ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
      occurredAt: input.occurredAt ?? new Date(now()).toISOString(),
      provenance: { kind: "client-device" },
      metadata: input.metadata ?? {},
    };
    if (!validateLearningEvidence(payload).ok) return null;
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

  function reset(): void {
    queue = [];
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    try { storage?.removeItem(QUEUE_STORAGE_KEY); } catch { /* ignore */ }
    status = { ...status, state: "idle", pending: 0, lastError: null };
    emitStatus();
  }

  function dispose(): void {
    disposed = true;
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  }

  function getStatus(): NotebookEvidenceStatus {
    return { ...status, pending: queue.length };
  }

  return { record, flush, reset, dispose, getStatus };
}

export type NotebookEvidenceProducer = ReturnType<typeof createNotebookEvidenceProducer>;

let shared: NotebookEvidenceProducer | null = null;
/** Shared producer for the running Notebook app (queue persists in localStorage). */
export function getNotebookEvidenceProducer(): NotebookEvidenceProducer {
  if (!shared) shared = createNotebookEvidenceProducer();
  return shared;
}
