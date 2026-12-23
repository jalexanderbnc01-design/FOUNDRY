/**
 * Foundry Education Server — Course Catalog Routes
 * Enforces institution scoping, prerequisite validation, and course catalog CRUD.
 */
import { Router, Response, NextFunction } from "express";
import { requireAuth, AuthenticatedRequest } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { courseService } from "../services/course.service.js";
import { db } from "../database/index.js";

const router = Router();

router.get("/courses", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const search = req.query.search ? String(req.query.search) : undefined;
    const departmentId = req.query.departmentId ? String(req.query.departmentId) : undefined;
    const level = req.query.level ? String(req.query.level) : undefined;
    const limit = Number(req.query.limit) || 50;

    const courses = await courseService.listCourses(orgId, { search, departmentId, level, limit });
    res.status(200).json({ ok: true, courses, count: courses.length });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/courses",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { code, title, departmentId, description, academicLevel, creditValue, instructionalHours, deliveryFormat } = req.body;
      if (!code || !title) {
        return res.status(400).json({ ok: false, error: "Course code and title are required." });
      }

      const course = await courseService.createCourse({
        organizationId: orgId,
        departmentId,
        code,
        title,
        description,
        academicLevel,
        creditValue,
        instructionalHours,
        deliveryFormat,
      });

      res.status(201).json({ ok: true, course });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to create course" });
    }
  }
);

router.get("/courses/:id", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const course = await courseService.getCourseById(orgId, req.params.id);
    if (!course) {
      return res.status(404).json({ ok: false, error: "Course not found." });
    }
    res.status(200).json({ ok: true, course });
  } catch (err: any) {
    next(err);
  }
});

router.get("/courses/:id/prerequisites", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const prerequisites = await courseService.listPrerequisites(orgId, req.params.id);
    res.status(200).json({ ok: true, prerequisites });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/courses/:id/prerequisites",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const { prerequisiteCourseId } = req.body;
      if (!prerequisiteCourseId) {
        return res.status(400).json({ ok: false, error: "prerequisiteCourseId is required." });
      }

      await courseService.addPrerequisite(orgId, req.params.id, prerequisiteCourseId);
      res.status(201).json({ ok: true, message: "Prerequisite successfully added." });
    } catch (err: any) {
      res.status(400).json({ ok: false, error: err.message || "Failed to add prerequisite" });
    }
  }
);

router.get("/courses/:id/sections", requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const orgId = req.user!.organizationId;
    const sections = await db.query<any>(
      `SELECT id, organization_id as organizationId, course_id as courseId, term_id as termId,
              section_code as sectionCode, section_name as sectionName, max_enrollment as maxEnrollment,
              delivery_format as deliveryFormat, location, status, start_date as startDate, end_date as endDate
       FROM class_sections WHERE course_id = ? AND organization_id = ?;`,
      [req.params.id, orgId]
    );
    res.status(200).json({ ok: true, sections });
  } catch (err: any) {
    next(err);
  }
});

router.post(
  "/courses/:id/archive",
  requireAuth,
  requireRole(["institution_admin"]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const orgId = req.user!.organizationId;
      const success = await courseService.archiveCourse(orgId, req.params.id);
      if (!success) {
        return res.status(404).json({ ok: false, error: "Course not found." });
      }
      res.status(200).json({ ok: true, message: "Course successfully archived." });
    } catch (err: any) {
      next(err);
    }
  }
);

export default router;
