/**
 * Application state inspection layer (Phase 9C, layer 4). Read-only.
 * Reuses the existing shared-database accessors. A record is returned only when the caller owns it
 * (record_owners). Records without an owner row are never returned.
 *
 * Deliberately not returned: grades (currentGrade, letterGrade), instructor names, assignment descriptions,
 * document file paths, source URLs, Google file ids and tags. Those can hold private student or staff data.
 */
import type { Principal } from "../security/viewInspectorAccess";
import { recordDecision, recordInspection } from "./inspectorCore";

export interface AppRecordSource {
  getCourses(): any[];
  getAssignments(courseId?: string): any[];
  getDocuments(filter?: { courseId?: string; query?: string }): any[];
  getRecordOwner(tableName: string, recordId: string): string | null;
}

export interface AppStateInspectionContext {
  principal: Principal;
  records: AppRecordSource;
  auditPath: string;
  nowMs: number;
}

export interface InspectedCourse {
  id: string;
  code: string;
  name: string;
  term: string;
  active: boolean;
}

export interface InspectedAssignment {
  id: string;
  courseId: string;
  title: string;
  dueDate: string | null;
  status: string | null;
  progress: number | null;
  weight: number | null;
  points: number | null;
}

export interface InspectedDocument {
  id: string;
  name: string;
  sourceType: string;
  mimeType: string;
  courseId: string | null;
  assignmentId: string | null;
  extractionStatus: string;
  indexingStatus: string;
  revision: number;
  fileSize: number;
}

export interface AppStateInspectionResult {
  layer: "app-state";
  generatedAt: string;
  courses: InspectedCourse[];
  assignments: InspectedAssignment[];
  documents: InspectedDocument[];
  /** Selections are client-side state. The server does not persist them, so none can be read here. */
  selections: null;
  /** No server-side connected-tab model exists. Cross-tab links appear as canvas relationships in the board layer. */
  connectedTabs: { available: false; reason: string };
  limitations: string[];
}

const APP_LIMITATIONS = [
  "Owner-only: a record is returned only when the caller owns it. Grants do not apply to application records in Phase 9C.",
  "Records without an owner row are never returned, including seeded demo rows.",
  "Grades, instructor names, assignment descriptions, document paths, source URLs, Google ids and tags are never returned.",
  "Selections are not persisted on the server, so they cannot be inspected at this layer. The structural layer reads them from the rendered page.",
];

function courseOf(c: any): InspectedCourse {
  return { id: String(c.id), code: String(c.code ?? ""), name: String(c.name ?? ""), term: String(c.term ?? ""), active: Boolean(c.active) };
}

function assignmentOf(a: any): InspectedAssignment {
  return {
    id: String(a.id),
    courseId: String(a.courseId ?? ""),
    title: String(a.title ?? ""),
    dueDate: a.dueDate ? String(a.dueDate) : null,
    status: a.status ? String(a.status) : null,
    progress: typeof a.progress === "number" ? a.progress : null,
    weight: typeof a.weight === "number" ? a.weight : null,
    points: typeof a.points === "number" ? a.points : null,
  };
}

function documentOf(d: any): InspectedDocument {
  return {
    id: String(d.id),
    name: String(d.name ?? ""),
    sourceType: String(d.sourceType ?? ""),
    mimeType: String(d.mimeType ?? ""),
    courseId: d.courseId ? String(d.courseId) : null,
    assignmentId: d.assignmentId ? String(d.assignmentId) : null,
    extractionStatus: String(d.extractionStatus ?? ""),
    indexingStatus: String(d.indexingStatus ?? ""),
    revision: Number(d.revision) || 0,
    fileSize: Number(d.fileSize) || 0,
  };
}

/** Returns owned courses, assignments and documents. Read-only. */
export function inspectAppState(ctx: AppStateInspectionContext): AppStateInspectionResult {
  const keep = <T extends { id: string }>(table: string, rows: T[], map: (r: T) => any): any[] =>
    rows.flatMap((row) => {
      const decision = recordDecision(ctx.records, ctx.principal, table, row.id);
      const recorded = recordInspection(ctx.auditPath, ctx.principal, "app-state", `${table}:${row.id}`, decision, ctx.nowMs);
      return recorded && decision.allowed ? [map(row)] : [];
    });

  const courses = keep("courses", ctx.records.getCourses(), courseOf);
  const assignments = keep("assignments", ctx.records.getAssignments(), assignmentOf);
  const documents = keep("documents", ctx.records.getDocuments(), documentOf);

  return {
    layer: "app-state",
    generatedAt: new Date(ctx.nowMs).toISOString(),
    courses,
    assignments,
    documents,
    selections: null,
    connectedTabs: {
      available: false,
      reason: "No server-side connected-tab model exists in this codebase.",
    },
    limitations: APP_LIMITATIONS,
  };
}
