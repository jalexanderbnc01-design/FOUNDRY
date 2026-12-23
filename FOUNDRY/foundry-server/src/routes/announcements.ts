/**
 * Foundry Education Server — Announcement Routes (ES-E04)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { announcementService } from "../services/announcement.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

router.get("/announcements", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.user!.role === "student") {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });
      const announcements = await announcementService.getStudentAnnouncements(req.user!.organizationId, sp.id, req.user!.id);
      return res.status(200).json({ ok: true, announcements });
    }
    const announcements = await announcementService.listInstitutionAnnouncements(req.user!.organizationId);
    res.status(200).json({ ok: true, announcements });
  } catch (err) {
    next(err);
  }
});

router.post("/announcements", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const { scopeType, scopeId, title, message } = req.body;
    if (!title || !message) {
      return res.status(400).json({ ok: false, error: "Title and message are required." });
    }

    const targetScope = scopeType || "section";
    if (req.user!.role === "educator") {
      if (targetScope === "institution" || targetScope === "campus") {
        return res.status(403).json({ ok: false, error: "Educators cannot publish institution-wide or campus-wide announcements." });
      }
      if (targetScope === "section" && scopeId) {
        const assigned = await sectionService.isEducatorAssigned(orgId, scopeId, req.user!.id);
        if (!assigned) {
          return res.status(403).json({ ok: false, error: "Educators may only announce to assigned class sections." });
        }
      }
    }

    const announcement = await announcementService.createAnnouncement({
      organizationId: orgId,
      authorId: req.user!.id,
      scopeType: targetScope,
      scopeId,
      title,
      message,
      attachments: req.body.attachments,
      priority: req.body.priority,
      publicationDate: req.body.publicationDate,
      expirationDate: req.body.expirationDate,
      status: req.body.status,
      requiresAcknowledgment: req.body.requiresAcknowledgment,
    });

    res.status(201).json({ ok: true, announcement });
  } catch (err) {
    next(err);
  }
});

router.get("/students/me/announcements", requireAuth, requireRole(["student"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const announcements = await announcementService.getStudentAnnouncements(orgId, sp.id, req.user!.id);
    res.status(200).json({ ok: true, announcements });
  } catch (err) {
    next(err);
  }
});

router.get("/sections/:id/announcements", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent) {
      const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
      const enr = sp
        ? await db.queryOne<{ id: string }>(
            `SELECT id FROM enrollments WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
            [orgId, req.params.id, sp.id]
          )
        : null;
      if (!enr) {
        return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this section." });
      }
    }

    const announcements = await announcementService.listSectionAnnouncements(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, announcements });
  } catch (err) {
    next(err);
  }
});

router.get("/announcements/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const ann = await announcementService.getAnnouncementById(req.user!.organizationId, req.params.id);
    if (!ann) return res.status(404).json({ ok: false, error: "Announcement not found." });

    if (req.user!.role === "student" && ann.status !== "published") {
      return res.status(403).json({ ok: false, error: "Draft or archived announcement is not accessible." });
    }

    res.status(200).json({ ok: true, announcement: ann });
  } catch (err) {
    next(err);
  }
});

router.patch("/announcements/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const updated = await announcementService.updateAnnouncement(req.user!.organizationId, req.params.id, req.user!.id, req.body);
    if (!updated) return res.status(404).json({ ok: false, error: "Announcement not found." });
    res.status(200).json({ ok: true, announcement: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/announcements/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await announcementService.getAnnouncementById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Announcement not found." });

    if (req.user!.role === "educator" && (existing.scopeType === "institution" || existing.scopeType === "campus")) {
      return res.status(403).json({ ok: false, error: "Educators cannot publish institution-wide announcements." });
    }

    const published = await announcementService.publishAnnouncement(orgId, req.params.id);
    res.status(200).json({ ok: true, announcement: published });
  } catch (err) {
    next(err);
  }
});

router.post("/announcements/:id/read", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await announcementService.getAnnouncementById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Announcement not found." });

    const status = await announcementService.markRead(orgId, req.params.id, req.user!.id, Boolean(req.body.acknowledge));
    res.status(200).json({ ok: true, ...status });
  } catch (err) {
    next(err);
  }
});

export default router;
