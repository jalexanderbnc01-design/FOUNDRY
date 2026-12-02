/**
 * Foundry Education Server — Institution Routes
 * Enforces institution scoping and CRUD/settings operations for organizations.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { institutionService } from "../services/institution.service.js";
import { db } from "../database/index.js";

const router = Router();

async function handleGetInstitutionMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const org = await institutionService.getInstitutionById(orgId);

    if (!org) {
      return res.status(404).json({ ok: false, error: "Institution not found." });
    }

    const settings = JSON.parse((org as any).settingsJson || "{}");

    res.status(200).json({
      ok: true,
      institution: {
        id: org.id,
        name: org.name,
        code: org.code,
        domain: org.domain,
        status: org.status,
        timezone: org.timezone,
        contactEmail: settings.supportEmail || `support@${org.domain}`,
        serverUrl: settings.portalUrl || "http://localhost:4000/api/v1",
        settings,
      },
    });
  } catch (err: any) {
    next(err);
  }
}

router.get("/institutions/me", requireAuth, handleGetInstitutionMe);
router.get("/institution/info", requireAuth, handleGetInstitutionMe);

router.get("/institutions/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    if (req.params.id !== orgId && req.user!.role !== "institution_admin") {
      return res.status(403).json({ ok: false, error: "Access denied to unrelated institution." });
    }

    const org = await institutionService.getInstitutionById(req.params.id);
    if (!org) {
      return res.status(404).json({ ok: false, error: "Institution not found." });
    }

    res.status(200).json({ ok: true, institution: org });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/institutions/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      if (req.params.id !== orgId) {
        return res.status(403).json({ ok: false, error: "Cannot modify a different institution." });
      }

      const { name, timezone, status } = req.body;
      const org = await institutionService.getInstitutionById(orgId);
      if (!org) {
        return res.status(404).json({ ok: false, error: "Institution not found." });
      }

      const updatedName = name !== undefined ? name : org.name;
      const updatedTz = timezone !== undefined ? timezone : org.timezone;
      const updatedStatus = status !== undefined ? status : org.status;
      const now = Date.now();

      await db.execute(
        `UPDATE organizations SET name = ?, timezone = ?, status = ?, updated_at = ? WHERE id = ?;`,
        [updatedName, updatedTz, updatedStatus, now, orgId]
      );

      const updated = await institutionService.getInstitutionById(orgId);
      res.status(200).json({ ok: true, institution: updated });
    } catch (err: any) {
      next(err);
    }
  }
);

router.get("/institutions/:id/settings", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    if (req.params.id !== orgId) {
      return res.status(403).json({ ok: false, error: "Access denied." });
    }

    const org = await institutionService.getInstitutionById(orgId);
    const settings = JSON.parse((org as any).settingsJson || "{}");
    res.status(200).json({ ok: true, settings });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/institutions/:id/settings",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      if (req.params.id !== orgId) {
        return res.status(403).json({ ok: false, error: "Access denied." });
      }

      const org = await institutionService.getInstitutionById(orgId);
      const existingSettings = JSON.parse((org as any).settingsJson || "{}");
      const newSettings = { ...existingSettings, ...req.body };
      const settingsJson = JSON.stringify(newSettings);

      await db.execute(
        `UPDATE organizations SET settings_json = ?, updated_at = ? WHERE id = ?;`,
        [settingsJson, Date.now(), orgId]
      );

      res.status(200).json({ ok: true, settings: newSettings });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
