/**
 * Foundry Education Server — Student Information Service
 * Manages authorized student profiles, pagination, search, filters, and account lifecycle.
 */
import { db } from "../database/index.js";
import { StudentProfileRecord } from "../database/schema.js";
import { hashPassword } from "../security/passwords.js";

export interface StudentFullProfile extends StudentProfileRecord {
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarUrl?: string | null;
  institutionName?: string;
}

export class StudentService {
  private readonly baseSelect = `
    SELECT
      sp.id,
      sp.user_id as userId,
      sp.organization_id as organizationId,
      sp.student_number as studentNumber,
      sp.program,
      sp.grade_level as gradeLevel,
      sp.enrollment_status as enrollmentStatus,
      sp.cohort_year as cohortYear,
      sp.created_at as createdAt,
      sp.updated_at as updatedAt,
      u.email,
      u.first_name as firstName,
      u.last_name as lastName,
      u.display_name as displayName,
      u.avatar_url as avatarUrl,
      o.name as institutionName
    FROM student_profiles sp
    INNER JOIN users u ON u.id = sp.user_id
    INNER JOIN organizations o ON o.id = sp.organization_id
  `;

  public async getStudentByUserId(userId: string): Promise<StudentFullProfile | null> {
    return db.queryOne<StudentFullProfile>(
      `${this.baseSelect} WHERE sp.user_id = ?;`,
      [userId]
    );
  }

  public async getStudentById(organizationId: string, studentProfileId: string): Promise<StudentFullProfile | null> {
    return db.queryOne<StudentFullProfile>(
      `${this.baseSelect} WHERE sp.id = ? AND sp.organization_id = ?;`,
      [studentProfileId, organizationId]
    );
  }

  public async listStudents(
    organizationId: string,
    options: {
      limit?: number;
      offset?: number;
      search?: string;
      status?: string;
      program?: string;
    } = {}
  ): Promise<StudentFullProfile[]> {
    const limit = options.limit || 50;
    const offset = options.offset || 0;
    let query = `${this.baseSelect} WHERE sp.organization_id = ?`;
    const params: any[] = [organizationId];

    if (options.status) {
      query += ` AND sp.enrollment_status = ?`;
      params.push(options.status);
    }

    if (options.program) {
      query += ` AND sp.program = ?`;
      params.push(options.program);
    }

    if (options.search) {
      query += ` AND (u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ? OR sp.student_number LIKE ?)`;
      const term = `%${options.search}%`;
      params.push(term, term, term, term);
    }

    query += ` ORDER BY u.last_name ASC, u.first_name ASC LIMIT ? OFFSET ?;`;
    params.push(limit, offset);

    return db.query<StudentFullProfile>(query, params);
  }

  public async createStudent(data: {
    organizationId: string;
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    studentNumber: string;
    program: string;
    gradeLevel: string;
    cohortYear?: number;
  }): Promise<StudentFullProfile> {
    const userId = `usr_stu_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const profileId = `prof_stu_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const passwordHash = await hashPassword(data.password);
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
        [userId, data.organizationId, data.email, passwordHash, data.firstName, data.lastName, `${data.firstName} ${data.lastName}`, now, now]
      );
      await db.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, 'role_student', ?);`,
        [userId, now]
      );
      await db.execute(
        `INSERT INTO student_profiles (id, user_id, organization_id, student_number, program, grade_level, enrollment_status, cohort_year, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?);`,
        [profileId, userId, data.organizationId, data.studentNumber, data.program, data.gradeLevel, data.cohortYear || 2026, now, now]
      );
    });

    return (await this.getStudentById(data.organizationId, profileId))!;
  }

  public async updateStudent(organizationId: string, studentId: string, patch: any): Promise<StudentFullProfile | null> {
    const student = await this.getStudentById(organizationId, studentId);
    if (!student) return null;

    const program = patch.program !== undefined ? patch.program : student.program;
    const gradeLevel = patch.gradeLevel !== undefined ? patch.gradeLevel : student.gradeLevel;
    const enrollmentStatus = patch.enrollmentStatus !== undefined ? patch.enrollmentStatus : student.enrollmentStatus;
    const now = Date.now();

    await db.execute(
      `UPDATE student_profiles SET program = ?, grade_level = ?, enrollment_status = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [program, gradeLevel, enrollmentStatus, now, studentId, organizationId]
    );

    return this.getStudentById(organizationId, studentId);
  }

  public async setEnrollmentStatus(organizationId: string, studentId: string, status: "active" | "suspended" | "graduated" | "leave_of_absence"): Promise<boolean> {
    const res = await db.execute(
      `UPDATE student_profiles SET enrollment_status = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [status, Date.now(), studentId, organizationId]
    );
    return res.changes > 0;
  }
}

export const studentService = new StudentService();
