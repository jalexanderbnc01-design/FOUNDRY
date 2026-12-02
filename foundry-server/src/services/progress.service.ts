/**
 * Foundry Education Server — Academic Progress Service (ES-D08)
 * Student progress indicators, educator classroom metrics, and administrative aggregate statistics.
 */
import { db } from "../database/index.js";
import { gradebookService } from "./gradebook.service.js";

export class ProgressService {
  public async getStudentProgress(organizationId: string, studentId: string): Promise<any> {
    // 1. Enrolled sections
    const enrollments = await db.query<any>(
      `SELECT en.section_id as sectionId, sec.section_code as sectionCode, c.code as courseCode, c.title as courseTitle
       FROM enrollments en
       INNER JOIN class_sections sec ON sec.id = en.section_id
       INNER JOIN courses c ON c.id = sec.course_id
       WHERE en.student_id = ? AND en.organization_id = ? AND en.status = 'enrolled';`,
      [studentId, organizationId]
    );

    const sectionIds = enrollments.map((e) => e.sectionId);
    if (sectionIds.length === 0) {
      return {
        enrolledCourses: 0,
        totalAssignments: 0,
        completedAssignments: 0,
        upcomingAssignments: 0,
        missingAssignments: 0,
        courses: [],
        publishedFeedbackCount: 0,
      };
    }

    const placeholders = sectionIds.map(() => "?").join(",");
    const assignments = await db.query<any>(
      `SELECT id, section_id as sectionId, title, due_date as dueDate
       FROM assignments
       WHERE section_id IN (${placeholders}) AND organization_id = ? AND status IN ('published', 'open', 'closed');`,
      [...sectionIds, organizationId]
    );

    const submissions = await db.query<any>(
      `SELECT assignment_id as assignmentId, status FROM submissions WHERE student_id = ? AND organization_id = ?;`,
      [studentId, organizationId]
    );
    const submittedAssignIds = new Set(submissions.map((s) => s.assignmentId));

    const now = new Date().toISOString();
    let completedCount = 0;
    let upcomingCount = 0;
    let missingCount = 0;

    for (const a of assignments) {
      if (submittedAssignIds.has(a.id)) {
        completedCount++;
      } else if (a.dueDate >= now) {
        upcomingCount++;
      } else {
        missingCount++;
      }
    }

    // Course summaries
    const coursesSummary = [];
    for (const sec of enrollments) {
      const calc = await gradebookService.calculateCourseGrade(organizationId, studentId, sec.sectionId);
      coursesSummary.push({
        ...sec,
        ...calc,
      });
    }

    const feedbackCountRow = await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM academic_feedback WHERE student_id = ? AND organization_id = ? AND is_published = 1;`,
      [studentId, organizationId]
    );

    return {
      enrolledCourses: enrollments.length,
      totalAssignments: assignments.length,
      completedAssignments: completedCount,
      upcomingAssignments: upcomingCount,
      missingAssignments: missingCount,
      courses: coursesSummary,
      publishedFeedbackCount: feedbackCountRow?.count || 0,
    };
  }

  public async getSectionProgress(organizationId: string, sectionId: string): Promise<any> {
    const totalEnrolled = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM enrollments WHERE section_id = ? AND organization_id = ? AND status = 'enrolled';`,
      [sectionId, organizationId]
    ))?.count || 0;

    const totalAssignments = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM assignments WHERE section_id = ? AND organization_id = ?;`,
      [sectionId, organizationId]
    ))?.count || 0;

    const totalSubmissions = (await db.queryOne<any>(
      `SELECT COUNT(*) as count
       FROM submissions sub
       INNER JOIN assignments a ON a.id = sub.assignment_id
       WHERE a.section_id = ? AND sub.organization_id = ?;`,
      [sectionId, organizationId]
    ))?.count || 0;

    const gradingBacklog = (await db.queryOne<any>(
      `SELECT COUNT(*) as count
       FROM submissions sub
       INNER JOIN assignments a ON a.id = sub.assignment_id
       WHERE a.section_id = ? AND sub.organization_id = ? AND sub.status IN ('submitted', 'late', 'under_review');`,
      [sectionId, organizationId]
    ))?.count || 0;

    const expectedSubmissions = totalEnrolled * totalAssignments;
    const completionRate = expectedSubmissions > 0 ? Number(((totalSubmissions / expectedSubmissions) * 100).toFixed(1)) : 100;

    const publishedGrades = await db.query<any>(
      `SELECT points_earned as pointsEarned, points_possible as pointsPossible
       FROM gradebook_entries
       WHERE section_id = ? AND organization_id = ? AND status IN ('published', 'corrected') AND points_earned IS NOT NULL;`,
      [sectionId, organizationId]
    );

    let averagePercentage = 0;
    if (publishedGrades.length > 0) {
      const sumPct = publishedGrades.reduce((sum, g) => sum + ((g.pointsEarned / g.pointsPossible) * 100), 0);
      averagePercentage = Number((sumPct / publishedGrades.length).toFixed(1));
    }

    return {
      sectionId,
      totalEnrolled,
      totalAssignments,
      totalSubmissions,
      completionRate,
      gradingBacklog,
      publishedGradeCount: publishedGrades.length,
      averagePercentage,
    };
  }

  public async getAdminAcademicProgress(organizationId: string): Promise<any> {
    const totalStudents = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM student_profiles WHERE organization_id = ?;`,
      [organizationId]
    ))?.count || 0;

    const activeSections = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM class_sections WHERE organization_id = ?;`,
      [organizationId]
    ))?.count || 0;

    const totalAssignments = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM assignments WHERE organization_id = ?;`,
      [organizationId]
    ))?.count || 0;

    const totalSubmissions = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM submissions WHERE organization_id = ?;`,
      [organizationId]
    ))?.count || 0;

    const publishedGrades = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM gradebook_entries WHERE organization_id = ? AND status IN ('published', 'corrected');`,
      [organizationId]
    ))?.count || 0;

    const draftGrades = (await db.queryOne<any>(
      `SELECT COUNT(*) as count FROM gradebook_entries WHERE organization_id = ? AND status IN ('draft', 'under_review');`,
      [organizationId]
    ))?.count || 0;

    return {
      organizationId,
      statistics: {
        totalStudents,
        activeSections,
        totalAssignments,
        totalSubmissions,
        publishedGrades,
        draftGrades,
      },
      anonymized: true,
    };
  }
}

export const progressService = new ProgressService();
