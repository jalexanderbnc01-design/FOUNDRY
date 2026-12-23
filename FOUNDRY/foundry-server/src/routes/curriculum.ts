/**
 * Foundry Education Server — Curriculum Routes
 * Enforces institution scoping, draft/published visibility, and module CRUD.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { curriculumService } from "../services/curriculum.service.js";

const router = Router();

router.get("/courses/:id/curriculum", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const isStudent = req.user!.role === "student";
    const curriculum = await curriculumService.listCurriculumForCourse(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, curriculum });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/courses/:id/curriculum",
  requireAuth,
  requireRole(["institution_admin", "educator"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { title, description, version, status, learningObjectives } = req.body;
      if (!title) {
        return res.status(400).json({ ok: false, error: "Module title is required." });
      }

      const module = await curriculumService.createModule({
        organizationId: orgId,
        courseId: req.params.id,
        title,
        description,
        version,
        status,
        learningObjectives,
      });

      res.status(201).json({ ok: true, module });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
