/**
 * Foundry Education Server — Academic Messaging Routes (ES-E06)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { messagingService } from "../services/messaging.service.js";
import { auditService } from "../services/audit.service.js";
import { db } from "../database/index.js";

const router = Router();

router.get("/conversations", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const conversations = await messagingService.listUserConversations(req.user!.organizationId, req.user!.id);
    res.status(200).json({ ok: true, conversations });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { subject, conversationType, sectionId, participantUserIds, initialMessage } = req.body;
    if (!subject || !Array.isArray(participantUserIds) || participantUserIds.length === 0) {
      return res.status(400).json({ ok: false, error: "subject and participantUserIds array are required." });
    }

    const conversation = await messagingService.createConversation({
      organizationId: req.user!.organizationId,
      creatorId: req.user!.id,
      creatorRole: req.user!.role,
      subject,
      conversationType,
      sectionId,
      participantUserIds,
      initialMessage,
    });

    res.status(201).json({ ok: true, conversation });
  } catch (err: any) {
    if (err.message.includes("disabled by institutional") || err.message.includes("Cross-institution")) {
      return res.status(403).json({ ok: false, error: err.message });
    }
    if (err.message.includes("not found")) {
      return res.status(404).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.get("/conversations/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const conv = await messagingService.getConversationById(orgId, req.params.id);
    if (!conv) return res.status(404).json({ ok: false, error: "Conversation not found." });

    const isPart = await messagingService.isParticipant(orgId, req.params.id, req.user!.id);
    if (!isPart) {
      return res.status(403).json({ ok: false, error: "Access denied: not a participant in this conversation." });
    }

    res.status(200).json({ ok: true, conversation: conv });
  } catch (err) {
    next(err);
  }
});

router.get("/conversations/:id/messages", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const conv = await messagingService.getConversationById(orgId, req.params.id);
    if (!conv) return res.status(404).json({ ok: false, error: "Conversation not found." });

    const isPart = await messagingService.isParticipant(orgId, req.params.id, req.user!.id);
    if (!isPart) {
      return res.status(403).json({ ok: false, error: "Access denied: not a participant in this conversation." });
    }

    const messages = await messagingService.listConversationMessages(orgId, req.params.id);
    res.status(200).json({ ok: true, messages });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations/:id/messages", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const conv = await messagingService.getConversationById(orgId, req.params.id);
    if (!conv) return res.status(404).json({ ok: false, error: "Conversation not found." });

    const isPart = await messagingService.isParticipant(orgId, req.params.id, req.user!.id);
    if (!isPart) {
      return res.status(403).json({ ok: false, error: "Access denied: not a participant in this conversation." });
    }

    if (!req.body.body) return res.status(400).json({ ok: false, error: "Message body is required." });

    const message = await messagingService.sendMessage({
      organizationId: orgId,
      conversationId: req.params.id,
      senderId: req.user!.id,
      body: req.body.body,
      replyToMessageId: req.body.replyToMessageId,
      attachments: req.body.attachments,
    });

    res.status(201).json({ ok: true, message });
  } catch (err: any) {
    if (err.message.includes("Invalid attachment")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/conversations/:id/read", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const isPart = await messagingService.isParticipant(orgId, req.params.id, req.user!.id);
    if (!isPart) {
      return res.status(403).json({ ok: false, error: "Access denied: not a participant." });
    }

    const readAt = await messagingService.markConversationRead(orgId, req.params.id, req.user!.id);
    res.status(200).json({ ok: true, readAt });
  } catch (err) {
    next(err);
  }
});

router.get("/message-attachments/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const attachment = await messagingService.getAttachment(orgId, req.params.id);
    if (!attachment) return res.status(404).json({ ok: false, error: "Message attachment not found." });

    const isPart = await messagingService.isParticipant(orgId, attachment.conversationId, req.user!.id);
    if (!isPart) {
      return res.status(403).json({ ok: false, error: "Access denied: restricted message attachment." });
    }

    res.status(200).json({ ok: true, attachment });
  } catch (err) {
    next(err);
  }
});

router.patch("/admin/communication-policy", requireAuth, requireRole(["institution_admin"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const existing = await db.queryOne<{ id: string; settingsJson: string }>(
      `SELECT id, settings_json as settingsJson FROM institution_policies WHERE organization_id = ? AND policy_type = 'privacy';`,
      [orgId]
    );
    const current = existing ? JSON.parse(existing.settingsJson || "{}") : {};
    const updatedSettings = {
      ...current,
      studentToStudentMessaging: Boolean(req.body.studentToStudentMessaging),
      messageRetentionDays: req.body.messageRetentionDays ?? current.messageRetentionDays ?? 365,
    };

    if (existing) {
      await db.execute(
        `UPDATE institution_policies SET settings_json = ?, updated_by = ?, updated_at = ? WHERE id = ?;`,
        [JSON.stringify(updatedSettings), req.user!.id, Date.now(), existing.id]
      );
    }

    await auditService.logEvent({
      organizationId: orgId,
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: "communication_policy.update",
      resource: "institution_policies",
      status: "success",
      details: updatedSettings,
    });

    res.status(200).json({ ok: true, policy: updatedSettings });
  } catch (err) {
    next(err);
  }
});

export default router;
