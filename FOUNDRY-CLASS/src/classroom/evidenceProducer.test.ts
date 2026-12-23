import { describe, expect, it, vi } from 'vitest';
import { createEvidenceProducer, type EvidenceContext } from './evidenceProducer';

const CTX: EvidenceContext = {
  packageId: 'edu-pkg-computer-architecture-01',
  packageRevision: 1,
  packageCourseId: 'course-computer-architecture',
  lessonId: 'lesson-ca-01',
  objectiveRefs: ['obj-ca-cycle'],
};

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  } as Storage;
}

function okBatch() {
  return { ok: true, status: 200, json: async () => ({ ok: true, accepted: 1, duplicates: 0, rejected: [] }) } as Response;
}

describe('evidenceProducer', () => {
  it('queues events and flushes them as a contract-shaped batch', async () => {
    const fetchImpl = vi.fn(async () => okBatch()) as unknown as typeof fetch;
    const producer = createEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    const key = producer.record({ ctx: CTX, activityType: 'lesson_opened' });
    expect(key).toBe('cls-lesson-ca-01-lesson_opened-1');
    await producer.flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as any).mock.calls[0];
    expect(url).toBe('/slate-api/api/education/academic/student/evidence/batch');
    const body = JSON.parse(init.body as string);
    expect(body.events).toHaveLength(1);
    const ev = body.events[0];
    expect(ev.schemaVersion).toBe('1.0.0');
    expect(ev.source).toBe('foundry-class');
    expect(ev.idempotencyKey).toBe(key);
    expect(ev.packageId).toBe(CTX.packageId);
    expect(ev.courseId).toBe(CTX.packageCourseId);
    expect(ev.objectiveRefs).toEqual(['obj-ca-cycle']);
    expect(producer.getStatus().pending).toBe(0);
    producer.dispose();
  });

  it('dedupes identical pending keys and never double-queues', () => {
    const producer = createEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ ctx: CTX, activityType: 'lesson_opened' });
    producer.record({ ctx: CTX, activityType: 'lesson_opened' });
    expect(producer.getStatus().pending).toBe(1);
    producer.dispose();
  });

  it('keeps the queue on network failure and retries safely', async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      return okBatch();
    }) as unknown as typeof fetch;
    const producer = createEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ ctx: CTX, activityType: 'lesson_completed', result: 'completed' });
    await producer.flush();
    expect(producer.getStatus().state).toBe('offline');
    expect(producer.getStatus().pending).toBe(1);
    await producer.flush();
    expect(producer.getStatus().pending).toBe(0);
    expect(producer.getStatus().state).toBe('idle');
    producer.dispose();
  });

  it('drops the sent batch after a successful response even with rejections', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, accepted: 0, duplicates: 0, rejected: [{ index: 0, errors: ['EVIDENCE_REVISION_MISMATCH'] }] }),
    })) as unknown as typeof fetch;
    const producer = createEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ ctx: CTX, activityType: 'lesson_opened' });
    await producer.flush();
    expect(producer.getStatus().pending).toBe(0);
    expect(producer.getStatus().lastError).toBe('1_REJECTED');
    producer.dispose();
  });

  it('refuses contract-invalid payloads and missing package context', () => {
    const producer = createEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage() });
    expect(producer.record({ ctx: { ...CTX, lessonId: '' }, activityType: 'lesson_opened' })).toBeNull();
    expect(producer.record({ ctx: { ...CTX, packageId: 'bad id!' }, activityType: 'lesson_opened' })).toBeNull();
    producer.dispose();
  });

  it('reset clears pending work (logout/tenant change)', async () => {
    const producer = createEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ ctx: CTX, activityType: 'lesson_opened' });
    expect(producer.getStatus().pending).toBe(1);
    producer.reset();
    expect(producer.getStatus().pending).toBe(0);
    producer.dispose();
  });

  it('persists the queue across producer instances', () => {
    const storage = memoryStorage();
    const p1 = createEvidenceProducer({ fetchImpl: (async () => { throw new Error('offline'); }) as typeof fetch, storage, flushDelayMs: 60000 });
    p1.record({ ctx: CTX, activityType: 'lesson_opened' });
    p1.dispose();
    const p2 = createEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage, flushDelayMs: 60000 });
    expect(p2.getStatus().pending).toBe(1);
    p2.dispose();
  });
});
