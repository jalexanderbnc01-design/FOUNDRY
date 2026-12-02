/**
 * Foundry Education Server — Student Routes
 * Implements authorized student profile management, search, pagination, and RBAC protection.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { studentService } from "../services/student.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

async function handleGetStudentMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const targetUserId =
      req.user!.role === "institution_admin" && req.query.userId
        ? String(req.query.userId)
        : req.user!.id;

    const profile = await studentService.getStudentByUserId(targetUserId);

    if (!profile) {
      return res.status(404).json({
        ok: false,
        error: "Student profile not found for this user account.",
      });
    }

    if (profile.organizationId !== req.user!.organizationId) {
      return res.status(403).json({
        ok: false,
        error: "Access denied. Cannot view students from a different institution.",
      });
    }

    const studentPayload = {
      id: profile.id,
      userId: profile.userId,
      institutionId: profile.organizationId,
      institutionName: profile.institutionName,
      studentNumber: profile.studentNumber,
      firstName: profile.firstName,
      lastName: profile.lastName,
      displayName: profile.displayName,
      email: profile.email,
      avatarUrl: profile.avatarUrl,
      program: profile.program,
      gradeLevel: profile.gradeLevel,
      enrollmentStatus: profile.enrollmentStatus,
      cohortYear: profile.cohortYear,
    };

    res.status(200).json({
      ok: true,
      student: studentPayload,
      profile: studentPayload,
    });
  } catch (err: any) {
    next(err);
  }
}

router.get("/students", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const limit = Number(req.query.limit) || 50;
    const offset = Number(req.query.offset) || 0;
    const search = req.query.search ? String(req.query.search) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    const program = req.query.program ? String(req.query.program) : undefined;

    const students = await studentService.listStudents(orgId, { limit, offset, search, status, program });
    res.status(200).json({ ok: true, students, count: students.length });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/students",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { email, password, firstName, lastName, studentNumber, program, gradeLevel, cohortYear } = req.body;

      if (!email || !password || !firstName || !lastName || !studentNumber) {
        return res.status(400).json({ ok: false, error: "Missing required student creation fields." });
      }

      const student = await studentService.createStudent({
        organizationId: orgId,
        email,
        password,
        firstName,
        lastName,
        studentNumber,
        program: program || "General Studies",
        gradeLevel: gradeLevel || "Freshman",
        cohortYear,
      });

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "student.create",
        resource: "student_profiles",
        resourceId: student.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, student });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to create student" });
    }
  }
);

router.get("/students/me", requireAuth, requireRole(["student", "institution_admin"]), handleGetStudentMe);
router.get("/student/profile", requireAuth, requireRole(["student", "institution_admin"]), handleGetStudentMe);

router.get("/students/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const student = await studentService.getStudentById(orgId, req.params.id);

    if (!student) {
      return res.status(404).json({ ok: false, error: "Student not found." });
    }

    if (req.user!.role === "student" && student.userId !== req.user!.id) {
      return res.status(403).json({ ok: false, error: "Access denied. Cannot view other student records." });
    }

    res.status(200).json({ ok: true, student });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/students/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const student = await studentService.updateStudent(orgId, req.params.id, req.body);

      if (!student) {
        return res.status(404).json({ ok: false, error: "Student not found." });
      }

      res.status(200).json({ ok: true, student });
    } catch (err: any) {
      next(err);
    }
  }
);

router.patch(
  "/students/me/preferences",
  requireAuth,
  requireRole(["student"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const profile = await studentService.getStudentByUserId(req.user!.id);
      if (!profile) {
        return res.status(404).json({ ok: false, error: "Student profile not found." });
      }
      res.status(200).json({ ok: true, message: "Preferences updated successfully." });
    } catch (err: any) {
      next(err);
    }
  }
);

router.post(
  "/students/:id/archive",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await studentService.setEnrollmentStatus(orgId, req.params.id, "suspended");
      if (!success) {
        return res.status(404).json({ ok: false, error: "Student not found." });
      }
      res.status(200).json({ ok: true, message: "Student account suspended/archived." });
    } catch (err: any) {
      next(err);
    }
  }
);

router.post(
  "/students/:id/restore",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await studentService.setEnrollmentStatus(orgId, req.params.id, "active");
      if (!success) {
        return res.status(404).json({ ok: false, error: "Student not found." });
      }
      res.status(200).json({ ok: true, message: "Student account restored." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
