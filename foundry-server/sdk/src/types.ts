/**
 * Foundry Shared SDK — Shared Domain & Protocol Types
 */

export type FoundryApplicationId =
  | "foundry-school-platform"
  | "foundry-administration-portal"
  | "foundry-educator-portal";

export type FoundryServerHealthStatus =
  | "healthy"
  | "degraded"
  | "unavailable"
  | "configuration_required"
  | "maintenance"
  | "unknown";

export type FoundryUserRole =
  | "student"
  | "educator"
  | "institution_admin"
  | "system_auditor";

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
}

export interface FoundryUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  role: FoundryUserRole;
  organizationId: string;
  institutionName?: string;
  status?: string;
}

export interface LoginResponse {
  ok: boolean;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: FoundryUser;
}

export interface InstitutionSummary {
  id: string;
  name: string;
  code: string;
  institutionType?: string;
  country?: string;
  timezone?: string;
  preferredLanguage?: string;
  status: string;
}

export interface CapabilityDescriptor {
  key: string;
  category: string;
  status: "operational" | "partial" | "configuration_required" | "not_configured" | "planned";
  description: string;
}

export interface HandshakePayload {
  server: {
    identity: string;
    name: string;
    version: string;
    apiVersion: string;
    openApiVersion: string;
    protocolVersion: string;
    environment: string;
    mode: string;
  };
  clientApplication: {
    declaredAppId: string;
    recognizedFoundryClient: boolean;
    note: string;
  };
  status: FoundryServerHealthStatus;
  maintenance: {
    active: boolean;
    reason?: string | null;
  };
  auth: {
    required: boolean;
    authenticated: boolean;
    methods: string[];
    accessTokenExpiresInSeconds: number;
    refreshTokenExpiresInSeconds: number;
  };
  capabilities: {
    authentication: string[];
    authorization: string[];
    multiTenant: boolean;
    auditLogging: boolean;
    rateLimiting: boolean;
    storageDrivers: string[];
    plannedStorageDrivers: string[];
    academicScopes: string[];
    syncScopes: string[];
    externalIntegrations: Record<string, string>;
    syncAvailable: boolean;
  };
  uploadRestrictions: Record<string, unknown>;
  institution: InstitutionSummary | null;
  session: {
    authenticated: boolean;
    userId: string;
    email: string;
    displayName: string;
    role: FoundryUserRole;
    organizationId: string;
    effectivePermissions: string[];
  } | null;
  timestamp: number;
}

export interface HandshakeResponse {
  ok: boolean;
  handshake: HandshakePayload;
}

export interface AssignmentSummary {
  id: string;
  organizationId: string;
  sectionId: string;
  courseId?: string;
  title: string;
  assignmentType?: string;
  dueDate: string;
  maxPoints: number;
  status: string;
}

export interface GradeEntrySummary {
  id: string;
  organizationId: string;
  sectionId: string;
  studentId: string;
  assignmentId?: string | null;
  pointsEarned?: number | null;
  maxPoints?: number | null;
  isPublished: number;
  status: string;
}

export interface SyncEventRecord {
  seq: number;
  id: string;
  organizationId: string;
  entityType: string;
  entityId: string;
  action: "upsert" | "delete" | "revoke";
  version: number;
  payloadJson?: string | null;
  accessScope: string;
  scopeId?: string | null;
  recordedAt: number;
}

export interface SyncPullPayload {
  cursor: number;
  nextCursor: number;
  hasMore: boolean;
  syncedAt: number;
  retryable: boolean;
  revokedSections: string[];
  events: SyncEventRecord[];
}

export interface SyncPullResponse {
  ok: boolean;
  sync: SyncPullPayload;
}

export interface PaginationQuery {
  limit?: number;
  offset?: number;
  search?: string;
  status?: string;
  [key: string]: string | number | boolean | undefined;
}

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
  skipAuthRefresh?: boolean;
  query?: PaginationQuery;
}

export interface FoundryClientConfig {
  baseUrl: string;
  appId?: FoundryApplicationId;
  timeoutMs?: number;
  accessToken?: string;
  refreshToken?: string;
  defaultHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
  onTokensUpdated?: (tokens: AuthTokens) => void;
  onAuthExpired?: () => void;
}
