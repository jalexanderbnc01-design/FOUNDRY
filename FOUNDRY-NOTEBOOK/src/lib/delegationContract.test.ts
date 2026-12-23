import { describe, expect, it } from "vitest";
import { DELEGATION_SCHEMA_VERSION, MAX_DELEGATION_DEPTH, createDelegation, transitionDelegation, validateDelegation, validateRenderingConfirmation, type DelegationRequest } from "./delegationContract";

function request(overrides: Partial<DelegationRequest> = {}): DelegationRequest {
  const now = new Date().toISOString();
  return { schemaVersion: DELEGATION_SCHEMA_VERSION, delegationId: "d-1", parentDelegationId: null, correlationId: "c-1", idempotencyKey: "i-1", tenantId: "tenant-1", actorId: "actor-1", requestingApplication: "foundry-class", sourceAgent: "class-agent", targetAgent: "notebook-agent", requestedCapability: "education.reference.read", permissionSnapshot: { capabilities: ["education.reference.read"], capturedAt: now, source: "server" }, packageId: "pkg-1", packageRevision: 1, context: { courseId: "course-1", moduleId: "module-1", chapterId: "chapter-1", lessonId: "lesson-1" }, inputReferences: ["lesson:lesson-1"], expectedOutputType: "lesson-reference", timeoutMs: 30_000, cancellationPolicy: "propagate", createdAt: now, expiresAt: new Date(Date.now() + 30_000).toISOString(), status: "requested", resultReferences: [], renderingStatus: "not_requested", depth: 0, ...overrides };
}

describe("Delegation Contract v2", () => {
  it("accepts the strict versioned shape and rejects unknown fields", () => {
    expect(validateDelegation(request())).toEqual([]);
    expect(validateDelegation({ ...request(), unknownField: "nope" } as any)).toContain("DELEGATION_UNKNOWN_FIELD_unknownField");
  });
  it("rejects unsafe strings, invalid capabilities, and excessive depth", () => {
    expect(validateDelegation({ ...request(), sourceAgent: "<script>" })).toContain("DELEGATION_SOURCE_AGENT_UNSAFE");
    expect(validateDelegation({ ...request(), requestedCapability: "cloud.execute" })).toContain("DELEGATION_CAPABILITY_NOT_ALLOWLISTED");
    expect(validateDelegation({ ...request(), depth: MAX_DELEGATION_DEPTH + 1 })).toContain("DELEGATION_DEPTH_EXCEEDED");
  });
  it("creates requested state and uses deterministic lifecycle transitions", () => {
    const created = createDelegation({ ...request(), delegationId: "d-2", idempotencyKey: "i-2" });
    expect(created.schemaVersion).toBe(DELEGATION_SCHEMA_VERSION);
    expect(created.status).toBe("requested");
    expect(transitionDelegation(transitionDelegation(created, "authorized"), "queued").status).toBe("queued");
    expect(transitionDelegation(created, "completed").status).toBe("failed");
  });
  it("keeps execution and rendering distinct", () => {
    expect(request().renderingStatus).toBe("not_requested");
    expect(validateRenderingConfirmation({ ...({} as any), schemaVersion: DELEGATION_SCHEMA_VERSION, renderingResult: "rendered" }).length).toBeGreaterThan(0);
  });
});
