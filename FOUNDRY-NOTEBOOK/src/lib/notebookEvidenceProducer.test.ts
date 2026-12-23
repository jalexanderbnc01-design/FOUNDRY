import { describe, expect, it, vi } from "vitest";
import { createNotebookEvidenceProducer } from "./notebookEvidenceProducer";
import { setPackageStudyContext, type PackageStudyContext } from "./packageStudyContext";

const CTX: PackageStudyContext = {
  packageId: "edu-pkg-computer-architecture-01",
  packageRevision: 1,
  courseId: "course-computer-architecture",
  lessonId: "lesson-ca-01",
  receivedAt: new Date().toISOString(),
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

describe("notebookEvidenceProducer", () => {
  it("queues events and flushes them as a contract-shaped batch", async () => {
    const fetchImpl = vi.fn(async () => okBatch()) as unknown as typeof fetch;
    const producer = createNotebookEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    const key = producer.record({
      activityType: "notebook_activity_completed",
      idempotencyDiscriminator: "page-1-todo-2",
      context: CTX,
    });
    expect(key).toContain("nb-lesson-ca-01-notebook_activity_completed-1-page-1-todo-2");
    await producer.flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/slate-api/api/education/academic/student/evidence/batch");
    const body = JSON.parse(init.body as string);
    expect(body.events).toHaveLength(1);
    const ev = body.events[0];
    expect(ev.schemaVersion).toBe("1.0.0");
    expect(ev.source).toBe("foundry-notebook");
    expect(ev.idempotencyKey).toBe(key);
    expect(ev.packageId).toBe(CTX.packageId);
    expect(ev.courseId).toBe(CTX.courseId);
    expect(ev.lessonId).toBe(CTX.lessonId);
    expect(producer.getStatus().pending).toBe(0);
    producer.dispose();
  });

  it("records nothing without an active package study context", () => {
    setPackageStudyContext(null);
    const producer = createNotebookEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage(), flushDelayMs: 60000 });
    expect(producer.record({ activityType: "notebook_activity_completed", idempotencyDiscriminator: "x", context: null })).toBeNull();
    expect(producer.getStatus().pending).toBe(0);
    producer.dispose();
  });

  it("dedupes identical pending keys", () => {
    const producer = createNotebookEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ activityType: "student_self_check", idempotencyDiscriminator: "task-9", context: CTX });
    producer.record({ activityType: "student_self_check", idempotencyDiscriminator: "task-9", context: CTX });
    expect(producer.getStatus().pending).toBe(1);
    producer.dispose();
  });

  it("keeps the queue on network failure and retries safely", async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("offline");
      return okBatch();
    }) as unknown as typeof fetch;
    const producer = createNotebookEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ activityType: "notebook_activity_completed", idempotencyDiscriminator: "p1-t1", context: CTX });
    await producer.flush();
    expect(producer.getStatus().state).toBe("offline");
    expect(producer.getStatus().pending).toBe(1);
    await producer.flush();
    expect(producer.getStatus().pending).toBe(0);
    expect(producer.getStatus().state).toBe("idle");
    producer.dispose();
  });

  it("drops the sent batch after a successful response even with rejections", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, accepted: 0, duplicates: 0, rejected: [{ index: 0, errors: ["EVIDENCE_REVISION_MISMATCH"] }] }),
    })) as unknown as typeof fetch;
    const producer = createNotebookEvidenceProducer({ fetchImpl, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ activityType: "lesson_completed", result: "completed", idempotencyDiscriminator: "done", context: CTX });
    await producer.flush();
    expect(producer.getStatus().pending).toBe(0);
    expect(producer.getStatus().lastError).toBe("1_REJECTED");
    producer.dispose();
  });

  it("persists the queue across producer instances", () => {
    const storage = memoryStorage();
    const p1 = createNotebookEvidenceProducer({ fetchImpl: (async () => { throw new Error("offline"); }) as typeof fetch, storage, flushDelayMs: 60000 });
    p1.record({ activityType: "notebook_activity_completed", idempotencyDiscriminator: "persist-1", context: CTX });
    p1.dispose();
    const p2 = createNotebookEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage, flushDelayMs: 60000 });
    expect(p2.getStatus().pending).toBe(1);
    p2.dispose();
  });

  it("reset clears pending work", () => {
    const producer = createNotebookEvidenceProducer({ fetchImpl: (async () => okBatch()) as typeof fetch, storage: memoryStorage(), flushDelayMs: 60000 });
    producer.record({ activityType: "notebook_activity_completed", idempotencyDiscriminator: "reset-1", context: CTX });
    expect(producer.getStatus().pending).toBe(1);
    producer.reset();
    expect(producer.getStatus().pending).toBe(0);
    producer.dispose();
  });
});
