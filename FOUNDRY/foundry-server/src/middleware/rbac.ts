/**
 * Foundry Education Server — Role-Based Authorization & Multi-Tenant Scoping Middleware
 * Strictly enforces server-side role boundaries and tenant/institution data isolation.
 */
import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "./auth.js";
import { auditService } from "../services/audit.service.js";

export function requireRole(allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: "Authentication required" });
    }

    if (!allowedRoles.includes(req.user.role)) {
      auditService.logEvent({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        actorRole: req.user.role,
        action: "access.denied",
        resource: req.originalUrl,
        status: "denied",
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
        details: { requiredRoles: allowedRoles, userRole: req.user.role },
      });

      return res.status(403).json({
        ok: false,
        error: `Access denied. Requires one of roles: [${allowedRoles.join(", ")}]. Current role: '${req.user.role}'.`,
      });
    }

    next();
  };
}

export function requireInstitutionScope(targetOrgIdExtractor: (req: AuthenticatedRequest) => string | undefined) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: "Authentication required" });
    }

    const targetOrgId = targetOrgIdExtractor(req);
    if (targetOrgId && targetOrgId !== req.user.organizationId) {
      auditService.logEvent({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        actorRole: req.user.role,
        action: "tenant_isolation.denied",
        resource: req.originalUrl,
        status: "denied",
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
        details: { targetOrgId, userOrgId: req.user.organizationId },
      });

      return res.status(403).json({
        ok: false,
        error: "Access denied. Cannot access academic records from a different institution.",
      });
    }

    next();
  };
}
