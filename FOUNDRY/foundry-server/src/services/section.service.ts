/**
 * Foundry Education Server — Class Section & Educator Assignment Service
 * Manages individual course offerings, class rosters, and instructor assignments with RBAC integration.
 */
import { db } from "../database/index.js";
import { ClassSectionRecord } from "../database/schema.js";

export class SectionService {
  public async listSections(organizationId: string, termId?: string): Promise<ClassSectionRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, course_id as courseId, term_id as termId,
             campus_id as campusId, section_code as sectionCode, section_name as sectionName,
             max_enrollment as maxEnrollment, delivery_format as deliveryFormat, location,
             status, start_date as startDate, end_date as endDate, created_at as createdAt, updated_at as updatedAt
      FROM class_sections WHERE organization_id = ? AND status != 'archived'
    `;
    const params: any[] = [organizationId];

    if (termId) {
      query += ` AND term_id = ?`;
      params.push(termId);
    }

    query += ` ORDER BY section_code ASC;`;
    return db.query<ClassSectionRecord>(query, params);
  }

  public async getSectionById(organizationId: string, sectionId: string): Promise<ClassSectionRecord | null> {
    return db.queryOne<ClassSectionRecord>(
      `SELECT id, organization_id as organizationId, course_id as courseId, term_id as termId,
              campus_id as campusId, section_code as sectionCode, section_name as sectionName,
              max_enrollment as maxEnrollment, delivery_format as deliveryFormat, location,
              status, start_date as startDate, end_date as endDate, created_at as createdAt, updated_at as updatedAt
       FROM class_sections WHERE id = ? AND organization_id = ?;`,
      [sectionId, organizationId]
    );
  }

  public async createSection(data: {
    organizationId: string;
    courseId: string;
    termId: string;
    campusId?: string;
    sectionCode: string;
    sectionName: string;
    maxEnrollment?: number;
    deliveryFormat?: string;
    location?: string;
    startDate: string;
    endDate: string;
  }): Promise<ClassSectionRecord> {
    const id = `sec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO class_sections (
        id, organization_id, course_id, term_id, campus_id, section_code, section_name,
        max_enrollment, delivery_format, location, status, start_date, end_date, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.courseId,
        data.termId,
        data.campusId || null,
        data.sectionCode,
        data.sectionName,
        data.maxEnrollment || 35,
        data.deliveryFormat || "in_person",
        data.location || null,
        data.startDate,
        data.endDate,
        now,
        now,
      ]
    );

    return (await this.getSectionById(data.organizationId, id))!;
  }

  public async assignEducator(data: {
    organizationId: string;
    sectionId: string;
    educatorId: string;
    role?: string;
    permissions?: any;
  }): Promise<void> {
    const id = `sedu_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    await db.execute(
      `INSERT OR REPLACE INTO section_educators (id, organization_id, section_id, educator_id, role, permissions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.sectionId,
        data.educatorId,
        data.role || "primary_instructor",
        JSON.stringify(data.permissions || { roster: true, grades: true }),
        Date.now(),
      ]
    );
  }

  public async removeEducator(organizationId: string, sectionId: string, educatorId: string): Promise<boolean> {
    const res = await db.execute(
      "DELETE FROM section_educators WHERE section_id = ? AND educator_id = ? AND organization_id = ?;",
      [sectionId, educatorId, organizationId]
    );
    return res.changes > 0;
  }

  public async listEducatorsForSection(organizationId: string, sectionId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT se.id, se.role, se.permissions_json as permissionsJson,
              ep.id as educatorProfileId, ep.employee_number as employeeNumber, ep.department,
              u.email, u.first_name as firstName, u.last_name as lastName, u.display_name as displayName
       FROM section_educators se
       INNER JOIN educator_profiles ep ON ep.id = se.educator_id
       INNER JOIN users u ON u.id = ep.user_id
       WHERE se.section_id = ? AND se.organization_id = ?;`,
      [sectionId, organizationId]
    );
  }

  public async listRosterForSection(organizationId: string, sectionId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT en.id as enrollmentId, en.status as enrollmentStatus, en.enrolled_at as enrolledAt,
              sp.id as studentProfileId, sp.student_number as studentNumber, sp.program, sp.grade_level as gradeLevel,
              u.email, u.first_name as firstName, u.last_name as lastName, u.display_name as displayName
       FROM enrollments en
       INNER JOIN student_profiles sp ON sp.id = en.student_id
       INNER JOIN users u ON u.id = sp.user_id
       WHERE en.section_id = ? AND en.organization_id = ? AND en.status = 'enrolled';`,
      [sectionId, organizationId]
    );
  }

  public async listClassesForEducator(organizationId: string, educatorUserId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT cs.*, se.role, c.code as courseCode, c.title as courseTitle
       FROM section_educators se
       INNER JOIN educator_profiles ep ON ep.id = se.educator_id
       INNER JOIN class_sections cs ON cs.id = se.section_id
       INNER JOIN courses c ON c.id = cs.course_id
       WHERE ep.user_id = ? AND se.organization_id = ?;`,
      [educatorUserId, organizationId]
    );
  }

  public async isEducatorAssigned(organizationId: string, sectionId: string, educatorUserId: string): Promise<boolean> {
    const row = await db.queryOne<{ id: string }>(
      `SELECT se.id
       FROM section_educators se
       INNER JOIN educator_profiles ep ON ep.id = se.educator_id
       WHERE se.section_id = ? AND se.organization_id = ? AND ep.user_id = ?;`,
      [sectionId, organizationId, educatorUserId]
    );
    return Boolean(row);
  }
}

export const sectionService = new SectionService();
