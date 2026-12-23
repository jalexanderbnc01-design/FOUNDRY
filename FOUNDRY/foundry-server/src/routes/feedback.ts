/**
 * Foundry Education Server — Academic Feedback Routes (ES-D06)
 * Enforces submission authorization, private note redaction, and student feedback views.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { feedbackService } from "../services/feedback.service.js";
import { submissionService } from "../services/submission.service.js";
import { assignmentService } from "../services/assignment.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

async function ensureEducatorAssignedToSubmission(
  orgId: string,
  userId: string,
  submissionId: string
): Promise<boolean> {
  const sub = await submissionService.getSubmission(orgId, submissionId);
  if (!sub) return false;
  const assignment = await assignmentService.getAssignment(orgId, sub.assignmentId);
  if (!assignment) return false;
  return sectionService.isEducatorAssigned(orgId, assignment.sectionId, userId);
}

async function handleGetStudentFeedback(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const feedback = await feedbackService.getStudentAllFeedback(orgId, studentProfile.id);
    res.status(200).json({ ok: true, feedback });
  } catch (err: any) {
    next(err);
  }
}
router.get("/students/me/feedback", requireAuth, requireRole(["student"]), handleGetStudentFeedback);
router.get("/feedback", requireAuth, requireRole(["student"]), handleGetStudentFeedback);

router.post("/submissions/:id/feedback", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "educator") {
      const assigned = await ensureEducatorAssignedToSubmission(orgId, req.user!.id, req.params.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
    }

    const { feedbackType, content, attachments, isPublished } = req.body;
    if (!content) return res.status(400).json({ ok: false, error: "Feedback content is required." });

    const feedback = await feedbackService.createFeedback({
      organizationId: orgId,
      submissionId: req.params.id,
      studentId: submission.studentId,
      educatorId: req.user!.id,
      feedbackType,
      content,
      attachments,
      isPublished,
    });

    res.status(201).json({ ok: true, feedback });
  } catch (err: any) {
    next(err);
  }
});

router.get("/submissions/:id/feedback", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent) {
      const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!studentProfile || studentProfile.id !== submission.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
    }

    const feedback = await feedbackService.listFeedbackForSubmission(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, feedback });
  } catch (err: any) {
    next(err);
  }
});

router.patch("/feedback/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await feedbackService.getFeedback(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Feedback not found." });

    if (req.user!.role === "educator") {
      const assigned = await ensureEducatorAssignedToSubmission(orgId, req.user!.id, existing.submissionId);
      if (!assigned) return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
    }

    const updated = await feedbackService.updateFeedback(orgId, req.params.id, req.body);
    if (!updated) return res.status(404).json({ ok: false, error: "Feedback not found." });
    res.status(200).json({ ok: true, feedback: updated });
  } catch (err: any) {
    next(err);
  }
});

router.post("/feedback/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await feedbackService.getFeedback(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Feedback not found." });

    if (req.user!.role === "educator") {
      const assigned = await ensureEducatorAssignedToSubmission(orgId, req.user!.id, existing.submissionId);
      if (!assigned) return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
    }

    const updated = await feedbackService.publishFeedback(orgId, req.params.id);
    if (!updated) return res.status(404).json({ ok: false, error: "Feedback not found." });
    res.status(200).json({ ok: true, feedback: updated });
  } catch (err: any) {
    if (err.message.includes("Private educator notes")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

export default router;
