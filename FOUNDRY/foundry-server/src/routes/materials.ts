/**
 * Foundry Education Server — Learning Resource Routes (ES-E02)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { resourceService } from "../services/resource.service.js";
import { sectionService } from "../services/section.service.js";
import { auditService } from "../services/audit.service.js";
import { db } from "../database/index.js";

const router = Router();

async function isStudentEnrolledInSection(orgId: string, userId: string, sectionId: string | null | undefined): Promise<boolean> {
  if (!sectionId) return true; // Institution-wide resource
  const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [userId]);
  if (!sp) return false;
  const enr = await db.queryOne<{ id: string }>(
    `SELECT id FROM enrollments WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
    [orgId, sectionId, sp.id]
  );
  return Boolean(enr);
}

async function handleGetStudentMaterials(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [req.user!.id]);
    if (!sp) return res.status(404).json({ ok: false, error: "Student profile not found." });

    const materials = await resourceService.getStudentResources(req.user!.organizationId, sp.id);
    res.status(200).json({ ok: true, materials });
  } catch (err) {
    next(err);
  }
}
router.get("/students/me/materials", requireAuth, requireRole(["student"]), handleGetStudentMaterials);
router.get("/materials", requireAuth, requireRole(["student"]), handleGetStudentMaterials);

router.get("/sections/:id/materials", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent) {
      const enrolled = await isStudentEnrolledInSection(orgId, req.user!.id, req.params.id);
      if (!enrolled) return res.status(403).json({ ok: false, error: "You are not enrolled in this section." });
    }

    const materials = await resourceService.listSectionResources(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, materials });
  } catch (err) {
    next(err);
  }
});

router.post("/sections/:id/materials", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }

    const { title } = req.body;
    if (!title) return res.status(400).json({ ok: false, error: "Resource title is required." });

    const material = await resourceService.createResource({
      organizationId: orgId,
      courseId: section.courseId,
      sectionId: req.params.id,
      curriculumModuleId: req.body.curriculumModuleId,
      title,
      description: req.body.description,
      resourceType: req.body.resourceType || "document",
      authorName: req.body.authorName,
      educatorId: req.user!.id,
      externalUrl: req.body.externalUrl,
      fileName: req.body.fileName,
      fileSizeBytes: req.body.fileSizeBytes,
      mimeType: req.body.mimeType,
      fileContentBase64: req.body.fileContentBase64,
      sourceAttribution: req.body.sourceAttribution,
      licenseInfo: req.body.licenseInfo,
      status: req.body.status || "draft",
      availableFrom: req.body.availableFrom,
      availableUntil: req.body.availableUntil,
      sourceSystemId: req.body.sourceSystemId,
      externalRecordId: req.body.externalRecordId,
      provenance: req.body.provenance,
    });

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "material.create",
      resource: "learning_resources",
      resourceId: material.id,
      status: "success",
      ipAddress: req.ip,
    });

    res.status(201).json({ ok: true, material });
  } catch (err: any) {
    if (
      err.message.includes("not permitted") ||
      err.message.includes("Invalid filename") ||
      err.message.includes("exceeds maximum") ||
      err.message.includes("signature") ||
      err.message.includes("executable") ||
      err.message.includes("NUL bytes")
    ) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/materials/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const material = await resourceService.getResourceById(orgId, req.params.id);
    if (!material) return res.status(404).json({ ok: false, error: "Learning resource not found." });

    if (req.user!.role === "student") {
      if (material.status !== "published") {
        return res.status(403).json({ ok: false, error: "Unpublished learning resources are not accessible to students." });
      }
      const enrolled = await isStudentEnrolledInSection(orgId, req.user!.id, material.sectionId);
      if (!enrolled) {
        return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this section." });
      }
    }

    res.status(200).json({ ok: true, material });
  } catch (err) {
    next(err);
  }
});

router.patch("/materials/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await resourceService.getResourceById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Learning resource not found." });

    if (req.user!.role === "educator" && existing.sectionId) {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }

    const updated = await resourceService.updateResource(orgId, req.params.id, req.user!.id, req.body);
    if (!updated) return res.status(404).json({ ok: false, error: "Learning resource not found." });

    res.status(200).json({ ok: true, material: updated });
  } catch (err: any) {
    if (
      err.message.includes("not permitted") ||
      err.message.includes("Invalid filename") ||
      err.message.includes("exceeds maximum") ||
      err.message.includes("signature") ||
      err.message.includes("executable") ||
      err.message.includes("NUL bytes")
    ) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/materials/:id/publish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await resourceService.getResourceById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Learning resource not found." });
    if (req.user!.role === "educator" && existing.sectionId) {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }
    const updated = await resourceService.setStatus(orgId, req.params.id, "published");
    res.status(200).json({ ok: true, material: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/materials/:id/unpublish", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await resourceService.getResourceById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Learning resource not found." });
    if (req.user!.role === "educator" && existing.sectionId) {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }
    const updated = await resourceService.setStatus(orgId, req.params.id, "draft");
    res.status(200).json({ ok: true, material: updated });
  } catch (err) {
    next(err);
  }
});

router.post("/materials/:id/archive", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await resourceService.getResourceById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Learning resource not found." });
    if (req.user!.role === "educator" && existing.sectionId) {
      const assigned = await sectionService.isEducatorAssigned(orgId, existing.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }
    const updated = await resourceService.setStatus(orgId, req.params.id, "archived");
    res.status(200).json({ ok: true, material: updated });
  } catch (err) {
    next(err);
  }
});

router.get("/materials/:id/versions", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const material = await resourceService.getResourceById(orgId, req.params.id);
    if (!material) return res.status(404).json({ ok: false, error: "Learning resource not found." });

    const versions = await resourceService.getResourceVersions(orgId, req.params.id);
    res.status(200).json({ ok: true, versions });
  } catch (err) {
    next(err);
  }
});

router.get("/materials/:id/download", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const material = await resourceService.getResourceById(orgId, req.params.id);
    if (!material) return res.status(404).json({ ok: false, error: "Learning resource not found." });

    if (req.user!.role === "student") {
      if (material.status !== "published") {
        return res.status(403).json({ ok: false, error: "Unpublished learning resources cannot be downloaded." });
      }
      const enrolled = await isStudentEnrolledInSection(orgId, req.user!.id, material.sectionId);
      if (!enrolled) {
        return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this section." });
      }
    }

    let buffer: Buffer | null = null;
    try {
      buffer = resourceService.readResourceFile(material);
    } catch {
      return res.status(404).json({ ok: false, error: "Resource file payload not found or refused by storage policy." });
    }
    if (!buffer) {
      return res.status(404).json({ ok: false, error: "Resource file payload not found in storage." });
    }

    const rawFileName = material.fileName || `${material.id}.bin`;
    const safeDownloadName = rawFileName.replace(/["\r\n\\/;]/g, "_");
    res.setHeader("Content-Type", material.mimeType || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
    res.status(200).send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
