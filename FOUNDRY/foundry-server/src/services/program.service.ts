/**
 * Foundry Education Server — Academic Program Service
 * Manages academic programs and student-program associations.
 */
import { db } from "../database/index.js";

export class ProgramService {
  public async listPrograms(organizationId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, department_id as departmentId,
              name, code, description, program_type as programType,
              required_credits as requiredCredits, estimated_duration as estimatedDuration,
              status, created_at as createdAt, updated_at as updatedAt
       FROM academic_programs WHERE organization_id = ? ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async getProgramById(organizationId: string, programId: string): Promise<any | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, department_id as departmentId,
              name, code, description, program_type as programType,
              required_credits as requiredCredits, estimated_duration as estimatedDuration,
              status, created_at as createdAt, updated_at as updatedAt
       FROM academic_programs WHERE id = ? AND organization_id = ?;`,
      [programId, organizationId]
    );
  }

  public async createProgram(data: {
    organizationId: string;
    departmentId?: string;
    name: string;
    code: string;
    description?: string;
    programType?: string;
    requiredCredits?: number;
    estimatedDuration?: string;
  }): Promise<any> {
    const id = `prog_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO academic_programs (
        id, organization_id, department_id, name, code, description,
        program_type, required_credits, estimated_duration, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.departmentId || null,
        data.name,
        data.code,
        data.description || null,
        data.programType || "bachelors",
        data.requiredCredits || 120.0,
        data.estimatedDuration || "4 years",
        now,
        now,
      ]
    );

    return this.getProgramById(data.organizationId, id);
  }

  public async listStudentsInProgram(organizationId: string, programId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT sp.*, u.email, u.first_name as firstName, u.last_name as lastName, u.display_name as displayName
       FROM student_programs stp
       INNER JOIN student_profiles sp ON sp.id = stp.student_id
       INNER JOIN users u ON u.id = sp.user_id
       WHERE stp.program_id = ? AND stp.organization_id = ?;`,
      [programId, organizationId]
    );
  }
}

export const programService = new ProgramService();
