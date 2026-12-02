/**
 * Foundry Education Server — Institution Management Service
 * Provides scoped access to organization settings, metadata, and status.
 */
import { db } from "../database/index.js";
import { OrganizationRecord } from "../database/schema.js";

export class InstitutionService {
  private readonly baseSelect = `
    SELECT id, name, code, domain, status, timezone,
           settings_json as settingsJson, created_at as createdAt, updated_at as updatedAt
    FROM organizations
  `;

  public async getInstitutionById(id: string): Promise<OrganizationRecord | null> {
    return db.queryOne<OrganizationRecord>(
      `${this.baseSelect} WHERE id = ?;`,
      [id]
    );
  }

  public async getInstitutionByCode(code: string): Promise<OrganizationRecord | null> {
    return db.queryOne<OrganizationRecord>(
      `${this.baseSelect} WHERE UPPER(code) = ?;`,
      [code.toUpperCase()]
    );
  }
}

export const institutionService = new InstitutionService();
