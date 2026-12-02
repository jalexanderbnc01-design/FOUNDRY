/**
 * Foundry Education Server — Class Discussion Routes (ES-E07)
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { discussionService } from "../services/discussion.service.js";
import { sectionService } from "../services/section.service.js";
import { db } from "../database/index.js";

const router = Router();

async function isStudentEnrolled(orgId: string, userId: string, sectionId: string): Promise<boolean> {
  const sp = await db.queryOne<{ id: string }>("SELECT id FROM student_profiles WHERE user_id = ?;", [userId]);
  if (!sp) return false;
  const enr = await db.queryOne<{ id: string }>(
    `SELECT id FROM enrollments WHERE organization_id = ? AND section_id = ? AND student_id = ? AND status = 'enrolled';`,
    [orgId, sectionId, sp.id]
  );
  return Boolean(enr);
}

router.get("/sections/:id/discussions", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    const isStudent = req.user!.role === "student";
    if (isStudent && !(await isStudentEnrolled(orgId, req.user!.id, req.params.id))) {
      return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this class section." });
    }

    const topics = await discussionService.listSectionTopics(orgId, req.params.id, isStudent);
    res.status(200).json({ ok: true, topics });
  } catch (err) {
    next(err);
  }
});

router.post("/sections/:id/discussions", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const section = await sectionService.getSectionById(orgId, req.params.id);
    if (!section) return res.status(404).json({ ok: false, error: "Section not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, req.params.id, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }

    const { title, body } = req.body;
    if (!title || !body) return res.status(400).json({ ok: false, error: "title and body are required." });

    const topic = await discussionService.createTopic({
      organizationId: orgId,
      boardId: req.body.boardId,
      sectionId: req.params.id,
      authorId: req.user!.id,
      title,
      body,
      attachments: req.body.attachments,
      isPinned: req.body.isPinned,
      status: req.body.status || "open",
      availableFrom: req.body.availableFrom,
      availableUntil: req.body.availableUntil,
      gradingEnabled: req.body.gradingEnabled,
      maxPoints: req.body.maxPoints,
    });

    res.status(201).json({ ok: true, topic });
  } catch (err) {
    next(err);
  }
});

router.get("/discussions/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const topic = await discussionService.getTopicById(orgId, req.params.id);
    if (!topic) return res.status(404).json({ ok: false, error: "Discussion topic not found." });

    if (req.user!.role === "student") {
      if (topic.status === "draft" || !(await isStudentEnrolled(orgId, req.user!.id, topic.sectionId))) {
        return res.status(403).json({ ok: false, error: "Access denied to this discussion topic." });
      }
    }

    const posts = await discussionService.listPosts(orgId, req.params.id);
    res.status(200).json({ ok: true, topic, posts });
  } catch (err) {
    next(err);
  }
});

router.patch("/discussions/:id", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const topic = await discussionService.getTopicById(orgId, req.params.id);
    if (!topic) return res.status(404).json({ ok: false, error: "Discussion topic not found." });

    if (req.user!.role === "educator") {
      const assigned = await sectionService.isEducatorAssigned(orgId, topic.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }

    const updated = await discussionService.updateTopicStatus(orgId, req.params.id, {
      status: req.body.status,
      isPinned: req.body.isPinned,
    });
    res.status(200).json({ ok: true, topic: updated });
  } catch (err) {
    next(err);
  }
});

router.get("/discussions/:id/posts", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const topic = await discussionService.getTopicById(orgId, req.params.id);
    if (!topic) return res.status(404).json({ ok: false, error: "Discussion topic not found." });

    if (req.user!.role === "student" && !(await isStudentEnrolled(orgId, req.user!.id, topic.sectionId))) {
      return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this class section." });
    }

    const posts = await discussionService.listPosts(orgId, req.params.id);
    res.status(200).json({ ok: true, posts });
  } catch (err) {
    next(err);
  }
});

router.post("/discussions/:id/posts", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const topic = await discussionService.getTopicById(orgId, req.params.id);
    if (!topic) return res.status(404).json({ ok: false, error: "Discussion topic not found." });

    if (req.user!.role === "student" && !(await isStudentEnrolled(orgId, req.user!.id, topic.sectionId))) {
      return res.status(403).json({ ok: false, error: "Access denied: not enrolled in this class section." });
    }

    if (!req.body.content) return res.status(400).json({ ok: false, error: "Post content is required." });

    const post = await discussionService.createPost({
      organizationId: orgId,
      topicId: req.params.id,
      authorId: req.user!.id,
      parentPostId: req.body.parentPostId,
      content: req.body.content,
      attachments: req.body.attachments,
    });

    res.status(201).json({ ok: true, post });
  } catch (err: any) {
    if (err.message.includes("does not accept new posts") || err.message.includes("Parent discussion post")) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    next(err);
  }
});

router.post("/discussion-posts/:id/moderate", requireAuth, requireRole(["institution_admin", "educator"]), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    if (req.user!.role === "educator") {
      const postMeta = await db.queryOne<{ sectionId: string }>(
        `SELECT dt.section_id as sectionId
         FROM discussion_posts dp
         INNER JOIN discussion_topics dt ON dt.id = dp.topic_id
         WHERE dp.id = ? AND dp.organization_id = ?;`,
        [req.params.id, orgId]
      );
      if (!postMeta) return res.status(404).json({ ok: false, error: "Discussion post not found." });
      const assigned = await sectionService.isEducatorAssigned(orgId, postMeta.sectionId, req.user!.id);
      if (!assigned) return res.status(403).json({ ok: false, error: "Not assigned to instruct this section." });
    }

    const post = await discussionService.moderatePost(
      orgId,
      req.params.id,
      req.body.reason || "Moderated by educator",
      req.body.redactedContent
    );
    if (!post) return res.status(404).json({ ok: false, error: "Discussion post not found." });
    res.status(200).json({ ok: true, post });
  } catch (err) {
    next(err);
  }
});

export default router;
