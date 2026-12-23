/**
 * Foundry Education Server — Administration Portal API Routes
 * Implements authoritative institution-scoped admin dashboard, user management,
 * audit logs, diagnostics, and database backup/recovery operations.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { config } from "../config/index.js";
import { db } from "../database/index.js";
import { diagnosticsService } from "../services/diagnostics.service.js";
import { databaseMaintenanceService } from "../services/database_maintenance.service.js";
import { auditService } from "../services/audit.service.js";
import { resetDemoDatabase } from "../database/seed/reset_demo.js";

const router = Router();

// Read-only diagnostics allowed for institution_admin and system_auditor
router.get(
  "/admin/diagnostics",
  requireAuth,
  requireRole(["institution_admin", "system_auditor"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const diagnostics = await diagnosticsService.getAdminDiagnostics(req.user!.organizationId);
      res.status(200).json({ ok: true, diagnostics });
    } catch (err) {
      next(err);
    }
  }
);

// Enforce institution_admin role on all remaining /admin/* routes
router.use("/admin", requireAuth, requireRole(["institution_admin"]));

router.get("/admin/dashboard", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;

    const org = await db.queryOne<{ id: string; name: string }>(
      "SELECT id, name FROM organizations WHERE id = ?;",
      [orgId]
    );

    const studentsCount = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM student_profiles WHERE organization_id = ?;",
      [orgId]
    );

    const educatorsCount = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM educator_profiles WHERE organization_id = ?;",
      [orgId]
    );

    const adminsCount = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM administrator_profiles WHERE organization_id = ?;",
      [orgId]
    );

    const campusesCount = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM campuses WHERE organization_id = ? AND status != 'archived';",
      [orgId]
    );

    const departmentsCount = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM departments WHERE organization_id = ? AND status != 'archived';",
      [orgId]
    );

    const activeAccounts = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM users WHERE organization_id = ? AND status = 'active';",
      [orgId]
    );

    const suspendedAccounts = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM users WHERE organization_id = ? AND status = 'suspended';",
      [orgId]
    );

    const pendingInvitations = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM account_invitations WHERE organization_id = ? AND is_used = 0;",
      [orgId]
    );

    const recentActivity = await db.query<any>(
      `SELECT id, action, resource, status, timestamp
       FROM audit_logs WHERE organization_id = ?
       ORDER BY timestamp DESC LIMIT 10;`,
      [orgId]
    );

    res.status(200).json({
      ok: true,
      institution: {
        id: org?.id || orgId,
        name: org?.name || "Institution",
      },
      statistics: {
        students: studentsCount?.count || 0,
        educators: educatorsCount?.count || 0,
        administrators: adminsCount?.count || 0,
        campuses: campusesCount?.count || 0,
        departments: departmentsCount?.count || 0,
        activeAccounts: activeAccounts?.count || 0,
        pendingInvitations: pendingInvitations?.count || 0,
        suspendedAccounts: suspendedAccounts?.count || 0,
      },
      recentActivity,
      systemStatus: {
        database: "connected",
        driver: config.database.driver,
        version: config.version,
        encryption: "PBKDF2-SHA512 + JWT HS256",
        timestamp: Date.now(),
      },
    });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/users", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const rawLimit = Number(req.query.limit);
    const rawOffset = Number(req.query.offset);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 50;
    const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;

    const users = await db.query<any>(
      `SELECT id, email, first_name as firstName, last_name as lastName,
              display_name as displayName, status, created_at as createdAt, last_login_at as lastLoginAt
       FROM users WHERE organization_id = ?
       ORDER BY created_at DESC LIMIT ? OFFSET ?;`,
      [orgId, limit, offset]
    );

    res.status(200).json({ ok: true, users, count: users.length });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/users/:id", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const user = await db.queryOne<any>(
      `SELECT id, email, first_name as firstName, last_name as lastName,
              display_name as displayName, status, created_at as createdAt, last_login_at as lastLoginAt
       FROM users WHERE id = ? AND organization_id = ?;`,
      [req.params.id, orgId]
    );

    if (!user) {
      return res.status(404).json({ ok: false, error: "User not found." });
    }

    res.status(200).json({ ok: true, user });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/audit-logs", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 100;

    const logs = await db.query<any>(
      `SELECT id, user_id as userId, actor_role as actorRole, action, resource,
              resource_id as resourceId, status, ip_address as ipAddress, details_json as detailsJson, timestamp
       FROM audit_logs WHERE organization_id = ? OR organization_id IS NULL
       ORDER BY timestamp DESC LIMIT ?;`,
      [orgId, limit]
    );

    res.status(200).json({ ok: true, logs });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/activity", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const activity = await db.query<any>(
      `SELECT * FROM audit_logs WHERE organization_id = ? ORDER BY timestamp DESC LIMIT 25;`,
      [orgId]
    );
    res.status(200).json({ ok: true, activity });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/statistics", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const stats = await db.queryOne<any>(
      `SELECT
         (SELECT COUNT(*) FROM student_profiles WHERE organization_id = ?) as students,
         (SELECT COUNT(*) FROM educator_profiles WHERE organization_id = ?) as educators,
         (SELECT COUNT(*) FROM administrator_profiles WHERE organization_id = ?) as administrators,
         (SELECT COUNT(*) FROM campuses WHERE organization_id = ?) as campuses,
         (SELECT COUNT(*) FROM departments WHERE organization_id = ?) as departments;`,
      [orgId, orgId, orgId, orgId, orgId]
    );
    res.status(200).json({ ok: true, statistics: stats });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/system-health", async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const summary = await diagnosticsService.getServerStatusSummary();
    res.status(summary.dbConnected ? 200 : 503).json({
      ok: summary.dbConnected,
      status: summary.status,
      database: summary.dbConnected ? "connected" : "disconnected",
      version: config.version,
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage(),
      timestamp: Date.now(),
    });
  } catch (err: any) {
    next(err);
  }
});

router.post("/admin/database/integrity-check", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await databaseMaintenanceService.checkIntegrity();
    await auditService.logEvent({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "database.integrity_check",
      resource: "database",
      status: result.ok ? "success" : "error",
      ipAddress: req.ip,
      details: { tableCount: result.tableCount, databaseSizeBytes: result.databaseSizeBytes },
    });
    res.status(200).json({ ok: result.ok, integrity: result });
  } catch (err) {
    next(err);
  }
});

router.post("/admin/database/optimize", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await databaseMaintenanceService.runIndexMaintenance();
    await auditService.logEvent({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "database.optimize",
      resource: "database",
      status: "success",
      ipAddress: req.ip,
      details: result,
    });
    res.status(200).json({ ok: true, optimization: result });
  } catch (err) {
    next(err);
  }
});

router.get("/admin/database/capacity", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const capacity = await databaseMaintenanceService.getCapacityAndArchivePolicy(req.user!.organizationId);
    res.status(200).json({ ok: true, capacity });
  } catch (err) {
    next(err);
  }
});

router.get("/admin/database/backups", async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const backups = databaseMaintenanceService.listBackups();
    res.status(200).json({ ok: true, backups });
  } catch (err) {
    next(err);
  }
});

router.post("/admin/database/backups", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const label = typeof req.body?.label === "string" ? req.body.label : "admin_manual";
    const manifest = await databaseMaintenanceService.createBackup(label);
    await auditService.logEvent({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "database.backup_create",
      resource: "backups",
      resourceId: manifest.backupId,
      status: "success",
      ipAddress: req.ip,
      details: { databaseSizeBytes: manifest.databaseSizeBytes, uploadCount: manifest.uploadFiles.length },
    });
    res.status(201).json({ ok: true, backup: manifest });
  } catch (err) {
    next(err);
  }
});

router.post("/admin/database/backups/:id/verify", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const verification = databaseMaintenanceService.verifyBackup(req.params.id);
    res.status(200).json({ ok: verification.ok, verification });
  } catch (err: any) {
    if (err.message.includes("not found") || err.message.includes("Invalid backup")) {
      return res.status(404).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/admin/database/backups/:id/verify-restore", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const restoreReport = databaseMaintenanceService.testIsolatedRestore(req.params.id);
    await auditService.logEvent({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "database.backup_restore_verify",
      resource: "backups",
      resourceId: req.params.id,
      status: restoreReport.ok ? "success" : "error",
      ipAddress: req.ip,
    });
    res.status(200).json({ ok: restoreReport.ok, restoreReport });
  } catch (err: any) {
    if (err.message.includes("not found") || err.message.includes("Invalid backup")) {
      return res.status(404).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/admin/demo/reset", async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!config.demo.allowResetEndpoint || config.env === "production") {
      return res.status(403).json({
        ok: false,
        error: "Demo dataset reset is disabled in production mode.",
      });
    }
    const summary = await resetDemoDatabase();
    res.status(200).json({ ok: true, reset: summary });
  } catch (err) {
    next(err);
  }
});

export default router;
