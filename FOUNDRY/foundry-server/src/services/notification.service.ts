/**
 * Foundry Education Server — Notification Engine Service (ES-E08)
 * Manages institutional notifications, preferences, deduplication, and truthful delivery logs.
 * Explicitly blocks draft grades and private educator notes from notification generation.
 */
import { db } from "../database/index.js";
import { NotificationRecord } from "../database/schema.js";

export class NotificationService {
  private readonly blockedCategories = new Set(["draft_grade", "private_note"]);

  public async getPreferences(organizationId: string, userId: string): Promise<any> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, user_id as userId,
              category_settings_json as categorySettingsJson,
              channel_settings_json as channelSettingsJson,
              quiet_hours_start as quietHoursStart, quiet_hours_end as quietHoursEnd,
              reminder_lead_minutes as reminderLeadMinutes, updated_at as updatedAt
       FROM notification_preferences WHERE organization_id = ? AND user_id = ?;`,
      [organizationId, userId]
    );

    if (!row) {
      return {
        organizationId,
        userId,
        categorySettings: {},
        channelSettings: { in_app: true, email: false, push: false, desktop: false },
        quietHoursStart: null,
        quietHoursEnd: null,
        reminderLeadMinutes: 1440,
      };
    }

    return {
      ...row,
      categorySettings: JSON.parse(row.categorySettingsJson || "{}"),
      channelSettings: JSON.parse(row.channelSettingsJson || '{"in_app":true}'),
    };
  }

  public async updatePreferences(
    organizationId: string,
    userId: string,
    updates: {
      categorySettings?: Record<string, boolean>;
      channelSettings?: Record<string, boolean>;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      reminderLeadMinutes?: number;
    }
  ): Promise<any> {
    const existing = await this.getPreferences(organizationId, userId);
    const categorySettings = updates.categorySettings ?? existing.categorySettings ?? {};
    const channelSettings = updates.channelSettings ?? existing.channelSettings ?? { in_app: true };
    const quietStart = updates.quietHoursStart !== undefined ? updates.quietHoursStart : existing.quietHoursStart;
    const quietEnd = updates.quietHoursEnd !== undefined ? updates.quietHoursEnd : existing.quietHoursEnd;
    const leadMins = updates.reminderLeadMinutes ?? existing.reminderLeadMinutes ?? 1440;
    const now = Date.now();

    const row = await db.queryOne<{ id: string }>(
      `SELECT id FROM notification_preferences WHERE organization_id = ? AND user_id = ?;`,
      [organizationId, userId]
    );

    if (row) {
      await db.execute(
        `UPDATE notification_preferences
         SET category_settings_json = ?, channel_settings_json = ?,
             quiet_hours_start = ?, quiet_hours_end = ?,
             reminder_lead_minutes = ?, updated_at = ?
         WHERE id = ?;`,
        [
          JSON.stringify(categorySettings),
          JSON.stringify(channelSettings),
          quietStart || null,
          quietEnd || null,
          leadMins,
          now,
          row.id,
        ]
      );
    } else {
      const id = `npref_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      await db.execute(
        `INSERT INTO notification_preferences (
          id, organization_id, user_id, category_settings_json, channel_settings_json,
          quiet_hours_start, quiet_hours_end, reminder_lead_minutes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          organizationId,
          userId,
          JSON.stringify(categorySettings),
          JSON.stringify(channelSettings),
          quietStart || null,
          quietEnd || null,
          leadMins,
          now,
        ]
      );
    }

    return this.getPreferences(organizationId, userId);
  }

  public async createNotification(params: {
    organizationId: string;
    recipientId: string;
    category: string;
    eventType: string;
    title: string;
    description: string;
    sourceType?: string;
    sourceId?: string;
    priority?: "low" | "normal" | "high" | "urgent";
    actionUrl?: string;
    dedupeKey?: string;
    expiresAt?: number;
  }): Promise<{ created: boolean; suppressed?: boolean; duplicate?: boolean; notification?: NotificationRecord }> {
    // Guardrail: never leak draft grades or private educator notes in notifications
    if (this.blockedCategories.has(params.category) || params.eventType.includes("draft_grade") || params.eventType.includes("private_note")) {
      throw new Error("Restricted academic payloads (draft grades or private notes) cannot be dispatched as notifications.");
    }

    const prefs = await this.getPreferences(params.organizationId, params.recipientId);
    if (prefs.categorySettings && prefs.categorySettings[params.category] === false) {
      return { created: false, suppressed: true };
    }

    if (params.dedupeKey) {
      const existing = await db.queryOne<{ id: string }>(
        `SELECT id FROM notifications WHERE organization_id = ? AND recipient_id = ? AND dedupe_key = ?;`,
        [params.organizationId, params.recipientId, params.dedupeKey]
      );
      if (existing) {
        return { created: false, duplicate: true };
      }
    }

    const id = `ntf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO notifications (
        id, organization_id, recipient_id, category, event_type, title, description,
        source_type, source_id, priority, action_url, dedupe_key, delivery_status,
        read_at, expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'delivered', NULL, ?, ?);`,
      [
        id,
        params.organizationId,
        params.recipientId,
        params.category,
        params.eventType,
        params.title,
        params.description,
        params.sourceType || null,
        params.sourceId || null,
        params.priority || "normal",
        params.actionUrl || null,
        params.dedupeKey || null,
        params.expiresAt || null,
        now,
      ]
    );

    // Record in-app delivery attempt
    await db.execute(
      `INSERT INTO notification_delivery_attempts (
        id, organization_id, notification_id, channel, status, provider_response, attempted_at
      ) VALUES (?, ?, ?, 'in_app', 'delivered', 'Stored in authoritative in-app inbox', ?);`,
      [`ndel_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, params.organizationId, id, now]
    );

    // Truthful external adapter reporting: never claim external success without an active provider
    for (const extChannel of ["email", "push", "desktop"]) {
      if (prefs.channelSettings && prefs.channelSettings[extChannel] === true) {
        await db.execute(
          `INSERT INTO notification_delivery_attempts (
            id, organization_id, notification_id, channel, status, provider_response, attempted_at
          ) VALUES (?, ?, ?, ?, 'not_configured', 'External delivery provider not configured in this environment', ?);`,
          [`ndel_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, params.organizationId, id, extChannel, now]
        );
      }
    }

    const notification = (await this.getNotificationById(params.organizationId, id))!;
    return { created: true, notification };
  }

  public async notifySectionEnrolledStudents(
    organizationId: string,
    sectionId: string,
    payload: {
      category: string;
      eventType: string;
      title: string;
      description: string;
      sourceType?: string;
      sourceId?: string;
      priority?: "low" | "normal" | "high" | "urgent";
      dedupePrefix?: string;
    }
  ): Promise<number> {
    const enrolledUsers = await db.query<{ userId: string }>(
      `SELECT sp.user_id as userId
       FROM enrollments en
       INNER JOIN student_profiles sp ON sp.id = en.student_id
       WHERE en.section_id = ? AND en.organization_id = ? AND en.status = 'enrolled';`,
      [sectionId, organizationId]
    );

    let count = 0;
    for (const u of enrolledUsers) {
      const res = await this.createNotification({
        organizationId,
        recipientId: u.userId,
        category: payload.category,
        eventType: payload.eventType,
        title: payload.title,
        description: payload.description,
        sourceType: payload.sourceType,
        sourceId: payload.sourceId,
        priority: payload.priority,
        dedupeKey: payload.dedupePrefix ? `${payload.dedupePrefix}:${u.userId}` : undefined,
      });
      if (res.created) count++;
    }
    return count;
  }

  public async getNotificationById(organizationId: string, id: string): Promise<NotificationRecord | null> {
    return db.queryOne<NotificationRecord>(
      `SELECT id, organization_id as organizationId, recipient_id as recipientId,
              category, event_type as eventType, title, description,
              source_type as sourceType, source_id as sourceId, priority,
              action_url as actionUrl, dedupe_key as dedupeKey,
              delivery_status as deliveryStatus, read_at as readAt,
              expires_at as expiresAt, created_at as createdAt
       FROM notifications WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listUserNotifications(
    organizationId: string,
    userId: string,
    unreadOnly = false
  ): Promise<NotificationRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, recipient_id as recipientId,
             category, event_type as eventType, title, description,
             source_type as sourceType, source_id as sourceId, priority,
             action_url as actionUrl, dedupe_key as dedupeKey,
             delivery_status as deliveryStatus, read_at as readAt,
             expires_at as expiresAt, created_at as createdAt
      FROM notifications
      WHERE organization_id = ? AND recipient_id = ?
    `;
    if (unreadOnly) {
      query += ` AND read_at IS NULL`;
    }
    query += ` ORDER BY created_at DESC LIMIT 100;`;
    return db.query<NotificationRecord>(query, [organizationId, userId]);
  }

  public async markRead(organizationId: string, id: string, userId: string): Promise<NotificationRecord | null> {
    const existing = await this.getNotificationById(organizationId, id);
    if (!existing || existing.recipientId !== userId) {
      return null;
    }

    await db.execute(
      `UPDATE notifications SET read_at = ? WHERE id = ? AND organization_id = ?;`,
      [Date.now(), id, organizationId]
    );
    return this.getNotificationById(organizationId, id);
  }

  public async getDeliveryAttempts(organizationId: string, notificationId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT id, notification_id as notificationId, channel, status,
              provider_response as providerResponse, attempted_at as attemptedAt
       FROM notification_delivery_attempts
       WHERE organization_id = ? AND notification_id = ? ORDER BY attempted_at ASC;`,
      [organizationId, notificationId]
    );
  }
}

export const notificationService = new NotificationService();
