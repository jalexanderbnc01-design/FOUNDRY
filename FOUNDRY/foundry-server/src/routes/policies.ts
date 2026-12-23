/**
 * Foundry Education Server — Institution Policy Routes
 * Enforces institution scoping and admin authorization for academic, AI, and privacy policies.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { policyService } from "../services/policy.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

router.get("/policies/me", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const policies = await policyService.getAllPolicies(orgId);
    res.status(200).json({ ok: true, policies });
  } catch (err: any) {
    next(err);
  }
});

async function handleGetPolicy(policyType: "academic" | "ai" | "privacy", req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const policy = await policyService.getPolicy(orgId, policyType);
    res.status(200).json({
      ok: true,
      policyType,
      settings: policy ? JSON.parse(policy.settingsJson || "{}") : {},
      updatedAt: policy?.updatedAt || null,
    });
  } catch (err: any) {
    next(err);
  }
}

async function handlePatchPolicy(policyType: "academic" | "ai" | "privacy", req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.user!.organizationId;
    const updated = await policyService.updatePolicy(orgId, policyType, req.body, req.user!.id);

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: `policy.${policyType}.update`,
      resource: "institution_policies",
      resourceId: updated.id,
      status: "success",
      ipAddress: req.ip,
    });

    res.status(200).json({
      ok: true,
      policyType,
      settings: JSON.parse(updated.settingsJson || "{}"),
      updatedAt: updated.updatedAt,
    });
  } catch (err: any) {
    next(err);
  }
}

router.get("/policies/academic", requireAuth, (req, res, next) => handleGetPolicy("academic", req as any, res, next));
router.patch("/policies/academic", requireAuth, requireRole(["institution_admin"]), (req, res, next) => handlePatchPolicy("academic", req as any, res, next));

router.get("/policies/ai", requireAuth, (req, res, next) => handleGetPolicy("ai", req as any, res, next));
router.patch("/policies/ai", requireAuth, requireRole(["institution_admin"]), (req, res, next) => handlePatchPolicy("ai", req as any, res, next));

router.get("/policies/privacy", requireAuth, (req, res, next) => handleGetPolicy("privacy", req as any, res, next));
router.patch("/policies/privacy", requireAuth, requireRole(["institution_admin"]), (req, res, next) => handlePatchPolicy("privacy", req as any, res, next));

export default router;
