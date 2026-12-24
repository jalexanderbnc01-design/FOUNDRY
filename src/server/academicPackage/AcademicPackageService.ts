import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { sharedDatabase } from "../database/SharedDatabase";
import { validatePackageDocument, type PackageValidationReport } from "../../../vendor/foundry-notebook/src/lib/packageContractV2.ts";

export type PackageLifecycleState = "previewed" | "awaiting_approval" | "approved" | "rejected" | "applying" | "applied" | "failed" | "rolled_back";
export type PackageActor = { actorId: string; institutionId: string; role: "teacher" | "institution_admin"; caller: string };

export class PackageServiceError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); }
}

const MAX_REQUEST_BYTES = 5 * 1024 * 1024;
const PREVIEW_TTL_MS = 30 * 60 * 1000;

function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`;
}

export function canonicalizePackage(input: unknown): { json: string; sha256: string } {
  const json = stable(input);
  const bytes = Buffer.byteLength(json, "utf8");
  if (bytes > MAX_REQUEST_BYTES) throw new PackageServiceError("PKG_PACKAGE_TOO_LARGE", 422, "Package exceeds the request size limit.");
  return { json, sha256: crypto.createHash("sha256").update(json, "utf8").digest("hex") };
}

function safeSummary(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

function id(prefix: string): string { return `${prefix}_${crypto.randomUUID()}`; }

type EntityRecord = { key: string; category: string; id: string; json: string };
function entityRecords(pkg: any): EntityRecord[] {
  const out: EntityRecord[] = [];
  const add = (category: string, items: any[] | undefined) => (items || []).forEach((item) => {
    if (item && typeof item.id === "string") out.push({ key: `${category}:${item.id}`, category, id: item.id, json: stable(item) });
  });
  add("course", pkg.courses);
  add("module", (pkg.courses || []).flatMap((c: any) => c?.modules || []));
  add("chapter", (pkg.courses || []).flatMap((c: any) => (c?.modules || []).flatMap((m: any) => m?.chapters || [])));
  add("lesson", pkg.lessons);
  add("objective", pkg.objectives);
  add("component", pkg.components);
  add("resource", pkg.resources);
  for (const lesson of pkg.lessons || []) for (const prerequisite of lesson.prerequisiteLessonRefs || []) {
    out.push({ key: `prerequisite:${lesson.id}->${prerequisite}`, category: "prerequisite", id: `${lesson.id}->${prerequisite}`, json: stable({ lessonId: lesson.id, prerequisiteLessonId: prerequisite }) });
  }
  for (const key of Object.keys(pkg.extensions || {}).sort()) add(`extension:${key}`, pkg.extensions[key]);
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

export function differenceReport(previous: any | null, next: any): any {
  const before = new Map(entityRecords(previous || {}).map((e) => [e.key, e.json]));
  const after = new Map(entityRecords(next).map((e) => [e.key, e.json]));
  const report = { added: [] as any[], changed: [] as any[], removed: [] as any[], unchanged: [] as any[], conflicting: [] as any[], unsupported: [] as any[] };
  for (const [key, json] of after) {
    if (!before.has(key)) report.added.push({ key });
    else if (before.get(key) === json) report.unchanged.push({ key });
    else report.changed.push({ key });
  }
  for (const key of before.keys()) if (!after.has(key)) report.removed.push({ key });
  for (const list of Object.values(report)) list.sort((a: any, b: any) => a.key.localeCompare(b.key));
  return report;
}

function parseJson(value: unknown, fallback: any = null): any {
  try { return typeof value === "string" ? JSON.parse(value) : value ?? fallback; } catch { return fallback; }
}

function operationView(row: any): any {
  return {
    operationId: row.id, packageId: row.package_id, revision: row.revision, state: row.state,
    hash: row.canonical_sha256, source: row.source, createdAt: row.created_at, expiresAt: row.expires_at,
    validation: parseJson(row.validation_report_json, {}), diff: parseJson(row.diff_report_json, {}),
    approval: row.approval_id ? { approvalId: row.approval_id, approvedAt: row.approved_at } : null,
    failure: row.failure_code ? { code: row.failure_code, reason: row.failure_reason } : null,
  };
}

function requireRow<T>(row: T | undefined, code: string, status: number, message: string): T {
  if (!row) throw new PackageServiceError(code, status, message);
  return row;
}

export class AcademicPackageService {
  constructor(private readonly db = sharedDatabase) {}

  private now(): number { return Date.now(); }
  private getOperation(operationId: string, actor: PackageActor): any {
    const row = this.db.withTransaction((db) => db.prepare("SELECT * FROM educational_package_import_operations WHERE id = ? AND institution_id = ?").get(operationId, actor.institutionId) as any);
    return requireRow(row, "PACKAGE_OPERATION_NOT_FOUND", 404, "Import operation was not found.");
  }
  private getCurrent(actor: PackageActor, packageId: string): any | null {
    return this.db.withTransaction((db) => db.prepare("SELECT * FROM educational_packages WHERE institution_id = ? AND package_id = ?").get(actor.institutionId, packageId) as any || null);
  }
  private getRevision(actor: PackageActor, packageId: string, revision: number): any | null {
    return this.db.withTransaction((db) => db.prepare("SELECT * FROM educational_package_revisions WHERE institution_id = ? AND package_id = ? AND revision = ?").get(actor.institutionId, packageId, revision) as any || null);
  }
  private audit(db: DatabaseSync, actor: PackageActor, operationId: string | null, pkg: string, revision: number, hash: string, eventType: string, result: string, reason?: string): void {
    db.prepare(`INSERT INTO educational_package_audit_events (id, operation_id, institution_id, package_id, revision, canonical_sha256, actor_id, event_type, result, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id("audit"), operationId, actor.institutionId, pkg, revision, hash, actor.actorId, eventType, result, reason ? safeSummary(reason) : null, this.now());
  }
  private failAt(stage?: string, expected?: string): void { if (stage && stage === expected) throw new Error(`INJECTED_FAILURE:${stage}`); }

  preview(input: unknown, actor: PackageActor, source = "cli"): any {
    const report = validatePackageDocument(input);
    if (report.contract !== "v2" || !report.ok) {
      throw new PackageServiceError("PACKAGE_VALIDATION_FAILED", 422, "Only a valid schema v2 package can be imported.");
    }
    const canonical = canonicalizePackage(input);
    const packageId = String((input as any).packageId);
    const revision = Number((input as any).revision);
    const current = this.getCurrent(actor, packageId);
    const currentRevision = current?.current_revision ? this.getRevision(actor, packageId, current.current_revision) : null;
    if (currentRevision && revision < Number(currentRevision.revision)) throw new PackageServiceError("PACKAGE_REVISION_CONFLICT", 409, "Lower revisions require explicit rollback.");
    const existing = this.db.withTransaction((db) => db.prepare("SELECT * FROM educational_package_import_operations WHERE institution_id = ? AND package_id = ? AND revision = ? AND canonical_sha256 = ?").get(actor.institutionId, packageId, revision, canonical.sha256) as any);
    if (existing) return { ...operationView(existing), idempotent: true };
    const conflicting = this.db.withTransaction((db) => db.prepare("SELECT id FROM educational_package_import_operations WHERE institution_id = ? AND package_id = ? AND revision = ? AND canonical_sha256 <> ? UNION SELECT package_id FROM educational_package_revisions WHERE institution_id = ? AND package_id = ? AND revision = ? AND canonical_sha256 <> ?").get(actor.institutionId, packageId, revision, canonical.sha256, actor.institutionId, packageId, revision, canonical.sha256) as any);
    if (conflicting) throw new PackageServiceError("PACKAGE_HASH_CONFLICT", 409, "The package revision already exists with a different hash.");
    const operationId = id("import");
    const now = this.now();
    const diff = differenceReport(currentRevision ? parseJson(currentRevision.canonical_json) : null, input);
    this.db.withTransaction((db) => {
      db.prepare(`INSERT INTO educational_packages (institution_id, package_id, current_revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(institution_id, package_id) DO UPDATE SET updated_at = excluded.updated_at`).run(actor.institutionId, packageId, current?.current_revision ?? null, now, now);
      db.prepare(`INSERT INTO educational_package_import_operations (id, institution_id, package_id, revision, canonical_json, canonical_sha256, source, state, validation_report_json, diff_report_json, actor_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'awaiting_approval', ?, ?, ?, ?, ?)`).run(operationId, actor.institutionId, packageId, revision, canonical.json, canonical.sha256, source, stable(report), stable(diff), actor.actorId, now, now + PREVIEW_TTL_MS);
      this.audit(db, actor, operationId, packageId, revision, canonical.sha256, "preview_created", "success");
    });
    return { operationId, packageId, revision, state: "awaiting_approval", hash: canonical.sha256, source, createdAt: now, expiresAt: now + PREVIEW_TTL_MS, validation: report, diff };
  }

  status(operationId: string, actor: PackageActor): any { return operationView(this.getOperation(operationId, actor)); }

  approve(operationId: string, actor: PackageActor, body: any = {}): any {
    const row = this.getOperation(operationId, actor);
    if (!["previewed", "awaiting_approval"].includes(row.state)) throw new PackageServiceError("PACKAGE_STATE_CONFLICT", 409, "Only an unapproved preview can be approved.");
    if (row.expires_at < this.now()) throw new PackageServiceError("PACKAGE_PREVIEW_EXPIRED", 409, "The import preview has expired.");
    if (body.packageId !== row.package_id || Number(body.revision) !== Number(row.revision) || body.hash !== row.canonical_sha256) throw new PackageServiceError("PACKAGE_BINDING_MISMATCH", 409, "Approval must bind to the exact preview package, revision, and hash.");
    const approvalId = id("approval");
    const now = this.now();
    this.db.withTransaction((db) => {
      db.prepare(`INSERT INTO educational_package_approvals (id, operation_id, institution_id, package_id, revision, canonical_sha256, actor_id, approved_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(approvalId, operationId, actor.institutionId, row.package_id, row.revision, row.canonical_sha256, actor.actorId, now, typeof body.note === "string" ? body.note.slice(0, 500) : null);
      db.prepare(`UPDATE educational_package_import_operations SET state = 'approved', approval_id = ?, approved_at = ?, approved_by = ?, approval_note = ? WHERE id = ? AND state IN ('previewed','awaiting_approval')`).run(approvalId, now, actor.actorId, typeof body.note === "string" ? body.note.slice(0, 500) : null, operationId);
      this.audit(db, actor, operationId, row.package_id, row.revision, row.canonical_sha256, "approval_granted", "success");
    });
    return { ...this.status(operationId, actor), approvalId };
  }

  reject(operationId: string, actor: PackageActor, reason = "Rejected by authorized actor"): any {
    const row = this.getOperation(operationId, actor);
    if (["applied", "failed"].includes(row.state)) throw new PackageServiceError("PACKAGE_STATE_CONFLICT", 409, "This operation can no longer be rejected.");
    this.db.withTransaction((db) => {
      db.prepare("UPDATE educational_package_import_operations SET state = 'rejected', failure_code = 'PACKAGE_REJECTED', failure_reason = ? WHERE id = ?").run(safeSummary(reason), operationId);
      this.audit(db, actor, operationId, row.package_id, row.revision, row.canonical_sha256, "approval_rejected", "success", reason);
    });
    return this.status(operationId, actor);
  }

  apply(operationId: string, actor: PackageActor, failureStage?: string): any {
    const row = this.getOperation(operationId, actor);
    if (row.state === "applied") return { ...this.status(operationId, actor), idempotent: true };
    if (row.state !== "approved") throw new PackageServiceError("PACKAGE_STATE_CONFLICT", 409, "Only an approved operation can be applied.");
    const current = this.getCurrent(actor, row.package_id);
    if (current?.current_revision && Number(row.revision) < Number(current.current_revision)) throw new PackageServiceError("PACKAGE_REVISION_CONFLICT", 409, "A lower revision cannot replace the current revision.");
    const pkg = parseJson(row.canonical_json);
    try {
      this.db.withTransaction((db) => {
        const gate = db.prepare("UPDATE educational_package_import_operations SET state = 'applying' WHERE id = ? AND state = 'approved'").run(operationId) as any;
        if (Number(gate?.changes || 0) !== 1) throw new Error("PACKAGE_APPLY_CONCURRENT_CONFLICT");
        this.audit(db, actor, operationId, row.package_id, row.revision, row.canonical_sha256, "apply_started", "success");
        this.failAt(failureStage, "revision_insertion");
        db.prepare(`INSERT INTO educational_package_revisions (institution_id, package_id, revision, schema_version, canonical_json, canonical_sha256, source, status, created_at, acting_user, approval_id) VALUES (?, ?, ?, ?, ?, ?, ?, 'applied', ?, ?, ?)`).run(actor.institutionId, row.package_id, row.revision, pkg.schemaVersion, row.canonical_json, row.canonical_sha256, row.source, this.now(), actor.actorId, row.approval_id);
        this.failAt(failureStage, "module_insertion");
        this.insertEntities(db, actor, row, pkg, failureStage);
        this.failAt(failureStage, "course_mapping");
        for (const course of pkg.courses || []) db.prepare("INSERT INTO educational_package_course_mappings VALUES (?, ?, ?, ?, ?)").run(actor.institutionId, row.package_id, row.revision, course.id, course.id);
        this.failAt(failureStage, "current_revision_update");
        db.prepare(`INSERT INTO educational_packages (institution_id, package_id, current_revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(institution_id, package_id) DO UPDATE SET current_revision = excluded.current_revision, updated_at = excluded.updated_at`).run(actor.institutionId, row.package_id, row.revision, this.now(), this.now());
        this.failAt(failureStage, "audit_write");
        this.audit(db, actor, operationId, row.package_id, row.revision, row.canonical_sha256, "apply_completed", "success");
        db.prepare("UPDATE educational_package_import_operations SET state = 'applied', applied_at = ? WHERE id = ?").run(this.now(), operationId);
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Apply failed";
      const latest = this.getOperation(operationId, actor);
      if (latest.state === "applied") return { ...this.status(operationId, actor), idempotent: true };
      this.db.withTransaction((db) => db.prepare("UPDATE educational_package_import_operations SET state = 'failed', failure_code = 'PACKAGE_APPLY_FAILED', failure_reason = ? WHERE id = ?").run(safeSummary(reason), operationId));
      this.db.withTransaction((db) => this.audit(db, actor, operationId, row.package_id, row.revision, row.canonical_sha256, "apply_failed", "failure", reason));
      throw new PackageServiceError("PACKAGE_APPLY_FAILED", 500, "Package application failed and was rolled back.");
    }
    return this.status(operationId, actor);
  }

  private insertEntities(db: DatabaseSync, actor: PackageActor, row: any, pkg: any, failureStage?: string): void {
    const args = [actor.institutionId, row.package_id, row.revision];
    for (const course of pkg.courses || []) db.prepare("INSERT INTO educational_package_courses VALUES (?, ?, ?, ?, ?, ?)").run(...args, course.id, String(course.title || ""), stable(course));
    this.failAt(failureStage, "course_insertion");
    for (const course of pkg.courses || []) for (const module of course.modules || []) db.prepare("INSERT INTO educational_package_modules VALUES (?, ?, ?, ?, ?, ?, ?)").run(...args, module.id, course.id, String(module.title || ""), stable(module));
    this.failAt(failureStage, "module_insertion");
    for (const course of pkg.courses || []) for (const module of course.modules || []) for (const chapter of module.chapters || []) db.prepare("INSERT INTO educational_package_chapters VALUES (?, ?, ?, ?, ?, ?, ?)").run(...args, chapter.id, module.id, String(chapter.title || ""), stable(chapter));
    this.failAt(failureStage, "chapter_insertion");
    for (const lesson of pkg.lessons || []) db.prepare("INSERT INTO educational_package_lessons VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(...args, lesson.id, lesson.courseId, lesson.moduleId, lesson.chapterId, String(lesson.title || ""), stable(lesson));
    this.failAt(failureStage, "lesson_insertion");
    for (const [table, list] of [["educational_package_objectives", pkg.objectives], ["educational_package_components", pkg.components], ["educational_package_resources", pkg.resources]] as const) for (const entity of list || []) db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?, ?, ?)`).run(...args, entity.id, String(entity.title || ""), stable(entity));
    this.failAt(failureStage, "objective_insertion");
    this.failAt(failureStage, "component_insertion");
    this.failAt(failureStage, "resource_insertion");
    for (const lesson of pkg.lessons || []) for (const prerequisite of lesson.prerequisiteLessonRefs || []) db.prepare("INSERT INTO educational_package_prerequisites VALUES (?, ?, ?, ?, ?)").run(...args, lesson.id, prerequisite);
    this.failAt(failureStage, "prerequisite_insertion");
  }

  query(packageId: string, actor: PackageActor): any {
    const current = this.getCurrent(actor, packageId);
    if (!current) throw new PackageServiceError("PACKAGE_NOT_FOUND", 404, "Package was not found.");
    const revision = current.current_revision ? this.getRevision(actor, packageId, current.current_revision) : null;
    const history = this.db.withTransaction((db) => db.prepare("SELECT revision, schema_version, canonical_sha256, source, status, created_at, application_at FROM educational_package_revisions WHERE institution_id = ? AND package_id = ? ORDER BY revision ASC").all(actor.institutionId, packageId));
    const operation = this.db.withTransaction((db) => db.prepare("SELECT * FROM educational_package_import_operations WHERE institution_id = ? AND package_id = ? ORDER BY created_at DESC LIMIT 1").get(actor.institutionId, packageId) as any || null);
    return { packageId, currentRevision: current.current_revision, history, validation: operation ? parseJson(operation.validation_report_json) : null, approval: operation?.approval_id ? { approvalId: operation.approval_id, approvedAt: operation.approved_at } : null, importOperation: operation ? operationView(operation) : null, package: revision ? parseJson(revision.canonical_json) : null };
  }

  export(packageId: string, revision: number | undefined, actor: PackageActor): any {
    const current = this.getCurrent(actor, packageId);
    if (!current) throw new PackageServiceError("PACKAGE_NOT_FOUND", 404, "Package was not found.");
    const target = this.getRevision(actor, packageId, revision || Number(current.current_revision));
    if (!target) throw new PackageServiceError("PACKAGE_REVISION_NOT_FOUND", 404, "Package revision was not found.");
    const document = parseJson(target.canonical_json);
    const check = validatePackageDocument(document);
    const canonical = canonicalizePackage(document);
    if (!check.ok || check.contract !== "v2" || canonical.sha256 !== target.canonical_sha256) throw new PackageServiceError("PACKAGE_EXPORT_INTEGRITY", 500, "Stored package failed export integrity verification.");
    this.db.withTransaction((db) => this.audit(db, actor, null, packageId, target.revision, target.canonical_sha256, "export_performed", "success"));
    return document;
  }

  rollback(packageId: string, targetRevision: number, expectedCurrentRevision: number, actor: PackageActor, reason: string, failureStage?: string): any {
    if (!reason || reason.trim().length < 3) throw new PackageServiceError("PACKAGE_ROLLBACK_REASON_REQUIRED", 400, "Rollback reason is required.");
    const current = this.getCurrent(actor, packageId);
    if (!current) throw new PackageServiceError("PACKAGE_NOT_FOUND", 404, "Package was not found.");
    if (Number(current.current_revision) !== Number(expectedCurrentRevision)) throw new PackageServiceError("PACKAGE_STALE_CURRENT_REVISION", 409, "Current revision changed; retry with the current revision.");
    const target = this.getRevision(actor, packageId, targetRevision);
    if (!target) throw new PackageServiceError("PACKAGE_REVISION_NOT_FOUND", 404, "Rollback target was not found.");
    const operationId = id("rollback");
    try {
      this.db.withTransaction((db) => {
        db.prepare("UPDATE educational_packages SET current_revision = ?, updated_at = ? WHERE institution_id = ? AND package_id = ? AND current_revision = ?").run(targetRevision, this.now(), actor.institutionId, packageId, expectedCurrentRevision);
        this.failAt(failureStage, "rollback_current_revision_update");
        this.audit(db, actor, operationId, packageId, targetRevision, target.canonical_sha256, "rollback_performed", "success", reason);
        this.failAt(failureStage, "rollback_audit_write");
      });
    } catch (error) {
      this.db.withTransaction((db) => this.audit(db, actor, operationId, packageId, targetRevision, target.canonical_sha256, "rollback_failed", "failure", error instanceof Error ? error.message : "Rollback failed"));
      throw new PackageServiceError("PACKAGE_ROLLBACK_FAILED", 500, "Rollback failed and the current revision was preserved.");
    }
    return { operationId, packageId, currentRevision: targetRevision };
  }
}

export const academicPackageService = new AcademicPackageService();

