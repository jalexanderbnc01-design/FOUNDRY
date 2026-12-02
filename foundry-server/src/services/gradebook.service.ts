/**
 * Foundry Education Server — Gradebook Engine & Grading System (ES-D03, ES-D04)
 * Deterministic grade calculations, official publication workflows, grade revision audits,
 * and unofficial grade projection sandbox.
 */
import { db } from "../database/index.js";
import { GradebookEntryRecord, GradeRevisionRecord, GradingPolicyRecord, GradingCategoryRecord } from "../database/schema.js";
import { auditService } from "./audit.service.js";
import { notificationService } from "./notification.service.js";
import { syncService } from "./sync.service.js";

export class GradebookService {
  public async getOrCreateGradingPolicy(organizationId: string, sectionId?: string): Promise<GradingPolicyRecord> {
    let policy = await db.queryOne<GradingPolicyRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              method, scale_json as scaleJson, pass_threshold as passThreshold,
              drop_lowest_count as dropLowestCount, rounding_mode as roundingMode,
              extra_credit_allowed as extraCreditAllowed, version,
              created_at as createdAt, updated_at as updatedAt
       FROM grading_policies WHERE organization_id = ? ${sectionId ? "AND section_id = ?" : "AND section_id IS NULL"}
       LIMIT 1;`,
      sectionId ? [organizationId, sectionId] : [organizationId]
    );

    if (!policy) {
      const id = `pol_grade_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const now = Date.now();
      await db.execute(
        `INSERT INTO grading_policies (
          id, organization_id, section_id, method, scale_json, pass_threshold,
          drop_lowest_count, rounding_mode, extra_credit_allowed, version, created_at, updated_at
        ) VALUES (?, ?, ?, 'weighted_categories', '{"A": 90, "B": 80, "C": 70, "D": 60, "F": 0}', 70.0, 0, 'round_half_up', 1, '1.0', ?, ?);`,
        [id, organizationId, sectionId || null, now, now]
      );
      policy = (await this.getOrCreateGradingPolicy(organizationId, sectionId))!;
    }

    return policy;
  }

  public async createGradingCategory(data: {
    organizationId: string;
    sectionId: string;
    name: string;
    weight: number;
    dropLowestCount?: number;
  }): Promise<GradingCategoryRecord> {
    const id = `cat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await db.execute(
      `INSERT INTO grading_categories (id, organization_id, section_id, name, weight, drop_lowest_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [id, data.organizationId, data.sectionId, data.name, data.weight, data.dropLowestCount || 0, now, now]
    );

    return db.queryOne<GradingCategoryRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              name, weight, drop_lowest_count as dropLowestCount,
              created_at as createdAt, updated_at as updatedAt
       FROM grading_categories WHERE id = ?;`,
      [id]
    ) as any;
  }

  public async listGradingCategories(organizationId: string, sectionId: string): Promise<GradingCategoryRecord[]> {
    return db.query<GradingCategoryRecord>(
      `SELECT id, organization_id as organizationId, section_id as sectionId,
              name, weight, drop_lowest_count as dropLowestCount,
              created_at as createdAt, updated_at as updatedAt
       FROM grading_categories WHERE organization_id = ? AND section_id = ?
       ORDER BY name ASC;`,
      [organizationId, sectionId]
    );
  }

  public resolveLetterGrade(percentage: number, scale: Record<string, number>): string {
    const sorted = Object.entries(scale).sort((a, b) => b[1] - a[1]);
    for (const [grade, minScore] of sorted) {
      if (percentage >= minScore) return grade;
    }
    return sorted[sorted.length - 1]?.[0] || "F";
  }

  public async recordGrade(data: {
    organizationId: string;
    studentId: string;
    sectionId: string;
    assignmentId?: string;
    assessmentId?: string;
    submissionId?: string;
    categoryId?: string;
    pointsEarned?: number | null;
    pointsPossible?: number;
    status?: "not_graded" | "draft" | "under_review" | "published" | "corrected" | "excused" | "incomplete";
    educatorId: string;
    notes?: string;
  }): Promise<GradebookEntryRecord> {
    const id = `grd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    const pointsPossible = data.pointsPossible ?? 100.0;
    const pointsEarned = data.pointsEarned ?? null;

    let percentage: number | null = null;
    let letterGrade: string | null = null;

    if (pointsEarned !== null && pointsPossible > 0) {
      percentage = Number(((pointsEarned / pointsPossible) * 100).toFixed(2));
      const policy = await this.getOrCreateGradingPolicy(data.organizationId, data.sectionId);
      const scale = JSON.parse(policy.scaleJson || "{}");
      letterGrade = this.resolveLetterGrade(percentage, scale);
    }

    const status = data.status || "draft";
    const publishedAt = status === "published" ? now : null;

    await db.execute(
      `INSERT INTO gradebook_entries (
        id, organization_id, student_id, section_id, assignment_id, assessment_id,
        submission_id, category_id, points_earned, points_possible, percentage,
        letter_grade, status, educator_id, graded_at, published_at, notes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        data.organizationId,
        data.studentId,
        data.sectionId,
        data.assignmentId || null,
        data.assessmentId || null,
        data.submissionId || null,
        data.categoryId || null,
        pointsEarned,
        pointsPossible,
        percentage,
        letterGrade,
        status,
        data.educatorId,
        now,
        publishedAt,
        data.notes || null,
        now,
        now,
      ]
    );

    const created = (await this.getGrade(data.organizationId, id))!;
    if (created.status === "published" || created.status === "corrected") {
      await this.emitPublishedGradeHooks(created, "grade.published");
    }
    return created;
  }

  private async emitPublishedGradeHooks(grade: GradebookEntryRecord, eventType: "grade.published" | "grade.corrected"): Promise<void> {
    if (grade.status === "draft") return; // Never notify or sync draft grades
    const stuUser = await db.queryOne<{ userId: string }>(
      `SELECT user_id as userId FROM student_profiles WHERE id = ?;`,
      [grade.studentId]
    );
    if (stuUser) {
      await notificationService.createNotification({
        organizationId: grade.organizationId,
        recipientId: stuUser.userId,
        category: "grade",
        eventType,
        title: eventType === "grade.corrected" ? "Grade Updated" : "Grade Published",
        description: `An official grade (${grade.letterGrade || grade.percentage || "Recorded"}) is now available.`,
        sourceType: "grade",
        sourceId: grade.id,
        dedupeKey: `${eventType}:${grade.id}:${grade.updatedAt}`,
      });
    }
    await syncService.recordEvent({
      organizationId: grade.organizationId,
      entityType: "grade",
      entityId: grade.id,
      action: "upsert",
      payload: grade,
      accessScope: "student_profile",
      scopeId: grade.studentId,
    });
  }

  public async getGrade(organizationId: string, id: string): Promise<GradebookEntryRecord | null> {
    const row = await db.queryOne<any>(
      `SELECT id, organization_id as organizationId, student_id as studentId,
              section_id as sectionId, assignment_id as assignmentId, assessment_id as assessmentId,
              submission_id as submissionId, category_id as categoryId,
              points_earned as pointsEarned, points_possible as pointsPossible,
              percentage, letter_grade as letterGrade, status,
              educator_id as educatorId, graded_at as gradedAt, published_at as publishedAt,
              notes, created_at as createdAt, updated_at as updatedAt
       FROM gradebook_entries WHERE id = ? AND organization_id = ?;`,
      [id, organizationId]
    );
    return row as GradebookEntryRecord | null;
  }

  public async publishGrade(organizationId: string, id: string): Promise<GradebookEntryRecord | null> {
    const existing = await this.getGrade(organizationId, id);
    if (!existing) return null;

    const now = Date.now();
    await db.execute(
      `UPDATE gradebook_entries SET status = 'published', published_at = ?, updated_at = ? WHERE id = ? AND organization_id = ?;`,
      [now, now, id, organizationId]
    );

    const published = (await this.getGrade(organizationId, id))!;
    await this.emitPublishedGradeHooks(published, "grade.published");
    return published;
  }

  public async publishSectionGrades(organizationId: string, sectionId: string): Promise<{ count: number }> {
    const now = Date.now();
    await db.execute(
      `UPDATE gradebook_entries
       SET status = 'published', published_at = ?, updated_at = ?
       WHERE section_id = ? AND organization_id = ? AND status IN ('draft', 'under_review');`,
      [now, now, sectionId, organizationId]
    );

    const countRes = await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM gradebook_entries WHERE section_id = ? AND organization_id = ? AND status = 'published';`,
      [sectionId, organizationId]
    );

    return { count: countRes?.count || 0 };
  }

  public async correctGrade(data: {
    organizationId: string;
    gradeId: string;
    newPoints: number;
    reason: string;
    educatorId: string;
  }): Promise<GradebookEntryRecord | null> {
    const existing = await this.getGrade(data.organizationId, data.gradeId);
    if (!existing) return null;

    const now = Date.now();
    const revId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    // 1. Record historical revision audit
    await db.execute(
      `INSERT INTO grade_revisions (
        id, grade_id, previous_points, new_points, previous_status, new_status, reason, educator_id, changed_at
      ) VALUES (?, ?, ?, ?, ?, 'corrected', ?, ?, ?);`,
      [
        revId,
        data.gradeId,
        existing.pointsEarned,
        data.newPoints,
        existing.status,
        data.reason,
        data.educatorId,
        now,
      ]
    );

    // 2. Update grade
    const percentage = Number(((data.newPoints / existing.pointsPossible) * 100).toFixed(2));
    const policy = await this.getOrCreateGradingPolicy(data.organizationId, existing.sectionId);
    const scale = JSON.parse(policy.scaleJson || "{}");
    const letterGrade = this.resolveLetterGrade(percentage, scale);

    await db.execute(
      `UPDATE gradebook_entries
       SET points_earned = ?, percentage = ?, letter_grade = ?, status = 'corrected', updated_at = ?
       WHERE id = ? AND organization_id = ?;`,
      [data.newPoints, percentage, letterGrade, now, data.gradeId, data.organizationId]
    );

    await auditService.logEvent({
      organizationId: data.organizationId,
      userId: data.educatorId,
      actorRole: "educator",
      action: "grade.correct",
      resource: "gradebook_entries",
      resourceId: data.gradeId,
      status: "success",
      details: { previousPoints: existing.pointsEarned, newPoints: data.newPoints, reason: data.reason },
    });

    const corrected = (await this.getGrade(data.organizationId, data.gradeId))!;
    await this.emitPublishedGradeHooks(corrected, "grade.corrected");
    return corrected;
  }

  public async getGradeHistory(gradeId: string): Promise<GradeRevisionRecord[]> {
    return db.query<any>(
      `SELECT id, grade_id as gradeId, previous_points as previousPoints,
              new_points as newPoints, previous_status as previousStatus,
              new_status as newStatus, reason, educator_id as educatorId,
              changed_at as changedAt
       FROM grade_revisions WHERE grade_id = ?
       ORDER BY changed_at DESC;`,
      [gradeId]
    );
  }

  public async getSectionGradebook(organizationId: string, sectionId: string): Promise<any> {
    const policy = await this.getOrCreateGradingPolicy(organizationId, sectionId);
    const categories = await this.listGradingCategories(organizationId, sectionId);

    const students = await db.query<any>(
      `SELECT sp.id as studentId, sp.student_number as studentNumber,
              u.first_name as firstName, u.last_name as lastName, u.display_name as displayName, u.email
       FROM enrollments en
       INNER JOIN student_profiles sp ON sp.id = en.student_id
       INNER JOIN users u ON u.id = sp.user_id
       WHERE en.section_id = ? AND en.organization_id = ? AND en.status = 'enrolled'
       ORDER BY u.last_name ASC;`,
      [sectionId, organizationId]
    );

    const grades = await db.query<any>(
      `SELECT g.id, g.student_id as studentId, g.assignment_id as assignmentId,
              g.assessment_id as assessmentId, g.points_earned as pointsEarned,
              g.points_possible as pointsPossible, g.percentage, g.letter_grade as letterGrade,
              g.status, g.graded_at as gradedAt, g.published_at as publishedAt,
              a.title as assignmentTitle, a.max_points as assignmentMaxPoints
       FROM gradebook_entries g
       LEFT JOIN assignments a ON a.id = g.assignment_id
       WHERE g.section_id = ? AND g.organization_id = ?;`,
      [sectionId, organizationId]
    );

    return {
      sectionId,
      policy,
      categories,
      students,
      grades,
    };
  }

  public async getStudentGrades(organizationId: string, studentId: string): Promise<any[]> {
    return db.query<any>(
      `SELECT g.id, g.section_id as sectionId, g.assignment_id as assignmentId,
              g.points_earned as pointsEarned, g.points_possible as pointsPossible,
              g.percentage, g.letter_grade as letterGrade, g.status, g.published_at as publishedAt,
              a.title as assignmentTitle, sec.section_code as sectionCode, c.code as courseCode, c.title as courseTitle
       FROM gradebook_entries g
       INNER JOIN class_sections sec ON sec.id = g.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       LEFT JOIN assignments a ON a.id = g.assignment_id
       WHERE g.student_id = ? AND g.organization_id = ?
         AND g.status IN ('published', 'corrected')
       ORDER BY g.published_at DESC;`,
      [studentId, organizationId]
    );
  }

  public async calculateCourseGrade(organizationId: string, studentId: string, sectionId: string): Promise<any> {
    const policy = await this.getOrCreateGradingPolicy(organizationId, sectionId);
    const categories = await this.listGradingCategories(organizationId, sectionId);

    // Published grades only
    const grades = await db.query<any>(
      `SELECT points_earned as pointsEarned, points_possible as pointsPossible,
              category_id as categoryId, status
       FROM gradebook_entries
       WHERE student_id = ? AND section_id = ? AND organization_id = ?
         AND status IN ('published', 'corrected', 'excused');`,
      [studentId, sectionId, organizationId]
    );

    // Filter out excused coursework
    const validGrades = grades.filter((g) => g.status !== "excused");

    if (validGrades.length === 0) {
      return {
        sectionId,
        scorePercentage: 0,
        letterGrade: "N/A",
        status: "ungraded",
        totalItems: grades.length,
        excusedItems: grades.length - validGrades.length,
      };
    }

    let finalPercentage = 0;

    if (policy.method === "weighted_categories" && categories.length > 0) {
      let totalWeight = 0;
      let weightedSum = 0;

      for (const cat of categories) {
        const catGrades = validGrades.filter((g) => g.categoryId === cat.id);
        if (catGrades.length > 0) {
          const earned = catGrades.reduce((sum, g) => sum + (g.pointsEarned ?? 0), 0);
          const possible = catGrades.reduce((sum, g) => sum + g.pointsPossible, 0);
          if (possible > 0) {
            const catPct = (earned / possible) * 100;
            weightedSum += catPct * cat.weight;
            totalWeight += cat.weight;
          }
        }
      }

      finalPercentage = totalWeight > 0 ? Number((weightedSum / totalWeight).toFixed(2)) : 0;
    } else {
      // Total points calculation
      const earned = validGrades.reduce((sum, g) => sum + (g.pointsEarned ?? 0), 0);
      const possible = validGrades.reduce((sum, g) => sum + g.pointsPossible, 0);
      finalPercentage = possible > 0 ? Number(((earned / possible) * 100).toFixed(2)) : 0;
    }

    const scale = JSON.parse(policy.scaleJson || "{}");
    const letterGrade = this.resolveLetterGrade(finalPercentage, scale);
    const isPassing = finalPercentage >= policy.passThreshold;

    return {
      sectionId,
      scorePercentage: finalPercentage,
      letterGrade,
      isPassing,
      method: policy.method,
      totalItems: validGrades.length,
      excusedItems: grades.length - validGrades.length,
      version: policy.version,
    };
  }

  public async projectStudentGrade(data: {
    organizationId: string;
    studentId: string;
    sectionId: string;
    hypotheticalAssignments: Array<{ pointsEarned: number; pointsPossible: number; categoryId?: string }>;
  }): Promise<any> {
    const current = await this.calculateCourseGrade(data.organizationId, data.studentId, data.sectionId);
    const policy = await this.getOrCreateGradingPolicy(data.organizationId, data.sectionId);

    const existingGrades = await db.query<any>(
      `SELECT points_earned as pointsEarned, points_possible as pointsPossible,
              category_id as categoryId, status
       FROM gradebook_entries
       WHERE student_id = ? AND section_id = ? AND organization_id = ?
         AND status IN ('published', 'corrected');`,
      [data.studentId, data.sectionId, data.organizationId]
    );

    const allGrades = [...existingGrades, ...data.hypotheticalAssignments];

    let projectedEarned = allGrades.reduce((sum, g) => sum + (g.pointsEarned ?? 0), 0);
    let projectedPossible = allGrades.reduce((sum, g) => sum + (g.pointsPossible ?? 0), 0);
    let projectedPercentage = projectedPossible > 0 ? Number(((projectedEarned / projectedPossible) * 100).toFixed(2)) : 0;

    const scale = JSON.parse(policy.scaleJson || "{}");
    const projectedLetter = this.resolveLetterGrade(projectedPercentage, scale);

    return {
      isUnofficial: true,
      currentGrade: current,
      projectedScorePercentage: projectedPercentage,
      projectedLetterGrade: projectedLetter,
      addedHypotheticalCount: data.hypotheticalAssignments.length,
      warning: "This is an unofficial projection for planning purposes only and is not written to your official academic transcript.",
    };
  }
}

export const gradebookService = new GradebookService();
