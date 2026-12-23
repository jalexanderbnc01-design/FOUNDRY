import crypto from "node:crypto";
import { sharedDatabase } from "../database/SharedDatabase";
import { PackageServiceError } from "../academicPackage/AcademicPackageService";
import { ARTIFACT_TYPES, ARTIFACT_VISIBILITIES, assertBinding, hashContent, validateContent, type ArtifactActor, type ArtifactType, type ArtifactVisibility, type RevisionBinding } from "./ContentArtifactContract";
import { getEngineAdapter, type ArtifactExportProvider, generateDeterministicArtifact } from "./ContentArtifactAdapters";

type DraftBody = { artifactId?: string; artifactType: ArtifactType; visibility: ArtifactVisibility; ownerStudentId?: string; courseId?: string; title: string; content: unknown; settings?: unknown; canonicalRecordType?: string; canonicalRecordId?: string; sourceTransferIds?: string[] };
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
/** Engines a student authors as private drafts in the Student Hub. */
export const STUDENT_DRAFT_TYPES: readonly ArtifactType[] = ["practice_activity", "resource_collection"];
const fail = (code: string, status: number, message: string): never => { throw new PackageServiceError(code, status, message); };

export class ContentArtifactService {
  constructor(private readonly database = sharedDatabase) {}
  private now() { return Date.now(); }
  private access(row: any, actor: ArtifactActor, write = false) {
    if (!row || row.institution_id !== actor.institutionId) fail("ARTIFACT_NOT_FOUND", 404, "Artifact was not found.");
    if (row.visibility === "student_private" && row.owner_student_id !== actor.studentId) fail(write ? "ARTIFACT_WRITE_FORBIDDEN" : "ARTIFACT_NOT_FOUND", write ? 403 : 404, "Private artifact access is restricted to its student owner.");
    if (row.visibility === "course_shared" && actor.role === "student" && (!row.course_id || !(actor.courseIds || []).includes(row.course_id))) fail("ARTIFACT_COURSE_FORBIDDEN", 403, "Course enrollment is required.");
    if (write && actor.role === "student" && row.owner_student_id !== actor.studentId) fail("ARTIFACT_WRITE_FORBIDDEN", 403, "Only the owner may edit this artifact.");
  }
  private current(db: any, artifactId: string, actor: ArtifactActor, write = false): any {
    const row = db.prepare("SELECT * FROM content_artifacts WHERE artifact_id = ?").get(artifactId) as any;
    this.access(row, actor, write); return row;
  }
  private validateBody(body: DraftBody, actor: ArtifactActor) {
    if (!ARTIFACT_TYPES.includes(body.artifactType) || !ARTIFACT_VISIBILITIES.includes(body.visibility) || typeof body.title !== "string" || !body.title.trim()) fail("ARTIFACT_INPUT_INVALID", 422, "Artifact type, visibility, and title are required.");
    validateContent(body.content); validateContent(body.settings || {});
    if (actor.role === "student" && body.visibility !== "student_private") fail("ARTIFACT_VISIBILITY_FORBIDDEN", 403, "Students may create private artifacts only.");
    if (body.visibility === "student_private" && body.ownerStudentId !== actor.studentId) fail("ARTIFACT_OWNER_REQUIRED", 403, "Private artifacts must be owned by the acting student.");
  }
  private revalidateSources(db: any, actor: ArtifactActor, sourceTransferIds: string[] = []) {
    for (const transferId of sourceTransferIds) {
      const row = db.prepare(`SELECT t.*, r.owner_institution_id, r.owner_actor_id, r.status AS edge_status FROM connected_data_transfers t JOIN canvas_relationships r ON r.id=t.connection_id WHERE t.transfer_id=? AND t.institution_id=? AND t.actor_id=? AND t.stale=0 AND t.processing_status='received' AND t.expires_at>?`).get(transferId, actor.institutionId, actor.actorId, this.now()) as any;
      if (!row || row.edge_status !== "approved" || row.owner_institution_id !== actor.institutionId || row.owner_actor_id !== actor.actorId) fail("ARTIFACT_SOURCE_REVOKED", 409, "A connected source is expired, stale, or no longer authorized.");
    }
  }
  private revalidateArtifactSources(db: any, artifactId: string, revision: number, actor: ArtifactActor) {
    const rows = db.prepare("SELECT transfer_id FROM content_artifact_sources WHERE artifact_id=? AND revision=?").all(artifactId, revision) as any[];
    this.revalidateSources(db, actor, rows.map((row) => String(row.transfer_id)));
  }
  create(body: DraftBody, actor: ArtifactActor) {
    this.validateBody(body, actor); const artifactId = body.artifactId || id("artifact"); const now = this.now(); const contentHash = hashContent(body.content);
    return this.database.withTransaction((db): any => {
      // Student drafts: an identical draft (same owner, type, title and content) is returned instead of inserted.
      // The check and insert share one transaction, so a double submit cannot create two copies.
      if (actor.role === "student") {
        const existing = db.prepare("SELECT artifact_id FROM content_artifacts WHERE institution_id=? AND owner_student_id=? AND artifact_type=? AND visibility='student_private' AND lower(trim(title))=lower(trim(?)) AND content_hash=? ORDER BY created_at ASC LIMIT 1").get(actor.institutionId, body.ownerStudentId ?? null, body.artifactType, body.title, contentHash) as any;
        if (existing) return { ...this.hydrate(db, String(existing.artifact_id), actor), duplicate: true };
      }
      this.revalidateSources(db, actor, body.sourceTransferIds);
      db.prepare(`INSERT INTO content_artifacts (artifact_id,institution_id,owner_actor_id,owner_student_id,artifact_type,visibility,course_id,title,canonical_record_type,canonical_record_id,revision,content_hash,publication_state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(artifactId, actor.institutionId, actor.actorId, body.ownerStudentId || null, body.artifactType, body.visibility, body.courseId || null, body.title.trim(), body.canonicalRecordType || null, body.canonicalRecordId || null, 1, contentHash, "draft", now, now);
      db.prepare("INSERT INTO content_artifact_revisions VALUES (?,?,?,?,?,?,?,?)").run(artifactId, 1, contentHash, JSON.stringify(body.content), JSON.stringify(body.settings || {}), JSON.stringify({ sourceTransferIds: body.sourceTransferIds || [] }), actor.actorId, now);
      for (const transferId of body.sourceTransferIds || []) { const source = db.prepare("SELECT payload_hash FROM connected_data_transfers WHERE transfer_id=?").get(transferId) as any; db.prepare("INSERT INTO content_artifact_sources VALUES (?,?,?,?,?)").run(artifactId, 1, transferId, source.payload_hash, now); }
      db.prepare("INSERT INTO content_artifact_audit VALUES (?,?,?,?,?,?,?)").run(id("audit"), artifactId, 1, "created", actor.actorId, "{}", now);
      return this.hydrate(db, artifactId, actor);
    });
  }
  createFromEngine(artifactType: ArtifactType, record: any, actor: ArtifactActor, options: { visibility: ArtifactVisibility; title?: string; ownerStudentId?: string; courseId?: string; sourceTransferIds?: string[] } ) {
    const adapter = getEngineAdapter(artifactType); const serialized = adapter.serialize(record);
    return this.create({ artifactType, visibility: options.visibility, ownerStudentId: options.ownerStudentId, courseId: options.courseId, title: options.title || textTitle(record, artifactType), content: serialized.content, canonicalRecordType: adapter.canonicalRecordType, canonicalRecordId: serialized.canonicalRecordId, sourceTransferIds: options.sourceTransferIds }, actor);
  }
  createDeterministicDraft(artifactType: ArtifactType, input: any, actor: ArtifactActor, options: { visibility: ArtifactVisibility; title?: string; ownerStudentId?: string; courseId?: string; sourceTransferIds?: string[] }) {
    const adapter = getEngineAdapter(artifactType);
    return this.create({ artifactType, visibility: options.visibility, ownerStudentId: options.ownerStudentId, courseId: options.courseId, title: options.title || `${adapter.canonicalRecordType} draft`, content: generateDeterministicArtifact(artifactType, input), canonicalRecordType: adapter.canonicalRecordType, sourceTransferIds: options.sourceTransferIds }, actor);
  }
  private hydrate(db: any, artifactId: string, actor: ArtifactActor) { const row = this.current(db, artifactId, actor); const revision = db.prepare("SELECT * FROM content_artifact_revisions WHERE artifact_id=? AND revision=?").get(artifactId, row.revision) as any; return { ...row, structuredContent: JSON.parse(revision.content_json), settings: JSON.parse(revision.settings_json), provenance: JSON.parse(revision.provenance_json), revision: Number(row.revision), stale: Boolean(row.stale) }; }
  get(artifactId: string, actor: ArtifactActor) { return this.database.withTransaction((db) => this.hydrate(db, artifactId, actor)); }
  /**
   * Student draft list: only this student's private drafts in this institution (workspace), for the
   * student-authored engines. Returns summaries; content is read by ID through get().
   */
  listStudentDrafts(actor: ArtifactActor, filter: { artifactType?: string } = {}) {
    if (actor.role !== "student" || !actor.studentId) fail("ARTIFACT_LIST_FORBIDDEN", 403, "Only a student can list student drafts.");
    const types: string[] = filter.artifactType ? [filter.artifactType] : [...STUDENT_DRAFT_TYPES];
    if (!types.every((type) => STUDENT_DRAFT_TYPES.includes(type as ArtifactType))) fail("ARTIFACT_INPUT_INVALID", 422, "Unsupported student draft type.");
    const placeholders = types.map(() => "?").join(",");
    return this.database.withTransaction((db) => db.prepare(`SELECT artifact_id,artifact_type,title,canonical_record_type,revision,content_hash,publication_state,updated_at FROM content_artifacts WHERE institution_id=? AND owner_student_id=? AND visibility='student_private' AND artifact_type IN (${placeholders}) ORDER BY updated_at DESC, artifact_id ASC LIMIT 100`).all(actor.institutionId, actor.studentId, ...types) as any[]);
  }
  update(binding: RevisionBinding & { content: unknown; settings?: unknown; title?: string; sourceTransferIds?: string[] }, actor: ArtifactActor) { assertBinding(binding); validateContent(binding.content); const now = this.now(); const nextHash = hashContent(binding.content); return this.database.withTransaction((db) => { const row = this.current(db, binding.artifactId, actor, true); if (Number(row.revision) !== binding.expectedRevision || row.content_hash !== binding.expectedHash) fail("ARTIFACT_REVISION_CONFLICT", 409, "Artifact revision or hash is stale."); this.revalidateSources(db, actor, binding.sourceTransferIds); const next = Number(row.revision) + 1; db.prepare("INSERT INTO content_artifact_revisions VALUES (?,?,?,?,?,?,?,?)").run(binding.artifactId, next, nextHash, JSON.stringify(binding.content), JSON.stringify(binding.settings || {}), JSON.stringify({ sourceTransferIds: binding.sourceTransferIds || [] }), actor.actorId, now); db.prepare("UPDATE content_artifacts SET revision=?,content_hash=?,title=COALESCE(?,title),publication_state='draft',stale=0,updated_at=? WHERE artifact_id=?").run(next, nextHash, binding.title || null, now, binding.artifactId); db.prepare("INSERT INTO content_artifact_audit VALUES (?,?,?,?,?,?,?)").run(id("audit"), binding.artifactId, next, "updated", actor.actorId, "{}", now); return this.hydrate(db, binding.artifactId, actor); }); }
  requestReview(binding: RevisionBinding, actor: ArtifactActor) { return this.transition(binding, actor, "review_requested", ["draft"]); }
  approve(binding: RevisionBinding, actor: ArtifactActor) { if (actor.role === "student") fail("ARTIFACT_APPROVAL_FORBIDDEN", 403, "Students cannot approve artifacts."); return this.database.withTransaction((db) => { const row = this.bound(db, binding, actor); this.revalidateArtifactSources(db, binding.artifactId, binding.expectedRevision, actor); if (row.publication_state !== "review_requested") fail("ARTIFACT_APPROVAL_REPLAY", 409, "Only a review-requested revision can be approved."); db.prepare("INSERT INTO content_artifact_approvals VALUES (?,?,?,?,?,?)").run(binding.artifactId, binding.expectedRevision, binding.expectedHash, actor.actorId, actor.institutionId, this.now()); db.prepare("UPDATE content_artifacts SET publication_state='approved',updated_at=? WHERE artifact_id=?").run(this.now(), binding.artifactId); return this.hydrate(db, binding.artifactId, actor); }); }
  publish(binding: RevisionBinding, actor: ArtifactActor) { if (actor.role === "student") fail("ARTIFACT_PUBLICATION_FORBIDDEN", 403, "Students cannot publish artifacts."); return this.transition(binding, actor, "published", ["approved"]); }
  export(binding: RevisionBinding, actor: ArtifactActor, provider: string, exporter: ArtifactExportProvider) {
    if (actor.role === "student") fail("ARTIFACT_EXPORT_FORBIDDEN", 403, "Students cannot export artifacts.");
    assertBinding(binding);
    const artifact = this.database.withTransaction((db) => { const row = this.bound(db, binding, actor); this.revalidateArtifactSources(db, binding.artifactId, binding.expectedRevision, actor); if (!["approved", "published"].includes(row.publication_state)) fail("ARTIFACT_EXPORT_APPROVAL_REQUIRED", 409, "Export requires an approved artifact revision."); const existing = db.prepare("SELECT export_id FROM content_artifact_exports WHERE artifact_id=? AND revision=? AND provider=?").get(binding.artifactId, binding.expectedRevision, provider); if (existing) fail("ARTIFACT_EXPORT_REPLAY", 409, "This artifact revision was already exported by this provider."); return this.hydrate(db, binding.artifactId, actor); });
    let result: { externalId: string };
    try { result = exporter.export({ artifact, provider }); } catch (error) { fail("ARTIFACT_EXPORT_FAILED", 502, error instanceof Error ? error.message : "The external export failed; local draft was preserved."); }
    if (!result?.externalId) fail("ARTIFACT_EXPORT_INVALID", 502, "The export adapter did not return an external ID.");
    return this.database.withTransaction((db) => { const now = this.now(); db.prepare("INSERT INTO content_artifact_exports VALUES (?,?,?,?,?,?,?,?,?)").run(id("export"), binding.artifactId, binding.expectedRevision, provider, result.externalId, "succeeded", null, now, now); return { artifactId: binding.artifactId, revision: binding.expectedRevision, provider, externalId: result.externalId, status: "succeeded" }; });
  }
  private bound(db: any, binding: RevisionBinding, actor: ArtifactActor) { assertBinding(binding); const row = this.current(db, binding.artifactId, actor, true); if (Number(row.revision) !== binding.expectedRevision || row.content_hash !== binding.expectedHash) fail("ARTIFACT_REVISION_CONFLICT", 409, "Artifact revision or hash is stale."); return row; }
  private transition(binding: RevisionBinding, actor: ArtifactActor, target: string, allowed: string[]) { return this.database.withTransaction((db) => { const row = this.bound(db, binding, actor); this.revalidateArtifactSources(db, binding.artifactId, binding.expectedRevision, actor); if (!allowed.includes(row.publication_state)) fail("ARTIFACT_STATE_CONFLICT", 409, "Artifact lifecycle state does not allow this operation."); db.prepare("UPDATE content_artifacts SET publication_state=?,updated_at=? WHERE artifact_id=?").run(target, this.now(), binding.artifactId); return this.hydrate(db, binding.artifactId, actor); }); }
}
export const contentArtifactService = new ContentArtifactService();

function textTitle(record: any, artifactType: ArtifactType): string { return typeof record?.title === "string" && record.title.trim() ? record.title.trim() : `${artifactType} draft`; }
