/**
 * Foundry Education Server — Academic Synchronization Routes (ES-E10)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { syncService } from "../services/sync.service.js";

const router = Router();

async function handleSyncPull(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const clientDeviceId = (typeof req.query.deviceId === "string" && req.query.deviceId) || "foundry-client-default";
    const rawCursor = req.query.sinceCursor ?? req.query.since;
    const sinceCursor = rawCursor !== undefined ? Number(rawCursor) : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
    const entityTypes =
      typeof req.query.entityTypes === "string" && req.query.entityTypes.trim()
        ? req.query.entityTypes.split(",").map((s) => s.trim())
        : undefined;

    const result = await syncService.pullIncrementalSync({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      role: req.user!.role,
      clientDeviceId,
      sinceCursor: Number.isFinite(sinceCursor) ? sinceCursor : undefined,
      limit: Number.isFinite(limit) ? limit : 50,
      entityTypes,
    });

    res.status(200).json({ ok: true, sync: result, syncTimestamp: result.syncedAt, hasMore: result.hasMore });
  } catch (err) {
    next(err);
  }
}

router.get("/sync", requireAuth, handleSyncPull);
router.get("/sync/delta", requireAuth, handleSyncPull);

router.post("/sync/ack", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { deviceId, cursor } = req.body;
    if (cursor === undefined || typeof cursor !== "number") {
      return res.status(400).json({ ok: false, error: "Numeric cursor is required." });
    }

    await syncService.upsertCursor(
      req.user!.organizationId,
      req.user!.id,
      deviceId || "foundry-client-default",
      cursor,
      Date.now(),
      req.body.status || "healthy"
    );

    res.status(200).json({ ok: true, acknowledgedCursor: cursor });
  } catch (err) {
    next(err);
  }
});

router.post("/sync/workspace-push", requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  // Enforce FOUNDRY_APP_DNA Rule #1: Local personal workspace records must never be pushed automatically into official records
  res.status(403).json({
    ok: false,
    error: "Personal Foundry workspace data cannot be synchronized into authoritative institutional records.",
  });
});

router.get("/sync/diagnostics", requireAuth, requireRole(["institution_admin", "system_auditor"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const diagnostics = await syncService.getDiagnostics(req.user!.organizationId);
    res.status(200).json({ ok: true, diagnostics });
  } catch (err) {
    next(err);
  }
});

export default router;
