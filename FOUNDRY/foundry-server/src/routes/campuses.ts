/**
 * Foundry Education Server — Campus Management Routes
 * Enforces institution scoping and CRUD operations for campuses.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { campusService } from "../services/campus.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

router.get("/campuses", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const campuses = await campusService.listCampuses(orgId);
    res.status(200).json({ ok: true, campuses });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/campuses",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { name, code, type, address, timezone, contact } = req.body;

      if (!name || !code) {
        return res.status(400).json({ ok: false, error: "Campus name and code are required." });
      }

      const campus = await campusService.createCampus({
        organizationId: orgId,
        name,
        code,
        type,
        address,
        timezone,
        contact,
      });

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "campus.create",
        resource: "campuses",
        resourceId: campus.id,
        status: "success",
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });

      res.status(201).json({ ok: true, campus });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/campuses/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const campus = await campusService.getCampusById(orgId, req.params.id);

    if (!campus) {
      return res.status(404).json({ ok: false, error: "Campus not found." });
    }

    res.status(200).json({ ok: true, campus });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/campuses/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const campus = await campusService.updateCampus(orgId, req.params.id, req.body);

      if (!campus) {
        return res.status(404).json({ ok: false, error: "Campus not found." });
      }

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "campus.update",
        resource: "campuses",
        resourceId: campus.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(200).json({ ok: true, campus });
    } catch (err: any) {
      next(err);
    }
  }
);

router.post(
  "/campuses/:id/archive",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await campusService.archiveCampus(orgId, req.params.id);

      if (!success) {
        return res.status(404).json({ ok: false, error: "Campus not found." });
      }

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "campus.archive",
        resource: "campuses",
        resourceId: req.params.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(200).json({ ok: true, message: "Campus successfully archived." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
