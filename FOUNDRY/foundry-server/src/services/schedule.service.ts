/**
 * Foundry Education Server — Academic Scheduling Service
 * Manages class meetings, schedules, and conflict checks.
 */
import { db } from "../database/index.js";
import { ClassScheduleRecord } from "../database/schema.js";
import { calendarService } from "./calendar.service.js";

export class ScheduleService {
  public async listSchedules(organizationId: string, sectionId?: string): Promise<ClassScheduleRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, section_id as sectionId,
             meeting_type as meetingType, start_time as startTime, end_time as endTime,
             days_of_week as daysOfWeek, location, status, created_at as createdAt, updated_at as updatedAt
      FROM class_schedules WHERE organization_id = ?
    `;
    const params: any[] = [organizationId];

    if (sectionId) {
      query += ` AND section_id = ?`;
      params.push(sectionId);
    }

    query += ` ORDER BY start_time ASC;`;
    return db.query<ClassScheduleRecord>(query, params);
  }

  public async createSchedule(data: {
    organizationId: string;
    sectionId: string;
    meetingType?: string;
    startTime: string;
    endTime: string;
    daysOfWeek: string;
    location?: string;
  }): Promise<ClassScheduleRecord> {
    const id = `sch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO class_schedules (id, organization_id, section_id, meeting_type, start_time, end_time, days_of_week, location, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.sectionId,
        data.meetingType || "lecture",
        data.startTime,
        data.endTime,
        data.daysOfWeek,
        data.location || null,
        now,
        now,
      ]
    );

    const created = (await db.queryOne<ClassScheduleRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              meeting_type as meetingType, start_time as startTime, end_time as endTime,
              days_of_week as daysOfWeek, location, status, created_at as createdAt, updated_at as updatedAt
       FROM class_schedules WHERE id = ?;`,
      [id]
    )) as ClassScheduleRecord;

    await calendarService.upsertSourceEvent({
      organizationId: data.organizationId,
      eventSource: "class_schedule",
      eventType: "class_meeting",
      sectionId: data.sectionId,
      title: `${created.meetingType.toUpperCase()} (${created.daysOfWeek})`,
      description: `Class meeting ${created.startTime}–${created.endTime}`,
      startTime: `2026-09-01T${created.startTime}:00Z`,
      endTime: `2026-09-01T${created.endTime}:00Z`,
      recurrenceRule: `DAYS=${created.daysOfWeek}`,
      location: created.location || undefined,
      audienceScope: "section",
      audienceId: data.sectionId,
      sourceRecordType: "class_schedule",
      sourceRecordId: created.id,
      status: "active",
      createdBy: "system",
    });

    return created;
  }

  public async getStudentSchedule(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT cs.*, sec.section_code as sectionCode, c.code as courseCode, c.title as courseTitle
       FROM enrollments en
       INNER JOIN class_sections sec ON sec.id = en.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       INNER JOIN class_schedules cs ON cs.section_id = sec.id
       WHERE en.student_id = ? AND en.organization_id = ? AND en.status = 'enrolled';`,
      [studentId, organizationId]
    );
  }

  public async getEducatorSchedule(organizationId: string, educatorUserId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT cs.*, sec.section_code as sectionCode, c.code as courseCode, c.title as courseTitle
       FROM section_educators se
       INNER JOIN educator_profiles ep ON ep.id = se.educator_id
       INNER JOIN class_sections sec ON sec.id = se.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       INNER JOIN class_schedules cs ON cs.section_id = sec.id
       WHERE ep.user_id = ? AND se.organization_id = ?;`,
      [educatorUserId, organizationId]
    );
  }
}

export const scheduleService = new ScheduleService();
