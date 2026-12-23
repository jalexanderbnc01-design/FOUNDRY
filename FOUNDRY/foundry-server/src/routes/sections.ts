/**
 * Foundry Education Server — Class Section & Educator Assignment Routes
 * Enforces institution scoping, instructor permissions, and roster retrieval.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { sectionService } from "../services/section.service.js";
import { educatorService } from "../services/educator.service.js";

const router = Router();

router.get("/sections", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const termId = req.query.termId ? String(req.query.termId) : undefined;
    const sections = await sectionService.listSections(orgId, termId);
    res.status(200).json({ ok: true, sections, count: sections.length });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/sections",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { courseId, termId, campusId, sectionCode, sectionName, maxEnrollment, deliveryFormat, location, startDate, endDate } = req.body;
      if (!courseId || !termId || !sectionCode || !sectionName || !startDate || !endDate) {
        return res.status(400).json({ ok: false, error: "Missing required section fields." });
      }

      const section = await sectionService.createSection({
        organizationId: orgId,
        courseId,
        termId,
        campusId,
        sectionCode,
        sectionName,
        maxEnrollment,
        deliveryFormat,
        location,
        startDate,
        endDate,
      });

      res.status(201).json({ ok: true, section });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/educators/me/classes", requireAuth, requireRole(["educator", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const classes = await sectionService.listClassesForEducator(orgId, req.user!.id);
    res.status(200).json({ ok: true, classes });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) {
      return res.status(404).json({ ok: false, error: "Section not found." });
    }
    res.status(200).json({ ok: true, section });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id/roster", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) {
      return res.status(404).json({ ok: false, error: "Section not found." });
    }

    if (req.user!.role === "student") {
      return res.status(403).json({ ok: false, error: "Students cannot view full class rosters." });
    }

    const roster = await sectionService.listRosterForSection(orgId, req.params.id);
    res.status(200).json({ ok: true, roster });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id/educators", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const educators = await sectionService.listEducatorsForSection(orgId, req.params.id);
    res.status(200).json({ ok: true, educators });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/sections/:id/educators",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { educatorId, role, permissions } = req.body;
      if (!educatorId) {
        return res.status(400).json({ ok: false, error: "educatorId is required." });
      }

      const edu = await educatorService.getEducatorById(orgId, educatorId);
      if (!edu) {
        return res.status(404).json({ ok: false, error: "Educator not found." });
      }

      await sectionService.assignEducator({
        organizationId: orgId,
        sectionId: req.params.id,
        educatorId,
        role,
        permissions,
      });

      res.status(201).json({ ok: true, message: "Educator successfully assigned to section." });
    } catch (err: any) {
      next(err);
    }
  }
);

router.delete(
  "/sections/:id/educators/:educatorId",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await sectionService.removeEducator(orgId, req.params.id, req.params.educatorId);
      if (!success) {
        return res.status(404).json({ ok: false, error: "Assignment not found." });
      }
      res.status(200).json({ ok: true, message: "Educator removed from section." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
