/**
 * Foundry Education Server — Campus Management Service
 * Implements institution-scoped campus CRUD and archival operations.
 */
import { db } from "../database/index.js";
import { CampusRecord } from "../database/schema.js";

export class CampusService {
  public async listCampuses(organizationId: string): Promise<CampusRecord[]> {
    return db.query<CampusRecord>(
      `SELECT id, organization_id as organizationId, name, code, type, address,
              timezone, contact_json as contactJson, status, created_at as createdAt, updated_at as updatedAt
       FROM campuses WHERE organization_id = ? AND status != 'archived'
       ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async getCampusById(organizationId: string, campusId: string): Promise<CampusRecord | null> {
    return db.queryOne<CampusRecord>(
      `SELECT id, organization_id as organizationId, name, code, type, address,
              timezone, contact_json as contactJson, status, created_at as createdAt, updated_at as updatedAt
       FROM campuses WHERE id = ? AND organization_id = ?;`,
      [campusId, organizationId]
    );
  }

  public async createCampus(data: {
    organizationId: string;
    name: string;
    code: string;
    type?: string;
    address?: string;
    timezone?: string;
    contact?: any;
  }): Promise<CampusRecord> {
    const id = `camp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const contactJson = JSON.stringify(data.contact || {});

    await db.execute(
      `INSERT INTO campuses (id, organization_id, name, code, type, address, timezone, contact_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.name,
        data.code,
        data.type || "physical",
        data.address || null,
        data.timezone || "UTC",
        contactJson,
        now,
        now,
      ]
    );

    return (await this.getCampusById(data.organizationId, id))!;
  }

  public async updateCampus(organizationId: string, campusId: string, patch: Partial<CampusRecord>): Promise<CampusRecord | null> {
    const existing = await this.getCampusById(organizationId, campusId);
    if (!existing) return null;

    const name = patch.name !== undefined ? patch.name : existing.name;
    const code = patch.code !== undefined ? patch.code : existing.code;
    const type = patch.type !== undefined ? patch.type : existing.type;
    const address = patch.address !== undefined ? patch.address : existing.address;
    const timezone = patch.timezone !== undefined ? patch.timezone : existing.timezone;
    const contactJson = patch.contactJson !== undefined ? patch.contactJson : existing.contactJson;
    const status = patch.status !== undefined ? patch.status : existing.status;
    const now = Date.now();

    await db.execute(
      `UPDATE campuses
       SET name = ?, code = ?, type = ?, address = ?, timezone = ?, contact_json = ?, status = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [name, code, type, address, timezone, contactJson, status, now, campusId, organizationId]
    );

    return this.getCampusById(organizationId, campusId);
  }

  public async archiveCampus(organizationId: string, campusId: string): Promise<boolean> {
    const res = await db.execute(
      `UPDATE campuses SET status = 'archived', updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), campusId, organizationId]
    );
    return res.changes > 0;
  }
}

export const campusService = new CampusService();
