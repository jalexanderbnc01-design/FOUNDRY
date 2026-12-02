/**
 * Foundry Education Server — Department Management Routes
 * Enforces institution scoping, hierarchy validation, and department CRUD.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { departmentService } from "../services/department.service.js";
import { auditService } from "../services/audit.service.js";

const router = Router();

router.get("/departments", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const departments = await departmentService.listDepartments(orgId);
    res.status(200).json({ ok: true, departments });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/departments",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { name, code, campusId, description, departmentHeadId, parentDepartmentId, contact } = req.body;

      if (!name || !code) {
        return res.status(400).json({ ok: false, error: "Department name and code are required." });
      }

      const department = await departmentService.createDepartment({
        organizationId: orgId,
        name,
        code,
        campusId,
        description,
        departmentHeadId,
        parentDepartmentId,
        contact,
      });

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "department.create",
        resource: "departments",
        resourceId: department.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(201).json({ ok: true, department });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to create department" });
    }
  }
);

router.get("/departments/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const department = await departmentService.getDepartmentById(orgId, req.params.id);

    if (!department) {
      return res.status(404).json({ ok: false, error: "Department not found." });
    }

    res.status(200).json({ ok: true, department });
  } catch (err: any) {
    next(err);
  }
});

router.patch(
  "/departments/:id",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const department = await departmentService.updateDepartment(orgId, req.params.id, req.body);

      if (!department) {
        return res.status(404).json({ ok: false, error: "Department not found." });
      }

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "department.update",
        resource: "departments",
        resourceId: department.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(200).json({ ok: true, department });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to update department" });
    }
  }
);

router.get("/departments/:id/educators", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const dept = await departmentService.getDepartmentById(orgId, req.params.id);
    if (!dept) {
      return res.status(404).json({ ok: false, error: "Department not found." });
    }

    const educators = await departmentService.listEducatorsInDepartment(orgId, dept.name);
    res.status(200).json({ ok: true, educators });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/departments/:id/archive",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await departmentService.archiveDepartment(orgId, req.params.id);

      if (!success) {
        return res.status(404).json({ ok: false, error: "Department not found." });
      }

      await auditService.logEvent({
        organizationId: orgId,
        userId: req.user!.id,
        actorRole: req.user!.role,
        action: "department.archive",
        resource: "departments",
        resourceId: req.params.id,
        status: "success",
        ipAddress: req.ip,
      });

      res.status(200).json({ ok: true, message: "Department successfully archived." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
