/**
 * Foundry Education Server — Permissions Routes
 * Returns authoritative role and permission grants for the authenticated actor.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { db } from "../database/index.js";
import { PermissionRecord } from "../database/schema.js";

const router = Router();

router.get("/permissions/me", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      res.status(401).json({ ok: false, error: "Unauthorized" });
      return;
    }

    // Retrieve all permissions attached to user's assigned roles
    const permissions = await db.query<PermissionRecord>(
      `SELECT DISTINCT p.* FROM permissions p
       INNER JOIN role_permissions rp ON rp.permission_id = p.id
       INNER JOIN user_roles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?
       ORDER BY p.resource ASC, p.action ASC;`,
      [req.user.id]
    );

    res.status(200).json({
      ok: true,
      userId: req.user.id,
      role: req.user.role,
      organizationId: req.user.organizationId,
      permissions: permissions.map((p) => ({
        id: p.id,
        name: p.name,
        resource: p.resource,
        action: p.action,
        description: p.description,
      })),
    });
  } catch (err: any) {
    next(err);
  }
});

export default router;
