/**
 * Foundry Education Server — Notification Routes (ES-E08)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { notificationService } from "../services/notification.service.js";

const router = Router();

router.get("/notifications", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const unreadOnly = req.query.unreadOnly === "true";
    const notifications = await notificationService.listUserNotifications(
      req.user!.organizationId,
      req.user!.id,
      unreadOnly
    );
    res.status(200).json({ ok: true, notifications });
  } catch (err) {
    next(err);
  }
});

router.get("/notifications/preferences", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const preferences = await notificationService.getPreferences(req.user!.organizationId, req.user!.id);
    res.status(200).json({ ok: true, preferences });
  } catch (err) {
    next(err);
  }
});

router.patch("/notifications/preferences", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const preferences = await notificationService.updatePreferences(req.user!.organizationId, req.user!.id, req.body);
    res.status(200).json({ ok: true, preferences });
  } catch (err) {
    next(err);
  }
});

router.post("/notifications/:id/read", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await notificationService.getNotificationById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Notification not found." });

    if (existing.recipientId !== req.user!.id) {
      return res.status(403).json({ ok: false, error: "Access denied: notification belongs to another user." });
    }

    const updated = await notificationService.markRead(orgId, req.params.id, req.user!.id);
    res.status(200).json({ ok: true, notification: updated });
  } catch (err) {
    next(err);
  }
});

router.get("/notifications/:id/delivery", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await notificationService.getNotificationById(orgId, req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Notification not found." });

    if (existing.recipientId !== req.user!.id && req.user!.role !== "institution_admin") {
      return res.status(403).json({ ok: false, error: "Access denied." });
    }

    const attempts = await notificationService.getDeliveryAttempts(orgId, req.params.id);
    res.status(200).json({ ok: true, attempts });
  } catch (err) {
    next(err);
  }
});

router.post("/notifications/dispatch", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { recipientId, category, eventType, title, description, sourceType, sourceId, priority, dedupeKey } = req.body;
    if (!recipientId || !category || !eventType || !title || !description) {
      return res.status(400).json({ ok: false, error: "recipientId, category, eventType, title, and description are required." });
    }

    const result = await notificationService.createNotification({
      organizationId: req.user!.organizationId,
      recipientId,
      category,
      eventType,
      title,
      description,
      sourceType,
      sourceId,
      priority,
      dedupeKey,
    });

    res.status(result.created ? 201 : 200).json({ ok: true, ...result });
  } catch (err: any) {
    if (err.message.includes("Restricted academic payloads")) {
      return res.status(403).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

export default router;
