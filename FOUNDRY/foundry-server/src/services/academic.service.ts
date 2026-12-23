/**
 * Foundry Education Server — Academic Term & Year Service
 * Manages academic years, academic terms, and grading periods.
 */
import { db } from "../database/index.js";

export class AcademicService {
  public async listAcademicYears(organizationId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, name, code, start_date as startDate,
              end_date as endDate, is_current as isCurrent, status, created_at as createdAt, updated_at as updatedAt
       FROM academic_years WHERE organization_id = ? ORDER BY start_date DESC;`,
      [organizationId]
    );
  }

  public async createAcademicYear(data: {
    organizationId: string;
    name: string;
    code: string;
    startDate: string;
    endDate: string;
    isCurrent?: boolean;
  }): Promise<any> {
    const id = `ay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO academic_years (id, organization_id, name, code, start_date, end_date, is_current, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [id, data.organizationId, data.name, data.code, data.startDate, data.endDate, data.isCurrent ? 1 : 0, now, now]
    );

    return db.queryOne<any>(`SELECT * FROM academic_years WHERE id = ?;`, [id]);
  }

  public async listTerms(organizationId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, academic_year_id as academicYearId,
              name, code, term_type as termType, start_date as startDate, end_date as endDate,
              enrollment_opening_date as enrollmentOpeningDate, enrollment_closing_date as enrollmentClosingDate,
              status, created_at as createdAt, updated_at as updatedAt
       FROM academic_terms WHERE organization_id = ? ORDER BY start_date DESC;`,
      [organizationId]
    );
  }

  public async getTermById(organizationId: string, termId: string): Promise<any | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, academic_year_id as academicYearId,
              name, code, term_type as termType, start_date as startDate, end_date as endDate,
              enrollment_opening_date as enrollmentOpeningDate, enrollment_closing_date as enrollmentClosingDate,
              status, created_at as createdAt, updated_at as updatedAt
       FROM academic_terms WHERE id = ? AND organization_id = ?;`,
      [termId, organizationId]
    );
  }

  public async createTerm(data: {
    organizationId: string;
    academicYearId?: string;
    name: string;
    code: string;
    termType?: string;
    startDate: string;
    endDate: string;
    enrollmentOpeningDate?: string;
    enrollmentClosingDate?: string;
  }): Promise<any> {
    if (new Date(data.startDate) >= new Date(data.endDate)) {
      throw new Error("Invalid term dates: Start date must be before end date.");
    }

    const id = `term_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO academic_terms (
        id, organization_id, academic_year_id, name, code, term_type, start_date, end_date,
        enrollment_opening_date, enrollment_closing_date, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'upcoming', ?, ?);`,
      [
        id,
        data.organizationId,
        data.academicYearId || null,
        data.name,
        data.code,
        data.termType || "semester",
        data.startDate,
        data.endDate,
        data.enrollmentOpeningDate || null,
        data.enrollmentClosingDate || null,
        now,
        now,
      ]
    );

    return this.getTermById(data.organizationId, id);
  }

  public async getActiveTerm(organizationId: string): Promise<any | null> {
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, name, code, term_type as termType,
              start_date as startDate, end_date as endDate, status
       FROM academic_terms WHERE organization_id = ? AND status = 'active' LIMIT 1;`,
      [organizationId]
    );
  }

  public async listGradingPeriods(organizationId: string, termId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, organization_id as organizationId, term_id as termId, name,
              start_date as startDate, end_date as endDate, weight
       FROM grading_periods WHERE organization_id = ? AND term_id = ?;`,
      [organizationId, termId]
    );
  }

  public async createGradingPeriod(data: {
    organizationId: string;
    termId: string;
    name: string;
    startDate: string;
    endDate: string;
    weight?: number;
  }): Promise<any> {
    const id = `gp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO grading_periods (id, organization_id, term_id, name, start_date, end_date, weight, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [id, data.organizationId, data.termId, data.name, data.startDate, data.endDate, data.weight || 1.0, now, now]
    );

    return db.queryOne<any>("SELECT * FROM grading_periods WHERE id = ?;", [id]);
  }
}

export const academicService = new AcademicService();
