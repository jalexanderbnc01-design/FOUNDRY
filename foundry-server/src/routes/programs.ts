/**
 * Foundry Education Server — Academic Program Routes
 * Enforces institution scoping and CRUD operations for academic programs.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { programService } from "../services/program.service.js";

const router = Router();

router.get("/programs", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const programs = await programService.listPrograms(orgId);
    res.status(200).json({ ok: true, programs });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/programs",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { name, code, departmentId, description, programType, requiredCredits, estimatedDuration } = req.body;
      if (!name || !code) {
        return res.status(400).json({ ok: false, error: "Program name and code are required." });
      }

      const program = await programService.createProgram({
        organizationId: orgId,
        departmentId,
        name,
        code,
        description,
        programType,
        requiredCredits,
        estimatedDuration,
      });

      res.status(201).json({ ok: true, program });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/programs/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const program = await programService.getProgramById(orgId, req.params.id);
    if (!program) {
      return res.status(404).json({ ok: false, error: "Program not found." });
    }
    res.status(200).json({ ok: true, program });
  } catch (err: any) {
    next(err);
  }
});

router.get("/programs/:id/students", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const students = await programService.listStudentsInProgram(orgId, req.params.id);
    res.status(200).json({ ok: true, students });
  } catch (err: any) {
    next(err);
  }
});

export default router;
