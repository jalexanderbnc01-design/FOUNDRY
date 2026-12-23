/**
 * Foundry Education Server — Academic Calendar Service (ES-E05)
 * Unifies authoritative schedule, assignment, assessment, and institutional events
 * without duplicating class schedules or exposing unauthorized section events.
 */
import { db } from "../database/index.js";
import { CalendarEventRecord } from "../database/schema.js";
import { syncService } from "./sync.service.js";

export class CalendarService {
  public async upsertSourceEvent(data: {
    organizationId: string;
    eventSource: string;
    eventType: string;
    sectionId?: string | null;
    title: string;
    description?: string | null;
    startTime: string;
    endTime: string;
    timezone?: string;
    recurrenceRule?: string | null;
    location?: string | null;
    audienceScope: "institution" | "section" | "individual";
    audienceId?: string | null;
    sourceRecordType: string;
    sourceRecordId: string;
    status?: "active" | "cancelled";
    createdBy: string;
  }): Promise<CalendarEventRecord> {
    const now = Date.now();
    const existing = await db.queryOne<{ id: string }>(
      `SELECT id FROM calendar_events
       WHERE organization_id = ? AND source_record_type = ? AND source_record_id = ?;`,
      [data.organizationId, data.sourceRecordType, data.sourceRecordId]
    );

    let id: string;
    if (existing) {
      id = existing.id;
      await db.execute(
        `UPDATE calendar_events
         SET event_source = ?, event_type = ?, section_id = ?, title = ?, description = ?,
             start_time = ?, end_time = ?, timezone = ?, recurrence_rule = ?, location = ?,
             audience_scope = ?, audience_id = ?, status = ?, updated_at = ?
         WHERE id = ?;`,
        [
          data.eventSource,
          data.eventType,
          data.sectionId || null,
          data.title,
          data.description || null,
          data.startTime,
          data.endTime,
          data.timezone || "America/New_York",
          data.recurrenceRule || null,
          data.location || null,
          data.audienceScope,
          data.audienceId || null,
          data.status || "active",
          now,
          id,
        ]
      );
    } else {
      id = `cal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      await db.execute(
        `INSERT INTO calendar_events (
          id, organization_id, event_source, event_type, section_id, title, description,
          start_time, end_time, timezone, recurrence_rule, location,
          audience_scope, audience_id, source_record_type, source_record_id,
          status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          data.organizationId,
          data.eventSource,
          data.eventType,
          data.sectionId || null,
          data.title,
          data.description || null,
          data.startTime,
          data.endTime,
          data.timezone || "America/New_York",
          data.recurrenceRule || null,
          data.location || null,
          data.audienceScope,
          data.audienceId || null,
          data.sourceRecordType,
          data.sourceRecordId,
          data.status || "active",
          data.createdBy,
          now,
          now,
        ]
      );
    }

    const record = (await this.getEventById(data.organizationId, id))!;
    await syncService.recordEvent({
      organizationId: data.organizationId,
      entityType: "calendar_event",
      entityId: record.id,
      action: record.status === "cancelled" ? "delete" : "upsert",
      payload: record,
      accessScope: record.sectionId ? "section" : "institution",
      scopeId: record.sectionId || data.organizationId,
    });

    return record;
  }

  public async cancelSourceEvent(
    organizationId: string,
    sourceRecordType: string,
    sourceRecordId: string
  ): Promise<void> {
    const existing = await db.queryOne<{ id: string; sectionId: string | null }>(
      `SELECT id, section_id as sectionId FROM calendar_events
       WHERE organization_id = ? AND source_record_type = ? AND source_record_id = ?;`,
      [organizationId, sourceRecordType, sourceRecordId]
    );
    if (!existing) return;

    await db.execute(
      `UPDATE calendar_events SET status = 'cancelled', updated_at = ? WHERE id = ?;`,
      [Date.now(), existing.id]
    );

    await syncService.recordEvent({
      organizationId,
      entityType: "calendar_event",
      entityId: existing.id,
      action: "delete",
      payload: { id: existing.id, status: "cancelled", sourceRecordType, sourceRecordId },
      accessScope: existing.sectionId ? "section" : "institution",
      scopeId: existing.sectionId || organizationId,
    });
  }

  public async createManualEvent(data: {
    organizationId: string;
    eventSource?: string;
    eventType: string;
    sectionId?: string | null;
    title: string;
    description?: string;
    startTime: string;
    endTime: string;
    timezone?: string;
    recurrenceRule?: string;
    location?: string;
    audienceScope?: string;
    audienceId?: string;
    externalProvider?: string;
    externalEventId?: string;
    createdBy: string;
  }): Promise<CalendarEventRecord> {
    const id = `cal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO calendar_events (
        id, organization_id, event_source, event_type, section_id, title, description,
        start_time, end_time, timezone, recurrence_rule, location,
        audience_scope, audience_id, status, external_provider, external_event_id,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.eventSource || "institutional",
        data.eventType,
        data.sectionId || null,
        data.title,
        data.description || null,
        data.startTime,
        data.endTime,
        data.timezone || "America/New_York",
        data.recurrenceRule || null,
        data.location || null,
        data.audienceScope || (data.sectionId ? "section" : "institution"),
        data.audienceId || data.sectionId || null,
        data.externalProvider || null,
        data.externalEventId || null,
        data.createdBy,
        now,
        now,
      ]
    );

    const record = (await this.getEventById(data.organizationId, id))!;
    await syncService.recordEvent({
      organizationId: data.organizationId,
      entityType: "calendar_event",
      entityId: record.id,
      action: "upsert",
      payload: record,
      accessScope: record.sectionId ? "section" : "institution",
      scopeId: record.sectionId || data.organizationId,
    });
    return record;
  }

  public async updateEvent(
    organizationId: string,
    id: string,
    updates: Partial<{
      title: string;
      description: string;
      startTime: string;
      endTime: string;
      timezone: string;
      location: string;
      status: "active" | "cancelled";
    }>
  ): Promise<CalendarEventRecord | null> {
    const existing = await this.getEventById(organizationId, id);
    if (!existing) return null;

    await db.execute(
      `UPDATE calendar_events
       SET title = COALESCE(?, title),
           description = COALESCE(?, description),
           start_time = COALESCE(?, start_time),
           end_time = COALESCE(?, end_time),
           timezone = COALESCE(?, timezone),
           location = COALESCE(?, location),
           status = COALESCE(?, status),
           updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [
        updates.title ?? null,
        updates.description ?? null,
        updates.startTime ?? null,
        updates.endTime ?? null,
        updates.timezone ?? null,
        updates.location ?? null,
        updates.status ?? null,
        Date.now(),
        id,
        organizationId,
      ]
    );

    return this.getEventById(organizationId, id);
  }

  public async getEventById(organizationId: string, id: string): Promise<CalendarEventRecord | null> {
    return db.queryOne<CalendarEventRecord>(
      `SELECT id, organization_id as organizationId, event_source as eventSource,
              event_type as eventType, section_id as sectionId, title, description,
              start_time as startTime, end_time as endTime, timezone,
              recurrence_rule as recurrenceRule, location,
              audience_scope as audienceScope, audience_id as audienceId,
              source_record_type as sourceRecordType, source_record_id as sourceRecordId,
              status, external_provider as externalProvider, external_event_id as externalEventId,
              created_by as createdBy, created_at as createdAt, updated_at as updatedAt
       FROM calendar_events WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async getStudentCalendar(
    organizationId: string,
    studentProfileId: string,
    userId: string,
    timezone?: string
  ): Promise<any[]> {
    const org = await db.queryOne<{ timezone: string }>(
      `SELECT timezone FROM organizations WHERE id = ?;`,
      [organizationId]
    );
    const targetTz = timezone || org?.timezone || "America/New_York";

    const events = await db.query<CalendarEventRecord>(
      `SELECT DISTINCT ce.id, ce.organization_id as organizationId, ce.event_source as eventSource,
              ce.event_type as eventType, ce.section_id as sectionId, ce.title, ce.description,
              ce.start_time as startTime, ce.end_time as endTime, ce.timezone,
              ce.recurrence_rule as recurrenceRule, ce.location,
              ce.audience_scope as audienceScope, ce.audience_id as audienceId,
              ce.source_record_type as sourceRecordType, ce.source_record_id as sourceRecordId,
              ce.status, ce.created_by as createdBy, ce.created_at as createdAt, ce.updated_at as updatedAt
       FROM calendar_events ce
       LEFT JOIN enrollments en ON en.section_id = ce.section_id
         AND en.student_id = ? AND en.organization_id = ce.organization_id AND en.status = 'enrolled'
       WHERE ce.organization_id = ?
         AND (
           ce.audience_scope = 'institution'
           OR (ce.audience_scope = 'section' AND en.id IS NOT NULL)
           OR (ce.audience_scope = 'individual' AND (ce.audience_id = ? OR ce.audience_id = ?))
         )
       ORDER BY ce.start_time ASC;`,
      [studentProfileId, organizationId, userId, studentProfileId]
    );

    return events.map((ev) => ({
      ...ev,
      requestedTimezone: targetTz,
      isOfficialInstitutionEvent: true,
    }));
  }

  public async getEducatorCalendar(organizationId: string, educatorUserId: string): Promise<CalendarEventRecord[]> {
    return db.query<CalendarEventRecord>(
      `SELECT DISTINCT ce.id, ce.organization_id as organizationId, ce.event_source as eventSource,
              ce.event_type as eventType, ce.section_id as sectionId, ce.title, ce.description,
              ce.start_time as startTime, ce.end_time as endTime, ce.timezone,
              ce.recurrence_rule as recurrenceRule, ce.location,
              ce.audience_scope as audienceScope, ce.audience_id as audienceId,
              ce.source_record_type as sourceRecordType, ce.source_record_id as sourceRecordId,
              ce.status, ce.created_by as createdBy, ce.created_at as createdAt, ce.updated_at as updatedAt
       FROM calendar_events ce
       LEFT JOIN section_educators se ON se.section_id = ce.section_id AND se.organization_id = ce.organization_id
       LEFT JOIN educator_profiles ep ON ep.id = se.educator_id
       WHERE ce.organization_id = ?
         AND (
           ce.audience_scope = 'institution'
           OR ep.user_id = ?
           OR ce.created_by = ?
         )
       ORDER BY ce.start_time ASC;`,
      [organizationId, educatorUserId, educatorUserId]
    );
  }

  public async getSectionCalendar(organizationId: string, sectionId: string): Promise<CalendarEventRecord[]> {
    return db.query<CalendarEventRecord>(
      `SELECT id, organization_id as organizationId, event_source as eventSource,
              event_type as eventType, section_id as sectionId, title, description,
              start_time as startTime, end_time as endTime, timezone,
              recurrence_rule as recurrenceRule, location,
              audience_scope as audienceScope, audience_id as audienceId,
              source_record_type as sourceRecordType, source_record_id as sourceRecordId,
              status, created_by as createdBy, created_at as createdAt, updated_at as updatedAt
       FROM calendar_events
       WHERE organization_id = ? AND section_id = ?
       ORDER BY start_time ASC;`,
      [organizationId, sectionId]
    );
  }

  public async getInstitutionCalendar(organizationId: string): Promise<CalendarEventRecord[]> {
    return db.query<CalendarEventRecord>(
      `SELECT id, organization_id as organizationId, event_source as eventSource,
              event_type as eventType, section_id as sectionId, title, description,
              start_time as startTime, end_time as endTime, timezone,
              recurrence_rule as recurrenceRule, location,
              audience_scope as audienceScope, audience_id as audienceId,
              source_record_type as sourceRecordType, source_record_id as sourceRecordId,
              status, created_by as createdBy, created_at as createdAt, updated_at as updatedAt
       FROM calendar_events
       WHERE organization_id = ?
       ORDER BY start_time ASC;`,
      [organizationId]
    );
  }
}

export const calendarService = new CalendarService();
