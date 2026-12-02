/**
 * Foundry Education Server — Academic Feedback Management Service (ES-D06)
 * Handles instructor feedback, private pedagogical notes, revision requests, and student visibility filters.
 */
import { db } from "../database/index.js";
import { AcademicFeedbackRecord } from "../database/schema.js";

export class FeedbackService {
  public async createFeedback(data: {
    organizationId: string;
    submissionId: string;
    studentId: string;
    educatorId: string;
    feedbackType?: "written" | "criterion" | "revision_request" | "private_note";
    content: string;
    attachments?: any[];
    isPublished?: boolean;
  }): Promise<AcademicFeedbackRecord> {
    const id = `fb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const isPrivate = data.feedbackType === "private_note";
    const isPublished = isPrivate ? 0 : (data.isPublished ? 1 : 0);
    const publishedAt = isPublished ? now : null;

    await db.execute(
      `INSERT INTO academic_feedback (
        id, organization_id, submission_id, student_id, educator_id,
        feedback_type, content, attachments_json, is_published, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.submissionId,
        data.studentId,
        data.educatorId,
        data.feedbackType || "written",
        data.content,
        JSON.stringify(data.attachments || []),
        isPublished,
        publishedAt,
        now,
        now,
      ]
    );

    return (await this.getFeedback(data.organizationId, id))!;
  }

  public async getFeedback(organizationId: string, id: string): Promise<AcademicFeedbackRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, submission_id as submissionId,
              student_id as studentId, educator_id as educatorId,
              feedback_type as feedbackType, content, attachments_json as attachmentsJson,
              is_published as isPublished, published_at as publishedAt,
              created_at as createdAt, updated_at as updatedAt
       FROM academic_feedback WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as AcademicFeedbackRecord | null;
  }

  public async publishFeedback(organizationId: string, id: string): Promise<AcademicFeedbackRecord | null> {
    const existing = await this.getFeedback(organizationId, id);
    if (!existing) return null;
    if (existing.feedbackType === "private_note") {
      throw new Error("Private educator notes cannot be published to students.");
    }

    const now = Date.now();
    await db.execute(
      `UPDATE academic_feedback SET is_published = 1, published_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [now, now, id, organizationId]
    );

    return this.getFeedback(organizationId, id);
  }

  public async updateFeedback(
    organizationId: string,
    id: string,
    updates: { content?: string; isPublished?: boolean }
  ): Promise<AcademicFeedbackRecord | null> {
    const existing = await this.getFeedback(organizationId, id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: any[] = [];

    if (updates.content !== undefined) {
      fields.push("content = ?");
      params.push(updates.content);
    }
    if (updates.isPublished !== undefined && existing.feedbackType !== "private_note") {
      fields.push("is_published = ?");
      params.push(updates.isPublished ? 1 : 0);
      if (updates.isPublished) {
        fields.push("published_at = ?");
        params.push(Date.now());
      }
    }

    fields.push("updated_at = ?");
    params.push(Date.now());
    params.push(id, organizationId);

    await db.execute(
      `UPDATE academic_feedback SET ${fields.join(", ")} WHERE id = ? AND organization_id = ?;`,
      params
    );

    return this.getFeedback(organizationId, id);
  }

  public async listFeedbackForSubmission(
    organizationId: string,
    submissionId: string,
    isStudent = false
  ): Promise<AcademicFeedbackRecord[]> {
    let query = `
      SELECT fb.id, fb.organization_id as organizationId, fb.submission_id as submissionId,
             fb.student_id as studentId, fb.educator_id as educatorId,
             fb.feedback_type as feedbackType, fb.content, fb.attachments_json as attachmentsJson,
             fb.is_published as isPublished, fb.published_at as publishedAt,
             fb.created_at as createdAt, fb.updated_at as updatedAt,
             u.display_name as educatorName
      FROM academic_feedback fb
      INNER JOIN users u ON u.id = fb.educator_id
      WHERE fb.submission_id = ? AND fb.organization_id = ?
    `;
    const params: any[] = [submissionId, organizationId];

    if (isStudent) {
      query += ` AND fb.is_published = 1 AND fb.feedback_type != 'private_note'`;
    }

    query += ` ORDER BY fb.created_at ASC;`;
    return db.query<any>(query, params);
  }

  public async getStudentAllFeedback(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT fb.*, a.title as assignmentTitle, c.code as courseCode, c.title as courseTitle,
              u.display_name as educatorName
       FROM academic_feedback fb
       INNER JOIN submissions sub ON sub.id = fb.submission_id
       INNER JOIN assignments a ON a.id = sub.assignment_id
       INNER JOIN courses c ON c.id = a.course_id
       INNER JOIN users u ON u.id = fb.educator_id
       WHERE fb.student_id = ? AND fb.organization_id = ?
         AND fb.is_published = 1 AND fb.feedback_type != 'private_note'
       ORDER BY fb.published_at DESC;`,
      [studentId, organizationId]
    );
  }
}

export const feedbackService = new FeedbackService();
