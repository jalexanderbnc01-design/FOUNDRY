export const DELEGATION_SCHEMA_VERSION = "2.0.0" as const;
export const MAX_DELEGATION_DEPTH = 4;
export const DELEGATION_MAX_TTL_MS = 30 * 60 * 1000;

export type DelegationStatus = "requested" | "authorized" | "queued" | "running" | "completed" | "failed" | "cancelled" | "expired";
export type RenderingStatus = "not_requested" | "pending" | "rendered" | "rejected" | "stale" | "failed";
export type DelegationApplication = "foundry-class" | "foundry-notebook" | "foundry";
export type PermissionSnapshot = { capabilities: string[]; capturedAt: string; source: "server" };
export type DelegationContext = { courseId: string; moduleId: string; chapterId: string; lessonId: string };

export interface DelegationRequest {
  schemaVersion: typeof DELEGATION_SCHEMA_VERSION; delegationId: string; parentDelegationId: string | null; correlationId: string; idempotencyKey: string; tenantId: string; actorId: string;
  requestingApplication: DelegationApplication; sourceAgent: string; targetAgent: string; requestedCapability: string; permissionSnapshot: PermissionSnapshot;
  packageId: string; packageRevision: number; context: DelegationContext; inputReferences: string[]; expectedOutputType: string; timeoutMs: number;
  cancellationPolicy: "propagate" | "isolated"; createdAt: string; expiresAt: string; status: DelegationStatus; failureReason?: string;
  resultReferences: string[]; executionReceiptId?: string; renderingStatus: RenderingStatus; depth: number;
}

export interface DelegationCreateInput extends Omit<DelegationRequest, "schemaVersion" | "createdAt" | "expiresAt" | "status" | "resultReferences" | "renderingStatus" | "depth"> {
  sourceApplication?: DelegationApplication; targetApplication?: DelegationApplication; targetInterface?: string; requestedAction?: "open" | "render" | "focus" | "share-reference";
  requiredCapabilities?: string[]; dependencyRefs?: string[]; sessionId?: string; contextRevision?: number;
}
export interface DelegationExecutionReceipt {
  receiptId: string; schemaVersion: typeof DELEGATION_SCHEMA_VERSION; delegationId: string; correlationId: string; executorIdentity: string; capabilityUsed: string;
  inputReferenceHashes: string[]; outputReferenceHashes: string[]; packageId: string; packageRevision: number; startedAt: string; completedAt: string;
  finalExecutionStatus: "completed" | "failed" | "cancelled"; errorClassification?: string;
}
export interface RenderingConfirmation {
  confirmationId: string; schemaVersion: typeof DELEGATION_SCHEMA_VERSION; delegationId: string; outputReference: string; outputHash: string; packageId: string; packageRevision: number;
  context: DelegationContext; rendererIdentity: string; renderSurface: string; renderedAt: string; renderingResult: "rendered" | "rejected" | "failed" | "stale"; rejectionReason?: string;
}
export interface DelegationAck {
  schemaVersion: typeof DELEGATION_SCHEMA_VERSION; requestId: string; correlationId: string; respondingApplication: DelegationApplication;
  executionStatus: "received" | "resolving" | "rendered" | "completed" | "rejected" | "failed"; resolvedReference?: string; destinationInterface: string; contextRevision?: number; timestamp: string; retryEligible: boolean;
}

const APPLICATIONS = new Set<DelegationApplication>(["foundry-class", "foundry-notebook", "foundry"]);
const SAFE = /^[A-Za-z0-9][A-Za-z0-9._:/@#?=+,-]{0,255}$/;
const CAPABILITY = /^[a-z][a-z0-9_.:-]{1,127}$/;
const ALLOWED_CAPABILITIES = new Set(["education.reference.read", "education.generated.write", "education.lesson.render"]);
const STATES: DelegationStatus[] = ["requested", "authorized", "queued", "running", "completed", "failed", "cancelled", "expired"];
const RENDER_STATES: RenderingStatus[] = ["not_requested", "pending", "rendered", "rejected", "stale", "failed"];
const ALLOWED_KEYS = new Set(["schemaVersion", "delegationId", "parentDelegationId", "correlationId", "idempotencyKey", "tenantId", "actorId", "requestingApplication", "sourceAgent", "targetAgent", "requestedCapability", "permissionSnapshot", "packageId", "packageRevision", "context", "inputReferences", "expectedOutputType", "timeoutMs", "cancellationPolicy", "createdAt", "expiresAt", "status", "failureReason", "resultReferences", "executionReceiptId", "renderingStatus", "depth"]);
function stringField(value: unknown, name: string, errors: string[], pattern = SAFE): void { if (typeof value !== "string" || !value || value.length > 256 || !pattern.test(value)) errors.push(`DELEGATION_${name.toUpperCase()}_UNSAFE`); }
function arrayField(value: unknown, name: string, errors: string[], pattern = SAFE): void { if (!Array.isArray(value) || value.length > 32 || value.some((item) => typeof item !== "string" || !pattern.test(item))) errors.push(`DELEGATION_${name.toUpperCase()}_INVALID`); }

export function validateDelegation(request: Partial<DelegationRequest>): string[] {
  const errors: string[] = [];
  if (request && typeof request === "object") for (const key of Object.keys(request)) if (!ALLOWED_KEYS.has(key)) errors.push(`DELEGATION_UNKNOWN_FIELD_${key}`);
  for (const [value, name] of [[request.schemaVersion, "schemaVersion"], [request.delegationId, "delegationId"], [request.correlationId, "correlationId"], [request.idempotencyKey, "idempotencyKey"], [request.tenantId, "tenantId"], [request.actorId, "actorId"], [request.packageId, "packageId"], [request.expectedOutputType, "expectedOutputType"]] as const) stringField(value, name, errors);
  if (request.schemaVersion !== DELEGATION_SCHEMA_VERSION) errors.push("DELEGATION_SCHEMA_VERSION");
  if (!APPLICATIONS.has(request.requestingApplication as DelegationApplication)) errors.push("DELEGATION_REQUESTING_APPLICATION");
  if (!request.sourceAgent || !SAFE.test(request.sourceAgent)) errors.push("DELEGATION_SOURCE_AGENT_UNSAFE"); if (!request.targetAgent || !SAFE.test(request.targetAgent)) errors.push("DELEGATION_TARGET_AGENT_UNSAFE");
  if (!request.requestedCapability || !CAPABILITY.test(request.requestedCapability) || !ALLOWED_CAPABILITIES.has(request.requestedCapability)) errors.push("DELEGATION_CAPABILITY_NOT_ALLOWLISTED");
  if (!Number.isInteger(request.packageRevision) || Number(request.packageRevision) < 1) errors.push("DELEGATION_PACKAGE_REVISION");
  if (!request.context || typeof request.context !== "object") errors.push("DELEGATION_CONTEXT_REQUIRED"); else for (const [value, name] of [[request.context.courseId, "courseId"], [request.context.moduleId, "moduleId"], [request.context.chapterId, "chapterId"], [request.context.lessonId, "lessonId"]] as const) stringField(value, name, errors);
  arrayField(request.inputReferences, "inputReferences", errors); arrayField(request.permissionSnapshot?.capabilities, "permissionSnapshot", errors, CAPABILITY);
  if (request.permissionSnapshot?.source !== "server") errors.push("DELEGATION_PERMISSION_SNAPSHOT_UNTRUSTED");
  if (!Number.isInteger(request.timeoutMs) || Number(request.timeoutMs) < 1 || Number(request.timeoutMs) > DELEGATION_MAX_TTL_MS) errors.push("DELEGATION_TIMEOUT_INVALID");
  if (request.cancellationPolicy !== "propagate" && request.cancellationPolicy !== "isolated") errors.push("DELEGATION_CANCELLATION_POLICY");
  if (request.status !== undefined && !STATES.includes(request.status)) errors.push("DELEGATION_STATUS_INVALID"); if (request.renderingStatus !== undefined && !RENDER_STATES.includes(request.renderingStatus)) errors.push("DELEGATION_RENDERING_STATUS_INVALID");
  if (request.depth !== undefined && (!Number.isInteger(request.depth) || request.depth < 0 || request.depth > MAX_DELEGATION_DEPTH)) errors.push("DELEGATION_DEPTH_EXCEEDED"); return errors;
}
export function validateRenderingConfirmation(value: Partial<RenderingConfirmation>): string[] {
  const errors: string[] = []; for (const [field, name] of [[value.confirmationId, "confirmationId"], [value.delegationId, "delegationId"], [value.outputReference, "outputReference"], [value.outputHash, "outputHash"], [value.packageId, "packageId"], [value.rendererIdentity, "rendererIdentity"], [value.renderSurface, "renderSurface"]] as const) stringField(field, name, errors);
  if (value.schemaVersion !== DELEGATION_SCHEMA_VERSION) errors.push("RENDERING_SCHEMA_VERSION"); if (!value.context || typeof value.context !== "object") errors.push("RENDERING_CONTEXT_REQUIRED"); if (!/^([a-f0-9]{64})$/.test(value.outputHash || "")) errors.push("RENDERING_OUTPUT_HASH_INVALID"); if (value.renderingResult !== "rendered") errors.push("RENDERING_RESULT_NOT_ACCEPTED"); return errors;
}
const ACK_STATUSES = new Set<DelegationAck["executionStatus"]>(["received", "resolving", "rendered", "completed", "rejected", "failed"]);
export function validateDelegationAck(value: Partial<DelegationAck>): string[] {
  const errors: string[] = [];
  if (value.schemaVersion !== DELEGATION_SCHEMA_VERSION) errors.push("ACK_SCHEMA_VERSION");
  stringField(value.requestId, "requestId", errors);
  stringField(value.correlationId, "correlationId", errors);
  if (!APPLICATIONS.has(value.respondingApplication as DelegationApplication)) errors.push("ACK_RESPONDING_APPLICATION");
  if (!value.executionStatus || !ACK_STATUSES.has(value.executionStatus)) errors.push("ACK_EXECUTION_STATUS");
  stringField(value.destinationInterface, "destinationInterface", errors);
  if (typeof value.timestamp !== "string" || Number.isNaN(Date.parse(value.timestamp))) errors.push("ACK_TIMESTAMP");
  if (typeof value.retryEligible !== "boolean") errors.push("ACK_RETRY_ELIGIBLE");
  return errors;
}
export function createDelegation(input: DelegationCreateInput): DelegationRequest {
  const now = new Date(); const sourceApplication = input.requestingApplication || input.sourceApplication || "foundry"; const requestedCapability = input.requestedCapability || input.requiredCapabilities?.[0] || "education.reference.read";
  const request: DelegationRequest = { ...input, schemaVersion: DELEGATION_SCHEMA_VERSION, requestingApplication: sourceApplication, delegationId: input.delegationId || `delegation-${crypto.randomUUID()}`, parentDelegationId: input.parentDelegationId ?? null, requestedCapability, permissionSnapshot: input.permissionSnapshot || { capabilities: input.requiredCapabilities || [requestedCapability], capturedAt: now.toISOString(), source: "server" }, timeoutMs: input.timeoutMs || 30_000, cancellationPolicy: input.cancellationPolicy || "propagate", createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + (input.timeoutMs || 30_000)).toISOString(), status: "requested", resultReferences: [], renderingStatus: "not_requested", depth: input.parentDelegationId ? 1 : 0 };
  const errors = validateDelegation(request); return errors.length ? { ...request, status: "failed", failureReason: errors.join(",") } : request;
}
const transitions: Record<DelegationStatus, DelegationStatus[]> = { requested: ["authorized", "failed", "cancelled", "expired"], authorized: ["queued", "failed", "cancelled", "expired"], queued: ["running", "failed", "cancelled", "expired"], running: ["completed", "failed", "cancelled", "expired"], completed: [], failed: [], cancelled: [], expired: [] };
export function transitionDelegation(request: DelegationRequest, next: DelegationStatus): DelegationRequest { return transitions[request.status]?.includes(next) ? { ...request, status: next } : { ...request, status: "failed", failureReason: `INVALID_TRANSITION:${request.status}->${next}` }; }
export function applyDelegationAck(request: DelegationRequest, ack: DelegationAck): DelegationRequest { if (ack.requestId !== request.delegationId || ack.correlationId !== request.correlationId || ack.schemaVersion !== DELEGATION_SCHEMA_VERSION) return { ...request, status: "failed", failureReason: "ACK_MISMATCH" }; return request; }
