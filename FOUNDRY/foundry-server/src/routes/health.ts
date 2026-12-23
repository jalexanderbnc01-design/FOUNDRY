/**
 * Foundry Education Server — Health & Readiness Endpoints
 * Handshake, health status verification, and readiness probes for orchestrators and Foundry clients.
 */
import { Router, Request, Response } from "express";
import { config } from "../config/index.js";
import { diagnosticsService } from "../services/diagnostics.service.js";

const router = Router();

router.get("/health", async (_req: Request, res: Response) => {
  const summary = await diagnosticsService.getServerStatusSummary();
  const statusCode = summary.dbConnected ? 200 : 503;

  res.status(statusCode).json({
    ok: summary.dbConnected && summary.status !== "unavailable",
    status: summary.status,
    version: config.version,
    apiVersion: config.apiVersion,
    institution: summary.defaultInstitutionName,
    institutionId: summary.defaultInstitutionId,
    timestamp: Date.now(),
    environment: config.env,
    mode: config.mode,
    database: summary.dbConnected ? "connected" : "disconnected",
    maintenance: config.maintenanceMode,
  });
});

router.get("/ready", async (_req: Request, res: Response) => {
  const summary = await diagnosticsService.getServerStatusSummary();
  const ready =
    summary.dbConnected &&
    summary.migrationCount > 0 &&
    summary.uploadsWritable &&
    summary.configValidation.valid &&
    !config.maintenanceMode;

  res.status(ready ? 200 : 503).json({
    ok: ready,
    ready,
    status: summary.status,
    checks: {
      databaseConnected: summary.dbConnected,
      migrationsApplied: summary.migrationCount,
      latestMigration: summary.latestMigration,
      uploadsStorageWritable: summary.uploadsWritable,
      configurationValid: summary.configValidation.valid,
      maintenanceMode: config.maintenanceMode,
    },
    warnings: summary.configValidation.warnings,
    criticalIssues: summary.configValidation.criticalIssues,
    timestamp: Date.now(),
  });
});

export default router;
