/**
 * Foundry Education Server — Academic Term & Year Routes
 * Enforces institution scoping and CRUD operations for academic time structures.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { academicService } from "../services/academic.service.js";

const router = Router();

router.get("/academic-years", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const years = await academicService.listAcademicYears(orgId);
    res.status(200).json({ ok: true, academicYears: years });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/academic-years",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { name, code, startDate, endDate, isCurrent } = req.body;
      if (!name || !code || !startDate || !endDate) {
        return res.status(400).json({ ok: false, error: "Missing required academic year fields." });
      }

      const year = await academicService.createAcademicYear({
        organizationId: orgId,
        name,
        code,
        startDate,
        endDate,
        isCurrent,
      });

      res.status(201).json({ ok: true, academicYear: year });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/terms", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const terms = await academicService.listTerms(orgId);
    res.status(200).json({ ok: true, terms });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/terms",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { academicYearId, name, code, termType, startDate, endDate, enrollmentOpeningDate, enrollmentClosingDate } = req.body;
      if (!name || !code || !startDate || !endDate) {
        return res.status(400).json({ ok: false, error: "Missing required term fields." });
      }

      const term = await academicService.createTerm({
        organizationId: orgId,
        academicYearId,
        name,
        code,
        termType,
        startDate,
        endDate,
        enrollmentOpeningDate,
        enrollmentClosingDate,
      });

      res.status(201).json({ ok: true, term });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to create term" });
    }
  }
);

router.get("/terms/active", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const term = await academicService.getActiveTerm(orgId);
    if (!term) {
      return res.status(404).json({ ok: false, error: "No active term found." });
    }
    res.status(200).json({ ok: true, term });
  } catch (err: any) {
    next(err);
  }
});

router.get("/terms/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const term = await academicService.getTermById(orgId, req.params.id);
    if (!term) {
      return res.status(404).json({ ok: false, error: "Term not found." });
    }
    res.status(200).json({ ok: true, term });
  } catch (err: any) {
    next(err);
  }
});

router.get("/terms/:id/grading-periods", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const periods = await academicService.listGradingPeriods(orgId, req.params.id);
    res.status(200).json({ ok: true, gradingPeriods: periods });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/terms/:id/grading-periods",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { name, startDate, endDate, weight } = req.body;
      const period = await academicService.createGradingPeriod({
        organizationId: orgId,
        termId: req.params.id,
        name,
        startDate,
        endDate,
        weight,
      });
      res.status(201).json({ ok: true, gradingPeriod: period });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
