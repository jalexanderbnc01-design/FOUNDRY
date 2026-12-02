/**
 * Foundry Education Server — Gradebook Routes (ES-D03, ES-D04)
 * Authoritative grade recording, publishing, revisions, and student gradebook queries.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { gradebookService } from "../services/gradebook.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

// Student-specific endpoints (including Foundry 1.1 contract alias GET /grades)
async function handleGetStudentGrades(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const grades = await gradebookService.getStudentGrades(orgId, studentProfile.id);
    res.status(200).json({ ok: true, grades });
  } catch (err: any) {
    next(err);
  }
}
router.get("/students/me/grades", requireAuth, requireRole(["student"]), handleGetStudentGrades);
router.get("/grades", requireAuth, requireRole(["student"]), handleGetStudentGrades);

router.get("/students/me/grades/summary", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const enrolledSections = await db.query<any>(
      `SELECT section_id as sectionId FROM enrollments WHERE student_id = ? AND organization_id = ? AND status = 'enrolled';`,
      [studentProfile.id, orgId]
    );

    const summaries = [];
    for (const sec of enrolledSections) {
      const summary = await gradebookService.calculateCourseGrade(orgId, studentProfile.id, sec.sectionId);
      summaries.push(summary);
    }

    res.status(200).json({ ok: true, summaries });
  } catch (err: any) {
    next(err);
  }
});

router.post("/students/me/grades/projection", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const { sectionId, hypotheticalAssignments } = req.body;
    if (!sectionId || !Array.isArray(hypotheticalAssignments)) {
      return res.status(400).json({ ok: false, error: "sectionId and hypotheticalAssignments array are required." });
    }

    const projection = await gradebookService.projectStudentGrade({
      organizationId: orgId,
      studentId: studentProfile.id,
      sectionId,
      hypotheticalAssignments,
    });

    res.status(200).json({ ok: true, projection });
  } catch (err: any) {
    next(err);
  }
});

// Educator / Admin Section Gradebook
router.get("/sections/:id/gradebook", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    const gradebook = await gradebookService.getSectionGradebook(orgId, req.params.id);
    res.status(200).json({ ok: true, gradebook });
  } catch (err: any) {
    next(err);
  }
});

router.post("/sections/:id/grades", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const { studentId, assignmentId, assessmentId, submissionId, categoryId, pointsEarned, pointsPossible, status, notes } = req.body;
    if (!studentId) return res.status(400).json({ ok: false, error: "studentId is required." });

    const grade = await gradebookService.recordGrade({
      organizationId: orgId,
      sectionId: req.params.id,
      studentId,
      assignmentId,
      assessmentId,
      submissionId,
      categoryId,
      pointsEarned,
      pointsPossible,
      status,
      notes,
      educatorId: req.user!.id,
    });

    res.status(201).json({ ok: true, grade });
  } catch (err: any) {
    next(err);
  }
});

router.post("/sections/:id/grades/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const result = await gradebookService.publishSectionGrades(orgId, req.params.id);
    res.status(200).json({ ok: true, ...result });
  } catch (err: any) {
    next(err);
  }
});

router.get("/grades/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const grade = await gradebookService.getGrade(orgId, req.params.id);
    if (!grade) return res.status(404).json({ ok: false, error: "Grade entry not found." });

    if (req.user!.role === "student") {
      const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!studentProfile || studentProfile.id !== grade.studentId || !["published", "corrected"].includes(grade.status)) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
    }

    res.status(200).json({ ok: true, grade });
  } catch (err: any) {
    next(err);
  }
});

router.post("/grades/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await gradebookService.getGrade(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Grade entry not found." });
    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const grade = await gradebookService.publishGrade(orgId, req.params.id);
    res.status(200).json({ ok: true, grade });
  } catch (err: any) {
    next(err);
  }
});

router.post("/grades/:id/correct", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await gradebookService.getGrade(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Grade entry not found." });
    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const { newPoints, reason } = req.body;
    if (newPoints === undefined || !reason) {
      return res.status(400).json({ ok: false, error: "newPoints and reason are required for official grade corrections." });
    }

    const corrected = await gradebookService.correctGrade({
      organizationId: orgId,
      gradeId: req.params.id,
      newPoints,
      reason,
      educatorId: req.user!.id,
    });

    if (!corrected) return res.status(404).json({ ok: false, error: "Grade entry not found." });
    res.status(200).json({ ok: true, grade: corrected });
  } catch (err: any) {
    next(err);
  }
});

router.get("/grades/:id/history", requireAuth, requireRole(["institution_admin", "educator", "system_auditor"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const existing = await gradebookService.getGrade(req.user!.organizationId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Grade entry not found." });
    const history = await gradebookService.getGradeHistory(req.params.id);
    res.status(200).json({ ok: true, history });
  } catch (err: any) {
    next(err);
  }
});

router.post("/sections/:id/grading-categories", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!isAssigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const { name, weight, dropLowestCount } = req.body;
    if (!name || weight === undefined) return res.status(400).json({ ok: false, error: "name and weight are required." });

    const category = await gradebookService.createGradingCategory({
      organizationId: orgId,
      sectionId: req.params.id,
      name,
      weight,
      dropLowestCount,
    });

    res.status(201).json({ ok: true, category });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id/grading-categories", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    const categories = await gradebookService.listGradingCategories(orgId, req.params.id);
    res.status(200).json({ ok: true, categories });
  } catch (err: any) {
    next(err);
  }
});

export default router;
