/**
 * Foundry Education Server — System Intelligence, Diagnostics & Handshake Service (ES-F03, ES-F09)
 * Provides accurate readiness/status classification, application connection handshakes,
 * authorized system diagnostics, and in-memory HTTP telemetry.
 */
import fs from "node:fs";
import os from "node:os";
import { config, validateSecurityConfiguration } from "../config/index.js";
import { db } from "../database/index.js";
import { databaseMaintenanceService } from "./database_maintenance.service.js";
import { resourceService } from "./resource.service.js";
import { syncService } from "./sync.service.js";
import { getRateLimitStats } from "../security/rate_limiter.js";
import { AuthenticatedUser } from "../middleware/auth.js";

export type SystemHealthStatus =
  | "healthy"
  | "degraded"
  | "unavailable"
  | "configuration_required"
  | "maintenance"
  | "unknown";

const KNOWN_FOUNDRY_APPS = new Set([
  "foundry-school-platform",
  "foundry-administration-portal",
  "foundry-educator-portal",
]);

class DiagnosticsService {
  private readonly startedAt = Date.now();
  private totalRequests = 0;
  private status4xx = 0;
  private status5xx = 0;
  private recentLatenciesMs: number[] = [];

  public recordHttpTelemetry(statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    if (statusCode >= 400 && statusCode < 500) this.status4xx += 1;
    if (statusCode >= 500) this.status5xx += 1;
    this.recentLatenciesMs.push(durationMs);
    if (this.recentLatenciesMs.length > 500) {
      this.recentLatenciesMs.shift();
    }
  }

  public getTrafficStats() {
    const sorted = [...this.recentLatenciesMs].sort((a, b) => a - b);
    const count = sorted.length;
    const avgMs = count > 0 ? Number((sorted.reduce((a, b) => a + b, 0) / count).toFixed(2)) : 0;
    const p95Ms = count > 0 ? sorted[Math.min(count - 1, Math.floor(count * 0.95))] : 0;
    return {
      totalRequests: this.totalRequests,
      clientErrors4xx: this.status4xx,
      serverErrors5xx: this.status5xx,
      sampleSize: count,
      averageLatencyMs: avgMs,
      p95LatencyMs: p95Ms,
      rateLimitBlockedRequests: getRateLimitStats().blockedRequests,
    };
  }

  public getCapabilitiesList() {
    return {
      authentication: ["password_pbkdf2", "bearer_jwt", "token_rotation", "session_revocation"],
      authorization: ["rbac", "institution_isolation", "section_assignment_scope", "student_self_scope"],
      multiTenant: true,
      auditLogging: true,
      rateLimiting: true,
      storageDrivers: ["sqlite_wal"],
      plannedStorageDrivers: ["postgres_pool"],
      academicScopes: [
        "profile",
        "courses",
        "sections",
        "educators",
        "grades",
        "assignments",
        "submissions",
        "attendance",
        "feedback",
        "materials",
        "media",
        "calendar",
        "announcements",
        "messaging",
        "discussions",
        "notifications",
        "support",
        "sync",
      ],
      syncScopes: [
        "institution_profile",
        "academic_term",
        "course",
        "class_section",
        "enrollment",
        "class_schedule",
        "assignment",
        "submission",
        "grade",
        "academic_feedback",
        "attendance",
        "learning_resource",
        "educational_media",
        "announcement",
        "calendar_event",
      ],
      externalIntegrations: {
        emailDelivery: "not_configured",
        pushNotifications: "not_configured",
        desktopNotifications: "not_configured",
        externalCalendarSync: "adapter_ready",
        externalMediaStreaming: "adapter_ready",
        malwareScanning: "not_configured",
      },
    };
  }

  public async checkDatabaseReadiness(): Promise<{
    connected: boolean;
    migrationCount: number;
    latestMigration: string | null;
    uploadsWritable: boolean;
  }> {
    let connected = false;
    let migrationCount = 0;
    let latestMigration: string | null = null;
    try {
      await db.query("SELECT 1;");
      connected = true;
      const migs = await db.query<{ id: string }>("SELECT id FROM schema_migrations ORDER BY id ASC;");
      migrationCount = migs.length;
      latestMigration = migs.length > 0 ? migs[migs.length - 1].id : null;
    } catch {
      connected = false;
    }

    let uploadsWritable = false;
    try {
      const dir = resourceService.getUploadBaseDir();
      fs.accessSync(dir, fs.constants.W_OK);
      uploadsWritable = true;
    } catch {
      uploadsWritable = false;
    }

    return { connected, migrationCount, latestMigration, uploadsWritable };
  }

  public async getServerStatusSummary(): Promise<{
    status: SystemHealthStatus;
    dbConnected: boolean;
    migrationCount: number;
    latestMigration: string | null;
    uploadsWritable: boolean;
    configValidation: ReturnType<typeof validateSecurityConfiguration>;
    defaultInstitutionName: string;
    defaultInstitutionId: string | null;
  }> {
    const dbCheck = await this.checkDatabaseReadiness();
    const configValidation = validateSecurityConfiguration();

    let defaultInstitutionName = "State University of Technology";
    let defaultInstitutionId: string | null = null;
    if (dbCheck.connected) {
      const org = await db
        .queryOne<{ id: string; name: string }>("SELECT id, name FROM organizations ORDER BY created_at ASC LIMIT 1;")
        .catch(() => null);
      if (org) {
        defaultInstitutionId = org.id;
        defaultInstitutionName = org.name;
      }
    }

    let status: SystemHealthStatus = "healthy";
    if (!dbCheck.connected) {
      status = "unavailable";
    } else if (!configValidation.valid) {
      status = "configuration_required";
    } else if (config.maintenanceMode) {
      status = "maintenance";
    } else if (!dbCheck.uploadsWritable || dbCheck.migrationCount === 0 || configValidation.warnings.length > 0) {
      status = configValidation.warnings.length > 0 && config.env === "production" ? "configuration_required" : (!dbCheck.uploadsWritable || dbCheck.migrationCount === 0 ? "degraded" : "healthy");
    }

    return {
      status,
      dbConnected: dbCheck.connected,
      migrationCount: dbCheck.migrationCount,
      latestMigration: dbCheck.latestMigration,
      uploadsWritable: dbCheck.uploadsWritable,
      configValidation,
      defaultInstitutionName,
      defaultInstitutionId,
    };
  }

  public async getHandshakePayload(params: {
    requestedAppId?: string;
    user?: AuthenticatedUser;
  }) {
    const statusSummary = await this.getServerStatusSummary();
    const capabilities = this.getCapabilitiesList();
    const normalizedAppId =
      params.requestedAppId && KNOWN_FOUNDRY_APPS.has(params.requestedAppId)
        ? params.requestedAppId
        : params.requestedAppId || "unspecified-client";

    let institutionSummary: Record<string, any> | null = null;
    if (statusSummary.dbConnected) {
      const orgQuery = params.user
        ? await db.queryOne<any>(
            "SELECT id, name, code, domain, status, timezone FROM organizations WHERE id = ?;",
            [params.user.organizationId]
          )
        : await db.queryOne<any>(
            "SELECT id, name, code, domain, status, timezone FROM organizations ORDER BY created_at ASC LIMIT 1;"
          );
      if (orgQuery) {
        institutionSummary = orgQuery;
      }
    }

    let authenticatedContext: Record<string, any> | null = null;
    if (params.user && statusSummary.dbConnected) {
      const perms = await db.query<{ name: string }>(
        `SELECT DISTINCT p.name
         FROM permissions p
         INNER JOIN role_permissions rp ON rp.permission_id = p.id
         INNER JOIN user_roles ur ON ur.role_id = rp.role_id
         WHERE ur.user_id = ?
         ORDER BY p.name ASC;`,
        [params.user.id]
      );
      authenticatedContext = {
        authenticated: true,
        userId: params.user.id,
        email: params.user.email,
        displayName: params.user.displayName,
        role: params.user.role,
        organizationId: params.user.organizationId,
        effectivePermissions: perms.map((p) => p.name),
      };
    }

    return {
      server: {
        identity: "foundry-education-server",
        name: "Foundry Education Server",
        version: config.version,
        apiVersion: config.apiVersion,
        openApiVersion: config.openApiVersion,
        protocolVersion: config.protocolVersion,
        environment: config.env,
        mode: config.mode,
      },
      clientApplication: {
        declaredAppId: normalizedAppId,
        recognizedFoundryClient: KNOWN_FOUNDRY_APPS.has(normalizedAppId),
        note: "Client identifier is informational only; authorization is always enforced server-side.",
      },
      status: statusSummary.status,
      maintenance: {
        active: config.maintenanceMode,
        reason: config.maintenanceReason,
      },
      auth: {
        required: true,
        authenticated: Boolean(authenticatedContext),
        methods: capabilities.authentication,
        accessTokenExpiresInSeconds: config.jwt.expiresInSeconds,
        refreshTokenExpiresInSeconds: config.jwt.refreshExpiresInSeconds,
      },
      capabilities: {
        ...capabilities,
        syncAvailable: statusSummary.dbConnected,
      },
      uploadRestrictions: resourceService.getUploadLimits(),
      institution: institutionSummary,
      session: authenticatedContext,
      timestamp: Date.now(),
    };
  }

  public async getAdminDiagnostics(organizationId: string) {
    const summary = await this.getServerStatusSummary();
    const capacity = await databaseMaintenanceService.getCapacityAndArchivePolicy(organizationId);
    const integrity = await databaseMaintenanceService.checkIntegrity();
    const syncDiagnostics = await syncService.getDiagnostics(organizationId);
    const backups = databaseMaintenanceService.listBackups();

    const activeSessions = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM sessions WHERE organization_id = ? AND is_revoked = 0 AND expires_at > ?;`,
      [organizationId, Date.now()]
    );
    const totalSessions = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM sessions WHERE organization_id = ? AND is_revoked = 0;`,
      [organizationId]
    );

    const notifStats = await db.query<{ channel: string; status: string; count: number }>(
      `SELECT channel, status, COUNT(*) as count
       FROM notification_delivery_attempts
       WHERE organization_id = ?
       GROUP BY channel, status;`,
      [organizationId]
    );

    return {
      status: summary.status,
      server: {
        version: config.version,
        apiVersion: config.apiVersion,
        environment: config.env,
        mode: config.mode,
        uptimeSeconds: Math.round(process.uptime()),
        startedAt: this.startedAt,
        nodeVersion: process.version,
        maintenanceMode: config.maintenanceMode,
      },
      configuration: {
        valid: summary.configValidation.valid,
        warnings: summary.configValidation.warnings,
        criticalIssues: summary.configValidation.criticalIssues,
        jwtKeyRotationConfigured: Boolean(config.jwt.previousSecret),
        demoAutoSeed: config.demo.autoSeed,
      },
      database: {
        driver: config.database.driver,
        connected: summary.dbConnected,
        integrityOk: integrity.ok,
        migrationCount: summary.migrationCount,
        latestMigration: summary.latestMigration,
        databaseSizeBytes: capacity.databaseSizeBytes,
        walSizeBytes: capacity.walSizeBytes,
        tableCount: integrity.tableCount,
        keyTableCounts: capacity.keyTableCounts,
      },
      storage: {
        uploadsDirectory: capacity.uploadsDirectory,
        uploadsWritable: summary.uploadsWritable,
        uploadsFileCount: capacity.uploadsFileCount,
        uploadsSizeBytes: capacity.uploadsSizeBytes,
        malwareScanning: "not_configured",
      },
      backups: {
        count: backups.length,
        latestBackup: backups[0] || null,
        totalBytes: capacity.backupsTotalBytes,
      },
      sessions: {
        activeNonExpired: activeSessions?.count || 0,
        activeSessionsTotal: totalSessions?.count || 0,
      },
      synchronization: {
        status: summary.dbConnected ? "healthy" : "unavailable",
        ...syncDiagnostics,
      },
      notifications: {
        inAppDelivery: "operational",
        externalChannels: {
          email: "not_configured",
          push: "not_configured",
          desktop: "not_configured",
        },
        deliveryBreakdown: notifStats,
      },
      traffic: this.getTrafficStats(),
      resources: {
        memoryUsage: process.memoryUsage(),
        cpuUsage: process.cpuUsage(),
        loadAverage: os.loadavg(),
      },
      timestamp: Date.now(),
    };
  }
}

export const diagnosticsService = new DiagnosticsService();
