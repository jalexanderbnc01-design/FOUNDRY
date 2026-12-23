/**
 * Foundry Education Server — Course Catalog Service
 * Manages reusable course definitions, prerequisites, circular reference checks, and search.
 */
import { db } from "../database/index.js";
import { CourseRecord } from "../database/schema.js";

export class CourseService {
  public async listCourses(
    organizationId: string,
    options: { search?: string; departmentId?: string; level?: string; limit?: number; offset?: number } = {}
  ): Promise<CourseRecord[]> {
    const limit = options.limit || 50;
    const offset = options.offset || 0;
    let query = `
      SELECT id, organization_id as organizationId, department_id as departmentId,
             code, title, description, academic_level as academicLevel,
             credit_value as creditValue, instructional_hours as instructionalHours,
             delivery_format as deliveryFormat, status, created_at as createdAt, updated_at as updatedAt
      FROM courses WHERE organization_id = ? AND status != 'archived'
    `;
    const params: any[] = [organizationId];

    if (options.departmentId) {
      query += ` AND department_id = ?`;
      params.push(options.departmentId);
    }

    if (options.level) {
      query += ` AND academic_level = ?`;
      params.push(options.level);
    }

    if (options.search) {
      query += ` AND (code LIKE ? OR title LIKE ? OR description LIKE ?)`;
      const term = `%${options.search}%`;
      params.push(term, term, term);
    }

    query += ` ORDER BY code ASC LIMIT ? OFFSET ?;`;
    params.push(limit, offset);

    return db.query<CourseRecord>(query, params);
  }

  public async getCourseById(organizationId: string, courseId: string): Promise<CourseRecord | null> {
    return db.queryOne<CourseRecord>(
      `SELECT id, organization_id as organizationId, department_id as departmentId,
              code, title, description, academic_level as academicLevel,
              credit_value as creditValue, instructional_hours as instructionalHours,
              delivery_format as deliveryFormat, status, created_at as createdAt, updated_at as updatedAt
       FROM courses WHERE id = ? AND organization_id = ?;`,
      [courseId, organizationId]
    );
  }

  public async createCourse(data: {
    organizationId: string;
    departmentId?: string;
    code: string;
    title: string;
    description?: string;
    academicLevel?: string;
    creditValue?: number;
    instructionalHours?: number;
    deliveryFormat?: string;
  }): Promise<CourseRecord> {
    const existing = await db.queryOne<any>("SELECT id FROM courses WHERE organization_id = ? AND code = ?;", [data.organizationId, data.code]);
    if (existing) {
      throw new Error(`Course with code '${data.code}' already exists in this institution.`);
    }

    const id = `crs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO courses (
        id, organization_id, department_id, code, title, description,
        academic_level, credit_value, instructional_hours, delivery_format, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.departmentId || null,
        data.code,
        data.title,
        data.description || null,
        data.academicLevel || "undergraduate",
        data.creditValue || 3.0,
        data.instructionalHours || 45,
        data.deliveryFormat || "in_person",
        now,
        now,
      ]
    );

    return (await this.getCourseById(data.organizationId, id))!;
  }

  public async addPrerequisite(organizationId: string, courseId: string, prerequisiteCourseId: string): Promise<void> {
    if (courseId === prerequisiteCourseId) {
      throw new Error("Circular prerequisite: A course cannot be a prerequisite of itself.");
    }

    const course = await this.getCourseById(organizationId, courseId);
    const prereq = await this.getCourseById(organizationId, prerequisiteCourseId);
    if (!course || !prereq) {
      throw new Error("Course or prerequisite course not found.");
    }

    // Check inverse to prevent simple circularity (A -> B and B -> A)
    const inverse = await db.queryOne<any>(
      "SELECT id FROM course_prerequisites WHERE course_id = ? AND prerequisite_course_id = ?;",
      [prerequisiteCourseId, courseId]
    );
    if (inverse) {
      throw new Error("Circular prerequisite detected: Prerequisite loop between courses.");
    }

    const id = `prereq_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    await db.execute(
      "INSERT OR IGNORE INTO course_prerequisites (id, course_id, prerequisite_course_id, created_at) VALUES (?, ?, ?, ?);",
      [id, courseId, prerequisiteCourseId, Date.now()]
    );
  }

  public async listPrerequisites(organizationId: string, courseId: string): Promise<CourseRecord[]> {
    return db.query<CourseRecord>(
      `SELECT c.id, c.organization_id as organizationId, c.department_id as departmentId,
              c.code, c.title, c.description, c.academic_level as academicLevel,
              c.credit_value as creditValue, c.instructional_hours as instructionalHours,
              c.delivery_format as deliveryFormat, c.status, c.created_at as createdAt, c.updated_at as updatedAt
       FROM course_prerequisites cp
       INNER JOIN courses c ON c.id = cp.prerequisite_course_id
       WHERE cp.course_id = ? AND c.organization_id = ?;`,
      [courseId, organizationId]
    );
  }

  public async archiveCourse(organizationId: string, courseId: string): Promise<boolean> {
    const res = await db.execute(
      "UPDATE courses SET status = 'archived', updated_at = ? WHERE id = ? AND organization_id = ?;",
      [Date.now(), courseId, organizationId]
    );
    return res.changes > 0;
  }
}

export const courseService = new CourseService();
