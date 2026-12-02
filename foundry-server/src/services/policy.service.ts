/**
 * Foundry Education Server — Institution Policy Management Service
 * Manages academic, AI, and privacy configuration policies per institution.
 */
import { db } from "../database/index.js";
import { InstitutionPolicyRecord } from "../database/schema.js";

export class PolicyService {
  public async getPolicy(organizationId: string, policyType: "academic" | "ai" | "privacy"): Promise<InstitutionPolicyRecord | null> {
    return db.queryOne<InstitutionPolicyRecord>(
      `SELECT id, organization_id as organizationId, policy_type as policyType,
              settings_json as settingsJson, updated_by as updatedBy, updated_at as updatedAt
       FROM institution_policies WHERE organization_id = ? AND policy_type = ?;`,
      [organizationId, policyType]
    );
  }

  public async getAllPolicies(organizationId: string): Promise<Record<string, any>> {
    const rows = await db.query<InstitutionPolicyRecord>(
      `SELECT id, organization_id as organizationId, policy_type as policyType,
              settings_json as settingsJson, updated_by as updatedBy, updated_at as updatedAt
       FROM institution_policies WHERE organization_id = ?;`,
      [organizationId]
    );

    const policies: Record<string, any> = {};
    for (const row of rows) {
      policies[row.policyType] = {
        id: row.id,
        settings: JSON.parse(row.settingsJson || "{}"),
        updatedAt: row.updatedAt,
      };
    }
    return policies;
  }

  public async updatePolicy(
    organizationId: string,
    policyType: "academic" | "ai" | "privacy",
    settings: any,
    updatedBy: string
  ): Promise<InstitutionPolicyRecord> {
    const existing = await this.getPolicy(organizationId, policyType);
    const now = Date.now();
    const settingsJson = JSON.stringify(settings);

    if (existing) {
      await db.execute(
        `UPDATE institution_policies SET settings_json = ?, updated_by = ?, updated_at = ? WHERE organization_id = ? AND policy_type = ?;`,
        [settingsJson, updatedBy, now, organizationId, policyType]
      );
    } else {
      const id = `pol_${policyType}_${Date.now()}`;
      await db.execute(
        `INSERT INTO institution_policies (id, organization_id, policy_type, settings_json, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [id, organizationId, policyType, settingsJson, updatedBy, now]
      );
    }

    return (await this.getPolicy(organizationId, policyType))!;
  }
}

export const policyService = new PolicyService();
