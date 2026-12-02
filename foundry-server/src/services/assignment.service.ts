/**
 * Foundry Education Server — Assignment Management Service (ES-D01)
 * Manages academic coursework, publications, extensions, and deadline queries.
 */
import { db } from "../database/index.js";
import { AssignmentRecord, AssignmentExtensionRecord } from "../database/schema.js";
import { calendarService } from "./calendar.service.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

export class AssignmentService {
  public async createAssignment(data: {
    organizationId: string;
    sectionId: string;
    courseId: string;
    termId: string;
    educatorId: string;
    title: string;
    description?: string;
    instructions?: string;
    assignmentType?: string;
    learningObjectives?: any[];
    curriculumModuleId?: string;
    gradingCategoryId?: string;
    maxPoints?: number;
    rubricId?: string;
    publicationDate?: string;
    availableDate?: string;
    dueDate: string;
    closingDate?: string;
    submissionRequirements?: any;
    acceptedFileTypes?: string[];
    maxFileSizeBytes?: number;
    maxAttempts?: number;
    latePolicy?: any;
    attachments?: any[];
    status?: "draft" | "scheduled" | "published" | "open" | "closed" | "cancelled" | "archived";
    sourceSystemId?: string;
    externalRecordId?: string;
    provenance?: any;
  }): Promise<AssignmentRecord> {
    const id = `asg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO assignments (
        id, organization_id, section_id, course_id, term_id, educator_id,
        title, description, instructions, assignment_type, learning_objectives_json,
        curriculum_module_id, grading_category_id, max_points, rubric_id,
        publication_date, available_date, due_date, closing_date,
        submission_requirements_json, accepted_file_types_json, max_file_size_bytes,
        max_attempts, late_policy_json, attachments_json, status,
        source_system_id, external_record_id, provenance_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.sectionId,
        data.courseId,
        data.termId,
        data.educatorId,
        data.title,
        data.description || null,
        data.instructions || null,
        data.assignmentType || "homework",
        JSON.stringify(data.learningObjectives || []),
        data.curriculumModuleId || null,
        data.gradingCategoryId || null,
        data.maxPoints ?? 100.0,
        data.rubricId || null,
        data.publicationDate || null,
        data.availableDate || null,
        data.dueDate,
        data.closingDate || null,
        JSON.stringify(data.submissionRequirements || {}),
        JSON.stringify(data.acceptedFileTypes || ["pdf", "txt", "docx", "png", "jpg"]),
        data.maxFileSizeBytes ?? 20971520,
        data.maxAttempts ?? 3,
        JSON.stringify(data.latePolicy || { allowLate: true, penaltyPercentPerDay: 10 }),
        JSON.stringify(data.attachments || []),
        data.status || "draft",
        data.sourceSystemId || null,
        data.externalRecordId || null,
        JSON.stringify(data.provenance || {}),
        now,
        now,
      ]
    );

    const created = (await this.getAssignment(data.organizationId, id))!;
    await this.emitStageEHooks(created, created.status === "published" || created.status === "open");
    return created;
  }

  private async emitStageEHooks(record: AssignmentRecord, notifyStudents = false): Promise<void> {
    if (record.status === "cancelled" || record.status === "archived") {
      await calendarService.cancelSourceEvent(record.organizationId, "assignment", record.id);
      await syncService.recordEvent({
        organizationId: record.organizationId,
        entityType: "assignment",
        entityId: record.id,
        action: record.status === "archived" ? "archive" : "delete",
        payload: { id: record.id, status: record.status, sectionId: record.sectionId },
        accessScope: "section",
        scopeId: record.sectionId,
      });
      return;
    }

    if (record.status === "published" || record.status === "open" || record.status === "closed") {
      await calendarService.upsertSourceEvent({
        organizationId: record.organizationId,
        eventSource: "assignment_deadline",
        eventType: "assignment_due",
        sectionId: record.sectionId,
        title: `Due: ${record.title}`,
        description: record.description || "Assignment deadline",
        startTime: `${record.dueDate}T09:00:00Z`,
        endTime: `${record.dueDate}T23:59:59Z`,
        audienceScope: "section",
        audienceId: record.sectionId,
        sourceRecordType: "assignment",
        sourceRecordId: record.id,
        status: "active",
        createdBy: record.educatorId,
      });

      await syncService.recordEvent({
        organizationId: record.organizationId,
        entityType: "assignment",
        entityId: record.id,
        action: "upsert",
        payload: record,
        accessScope: "section",
        scopeId: record.sectionId,
      });

      if (notifyStudents) {
        await notificationService.notifySectionEnrolledStudents(record.organizationId, record.sectionId, {
          category: "assignment",
          eventType: "assignment.published",
          title: `Assignment Published: ${record.title}`,
          description: `Due ${record.dueDate}`,
          sourceType: "assignment",
          sourceId: record.id,
          dedupePrefix: `asg:${record.id}:pub`,
        });
      }
    }
  }

  public async getAssignment(organizationId: string, id: string): Promise<AssignmentRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              course_id as courseId, term_id as termId, educator_id as educatorId,
              title, description, instructions, assignment_type as assignmentType,
              learning_objectives_json as learningObjectivesJson,
              curriculum_module_id as curriculumModuleId, grading_category_id as gradingCategoryId,
              max_points as maxPoints, rubric_id as rubricId,
              publication_date as publicationDate, available_date as availableDate,
              due_date as dueDate, closing_date as closingDate,
              submission_requirements_json as submissionRequirementsJson,
              accepted_file_types_json as acceptedFileTypesJson,
              max_file_size_bytes as maxFileSizeBytes, max_attempts as maxAttempts,
              late_policy_json as latePolicyJson, attachments_json as attachmentsJson,
              status, source_system_id as sourceSystemId, external_record_id as externalRecordId,
              provenance_json as provenanceJson, created_at as createdAt, updated_at as updatedAt
       FROM assignments WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as AssignmentRecord | null;
  }

  public async updateAssignment(
    organizationId: string,
    id: string,
    updates: Partial<{
      title: string;
      description: string;
      instructions: string;
      assignmentType: string;
      maxPoints: number;
      rubricId: string;
      publicationDate: string;
      availableDate: string;
      dueDate: string;
      closingDate: string;
      maxAttempts: number;
      status: "draft" | "scheduled" | "published" | "open" | "closed" | "cancelled" | "archived";
    }>
  ): Promise<AssignmentRecord | null> {
    const existing = await this.getAssignment(organizationId, id);
    if (!existing) return null;

    const fields: string[] = [];
    const params: any[] = [];

    if (updates.title !== undefined) { fields.push("title = ?"); params.push(updates.title); }
    if (updates.description !== undefined) { fields.push("description = ?"); params.push(updates.description); }
    if (updates.instructions !== undefined) { fields.push("instructions = ?"); params.push(updates.instructions); }
    if (updates.assignmentType !== undefined) { fields.push("assignment_type = ?"); params.push(updates.assignmentType); }
    if (updates.maxPoints !== undefined) { fields.push("max_points = ?"); params.push(updates.maxPoints); }
    if (updates.rubricId !== undefined) { fields.push("rubric_id = ?"); params.push(updates.rubricId); }
    if (updates.publicationDate !== undefined) { fields.push("publication_date = ?"); params.push(updates.publicationDate); }
    if (updates.availableDate !== undefined) { fields.push("available_date = ?"); params.push(updates.availableDate); }
    if (updates.dueDate !== undefined) { fields.push("due_date = ?"); params.push(updates.dueDate); }
    if (updates.closingDate !== undefined) { fields.push("closing_date = ?"); params.push(updates.closingDate); }
    if (updates.maxAttempts !== undefined) { fields.push("max_attempts = ?"); params.push(updates.maxAttempts); }
    if (updates.status !== undefined) { fields.push("status = ?"); params.push(updates.status); }

    fields.push("updated_at = ?");
    params.push(Date.now());

    params.push(id, organizationId);

    await db.execute(
      `UPDATE assignments SET ${fields.join(", ")} WHERE id = ? AND organization_id = ?;`,
      params
    );

    const updated = (await this.getAssignment(organizationId, id))!;
    const becamePublished =
      (updates.status === "published" || updates.status === "open") &&
      existing.status !== "published" &&
      existing.status !== "open";
    await this.emitStageEHooks(updated, becamePublished);
    return updated;
  }

  public async listSectionAssignments(
    organizationId: string,
    sectionId: string,
    isStudent = false
  ): Promise<AssignmentRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, section_id as sectionId,
             course_id as courseId, term_id as termId, educator_id as educatorId,
             title, description, instructions, assignment_type as assignmentType,
             learning_objectives_json as learningObjectivesJson,
             curriculum_module_id as curriculumModuleId, grading_category_id as gradingCategoryId,
             max_points as maxPoints, rubric_id as rubricId,
             publication_date as publicationDate, available_date as availableDate,
             due_date as dueDate, closing_date as closingDate,
             submission_requirements_json as submissionRequirementsJson,
             accepted_file_types_json as acceptedFileTypesJson,
             max_file_size_bytes as maxFileSizeBytes, max_attempts as maxAttempts,
             late_policy_json as latePolicyJson, attachments_json as attachmentsJson,
             status, source_system_id as sourceSystemId, external_record_id as externalRecordId,
             provenance_json as provenanceJson, created_at as createdAt, updated_at as updatedAt
      FROM assignments WHERE organization_id = ? AND section_id = ?
    `;
    const params: any[] = [organizationId, sectionId];

    if (isStudent) {
      query += ` AND status IN ('published', 'open', 'closed')`;
    }

    query += ` ORDER BY due_date ASC;`;
    return db.query<AssignmentRecord>(query, params);
  }

  public async setAssignmentStatus(
    organizationId: string,
    id: string,
    status: "draft" | "scheduled" | "published" | "open" | "closed" | "cancelled" | "archived"
  ): Promise<AssignmentRecord | null> {
    return this.updateAssignment(organizationId, id, { status });
  }

  public async createExtension(data: {
    organizationId: string;
    assignmentId: string;
    studentId: string;
    extendedDueDate: string;
    reason?: string;
    grantedBy: string;
  }): Promise<AssignmentExtensionRecord> {
    const id = `ext_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT OR REPLACE INTO assignment_extensions (id, organization_id, assignment_id, student_id, extended_due_date, reason, granted_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [id, data.organizationId, data.assignmentId, data.studentId, data.extendedDueDate, data.reason || null, data.grantedBy, now]
    );

    return db.queryOne<AssignmentExtensionRecord>(
      `SELECT id, organization_id as organizationId, assignment_id as assignmentId,
              student_id as studentId, extended_due_date as extendedDueDate,
              reason, granted_by as grantedBy, created_at as createdAt
       FROM assignment_extensions WHERE assignment_id = ? AND student_id = ?;`,
      [data.assignmentId, data.studentId]
    ) as any;
  }

  public async getExtension(assignmentId: string, studentId: string): Promise<AssignmentExtensionRecord | null> {
    return db.queryOne<AssignmentExtensionRecord>(
      `SELECT id, organization_id as organizationId, assignment_id as assignmentId,
              student_id as studentId, extended_due_date as extendedDueDate,
              reason, granted_by as grantedBy, created_at as createdAt
       FROM assignment_extensions WHERE assignment_id = ? AND student_id = ?;`,
      [assignmentId, studentId]
    );
  }

  public async getStudentAssignments(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT a.*, sec.section_code as sectionCode, c.code as courseCode, c.title as courseTitle,
              ext.extended_due_date as extendedDueDate,
              (SELECT sub.status FROM submissions sub WHERE sub.assignment_id = a.id AND sub.student_id = ? ORDER BY sub.attempt_number DESC LIMIT 1) as submissionStatus
       FROM enrollments en
       INNER JOIN class_sections sec ON sec.id = en.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       INNER JOIN assignments a ON a.section_id = sec.id
       LEFT JOIN assignment_extensions ext ON ext.assignment_id = a.id AND ext.student_id = ?
       WHERE en.student_id = ? AND en.organization_id = ? AND en.status = 'enrolled'
         AND a.status IN ('published', 'open', 'closed')
       ORDER BY a.due_date ASC;`,
      [studentId, studentId, studentId, organizationId]
    );
  }

  public async getStudentDeadlines(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT a.id, a.title, COALESCE(ext.extended_due_date, a.due_date) as dueDate,
              a.status, a.max_points as maxPoints, sec.section_code as sectionCode, c.code as courseCode
       FROM enrollments en
       INNER JOIN class_sections sec ON sec.id = en.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       INNER JOIN assignments a ON a.section_id = sec.id
       LEFT JOIN assignment_extensions ext ON ext.assignment_id = a.id AND ext.student_id = ?
       WHERE en.student_id = ? AND en.organization_id = ? AND en.status = 'enrolled'
         AND a.status IN ('published', 'open')
       ORDER BY dueDate ASC;`,
      [studentId, studentId, organizationId]
    );
  }

  public async getSubmissionStats(organizationId: string, assignmentId: string): Promise<any> {
    const assignment = await this.getAssignment(organizationId, assignmentId);
    if (!assignment) return null;

    const totalEnrolled = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM enrollments WHERE section_id = ? AND status = 'enrolled';`,
      [assignment.sectionId]
    ))?.count || 0;

    const submissionRows = await db.query<any>(
      `SELECT student_id, is_late, status FROM submissions WHERE assignment_id = ?;`,
      [assignmentId]
    );

    const submittedCount = new Set(submissionRows.map((s) => s.student_id)).size;
    const lateCount = submissionRows.filter((s) => s.is_late === 1).length;

    const grades = await db.query<any>(
      `SELECT points_earned FROM gradebook_entries WHERE assignment_id = ? AND points_earned IS NOT NULL;`,
      [assignmentId]
    );

    const gradedCount = grades.length;
    const totalPoints = grades.reduce((acc, g) => acc + g.points_earned, 0);
    const averageScore = gradedCount > 0 ? Number((totalPoints / gradedCount).toFixed(2)) : 0;

    return {
      assignmentId,
      totalEnrolled,
      submittedCount,
      gradedCount,
      lateCount,
      averageScore,
      maxPoints: assignment.maxPoints,
    };
  }
}

export const assignmentService = new AssignmentService();
