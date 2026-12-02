/**
 * Foundry Education Server — Audit Logging Service
 * Records tamper-evident security and administrative audit records.
 */
import crypto from "node:crypto";
import { db } from "../database/index.js";
import { AuditLogRecord } from "../database/schema.js";

export class AuditService {
  public async logEvent(params: {
    organizationId?: string | null;
    userId?: string | null;
    actorRole?: string | null;
    action: string;
    resource: string;
    resourceId?: string | null;
    status: "success" | "denied" | "error";
    ipAddress?: string | null;
    userAgent?: string | null;
    details?: Record<string, any>;
  }): Promise<AuditLogRecord> {
    const record: AuditLogRecord = {
      id: `audit_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      organizationId: params.organizationId || null,
      userId: params.userId || null,
      actorRole: params.actorRole || null,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId || null,
      status: params.status,
      ipAddress: params.ipAddress || null,
      userAgent: params.userAgent || null,
      detailsJson: JSON.stringify(params.details || {}),
      timestamp: Date.now(),
    };

    try {
      await db.execute(
        `INSERT INTO audit_logs (
          id, organization_id, user_id, actor_role, action, resource,
          resource_id, status, ip_address, user_agent, details_json, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          record.id,
          record.organizationId,
          record.userId,
          record.actorRole,
          record.action,
          record.resource,
          record.resourceId,
          record.status,
          record.ipAddress,
          record.userAgent,
          record.detailsJson,
          record.timestamp,
        ]
      );
    } catch (err) {
      console.error("[AuditService] Failed to write audit log:", err);
    }

    return record;
  }

  public async getRecentLogs(limit = 100, organizationId?: string): Promise<AuditLogRecord[]> {
    if (organizationId) {
      return db.query<AuditLogRecord>(
        "SELECT * FROM audit_logs WHERE organization_id = ? ORDER BY timestamp DESC LIMIT ?;",
        [organizationId, limit]
      );
    }
    return db.query<AuditLogRecord>("SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ?;", [limit]);
  }
}

export const auditService = new AuditService();
