/**
 * Foundry Education Server — Class Discussion Manager Service (ES-E07)
 * Manages class discussion boards, topics, threaded replies, pinning, locking,
 * and classroom-scoped moderation without automated disciplinary AI decisions.
 */
import { db } from "../database/index.js";
import { DiscussionTopicRecord } from "../database/schema.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

export class DiscussionService {
  public async createTopic(data: {
    organizationId: string;
    boardId?: string | null;
    sectionId: string;
    authorId: string;
    title: string;
    body: string;
    attachments?: any[];
    isPinned?: boolean;
    status?: "draft" | "published" | "open" | "locked" | "archived";
    availableFrom?: string;
    availableUntil?: string;
    gradingEnabled?: boolean;
    maxPoints?: number;
  }): Promise<DiscussionTopicRecord> {
    const id = `dtop_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const status = data.status || "open";

    await db.execute(
      `INSERT INTO discussion_topics (
        id, organization_id, board_id, section_id, author_id, title, body,
        attachments_json, is_pinned, status, available_from, available_until,
        grading_enabled, max_points, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.boardId || null,
        data.sectionId,
        data.authorId,
        data.title,
        data.body,
        JSON.stringify(data.attachments || []),
        data.isPinned ? 1 : 0,
        status,
        data.availableFrom || null,
        data.availableUntil || null,
        data.gradingEnabled ? 1 : 0,
        data.maxPoints ?? null,
        now,
        now,
      ]
    );

    const record = (await this.getTopicById(data.organizationId, id))!;
    if (status === "open" || status === "published") {
      await syncService.recordEvent({
        organizationId: data.organizationId,
        entityType: "discussion_topic",
        entityId: record.id,
        action: "upsert",
        payload: record,
        accessScope: "section",
        scopeId: record.sectionId,
      });
    }
    return record;
  }

  public async getTopicById(organizationId: string, id: string): Promise<DiscussionTopicRecord | null> {
    return db.queryOne<DiscussionTopicRecord>(
      `SELECT id, organization_id as organizationId, board_id as boardId,
              section_id as sectionId, author_id as authorId, title, body,
              attachments_json as attachmentsJson, is_pinned as isPinned, status,
              available_from as availableFrom, available_until as availableUntil,
              grading_enabled as gradingEnabled, max_points as maxPoints,
              created_at as createdAt, updated_at as updatedAt
       FROM discussion_topics WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
  }

  public async listSectionTopics(
    organizationId: string,
    sectionId: string,
    excludeDrafts = false
  ): Promise<DiscussionTopicRecord[]> {
    let query = `
      SELECT id, organization_id as organizationId, board_id as boardId,
             section_id as sectionId, author_id as authorId, title, body,
             attachments_json as attachmentsJson, is_pinned as isPinned, status,
             available_from as availableFrom, available_until as availableUntil,
             grading_enabled as gradingEnabled, max_points as maxPoints,
             created_at as createdAt, updated_at as updatedAt
      FROM discussion_topics WHERE organization_id = ? AND section_id = ?
    `;
    if (excludeDrafts) {
      query += ` AND status != 'draft'`;
    }
    query += ` ORDER BY is_pinned DESC, created_at DESC;`;
    return db.query<DiscussionTopicRecord>(query, [organizationId, sectionId]);
  }

  public async createPost(data: {
    organizationId: string;
    topicId: string;
    authorId: string;
    parentPostId?: string | null;
    content: string;
    attachments?: any[];
  }): Promise<any> {
    const topic = await this.getTopicById(data.organizationId, data.topicId);
    if (!topic) {
      throw new Error("Discussion topic not found.");
    }
    if (topic.status === "locked" || topic.status === "archived" || topic.status === "draft") {
      throw new Error(`Discussion topic is '${topic.status}' and does not accept new posts.`);
    }

    if (data.parentPostId) {
      const parent = await db.queryOne<{ id: string }>(
        `SELECT id FROM discussion_posts WHERE id = ? AND topic_id = ? AND organization_id = ?;`,
        [data.parentPostId, data.topicId, data.organizationId]
      );
      if (!parent) {
        throw new Error("Parent discussion post not found in this topic.");
      }
    }

    const id = `dpost_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO discussion_posts (
        id, organization_id, topic_id, author_id, parent_post_id, content,
        attachments_json, is_moderated, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?);`,
      [
        id,
        data.organizationId,
        data.topicId,
        data.authorId,
        data.parentPostId || null,
        data.content,
        JSON.stringify(data.attachments || []),
        now,
        now,
      ]
    );

    if (topic.authorId !== data.authorId) {
      await notificationService.createNotification({
        organizationId: data.organizationId,
        recipientId: topic.authorId,
        category: "discussion",
        eventType: "discussion.reply",
        title: `New Discussion Post in "${topic.title}"`,
        description: data.content.slice(0, 160),
        sourceType: "discussion_topic",
        sourceId: topic.id,
        dedupeKey: `dpost:${id}:${topic.authorId}`,
      });
    }

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, topic_id as topicId,
              author_id as authorId, parent_post_id as parentPostId, content,
              attachments_json as attachmentsJson, is_moderated as isModerated,
              moderation_reason as moderationReason, created_at as createdAt, updated_at as updatedAt
       FROM discussion_posts WHERE id = ?;`,
      [id]
    );
  }

  public async listPosts(organizationId: string, topicId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT dp.id, dp.organization_id as organizationId, dp.topic_id as topicId,
              dp.author_id as authorId, u.display_name as authorName,
              dp.parent_post_id as parentPostId, dp.content,
              dp.attachments_json as attachmentsJson, dp.is_moderated as isModerated,
              dp.moderation_reason as moderationReason, dp.created_at as createdAt, dp.updated_at as updatedAt
       FROM discussion_posts dp
       INNER JOIN users u ON u.id = dp.author_id
       WHERE dp.organization_id = ? AND dp.topic_id = ?
       ORDER BY dp.created_at ASC;`,
      [organizationId, topicId]
    );
  }

  public async updateTopicStatus(
    organizationId: string,
    topicId: string,
    updates: { status?: "draft" | "published" | "open" | "locked" | "archived"; isPinned?: boolean }
  ): Promise<DiscussionTopicRecord | null> {
    const existing = await this.getTopicById(organizationId, topicId);
    if (!existing) return null;

    await db.execute(
      `UPDATE discussion_topics
       SET status = COALESCE(?, status),
           is_pinned = COALESCE(?, is_pinned),
           updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [
        updates.status ?? null,
        updates.isPinned !== undefined ? (updates.isPinned ? 1 : 0) : null,
        Date.now(),
        topicId,
        organizationId,
      ]
    );
    return this.getTopicById(organizationId, topicId);
  }

  public async moderatePost(
    organizationId: string,
    postId: string,
    reason: string,
    redactedContent?: string
  ): Promise<any | null> {
    const existing = await db.queryOne<any>(
      `SELECT id FROM discussion_posts WHERE id = ? AND organization_id = ?;`,
      [postId, organizationId]
    );
    if (!existing) return null;

    await db.execute(
      `UPDATE discussion_posts
       SET is_moderated = 1, moderation_reason = ?, content = COALESCE(?, content), updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [reason, redactedContent ?? null, Date.now(), postId, organizationId]
    );

    return db.queryOne<any>(
      `SELECT id, organization_id as organizationId, topic_id as topicId,
              author_id as authorId, parent_post_id as parentPostId, content,
              is_moderated as isModerated, moderation_reason as moderationReason,
              created_at as createdAt, updated_at as updatedAt
       FROM discussion_posts WHERE id = ?;`,
      [postId]
    );
  }
}

export const discussionService = new DiscussionService();
