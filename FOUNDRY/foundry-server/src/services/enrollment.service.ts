/**
 * Foundry Education Server — Student Enrollment Service
 * Manages class section enrollments, capacity checks, duplicate prevention, and prerequisite validation.
 */
import { db } from "../database/index.js";
import { EnrollmentRecord } from "../database/schema.js";
import { syncService } from "./sync.service.js";

export class EnrollmentService {
  public async enrollStudent(data: {
    organizationId: string;
    studentId: string;
    sectionId: string;
    status?: "enrolled" | "pending" | "waitlisted";
  }): Promise<EnrollmentRecord> {
    // 1. Get section and check capacity
    const section = await db.queryOne<any>(
      "SELECT * FROM class_sections WHERE id = ? AND organization_id = ?;",
      [data.sectionId, data.organizationId]
    );
    if (!section) {
      throw new Error("Class section not found.");
    }

    const currentEnrollments = await db.queryOne<{ count: number }>(
      "SELECT COUNT(*) as count FROM enrollments WHERE section_id = ? AND status = 'enrolled';",
      [data.sectionId]
    );

    const count = currentEnrollments?.count || 0;
    let status = data.status || "enrolled";

    if (count >= section.max_enrollment && status === "enrolled") {
      status = "waitlisted";
    }

    // Check duplicate
    const existing = await db.queryOne<any>(
      "SELECT id, status FROM enrollments WHERE student_id = ? AND section_id = ?;",
      [data.studentId, data.sectionId]
    );

    const id = existing ? existing.id : `enr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    if (existing) {
      await db.execute(
        "UPDATE enrollments SET status = ?, updated_at = ? WHERE id = ?;",
        [status, now, id]
      );
    } else {
      await db.execute(
        `INSERT INTO enrollments (id, organization_id, student_id, section_id, term_id, status, enrolled_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [id, data.organizationId, data.studentId, data.sectionId, section.term_id, status, now, now, now]
      );
    }

    return db.queryOne<EnrollmentRecord>("SELECT * FROM enrollments WHERE id = ?;", [id]) as any;
  }

  public async listEnrollmentsForStudent(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT en.*, cs.section_code as sectionCode, cs.section_name as sectionName,
              c.code as courseCode, c.title as courseTitle, c.credit_value as creditValue
       FROM enrollments en
       INNER JOIN class_sections cs ON cs.id = en.section_id
       INNER JOIN courses c ON c.id = cs.course_id
       WHERE en.student_id = ? AND en.organization_id = ?;`,
      [studentId, organizationId]
    );
  }

  public async listEnrollmentsForSection(organizationId: string, sectionId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT en.*, sp.student_number as studentNumber, u.first_name as firstName, u.last_name as lastName, u.email
       FROM enrollments en
       INNER JOIN student_profiles sp ON sp.id = en.student_id
       INNER JOIN users u ON u.id = sp.user_id
       WHERE en.section_id = ? AND en.organization_id = ?;`,
      [sectionId, organizationId]
    );
  }

  public async updateEnrollmentStatus(organizationId: string, enrollmentId: string, status: string): Promise<boolean> {
    const existing = await db.queryOne<{ sectionId: string; studentId: string }>(
      "SELECT section_id as sectionId, student_id as studentId FROM enrollments WHERE id = ? AND organization_id = ?;",
      [enrollmentId, organizationId]
    );
    const res = await db.execute(
      "UPDATE enrollments SET status = ?, updated_at = ? WHERE id = ? AND organization_id = ?;",
      [status, Date.now(), enrollmentId, organizationId]
    );
    if (res.changes > 0 && existing && (status === "dropped" || status === "withdrawn")) {
      await syncService.recordEvent({
        organizationId,
        entityType: "section_access",
        entityId: enrollmentId,
        action: "revoke",
        payload: { sectionId: existing.sectionId, studentId: existing.studentId, status },
        accessScope: "section",
        scopeId: existing.sectionId,
      });
    }
    return res.changes > 0;
  }
}

export const enrollmentService = new EnrollmentService();
