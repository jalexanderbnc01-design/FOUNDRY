/**
 * Foundry Education Server — Attendance Routes (ES-E01)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { attendanceService } from "../services/attendance.service.js";
import { sectionService } from "../services/section.service.js";
import { auditService } from "../services/audit.service.js";
import { db } from "../database/index.js";

const router = Router();

async function handleGetStudentAttendance(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const records = await attendanceService.getStudentAttendance(orgId, studentProfile.id);
    res.status(200).json({ ok: true, attendance: records, records });
  } catch (err) {
    next(err);
  }
}
router.get("/students/me/attendance", requireAuth, requireRole(["student"]), handleGetStudentAttendance);
router.get("/attendance", requireAuth, requireRole(["student"]), handleGetStudentAttendance);

router.get("/students/me/attendance/summary", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const studentProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!studentProfile) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const summary = await attendanceService.getStudentAttendanceSummary(orgId, studentProfile.id);
    res.status(200).json({ ok: true, summary });
  } catch (err) {
    next(err);
  }
});

router.get("/sections/:id/attendance", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    const date = typeof req.query.date === "string" ? req.query.date : undefined;
    const records = await attendanceService.getSectionAttendance(orgId, req.params.id, date);
    res.status(200).json({ ok: true, attendance: records });
  } catch (err) {
    next(err);
  }
});

router.post("/sections/:id/attendance", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    const { studentId, scheduleId, attendanceDate, status, notes, isPublished } = req.body;
    if (!studentId || !attendanceDate || !status) {
      return res.status(400).json({ ok: false, error: "studentId, attendanceDate, and status are required." });
    }

    const record = await attendanceService.recordAttendance({
      organizationId: orgId,
      sectionId: req.params.id,
      studentId,
      scheduleId,
      attendanceDate,
      status,
      recordedBy: req.user!.id,
      notes,
      isPublished,
    });

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "attendance.record",
      resource: "attendance_records",
      resourceId: record.id,
      status: "success",
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true, attendance: record });
  } catch (err: any) {
    if (err.message.includes("Invalid attendance") || err.message.includes("not enrolled")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/sections/:id/attendance/bulk", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    const { attendanceDate, scheduleId, entries } = req.body;
    if (!attendanceDate || !Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ ok: false, error: "attendanceDate and non-empty entries array are required." });
    }

    const records = await attendanceService.bulkRecordAttendance({
      organizationId: orgId,
      sectionId: req.params.id,
      attendanceDate,
      scheduleId,
      recordedBy: req.user!.id,
      entries,
    });

    res.status(201).json({ ok: true, count: records.length, attendance: records });
  } catch (err: any) {
    if (err.message.includes("Invalid attendance") || err.message.includes("not enrolled")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/attendance/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const record = await attendanceService.getAttendanceById(orgId, req.params.id);
    if (!record) return res.status(404).json({ ok: false, error: "Attendance record not found." });

    if (req.user!.role === "student") {
      const stuProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!stuProfile || stuProfile.id !== record.studentId || record.isPublished !== 1) {
        return res.status(403).json({ ok: false, error: "Access denied to this attendance record." });
      }
    }

    res.status(200).json({ ok: true, attendance: record });
  } catch (err) {
    next(err);
  }
});

router.patch("/attendance/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await attendanceService.getAttendanceById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Attendance record not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    const updated = await attendanceService.updateAttendance(orgId, req.params.id, {
      status: req.body.status,
      notes: req.body.notes,
      reason: req.body.reason,
      isPublished: req.body.isPublished,
      changedBy: req.user!.id,
    });

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "attendance.correct",
      resource: "attendance_records",
      resourceId: req.params.id,
      status: "success",
      ipAddress: req.ip,
      details: { previousStatus: existing.status, newStatus: updated?.status, reason: req.body.reason },
    });

    res.status(200).json({ ok: true, attendance: updated });
  } catch (err: any) {
    if (err.message.includes("Invalid attendance")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/attendance/:id/history", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const record = await attendanceService.getAttendanceById(orgId, req.params.id);
    if (!record) return res.status(404).json({ ok: false, error: "Attendance record not found." });

    if (req.user!.role === "student") {
      const stuProfile = await db.queryOne<any>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!stuProfile || stuProfile.id !== record.studentId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }
    }

    const history = await attendanceService.getAttendanceHistory(orgId, req.params.id);
    res.status(200).json({ ok: true, history });
  } catch (err) {
    next(err);
  }
});

router.get("/admin/attendance/report", requireAuth, requireRole(["institution_admin", "system_auditor"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const report = await attendanceService.getInstitutionAttendanceReport(req.user!.organizationId);
    res.status(200).json({ ok: true, report });
  } catch (err) {
    next(err);
  }
});

export default router;
