import { describe, expect, it } from "vitest";
import {
  LEARNING_EVIDENCE_CONTRACT_VERSION,
  validateLearningEvidence,
  type LearningEvidenceV1,
} from "./learningEvidenceContract";

function valid(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: LEARNING_EVIDENCE_CONTRACT_VERSION,
    evidenceId: "ev-test-001",
    idempotencyKey: "ik-test-001",
    packageId: "edu-pkg-computer-architecture-01",
    packageRevision: 1,
    courseId: "course-computer-architecture",
    lessonId: "lesson-ca-01",
    objectiveRefs: ["obj-ca-cycle"],
    activityType: "question_answered",
    source: "foundry-class",
    attemptNumber: 1,
    result: "correct",
    occurredAt: "2026-01-10T12:00:00.000Z",
    provenance: { kind: "client-device" },
    metadata: {},
    ...overrides,
  };
}

describe("learningEvidenceContract v1", () => {
  it("accepts a minimal valid event and normalizes occurredAt to UTC ISO", () => {
    const result = validateLearningEvidence(valid({ occurredAt: "2026-01-10T07:00:00-05:00" }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.evidence.occurredAt).toBe("2026-01-10T12:00:00.000Z");
      expect(result.evidence.schemaVersion).toBe("1.0.0");
    }
  });

  it("rejects non-object input", () => {
    expect(validateLearningEvidence(null).ok).toBe(false);
    expect(validateLearningEvidence("x").ok).toBe(false);
    expect(validateLearningEvidence([1]).ok).toBe(false);
  });

  it("rejects client-authoritative identity claims", () => {
    for (const key of ["studentId", "institutionId", "tenantId", "role", "actorId", "userId", "grades", "mastery"]) {
      const result = validateLearningEvidence(valid({ [key]: "forged" }));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.some((e) => e.includes("IDENTITY_FORBIDDEN"))).toBe(true);
    }
  });

  it("rejects unknown top-level fields", () => {
    const result = validateLearningEvidence(valid({ notebookDocument: "..." }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.includes("UNKNOWN_FIELD"))).toBe(true);
  });

  it("rejects unsafe strings (control chars, over-length)", () => {
    expect(validateLearningEvidence(valid({ idempotencyKey: "bad\u0007key" })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ evidenceId: "x".repeat(600) })).ok).toBe(false);
  });

  it("rejects wrong schema version and bad enums", () => {
    expect(validateLearningEvidence(valid({ schemaVersion: "2.0.0" })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ activityType: "teleport" })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ source: "anonymous" })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ result: "A+" })).ok).toBe(false);
  });

  it("enforces numeric ranges", () => {
    expect(validateLearningEvidence(valid({ packageRevision: 0 })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ attemptNumber: 0 })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ resultValue: 5, maxValue: 0 })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ confidence: 1.5 })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ durationMs: -1 })).ok).toBe(false);
  });

  it("rejects duplicate objective refs and oversized ref lists", () => {
    expect(validateLearningEvidence(valid({ objectiveRefs: ["obj-a", "obj-a"] })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ objectiveRefs: Array(65).fill("obj-a") })).ok).toBe(false);
  });

  it("rejects non-allowlisted or unsafe metadata (no prompts/documents)", () => {
    expect(validateLearningEvidence(valid({ metadata: { prompt: "secret" } })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ metadata: { hintUsed: true, componentId: "ca-q-1" } })).ok).toBe(true);
    expect(validateLearningEvidence(valid({ metadata: { custom: { nested: true } } })).ok).toBe(false);
  });

  it("validates provenance shape", () => {
    expect(validateLearningEvidence(valid({ provenance: { kind: "client-device", extra: 1 } })).ok).toBe(false);
    expect(validateLearningEvidence(valid({ provenance: { kind: "server", reference: "imp-1" } })).ok).toBe(true);
    expect(validateLearningEvidence(valid({ provenance: { kind: "root" } })).ok).toBe(false);
  });

  it("accepts every declared activity type", () => {
    const types = [
      "lesson_opened", "lesson_completed", "component_completed", "resource_opened",
      "practice_started", "practice_completed", "question_answered",
      "assessment_submitted", "assignment_submitted", "teacher_feedback_received",
      "notebook_activity_completed", "student_self_check",
    ];
    for (const activityType of types) {
      const result = validateLearningEvidence(valid({ activityType, result: undefined }));
      expect(result.ok, activityType).toBe(true);
    }
  });
});
