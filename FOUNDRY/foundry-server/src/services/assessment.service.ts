/**
 * Foundry Education Server — Assessment Engine & Question Banks (ES-D07)
 * Quizzes, examinations, question banks, server-side timer enforcement,
 * accommodations, objective auto-scoring, and subjective review workflows.
 */
import { db } from "../database/index.js";
import { calendarService } from "./calendar.service.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";
import {
  QuestionBankRecord,
  QuestionRecord,
  AssessmentRecord,
  AssessmentAttemptRecord,
  AssessmentAccommodationRecord,
} from "../database/schema.js";

export class AssessmentService {
  // --- Question Banks ---
  public async createQuestionBank(data: {
    organizationId: string;
    name: string;
    subject: string;
    description?: string;
    createdBy: string;
  }): Promise<QuestionBankRecord> {
    const id = `qb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO question_banks (id, organization_id, name, subject, description, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [id, data.organizationId, data.name, data.subject, data.description || null, data.createdBy, now, now]
    );

    return db.queryOne<QuestionBankRecord>(
      `SELECT id, organization_id as organizationId, name, subject, description,
              created_by as createdBy, created_at as createdAt, updated_at as updatedAt
       FROM question_banks WHERE id = ?;`,
      [id]
    ) as any;
  }

  public async listQuestionBanks(organizationId: string): Promise<QuestionBankRecord[]> {
    return db.query<QuestionBankRecord>(
      `SELECT id, organization_id as organizationId, name, subject, description,
              created_by as createdBy, created_at as createdAt, updated_at as updatedAt
       FROM question_banks WHERE organization_id = ?
       ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async createQuestion(data: {
    organizationId: string;
    questionBankId: string;
    type: string;
    prompt: string;
    options?: any[];
    correctAnswer: any;
    scoringRules?: any;
    explanation?: string;
    points?: number;
    difficulty?: string;
    learningObjectiveId?: string;
  }): Promise<QuestionRecord> {
    const id = `q_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO questions (
        id, organization_id, question_bank_id, type, prompt, options_json,
        correct_answer_json, scoring_rules_json, explanation, points, difficulty,
        learning_objective_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.questionBankId,
        data.type,
        data.prompt,
        JSON.stringify(data.options || []),
        JSON.stringify(data.correctAnswer),
        JSON.stringify(data.scoringRules || {}),
        data.explanation || null,
        data.points ?? 1.0,
        data.difficulty || "medium",
        data.learningObjectiveId || null,
        now,
        now,
      ]
    );

    return db.queryOne<QuestionRecord>(
      `SELECT id, organization_id as organizationId, question_bank_id as questionBankId,
              type, prompt, options_json as optionsJson, correct_answer_json as correctAnswerJson,
              scoring_rules_json as scoringRulesJson, explanation, points, difficulty,
              learning_objective_id as learningObjectiveId, created_at as createdAt, updated_at as updatedAt
       FROM questions WHERE id = ?;`,
      [id]
    ) as any;
  }

  public async listQuestions(organizationId: string, questionBankId: string): Promise<QuestionRecord[]> {
    return db.query<QuestionRecord>(
      `SELECT id, organization_id as organizationId, question_bank_id as questionBankId,
              type, prompt, options_json as optionsJson, correct_answer_json as correctAnswerJson,
              scoring_rules_json as scoringRulesJson, explanation, points, difficulty,
              learning_objective_id as learningObjectiveId, created_at as createdAt, updated_at as updatedAt
       FROM questions WHERE question_bank_id = ? AND organization_id = ?
       ORDER BY created_at ASC;`,
      [questionBankId, organizationId]
    );
  }

  // --- Assessments ---
  public async createAssessment(data: {
    organizationId: string;
    sectionId: string;
    title: string;
    instructions?: string;
    assessmentType?: "quiz" | "exam" | "practice";
    availableDate: string;
    closingDate: string;
    durationMinutes?: number;
    maxAttempts?: number;
    questions: any[];
    status?: "draft" | "published" | "archived";
    resultReleasePolicy?: "immediate" | "after_closing" | "manual";
  }): Promise<AssessmentRecord> {
    const id = `asm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO assessments (
        id, organization_id, section_id, title, instructions, assessment_type,
        available_date, closing_date, duration_minutes, max_attempts, questions_json,
        status, result_release_policy, results_published, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        id,
        data.organizationId,
        data.sectionId,
        data.title,
        data.instructions || null,
        data.assessmentType || "quiz",
        data.availableDate,
        data.closingDate,
        data.durationMinutes ?? 60,
        data.maxAttempts ?? 1,
        JSON.stringify(data.questions || []),
        data.status || "draft",
        data.resultReleasePolicy || "immediate",
        now,
        now,
      ]
    );

    const created = (await this.getAssessment(data.organizationId, id))!;
    if (created.status === "published") {
      await this.emitAssessmentHooks(created);
    }
    return created;
  }

  private async emitAssessmentHooks(record: AssessmentRecord): Promise<void> {
    if (record.status !== "published") return;
    await calendarService.upsertSourceEvent({
      organizationId: record.organizationId,
      eventSource: "assessment_schedule",
      eventType: "assessment_date",
      sectionId: record.sectionId,
      title: `Assessment: ${record.title}`,
      description: `Window: ${record.availableDate} to ${record.closingDate}`,
      startTime: `${record.availableDate}T08:00:00Z`,
      endTime: `${record.closingDate}T23:59:59Z`,
      audienceScope: "section",
      audienceId: record.sectionId,
      sourceRecordType: "assessment",
      sourceRecordId: record.id,
      status: "active",
      createdBy: "system",
    });
    await notificationService.notifySectionEnrolledStudents(record.organizationId, record.sectionId, {
      category: "assessment",
      eventType: "assessment.available",
      title: `Assessment Available: ${record.title}`,
      description: `Closes ${record.closingDate}`,
      sourceType: "assessment",
      sourceId: record.id,
      dedupePrefix: `asm:${record.id}:pub`,
    });
    await syncService.recordEvent({
      organizationId: record.organizationId,
      entityType: "assessment",
      entityId: record.id,
      action: "upsert",
      payload: { id: record.id, title: record.title, sectionId: record.sectionId, closingDate: record.closingDate, status: record.status },
      accessScope: "section",
      scopeId: record.sectionId,
    });
  }

  public async getAssessment(organizationId: string, id: string): Promise<AssessmentRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              title, instructions, assessment_type as assessmentType,
              available_date as availableDate, closing_date as closingDate,
              duration_minutes as durationMinutes, max_attempts as maxAttempts,
              questions_json as questionsJson, status,
              result_release_policy as resultReleasePolicy, results_published as resultsPublished,
              created_at as createdAt, updated_at as updatedAt
       FROM assessments WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as AssessmentRecord | null;
  }

  public async publishAssessment(organizationId: string, id: string): Promise<AssessmentRecord | null> {
    await db.execute(
      `UPDATE assessments SET status = 'published', updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), id, organizationId]
    );
    const updated = await this.getAssessment(organizationId, id);
    if (updated) {
      await this.emitAssessmentHooks(updated);
    }
    return updated;
  }

  public async publishResults(organizationId: string, id: string): Promise<AssessmentRecord | null> {
    await db.execute(
      `UPDATE assessments SET results_published = 1, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), id, organizationId]
    );
    await db.execute(
      `UPDATE assessment_attempts SET results_published = 1, updated_at = ? WHERE assessment_id = ?;`,
      [Date.now(), id]
    );
    return this.getAssessment(organizationId, id);
  }

  public async listSectionAssessments(organizationId: string, sectionId: string, isStudent = false): Promise<any[]> {
    let query = `
      SELECT id, organization_id as organizationId, section_id as sectionId,
             title, instructions, assessment_type as assessmentType,
             available_date as availableDate, closing_date as closingDate,
             duration_minutes as durationMinutes, max_attempts as maxAttempts,
             questions_json as questionsJson, status,
             result_release_policy as resultReleasePolicy, results_published as resultsPublished,
             created_at as createdAt, updated_at as updatedAt
      FROM assessments WHERE section_id = ? AND organization_id = ?
    `;
    const params: any[] = [sectionId, organizationId];

    if (isStudent) {
      query += ` AND status = 'published'`;
    }

    query += ` ORDER BY available_date ASC;`;
    const rows = await db.query<any>(query, params);

    // If student, strip correct answers from questions
    return rows.map((r) => {
      const questions = JSON.parse(r.questionsJson || "[]");
      if (isStudent) {
        return {
          ...r,
          questions: questions.map((q: any) => {
            const { correctAnswer, explanation, ...sanitized } = q;
            return sanitized;
          }),
        };
      }
      return { ...r, questions };
    });
  }

  // --- Accommodations ---
  public async createAccommodation(data: {
    organizationId: string;
    assessmentId: string;
    studentId: string;
    timeMultiplier?: number;
    extraMinutes?: number;
    approvedBy: string;
  }): Promise<AssessmentAccommodationRecord> {
    const id = `acc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT OR REPLACE INTO assessment_accommodations (
        id, organization_id, assessment_id, student_id, time_multiplier, extra_minutes, approved_by, approved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.assessmentId,
        data.studentId,
        data.timeMultiplier ?? 1.5,
        data.extraMinutes ?? 0,
        data.approvedBy,
        now,
      ]
    );

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, time_multiplier as timeMultiplier, extra_minutes as extraMinutes,
              approved_by as approvedBy, approved_at as approvedAt
       FROM assessment_accommodations WHERE assessment_id = ? AND student_id = ?;`,
      [data.assessmentId, data.studentId]
    );
  }

  public async getAccommodation(assessmentId: string, studentId: string): Promise<AssessmentAccommodationRecord | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, time_multiplier as timeMultiplier, extra_minutes as extraMinutes,
              approved_by as approvedBy, approved_at as approvedAt
       FROM assessment_accommodations WHERE assessment_id = ? AND student_id = ?;`,
      [assessmentId, studentId]
    );
  }

  // --- Assessment Attempts ---
  public async startAttempt(data: {
    organizationId: string;
    assessmentId: string;
    studentId: string;
  }): Promise<{ attempt: AssessmentAttemptRecord; questions: any[] }> {
    const assessment = await this.getAssessment(data.organizationId, data.assessmentId);
    if (!assessment) throw new Error("Assessment not found.");

    if (assessment.status !== "published") {
      throw new Error("Assessment is not currently published.");
    }

    // Check attempt limits
    const prevAttempts = await db.query<any>(
      `SELECT attempt_number FROM assessment_attempts WHERE assessment_id = ? AND student_id = ?;`,
      [data.assessmentId, data.studentId]
    );
    if (prevAttempts.length >= assessment.maxAttempts) {
      throw new Error(`Maximum attempts (${assessment.maxAttempts}) reached for this assessment.`);
    }

    // Check student accommodation
    const acc = await this.getAccommodation(data.assessmentId, data.studentId);
    const multiplier = acc?.timeMultiplier || 1.0;
    const extraMinutes = acc?.extraMinutes || 0;
    const effectiveMinutes = Math.round(assessment.durationMinutes * multiplier + extraMinutes);

    const id = `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const attemptNumber = prevAttempts.length + 1;

    await db.execute(
      `INSERT INTO assessment_attempts (
        id, organization_id, assessment_id, student_id, attempt_number,
        started_at, time_limit_minutes, status, responses_json, objective_score,
        subjective_score, total_score, requires_review, results_published, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'in_progress', '[]', 0, 0, 0, 0, 0, ?, ?);`,
      [id, data.organizationId, data.assessmentId, data.studentId, attemptNumber, now, effectiveMinutes, now, now]
    );

    const attempt = (await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, attempt_number as attemptNumber, started_at as startedAt,
              submitted_at as submittedAt, time_limit_minutes as timeLimitMinutes, status,
              responses_json as responsesJson, objective_score as objectiveScore,
              subjective_score as subjectiveScore, total_score as totalScore,
              requires_review as requiresReview, results_published as resultsPublished,
              created_at as createdAt, updated_at as updatedAt
       FROM assessment_attempts WHERE id = ?;`,
      [id]
    )) as AssessmentAttemptRecord;

    // Sanitize questions (strip answer keys)
    const questions = JSON.parse(assessment.questionsJson || "[]").map((q: any) => {
      const { correctAnswer, correctAnswerJson, correct_answer_json, explanation, ...sanitized } = q;
      return sanitized;
    });

    return { attempt, questions };
  }

  public async submitAttempt(data: {
    organizationId: string;
    attemptId: string;
    studentId: string;
    responses: Array<{ questionId: string; answer: any }>;
  }): Promise<AssessmentAttemptRecord> {
    const attempt = await db.queryOne<any>(
      `SELECT * FROM assessment_attempts WHERE id = ? AND organization_id = ?;`,
      [data.attemptId, data.organizationId]
    );
    if (!attempt) throw new Error("Attempt not found.");
    if (attempt.student_id !== data.studentId) throw new Error("Unauthorized attempt submission.");
    if (attempt.status !== "in_progress") throw new Error("Attempt is already submitted.");

    const assessment = await this.getAssessment(data.organizationId, attempt.assessment_id);
    if (!assessment) throw new Error("Assessment not found.");

    const now = Date.now();
    const timeLimitMs = attempt.time_limit_minutes * 60 * 1000;
    // 30-second network grace period
    const isTimedOut = now > attempt.started_at + timeLimitMs + 30000;

    const questions: any[] = JSON.parse(assessment.questionsJson || "[]");
    let objectiveScore = 0;
    let requiresReview = 0;

    for (const q of questions) {
      const userResp = data.responses.find((r) => r.questionId === q.id);
      if (!userResp) continue;

      const rawExpected =
        q.correctAnswer !== undefined
          ? q.correctAnswer
          : q.correctAnswerJson !== undefined
            ? (typeof q.correctAnswerJson === "string" ? JSON.parse(q.correctAnswerJson) : q.correctAnswerJson)
            : undefined;

      if (["multiple_choice", "true_false", "numerical"].includes(q.type)) {
        if (String(userResp.answer).trim().toLowerCase() === String(rawExpected).trim().toLowerCase()) {
          objectiveScore += q.points || 1.0;
        }
      } else if (q.type === "multiple_selection") {
        const expected = Array.isArray(rawExpected) ? rawExpected.sort() : [];
        const actual = Array.isArray(userResp.answer) ? userResp.answer.sort() : [];
        if (JSON.stringify(expected) === JSON.stringify(actual)) {
          objectiveScore += q.points || 1.0;
        }
      } else if (["short_answer", "long_answer", "file_response"].includes(q.type)) {
        // Subjective question requires educator review
        requiresReview = 1;
      }
    }

    const status = isTimedOut ? "timed_out" : (requiresReview ? "submitted" : "graded");
    const resultsPublished = assessment.resultReleasePolicy === "immediate" && !requiresReview ? 1 : 0;

    await db.execute(
      `UPDATE assessment_attempts
       SET submitted_at = ?, status = ?, responses_json = ?, objective_score = ?,
           total_score = ?, requires_review = ?, results_published = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [
        now,
        status,
        JSON.stringify(data.responses),
        objectiveScore,
        objectiveScore,
        requiresReview,
        resultsPublished,
        now,
        data.attemptId,
        data.organizationId,
      ]
    );

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, attempt_number as attemptNumber, started_at as startedAt,
              submitted_at as submittedAt, time_limit_minutes as timeLimitMinutes, status,
              responses_json as responsesJson, objective_score as objectiveScore,
              subjective_score as subjectiveScore, total_score as totalScore,
              requires_review as requiresReview, results_published as resultsPublished,
              created_at as createdAt, updated_at as updatedAt
       FROM assessment_attempts WHERE id = ?;`,
      [data.attemptId]
    );
  }

  public async gradeSubjective(data: {
    organizationId: string;
    attemptId: string;
    subjectiveScore: number;
    educatorId: string;
  }): Promise<AssessmentAttemptRecord> {
    const attempt = await db.queryOne<any>(
      `SELECT * FROM assessment_attempts WHERE id = ? AND organization_id = ?;`,
      [data.attemptId, data.organizationId]
    );
    if (!attempt) throw new Error("Attempt not found.");

    const totalScore = (attempt.objective_score || 0) + data.subjectiveScore;
    const now = Date.now();

    await db.execute(
      `UPDATE assessment_attempts
       SET subjective_score = ?, total_score = ?, requires_review = 0, status = 'graded', updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [data.subjectiveScore, totalScore, now, data.attemptId, data.organizationId]
    );

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, attempt_number as attemptNumber, started_at as startedAt,
              submitted_at as submittedAt, time_limit_minutes as timeLimitMinutes, status,
              responses_json as responsesJson, objective_score as objectiveScore,
              subjective_score as subjectiveScore, total_score as totalScore,
              requires_review as requiresReview, results_published as resultsPublished,
              created_at as createdAt, updated_at as updatedAt
       FROM assessment_attempts WHERE id = ?;`,
      [data.attemptId]
    );
  }

  public async getAttempt(organizationId: string, id: string): Promise<AssessmentAttemptRecord | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assessment_id as assessmentId,
              student_id as studentId, attempt_number as attemptNumber, started_at as startedAt,
              submitted_at as submittedAt, time_limit_minutes as timeLimitMinutes, status,
              responses_json as responsesJson, objective_score as objectiveScore,
              subjective_score as subjectiveScore, total_score as totalScore,
              requires_review as requiresReview, results_published as resultsPublished,
              created_at as createdAt, updated_at as updatedAt
       FROM assessment_attempts WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }
}

export const assessmentService = new AssessmentService();
