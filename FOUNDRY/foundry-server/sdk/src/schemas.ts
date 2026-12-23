/**
 * Foundry Shared SDK — Runtime Schema Validators
 * Defensive validation helpers to ensure server responses match expected portal contracts.
 */
import { FoundryValidationError } from "./errors.js";
import type {
  AssignmentSummary,
  FoundryUser,
  GradeEntrySummary,
  HandshakeResponse,
  InstitutionSummary,
  LoginResponse,
  SyncPullResponse,
} from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertNonEmptyString(obj: Record<string, unknown>, key: string, issues: string[], ctx: string): void {
  if (typeof obj[key] !== "string" || obj[key].length === 0) {
    issues.push(`${ctx}.${key} must be a non-empty string`);
  }
}

export function validateUserPayload(data: unknown, ctx = "user"): FoundryUser {
  const issues: string[] = [];
  if (!isRecord(data)) {
    throw new FoundryValidationError(`Invalid ${ctx} object`, [`${ctx} must be an object`]);
  }
  assertNonEmptyString(data, "id", issues, ctx);
  assertNonEmptyString(data, "email", issues, ctx);
  assertNonEmptyString(data, "role", issues, ctx);
  assertNonEmptyString(data, "organizationId", issues, ctx);
  if (issues.length > 0) {
    throw new FoundryValidationError(`Invalid ${ctx} payload`, issues);
  }
  return data as unknown as FoundryUser;
}

export function validateLoginResponse(data: unknown): LoginResponse {
  const issues: string[] = [];
  if (!isRecord(data) || data.ok !== true) {
    throw new FoundryValidationError("Invalid login response", ["login.ok must be true"]);
  }
  assertNonEmptyString(data, "accessToken", issues, "login");
  assertNonEmptyString(data, "refreshToken", issues, "login");
  validateUserPayload(data.user, "login.user");
  if (issues.length > 0) {
    throw new FoundryValidationError("Invalid login response", issues);
  }
  return data as unknown as LoginResponse;
}

export function validateInstitutionPayload(data: unknown, ctx = "institution"): InstitutionSummary {
  const issues: string[] = [];
  if (!isRecord(data)) {
    throw new FoundryValidationError(`Invalid ${ctx} object`, [`${ctx} must be an object`]);
  }
  assertNonEmptyString(data, "id", issues, ctx);
  assertNonEmptyString(data, "name", issues, ctx);
  assertNonEmptyString(data, "code", issues, ctx);
  if (issues.length > 0) {
    throw new FoundryValidationError(`Invalid ${ctx} payload`, issues);
  }
  return data as unknown as InstitutionSummary;
}

export function validateHandshakeResponse(data: unknown): HandshakeResponse {
  const issues: string[] = [];
  if (!isRecord(data) || !isRecord(data.handshake)) {
    throw new FoundryValidationError("Invalid handshake response", ["handshake envelope missing"]);
  }
  const hs = data.handshake;
  if (!isRecord(hs.server)) {
    issues.push("handshake.server must be an object");
  } else {
    assertNonEmptyString(hs.server, "name", issues, "handshake.server");
    assertNonEmptyString(hs.server, "version", issues, "handshake.server");
    assertNonEmptyString(hs.server, "apiVersion", issues, "handshake.server");
  }
  assertNonEmptyString(hs, "status", issues, "handshake");
  if (!isRecord(hs.auth) || typeof hs.auth.authenticated !== "boolean") {
    issues.push("handshake.auth.authenticated must be boolean");
  }
  if (!isRecord(hs.capabilities)) {
    issues.push("handshake.capabilities must be an object");
  }
  if (issues.length > 0) {
    throw new FoundryValidationError("Invalid handshake response", issues);
  }
  return data as unknown as HandshakeResponse;
}

export function validateAssignmentPayload(data: unknown, ctx = "assignment"): AssignmentSummary {
  const issues: string[] = [];
  if (!isRecord(data)) {
    throw new FoundryValidationError(`Invalid ${ctx}`, [`${ctx} must be an object`]);
  }
  assertNonEmptyString(data, "id", issues, ctx);
  assertNonEmptyString(data, "sectionId", issues, ctx);
  assertNonEmptyString(data, "title", issues, ctx);
  if (typeof data.maxPoints !== "number") {
    issues.push(`${ctx}.maxPoints must be a number`);
  }
  if (issues.length > 0) {
    throw new FoundryValidationError(`Invalid ${ctx}`, issues);
  }
  return data as unknown as AssignmentSummary;
}

export function validateGradeEntryPayload(data: unknown, ctx = "grade"): GradeEntrySummary {
  const issues: string[] = [];
  if (!isRecord(data)) {
    throw new FoundryValidationError(`Invalid ${ctx}`, [`${ctx} must be an object`]);
  }
  assertNonEmptyString(data, "id", issues, ctx);
  assertNonEmptyString(data, "sectionId", issues, ctx);
  assertNonEmptyString(data, "studentId", issues, ctx);
  if (issues.length > 0) {
    throw new FoundryValidationError(`Invalid ${ctx}`, issues);
  }
  return data as unknown as GradeEntrySummary;
}

export function validateSyncPullResponse(data: unknown): SyncPullResponse {
  const issues: string[] = [];
  if (!isRecord(data) || data.ok !== true || !isRecord(data.sync)) {
    throw new FoundryValidationError("Invalid sync pull response", ["sync envelope missing or ok !== true"]);
  }
  const sync = data.sync;
  if (typeof sync.nextCursor !== "number") issues.push("sync.nextCursor must be a number");
  if (typeof sync.hasMore !== "boolean") issues.push("sync.hasMore must be boolean");
  if (!Array.isArray(sync.events)) issues.push("sync.events must be an array");
  if (!Array.isArray(sync.revokedSections)) issues.push("sync.revokedSections must be an array");
  if (issues.length > 0) {
    throw new FoundryValidationError("Invalid sync pull response", issues);
  }
  return data as unknown as SyncPullResponse;
}
