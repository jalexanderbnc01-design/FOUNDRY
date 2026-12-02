/**
 * Foundry Education Server — Educational Media Routes (ES-E03)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { mediaService } from "../services/media.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

async function isStudentEnrolled(orgId: string, userId: string, sectionId: string | null | undefined): Promise<boolean> {
  if (!sectionId) return true;
  const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [userId]);
  if (!sp) return false;
  const enr = await db.queryOne<{ id: string }>(
    `SELECT id FROM enrollments WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
    [orgId, sectionId, sp.id]
  );
  return Boolean(enr);
}

router.get("/sections/:id/media", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent && !(await isStudentEnrolled(orgId, req.user!.id, req.params.id))) {
      return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this section." });
    }

    const media = await mediaService.listSectionMedia(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, media });
  } catch (err) {
    next(err);
  }
});

router.post("/sections/:id/media", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }

    if (!req.body.title) return res.status(400).json({ ok: false, error: "Media title is required." });

    const media = await mediaService.registerMedia({
      organizationId: orgId,
      sectionId: req.params.id,
      educatorId: req.user!.id,
      title: req.body.title,
      description: req.body.description,
      durationSeconds: req.body.durationSeconds,
      mediaType: req.body.mediaType,
      storageLocation: req.body.storageLocation,
      externalProvider: req.body.externalProvider,
      externalUrl: req.body.externalUrl,
      thumbnailRef: req.body.thumbnailRef,
      sourceAttribution: req.body.sourceAttribution,
      licenseInfo: req.body.licenseInfo,
      status: req.body.status || "draft",
      accessRestrictions: req.body.accessRestrictions,
      transcript: req.body.transcript,
      captions: req.body.captions,
    });

    res.status(201).json({ ok: true, media });
  } catch (err) {
    next(err);
  }
});

router.get("/media/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const media = await mediaService.getMediaById(orgId, req.params.id);
    if (!media) return res.status(404).json({ ok: false, error: "Media resource not found." });

    if (req.user!.role === "student") {
      if (media.status !== "published") {
        return res.status(403).json({ ok: false, error: "Unpublished media is not accessible." });
      }
      if (!(await isStudentEnrolled(orgId, req.user!.id, media.sectionId))) {
        return res.status(403).json({ ok: false, error: "Access denied to restricted section media." });
      }
    }

    res.status(200).json({ ok: true, media });
  } catch (err) {
    next(err);
  }
});

router.post("/media/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await mediaService.getMediaById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Media resource not found." });
    if (req.user!.role === "educator" && existing.sectionId) {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this class section." });
    }
    const media = await mediaService.publishMedia(orgId, req.params.id);
    res.status(200).json({ ok: true, media });
  } catch (err) {
    next(err);
  }
});

router.get("/media/:id/transcript", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const media = await mediaService.getMediaById(orgId, req.params.id);
    if (!media) return res.status(404).json({ ok: false, error: "Media resource not found." });

    if (req.user!.role === "student") {
      if (media.status !== "published" || !(await isStudentEnrolled(orgId, req.user!.id, media.sectionId))) {
        return res.status(403).json({ ok: false, error: "Access denied to this media transcript." });
      }
    }

    const transcript = await mediaService.getTranscript(orgId, req.params.id);
    if (!transcript) return res.status(404).json({ ok: false, error: "Transcript not available." });

    res.status(200).json({ ok: true, transcript });
  } catch (err) {
    next(err);
  }
});

router.get("/media/:id/captions", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const media = await mediaService.getMediaById(orgId, req.params.id);
    if (!media) return res.status(404).json({ ok: false, error: "Media resource not found." });

    if (req.user!.role === "student" && (media.status !== "published" || !(await isStudentEnrolled(orgId, req.user!.id, media.sectionId)))) {
      return res.status(403).json({ ok: false, error: "Access denied to media captions." });
    }

    const captions = await mediaService.getCaptions(orgId, req.params.id);
    res.status(200).json({ ok: true, captions });
  } catch (err) {
    next(err);
  }
});

export default router;
