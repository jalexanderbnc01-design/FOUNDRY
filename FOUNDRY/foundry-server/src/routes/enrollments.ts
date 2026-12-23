/**
 * Foundry Education Server — Student Enrollment Routes
 * Enforces institution scoping, capacity rules, and enrollment CRUD.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { enrollmentService } from "../services/enrollment.service.js";
import { studentService } from "../services/student.service.js";

const router = Router();

router.get("/enrollments", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    if (req.user!.role === "student") {
      const student = await studentService.getStudentByUserId(req.user!.id);
      if (!student) return res.status(404).json({ ok: false, error: "Student profile not found." });
      const enrollments = await enrollmentService.listEnrollmentsForStudent(orgId, student.id);
      return res.status(200).json({ ok: true, enrollments });
    }

    const sectionId = req.query.sectionId ? String(req.query.sectionId) : undefined;
    if (sectionId) {
      const enrollments = await enrollmentService.listEnrollmentsForSection(orgId, sectionId);
      return res.status(200).json({ ok: true, enrollments });
    }

    res.status(400).json({ ok: false, error: "Missing sectionId or student context." });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/enrollments",
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      let studentId = req.body.studentId;
      const sectionId = req.body.sectionId;

      if (!sectionId) {
        return res.status(400).json({ ok: false, error: "sectionId is required." });
      }

      if (req.user!.role === "student") {
        const student = await studentService.getStudentByUserId(req.user!.id);
        if (!student) return res.status(404).json({ ok: false, error: "Student profile not found." });
        studentId = student.id;
      } else if (!studentId) {
        return res.status(400).json({ ok: false, error: "studentId is required." });
      }

      const enrollment = await enrollmentService.enrollStudent({
        organizationId: orgId,
        studentId,
        sectionId,
      });

      res.status(201).json({ ok: true, enrollment });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to enroll student" });
    }
  }
);

router.get("/students/me/enrollments", requireAuth, requireRole(["student", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const student = await studentService.getStudentByUserId(req.user!.id);
    if (!student) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const enrollments = await enrollmentService.listEnrollmentsForStudent(orgId, student.id);
    res.status(200).json({ ok: true, enrollments });
  } catch (err: any) {
    next(err);
  }
});

router.get("/students/me/courses", requireAuth, requireRole(["student", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const student = await studentService.getStudentByUserId(req.user!.id);
    if (!student) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const enrollments = await enrollmentService.listEnrollmentsForStudent(orgId, student.id);
    const courses = enrollments.map((e) => ({
      id: e.section_id,
      code: e.courseCode,
      name: e.courseTitle,
      sectionCode: e.sectionCode,
      status: e.status,
    }));
    res.status(200).json({ ok: true, courses });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/enrollments/:id",
  requireAuth,
  requireRole(["institution_admin", "educator"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { status } = req.body;
      if (!status) return res.status(400).json({ ok: false, error: "status is required." });

      const success = await enrollmentService.updateEnrollmentStatus(orgId, req.params.id, status);
      if (!success) return res.status(404).json({ ok: false, error: "Enrollment not found." });

      res.status(200).json({ ok: true, message: "Enrollment updated successfully." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
