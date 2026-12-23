/**
 * Foundry Education Server — Student Support Services (ES-E09)
 * Manages institutional advising, tutoring, office hours, library/tech support directories,
 * and confidential appointment scheduling with provider overlap detection.
 */
import { db } from "../database/index.js";
import { StudentServiceRecord, AppointmentRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

export class SupportService {
  public async createService(data: {
    organizationId: string;
    department: string;
    name: string;
    serviceType?: string;
    description?: string;
    availability?: any;
    contactEmail?: string;
    contactPhone?: string;
    appointmentRequired?: boolean;
    externalWebsite?: string;
    externalProvider?: string;
  }): Promise<StudentServiceRecord> {
    const id = `svc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO student_services (
        id, organization_id, department, name, service_type, description,
        availability_json, contact_email, contact_phone, appointment_required,
        external_website, external_provider, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?);`,
      [
        id,
        data.organizationId,
        data.department,
        data.name,
        data.serviceType || "advising",
        data.description || null,
        JSON.stringify(data.availability || {}),
        data.contactEmail || null,
        data.contactPhone || null,
        data.appointmentRequired === false ? 0 : 1,
        data.externalWebsite || null,
        data.externalProvider || null,
        now,
        now,
      ]
    );

    return (await this.getServiceById(data.organizationId, id))!;
  }

  public async getServiceById(organizationId: string, id: string): Promise<StudentServiceRecord | null> {
    return db.queryOne<StudentServiceRecord>(
      `SELECT id, organization_id as organizationId, department, name, service_type as serviceType,
              description, availability_json as availabilityJson, contact_email as contactEmail,
              contact_phone as contactPhone, appointment_required as appointmentRequired,
              external_website as externalWebsite, external_provider as externalProvider,
              status, created_at as createdAt, updated_at as updatedAt
       FROM student_services WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listServices(organizationId: string): Promise<StudentServiceRecord[]> {
    return db.query<StudentServiceRecord>(
      `SELECT id, organization_id as organizationId, department, name, service_type as serviceType,
              description, availability_json as availabilityJson, contact_email as contactEmail,
              contact_phone as contactPhone, appointment_required as appointmentRequired,
              external_website as externalWebsite, external_provider as externalProvider,
              status, created_at as createdAt, updated_at as updatedAt
       FROM student_services WHERE organization_id = ? AND status = 'active' ORDER BY name ASC;`,
      [organizationId]
    );
  }

  public async addServiceProvider(data: {
    organizationId: string;
    serviceId: string;
    userId: string;
    title: string;
    bio?: string;
    officeLocation?: string;
    officeHours?: any;
  }): Promise<any> {
    const id = `sprov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    await db.execute(
      `INSERT INTO service_providers (
        id, organization_id, service_id, user_id, title, bio, office_location, office_hours_json, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?);`,
      [
        id,
        data.organizationId,
        data.serviceId,
        data.userId,
        data.title,
        data.bio || null,
        data.officeLocation || null,
        JSON.stringify(data.officeHours || {}),
        now,
      ]
    );
    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, service_id as serviceId, user_id as userId,
              title, bio, office_location as officeLocation, office_hours_json as officeHoursJson,
              is_active as isActive, created_at as createdAt
       FROM service_providers WHERE id = ?;`,
      [id]
    );
  }

  public async listServiceProviders(organizationId: string, serviceId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT sp.id, sp.service_id as serviceId, sp.user_id as userId, sp.title,
              sp.office_location as officeLocation, sp.office_hours_json as officeHoursJson,
              u.display_name as displayName, u.email
       FROM service_providers sp
       INNER JOIN users u ON u.id = sp.user_id
       WHERE sp.organization_id = ? AND sp.service_id = ? AND sp.is_active = 1;`,
      [organizationId, serviceId]
    );
  }

  public async requestAppointment(data: {
    organizationId: string;
    serviceId: string;
    studentId: string;
    providerId: string;
    scheduledStart: string;
    scheduledEnd: string;
    durationMinutes?: number;
    location?: string;
    studentNotes?: string;
    isSensitive?: boolean;
  }): Promise<AppointmentRecord> {
    const startMs = new Date(data.scheduledStart).getTime();
    const endMs = new Date(data.scheduledEnd).getTime();
    if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
      throw new Error("Invalid appointment time window: scheduledEnd must be after scheduledStart.");
    }

    // Conflict detection for the assigned provider
    const conflicts = await db.query<AppointmentRecord>(
      `SELECT id, scheduled_start as scheduledStart, scheduled_end as scheduledEnd
       FROM appointments
       WHERE organization_id = ? AND provider_id = ?
         AND status IN ('requested', 'confirmed', 'rescheduled')
         AND scheduled_start < ? AND scheduled_end > ?;`,
      [data.organizationId, data.providerId, data.scheduledEnd, data.scheduledStart]
    );
    if (conflicts.length > 0) {
      throw new Error("Appointment scheduling conflict: provider already has an overlapping appointment.");
    }

    const id = `appt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const duration = data.durationMinutes ?? Math.round((endMs - startMs) / 60000);

    await db.execute(
      `INSERT INTO appointments (
        id, organization_id, service_id, student_id, provider_id,
        scheduled_start, scheduled_end, duration_minutes, location,
        status, student_notes, is_sensitive, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.serviceId,
        data.studentId,
        data.providerId,
        data.scheduledStart,
        data.scheduledEnd,
        duration,
        data.location || null,
        data.studentNotes || null,
        data.isSensitive ? 1 : 0,
        now,
        now,
      ]
    );

    const record = (await this.getAppointmentById(data.organizationId, id))!;
    await syncService.recordEvent({
      organizationId: data.organizationId,
      entityType: "support_appointment",
      entityId: record.id,
      action: "upsert",
      payload: this.sanitizeAppointmentForStudent(record),
      accessScope: "student_profile",
      scopeId: record.studentId,
    });
    return record;
  }

  public async updateAppointmentStatus(
    organizationId: string,
    id: string,
    status: "confirmed" | "rescheduled" | "completed" | "cancelled",
    options?: {
      scheduledStart?: string;
      scheduledEnd?: string;
      providerNotesPrivate?: string;
      cancellationReason?: string;
    }
  ): Promise<AppointmentRecord | null> {
    const existing = await this.getAppointmentById(organizationId, id);
    if (!existing) return null;

    if (options?.scheduledStart && options?.scheduledEnd) {
      const conflicts = await db.query<AppointmentRecord>(
        `SELECT id FROM appointments
         WHERE organization_id = ? AND provider_id = ? AND id != ?
           AND status IN ('requested', 'confirmed', 'rescheduled')
           AND scheduled_start < ? AND scheduled_end > ?;`,
        [organizationId, existing.providerId, id, options.scheduledEnd, options.scheduledStart]
      );
      if (conflicts.length > 0) {
        throw new Error("Reschedule conflict: provider already booked for the requested time.");
      }
    }

    await db.execute(
      `UPDATE appointments
       SET status = ?,
           scheduled_start = COALESCE(?, scheduled_start),
           scheduled_end = COALESCE(?, scheduled_end),
           provider_notes_private = COALESCE(?, provider_notes_private),
           cancellation_reason = COALESCE(?, cancellation_reason),
           updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [
        status,
        options?.scheduledStart ?? null,
        options?.scheduledEnd ?? null,
        options?.providerNotesPrivate ?? null,
        options?.cancellationReason ?? null,
        Date.now(),
        id,
        organizationId,
      ]
    );

    const updated = (await this.getAppointmentById(organizationId, id))!;
    const stuUser = await db.queryOne<{ userId: string }>(
      `SELECT user_id as userId FROM student_profiles WHERE id = ?;`,
      [updated.studentId]
    );
    if (stuUser) {
      await notificationService.createNotification({
        organizationId,
        recipientId: stuUser.userId,
        category: "appointment",
        eventType: `appointment.${status}`,
        title: `Support Appointment ${status.charAt(0).toUpperCase() + status.slice(1)}`,
        description: `Your support appointment scheduled for ${updated.scheduledStart} is now ${status}.`,
        sourceType: "appointment",
        sourceId: updated.id,
        dedupeKey: `appt:${updated.id}:${status}:${updated.updatedAt}`,
      });
    }

    return updated;
  }

  public async getAppointmentById(organizationId: string, id: string): Promise<AppointmentRecord | null> {
    return db.queryOne<AppointmentRecord>(
      `SELECT id, organization_id as organizationId, service_id as serviceId,
              student_id as studentId, provider_id as providerId,
              scheduled_start as scheduledStart, scheduled_end as scheduledEnd,
              duration_minutes as durationMinutes, location, status,
              student_notes as studentNotes, provider_notes_private as providerNotesPrivate,
              is_sensitive as isSensitive, cancellation_reason as cancellationReason,
              created_at as createdAt, updated_at as updatedAt
       FROM appointments WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async getStudentAppointments(organizationId: string, studentId: string): Promise<any[]> {
    const rows = await db.query<AppointmentRecord>(
      `SELECT id, organization_id as organizationId, service_id as serviceId,
              student_id as studentId, provider_id as providerId,
              scheduled_start as scheduledStart, scheduled_end as scheduledEnd,
              duration_minutes as durationMinutes, location, status,
              student_notes as studentNotes, is_sensitive as isSensitive,
              cancellation_reason as cancellationReason,
              created_at as createdAt, updated_at as updatedAt
       FROM appointments WHERE organization_id = ? AND student_id = ? ORDER BY scheduled_start ASC;`,
      [organizationId, studentId]
    );
    return rows.map((r) => this.sanitizeAppointmentForStudent(r));
  }

  public sanitizeAppointmentForStudent(appt: AppointmentRecord): any {
    const { providerNotesPrivate, ...safe } = appt;
    return safe;
  }
}

export const supportService = new SupportService();
