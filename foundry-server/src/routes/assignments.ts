/**
 * Foundry Education Server — Assignment Routes (ES-D01)
 * Enforces institution scoping, educator authorization, and student visibility rules.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { db } from "../database/index.js";
import { assignmentService } from "../services/assignment.service.js";
import { sectionService } from "../services/section.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

// Student-specific endpoints (including Foundry 1.1 contract alias GET /assignments)
async function handleGetStudentAssignments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);

    if (!studentProfile) {
      return res.status(404).json({ ok: false, error: "Student profile not found." });
    }

    const assignments = await assignmentService.getStudentAssignments(orgId, studentProfile.id);
    res.status(200).json({ ok: true, assignments });
  } catch (err: any) {
    next(err);
  }
}
router.get("/students/me/assignments", requireAuth, requireRole(["student"]), handleGetStudentAssignments);
router.get("/assignments", requireAuth, requireRole(["student"]), handleGetStudentAssignments);

router.get("/students/me/deadlines", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);

    if (!studentProfile) {
      return res.status(404).json({ ok: false, error: "Student profile not found." });
    }

    const deadlines = await assignmentService.getStudentDeadlines(orgId, studentProfile.id);
    res.status(200).json({ ok: true, deadlines });
  } catch (err: any) {
    next(err);
  }
});

// Section assignments endpoints
router.get("/sections/:id/assignments", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) {
      return res.status(404).json({ ok: false, error: "Section not found." });
    }

    const isStudent = req.user!.role === "student";
    const assignments = await assignmentService.listSectionAssignments(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, assignments });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/sections/:id/assignments",
  requireAuth,
  requireRole(["institution_admin", "educator"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const section = await sectionService.getSectionById(orgId, req.params.id);
      if (!section) {
        return res.status(404).json({ ok: false, error: "Section not found." });
      }
      if (req.user!.role === "educator") {
        const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
        if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
      }

      const {
        title, dueDate, maxPoints, description, instructions, assignmentType, status, rubricId,
        learningObjectives, curriculumModuleId, gradingCategoryId, publicationDate, availableDate,
        closingDate, submissionRequirements, acceptedFileTypes, maxFileSizeBytes, maxAttempts,
        latePolicy, attachments, sourceSystemId, externalRecordId, provenance
      } = req.body;
      if (!title || !dueDate) {
        return res.status(400).json({ ok: false, error: "Title and due date are required." });
      }

      // Validate date ordering if availableDate provided
      if (availableDate && new Date(dueDate) < new Date(availableDate)) {
        return res.status(400).json({ ok: false, error: "Due date cannot be earlier than available date." });
      }

      const assignment = await assignmentService.createAssignment({
        organizationId: orgId,
        sectionId: req.params.id,
        courseId: section.courseId,
        termId: section.termId,
        educatorId: req.user!.id,
        title,
        dueDate,
        maxPoints,
        description,
        instructions,
        assignmentType,
        status,
        rubricId,
        learningObjectives,
        curriculumModuleId,
        gradingCategoryId,
        publicationDate,
        availableDate,
        closingDate,
        submissionRequirements,
        acceptedFileTypes,
        maxFileSizeBytes,
        maxAttempts,
        latePolicy,
        attachments,
        sourceSystemId,
        externalRecordId,
        provenance,
      });

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "assignment.create",
        resource: "assignments",
        resourceId: assignment.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, assignment });
    } catch (err: any) {
      next(err);
    }
  }
);

// Individual assignment endpoints
router.get("/assignments/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const assignment = await assignmentService.getAssignment(orgId, req.params.id);
    if (!assignment) {
      return res.status(404).json({ ok: false, error: "Assignment not found." });
    }

    if (req.user!.role === "student" && !["published", "open", "closed"].includes(assignment.status)) {
      return res.status(404).json({ ok: false, error: "Assignment not found." });
    }

    res.status(200).json({ ok: true, assignment });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/assignments/:id",
  requireAuth,
  requireRole(["institution_admin", "educator"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const existing = await assignmentService.getAssignment(orgId, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: "Assignment not found." });
      }
      if (req.user!.role === "educator") {
        const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
        if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
      }
      const updated = await assignmentService.updateAssignment(orgId, req.params.id, req.body);

      res.status(200).json({ ok: true, assignment: updated });
    } catch (err: any) {
      next(err);
    }
  }
);

router.post("/assignments/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await assignmentService.getAssignment(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Assignment not found." });
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const updated = await assignmentService.setAssignmentStatus(orgId, req.params.id, "published");
    res.status(200).json({ ok: true, assignment: updated });
  } catch (err: any) { next(err); }
});

router.post("/assignments/:id/close", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await assignmentService.getAssignment(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Assignment not found." });
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const updated = await assignmentService.setAssignmentStatus(orgId, req.params.id, "closed");
    res.status(200).json({ ok: true, assignment: updated });
  } catch (err: any) { next(err); }
});

router.post("/assignments/:id/reopen", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await assignmentService.getAssignment(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Assignment not found." });
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const updated = await assignmentService.setAssignmentStatus(orgId, req.params.id, "open");
    res.status(200).json({ ok: true, assignment: updated });
  } catch (err: any) { next(err); }
});

router.post("/assignments/:id/archive", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await assignmentService.getAssignment(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Assignment not found." });
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const updated = await assignmentService.setAssignmentStatus(orgId, req.params.id, "archived");
    res.status(200).json({ ok: true, assignment: updated });
  } catch (err: any) { next(err); }
});

router.post("/assignments/:id/extensions", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await assignmentService.getAssignment(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Assignment not found." });
    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const { studentId, extendedDueDate, reason } = req.body;
    if (!studentId || !extendedDueDate) {
      return res.status(400).json({ ok: false, error: "studentId and extendedDueDate are required." });
    }

    const extension = await assignmentService.createExtension({
      organizationId: orgId,
      assignmentId: req.params.id,
      studentId,
      extendedDueDate,
      reason,
      grantedBy: req.user!.id,
    });

    res.status(201).json({ ok: true, extension });
  } catch (err: any) {
    next(err);
  }
});

router.get("/assignments/:id/statistics", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const statistics = await assignmentService.getSubmissionStats(orgId, req.params.id);
    if (!statistics) return res.status(404).json({ ok: false, error: "Assignment not found." });
    res.status(200).json({ ok: true, statistics });
  } catch (err: any) {
    next(err);
  }
});

export default router;
