/**
 * Foundry Education Server — Curriculum Management Service
 * Manages curriculum versions, course modules, and learning objectives.
 */
import { db } from "../database/index.js";
import { CurriculumModuleRecord } from "../database/schema.js";

export class CurriculumService {
  public async listCurriculumForCourse(organizationId: string, courseId: string, isStudent = false): Promise<CurriculumModuleRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, course_id as courseId, section_id as sectionId,
             title, description, version, status, learning_objectives_json as learningObjectivesJson,
             created_at as createdAt, updated_at as updatedAt
      FROM curriculum_modules WHERE course_id = ? AND organization_id = ?
    `;
    const params: any[] = [courseId, organizationId];

    if (isStudent) {
      query += ` AND status = 'published'`;
    }

    query += ` ORDER BY title ASC;`;
    const rows = await db.query<any>(query, params);
    return rows.map((r) => ({
      ...r,
      learningObjectives: JSON.parse(r.learningObjectivesJson || "[]"),
    }));
  }

  public async createModule(data: {
    organizationId: string;
    courseId?: string;
    sectionId?: string;
    title: string;
    description?: string;
    version?: string;
    status?: "draft" | "published";
    learningObjectives?: any[];
  }): Promise<CurriculumModuleRecord & { learningObjectives: any[] }> {
    const id = `mod_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO curriculum_modules (
        id, organization_id, course_id, section_id, title, description, version, status, learning_objectives_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.courseId || null,
        data.sectionId || null,
        data.title,
        data.description || null,
        data.version || "1.0",
        data.status || "draft",
        JSON.stringify(data.learningObjectives || []),
        now,
        now,
      ]
    );

    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, course_id as courseId, section_id as sectionId,
              title, description, version, status, learning_objectives_json as learningObjectivesJson,
              created_at as createdAt, updated_at as updatedAt
       FROM curriculum_modules WHERE id = ?;`,
      [id]
    );

    return {
      ...row,
      learningObjectives: JSON.parse(row.learningObjectivesJson || "[]"),
    };
  }
}

export const curriculumService = new CurriculumService();
