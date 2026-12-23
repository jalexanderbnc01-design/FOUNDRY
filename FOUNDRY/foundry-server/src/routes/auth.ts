/**
 * Foundry Education Server — Authentication Routes
 * Handles user login, session invalidation, token refresh, and identity inspection.
 */
import { Router, Request, Response, NextFunction } from "express";
import { authService } from "../services/auth.service.js";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { validateBody } from "../middleware/request_validator.js";
import { createRateLimiter } from "../security/rate_limiter.js";

const router = Router();

// Stricter rate limit on login endpoint: max 15 requests per minute
const loginLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: "Too many login attempts. Please wait 1 minute before trying again.",
});

const refreshLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: "Too many token refresh attempts. Please slow down.",
});

router.post(
  "/auth/login",
  loginLimiter,
  validateBody(["email", "password"]),
  async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body;
      if (typeof email !== "string" || typeof password !== "string") {
        return res.status(400).json({ ok: false, error: "email and password must be strings." });
      }
      const result = await authService.login({
        email,
        password,
        ipAddress: req.ip || req.socket.remoteAddress,
        userAgent: req.headers["user-agent"],
      });

      res.status(200).json({
        ok: true,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        expiresIn: result.expiresIn,
        user: result.user,
      });
    } catch (err: any) {
      res.status(401).json({
        ok: false,
        error: err.message || "Authentication failed",
      });
    }
  }
);

router.post("/auth/logout", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (req.user) {
      await authService.logout(req.user.sessionId, req.user.id);
    }
    res.status(200).json({
      ok: true,
      message: "Successfully logged out.",
    });
  } catch (err: any) {
    next(err);
  }
});

router.post("/auth/refresh", refreshLimiter, validateBody(["refreshToken"]), async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (typeof refreshToken !== "string") {
      return res.status(400).json({ ok: false, error: "refreshToken must be a string." });
    }
    const result = await authService.refresh(
      refreshToken,
      req.ip || req.socket.remoteAddress,
      req.headers["user-agent"]
    );

    res.status(200).json({
      ok: true,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
    });
  } catch (err: any) {
    res.status(401).json({
      ok: false,
      error: err.message || "Failed to refresh token",
    });
  }
});

router.get("/auth/me", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.status(200).json({
    ok: true,
    user: req.user,
  });
});

export default router;
