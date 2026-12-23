import { describe, expect, it } from "vitest";
import { buildExcerptRequest, describeGeneration, newRequestId, TEACHER_EXCERPT_LIMIT, type ExcerptGenerationInput, type TeacherGenerationView } from "./aiTeacherGeneration";

const base: ExcerptGenerationInput = {
  excerpt: "  Fetch, decode, execute and write back are the instruction-cycle stages.  ",
  requestedOutput: "study_guide",
  courseId: "course-cpu",
  lessonId: "lesson-cycle",
  packageId: "pkg-cpu",
  packageRevision: 3,
  providerMode: "deterministic",
  requestId: "teacher_req-1",
  idempotencyKey: "idem-1",
};

describe("excerpt-only generation request", () => {
  it("sends only the trimmed selected excerpt as the source", () => {
    const result = buildExcerptRequest(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sources = result.body["sourceReferences"] as Array<{ kind: string; summary: string }>;
    expect(sources).toHaveLength(1);
    expect(sources[0]?.kind).toBe("notebook_excerpt");
    expect(sources[0]?.summary).toBe("Fetch, decode, execute and write back are the instruction-cycle stages.");
  });

  it("never includes more than the selection in the serialized payload", () => {
    const result = buildExcerptRequest({ ...base, excerpt: "Only this line." });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const json = JSON.stringify(result.body);
    expect(json).toContain("Only this line.");
    expect(json).not.toMatch(/whole page|complete document|full notebook/i);
  });

  it("uses a stable source id that carries no private or complete markers", () => {
    const a = buildExcerptRequest(base);
    const b = buildExcerptRequest(base);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    const idA = (a.body["sourceReferences"] as Array<{ id: string }>)[0]!.id;
    const idB = (b.body["sourceReferences"] as Array<{ id: string }>)[0]!.id;
    expect(idA).toBe(idB);
    expect(idA).toMatch(/^nb-excerpt-[0-9a-f]{8}$/);
  });

  it("rejects an empty selection", () => {
    expect(buildExcerptRequest({ ...base, excerpt: "   " })).toEqual({ ok: false, error: expect.stringContaining("Select some text") });
  });

  it("rejects an oversized selection rather than truncating it silently", () => {
    const result = buildExcerptRequest({ ...base, excerpt: "x".repeat(TEACHER_EXCERPT_LIMIT + 1) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(String(TEACHER_EXCERPT_LIMIT));
  });

  it("requires package context before any transfer", () => {
    expect(buildExcerptRequest({ ...base, packageId: "" }).ok).toBe(false);
    expect(buildExcerptRequest({ ...base, packageRevision: 0 }).ok).toBe(false);
  });

  it("requires an explicit local model for Ollama and records it only then", () => {
    expect(buildExcerptRequest({ ...base, providerMode: "ollama" }).ok).toBe(false);
    const result = buildExcerptRequest({ ...base, providerMode: "ollama", model: "bonsai-2:latest" });
    expect(result.ok && result.body["generationSettings"]).toEqual({ model: "bonsai-2:latest" });
    const deterministic = buildExcerptRequest({ ...base, model: "bonsai-2:latest" });
    expect(deterministic.ok && deterministic.body["generationSettings"]).toEqual({});
  });

  it("generates request ids in the server's safe identifier form", () => {
    expect(newRequestId()).toMatch(/^teacher_[A-Za-z0-9-]+$/);
  });
});

const view = (over: Partial<TeacherGenerationView>): TeacherGenerationView => ({
  requestId: "teacher_a",
  requestedOutput: "study_guide",
  packageId: "pkg-cpu",
  packageRevision: 3,
  state: "review_required",
  contentHash: "abc",
  provider: { mode: "deterministic", model: null, fallbackFrom: null, label: "Deterministic (no AI)" },
  validation: {},
  stale: { isStale: false, reasons: [] },
  approval: null,
  importOperationId: null,
  ...over,
});

describe("generation presentation", () => {
  it("a reviewable draft can be approved and never previewed before approval", () => {
    const d = describeGeneration(view({}));
    expect(d.stateLabel).toBe("Draft ready for review");
    expect(d.actions.canApprove).toBe(true);
    expect(d.actions.canPreview).toBe(false);
    expect(d.disclosure).toBe("Generated from verified course data");
  });

  it("a stale draft cannot be approved and explains why", () => {
    const d = describeGeneration(view({ state: "stale", stale: { isStale: true, reasons: ["package_revision_changed"] } }));
    expect(d.actions.canApprove).toBe(false);
    expect(d.actions.canRegenerate).toBe(true);
    expect(d.reason).toMatch(/changed after this draft/);
  });

  it("a failed Ollama request names the reason and requires an explicit fallback choice", () => {
    const d = describeGeneration(view({
      state: "failed",
      provider: { mode: "ollama", model: "bonsai-2:latest", fallbackFrom: null, label: "Ollama (local model)" },
      validation: { code: "MALFORMED_JSON" },
    }));
    expect(d.reason).toBe("The model's output was not valid JSON.");
    expect(d.actions.canApprove).toBe(false);
    expect(d.actions.fallbackNeedsChoice).toBe(true);
  });

  it("an approved package draft can be previewed; fallback is never offered for deterministic output", () => {
    const d = describeGeneration(view({ state: "approved", requestedOutput: "course_package" }));
    expect(d.actions.canPreview).toBe(true);
    expect(d.actions.fallbackNeedsChoice).toBe(false);
  });

  it("a non-package approved draft is never offered for import preview", () => {
    const d = describeGeneration(view({ state: "approved", requestedOutput: "study_guide" }));
    expect(d.actions.canPreview).toBe(false);
  });

  it("a generating request can be cancelled but not approved", () => {
    const d = describeGeneration(view({ state: "generating" }));
    expect(d.actions.canCancel).toBe(true);
    expect(d.actions.canApprove).toBe(false);
  });
});
