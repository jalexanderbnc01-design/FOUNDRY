/**
 * Foundry Education Server — Announcement Manager Service (ES-E04)
 * Handles institution, campus, department, program, section, and individual notices
 * with strict audience scoping, expiration checks, and read/acknowledgment tracking.
 */
import { db } from "../database/index.js";
import { AnnouncementRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

export class AnnouncementService {
  public async createAnnouncement(data: {
    organizationId: string;
    authorId: string;
    scopeType: "institution" | "campus" | "department" | "program" | "section" | "individual";
    scopeId?: string | null;
    title: string;
    message: string;
    attachments?: any[];
    priority?: "low" | "normal" | "high" | "urgent";
    publicationDate?: string;
    expirationDate?: string;
    status?: "draft" | "scheduled" | "published" | "expired" | "archived";
    requiresAcknowledgment?: boolean;
  }): Promise<AnnouncementRecord> {
    const id = `ann_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const status = data.status || "draft";

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO announcements (
          id, organization_id, author_id, scope_type, scope_id, title, message,
          attachments_json, priority, publication_date, expiration_date, status,
          requires_acknowledgment, revision_history_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?);`,
        [
          id,
          data.organizationId,
          data.authorId,
          data.scopeType,
          data.scopeId || null,
          data.title,
          data.message,
          JSON.stringify(data.attachments || []),
          data.priority || "normal",
          data.publicationDate || null,
          data.expirationDate || null,
          status,
          data.requiresAcknowledgment ? 1 : 0,
          now,
          now,
        ]
      );

      if (data.scopeId) {
        await db.execute(
          `INSERT INTO announcement_audiences (
            id, organization_id, announcement_id, target_type, target_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?);`,
          [`aaud_${now}_${Math.random().toString(36).substring(2, 6)}`, data.organizationId, id, data.scopeType, data.scopeId, now]
        );
      }
    });

    const record = (await this.getAnnouncementById(data.organizationId, id))!;
    if (status === "published") {
      await this.dispatchPublishEffects(record);
    }
    return record;
  }

  private async dispatchPublishEffects(record: AnnouncementRecord): Promise<void> {
    if (record.scopeType === "section" && record.scopeId) {
      await notificationService.notifySectionEnrolledStudents(record.organizationId, record.scopeId, {
        category: "announcement",
        eventType: "announcement.published",
        title: `Announcement: ${record.title}`,
        description: record.message.slice(0, 200),
        sourceType: "announcement",
        sourceId: record.id,
        priority: record.priority,
        dedupePrefix: `ann:${record.id}`,
      });
      await syncService.recordEvent({
        organizationId: record.organizationId,
        entityType: "announcement",
        entityId: record.id,
        action: "upsert",
        payload: record,
        accessScope: "section",
        scopeId: record.scopeId,
      });
    } else if (record.scopeType === "institution") {
      const users = await db.query<{ id: string }>(
        `SELECT id FROM users WHERE organization_id = ? AND status = 'active';`,
        [record.organizationId]
      );
      for (const u of users) {
        await notificationService.createNotification({
          organizationId: record.organizationId,
          recipientId: u.id,
          category: "announcement",
          eventType: "announcement.published",
          title: `Institution Notice: ${record.title}`,
          description: record.message.slice(0, 200),
          sourceType: "announcement",
          sourceId: record.id,
          priority: record.priority,
          dedupeKey: `ann:${record.id}:${u.id}`,
        });
      }
      await syncService.recordEvent({
        organizationId: record.organizationId,
        entityType: "announcement",
        entityId: record.id,
        action: "upsert",
        payload: record,
        accessScope: "institution",
        scopeId: record.organizationId,
      });
    } else if (record.scopeType === "individual" && record.scopeId) {
      await notificationService.createNotification({
        organizationId: record.organizationId,
        recipientId: record.scopeId,
        category: "announcement",
        eventType: "announcement.published",
        title: record.title,
        description: record.message.slice(0, 200),
        sourceType: "announcement",
        sourceId: record.id,
        priority: record.priority,
        dedupeKey: `ann:${record.id}:${record.scopeId}`,
      });
    }
  }

  public async publishAnnouncement(organizationId: string, id: string): Promise<AnnouncementRecord | null> {
    const existing = await this.getAnnouncementById(organizationId, id);
    if (!existing) return null;

    const now = Date.now();
    const today = new Date(now).toISOString().split("T")[0];
    await db.execute(
      `UPDATE announcements
       SET status = 'published', publication_date = COALESCE(publication_date, ?), updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [today, now, id, organizationId]
    );

    const updated = (await this.getAnnouncementById(organizationId, id))!;
    await this.dispatchPublishEffects(updated);
    return updated;
  }

  public async updateAnnouncement(
    organizationId: string,
    id: string,
    actorId: string,
    updates: Partial<{
      title: string;
      message: string;
      priority: "low" | "normal" | "high" | "urgent";
      publicationDate: string;
      expirationDate: string;
      status: "draft" | "scheduled" | "published" | "expired" | "archived";
    }>
  ): Promise<AnnouncementRecord | null> {
    const existing = await this.getAnnouncementById(organizationId, id);
    if (!existing) return null;

    const history = JSON.parse(existing.revisionHistoryJson || "[]");
    history.push({
      modifiedBy: actorId,
      modifiedAt: Date.now(),
      previousTitle: existing.title,
      previousStatus: existing.status,
    });

    await db.execute(
      `UPDATE announcements
       SET title = COALESCE(?, title),
           message = COALESCE(?, message),
           priority = COALESCE(?, priority),
           publication_date = COALESCE(?, publication_date),
           expiration_date = COALESCE(?, expiration_date),
           status = COALESCE(?, status),
           revision_history_json = ?,
           updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [
        updates.title ?? null,
        updates.message ?? null,
        updates.priority ?? null,
        updates.publicationDate ?? null,
        updates.expirationDate ?? null,
        updates.status ?? null,
        JSON.stringify(history),
        Date.now(),
        id,
        organizationId,
      ]
    );

    const updated = (await this.getAnnouncementById(organizationId, id))!;
    if (updates.status === "published" && existing.status !== "published") {
      await this.dispatchPublishEffects(updated);
    }
    return updated;
  }

  public async getAnnouncementById(organizationId: string, id: string): Promise<AnnouncementRecord | null> {
    return db.queryOne<AnnouncementRecord>(
      `SELECT id, organization_id as organizationId, author_id as authorId,
              scope_type as scopeType, scope_id as scopeId, title, message,
              attachments_json as attachmentsJson, priority,
              publication_date as publicationDate, expiration_date as expirationDate,
              status, requires_acknowledgment as requiresAcknowledgment,
              revision_history_json as revisionHistoryJson,
              created_at as createdAt, updated_at as updatedAt
       FROM announcements WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listInstitutionAnnouncements(organizationId: string): Promise<AnnouncementRecord[]> {
    return db.query<AnnouncementRecord>(
      `SELECT id, organization_id as organizationId, author_id as authorId,
              scope_type as scopeType, scope_id as scopeId, title, message,
              attachments_json as attachmentsJson, priority,
              publication_date as publicationDate, expiration_date as expirationDate,
              status, requires_acknowledgment as requiresAcknowledgment,
              revision_history_json as revisionHistoryJson,
              created_at as createdAt, updated_at as updatedAt
       FROM announcements WHERE organization_id = ? ORDER BY created_at DESC;`,
      [organizationId]
    );
  }

  public async listSectionAnnouncements(
    organizationId: string,
    sectionId: string,
    activeOnly = false
  ): Promise<AnnouncementRecord[]> {
    const today = new Date().toISOString().split("T")[0];
    let query = `
      SELECT id, organization_id as organizationId, author_id as authorId,
             scope_type as scopeType, scope_id as scopeId, title, message,
             attachments_json as attachmentsJson, priority,
             publication_date as publicationDate, expiration_date as expirationDate,
             status, requires_acknowledgment as requiresAcknowledgment,
             revision_history_json as revisionHistoryJson,
             created_at as createdAt, updated_at as updatedAt
      FROM announcements
      WHERE organization_id = ? AND scope_type = 'section' AND scope_id = ?
    `;
    const params: any[] = [organizationId, sectionId];
    if (activeOnly) {
      query += ` AND status = 'published' AND (expiration_date IS NULL OR expiration_date >= ?)`;
      params.push(today);
    }
    query += ` ORDER BY created_at DESC;`;
    return db.query<AnnouncementRecord>(query, params);
  }

  public async getStudentAnnouncements(
    organizationId: string,
    studentProfileId: string,
    userId: string
  ): Promise<any[]> {
    const today = new Date().toISOString().split("T")[0];
    return db.query<any>(
      `SELECT DISTINCT a.id, a.organization_id as organizationId, a.author_id as authorId,
              a.scope_type as scopeType, a.scope_id as scopeId, a.title, a.message,
              a.attachments_json as attachmentsJson, a.priority,
              a.publication_date as publicationDate, a.expiration_date as expirationDate,
              a.status, a.requires_acknowledgment as requiresAcknowledgment,
              ar.read_at as readAt, ar.acknowledged_at as acknowledgedAt,
              a.created_at as createdAt, a.updated_at as updatedAt
       FROM announcements a
       LEFT JOIN enrollments en ON a.scope_type = 'section' AND en.section_id = a.scope_id
         AND en.student_id = ? AND en.organization_id = a.organization_id AND en.status = 'enrolled'
       LEFT JOIN announcement_reads ar ON ar.announcement_id = a.id AND ar.user_id = ?
       WHERE a.organization_id = ?
         AND a.status = 'published'
         AND (a.expiration_date IS NULL OR a.expiration_date >= ?)
         AND (
           a.scope_type = 'institution'
           OR (a.scope_type = 'section' AND en.id IS NOT NULL)
           OR (a.scope_type = 'individual' AND (a.scope_id = ? OR a.scope_id = ?))
         )
       ORDER BY a.created_at DESC;`,
      [studentProfileId, userId, organizationId, today, userId, studentProfileId]
    );
  }

  public async markRead(
    organizationId: string,
    announcementId: string,
    userId: string,
    acknowledge = false
  ): Promise<{ readAt: number; acknowledgedAt: number | null }> {
    const now = Date.now();
    const existing = await db.queryOne<{ id: string; acknowledgedAt: number | null }>(
      `SELECT id, acknowledged_at as acknowledgedAt FROM announcement_reads
       WHERE announcement_id = ? AND user_id = ?;`,
      [announcementId, userId]
    );
    const ackAt = acknowledge ? now : existing?.acknowledgedAt || null;

    if (existing) {
      await db.execute(
        `UPDATE announcement_reads SET read_at = ?, acknowledged_at = COALESCE(?, acknowledged_at) WHERE id = ?;`,
        [now, ackAt, existing.id]
      );
    } else {
      await db.execute(
        `INSERT INTO announcement_reads (
          id, organization_id, announcement_id, user_id, read_at, acknowledged_at
        ) VALUES (?, ?, ?, ?, ?, ?);`,
        [`aread_${now}_${Math.random().toString(36).substring(2, 6)}`, organizationId, announcementId, userId, now, ackAt]
      );
    }

    return { readAt: now, acknowledgedAt: ackAt };
  }
}

export const announcementService = new AnnouncementService();
