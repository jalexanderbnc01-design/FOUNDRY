/**
 * Foundry Education Server — Administrator Management Service
 * Manages administrator profiles, administrative titles, department scopes, and permission grants.
 */
import { db } from "../database/index.js";
import { AdministratorProfileRecord } from "../database/schema.js";

export class AdministratorService {
  private readonly baseSelect = `
    SELECT
      ap.id,
      ap.user_id as userId,
      ap.organization_id as organizationId,
      ap.administrative_title as administrativeTitle,
      ap.department,
      ap.emergency_contact as emergencyContact,
      u.email,
      u.first_name as firstName,
      u.last_name as lastName,
      u.display_name as displayName,
      u.status,
      u.avatar_url as avatarUrl
    FROM administrator_profiles ap
    INNER JOIN users u ON u.id = ap.user_id
  `;

  public async listAdministrators(organizationId: string): Promise<any[]> {
    return db.query<any>(
      `${this.baseSelect} WHERE ap.organization_id = ? ORDER BY u.last_name ASC;`,
      [organizationId]
    );
  }

  public async getAdministratorByUserId(userId: string): Promise<any | null> {
    return db.queryOne<any>(
      `${this.baseSelect} WHERE ap.user_id = ?;`,
      [userId]
    );
  }

  public async getAdministratorById(organizationId: string, adminId: string): Promise<any | null> {
    return db.queryOne<any>(
      `${this.baseSelect} WHERE ap.id = ? AND ap.organization_id = ?;`,
      [adminId, organizationId]
    );
  }

  public async listPermissionsForAdmin(userId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT DISTINCT p.* FROM permissions p
       INNER JOIN role_permissions rp ON rp.permission_id = p.id
       INNER JOIN user_roles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?;`,
      [userId]
    );
  }
}

export const administratorService = new AdministratorService();
