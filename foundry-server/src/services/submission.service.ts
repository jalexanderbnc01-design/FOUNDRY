/**
 * Foundry Education Server — Submission Management Service (ES-D02)
 * Handles secure student submissions, multi-attempt tracking, file validation, and revision histories.
 */
import path from "node:path";
import { db } from "../database/index.js";
import { SubmissionRecord } from "../database/schema.js";
import { assignmentService } from "./assignment.service.js";

export interface SubmissionFile {
  name: string;
  sizeBytes: number;
  mimeType: string;
  storageKey?: string;
  url?: string;
}

export class SubmissionService {
  public async submitAssignment(data: {
    organizationId: string;
    assignmentId: string;
    studentId: string;
    submissionType?: string;
    content?: string;
    files?: SubmissionFile[];
    status?: "draft" | "submitted";
  }): Promise<SubmissionRecord> {
    const assignment = await assignmentService.getAssignment(data.organizationId, data.assignmentId);
    if (!assignment) {
      throw new Error("Assignment not found.");
    }

    // 1. Verify student enrollment in section
    const enrollment = await db.queryOne<any>(
      `SELECT id FROM enrollments WHERE section_id = ? AND student_id = ? AND organization_id = ? AND status = 'enrolled';`,
      [assignment.sectionId, data.studentId, data.organizationId]
    );
    if (!enrollment) {
      throw new Error("Student is not enrolled in this section.");
    }

    // 2. Count existing attempts
    const attempts = await db.query<any>(
      `SELECT attempt_number FROM submissions WHERE assignment_id = ? AND student_id = ? ORDER BY attempt_number DESC;`,
      [data.assignmentId, data.studentId]
    );
    const attemptNumber = (attempts[0]?.attempt_number || 0) + 1;
    if (attemptNumber > assignment.maxAttempts) {
      throw new Error(`Maximum submission attempts (${assignment.maxAttempts}) exceeded.`);
    }

    // 3. File validation
    const files = data.files || [];
    const acceptedTypes: string[] = JSON.parse(assignment.acceptedFileTypesJson || "[]");

    const blockedSubmissionExts = new Set(["exe", "sh", "bat", "cmd", "msi", "vbs", "ps1", "dll", "so", "bin", "com", "scr", "jar"]);

    for (const f of files) {
      // Size check
      if (f.sizeBytes > assignment.maxFileSizeBytes) {
        throw new Error(`File '${f.name}' exceeds the maximum allowed size of ${assignment.maxFileSizeBytes} bytes.`);
      }

      // Security: Path traversal protection & filename safety
      const baseName = path.basename(f.name);
      if (f.name.includes("..") || f.name.includes("/") || f.name.includes("\\") || f.name.includes("\0") || baseName !== f.name) {
        throw new Error(`Invalid filename '${f.name}': path traversal not permitted.`);
      }

      // Type check
      const ext = path.extname(f.name).toLowerCase().replace(".", "");
      if (!ext || blockedSubmissionExts.has(ext)) {
        throw new Error(`File type '.${ext || "unknown"}' is not permitted for submissions.`);
      }
      if (acceptedTypes.length > 0 && !acceptedTypes.includes(ext)) {
        throw new Error(`File type '.${ext}' is not permitted. Accepted formats: ${acceptedTypes.join(", ")}`);
      }
    }

    // 4. Check due date and extensions
    const extension = await assignmentService.getExtension(data.assignmentId, data.studentId);
    const effectiveDueDateStr = extension?.extendedDueDate || assignment.dueDate;
    const effectiveDueDate = new Date(effectiveDueDateStr).getTime();
    const now = Date.now();
    const isLate = now > effectiveDueDate ? 1 : 0;

    let subStatus: "draft" | "submitted" | "late" = data.status === "draft" ? "draft" : (isLate ? "late" : "submitted");

    const id = `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    await db.execute(
      `INSERT INTO submissions (
        id, organization_id, assignment_id, student_id, attempt_number,
        submission_type, submission_content, files_json, submitted_at,
        is_late, status, review_status, revision_history_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '[]', ?, ?);`,
      [
        id,
        data.organizationId,
        data.assignmentId,
        data.studentId,
        attemptNumber,
        data.submissionType || "document_upload",
        data.content || null,
        JSON.stringify(files),
        now,
        isLate,
        subStatus,
        now,
        now,
      ]
    );

    return (await this.getSubmission(data.organizationId, id))!;
  }

  public async getSubmission(organizationId: string, id: string): Promise<SubmissionRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, assignment_id as assignmentId,
              student_id as studentId, attempt_number as attemptNumber,
              submission_type as submissionType, submission_content as submissionContent,
              files_json as filesJson, submitted_at as submittedAt, is_late as isLate,
              status, review_status as reviewStatus, revision_history_json as revisionHistoryJson,
              source_system_id as sourceSystemId, external_record_id as externalRecordId,
              provenance_json as provenanceJson, created_at as createdAt, updated_at as updatedAt
       FROM submissions WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as SubmissionRecord | null;
  }

  public async listSubmissionsForAssignment(organizationId: string, assignmentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT sub.*, sp.student_number as studentNumber, u.first_name as firstName, u.last_name as lastName,
              u.display_name as displayName, u.email as email
       FROM submissions sub
       INNER JOIN student_profiles sp ON sp.id = sub.student_id
       INNER JOIN users u ON u.id = sp.user_id
       WHERE sub.assignment_id = ? AND sub.organization_id = ?
       ORDER BY sub.submitted_at DESC;`,
      [assignmentId, organizationId]
    );
  }

  public async updateSubmission(
    organizationId: string,
    id: string,
    updates: Partial<{
      submissionContent: string;
      status: "draft" | "submitted" | "late" | "under_review" | "returned" | "resubmission_requested" | "graded" | "withdrawn";
      reviewStatus: string;
    }>
  ): Promise<SubmissionRecord | null> {
    const existing = await this.getSubmission(organizationId, id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: any[] = [];

    if (updates.submissionContent !== undefined) { fields.push("submission_content = ?"); params.push(updates.submissionContent); }
    if (updates.status !== undefined) { fields.push("status = ?"); params.push(updates.status); }
    if (updates.reviewStatus !== undefined) { fields.push("review_status = ?"); params.push(updates.reviewStatus); }

    fields.push("updated_at = ?");
    params.push(Date.now());
    params.push(id, organizationId);

    await db.execute(
      `UPDATE submissions SET ${fields.join(", ")} WHERE id = ? AND organization_id = ?;`,
      params
    );

    return this.getSubmission(organizationId, id);
  }

  public async returnSubmission(organizationId: string, id: string): Promise<SubmissionRecord | null> {
    return this.updateSubmission(organizationId, id, { status: "returned", reviewStatus: "reviewed" });
  }

  public async requestRevision(organizationId: string, id: string): Promise<SubmissionRecord | null> {
    return this.updateSubmission(organizationId, id, { status: "resubmission_requested", reviewStatus: "revision_needed" });
  }

  public async getStudentSubmissions(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT sub.*, a.title as assignmentTitle, a.due_date as dueDate, a.max_points as maxPoints,
              c.code as courseCode, c.title as courseTitle
       FROM submissions sub
       INNER JOIN assignments a ON a.id = sub.assignment_id
       INNER JOIN courses c ON c.id = a.course_id
       WHERE sub.student_id = ? AND sub.organization_id = ?
       ORDER BY sub.submitted_at DESC;`,
      [studentId, organizationId]
    );
  }

  public async getSubmissionAttempts(organizationId: string, assignmentId: string, studentId: string): Promise<SubmissionRecord[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, assignment_id as assignmentId,
              student_id as studentId, attempt_number as attemptNumber,
              submission_type as submissionType, submission_content as submissionContent,
              files_json as filesJson, submitted_at as submittedAt, is_late as isLate,
              status, review_status as reviewStatus, revision_history_json as revisionHistoryJson,
              created_at as createdAt, updated_at as updatedAt
       FROM submissions WHERE assignment_id = ? AND student_id = ? AND organization_id = ?
       ORDER BY attempt_number ASC;`,
      [assignmentId, studentId, organizationId]
    );
  }
}

export const submissionService = new SubmissionService();
