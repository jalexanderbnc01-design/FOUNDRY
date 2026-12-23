/**
 * Phase 5 — deterministic adaptive study-recommendation engine.
 *
 * Pure function of: objective mastery snapshots, the CURRENT applied package
 * structure, recent evidence signals, and persisted recommendation states.
 * Same inputs → same queue. Every recommendation carries human-readable
 * reason codes and supporting evidence references — no black box.
 *
 * Recommendations never mutate grades and never compare students.
 */
import type { MasterySnapshot } from './masteryEngine';
import { REVIEW_DECAY_DAYS } from './masteryEngine';

export type RecommendationType =
  | 'continue_lesson'
  | 'review_objective'
  | 'practice_objective'
  | 'review_prerequisite'
  | 'complete_assignment'
  | 'prepare_for_assessment'
  | 'revisit_teacher_feedback'
  | 'ask_for_help';

export type RecommendationTargetKind = 'lesson' | 'objective' | 'assessment' | 'feedback';

export interface RecommendationCandidate {
  type: RecommendationType;
  targetKind: RecommendationTargetKind;
  targetId: string;
  priority: number;
  reasonCodes: string[];
  evidenceRefs: string[];
}

export interface PackageStructureView {
  packageId: string;
  revision: number;
  /** lessonId → lesson record (id, courseId, title, learningObjectives, prerequisiteLessonRefs) */
  lessons: Map<string, {
    id: string;
    courseId: string;
    title: string;
    learningObjectives: string[];
    prerequisiteLessonRefs: string[];
  }>;
  /** objectiveId → title */
  objectives: Map<string, string>;
  /** lessonId ordered per course for sequencing */
  courseLessonOrder: Map<string, string[]>;
  /** assessment extension entries */
  assessments: Array<{ id: string; title?: string }>;
}

export interface RecommendationSignals {
  /** lessonIds with lesson_opened but no lesson_completed evidence */
  openedNotCompletedLessons: Set<string>;
  /** objectiveId → count of incorrect evaluated answers (all time) */
  incorrectByObjective: Map<string, number>;
  /** objectiveId → evidenceIds of recent incorrect answers */
  recentIncorrectEvidence: Map<string, string[]>;
  /** teacher_feedback_received evidence newer than dismissal */
  teacherFeedback: Array<{ evidenceId: string; objectiveRefs: string[]; occurredAt: string }>;
  /** persisted states keyed `${type}|${targetKind}|${targetId}` */
  persisted: Map<string, { status: string; updatedAt: number }>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function recKey(type: string, kind: string, id: string): string {
  return `${type}|${kind}|${id}`;
}

/** States that count as "mastered enough" for prerequisite purposes. */
const MASTERY_RANK: Record<string, number> = {
  not_started: 0, introduced: 1, practicing: 2, developing: 3, proficient: 4, review_needed: 2,
};

export function computeRecommendations(
  mastery: MasterySnapshot[],
  structure: PackageStructureView | null,
  signals: RecommendationSignals,
  nowMs: number,
): RecommendationCandidate[] {
  const out: RecommendationCandidate[] = [];
  const masteryByObjective = new Map(mastery.map((m) => [m.objectiveId, m]));
  const push = (candidate: RecommendationCandidate) => {
    const key = recKey(candidate.type, candidate.targetKind, candidate.targetId);
    const persisted = signals.persisted.get(key);
    // Dismissed/completed recommendations stay hidden until NEW evidence arrives.
    if (persisted && (persisted.status === 'dismissed' || persisted.status === 'completed')) {
      const newestEvidence = candidate.evidenceRefs.length
        ? Math.max(...candidate.evidenceRefs.map(() => 0)) // refs are ids; recency checked by caller via updatedAt vs evidence timestamps — handled below
        : 0;
      void newestEvidence;
      // The service layer re-activates on new evidence by comparing persisted
      // updatedAt with the newest supporting evidence timestamp; the pure
      // engine simply suppresses known-terminal states.
      return;
    }
    out.push(candidate);
  };

  // --- objective-level rules ---
  for (const snap of mastery) {
    if (snap.state === 'not_started') continue;
    const refs = snap.supportingEvidenceIds;

    if (snap.state === 'review_needed') {
      push({
        type: 'review_objective', targetKind: 'objective', targetId: snap.objectiveId,
        priority: 90 + Math.min(9, snap.confidence * 10),
        reasonCodes: [...snap.reasonCodes.filter((c) => c === 'REVIEW_DECAY' || c === 'RECENT_INCORRECT'), 'MASTERY_DECAYED'],
        evidenceRefs: refs.slice(-5),
      });
    } else if (snap.state === 'practicing' || snap.state === 'developing') {
      const incorrect = signals.incorrectByObjective.get(snap.objectiveId) ?? 0;
      if (incorrect >= 2 || snap.reasonCodes.includes('RECENT_INCORRECT')) {
        push({
          type: 'practice_objective', targetKind: 'objective', targetId: snap.objectiveId,
          priority: 75 + Math.min(10, incorrect),
          reasonCodes: ['RECENT_INCORRECT', 'NEEDS_PRACTICE'],
          evidenceRefs: (signals.recentIncorrectEvidence.get(snap.objectiveId) ?? refs).slice(-5),
        });
      } else {
        push({
          type: 'practice_objective', targetKind: 'objective', targetId: snap.objectiveId,
          priority: 45 + snap.confidence * 10,
          reasonCodes: ['IN_PROGRESS', 'BUILD_MASTERY'],
          evidenceRefs: refs.slice(-5),
        });
      }
    }

    // ask_for_help: repeated incorrect, no recovery
    const incorrect = signals.incorrectByObjective.get(snap.objectiveId) ?? 0;
    if (incorrect >= 3) {
      push({
        type: 'ask_for_help', targetKind: 'objective', targetId: snap.objectiveId,
        priority: 65,
        reasonCodes: ['REPEATED_INCORRECT', 'NO_RECOVERY'],
        evidenceRefs: (signals.recentIncorrectEvidence.get(snap.objectiveId) ?? []).slice(-5),
      });
    }
  }

  // --- prerequisite rule ---
  if (structure) {
    const objectiveToLessons = new Map<string, string[]>();
    for (const lesson of structure.lessons.values()) {
      for (const objId of lesson.learningObjectives) {
        const list = objectiveToLessons.get(objId) ?? [];
        list.push(lesson.id);
        objectiveToLessons.set(objId, list);
      }
    }
    for (const snap of mastery) {
      if ((MASTERY_RANK[snap.state] ?? 0) < 3) continue; // only developed+ objectives trigger prereq checks
      for (const lessonId of objectiveToLessons.get(snap.objectiveId) ?? []) {
        const lesson = structure.lessons.get(lessonId);
        if (!lesson) continue;
        for (const prereqLessonId of lesson.prerequisiteLessonRefs) {
          const prereqLesson = structure.lessons.get(prereqLessonId);
          if (!prereqLesson) continue;
          for (const prereqObjId of prereqLesson.learningObjectives) {
            const prereqSnap = masteryByObjective.get(prereqObjId);
            if (prereqSnap && (MASTERY_RANK[prereqSnap.state] ?? 0) < 3) {
              push({
                type: 'review_prerequisite', targetKind: 'objective', targetId: prereqObjId,
                priority: 70,
                reasonCodes: ['PREREQUISITE_GAP', `BLOCKS_${snap.objectiveId}`],
                evidenceRefs: prereqSnap.supportingEvidenceIds.slice(-3),
              });
            } else if (!prereqSnap) {
              push({
                type: 'review_prerequisite', targetKind: 'objective', targetId: prereqObjId,
                priority: 60,
                reasonCodes: ['PREREQUISITE_NOT_STARTED'],
                evidenceRefs: [],
              });
            }
          }
        }
      }
    }
  }

  // --- lesson-level rules (need current structure to avoid stale targets) ---
  if (structure) {
    for (const lessonId of signals.openedNotCompletedLessons) {
      const lesson = structure.lessons.get(lessonId);
      if (!lesson) continue; // removed in current revision → stale, not recommended
      push({
        type: 'continue_lesson', targetKind: 'lesson', targetId: lessonId,
        priority: 55,
        reasonCodes: ['STARTED_NOT_FINISHED'],
        evidenceRefs: [],
      });
    }
    // First not-started lesson per course (deterministic order).
    for (const [courseId, ordered] of structure.courseLessonOrder) {
      for (const lessonId of ordered) {
        const lesson = structure.lessons.get(lessonId);
        if (!lesson) continue;
        const started = lesson.learningObjectives.some((objId) => (masteryByObjective.get(objId)?.evidenceCount ?? 0) > 0)
          || signals.openedNotCompletedLessons.has(lessonId);
        if (!started) {
          push({
            type: 'continue_lesson', targetKind: 'lesson', targetId: lessonId,
            priority: 40,
            reasonCodes: ['NEXT_IN_SEQUENCE', `COURSE_${courseId}`],
            evidenceRefs: [],
          });
          break; // only the first unstarted lesson per course
        }
      }
    }

    // prepare_for_assessment: package assessment extensions exist and the
    // student's objectives are not yet proficient.
    const weakCount = mastery.filter((m) => (MASTERY_RANK[m.state] ?? 0) < 4).length;
    for (const assessment of structure.assessments) {
      if (weakCount > 0) {
        push({
          type: 'prepare_for_assessment', targetKind: 'assessment', targetId: assessment.id,
          priority: 50,
          reasonCodes: ['CHECKPOINT_UPCOMING', 'OBJECTIVES_INCOMPLETE'],
          evidenceRefs: [],
        });
      }
    }
  }

  // --- teacher feedback ---
  for (const fb of signals.teacherFeedback) {
    const persisted = signals.persisted.get(recKey('revisit_teacher_feedback', 'feedback', fb.evidenceId));
    if (persisted && (persisted.status === 'dismissed' || persisted.status === 'completed')) continue;
    out.push({
      type: 'revisit_teacher_feedback', targetKind: 'feedback', targetId: fb.evidenceId,
      priority: 72,
      reasonCodes: ['TEACHER_FEEDBACK_RECEIVED'],
      evidenceRefs: [fb.evidenceId],
    });
  }

  // Deterministic ordering: priority desc, then type, then targetId.
  out.sort((a, b) =>
    b.priority - a.priority ||
    a.type.localeCompare(b.type) ||
    a.targetId.localeCompare(b.targetId),
  );
  return out.slice(0, 20);
}

export { recKey };
export { REVIEW_DECAY_DAYS as RECOMMENDATION_REVIEW_DECAY_DAYS };
void DAY_MS;
