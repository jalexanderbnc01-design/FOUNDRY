/**
 * Foundry Education Server — Academic Calendar Routes (ES-E05)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { calendarService } from "../services/calendar.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

router.get("/students/me/calendar", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const timezone = typeof req.query.timezone === "string" ? req.query.timezone : undefined;
    const events = await calendarService.getStudentCalendar(orgId, sp.id, req.user!.id, timezone);
    res.status(200).json({ ok: true, events });
  } catch (err) {
    next(err);
  }
});

router.get("/educators/me/calendar", requireAuth, requireRole(["educator", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const events = await calendarService.getEducatorCalendar(req.user!.organizationId, req.user!.id);
    res.status(200).json({ ok: true, events });
  } catch (err) {
    next(err);
  }
});

router.get("/sections/:id/calendar", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      const enr = sp
        ? await db.queryOne<{ id: string }>(
            `SELECT id FROM enrollments WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
            [orgId, req.params.id, sp.id]
          )
        : null;
      if (!enr) return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this section." });
    }

    const events = await calendarService.getSectionCalendar(orgId, req.params.id);
    res.status(200).json({ ok: true, events });
  } catch (err) {
    next(err);
  }
});

async function handleGetInstitutionOrStudentCalendar(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });
      const timezone = typeof req.query.timezone === "string" ? req.query.timezone : undefined;
      const events = await calendarService.getStudentCalendar(req.user!.organizationId, sp.id, req.user!.id, timezone);
      return res.status(200).json({ ok: true, events });
    }

    const events = await calendarService.getInstitutionCalendar(req.user!.organizationId);
    res.status(200).json({ ok: true, events });
  } catch (err) {
    next(err);
  }
}

router.get("/institutions/me/calendar", requireAuth, handleGetInstitutionOrStudentCalendar);
router.get("/calendar/events", requireAuth, handleGetInstitutionOrStudentCalendar);

router.post("/calendar/events", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { title, eventType, startTime, endTime } = req.body;
    if (!title || !eventType || !startTime || !endTime) {
      return res.status(400).json({ ok: false, error: "title, eventType, startTime, and endTime are required." });
    }

    const event = await calendarService.createManualEvent({
      organizationId: req.user!.organizationId,
      eventSource: req.body.eventSource,
      eventType,
      sectionId: req.body.sectionId,
      title,
      description: req.body.description,
      startTime,
      endTime,
      timezone: req.body.timezone,
      recurrenceRule: req.body.recurrenceRule,
      location: req.body.location,
      audienceScope: req.body.audienceScope,
      audienceId: req.body.audienceId,
      externalProvider: req.body.externalProvider,
      externalEventId: req.body.externalEventId,
      createdBy: req.user!.id,
    });

    res.status(201).json({ ok: true, event });
  } catch (err) {
    next(err);
  }
});

router.patch("/calendar/events/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const updated = await calendarService.updateEvent(req.user!.organizationId, req.params.id, req.body);
    if (!updated) return res.status(404).json({ ok: false, error: "Calendar event not found." });
    res.status(200).json({ ok: true, event: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
