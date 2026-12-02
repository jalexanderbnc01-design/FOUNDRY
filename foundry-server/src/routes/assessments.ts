/**
 * Foundry Education Server — Assessment Routes (ES-D07)
 * Question banks, assessment publishing, server-side timer enforcement, and attempt evaluation.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { assessmentService } from "../services/assessment.service.js";
import { db } from "../database/index.js";

const router = Router();

// Question Banks
router.post("/question-banks", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { name, subject, description } = req.body;
    if (!name || !subject) return res.status(400).json({ ok: false, error: "name and subject are required." });

    const bank = await assessmentService.createQuestionBank({
      organizationId: orgId,
      name,
      subject,
      description,
      createdBy: req.user!.id,
    });

    res.status(201).json({ ok: true, bank });
  } catch (err: any) {
    next(err);
  }
});

router.get("/question-banks", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const banks = await assessmentService.listQuestionBanks(orgId);
    res.status(200).json({ ok: true, banks });
  } catch (err: any) {
    next(err);
  }
});

router.post("/question-banks/:id/questions", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { type, prompt, options, correctAnswer, scoringRules, explanation, points, difficulty, learningObjectiveId } = req.body;
    if (!prompt || correctAnswer === undefined) {
      return res.status(400).json({ ok: false, error: "prompt and correctAnswer are required." });
    }

    const question = await assessmentService.createQuestion({
      organizationId: orgId,
      questionBankId: req.params.id,
      type: type || "multiple_choice",
      prompt,
      options,
      correctAnswer,
      scoringRules,
      explanation,
      points,
      difficulty,
      learningObjectiveId,
    });

    res.status(201).json({ ok: true, question });
  } catch (err: any) {
    next(err);
  }
});

router.get("/question-banks/:id/questions", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const questions = await assessmentService.listQuestions(orgId, req.params.id);
    res.status(200).json({ ok: true, questions });
  } catch (err: any) {
    next(err);
  }
});

// Section Assessments
router.post("/sections/:id/assessments", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { title, instructions, assessmentType, availableDate, closingDate, durationMinutes, maxAttempts, questions, status, resultReleasePolicy } = req.body;
    if (!title || !availableDate || !closingDate) {
      return res.status(400).json({ ok: false, error: "title, availableDate, and closingDate are required." });
    }

    const assessment = await assessmentService.createAssessment({
      organizationId: orgId,
      sectionId: req.params.id,
      title,
      instructions,
      assessmentType,
      availableDate,
      closingDate,
      durationMinutes,
      maxAttempts,
      questions: questions || [],
      status,
      resultReleasePolicy,
    });

    res.status(201).json({ ok: true, assessment });
  } catch (err: any) {
    next(err);
  }
});

router.get("/sections/:id/assessments", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const isStudent = req.user!.role === "student";
    const assessments = await assessmentService.listSectionAssessments(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, assessments });
  } catch (err: any) {
    next(err);
  }
});

router.get("/assessments/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const assessment = await assessmentService.getAssessment(orgId, req.params.id);
    if (!assessment) return res.status(404).json({ ok: false, error: "Assessment not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent && assessment.status !== "published") {
      return res.status(404).json({ ok: false, error: "Assessment not found." });
    }

    const questions = JSON.parse(assessment.questionsJson || "[]");
    if (isStudent) {
      // Security: Strip answer keys from student output
      const sanitizedQuestions = questions.map((q: any) => {
        const { correctAnswer, correctAnswerJson, correct_answer_json, explanation, ...rest } = q;
        return rest;
      });
      return res.status(200).json({ ok: true, assessment: { ...assessment, questions: sanitizedQuestions } });
    }

    res.status(200).json({ ok: true, assessment: { ...assessment, questions } });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assessments/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const published = await assessmentService.publishAssessment(orgId, req.params.id);
    if (!published) return res.status(404).json({ ok: false, error: "Assessment not found." });
    res.status(200).json({ ok: true, assessment: published });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assessments/:id/accommodations", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { studentId, timeMultiplier, extraMinutes } = req.body;
    if (!studentId) return res.status(400).json({ ok: false, error: "studentId is required." });

    const accommodation = await assessmentService.createAccommodation({
      organizationId: orgId,
      assessmentId: req.params.id,
      studentId,
      timeMultiplier,
      extraMinutes,
      approvedBy: req.user!.id,
    });

    res.status(201).json({ ok: true, accommodation });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assessments/:id/attempts", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const result = await assessmentService.startAttempt({
      organizationId: orgId,
      assessmentId: req.params.id,
      studentId: studentProfile.id,
    });

    res.status(201).json({ ok: true, ...result });
  } catch (err: any) {
    if (err.message.includes("Maximum attempts") || err.message.includes("not currently published")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/assessment-attempts/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const attempt = await assessmentService.getAttempt(orgId, req.params.id);
    if (!attempt) return res.status(404).json({ ok: false, error: "Attempt not found." });

    if (req.user!.role === "student") {
      const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!studentProfile || studentProfile.id !== attempt.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
      if (!attempt.resultsPublished) {
        // Hide total score until published
        return res.status(200).json({
          ok: true,
          attempt: {
            ...attempt,
            objectiveScore: null,
            subjectiveScore: null,
            totalScore: null,
          },
        });
      }
    }

    res.status(200).json({ ok: true, attempt });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assessment-attempts/:id/submit", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const attempt = await assessmentService.submitAttempt({
      organizationId: orgId,
      attemptId: req.params.id,
      studentId: studentProfile.id,
      responses: req.body.responses || [],
    });

    res.status(200).json({ ok: true, attempt });
  } catch (err: any) {
    if (err.message.includes("already submitted") || err.message.includes("Unauthorized")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/assessment-attempts/:id/grade-subjective", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { subjectiveScore } = req.body;
    if (subjectiveScore === undefined) return res.status(400).json({ ok: false, error: "subjectiveScore is required." });

    const graded = await assessmentService.gradeSubjective({
      organizationId: orgId,
      attemptId: req.params.id,
      subjectiveScore: Number(subjectiveScore),
      educatorId: req.user!.id,
    });

    res.status(200).json({ ok: true, attempt: graded });
  } catch (err: any) {
    next(err);
  }
});

router.post("/assessments/:id/publish-results", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const updated = await assessmentService.publishResults(orgId, req.params.id);
    if (!updated) return res.status(404).json({ ok: false, error: "Assessment not found." });
    res.status(200).json({ ok: true, assessment: updated });
  } catch (err: any) {
    next(err);
  }
});

export default router;
