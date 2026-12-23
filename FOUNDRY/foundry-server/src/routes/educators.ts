/**
 * Foundry Education Server — Educator Routes
 * Implements authorized educator profile management, department listing, and RBAC protection.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { educatorService } from "../services/educator.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

router.get("/educators", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const limit = Number(req.query.limit) || 50;
    const educators = await educatorService.listEducatorsByOrganization(orgId, limit);
    res.status(200).json({ ok: true, educators, count: educators.length });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/educators",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { email, password, firstName, lastName, employeeNumber, department, title } = req.body;

      if (!email || !password || !firstName || !lastName || !employeeNumber) {
        return res.status(400).json({ ok: false, error: "Missing required educator creation fields." });
      }

      const educator = await educatorService.createEducator({
        organizationId: orgId,
        email,
        password,
        firstName,
        lastName,
        employeeNumber,
        department: department || "General Faculty",
        title: title || "Lecturer",
      });

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "educator.create",
        resource: "educator_profiles",
        resourceId: educator.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, educator });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to create educator" });
    }
  }
);

router.get(
  "/educators/me",
  requireAuth,
  requireRole(["educator", "institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const targetUserId =
        req.user!.role === "institution_admin" && req.query.userId
          ? String(req.query.userId)
          : req.user!.id;

      const profile = await educatorService.getEducatorByUserId(targetUserId);

      if (!profile) {
        return res.status(404).json({ ok: false, error: "Educator profile not found." });
      }

      if (profile.organizationId !== req.user!.organizationId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }

      res.status(200).json({ ok: true, educator: profile });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/educators/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const educator = await educatorService.getEducatorById(orgId, req.params.id);

    if (!educator) {
      return res.status(404).json({ ok: false, error: "Educator not found." });
    }

    res.status(200).json({ ok: true, educator });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/educators/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const educator = await educatorService.updateEducator(orgId, req.params.id, req.body);

      if (!educator) {
        return res.status(404).json({ ok: false, error: "Educator not found." });
      }

      res.status(200).json({ ok: true, educator });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/educators/:id/departments", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const educator = await educatorService.getEducatorById(orgId, req.params.id);

    if (!educator) {
      return res.status(404).json({ ok: false, error: "Educator not found." });
    }

    res.status(200).json({
      ok: true,
      departments: [{ name: educator.department, organizationId: orgId }],
    });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/educators/:id/archive",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await educatorService.setEducatorStatus(orgId, req.params.id, "suspended");
      if (!success) {
        return res.status(404).json({ ok: false, error: "Educator not found." });
      }
      res.status(200).json({ ok: true, message: "Educator account suspended." });
    } catch (err: any) {
      next(err);
    }
  }
);

router.post(
  "/educators/:id/restore",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await educatorService.setEducatorStatus(orgId, req.params.id, "active");
      if (!success) {
        return res.status(404).json({ ok: false, error: "Educator not found." });
      }
      res.status(200).json({ ok: true, message: "Educator account restored." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
