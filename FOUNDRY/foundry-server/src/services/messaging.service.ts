/**
 * Foundry Education Server — Academic Messaging Service (ES-E06)
 * Enforces institution communication policies (e.g., student-to-student toggle),
 * strict tenant isolation, participant-only visibility, and attachment authorization.
 */
import path from "node:path";
import { db } from "../database/index.js";
import { ConversationRecord, MessageRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";

export class MessagingService {
  public async getCommunicationPolicy(organizationId: string): Promise<{
    studentToStudentEnabled: boolean;
    retentionDays: number;
  }> {
    const policy = await db.queryOne<{ settingsJson: string }>(
      `SELECT settings_json as settingsJson FROM institution_policies
       WHERE organization_id = ? AND policy_type = 'privacy';`,
      [organizationId]
    );
    const academic = await db.queryOne<{ settingsJson: string }>(
      `SELECT settings_json as settingsJson FROM institution_policies
       WHERE organization_id = ? AND policy_type = 'academic';`,
      [organizationId]
    );

    const pJson = policy ? JSON.parse(policy.settingsJson || "{}") : {};
    const aJson = academic ? JSON.parse(academic.settingsJson || "{}") : {};

    return {
      studentToStudentEnabled: Boolean(
        pJson.studentToStudentMessaging ?? aJson.studentToStudentMessaging ?? false
      ),
      retentionDays: Number(pJson.messageRetentionDays || 365),
    };
  }

  public async createConversation(data: {
    organizationId: string;
    creatorId: string;
    creatorRole: string;
    subject: string;
    conversationType?: string;
    sectionId?: string | null;
    participantUserIds: string[];
    initialMessage?: string;
  }): Promise<ConversationRecord> {
    const uniqueParticipantIds = Array.from(new Set([data.creatorId, ...data.participantUserIds]));

    // Validate all participants belong to the same institution
    const placeholders = uniqueParticipantIds.map(() => "?").join(", ");
    const users = await db.query<{ id: string; organizationId: string; roleName: string }>(
      `SELECT u.id, u.organization_id as organizationId, r.name as roleName
       FROM users u
       INNER JOIN user_roles ur ON ur.user_id = u.id
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE u.id IN (${placeholders}) AND u.status = 'active';`,
      uniqueParticipantIds
    );

    if (users.length !== uniqueParticipantIds.length) {
      throw new Error("One or more specified participants were not found.");
    }

    for (const u of users) {
      if (u.organizationId !== data.organizationId) {
        throw new Error("Cross-institution messaging is strictly prohibited.");
      }
    }

    // Check student-to-student policy
    const policy = await this.getCommunicationPolicy(data.organizationId);
    if (data.creatorRole === "student" && !policy.studentToStudentEnabled) {
      const hasOtherStudent = users.some((u) => u.id !== data.creatorId && u.roleName === "student");
      if (hasOtherStudent) {
        throw new Error("Student-to-student messaging is disabled by institutional communication policy.");
      }
    }

    const convId = `conv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO conversations (
          id, organization_id, subject, conversation_type, section_id,
          created_by, status, retention_days, last_message_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?);`,
        [
          convId,
          data.organizationId,
          data.subject,
          data.conversationType || "direct",
          data.sectionId || null,
          data.creatorId,
          policy.retentionDays,
          now,
          now,
          now,
        ]
      );

      for (const u of users) {
        await db.execute(
          `INSERT INTO conversation_participants (
            id, organization_id, conversation_id, user_id, role, joined_at, last_read_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            `cpart_${now}_${Math.random().toString(36).substring(2, 6)}`,
            data.organizationId,
            convId,
            u.id,
            u.roleName,
            now,
            u.id === data.creatorId ? now : null,
          ]
        );
      }

      if (data.initialMessage) {
        const msgId = `msg_${now}_${Math.random().toString(36).substring(2, 6)}`;
        await db.execute(
          `INSERT INTO messages (
            id, organization_id, conversation_id, sender_id, body, delivery_status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'delivered', ?, ?);`,
          [msgId, data.organizationId, convId, data.creatorId, data.initialMessage, now, now]
        );
      }
    });

    if (data.initialMessage) {
      for (const u of users) {
        if (u.id !== data.creatorId) {
          await notificationService.createNotification({
            organizationId: data.organizationId,
            recipientId: u.id,
            category: "message",
            eventType: "message.received",
            title: `New Message: ${data.subject}`,
            description: data.initialMessage.slice(0, 160),
            sourceType: "conversation",
            sourceId: convId,
            dedupeKey: `conv:${convId}:init:${u.id}`,
          });
        }
      }
    }

    return (await this.getConversationById(data.organizationId, convId))!;
  }

  public async isParticipant(organizationId: string, conversationId: string, userId: string): Promise<boolean> {
    const row = await db.queryOne<{ id: string }>(
      `SELECT id FROM conversation_participants
       WHERE organization_id = ? AND conversation_id = ? AND user_id = ?;`,
      [organizationId, conversationId, userId]
    );
    return Boolean(row);
  }

  public async getConversationById(organizationId: string, id: string): Promise<ConversationRecord | null> {
    return db.queryOne<ConversationRecord>(
      `SELECT id, organization_id as organizationId, subject, conversation_type as conversationType,
              section_id as sectionId, created_by as createdBy, status,
              retention_days as retentionDays, last_message_at as lastMessageAt,
              created_at as createdAt, updated_at as updatedAt
       FROM conversations WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listUserConversations(organizationId: string, userId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT c.id, c.organization_id as organizationId, c.subject, c.conversation_type as conversationType,
              c.section_id as sectionId, c.created_by as createdBy, c.status,
              c.retention_days as retentionDays, c.last_message_at as lastMessageAt,
              cp.last_read_at as lastReadAt, c.created_at as createdAt, c.updated_at as updatedAt
       FROM conversations c
       INNER JOIN conversation_participants cp ON cp.conversation_id = c.id
       WHERE c.organization_id = ? AND cp.user_id = ? AND c.status != 'archived'
       ORDER BY c.last_message_at DESC;`,
      [organizationId, userId]
    );
  }

  public async sendMessage(data: {
    organizationId: string;
    conversationId: string;
    senderId: string;
    body: string;
    replyToMessageId?: string;
    attachments?: Array<{ fileName: string; mimeType: string; sizeBytes: number }>;
  }): Promise<MessageRecord> {
    const isPart = await this.isParticipant(data.organizationId, data.conversationId, data.senderId);
    if (!isPart) {
      throw new Error("You are not a participant in this conversation.");
    }

    const conv = await this.getConversationById(data.organizationId, data.conversationId);
    if (!conv || conv.status !== "active") {
      throw new Error("Conversation is archived or locked.");
    }

    const attachments = data.attachments || [];
    for (const att of attachments) {
      const base = path.basename(att.fileName);
      if (att.fileName.includes("..") || att.fileName.includes("/") || att.fileName.includes("\\") || base !== att.fileName) {
        throw new Error(`Invalid attachment filename '${att.fileName}'.`);
      }
    }

    const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.transaction(async () => {
      await db.execute(
        `INSERT INTO messages (
          id, organization_id, conversation_id, sender_id, body, reply_to_message_id,
          delivery_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'delivered', ?, ?);`,
        [msgId, data.organizationId, data.conversationId, data.senderId, data.body, data.replyToMessageId || null, now, now]
      );

      for (const att of attachments) {
        await db.execute(
          `INSERT INTO message_attachments (
            id, organization_id, message_id, file_name, mime_type, size_bytes, storage_key, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            `matt_${now}_${Math.random().toString(36).substring(2, 6)}`,
            data.organizationId,
            msgId,
            att.fileName,
            att.mimeType,
            att.sizeBytes,
            `msg_att_${msgId}_${path.basename(att.fileName)}`,
            now,
          ]
        );
      }

      await db.execute(
        `UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?;`,
        [now, now, data.conversationId]
      );
    });

    const participants = await db.query<{ userId: string }>(
      `SELECT user_id as userId FROM conversation_participants WHERE conversation_id = ? AND user_id != ?;`,
      [data.conversationId, data.senderId]
    );
    for (const p of participants) {
      await notificationService.createNotification({
        organizationId: data.organizationId,
        recipientId: p.userId,
        category: "message",
        eventType: "message.received",
        title: `New Reply: ${conv.subject}`,
        description: data.body.slice(0, 160),
        sourceType: "message",
        sourceId: msgId,
        dedupeKey: `msg:${msgId}:${p.userId}`,
      });
    }

    return (await this.getMessageById(data.organizationId, msgId))!;
  }

  public async getMessageById(organizationId: string, id: string): Promise<MessageRecord | null> {
    return db.queryOne<MessageRecord>(
      `SELECT id, organization_id as organizationId, conversation_id as conversationId,
              sender_id as senderId, body, reply_to_message_id as replyToMessageId,
              delivery_status as deliveryStatus, is_reported as isReported,
              report_reason as reportReason, created_at as createdAt, updated_at as updatedAt
       FROM messages WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listConversationMessages(organizationId: string, conversationId: string): Promise<any[]> {
    const msgs = await db.query<MessageRecord>(
      `SELECT id, organization_id as organizationId, conversation_id as conversationId,
              sender_id as senderId, body, reply_to_message_id as replyToMessageId,
              delivery_status as deliveryStatus, is_reported as isReported,
              report_reason as reportReason, created_at as createdAt, updated_at as updatedAt
       FROM messages WHERE organization_id = ? AND conversation_id = ? ORDER BY created_at ASC;`,
      [organizationId, conversationId]
    );
    const results = [];
    for (const m of msgs) {
      const attachments = await db.query<any>(
        `SELECT id, file_name as fileName, mime_type as mimeType, size_bytes as sizeBytes
         FROM message_attachments WHERE message_id = ?;`,
        [m.id]
      );
      results.push({ ...m, attachments });
    }
    return results;
  }

  public async markConversationRead(organizationId: string, conversationId: string, userId: string): Promise<number> {
    const now = Date.now();
    await db.execute(
      `UPDATE conversation_participants SET last_read_at = ?
       WHERE organization_id = ? AND conversation_id = ? AND user_id = ?;`,
      [now, organizationId, conversationId, userId]
    );
    return now;
  }

  public async getAttachment(organizationId: string, attachmentId: string): Promise<any | null> {
    return db.queryOne<any>(
      `SELECT ma.id, ma.organization_id as organizationId, ma.message_id as messageId,
              ma.file_name as fileName, ma.mime_type as mimeType, ma.size_bytes as sizeBytes,
              ma.storage_key as storageKey, m.conversation_id as conversationId
       FROM message_attachments ma
       INNER JOIN messages m ON m.id = ma.message_id
       WHERE ma.id = ? AND ma.organization_id = ?;`,
      [attachmentId, organizationId]
    );
  }
}

export const messagingService = new MessagingService();
