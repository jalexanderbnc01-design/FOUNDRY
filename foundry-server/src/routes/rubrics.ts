/**
 * Foundry Education Server — Rubric Routes (ES-D05)
 * Rubric definitions, evaluations, and grading criterion workflows.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { rubricService } from "../services/rubric.service.js";
import { submissionService } from "../services/submission.service.js";
import { assignmentService } from "../services/assignment.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

router.post("/rubrics", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { name, description, criteria, version, status } = req.body;
    if (!name || !Array.isArray(criteria)) {
      return res.status(400).json({ ok: false, error: "name and criteria array are required." });
    }

    const rubric = await rubricService.createRubric({
      organizationId: orgId,
      name,
      description,
      version,
      status,
      criteria,
    });

    res.status(201).json({ ok: true, rubric });
  } catch (err: any) {
    next(err);
  }
});

router.get("/rubrics", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const rubrics = await rubricService.listRubrics(orgId);
    res.status(200).json({ ok: true, rubrics });
  } catch (err: any) {
    next(err);
  }
});

router.get("/rubrics/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const rubric = await rubricService.getRubric(orgId, req.params.id);
    if (!rubric) return res.status(404).json({ ok: false, error: "Rubric not found." });
    res.status(200).json({ ok: true, rubric });
  } catch (err: any) {
    next(err);
  }
});

router.post("/rubrics/:id/duplicate", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const duplicated = await rubricService.duplicateRubric(orgId, req.params.id, req.body.name);
    if (!duplicated) return res.status(404).json({ ok: false, error: "Rubric not found." });
    res.status(201).json({ ok: true, rubric: duplicated });
  } catch (err: any) {
    next(err);
  }
});

router.post("/submissions/:id/rubric-evaluation", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "educator") {
      const assignment = await assignmentService.getAssignment(orgId, submission.assignmentId);
      if (!assignment || !(await sectionService.isEducatorAssigned(orgId, assignment.sectionId, req.user!.id))) {
        return res.status(403).json({ ok: false, error: "You are not assigned to instruct this class section." });
      }
    }

    const { rubricId, criterionScores, comments } = req.body;
    if (!rubricId || !Array.isArray(criterionScores)) {
      return res.status(400).json({ ok: false, error: "rubricId and criterionScores are required." });
    }

    const evaluation = await rubricService.evaluateSubmission({
      organizationId: orgId,
      submissionId: req.params.id,
      rubricId,
      evaluatorId: req.user!.id,
      criterionScores,
      comments,
    });

    res.status(201).json({ ok: true, evaluation });
  } catch (err: any) {
    next(err);
  }
});

router.get("/submissions/:id/rubric-evaluation", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const submission = await submissionService.getSubmission(orgId, req.params.id);
    if (!submission) return res.status(404).json({ ok: false, error: "Submission not found." });

    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp || sp.id !== submission.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
    }

    const evaluation = await rubricService.getEvaluationForSubmission(req.params.id);
    if (!evaluation) return res.status(404).json({ ok: false, error: "Evaluation not found." });
    res.status(200).json({ ok: true, evaluation });
  } catch (err: any) {
    next(err);
  }
});

export default router;
