import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { sharedDatabase } from "../database/SharedDatabase";
import { PackageServiceError } from "../academicPackage/AcademicPackageService";
import {
  TEACHER_ONLY_ACTIVITY_TYPES,
  validateLearningEvidence,
  type LearningEvidenceV1,
} from "../../../vendor/foundry-notebook/src/lib/learningEvidenceContract.ts";
import { computeObjectiveMastery, type MasterySnapshot } from "./masteryEngine";
import {
  computeRecommendations,
  recKey,
  type PackageStructureView,
  type RecommendationCandidate,
  type RecommendationSignals,
} from "./recommendationsEngine";

/**
 * Phase 5 — student learning evidence authority.
 *
 * Tenant + student isolation is structural: every query is scoped by
 * (institution_id, student_id) derived from the server-side actor, never from
 * the payload. Evidence is immutable once accepted; mastery snapshots are
 * derived deterministically from canonical evidence and can be rebuilt at any
 * time with an identical result.
 */
export type EvidenceActor = { studentId: string; institutionId: string; caller: string };

function parseJson(value: unknown, fallback: any = null): any {
  try { return typeof value === "string" ? JSON.parse(value) : value ?? fallback; } catch { return fallback; }
}
function id(prefix: string): string { return `${prefix}_${crypto.randomUUID()}`; }

const MAX_BATCH = 100;
const TIMELINE_DEFAULT_LIMIT = 100;
const TIMELINE_MAX_LIMIT = 500;
const SUPPORTING_IDS_CAP = 50;

interface EvidenceRow {
  evidence_id: string;
  idempotency_key: string;
  package_id: string;
  package_revision: number;
  course_id: string;
  module_id: string | null;
  chapter_id: string | null;
  lesson_id: string | null;
  component_id: string | null;
  activity_type: string;
  source: string;
  attempt_number: number;
  result: string | null;
  result_value: number | null;
  max_value: number | null;
  duration_ms: number | null;
  occurred_at: string;
  received_at: number;
  confidence: number | null;
  provenance_json: string;
  delegation_id: string | null;
  metadata_json: string;
}

function rowToEvidence(row: EvidenceRow) {
  return {
    evidenceId: row.evidence_id,
    idempotencyKey: row.idempotency_key,
    packageId: row.package_id,
    packageRevision: row.package_revision,
    courseId: row.course_id,
    moduleId: row.module_id ?? undefined,
    chapterId: row.chapter_id ?? undefined,
    lessonId: row.lesson_id ?? undefined,
    componentId: row.component_id ?? undefined,
    activityType: row.activity_type,
    source: row.source,
    attemptNumber: row.attempt_number,
    result: row.result ?? undefined,
    resultValue: row.result_value ?? undefined,
    maxValue: row.max_value ?? undefined,
    durationMs: row.duration_ms ?? undefined,
    occurredAt: row.occurred_at,
    receivedAt: new Date(row.received_at).toISOString(),
    confidence: row.confidence ?? undefined,
    provenance: parseJson(row.provenance_json, {}),
    delegationId: row.delegation_id ?? undefined,
    metadata: parseJson(row.metadata_json, {}),
  };
}

export class LearningEvidenceService {
  constructor(private readonly db = sharedDatabase) {}

  // ------------------------------------------------------------------ utils

  private audit(db: DatabaseSync, actor: EvidenceActor, eventType: string, subjectId: string | null, detail?: string): void {
    db.prepare("INSERT INTO learning_evidence_audit_events (id, institution_id, student_id, event_type, subject_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id("leaudit"), actor.institutionId, actor.studentId, eventType, subjectId, detail ? detail.slice(0, 300) : null, Date.now());
  }

  /**
   * Applied package doc for (institution, packageId) — null when absent.
   * Read-only: runs on the shared handle directly (safe inside or outside a
   * transaction since it performs no writes).
   */
  private appliedPackageDoc(actor: EvidenceActor, packageId: string, db?: DatabaseSync): { revision: number; doc: any } | null {
    const read = (d: DatabaseSync) => {
      const pkg = d.prepare("SELECT current_revision FROM educational_packages WHERE institution_id = ? AND package_id = ?")
        .get(actor.institutionId, packageId) as any;
      if (!pkg || pkg.current_revision === null || pkg.current_revision === undefined) return null;
      const rev = d.prepare("SELECT canonical_json FROM educational_package_revisions WHERE institution_id = ? AND package_id = ? AND revision = ?")
        .get(actor.institutionId, packageId, pkg.current_revision) as any;
      if (!rev) return null;
      return { revision: Number(pkg.current_revision), doc: parseJson(rev.canonical_json, {}) };
    };
    return db ? read(db) : this.db.withTransaction(read);
  }

  /** Student must be enrolled in the package (any course) for evidence to count. */
  private assertEnrolled(db: DatabaseSync, actor: EvidenceActor, packageId: string): void {
    const row = db.prepare("SELECT 1 AS ok FROM educational_package_student_enrollments WHERE institution_id = ? AND student_id = ? AND package_id = ? LIMIT 1")
      .get(actor.institutionId, actor.studentId, packageId) as any;
    if (!row) throw new PackageServiceError("EVIDENCE_PACKAGE_FORBIDDEN", 403, "Package is not enrolled for this student.");
  }

  private findByIdempotency(db: DatabaseSync, actor: EvidenceActor, key: string): EvidenceRow | undefined {
    return db.prepare("SELECT * FROM learning_evidence WHERE institution_id = ? AND student_id = ? AND idempotency_key = ?")
      .get(actor.institutionId, actor.studentId, key) as unknown as EvidenceRow | undefined;
  }

  // ------------------------------------------------------------- ingestion

  /**
   * Validate + persist one evidence record. Identity fields are injected from
   * the actor — never read from the payload. Idempotent on
   * (institution, student, idempotencyKey): replays return the original record.
   */
  ingest(raw: unknown, actor: EvidenceActor): { evidence: ReturnType<typeof rowToEvidence>; duplicate: boolean } {
    const checked = validateLearningEvidence(raw);
    if (checked.ok === false) {
      throw new PackageServiceError("EVIDENCE_CONTRACT_INVALID", 422, `Evidence contract validation failed: ${checked.errors.slice(0, 5).join(", ")}`);
    }
    const ev = checked.evidence;
    if ((TEACHER_ONLY_ACTIVITY_TYPES as readonly string[]).includes(ev.activityType)) {
      throw new PackageServiceError("EVIDENCE_TEACHER_ONLY", 403, "This evidence type requires an authorized teacher source.");
    }
    if (ev.source !== "foundry-class" && ev.source !== "foundry-notebook") {
      throw new PackageServiceError("EVIDENCE_SOURCE_FORBIDDEN", 403, "Students may only submit evidence from Class or Notebook.");
    }

    return this.db.withTransaction((db) => {
      const existing = this.findByIdempotency(db, actor, ev.idempotencyKey);
      if (existing) return { evidence: rowToEvidence(existing), duplicate: true };

      this.assertEnrolled(db, actor, ev.packageId);
      const applied = this.appliedPackageDoc(actor, ev.packageId, db);
      if (!applied) throw new PackageServiceError("EVIDENCE_PACKAGE_UNAVAILABLE", 404, "Package is not currently applied.");
      if (applied.revision !== ev.packageRevision) {
        throw new PackageServiceError("EVIDENCE_REVISION_MISMATCH", 409, "Evidence packageRevision does not match the applied revision.");
      }
      // Structural sanity: course/lesson must exist in the applied doc.
      const course = (applied.doc.courses || []).find((c: any) => c.id === ev.courseId);
      if (!course) throw new PackageServiceError("EVIDENCE_COURSE_UNKNOWN", 422, "courseId is not part of the applied package.");
      if (ev.lessonId) {
        const lesson = (applied.doc.lessons || []).find((l: any) => l.id === ev.lessonId && l.courseId === ev.courseId);
        if (!lesson) throw new PackageServiceError("EVIDENCE_LESSON_UNKNOWN", 422, "lessonId is not part of the applied package course.");
      }

      // Objective links: explicit refs, else the lesson's objectives, else none.
      let objectiveRefs = ev.objectiveRefs;
      if (!objectiveRefs.length && ev.lessonId) {
        const lesson = (applied.doc.lessons || []).find((l: any) => l.id === ev.lessonId);
        objectiveRefs = Array.isArray(lesson?.learningObjectives) ? lesson.learningObjectives : [];
      }

      const receivedAt = Date.now();
      try {
        db.prepare(`INSERT INTO learning_evidence (
          evidence_id, institution_id, student_id, idempotency_key, package_id, package_revision,
          course_id, module_id, chapter_id, lesson_id, component_id, activity_type, source,
          attempt_number, result, result_value, max_value, duration_ms, occurred_at, received_at,
          confidence, provenance_json, delegation_id, metadata_json
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          ev.evidenceId, actor.institutionId, actor.studentId, ev.idempotencyKey, ev.packageId, ev.packageRevision,
          ev.courseId, ev.moduleId ?? null, ev.chapterId ?? null, ev.lessonId ?? null, ev.componentId ?? null,
          ev.activityType, ev.source, ev.attemptNumber, ev.result ?? null, ev.resultValue ?? null,
          ev.maxValue ?? null, ev.durationMs ?? null, ev.occurredAt, receivedAt,
          ev.confidence ?? null, JSON.stringify(ev.provenance), ev.delegationId ?? null, JSON.stringify(ev.metadata),
        );
      } catch (error: any) {
        if (String(error?.message || "").includes("UNIQUE")) {
          const again = this.findByIdempotency(db, actor, ev.idempotencyKey);
          if (again) return { evidence: rowToEvidence(again), duplicate: true };
        }
        throw error;
      }
      const linkStmt = db.prepare("INSERT OR IGNORE INTO learning_evidence_objectives (institution_id, student_id, evidence_id, objective_id) VALUES (?, ?, ?, ?)");
      for (const objectiveId of objectiveRefs) linkStmt.run(actor.institutionId, actor.studentId, ev.evidenceId, objectiveId);

      this.audit(db, actor, "evidence_ingested", ev.evidenceId, `${ev.activityType}/${ev.packageId}@${ev.packageRevision}`);
      this.recomputeMasteryForObjectives(db, actor, ev.packageId, objectiveRefs, applied.revision);
      const stored = this.findByIdempotency(db, actor, ev.idempotencyKey);
      if (!stored) throw new PackageServiceError("EVIDENCE_PERSIST_FAILED", 500, "Evidence could not be read back after insert.");
      return { evidence: rowToEvidence(stored), duplicate: false };
    });
  }

  /** Batch ingestion for offline recovery. Per-item results; one transaction. */
  ingestBatch(rawEvents: unknown, actor: EvidenceActor): { accepted: number; duplicates: number; rejected: Array<{ index: number; errors: string[] }> } {
    if (!Array.isArray(rawEvents)) throw new PackageServiceError("EVIDENCE_BATCH_INVALID", 422, "Batch must be an array.");
    if (rawEvents.length > MAX_BATCH) throw new PackageServiceError("EVIDENCE_BATCH_TOO_LARGE", 422, `Batch exceeds ${MAX_BATCH} events.`);
    const rejected: Array<{ index: number; errors: string[] }> = [];
    const valid: Array<{ index: number; ev: LearningEvidenceV1 }> = [];
    rawEvents.forEach((raw, index) => {
      const checked = validateLearningEvidence(raw);
      if (checked.ok === false) { rejected.push({ index, errors: checked.errors.slice(0, 8) }); return; }
      const ev = checked.evidence;
      if ((TEACHER_ONLY_ACTIVITY_TYPES as readonly string[]).includes(ev.activityType)) {
        rejected.push({ index, errors: ["EVIDENCE_TEACHER_ONLY"] }); return;
      }
      if (ev.source !== "foundry-class" && ev.source !== "foundry-notebook") {
        rejected.push({ index, errors: ["EVIDENCE_SOURCE_FORBIDDEN"] }); return;
      }
      valid.push({ index, ev });
    });
    if (!valid.length) return { accepted: 0, duplicates: 0, rejected };

    let accepted = 0;
    let duplicates = 0;
    this.db.withTransaction((db) => {
      const insert = db.prepare(`INSERT INTO learning_evidence (
        evidence_id, institution_id, student_id, idempotency_key, package_id, package_revision,
        course_id, module_id, chapter_id, lesson_id, component_id, activity_type, source,
        attempt_number, result, result_value, max_value, duration_ms, occurred_at, received_at,
        confidence, provenance_json, delegation_id, metadata_json
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      const link = db.prepare("INSERT OR IGNORE INTO learning_evidence_objectives (institution_id, student_id, evidence_id, objective_id) VALUES (?, ?, ?, ?)");
      const affected = new Map<string, { packageId: string; revision: number; objectives: Set<string> }>();
      const docCache = new Map<string, { revision: number; doc: any } | null>();

      for (const { index, ev } of valid) {
        const reject = (errors: string[]) => rejected.push({ index, errors });
        if (this.findByIdempotency(db, actor, ev.idempotencyKey)) { duplicates += 1; continue; }
        try {
          this.assertEnrolled(db, actor, ev.packageId);
        } catch {
          reject(["EVIDENCE_PACKAGE_FORBIDDEN"]);
          continue;
        }
        if (!docCache.has(ev.packageId)) docCache.set(ev.packageId, this.appliedPackageDoc(actor, ev.packageId, db));
        const applied = docCache.get(ev.packageId);
        if (!applied) { reject(["EVIDENCE_PACKAGE_UNAVAILABLE"]); continue; }
        if (applied.revision !== ev.packageRevision) { reject(["EVIDENCE_REVISION_MISMATCH"]); continue; }
        const course = (applied.doc.courses || []).find((c: any) => c.id === ev.courseId);
        if (!course) { reject(["EVIDENCE_COURSE_UNKNOWN"]); continue; }
        if (ev.lessonId) {
          const lesson = (applied.doc.lessons || []).find((l: any) => l.id === ev.lessonId && l.courseId === ev.courseId);
          if (!lesson) { reject(["EVIDENCE_LESSON_UNKNOWN"]); continue; }
        }
        let objectiveRefs = ev.objectiveRefs;
        if (!objectiveRefs.length && ev.lessonId) {
          const lesson = (applied.doc.lessons || []).find((l: any) => l.id === ev.lessonId);
          objectiveRefs = Array.isArray(lesson?.learningObjectives) ? lesson.learningObjectives : [];
        }
        const receivedAt = Date.now();
        try {
          insert.run(
            ev.evidenceId, actor.institutionId, actor.studentId, ev.idempotencyKey, ev.packageId, ev.packageRevision,
            ev.courseId, ev.moduleId ?? null, ev.chapterId ?? null, ev.lessonId ?? null, ev.componentId ?? null,
            ev.activityType, ev.source, ev.attemptNumber, ev.result ?? null, ev.resultValue ?? null,
            ev.maxValue ?? null, ev.durationMs ?? null, ev.occurredAt, receivedAt,
            ev.confidence ?? null, JSON.stringify(ev.provenance), ev.delegationId ?? null, JSON.stringify(ev.metadata),
          );
        } catch (error: any) {
          if (String(error?.message || "").includes("UNIQUE")) { duplicates += 1; continue; }
          throw error;
        }
        for (const objectiveId of objectiveRefs) link.run(actor.institutionId, actor.studentId, ev.evidenceId, objectiveId);
        accepted += 1;
        const bucket = affected.get(ev.packageId) ?? { packageId: ev.packageId, revision: applied.revision, objectives: new Set<string>() };
        for (const o of objectiveRefs) bucket.objectives.add(o);
        affected.set(ev.packageId, bucket);
      }

      for (const bucket of affected.values()) {
        this.recomputeMasteryForObjectives(db, actor, bucket.packageId, [...bucket.objectives], bucket.revision);
      }
      this.audit(db, actor, "evidence_batch_ingested", null, `accepted=${accepted} duplicates=${duplicates} rejected=${rejected.length}`);
    });
    return { accepted, duplicates, rejected };
  }

  // --------------------------------------------------------------- mastery

  /** Recompute mastery snapshots for the given objectives inside an open transaction. */
  private recomputeMasteryForObjectives(db: DatabaseSync, actor: EvidenceActor, packageId: string, objectiveIds: string[], revision: number): void {
    if (!objectiveIds.length) return;
    const nowMs = Date.now();
    const evidenceFor = db.prepare(`
      SELECT e.evidence_id, e.activity_type, e.result, e.result_value, e.max_value, e.occurred_at, e.delegation_id, e.source
      FROM learning_evidence_objectives o
      JOIN learning_evidence e ON e.evidence_id = o.evidence_id AND e.institution_id = o.institution_id AND e.student_id = o.student_id
      WHERE o.institution_id = ? AND o.student_id = ? AND o.objective_id = ?
      ORDER BY e.occurred_at, e.evidence_id
    `);
    const upsert = db.prepare(`INSERT INTO learning_objective_mastery (
      institution_id, student_id, package_id, objective_id, state, confidence, evidence_count, score,
      supporting_ids_json, last_activity_at, reason_codes_json, package_revision, archived, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?)
    ON CONFLICT(institution_id, student_id, package_id, objective_id) DO UPDATE SET
      state=excluded.state, confidence=excluded.confidence, evidence_count=excluded.evidence_count,
      score=excluded.score, supporting_ids_json=excluded.supporting_ids_json,
      last_activity_at=excluded.last_activity_at, reason_codes_json=excluded.reason_codes_json,
      package_revision=excluded.package_revision, archived=0, updated_at=excluded.updated_at`);

    for (const objectiveId of objectiveIds) {
      const rows = evidenceFor.all(actor.institutionId, actor.studentId, objectiveId) as any[];
      const snap = computeObjectiveMastery(objectiveId, rows.map((r) => ({
        evidenceId: r.evidence_id,
        activityType: r.activity_type,
        result: r.result,
        resultValue: r.result_value,
        maxValue: r.max_value,
        occurredAt: r.occurred_at,
        delegationId: r.delegation_id,
        source: r.source,
      })), nowMs, revision);
      upsert.run(
        actor.institutionId, actor.studentId, packageId, objectiveId,
        snap.state, snap.confidence, snap.evidenceCount, snap.score,
        JSON.stringify(snap.supportingEvidenceIds.slice(-SUPPORTING_IDS_CAP)),
        snap.lastActivityAt, JSON.stringify(snap.reasonCodes), revision, nowMs,
      );
    }
  }

  /** Archive mastery rows for objectives that no longer exist in the applied revision. */
  private archiveRemovedObjectives(db: DatabaseSync, actor: EvidenceActor, packageId: string, currentObjectiveIds: Set<string>): number {
    const rows = db.prepare("SELECT objective_id FROM learning_objective_mastery WHERE institution_id = ? AND student_id = ? AND package_id = ? AND archived = 0")
      .all(actor.institutionId, actor.studentId, packageId) as any[];
    let archived = 0;
    const mark = db.prepare("UPDATE learning_objective_mastery SET archived = 1, updated_at = ? WHERE institution_id = ? AND student_id = ? AND package_id = ? AND objective_id = ?");
    for (const row of rows) {
      if (!currentObjectiveIds.has(row.objective_id)) {
        mark.run(Date.now(), actor.institutionId, actor.studentId, packageId, row.objective_id);
        archived += 1;
      }
    }
    return archived;
  }

  mastery(actor: EvidenceActor, packageId?: string): any {
    const clauses = ["institution_id = ?", "student_id = ?", "archived = 0"];
    const params: any[] = [actor.institutionId, actor.studentId];
    if (packageId) { clauses.push("package_id = ?"); params.push(packageId); }
    const rows = this.db.withTransaction((db) =>
      db.prepare(`SELECT * FROM learning_objective_mastery WHERE ${clauses.join(" AND ")} ORDER BY package_id, objective_id`)
        .all(...params) as any[]
    );
    return {
      ok: true,
      studentId: actor.studentId,
      institutionId: actor.institutionId,
      mastery: rows.map((r) => ({
        packageId: r.package_id,
        objectiveId: r.objective_id,
        state: r.state,
        confidence: r.confidence,
        evidenceCount: r.evidence_count,
        score: r.score,
        supportingEvidenceIds: parseJson(r.supporting_ids_json, []),
        lastActivityAt: r.last_activity_at,
        reasonCodes: parseJson(r.reason_codes_json, []),
        packageRevision: r.package_revision,
        updatedAt: new Date(r.updated_at).toISOString(),
      })),
    };
  }

  /** Rebuild every mastery snapshot for this student from canonical evidence. Deterministic. */
  rebuildMastery(actor: EvidenceActor): { objectives: number; packages: number } {
    return this.db.withTransaction((db) => {
      const packages = db.prepare("SELECT DISTINCT package_id, package_revision FROM learning_objective_mastery WHERE institution_id = ? AND student_id = ?")
        .all(actor.institutionId, actor.studentId) as any[];
      // Also cover packages that have evidence links but no mastery rows yet.
      const linked = db.prepare(`SELECT DISTINCT e.package_id, e.package_revision FROM learning_evidence e
        JOIN learning_evidence_objectives o ON o.evidence_id = e.evidence_id AND o.institution_id = e.institution_id AND o.student_id = e.student_id
        WHERE e.institution_id = ? AND e.student_id = ?`).all(actor.institutionId, actor.studentId) as any[];
      const seen = new Set<string>();
      let objectives = 0;
      for (const row of [...packages, ...linked]) {
        const key = `${row.package_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const applied = this.appliedPackageDoc(actor, row.package_id, db);
        const revision = applied?.revision ?? Number(row.package_revision);
        const currentObjectives = new Set<string>((applied?.doc.objectives || []).map((o: any) => o.id));
        const allObjectives = db.prepare(`SELECT DISTINCT o.objective_id FROM learning_evidence_objectives o
          JOIN learning_evidence e ON e.evidence_id = o.evidence_id AND e.institution_id = o.institution_id AND e.student_id = o.student_id
          WHERE o.institution_id = ? AND o.student_id = ? AND e.package_id = ?`).all(actor.institutionId, actor.studentId, row.package_id) as any[];
        this.recomputeMasteryForObjectives(db, actor, row.package_id, allObjectives.map((o) => o.objective_id), revision);
        this.archiveRemovedObjectives(db, actor, row.package_id, currentObjectives);
        objectives += allObjectives.length;
      }
      this.audit(db, actor, "mastery_rebuilt", null, `objectives=${objectives} packages=${seen.size}`);
      return { objectives, packages: seen.size };
    });
  }

  // ------------------------------------------------------------- timeline

  timeline(actor: EvidenceActor, opts: { packageId?: string; lessonId?: string; limit?: number } = {}): any {
    const limit = Math.min(Math.max(Number(opts.limit) || TIMELINE_DEFAULT_LIMIT, 1), TIMELINE_MAX_LIMIT);
    const clauses = ["e.institution_id = ?", "e.student_id = ?"];
    const params: any[] = [actor.institutionId, actor.studentId];
    if (opts.packageId) { clauses.push("e.package_id = ?"); params.push(opts.packageId); }
    if (opts.lessonId) { clauses.push("e.lesson_id = ?"); params.push(opts.lessonId); }
    const rows = this.db.withTransaction((db) =>
      db.prepare(`SELECT e.* FROM learning_evidence e WHERE ${clauses.join(" AND ")} ORDER BY e.occurred_at DESC, e.evidence_id DESC LIMIT ?`)
        .all(...params, limit) as unknown as EvidenceRow[]
    );
    return {
      ok: true,
      studentId: actor.studentId,
      institutionId: actor.institutionId,
      evidence: rows.map(rowToEvidence),
    };
  }

  // ------------------------------------------------------- recommendations

  private structureView(actor: EvidenceActor, packageId: string): PackageStructureView | null {
    const applied = this.appliedPackageDoc(actor, packageId);
    if (!applied) return null;
    const doc = applied.doc;
    const lessons = new Map<string, any>();
    const objectives = new Map<string, string>();
    const courseLessonOrder = new Map<string, string[]>();
    for (const obj of doc.objectives || []) objectives.set(obj.id, obj.title ?? obj.id);
    for (const course of doc.courses || []) {
      const order: string[] = [];
      for (const module of course.modules || []) {
        for (const chapter of module.chapters || []) {
          for (const lessonId of chapter.lessonIds || []) {
            const lesson = (doc.lessons || []).find((l: any) => l.id === lessonId);
            if (!lesson) continue;
            lessons.set(lesson.id, {
              id: lesson.id, courseId: lesson.courseId, title: lesson.title ?? lesson.id,
              learningObjectives: Array.isArray(lesson.learningObjectives) ? lesson.learningObjectives : [],
              prerequisiteLessonRefs: Array.isArray(lesson.prerequisiteLessonRefs) ? lesson.prerequisiteLessonRefs : [],
            });
            order.push(lesson.id);
          }
        }
      }
      courseLessonOrder.set(course.id, order);
    }
    const assessments = ((doc.extensions?.assessments) || []).map((a: any) => ({ id: a.id, title: a.title }));
    return { packageId, revision: applied.revision, lessons, objectives, courseLessonOrder, assessments };
  }

  private buildSignals(actor: EvidenceActor, packageId: string, structure: PackageStructureView | null): RecommendationSignals {
    return this.db.withTransaction((db) => {
      const evidenceRows = db.prepare(`SELECT e.evidence_id, e.lesson_id, e.activity_type, e.result, e.occurred_at, o.objective_id
n        FROM learning_evidence e
        LEFT JOIN learning_evidence_objectives o ON o.evidence_id = e.evidence_id AND o.institution_id = e.institution_id AND o.student_id = e.student_id
        WHERE e.institution_id = ? AND e.student_id = ? AND e.package_id = ?
        ORDER BY e.occurred_at, e.evidence_id`).all(actor.institutionId, actor.studentId, packageId) as any[];

      const opened = new Set<string>();
      const completed = new Set<string>();
      const incorrectByObjective = new Map<string, number>();
      const recentIncorrectEvidence = new Map<string, string[]>();
      const teacherFeedback: Array<{ evidenceId: string; objectiveRefs: string[]; occurredAt: string }> = [];
      const nowMs = Date.now();
      const recentWindow = 7 * 24 * 60 * 60 * 1000;

      for (const row of evidenceRows) {
        if (row.lesson_id && row.activity_type === 'lesson_opened') opened.add(row.lesson_id);
        if (row.lesson_id && row.activity_type === 'lesson_completed') completed.add(row.lesson_id);
        if (row.activity_type === 'question_answered' && row.result === 'incorrect' && row.objective_id) {
          incorrectByObjective.set(row.objective_id, (incorrectByObjective.get(row.objective_id) ?? 0) + 1);
          const t = Date.parse(row.occurred_at);
          if (Number.isFinite(t) && nowMs - t <= recentWindow) {
            const list = recentIncorrectEvidence.get(row.objective_id) ?? [];
            list.push(row.evidence_id);
            recentIncorrectEvidence.set(row.objective_id, list);
          }
        }
        if (row.activity_type === 'teacher_feedback_received') {
          teacherFeedback.push({ evidenceId: row.evidence_id, objectiveRefs: row.objective_id ? [row.objective_id] : [], occurredAt: row.occurred_at });
        }
      }
      const openedNotCompleted = new Set([...opened].filter((id) => !completed.has(id)));

      const persistedRows = db.prepare("SELECT type, target_kind, target_id, status, updated_at FROM learning_study_recommendations WHERE institution_id = ? AND student_id = ? AND package_id = ?")
        .all(actor.institutionId, actor.studentId, packageId) as any[];
      const persisted = new Map(persistedRows.map((r) => [recKey(r.type, r.target_kind, r.target_id), { status: r.status, updatedAt: r.updated_at }]));

      return { openedNotCompletedLessons: openedNotCompleted, incorrectByObjective, recentIncorrectEvidence, teacherFeedback, persisted };
    });
  }

  /** Compute + persist the recommendation queue for one package; returns active recs. */
  private syncRecommendations(actor: EvidenceActor, packageId: string): any[] {
    const structure = this.structureView(actor, packageId);
    if (!structure) return [];
    const signals = this.buildSignals(actor, packageId, structure);
    const masteryRows = this.db.withTransaction((db) =>
      db.prepare("SELECT * FROM learning_objective_mastery WHERE institution_id = ? AND student_id = ? AND package_id = ? AND archived = 0")
        .all(actor.institutionId, actor.studentId, packageId) as any[]
    );
    const mastery: MasterySnapshot[] = masteryRows.map((r) => ({
      objectiveId: r.objective_id, state: r.state, score: r.score, confidence: r.confidence,
      evidenceCount: r.evidence_count, supportingEvidenceIds: parseJson(r.supporting_ids_json, []),
      lastActivityAt: r.last_activity_at, reasonCodes: parseJson(r.reason_codes_json, []), packageRevision: r.package_revision,
    }));
    const candidates = computeRecommendations(mastery, structure, signals, Date.now());

    return this.db.withTransaction((db) => {
      const now = Date.now();
      const upsert = db.prepare(`INSERT INTO learning_study_recommendations (
        recommendation_id, institution_id, student_id, package_id, package_revision, type,
        target_kind, target_id, priority, reason_codes_json, evidence_refs_json, status, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,'active',?,?)
      ON CONFLICT(institution_id, student_id, package_id, type, target_kind, target_id) DO UPDATE SET
        package_revision=excluded.package_revision, priority=excluded.priority,
        reason_codes_json=excluded.reason_codes_json, evidence_refs_json=excluded.evidence_refs_json,
        status=CASE WHEN learning_study_recommendations.status IN ('dismissed','completed') THEN learning_study_recommendations.status ELSE 'active' END,
        updated_at=excluded.updated_at`);
      const seen = new Set<string>();
      for (const c of candidates) {
        const key = recKey(c.type, c.targetKind, c.targetId);
        seen.add(key);
        upsert.run(
          id("lrec"), actor.institutionId, actor.studentId, packageId, structure.revision,
          c.type, c.targetKind, c.targetId, c.priority,
          JSON.stringify(c.reasonCodes), JSON.stringify(c.evidenceRefs), now, now,
        );
      }
      // Recommendations whose target vanished from the current revision → stale.
      const existing = db.prepare("SELECT recommendation_id, type, target_kind, target_id, status FROM learning_study_recommendations WHERE institution_id = ? AND student_id = ? AND package_id = ? AND status = 'active'")
        .all(actor.institutionId, actor.studentId, packageId) as any[];
      const stale = db.prepare("UPDATE learning_study_recommendations SET status = 'stale', updated_at = ? WHERE recommendation_id = ?");
      for (const row of existing) {
        const key = recKey(row.type, row.target_kind, row.target_id);
        if (seen.has(key)) continue;
        // Target may simply no longer qualify — check structural existence for lesson/objective targets.
        const targetExists = row.target_kind === 'lesson'
          ? structure.lessons.has(row.target_id)
          : row.target_kind === 'objective'
            ? structure.objectives.has(row.target_id)
            : row.target_kind === 'assessment'
              ? structure.assessments.some((a) => a.id === row.target_id)
              : true; // feedback targets are evidence ids — kept until acted on
        if (!targetExists) stale.run(now, row.recommendation_id);
      }
      const active = db.prepare(`SELECT * FROM learning_study_recommendations WHERE institution_id = ? AND student_id = ? AND package_id = ? AND status = 'active' ORDER BY priority DESC, type, target_id`)
        .all(actor.institutionId, actor.studentId, packageId) as any[];
      return active.map((r) => ({
        recommendationId: r.recommendation_id,
        packageId: r.package_id,
        packageRevision: r.package_revision,
        type: r.type,
        targetKind: r.target_kind,
        targetId: r.target_id,
        priority: r.priority,
        reasonCodes: parseJson(r.reason_codes_json, []),
        evidenceRefs: parseJson(r.evidence_refs_json, []),
        status: r.status,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));
    });
  }

  recommendations(actor: EvidenceActor): any {
    // Sync recommendations for every applied package the student is enrolled in.
    const packages = this.db.withTransaction((db) =>
      db.prepare(`SELECT DISTINCT e.package_id FROM educational_package_student_enrollments e
        JOIN educational_packages p ON p.package_id = e.package_id AND p.institution_id = e.institution_id
        WHERE e.institution_id = ? AND e.student_id = ? AND p.current_revision IS NOT NULL
        ORDER BY e.package_id`).all(actor.institutionId, actor.studentId) as any[]
    );
    const all: any[] = [];
    for (const row of packages) all.push(...this.syncRecommendations(actor, row.package_id));
    all.sort((a, b) => b.priority - a.priority || a.type.localeCompare(b.type) || a.targetId.localeCompare(b.targetId));
    return { ok: true, studentId: actor.studentId, institutionId: actor.institutionId, recommendations: all.slice(0, 50) };
  }

  private setRecommendationStatus(actor: EvidenceActor, recommendationId: string, status: 'dismissed' | 'completed', detail?: string): any {
    return this.db.withTransaction((db) => {
      const row = db.prepare("SELECT * FROM learning_study_recommendations WHERE recommendation_id = ? AND institution_id = ? AND student_id = ?")
        .get(recommendationId, actor.institutionId, actor.studentId) as any;
      if (!row) throw new PackageServiceError("RECOMMENDATION_NOT_FOUND", 404, "Recommendation not found.");
      db.prepare("UPDATE learning_study_recommendations SET status = ?, updated_at = ? WHERE recommendation_id = ?")
        .run(status, Date.now(), recommendationId);
      db.prepare("INSERT INTO learning_recommendation_events (id, institution_id, student_id, recommendation_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(id("lrev"), actor.institutionId, actor.studentId, recommendationId, status, detail ? detail.slice(0, 200) : null, Date.now());
      this.audit(db, actor, `recommendation_${status}`, recommendationId);
      return { ok: true, recommendationId, status };
    });
  }

  dismissRecommendation(actor: EvidenceActor, recommendationId: string): any {
    return this.setRecommendationStatus(actor, recommendationId, 'dismissed');
  }

  completeRecommendation(actor: EvidenceActor, recommendationId: string): any {
    return this.setRecommendationStatus(actor, recommendationId, 'completed');
  }
}

export const learningEvidenceService = new LearningEvidenceService();
