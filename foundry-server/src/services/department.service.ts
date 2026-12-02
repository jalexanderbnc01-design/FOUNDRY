/**
 * Foundry Education Server — Department Management Service
 * Implements hierarchical academic department CRUD, educator associations, and circular reference checks.
 */
import { db } from "../database/index.js";
import { DepartmentRecord } from "../database/schema.js";

export class DepartmentService {
  public async listDepartments(organizationId: string): Promise<DepartmentRecord[]> {
    return db.query<DepartmentRecord>(
      `SELECT id, organization_id as organizationId, campus_id as campusId,
              name, code, description, department_head_id as departmentHeadId,
              parent_department_id as parentDepartmentId, contact_json as contactJson,
              status, created_at as createdAt, updated_at as updatedAt
       FROM departments WHERE organization_id = ? AND status != 'archived'
       ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async getDepartmentById(organizationId: string, departmentId: string): Promise<DepartmentRecord | null> {
    return db.queryOne<DepartmentRecord>(
      `SELECT id, organization_id as organizationId, campus_id as campusId,
              name, code, description, department_head_id as departmentHeadId,
              parent_department_id as parentDepartmentId, contact_json as contactJson,
              status, created_at as createdAt, updated_at as updatedAt
       FROM departments WHERE id = ? AND organization_id = ?;`,
      [departmentId, organizationId]
    );
  }

  public async createDepartment(data: {
    organizationId: string;
    campusId?: string | null;
    name: string;
    code: string;
    description?: string;
    departmentHeadId?: string;
    parentDepartmentId?: string;
    contact?: any;
  }): Promise<DepartmentRecord> {
    if (data.parentDepartmentId) {
      if (data.parentDepartmentId === data.code) {
        throw new Error("Invalid department hierarchy: Department cannot be its own parent.");
      }
      const parent = await this.getDepartmentById(data.organizationId, data.parentDepartmentId);
      if (!parent) {
        throw new Error("Parent department not found within this institution.");
      }
    }

    const id = `dept_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const contactJson = JSON.stringify(data.contact || {});

    await db.execute(
      `INSERT INTO departments (id, organization_id, campus_id, name, code, description, department_head_id, parent_department_id, contact_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.campusId || null,
        data.name,
        data.code,
        data.description || null,
        data.departmentHeadId || null,
        data.parentDepartmentId || null,
        contactJson,
        now,
        now,
      ]
    );

    return (await this.getDepartmentById(data.organizationId, id))!;
  }

  public async updateDepartment(
    organizationId: string,
    departmentId: string,
    patch: Partial<DepartmentRecord>
  ): Promise<DepartmentRecord | null> {
    const existing = await this.getDepartmentById(organizationId, departmentId);
    if (!existing) return null;

    if (patch.parentDepartmentId !== undefined && patch.parentDepartmentId === departmentId) {
      throw new Error("Circular reference detected: Department cannot be its own parent.");
    }

    const name = patch.name !== undefined ? patch.name : existing.name;
    const code = patch.code !== undefined ? patch.code : existing.code;
    const campusId = patch.campusId !== undefined ? patch.campusId : existing.campusId;
    const description = patch.description !== undefined ? patch.description : existing.description;
    const departmentHeadId = patch.departmentHeadId !== undefined ? patch.departmentHeadId : existing.departmentHeadId;
    const parentDepartmentId = patch.parentDepartmentId !== undefined ? patch.parentDepartmentId : existing.parentDepartmentId;
    const contactJson = patch.contactJson !== undefined ? patch.contactJson : existing.contactJson;
    const status = patch.status !== undefined ? patch.status : existing.status;
    const now = Date.now();

    await db.execute(
      `UPDATE departments
       SET name = ?, code = ?, campus_id = ?, description = ?, department_head_id = ?, parent_department_id = ?, contact_json = ?, status = ?, updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [name, code, campusId, description, departmentHeadId, parentDepartmentId, contactJson, status, now, departmentId, organizationId]
    );

    return this.getDepartmentById(organizationId, departmentId);
  }

  public async archiveDepartment(organizationId: string, departmentId: string): Promise<boolean> {
    const res = await db.execute(
      `UPDATE departments SET status = 'archived', updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), departmentId, organizationId]
    );
    return res.changes > 0;
  }

  public async listEducatorsInDepartment(organizationId: string, departmentNameOrId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT ep.*, u.email, u.first_name as firstName, u.last_name as lastName, u.display_name as displayName
       FROM educator_profiles ep
       INNER JOIN users u ON u.id = ep.user_id
       WHERE ep.organization_id = ? AND (ep.department = ? OR ep.id = ?);`,
      [organizationId, departmentNameOrId, departmentNameOrId]
    );
  }
}

export const departmentService = new DepartmentService();
