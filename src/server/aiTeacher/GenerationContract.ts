import crypto from "node:crypto";

export const AI_TEACHER_CONTRACT_VERSION = "1.0.0";
export const AI_TEACHER_NAME = "Slate AI Teacher";
export const AI_TEACHER_DISCLOSURE = "Generated from verified course data";
export const GENERATION_OUTPUTS = [
  "course_package", "course_module", "chapter", "lesson", "learning_objectives", "lesson_components",
  "resources", "practice_activity", "survey", "flashcards", "study_guide", "choice_board",
  "teaching_deck", "udl_lesson_plan", "course_update", "mind_feed_post", "study_schedule",
] as const;
export type GenerationOutput = typeof GENERATION_OUTPUTS[number];
export type ProviderMode = "deterministic" | "ollama";
export type GenerationState = "planning" | "waiting_for_provider" | "generating" | "validating" | "draft_ready" | "review_required" | "approved" | "rejected" | "stale" | "cancelled" | "failed" | "provider_unavailable" | "source_unavailable";

export interface GenerationSourceReference {
  kind: "package" | "notebook_excerpt" | "teacher_document" | "objective" | "resource" | "schedule" | "assignment" | "evidence" | "connected_transfer";
  id: string;
  title?: string;
  summary?: string;
}

export interface GenerationRequest {
  schemaVersion: typeof AI_TEACHER_CONTRACT_VERSION;
  requestId: string;
  idempotencyKey: string;
  institutionId: string;
  actorId: string;
  courseContext: { courseId: string; moduleId?: string; chapterId?: string; lessonId?: string };
  packageId: string;
  packageRevision: number;
  requestedOutput: GenerationOutput;
  sourceReferences: GenerationSourceReference[];
  objectiveReferences: string[];
  connectedTransferIds: string[];
  providerMode: ProviderMode;
  generationSettings: { model?: string; temperature?: number; maxTokens?: number };
  contentLimits: { maxLessons: number; maxComponents: number; maxResources: number };
  visibility: "student_private" | "course_shared" | "institution_shared";
  delegationId?: string;
  createdAt: string;
  expiresAt: string;
  approvalRequired: true;
  // Set by the service, never by the client: the live package revision the draft was generated against,
  // and the provider a failed Ollama request was switched away from by an explicit deterministic choice.
  baseRevision?: number | null;
  providerFallbackFrom?: "ollama" | null;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_BODY = 64 * 1024;
const ALLOWED_ROOT = new Set(["schemaVersion", "idempotencyKey", "courseContext", "packageId", "packageRevision", "requestedOutput", "sourceReferences", "objectiveReferences", "connectedTransferIds", "providerMode", "generationSettings", "contentLimits", "visibility", "delegationId"]);
const SOURCE_KINDS = new Set<GenerationSourceReference["kind"]>(["package", "notebook_excerpt", "teacher_document", "objective", "resource", "schedule", "assignment", "evidence", "connected_transfer"]);

export class GenerationContractError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}

function id(value: unknown, field: string): string {
  if (typeof value !== "string" || !ID.test(value)) throw new GenerationContractError("GENERATION_FIELD_INVALID", `${field} must be a safe identifier.`);
  return value;
}
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u001F\u007F]/.test(value)) throw new GenerationContractError("GENERATION_FIELD_INVALID", `${field} must be safe text.`);
  return value.trim();
}

export function normalizeGenerationRequest(raw: unknown, actor: { institutionId: string; actorId: string }, now = Date.now()): GenerationRequest {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new GenerationContractError("GENERATION_REQUEST_INVALID", "Generation request must be an object.");
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) if (!ALLOWED_ROOT.has(key)) throw new GenerationContractError("GENERATION_UNKNOWN_FIELD", `Unknown generation field: ${key}`);
  const output = body.requestedOutput;
  if (typeof output !== "string" || !(GENERATION_OUTPUTS as readonly string[]).includes(output)) throw new GenerationContractError("GENERATION_OUTPUT_INVALID", "requestedOutput is not supported.");
  const context = body.courseContext;
  if (!context || typeof context !== "object" || Array.isArray(context)) throw new GenerationContractError("GENERATION_CONTEXT_REQUIRED", "courseContext is required.");
  const c = context as Record<string, unknown>;
  const sourceReferences = Array.isArray(body.sourceReferences) ? body.sourceReferences : [];
  if (sourceReferences.length > 25) throw new GenerationContractError("GENERATION_SOURCE_LIMIT", "Too many source references.");
  const sources = sourceReferences.map((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new GenerationContractError("GENERATION_SOURCE_INVALID", `sourceReferences[${index}] is invalid.`);
    const source = value as Record<string, unknown>;
    const kind = source.kind;
    if (typeof kind !== "string" || !SOURCE_KINDS.has(kind as GenerationSourceReference["kind"])) throw new GenerationContractError("GENERATION_SOURCE_INVALID", `sourceReferences[${index}].kind is invalid.`);
    if (kind === "connected_transfer" && !source.id) throw new GenerationContractError("GENERATION_SOURCE_INVALID", "connected_transfer requires an id.");
    return { kind: kind as GenerationSourceReference["kind"], id: id(source.id, `sourceReferences[${index}].id`), ...(source.title === undefined ? {} : { title: text(source.title, `sourceReferences[${index}].title`, 200) }), ...(source.summary === undefined ? {} : { summary: text(source.summary, `sourceReferences[${index}].summary`, 2000) }) };
  });
  const settings = body.generationSettings === undefined ? {} : body.generationSettings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new GenerationContractError("GENERATION_SETTINGS_INVALID", "generationSettings must be an object.");
  const limits = body.contentLimits === undefined ? {} : body.contentLimits;
  if (!limits || typeof limits !== "object" || Array.isArray(limits)) throw new GenerationContractError("GENERATION_LIMITS_INVALID", "contentLimits must be an object.");
  const l = limits as Record<string, unknown>;
  const maxLessons = Number(l.maxLessons ?? 20), maxComponents = Number(l.maxComponents ?? 100), maxResources = Number(l.maxResources ?? 100);
  if (![maxLessons, maxComponents, maxResources].every((v) => Number.isInteger(v) && v > 0 && v <= 1000)) throw new GenerationContractError("GENERATION_LIMITS_INVALID", "contentLimits must contain bounded positive integers.");
  const providerMode = body.providerMode === undefined ? "deterministic" : body.providerMode;
  if (providerMode !== "deterministic" && providerMode !== "ollama") throw new GenerationContractError("GENERATION_PROVIDER_INVALID", "Only deterministic or Ollama provider modes are supported.");
  const rawSettings = settings as Record<string, unknown>;
  for (const key of Object.keys(rawSettings)) if (!(["model", "temperature", "maxTokens"] as string[]).includes(key)) throw new GenerationContractError("GENERATION_SETTINGS_INVALID", `Unknown generation setting: ${key}`);
  const generationSettings: GenerationRequest["generationSettings"] = {
    ...(rawSettings.model === undefined ? {} : { model: id(rawSettings.model, "generationSettings.model") }),
    ...(rawSettings.temperature === undefined ? {} : (Number.isFinite(Number(rawSettings.temperature)) && Number(rawSettings.temperature) >= 0 && Number(rawSettings.temperature) <= 2 ? { temperature: Number(rawSettings.temperature) } : (() => { throw new GenerationContractError("GENERATION_SETTINGS_INVALID", "temperature must be between 0 and 2."); })())),
    ...(rawSettings.maxTokens === undefined ? {} : (Number.isInteger(rawSettings.maxTokens) && (rawSettings.maxTokens as number) >= 1 && (rawSettings.maxTokens as number) <= 8192 ? { maxTokens: rawSettings.maxTokens as number } : (() => { throw new GenerationContractError("GENERATION_SETTINGS_INVALID", "maxTokens must be an integer from 1 to 8192."); })())),
  };
  const rawBodySize = Buffer.byteLength(JSON.stringify(raw), "utf8");
  if (rawBodySize > MAX_BODY) throw new GenerationContractError("GENERATION_REQUEST_TOO_LARGE", "Generation request exceeds the size limit.");
  const requestId = id(body.requestId || `teacher_${crypto.randomUUID()}`, "requestId");
  const idem = id(body.idempotencyKey, "idempotencyKey");
  const packageRevision = Number(body.packageRevision ?? 1);
  if (!Number.isInteger(packageRevision) || packageRevision < 1) throw new GenerationContractError("GENERATION_REVISION_INVALID", "packageRevision must be a positive integer.");
  const createdAt = new Date(now).toISOString();
  return { schemaVersion: AI_TEACHER_CONTRACT_VERSION, requestId, idempotencyKey: idem, institutionId: actor.institutionId, actorId: actor.actorId, courseContext: { courseId: id(c.courseId, "courseContext.courseId"), ...(c.moduleId === undefined ? {} : { moduleId: id(c.moduleId, "courseContext.moduleId") }), ...(c.chapterId === undefined ? {} : { chapterId: id(c.chapterId, "courseContext.chapterId") }), ...(c.lessonId === undefined ? {} : { lessonId: id(c.lessonId, "courseContext.lessonId") }) }, packageId: id(body.packageId, "packageId"), packageRevision, requestedOutput: output as GenerationOutput, sourceReferences: sources, objectiveReferences: Array.isArray(body.objectiveReferences) ? body.objectiveReferences.map((v, i) => id(v, `objectiveReferences[${i}]`)) : [], connectedTransferIds: Array.isArray(body.connectedTransferIds) ? body.connectedTransferIds.map((v, i) => id(v, `connectedTransferIds[${i}]`)) : [], providerMode, generationSettings, contentLimits: { maxLessons, maxComponents, maxResources }, visibility: body.visibility === "student_private" || body.visibility === "institution_shared" ? body.visibility : "course_shared", ...(body.delegationId === undefined ? {} : { delegationId: id(body.delegationId, "delegationId") }), createdAt, expiresAt: new Date(now + 30 * 60 * 1000).toISOString(), approvalRequired: true };
}

export function hashGenerationContent(value: unknown): string { return crypto.createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex"); }
