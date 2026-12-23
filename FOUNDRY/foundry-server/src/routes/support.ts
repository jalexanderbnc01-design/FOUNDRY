/**
 * Foundry Education Server — Student Support Services Routes (ES-E09)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { supportService } from "../services/support.service.js";
import { db } from "../database/index.js";

const router = Router();

router.get("/support/services", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const services = await supportService.listServices(req.user!.organizationId);
    res.status(200).json({ ok: true, services });
  } catch (err) {
    next(err);
  }
});

router.post("/support/services", requireAuth, requireRole(["institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { department, name } = req.body;
    if (!department || !name) {
      return res.status(400).json({ ok: false, error: "department and name are required." });
    }

    const service = await supportService.createService({
      organizationId: req.user!.organizationId,
      department,
      name,
      serviceType: req.body.serviceType,
      description: req.body.description,
      availability: req.body.availability,
      contactEmail: req.body.contactEmail,
      contactPhone: req.body.contactPhone,
      appointmentRequired: req.body.appointmentRequired,
      externalWebsite: req.body.externalWebsite,
      externalProvider: req.body.externalProvider,
    });

    res.status(201).json({ ok: true, service });
  } catch (err) {
    next(err);
  }
});

router.get("/support/services/:id/providers", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const providers = await supportService.listServiceProviders(req.user!.organizationId, req.params.id);
    res.status(200).json({ ok: true, providers });
  } catch (err) {
    next(err);
  }
});

router.post("/support/services/:id/providers", requireAuth, requireRole(["institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { userId, title } = req.body;
    if (!userId || !title) {
      return res.status(400).json({ ok: false, error: "userId and title are required." });
    }

    const provider = await supportService.addServiceProvider({
      organizationId: req.user!.organizationId,
      serviceId: req.params.id,
      userId,
      title,
      bio: req.body.bio,
      officeLocation: req.body.officeLocation,
      officeHours: req.body.officeHours,
    });

    res.status(201).json({ ok: true, provider });
  } catch (err) {
    next(err);
  }
});

router.get("/students/me/appointments", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const appointments = await supportService.getStudentAppointments(req.user!.organizationId, sp.id);
    res.status(200).json({ ok: true, appointments });
  } catch (err) {
    next(err);
  }
});

router.post("/support/appointments", requireAuth, requireRole(["student", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    let studentId = req.body.studentId;
    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });
      studentId = sp.id;
    }

    const { serviceId, providerId, scheduledStart, scheduledEnd } = req.body;
    if (!serviceId || !providerId || !scheduledStart || !scheduledEnd || !studentId) {
      return res.status(400).json({ ok: false, error: "serviceId, providerId, scheduledStart, scheduledEnd, and studentId are required." });
    }

    const appointment = await supportService.requestAppointment({
      organizationId: orgId,
      serviceId,
      studentId,
      providerId,
      scheduledStart,
      scheduledEnd,
      durationMinutes: req.body.durationMinutes,
      location: req.body.location,
      studentNotes: req.body.studentNotes,
      isSensitive: req.body.isSensitive,
    });

    res.status(201).json({ ok: true, appointment: supportService.sanitizeAppointmentForStudent(appointment) });
  } catch (err: any) {
    if (err.message.includes("conflict")) {
      return res.status(409).json({ ok: false, error: err.message });
    }
    if (err.message.includes("Invalid appointment")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/support/appointments/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const appt = await supportService.getAppointmentById(orgId, req.params.id);
    if (!appt) return res.status(404).json({ ok: false, error: "Appointment not found." });

    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp || sp.id !== appt.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied to sensitive student support appointment." });
      }
      return res.status(200).json({ ok: true, appointment: supportService.sanitizeAppointmentForStudent(appt) });
    }

    // Educators who are NOT the assigned provider cannot view sensitive student support appointments
    if (req.user!.role === "educator" && appt.providerId !== req.user!.id) {
      return res.status(403).json({ ok: false, error: "Access denied: sensitive support records are restricted to assigned providers." });
    }

    res.status(200).json({ ok: true, appointment: appt });
  } catch (err) {
    next(err);
  }
});

router.post("/support/appointments/:id/confirm", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const updated = await supportService.updateAppointmentStatus(req.user!.organizationId, req.params.id, "confirmed", {
      providerNotesPrivate: req.body.providerNotesPrivate,
    });
    if (!updated) return res.status(404).json({ ok: false, error: "Appointment not found." });
    res.status(200).json({ ok: true, appointment: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/support/appointments/:id/cancel", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const appt = await supportService.getAppointmentById(orgId, req.params.id);
    if (!appt) return res.status(404).json({ ok: false, error: "Appointment not found." });

    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp || sp.id !== appt.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
    }

    const updated = await supportService.updateAppointmentStatus(orgId, req.params.id, "cancelled", {
      cancellationReason: req.body.reason || "Cancelled by request",
    });
    res.status(200).json({ ok: true, appointment: supportService.sanitizeAppointmentForStudent(updated!) });
  } catch (err) {
    next(err);
  }
});

router.post("/support/appointments/:id/reschedule", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const updated = await supportService.updateAppointmentStatus(req.user!.organizationId, req.params.id, "rescheduled", {
      scheduledStart: req.body.scheduledStart,
      scheduledEnd: req.body.scheduledEnd,
    });
    if (!updated) return res.status(404).json({ ok: false, error: "Appointment not found." });
    res.status(200).json({ ok: true, appointment: supportService.sanitizeAppointmentForStudent(updated) });
  } catch (err: any) {
    if (err.message.includes("conflict")) {
      return res.status(409).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

export default router;
