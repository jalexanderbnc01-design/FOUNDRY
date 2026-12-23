/**
 * Foundry Education Server — Rubric Management Service (ES-D05)
 * Structured assessment rubrics, versioning, criterion-level evaluations, and automated scoring.
 */
import { db } from "../database/index.js";
import { RubricRecord, RubricEvaluationRecord } from "../database/schema.js";

export class RubricService {
  public async createRubric(data: {
    organizationId: string;
    name: string;
    description?: string;
    version?: string;
    status?: "draft" | "published" | "archived";
    criteria: any[];
  }): Promise<RubricRecord> {
    const id = `rub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO rubrics (id, organization_id, name, description, version, status, criteria_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.name,
        data.description || null,
        data.version || "1.0",
        data.status || "published",
        JSON.stringify(data.criteria || []),
        now,
        now,
      ]
    );

    return (await this.getRubric(data.organizationId, id))!;
  }

  public async getRubric(organizationId: string, id: string): Promise<RubricRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, name, description,
              version, status, criteria_json as criteriaJson,
              created_at as createdAt, updated_at as updatedAt
       FROM rubrics WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as RubricRecord | null;
  }

  public async listRubrics(organizationId: string): Promise<RubricRecord[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, name, description,
              version, status, criteria_json as criteriaJson,
              created_at as createdAt, updated_at as updatedAt
       FROM rubrics WHERE organization_id = ?
       ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async duplicateRubric(organizationId: string, id: string, newName?: string): Promise<RubricRecord | null> {
    const existing = await this.getRubric(organizationId, id);
    if (!existing) return null;

    return this.createRubric({
      organizationId,
      name: newName || `${existing.name} (Copy)`,
      description: existing.description || undefined,
      version: "1.0",
      status: "draft",
      criteria: JSON.parse(existing.criteriaJson || "[]"),
    });
  }

  public async evaluateSubmission(data: {
    organizationId: string;
    submissionId: string;
    rubricId: string;
    evaluatorId: string;
    criterionScores: Array<{ criterionId: string; points: number; comment?: string }>;
    comments?: string;
  }): Promise<RubricEvaluationRecord> {
    const rubric = await this.getRubric(data.organizationId, data.rubricId);
    if (!rubric) throw new Error("Rubric not found.");

    const totalScore = data.criterionScores.reduce((sum, c) => sum + (c.points || 0), 0);
    const id = `reval_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT OR REPLACE INTO rubric_evaluations (
        id, organization_id, rubric_id, rubric_version, submission_id,
        evaluator_id, criterion_scores_json, total_score, comments, evaluated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.rubricId,
        rubric.version,
        data.submissionId,
        data.evaluatorId,
        JSON.stringify(data.criterionScores),
        totalScore,
        data.comments || null,
        now,
      ]
    );

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, rubric_id as rubricId,
              rubric_version as rubricVersion, submission_id as submissionId,
              evaluator_id as evaluatorId, criterion_scores_json as criterionScoresJson,
              total_score as totalScore, comments, evaluated_at as evaluatedAt
       FROM rubric_evaluations WHERE id = ?;`,
      [id]
    );
  }

  public async getEvaluationForSubmission(submissionId: string): Promise<RubricEvaluationRecord | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, rubric_id as rubricId,
              rubric_version as rubricVersion, submission_id as submissionId,
              evaluator_id as evaluatorId, criterion_scores_json as criterionScoresJson,
              total_score as totalScore, comments, evaluated_at as evaluatedAt
       FROM rubric_evaluations WHERE submission_id = ?;`,
      [submissionId]
    );
  }
}

export const rubricService = new RubricService();
