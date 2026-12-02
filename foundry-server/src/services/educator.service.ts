/**
 * Foundry Education Server — Educator Information Service
 * Manages authorized educator profiles, department affiliations, and lifecycle.
 */
import { db } from "../database/index.js";
import { EducatorProfileRecord } from "../database/schema.js";
import { hashPassword } from "../security/passwords.js";

export interface EducatorFullProfile extends EducatorProfileRecord {
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  avatarUrl?: string | null;
  institutionName?: string;
  status?: string;
}

export class EducatorService {
  private readonly baseSelect = `
    SELECT
      ep.id,
      ep.user_id as userId,
      ep.organization_id as organizationId,
      ep.employee_number as employeeNumber,
      ep.department,
      ep.title,
      ep.office_hours as officeHours,
      ep.biography,
      ep.created_at as createdAt,
      ep.updated_at as updatedAt,
      u.email,
      u.first_name as firstName,
      u.last_name as lastName,
      u.display_name as displayName,
      u.avatar_url as avatarUrl,
      u.status,
      o.name as institutionName
    FROM educator_profiles ep
    INNER JOIN users u ON u.id = ep.user_id
    INNER JOIN organizations o ON o.id = ep.organization_id
  `;

  public async getEducatorByUserId(userId: string): Promise<EducatorFullProfile | null> {
    return db.queryOne<EducatorFullProfile>(
      `${this.baseSelect} WHERE ep.user_id = ?;`,
      [userId]
    );
  }

  public async getEducatorById(organizationId: string, educatorProfileId: string): Promise<EducatorFullProfile | null> {
    return db.queryOne<EducatorFullProfile>(
      `${this.baseSelect} WHERE ep.id = ? AND ep.organization_id = ?;`,
      [educatorProfileId, organizationId]
    );
  }

  public async listEducatorsByOrganization(organizationId: string, limit = 50): Promise<EducatorFullProfile[]> {
    return db.query<EducatorFullProfile>(
      `${this.baseSelect}
       WHERE ep.organization_id = ?
       ORDER BY ep.department ASC, u.last_name ASC
       LIMIT ?;`,
      [organizationId, limit]
    );
  }

  public async createEducator(data: {
    organizationId: string;
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    employeeNumber: string;
    department: string;
    title: string;
  }): Promise<EducatorFullProfile> {
    const userId = `usr_edu_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const profileId = `prof_edu_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const passwordHash = await hashPassword(data.password);
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
        [userId, data.organizationId, data.email, passwordHash, data.firstName, data.lastName, `${data.firstName} ${data.lastName}`, now, now]
      );
      await db.execute(
        `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, 'role_educator', ?);`,
        [userId, now]
      );
      await db.execute(
        `INSERT INTO educator_profiles (id, user_id, organization_id, employee_number, department, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [profileId, userId, data.organizationId, data.employeeNumber, data.department, data.title, now, now]
      );
    });

    return (await this.getEducatorById(data.organizationId, profileId))!;
  }

  public async updateEducator(organizationId: string, educatorId: string, patch: any): Promise<EducatorFullProfile | null> {
    const existing = await this.getEducatorById(organizationId, educatorId);
    if (!existing) return null;

    const department = patch.department !== undefined ? patch.department : existing.department;
    const title = patch.title !== undefined ? patch.title : existing.title;
    const officeHours = patch.officeHours !== undefined ? patch.officeHours : existing.officeHours;
    const biography = patch.biography !== undefined ? patch.biography : existing.biography;
    const now = Date.now();

    await db.execute(
      `UPDATE educator_profiles SET department = ?, title = ?, office_hours = ?, biography = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [department, title, officeHours, biography, now, educatorId, organizationId]
    );

    return this.getEducatorById(organizationId, educatorId);
  }

  public async setEducatorStatus(organizationId: string, educatorId: string, status: "active" | "suspended"): Promise<boolean> {
    const edu = await this.getEducatorById(organizationId, educatorId);
    if (!edu) return false;

    const res = await db.execute(
      `UPDATE users SET status = ? WHERE id = ? AND organization_id = ?;`,
      [status, edu.userId, organizationId]
    );
    return res.changes > 0;
  }
}

export const educatorService = new EducatorService();
