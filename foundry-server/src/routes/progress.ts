/**
 * Foundry Education Server — Academic Progress Routes (ES-D08)
 * Student progress, educator section analytics, and institution aggregate reporting.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { progressService } from "../services/progress.service.js";
import { db } from "../database/index.js";

import { sectionService } from "../services/section.service.js";

const router = Router();

router.get("/students/me/progress", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const progress = await progressService.getStudentProgress(orgId, studentProfile.id);
    res.status(200).json({ ok: true, progress });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id/progress", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const progress = await progressService.getSectionProgress(orgId, req.params.id);
    res.status(200).json({ ok: true, progress });
  } catch (err: any) {
    next(err);
  }
});

router.get("/admin/academic-progress", requireAuth, requireRole(["institution_admin", "system_auditor"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const progress = await progressService.getAdminAcademicProgress(orgId);
    res.status(200).json({ ok: true, progress });
  } catch (err: any) {
    next(err);
  }
});

export default router;
