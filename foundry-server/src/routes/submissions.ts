/**
 * Foundry Education Server — Submission Routes (ES-D02)
 * Enforces submission authentication, tenant isolation, and educator review workflows.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { submissionService } from "../services/submission.service.js";
import { assignmentService } from "../services/assignment.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

router.get("/students/me/submissions", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const submissions = await submissionService.getStudentSubmissions(orgId, studentProfile.id);
    res.status(200).json({ ok: true, submissions });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assignments/:id/submissions", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const { submissionType, content, files, status } = req.body;

    const submission = await submissionService.submitAssignment({
      organizationId: orgId,
      assignmentId: req.params.id,
      studentId: studentProfile.id,
      submissionType,
      content,
      files,
      status,
    });

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "submission.create",
      resource: "submissions",
      resourceId: submission.id,
      status: "success",
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true, submission });
  } catch (err: any) {
    if (err.message.includes("not enrolled") || err.message.includes("exceeded") || err.message.includes("Invalid filename") || err.message.includes("not permitted") || err.message.includes("exceeds the maximum")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/assignments/:id/submissions", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const assignment = await assignmentService.getAssignment(orgId, req.params.id);
    if (!assignment) return res.status(404).json({ ok: false, error: "Assignment not found." });

    // Verify educator is assigned to section if caller is educator
    if (req.user!.role === "educator") {
      const isAssigned = await sectionService.isEducatorAssigned(orgId, assignment.sectionId, req.user!.id);
      if (!isAssigned) {
        return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
      }
    }

    const submissions = await submissionService.listSubmissionsForAssignment(orgId, req.params.id);
    res.status(200).json({ ok: true, submissions });
  } catch (err: any) {
    next(err);
  }
});

router.get("/submissions/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "student") {
      const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!studentProfile || studentProfile.id !== submission.studentId) {
        return res.status(403).json({ ok: false, error: "You are not authorized to view another student's submission." });
      }
    }

    res.status(200).json({ ok: true, submission });
  } catch (err: any) {
    next(err);
  }
});

router.patch("/submissions/:id", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile || studentProfile.id !== submission.studentId) {
      return res.status(403).json({ ok: false, error: "Cannot modify another student's submission." });
    }

    if (submission.status !== "draft") {
      return res.status(400).json({ ok: false, error: "Cannot modify completed submission; submit a new attempt." });
    }

    const updated = await submissionService.updateSubmission(orgId, req.params.id, {
      submissionContent: req.body.content,
      status: req.body.status,
    });

    res.status(200).json({ ok: true, submission: updated });
  } catch (err: any) {
    next(err);
  }
});

router.post("/submissions/:id/return", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await submissionService.getSubmission(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "educator") {
      const assignment = await assignmentService.getAssignment(orgId, existing.assignmentId);
      if (!assignment || !(await sectionService.isEducatorAssigned(orgId, assignment.sectionId, req.user!.id))) {
        return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
      }
    }

    const updated = await submissionService.returnSubmission(orgId, req.params.id);
    if (!updated) return res.status(404).json({ ok: false, error: "Submission not found." });
    res.status(200).json({ ok: true, submission: updated });
  } catch (err: any) {
    next(err);
  }
});

router.post("/submissions/:id/request-revision", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await submissionService.getSubmission(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "educator") {
      const assignment = await assignmentService.getAssignment(orgId, existing.assignmentId);
      if (!assignment || !(await sectionService.isEducatorAssigned(orgId, assignment.sectionId, req.user!.id))) {
        return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
      }
    }

    const updated = await submissionService.requestRevision(orgId, req.params.id);
    if (!updated) return res.status(404).json({ ok: false, error: "Submission not found." });
    res.status(200).json({ ok: true, submission: updated });
  } catch (err: any) {
    next(err);
  }
});

router.get("/submissions/:id/attempts", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "student") {
      const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!studentProfile || studentProfile.id !== submission.studentId) {
        return res.status(403).json({ ok: false, error: "Forbidden" });
      }
    }

    const attempts = await submissionService.getSubmissionAttempts(orgId, submission.assignmentId, submission.studentId);
    res.status(200).json({ ok: true, attempts });
  } catch (err: any) {
    next(err);
  }
});

export default router;
