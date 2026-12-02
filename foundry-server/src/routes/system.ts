/**
 * Foundry Education Server — System Information & Application Handshake Endpoints (ES-F03, ES-F09)
 * Provides server identity, version metadata, real capabilities, and standardized multi-app handshake.
 */
import { Router, Request, Response, NextFunction } from "express";
import { config } from "../config/index.js";
import { optionalAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { diagnosticsService } from "../services/diagnostics.service.js";

const router = Router();

router.get("/system/version", (_req: Request, res: Response) => {
  res.status(200).json({
    ok: true,
    version: config.version,
    apiVersion: config.apiVersion,
    stage: "Stage F — Release Candidate Integration & Hardening",
    protocolVersion: config.protocolVersion,
    apiSpecification: `OpenAPI 3.1.0 (v${config.openApiVersion})`,
    buildDate: "2026-11-28",
    runtime: `Node.js ${process.version}`,
    mode: config.mode,
  });
});

router.get("/system/capabilities", (_req: Request, res: Response) => {
  res.status(200).json({
    ok: true,
    version: config.version,
    capabilities: diagnosticsService.getCapabilitiesList(),
  });
});

router.get("/system/handshake", optionalAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const headerApp = typeof req.headers["x-foundry-app"] === "string" ? req.headers["x-foundry-app"].trim() : undefined;
    const queryApp = typeof req.query.appId === "string" ? req.query.appId.trim() : undefined;
    const payload = await diagnosticsService.getHandshakePayload({
      requestedAppId: headerApp || queryApp,
      user: req.user,
    });

    const httpCode = payload.status === "unavailable" ? 503 : 200;
    res.status(httpCode).json({
      ok: payload.status !== "unavailable",
      handshake: payload,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
