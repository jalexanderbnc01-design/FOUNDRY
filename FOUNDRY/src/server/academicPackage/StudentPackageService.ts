import type { DatabaseSync } from "node:sqlite";
import { sharedDatabase } from "../database/SharedDatabase";
import { PackageServiceError } from "./AcademicPackageService";

/**
 * Phase 3 — read-only student view over applied educational packages.
 *
 * Identity is deployment-owned: the route layer resolves the student from
 * server environment (FOUNDRY_STUDENT_ID / FOUNDRY_INSTITUTION_ID), never from
 * client claims. Every query is scoped by (institution_id, student_id) and only
 * ever exposes the currently applied revision of packages the student is
 * enrolled in. Awaiting-approval, rejected, failed, rolled-back-history and
 * other institutions' data are unreachable by construction.
 */
export type StudentActor = { studentId: string; institutionId: string; caller: string };

function parseJson(value: unknown, fallback: any = null): any {
  try { return typeof value === "string" ? JSON.parse(value) : value ?? fallback; } catch { return fallback; }
}

function requireStudentRow<T>(row: T | undefined, code: string, status: number, message: string): T {
  if (!row) throw new PackageServiceError(code, status, message);
  return row;
}

export class StudentPackageService {
  constructor(private readonly db = sharedDatabase) {}

  /** Enrolled (package_id, package_course_id) pairs for this student+institution. */
  private enrollments(actor: StudentActor): Array<{ package_id: string; package_course_id: string }> {
    return this.db.withTransaction((db) =>
      db.prepare("SELECT package_id, package_course_id FROM educational_package_student_enrollments WHERE institution_id = ? AND student_id = ? ORDER BY package_id, package_course_id")
        .all(actor.institutionId, actor.studentId) as Array<{ package_id: string; package_course_id: string }>
    );
  }

  /** Applied packages (current_revision set) that have at least one enrollment for this student. */
  private appliedPackages(actor: StudentActor): any[] {
    const enrolled = this.enrollments(actor);
    if (!enrolled.length) return [];
    const packageIds = [...new Set(enrolled.map((row) => row.package_id))];
    const placeholders = packageIds.map(() => "?").join(",");
    return this.db.withTransaction((db) =>
      db.prepare(`SELECT * FROM educational_packages WHERE institution_id = ? AND current_revision IS NOT NULL AND package_id IN (${placeholders}) ORDER BY package_id`)
        .all(actor.institutionId, ...packageIds) as any[]
    );
  }

  private currentRevision(actor: StudentActor, packageId: string): any {
    const pkg = this.db.withTransaction((db) =>
      db.prepare("SELECT * FROM educational_packages WHERE institution_id = ? AND package_id = ?").get(actor.institutionId, packageId) as any
    );
    if (!pkg || pkg.current_revision === null || pkg.current_revision === undefined) {
      throw new PackageServiceError("STUDENT_PACKAGE_UNAVAILABLE", 404, "Package is not currently applied for this student.");
    }
    const revision = this.db.withTransaction((db) =>
      db.prepare("SELECT * FROM educational_package_revisions WHERE institution_id = ? AND package_id = ? AND revision = ?")
        .get(actor.institutionId, packageId, pkg.current_revision) as any
    );
    return requireStudentRow(revision, "STUDENT_PACKAGE_UNAVAILABLE", 404, "Current package revision was not found.");
  }

  /** Accessible package-course ids for one package, intersected with enrollments. */
  private accessibleCourseIds(actor: StudentActor, packageId: string): Set<string> {
    const enrolled = new Set(
      this.enrollments(actor).filter((row) => row.package_id === packageId).map((row) => row.package_course_id)
    );
    if (!enrolled.size) return new Set();
    const rows = this.db.withTransaction((db) =>
      db.prepare("SELECT package_course_id, course_id FROM educational_package_course_mappings WHERE institution_id = ? AND package_id = ? AND revision = (SELECT current_revision FROM educational_packages WHERE institution_id = ? AND package_id = ?)")
        .all(actor.institutionId, packageId, actor.institutionId, packageId) as Array<{ package_course_id: string; course_id: string }>
    );
    // Only courses that are both enrolled AND mapped at the current revision are visible.
    return new Set(rows.filter((row) => enrolled.has(row.package_course_id)).map((row) => row.package_course_id));
  }

  /** GET /api/academic/student/packages — applied packages with accessible course summaries. */
  listPackages(actor: StudentActor): any {
    const packages = this.appliedPackages(actor);
    return {
      ok: true,
      studentId: actor.studentId,
      institutionId: actor.institutionId,
      packages: packages.map((pkg) => {
        const revision = this.currentRevision(actor, pkg.package_id);
        const doc = parseJson(revision.canonical_json, {});
        const accessible = this.accessibleCourseIds(actor, pkg.package_id);
        const courses = (doc.courses || [])
          .filter((course: any) => accessible.has(course.id))
          .map((course: any) => ({ courseId: course.id, title: course.title ?? null }));
        return {
          packageId: pkg.package_id,
          currentRevision: pkg.current_revision,
          schemaVersion: revision.schema_version,
          title: doc.title ?? null,
          description: doc.description ?? null,
          courses,
        };
      }),
    };
  }

  /** GET /api/academic/student/courses — flat list of courses mapped to this student. */
  listCourses(actor: StudentActor): any {
    const packages = this.appliedPackages(actor);
    const courses: any[] = [];
    for (const pkg of packages) {
      const revision = this.currentRevision(actor, pkg.package_id);
      const doc = parseJson(revision.canonical_json, {});
      const accessible = this.accessibleCourseIds(actor, pkg.package_id);
      const mappings = this.db.withTransaction((db) =>
        db.prepare("SELECT package_course_id, course_id FROM educational_package_course_mappings WHERE institution_id = ? AND package_id = ? AND revision = ?")
          .all(actor.institutionId, pkg.package_id, pkg.current_revision) as Array<{ package_course_id: string; course_id: string }>
      );
      const mappingByCourse = new Map(mappings.map((row) => [row.package_course_id, row.course_id]));
      for (const course of doc.courses || []) {
        if (!accessible.has(course.id)) continue;
        courses.push({
          packageId: pkg.package_id,
          packageCourseId: course.id,
          courseId: mappingByCourse.get(course.id) ?? course.id,
          revision: pkg.current_revision,
          title: course.title ?? null,
          description: course.description ?? null,
        });
      }
    }
    courses.sort((a, b) => `${a.packageId}/${a.packageCourseId}`.localeCompare(`${b.packageId}/${b.packageCourseId}`));
    return { ok: true, studentId: actor.studentId, institutionId: actor.institutionId, courses };
  }

  /**
   * GET /api/academic/student/packages/:packageId/structure?courseId=
   * The applied revision document filtered to the student's accessible courses.
   * Lessons keep their package identity (packageId/packageRevision); objectives,
   * components and resources are limited to those referenced by visible lessons.
   */
  structure(actor: StudentActor, packageId: string, courseId?: string): any {
    const accessible = this.accessibleCourseIds(actor, packageId);
    if (!accessible.size) {
      throw new PackageServiceError("STUDENT_PACKAGE_UNAVAILABLE", 404, "Package is not available to this student.");
    }
    const pkg = this.db.withTransaction((db) =>
      db.prepare("SELECT * FROM educational_packages WHERE institution_id = ? AND package_id = ?").get(actor.institutionId, packageId) as any
    );
    if (!pkg || pkg.current_revision === null || pkg.current_revision === undefined) {
      throw new PackageServiceError("STUDENT_PACKAGE_UNAVAILABLE", 404, "Package is not currently applied.");
    }
    if (courseId !== undefined && !accessible.has(courseId)) {
      throw new PackageServiceError("STUDENT_COURSE_FORBIDDEN", 403, "Course is not enrolled for this student.");
    }
    const revision = this.currentRevision(actor, packageId);
    const doc = parseJson(revision.canonical_json, {});

    const visibleCourseIds = courseId ? new Set([courseId]) : accessible;
    const courses = (doc.courses || []).filter((course: any) => visibleCourseIds.has(course.id));
    const lessons = (doc.lessons || []).filter((lesson: any) => visibleCourseIds.has(lesson.courseId));
    const lessonIds = new Set(lessons.map((lesson: any) => lesson.id));

    const objectiveIds = new Set(lessons.flatMap((lesson: any) => lesson.learningObjectives || []));
    const componentIds = new Set(lessons.flatMap((lesson: any) => lesson.componentRefs || []));
    const resourceIds = new Set(lessons.flatMap((lesson: any) => lesson.resourceRefs || []));

    // Extensions are included only when every entry is package-scoped or references
    // a visible lesson/course; entries scoped to invisible content are dropped.
    const extensions: Record<string, any[]> = {};
    for (const [key, entries] of Object.entries(doc.extensions || {})) {
      const kept = (entries as any[]).filter((entry) => {
        const refs = [entry?.lessonRef, entry?.lessonId, ...(entry?.lessonRefs || []), entry?.courseRef, entry?.courseId, ...(entry?.courseRefs || [])].filter(Boolean);
        if (!refs.length) return true; // package-scoped entry
        return refs.some((ref) => lessonIds.has(ref) || visibleCourseIds.has(ref));
      });
      if (kept.length) extensions[key] = kept;
    }

    return {
      ok: true,
      studentId: actor.studentId,
      institutionId: actor.institutionId,
      packageId,
      currentRevision: pkg.current_revision,
      package: {
        schemaVersion: doc.schemaVersion,
        packageId: doc.packageId,
        revision: doc.revision,
        title: doc.title ?? null,
        description: doc.description ?? null,
        courses,
        objectives: (doc.objectives || []).filter((o: any) => objectiveIds.has(o.id)),
        lessons,
        components: (doc.components || []).filter((c: any) => componentIds.has(c.id)),
        resources: (doc.resources || []).filter((r: any) => resourceIds.has(r.id)),
        extensions: Object.keys(extensions).length ? extensions : undefined,
      },
    };
  }
}

export const studentPackageService = new StudentPackageService();
