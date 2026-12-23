import crypto from "node:crypto";
import { PackageServiceError, type PackageActor } from "../academicPackage/AcademicPackageService";
import { sharedDatabase } from "../database/SharedDatabase";
import { compatiblePorts, detectConnectionCycle, generateDeterministicSurvey, sha256, validateConnectedEnvelope, type ConnectedDataEnvelope, type PermissionClassification, type PortType, type SurveyDraft } from "../../services/canvas/ConnectedDataflow";

const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const safe = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/@#?=+,-]{0,255}$/.test(value);
type DataflowActor = PackageActor & { studentId?: string };

export class ConnectedDataflowService {
  constructor(private readonly db = sharedDatabase) {}
  private fail(code: string, status: number, message: string): never { throw new PackageServiceError(code, status, message); }

  private findApprovedOwnedEdge(body: any, actor: DataflowActor): any {
    const workspaceId = String(body?.workspaceId || "default");
    const edge = this.db.getCanvasRelationships(workspaceId).find((item: any) => item.id === String(body?.connectionId || ""));
    if (!edge) this.fail("CONNECTED_CONNECTION_NOT_FOUND", 404, "The connection is not present in the existing canvas graph.");
    if (edge.status !== "approved" || edge.connectionStatus === "blocked") this.fail("CONNECTED_CONNECTION_BLOCKED", 403, "Only an approved, unblocked canvas connection can transfer data.");
    if (!edge.ownerInstitutionId || !edge.ownerActorId) this.fail("CONNECTED_EDGE_OWNER_MISSING", 403, "The canvas connection has no server-owned transfer owner.");
    if (edge.ownerInstitutionId !== actor.institutionId || edge.ownerActorId !== actor.actorId) this.fail("CONNECTED_EDGE_OWNER_MISMATCH", 403, "The actor ownership does not match this canvas connection.");
    if (actor.studentId && edge.ownerStudentId && edge.ownerStudentId !== actor.studentId) this.fail("CONNECTED_STUDENT_SCOPE_MISMATCH", 403, "The connection belongs to a different student.");
    if (String(body?.sourcePanelId) !== edge.fromId || String(body?.destinationPanelId) !== edge.toId) this.fail("CONNECTED_ENDPOINT_MISMATCH", 422, "Transfer endpoints must match the stored canvas edge.");
    if (!edge.sourcePort || !edge.destinationPort || String(body?.sourcePort) !== edge.sourcePort || String(body?.destinationPort) !== edge.destinationPort) this.fail("CONNECTED_PORT_BINDING_MISMATCH", 422, "Transfer ports must match the stored canvas edge.");
    if (edge.sourcePortType && String(body?.sourcePortType) !== edge.sourcePortType) this.fail("CONNECTED_SOURCE_PORT_TYPE_MISMATCH", 422, "The source port type differs from the stored edge.");
    if (edge.destinationPortType && String(body?.destinationPortType) !== edge.destinationPortType) this.fail("CONNECTED_DESTINATION_PORT_TYPE_MISMATCH", 422, "The destination port type differs from the stored edge.");
    return edge;
  }

  publish(body: any, actor: DataflowActor): any {
    const relationship = this.findApprovedOwnedEdge(body, actor);
    const sourcePortType = String(body.sourcePortType) as PortType;
    const destinationPortType = String(body.destinationPortType) as PortType;
    if (!compatiblePorts(sourcePortType, destinationPortType)) this.fail("CONNECTED_PORTS_INCOMPATIBLE", 422, "Source and destination port types are incompatible.");
    if (!safe(body.sourcePanelId) || !safe(body.destinationPanelId) || !safe(body.sourcePort) || !safe(body.destinationPort)) this.fail("CONNECTED_ID_UNSAFE", 422, "Panel and port identifiers must be safe strings.");
    const payload = body.inlinePayload;
    const payloadHash = String(body.payloadHash || (payload === undefined ? "" : sha256(payload)));
    const now = Date.now();
    const envelope: ConnectedDataEnvelope = {
      schemaVersion: "1.0.0", transferId: String(body.transferId || id("transfer")), correlationId: String(body.correlationId || id("correlation")),
      workspaceId: String(body.workspaceId), connectionId: String(body.connectionId), sourcePanelId: String(body.sourcePanelId), sourcePort: String(body.sourcePort), sourcePortType,
      destinationPanelId: String(body.destinationPanelId), destinationPort: String(body.destinationPort), destinationPortType, tenantId: actor.institutionId, actorId: actor.actorId,
      dataType: String(body.dataType || sourcePortType) as PortType, ...(body.payloadReference ? { payloadReference: String(body.payloadReference) } : {}), ...(payload !== undefined ? { inlinePayload: payload } : {}), payloadHash,
      ...(body.packageId ? { packageId: String(body.packageId) } : {}), ...(body.packageRevision !== undefined ? { packageRevision: Number(body.packageRevision) } : {}), ...(body.courseId ? { courseId: String(body.courseId) } : {}), ...(body.lessonId ? { lessonId: String(body.lessonId) } : {}),
      createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 30 * 60 * 1000).toISOString(), provenance: { sourceRecordRefs: Array.isArray(body.sourceRecordRefs) ? body.sourceRecordRefs.map(String) : [], sourcePanel: String(body.sourcePanelId), ...(body.sourceHash ? { sourceHash: String(body.sourceHash) } : {}) },
      permissionClassification: (body.permissionClassification || "reference_only") as PermissionClassification, stale: false, processingStatus: "transferring",
    };
    const errors = validateConnectedEnvelope(envelope); if (errors.length) this.fail("CONNECTED_VALIDATION_FAILED", 422, errors.join(","));
    const edges = this.db.getCanvasRelationships(envelope.workspaceId).filter((item: any) => item.id !== relationship.id).map((item: any) => ({ fromId: item.fromId, toId: item.toId }));
    if (detectConnectionCycle(edges, relationship.fromId, relationship.toId)) this.fail("CONNECTED_CYCLE", 409, "The connection would create a cyclic dataflow.");
    const existing = this.db.withTransaction((db) => db.prepare("SELECT * FROM connected_data_transfers WHERE institution_id = ? AND workspace_id = ? AND connection_id = ? AND payload_hash = ?").get(actor.institutionId, envelope.workspaceId, envelope.connectionId, envelope.payloadHash) as any);
    if (existing) return { ...envelope, transferId: existing.transfer_id, correlationId: existing.correlation_id, processingStatus: existing.processing_status, idempotent: true };
    this.db.withTransaction((db) => {
      db.prepare("UPDATE connected_data_transfers SET stale = 1, processing_status = 'stale' WHERE institution_id = ? AND workspace_id = ? AND connection_id = ? AND payload_hash <> ? AND stale = 0").run(actor.institutionId, envelope.workspaceId, envelope.connectionId, envelope.payloadHash);
      db.prepare("UPDATE connected_survey_drafts SET status = 'stale', updated_at = ? WHERE institution_id = ? AND workspace_id = ? AND published = 0 AND status = 'draft'").run(now, actor.institutionId, envelope.workspaceId);
      db.prepare("UPDATE content_artifacts SET stale = 1, publication_state = 'stale', updated_at = ? WHERE artifact_id IN (SELECT s.artifact_id FROM content_artifact_sources s JOIN connected_data_transfers t ON t.transfer_id = s.transfer_id WHERE t.institution_id = ? AND t.workspace_id = ? AND t.stale = 1) AND publication_state NOT IN ('published','archived')").run(now, actor.institutionId, envelope.workspaceId);
      db.prepare("INSERT INTO connected_data_transfers (transfer_id,correlation_id,workspace_id,connection_id,source_panel_id,source_port,source_port_type,destination_panel_id,destination_port,destination_port_type,institution_id,actor_id,data_type,payload_reference,payload_hash,package_id,package_revision,course_id,lesson_id,created_at,expires_at,provenance_json,permission_classification,stale,processing_status,payload_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(envelope.transferId, envelope.correlationId, envelope.workspaceId, envelope.connectionId, envelope.sourcePanelId, envelope.sourcePort, envelope.sourcePortType, envelope.destinationPanelId, envelope.destinationPort, envelope.destinationPortType, actor.institutionId, actor.actorId, envelope.dataType, envelope.payloadReference || null, envelope.payloadHash, envelope.packageId || null, envelope.packageRevision || null, envelope.courseId || null, envelope.lessonId || null, now, now + 30 * 60 * 1000, JSON.stringify(envelope.provenance), envelope.permissionClassification, 0, "received", payload === undefined ? null : JSON.stringify(payload));
    });
    return { ...envelope, processingStatus: "received" };
  }

  generateDraft(body: any, actor: DataflowActor): SurveyDraft {
    const workspaceId = String(body?.workspaceId || "default"); const destinationPanelId = String(body?.destinationPanelId || "survey-panel"); const ids = Array.isArray(body?.connectionIds) ? body.connectionIds.map(String) : []; const now = Date.now();
    const activeConnections = new Set(this.db.getCanvasRelationships(workspaceId).filter((item: any) => item.status === "approved" && item.connectionStatus !== "blocked" && item.toId === destinationPanelId && item.ownerInstitutionId === actor.institutionId && item.ownerActorId === actor.actorId && (!actor.studentId || !item.ownerStudentId || item.ownerStudentId === actor.studentId)).map((item: any) => item.id));
    const rows = this.db.withTransaction((db) => db.prepare(`SELECT * FROM connected_data_transfers WHERE institution_id = ? AND workspace_id = ? AND stale = 0 AND processing_status = 'received' AND expires_at > ? ${ids.length ? `AND connection_id IN (${ids.map(() => "?").join(",")})` : ""} ORDER BY source_panel_id, source_port, transfer_id`).all(actor.institutionId, workspaceId, now, ...ids) as any[]).filter((row) => activeConnections.has(row.connection_id));
    if (!rows.length) this.fail("CONNECTED_NO_INPUTS", 422, "Survey generation requires at least one current received connected input.");
    const inputs = rows.map((row) => ({ schemaVersion: "1.0.0", transferId: row.transfer_id, correlationId: row.correlation_id, workspaceId: row.workspace_id, connectionId: row.connection_id, sourcePanelId: row.source_panel_id, sourcePort: row.source_port, sourcePortType: row.source_port_type, destinationPanelId: row.destination_panel_id, destinationPort: row.destination_port, destinationPortType: row.destination_port_type, tenantId: actor.institutionId, actorId: actor.actorId, dataType: row.data_type, ...(row.payload_reference ? { payloadReference: row.payload_reference } : {}), ...(row.payload_json ? { inlinePayload: JSON.parse(row.payload_json) } : {}), payloadHash: row.payload_hash, ...(row.package_id ? { packageId: row.package_id } : {}), ...(row.package_revision ? { packageRevision: row.package_revision } : {}), ...(row.course_id ? { courseId: row.course_id } : {}), ...(row.lesson_id ? { lessonId: row.lesson_id } : {}), createdAt: new Date(row.created_at).toISOString(), expiresAt: new Date(row.expires_at).toISOString(), provenance: JSON.parse(row.provenance_json), permissionClassification: row.permission_classification, stale: false, processingStatus: row.processing_status } as ConnectedDataEnvelope));
    const draft = generateDeterministicSurvey(inputs, body?.settings || {}); draft.provenance.generatedAt = new Date(now).toISOString();
    this.db.withTransaction((db) => db.prepare("INSERT INTO connected_survey_drafts (draft_id,workspace_id,institution_id,actor_id,package_id,package_revision,definition_json,provenance_json,status,created_at,updated_at,published) VALUES (?,?,?,?,?,?,?,?,?,?,?,0)").run(draft.draftId, workspaceId, actor.institutionId, actor.actorId, draft.provenance.packageId || null, draft.provenance.packageRevision || null, JSON.stringify(draft), JSON.stringify(draft.provenance), "draft", now, now));
    return draft;
  }

  updateDraft(draftId: string, body: any, actor: DataflowActor): any {
    const existing = this.db.withTransaction((db) => db.prepare("SELECT * FROM connected_survey_drafts WHERE draft_id = ? AND institution_id = ? AND actor_id = ? AND published = 0").get(draftId, actor.institutionId, actor.actorId) as any);
    if (!existing) this.fail("CONNECTED_DRAFT_NOT_FOUND", 404, "Draft not found or not owned by this actor."); if (!body?.questions || !Array.isArray(body.questions)) this.fail("CONNECTED_DRAFT_INVALID", 422, "Draft questions are required.");
    this.db.withTransaction((db) => db.prepare("UPDATE connected_survey_drafts SET definition_json = ?, updated_at = ? WHERE draft_id = ? AND institution_id = ? AND actor_id = ? AND published = 0").run(JSON.stringify({ ...JSON.parse(existing.definition_json), questions: body.questions, status: "draft", published: false }), Date.now(), draftId, actor.institutionId, actor.actorId));
    return { ...JSON.parse(existing.definition_json), questions: body.questions, status: "draft", published: false };
  }
}

export const connectedDataflowService = new ConnectedDataflowService();
