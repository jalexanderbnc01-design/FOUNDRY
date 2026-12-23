/**
 * Foundry Education Server — Academic Synchronization Service (ES-E10)
 * Provides incremental cursor-based synchronization, access-scoped delta filtering,
 * retry/resume cursors, and strict separation from personal client workspaces.
 */
import { db } from "../database/index.js";
import { SynchronizationEventRecord } from "../database/schema.js";

export class SyncService {
  public async recordEvent(params: {
    organizationId: string;
    entityType: string;
    entityId: string;
    action: "upsert" | "delete" | "archive" | "revoke";
    version?: number;
    payload?: any;
    sourceSystem?: string;
    sourceRecordId?: string | null;
    accessScope?: "institution" | "section" | "user" | "student_profile";
    scopeId?: string | null;
  }): Promise<SynchronizationEventRecord | null> {
    const id = `sync_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();

    try {
      await db.execute(
        `INSERT INTO synchronization_events (
          id, organization_id, entity_type, entity_id, action, version,
          payload_json, source_system, source_record_id, access_scope, scope_id, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          params.organizationId,
          params.entityType,
          params.entityId,
          params.action,
          params.version ?? 1,
          JSON.stringify(params.payload ?? {}),
          params.sourceSystem || "foundry-server",
          params.sourceRecordId || null,
          params.accessScope || "institution",
          params.scopeId || null,
          now,
        ]
      );

      return await db.queryOne<SynchronizationEventRecord>(
        `SELECT seq, id, organization_id as organizationId, entity_type as entityType,
                entity_id as entityId, action, version, payload_json as payloadJson,
                source_system as sourceSystem, source_record_id as sourceRecordId,
                access_scope as accessScope, scope_id as scopeId, recorded_at as recordedAt
         FROM synchronization_events WHERE id = ?;`,
        [id]
      );
    } catch {
      return null;
    }
  }

  public async getAuthorizedSectionSet(organizationId: string, userId: string, role: string): Promise<Set<string>> {
    if (role === "institution_admin" || role === "system_auditor") {
      const secs = await db.query<{ id: string }>(
        `SELECT id FROM class_sections WHERE organization_id = ?;`,
        [organizationId]
      );
      return new Set(secs.map((s) => s.id));
    }

    if (role === "educator") {
      const secs = await db.query<{ sectionId: string }>(
        `SELECT se.section_id as sectionId
         FROM section_educators se
         INNER JOIN educator_profiles ep ON ep.id = se.educator_id
         WHERE ep.user_id = ? AND se.organization_id = ?;`,
        [userId, organizationId]
      );
      return new Set(secs.map((s) => s.sectionId));
    }

    if (role === "student") {
      const secs = await db.query<{ sectionId: string }>(
        `SELECT en.section_id as sectionId
         FROM enrollments en
         INNER JOIN student_profiles sp ON sp.id = en.student_id
         WHERE sp.user_id = ? AND en.organization_id = ? AND en.status = 'enrolled';`,
        [userId, organizationId]
      );
      return new Set(secs.map((s) => s.sectionId));
    }

    return new Set();
  }

  public async pullIncrementalSync(params: {
    organizationId: string;
    userId: string;
    role: string;
    clientDeviceId: string;
    sinceCursor?: number;
    limit?: number;
    entityTypes?: string[];
  }): Promise<{
    cursor: number;
    nextCursor: number;
    hasMore: boolean;
    events: any[];
    revokedSections: string[];
    syncedAt: number;
    retryable: boolean;
  }> {
    const limit = Math.min(Math.max(params.limit || 50, 1), 200);
    let sinceCursor = params.sinceCursor;

    if (sinceCursor === undefined || sinceCursor === null) {
      const existingCursor = await db.queryOne<{ lastCursorSeq: number }>(
        `SELECT last_cursor_seq as lastCursorSeq
         FROM synchronization_cursors
         WHERE organization_id = ? AND user_id = ? AND client_device_id = ?;`,
        [params.organizationId, params.userId, params.clientDeviceId]
      );
      sinceCursor = existingCursor?.lastCursorSeq ?? 0;
    }

    const studentProfile =
      params.role === "student"
        ? await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [params.userId])
        : null;

    const authorizedSections = await this.getAuthorizedSectionSet(
      params.organizationId,
      params.userId,
      params.role
    );

    // Determine revoked/dropped sections for this student so client caches can be invalidated
    const revokedSections: string[] = [];
    if (params.role === "student" && studentProfile) {
      const dropped = await db.query<{ sectionId: string }>(
        `SELECT section_id as sectionId FROM enrollments
         WHERE student_id = ? AND organization_id = ? AND status IN ('dropped', 'withdrawn');`,
        [studentProfile.id, params.organizationId]
      );
      for (const d of dropped) {
        if (!authorizedSections.has(d.sectionId)) {
          revokedSections.push(d.sectionId);
        }
      }
    }

    let query = `
      SELECT seq, id, organization_id as organizationId, entity_type as entityType,
             entity_id as entityId, action, version, payload_json as payloadJson,
             source_system as sourceSystem, source_record_id as sourceRecordId,
             access_scope as accessScope, scope_id as scopeId, recorded_at as recordedAt
      FROM synchronization_events
      WHERE organization_id = ? AND seq > ?
    `;
    const queryParams: any[] = [params.organizationId, sinceCursor];

    if (params.entityTypes && params.entityTypes.length > 0) {
      const placeholders = params.entityTypes.map(() => "?").join(", ");
      query += ` AND entity_type IN (${placeholders})`;
      queryParams.push(...params.entityTypes);
    }

    query += ` ORDER BY seq ASC LIMIT ?;`;
    queryParams.push(limit + 1);

    const rows = await db.query<SynchronizationEventRecord>(query, queryParams);
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = pageRows.length > 0 ? pageRows[pageRows.length - 1].seq : sinceCursor;

    const filteredEvents = pageRows
      .filter((ev) => {
        if (ev.accessScope === "institution") return true;
        if (ev.accessScope === "section") {
          if (ev.action === "revoke" && ev.scopeId) return true;
          return ev.scopeId ? authorizedSections.has(ev.scopeId) : false;
        }
        if (ev.accessScope === "user") {
          return ev.scopeId === params.userId || params.role === "institution_admin";
        }
        if (ev.accessScope === "student_profile") {
          return (studentProfile && ev.scopeId === studentProfile.id) || params.role === "institution_admin";
        }
        return false;
      })
      .map((ev) => ({
        seq: ev.seq,
        id: ev.id,
        entityType: ev.entityType,
        entityId: ev.entityId,
        action: ev.action,
        version: ev.version,
        payload: JSON.parse(ev.payloadJson || "{}"),
        sourceSystem: ev.sourceSystem,
        sourceRecordId: ev.sourceRecordId,
        accessScope: ev.accessScope,
        scopeId: ev.scopeId,
        recordedAt: ev.recordedAt,
      }));

    const now = Date.now();
    await this.upsertCursor(params.organizationId, params.userId, params.clientDeviceId, nextCursor, now);

    return {
      cursor: sinceCursor,
      nextCursor,
      hasMore,
      events: filteredEvents,
      revokedSections,
      syncedAt: now,
      retryable: true,
    };
  }

  public async upsertCursor(
    organizationId: string,
    userId: string,
    clientDeviceId: string,
    lastCursorSeq: number,
    timestamp = Date.now(),
    status = "healthy"
  ): Promise<void> {
    const existing = await db.queryOne<{ id: string }>(
      `SELECT id FROM synchronization_cursors
       WHERE organization_id = ? AND user_id = ? AND client_device_id = ?;`,
      [organizationId, userId, clientDeviceId]
    );

    if (existing) {
      await db.execute(
        `UPDATE synchronization_cursors
         SET last_cursor_seq = ?, last_sync_at = ?, status = ?
         WHERE id = ?;`,
        [lastCursorSeq, timestamp, status, existing.id]
      );
    } else {
      const id = `cur_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      await db.execute(
        `INSERT INTO synchronization_cursors (
          id, organization_id, user_id, client_device_id, last_cursor_seq, last_sync_at, status, diagnostics_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '{}');`,
        [id, organizationId, userId, clientDeviceId, lastCursorSeq, timestamp, status]
      );
    }
  }

  public async getDiagnostics(organizationId: string): Promise<any> {
    const totalEvents = await db.queryOne<{ count: number; maxSeq: number }>(
      `SELECT COUNT(*) as count, COALESCE(MAX(seq), 0) as maxSeq
       FROM synchronization_events WHERE organization_id = ?;`,
      [organizationId]
    );
    const activeCursors = await db.query<any>(
      `SELECT id, user_id as userId, client_device_id as clientDeviceId,
              last_cursor_seq as lastCursorSeq, last_sync_at as lastSyncAt, status
       FROM synchronization_cursors WHERE organization_id = ? ORDER BY last_sync_at DESC LIMIT 25;`,
      [organizationId]
    );

    return {
      organizationId,
      totalSyncEvents: totalEvents?.count || 0,
      latestSequence: totalEvents?.maxSeq || 0,
      activeDevices: activeCursors.length,
      cursors: activeCursors,
      serverTime: Date.now(),
    };
  }
}

export const syncService = new SyncService();
