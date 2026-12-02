/**
 * Foundry Education Server — Attendance Manager Service (ES-E01)
 * Manages authoritative classroom attendance, bulk roll calls, excused absences,
 * audited correction histories, and student/section/institution summaries.
 */
import { db } from "../database/index.js";
import { AttendanceRecord, AttendanceRevisionRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

const DEFAULT_STATES = new Set([
  "present",
  "absent",
  "late",
  "excused",
  "remote",
  "partial",
  "not_recorded",
]);

export class AttendanceService {
  public async isValidStatus(organizationId: string, status: string): Promise<boolean> {
    if (DEFAULT_STATES.has(status)) return true;
    const policy = await db.queryOne<{ settingsJson: string }>(
      `SELECT settings_json as settingsJson FROM institution_policies
       WHERE organization_id = ? AND policy_type = 'academic';`,
      [organizationId]
    );
    if (policy) {
      const parsed = JSON.parse(policy.settingsJson || "{}");
      if (Array.isArray(parsed.customAttendanceStates) && parsed.customAttendanceStates.includes(status)) {
        return true;
      }
    }
    return false;
  }

  public async recordAttendance(data: {
    organizationId: string;
    sectionId: string;
    studentId: string;
    scheduleId?: string;
    attendanceDate: string;
    status: string;
    recordedBy: string;
    notes?: string;
    isPublished?: boolean;
  }): Promise<AttendanceRecord> {
    if (!(await this.isValidStatus(data.organizationId, data.status))) {
      throw new Error(`Invalid attendance status '${data.status}'.`);
    }

    // Verify student enrollment in section
    const enrollment = await db.queryOne<{ id: string }>(
      `SELECT id FROM enrollments
       WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
      [data.organizationId, data.sectionId, data.studentId]
    );
    if (!enrollment) {
      throw new Error("Student is not enrolled in this class section.");
    }

    const now = Date.now();
    const existing = await db.queryOne<AttendanceRecord>(
      `SELECT id, status FROM attendance_records
       WHERE section_id = ? AND student_id = ? AND attendance_date = ? AND organization_id = ?;`,
      [data.sectionId, data.studentId, data.attendanceDate, data.organizationId]
    );

    let id: string;
    if (existing) {
      id = existing.id;
      await db.transaction(async () => {
        await db.execute(
          `UPDATE attendance_records
           SET status = ?, notes = COALESCE(?, notes), recorded_by = ?, recorded_time = ?,
               is_published = COALESCE(?, is_published), updated_at = ?
           WHERE id = ?;`,
          [
            data.status,
            data.notes ?? null,
            data.recordedBy,
            now,
            data.isPublished !== undefined ? (data.isPublished ? 1 : 0) : null,
            now,
            id,
          ]
        );
        if (existing.status !== data.status) {
          await db.execute(
            `INSERT INTO attendance_revisions (
              id, organization_id, attendance_id, previous_status, new_status, reason, changed_by, changed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
            [
              `attrev_${now}_${Math.random().toString(36).substring(2, 6)}`,
              data.organizationId,
              id,
              existing.status,
              data.status,
              data.notes || "Attendance status updated",
              data.recordedBy,
              now,
            ]
          );
        }
      });
    } else {
      id = `att_${now}_${Math.random().toString(36).substring(2, 6)}`;
      await db.execute(
        `INSERT INTO attendance_records (
          id, organization_id, section_id, student_id, schedule_id, attendance_date,
          status, recorded_time, recorded_by, notes, is_published, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          id,
          data.organizationId,
          data.sectionId,
          data.studentId,
          data.scheduleId || null,
          data.attendanceDate,
          data.status,
          now,
          data.recordedBy,
          data.notes || null,
          data.isPublished === false ? 0 : 1,
          now,
          now,
        ]
      );
    }

    const record = (await this.getAttendanceById(data.organizationId, id))!;

    if (record.isPublished === 1) {
      const stuUser = await db.queryOne<{ userId: string }>(
        `SELECT user_id as userId FROM student_profiles WHERE id = ?;`,
        [data.studentId]
      );
      if (stuUser) {
        await notificationService.createNotification({
          organizationId: data.organizationId,
          recipientId: stuUser.userId,
          category: "attendance",
          eventType: "attendance.updated",
          title: `Attendance Recorded (${record.attendanceDate})`,
          description: `Your attendance status for ${record.attendanceDate} is marked as '${record.status}'.`,
          sourceType: "attendance",
          sourceId: record.id,
          dedupeKey: `att:${record.id}:${record.updatedAt}`,
        });
      }
      await syncService.recordEvent({
        organizationId: data.organizationId,
        entityType: "attendance",
        entityId: record.id,
        action: "upsert",
        payload: record,
        accessScope: "section",
        scopeId: record.sectionId,
      });
    }

    return record;
  }

  public async bulkRecordAttendance(data: {
    organizationId: string;
    sectionId: string;
    attendanceDate: string;
    scheduleId?: string;
    recordedBy: string;
    entries: Array<{ studentId: string; status: string; notes?: string }>;
  }): Promise<AttendanceRecord[]> {
    const results: AttendanceRecord[] = [];
    for (const entry of data.entries) {
      const rec = await this.recordAttendance({
        organizationId: data.organizationId,
        sectionId: data.sectionId,
        studentId: entry.studentId,
        scheduleId: data.scheduleId,
        attendanceDate: data.attendanceDate,
        status: entry.status,
        recordedBy: data.recordedBy,
        notes: entry.notes,
        isPublished: true,
      });
      results.push(rec);
    }
    return results;
  }

  public async updateAttendance(
    organizationId: string,
    id: string,
    updates: { status?: string; notes?: string; reason?: string; isPublished?: boolean; changedBy: string }
  ): Promise<AttendanceRecord | null> {
    const existing = await this.getAttendanceById(organizationId, id);
    if (!existing) return null;

    if (updates.status && !(await this.isValidStatus(organizationId, updates.status))) {
      throw new Error(`Invalid attendance status '${updates.status}'.`);
    }

    const now = Date.now();
    await db.transaction(async () => {
      await db.execute(
        `UPDATE attendance_records
         SET status = COALESCE(?, status),
             notes = COALESCE(?, notes),
             is_published = COALESCE(?, is_published),
             updated_at = ?
         WHERE id = ? AND organization_id = ?;`,
        [
          updates.status ?? null,
          updates.notes ?? null,
          updates.isPublished !== undefined ? (updates.isPublished ? 1 : 0) : null,
          now,
          id,
          organizationId,
        ]
      );

      if (updates.status && updates.status !== existing.status) {
        await db.execute(
          `INSERT INTO attendance_revisions (
            id, organization_id, attendance_id, previous_status, new_status, reason, changed_by, changed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            `attrev_${now}_${Math.random().toString(36).substring(2, 6)}`,
            organizationId,
            id,
            existing.status,
            updates.status,
            updates.reason || "Official attendance correction",
            updates.changedBy,
            now,
          ]
        );
      }
    });

    return this.getAttendanceById(organizationId, id);
  }

  public async getAttendanceById(organizationId: string, id: string): Promise<AttendanceRecord | null> {
    return db.queryOne<AttendanceRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              student_id as studentId, schedule_id as scheduleId, attendance_date as attendanceDate,
              status, recorded_time as recordedTime, recorded_by as recordedBy,
              notes, is_published as isPublished, source_system_id as sourceSystemId,
              external_record_id as externalRecordId, provenance_json as provenanceJson,
              created_at as createdAt, updated_at as updatedAt
       FROM attendance_records WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async getSectionAttendance(
    organizationId: string,
    sectionId: string,
    date?: string
  ): Promise<AttendanceRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, section_id as sectionId,
             student_id as studentId, schedule_id as scheduleId, attendance_date as attendanceDate,
             status, recorded_time as recordedTime, recorded_by as recordedBy,
             notes, is_published as isPublished, created_at as createdAt, updated_at as updatedAt
      FROM attendance_records
      WHERE organization_id = ? AND section_id = ?
    `;
    const params: any[] = [organizationId, sectionId];
    if (date) {
      query += ` AND attendance_date = ?`;
      params.push(date);
    }
    query += ` ORDER BY attendance_date DESC, student_id ASC;`;
    return db.query<AttendanceRecord>(query, params);
  }

  public async getStudentAttendance(organizationId: string, studentId: string): Promise<AttendanceRecord[]> {
    return db.query<AttendanceRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              student_id as studentId, schedule_id as scheduleId, attendance_date as attendanceDate,
              status, recorded_time as recordedTime, recorded_by as recordedBy,
              notes, is_published as isPublished, created_at as createdAt, updated_at as updatedAt
       FROM attendance_records
       WHERE organization_id = ? AND student_id = ? AND is_published = 1
       ORDER BY attendance_date DESC;`,
      [organizationId, studentId]
    );
  }

  public async getStudentAttendanceSummary(organizationId: string, studentId: string): Promise<any> {
    const records = await this.getStudentAttendance(organizationId, studentId);
    const counts: Record<string, number> = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      remote: 0,
      partial: 0,
      other: 0,
    };
    for (const r of records) {
      if (r.status in counts) counts[r.status]++;
      else if (r.status !== "not_recorded") counts.other++;
    }
    const recordedTotal = records.filter((r) => r.status !== "not_recorded").length;
    const attended = counts.present + counts.late + counts.remote + counts.partial + counts.excused;
    const attendanceRate = recordedTotal > 0 ? Math.round((attended / recordedTotal) * 10000) / 100 : 100;

    return {
      studentId,
      totalSessionsRecorded: recordedTotal,
      counts,
      attendanceRate,
    };
  }

  public async getAttendanceHistory(organizationId: string, attendanceId: string): Promise<AttendanceRevisionRecord[]> {
    return db.query<AttendanceRevisionRecord>(
      `SELECT id, organization_id as organizationId, attendance_id as attendanceId,
              previous_status as previousStatus, new_status as newStatus,
              reason, changed_by as changedBy, changed_at as changedAt
       FROM attendance_revisions
       WHERE organization_id = ? AND attendance_id = ?
       ORDER BY changed_at DESC;`,
      [organizationId, attendanceId]
    );
  }

  public async getInstitutionAttendanceReport(organizationId: string): Promise<any> {
    const rows = await db.query<{ status: string; total: number }>(
      `SELECT status, COUNT(*) as total FROM attendance_records
       WHERE organization_id = ? GROUP BY status;`,
      [organizationId]
    );
    const total = rows.reduce((acc, r) => acc + r.total, 0);
    return { organizationId, totalRecords: total, breakdown: rows };
  }
}

export const attendanceService = new AttendanceService();
