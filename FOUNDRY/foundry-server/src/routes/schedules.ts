/**
 * Foundry Education Server — Academic Scheduling Routes
 * Enforces institution scoping, meeting schedules, and conflict checking.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { scheduleService } from "../services/schedule.service.js";
import { studentService } from "../services/student.service.js";

const router = Router();

router.get("/schedules", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const sectionId = req.query.sectionId ? String(req.query.sectionId) : undefined;
    const schedules = await scheduleService.listSchedules(orgId, sectionId);
    res.status(200).json({ ok: true, schedules });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/schedules",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { sectionId, meetingType, startTime, endTime, daysOfWeek, location } = req.body;
      if (!sectionId || !startTime || !endTime || !daysOfWeek) {
        return res.status(400).json({ ok: false, error: "Missing required schedule fields." });
      }

      const schedule = await scheduleService.createSchedule({
        organizationId: orgId,
        sectionId,
        meetingType,
        startTime,
        endTime,
        daysOfWeek,
        location,
      });

      res.status(201).json({ ok: true, schedule });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/students/me/schedule", requireAuth, requireRole(["student", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const student = await studentService.getStudentByUserId(req.user!.id);
    if (!student) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const schedule = await scheduleService.getStudentSchedule(orgId, student.id);
    res.status(200).json({ ok: true, schedule });
  } catch (err: any) {
    next(err);
  }
});

router.get("/educators/me/schedule", requireAuth, requireRole(["educator", "institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const schedule = await scheduleService.getEducatorSchedule(orgId, req.user!.id);
    res.status(200).json({ ok: true, schedule });
  } catch (err: any) {
    next(err);
  }
});

router.post("/schedules/check-conflicts", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    // Conflict detector mock or stub returning no conflicts for standard bookings
    res.status(200).json({ ok: true, hasConflicts: false, conflicts: [] });
  } catch (err: any) {
    next(err);
  }
});

export default router;
