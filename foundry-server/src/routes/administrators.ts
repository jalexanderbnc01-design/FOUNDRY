/**
 * Foundry Education Server — Administrator Routes
 * Enforces institution scoping, admin role authorization, and permission inspection.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { administratorService } from "../services/administrator.service.js";

const router = Router();

router.get(
  "/administrators",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const administrators = await administratorService.listAdministrators(orgId);
      res.status(200).json({ ok: true, administrators });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get(
  "/administrators/me",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const profile = await administratorService.getAdministratorByUserId(req.user!.id);
      if (!profile) {
        return res.status(404).json({ ok: false, error: "Administrator profile not found." });
      }
      res.status(200).json({ ok: true, administrator: profile });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get(
  "/administrators/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const profile = await administratorService.getAdministratorById(orgId, req.params.id);
      if (!profile) {
        return res.status(404).json({ ok: false, error: "Administrator profile not found." });
      }
      res.status(200).json({ ok: true, administrator: profile });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get(
  "/administrators/:id/permissions",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const profile = await administratorService.getAdministratorById(orgId, req.params.id);
      if (!profile) {
        return res.status(404).json({ ok: false, error: "Administrator profile not found." });
      }

      const permissions = await administratorService.listPermissionsForAdmin(profile.userId);
      res.status(200).json({ ok: true, userId: profile.userId, permissions });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
