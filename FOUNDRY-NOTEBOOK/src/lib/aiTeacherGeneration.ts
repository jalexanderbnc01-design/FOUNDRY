/**
 * Slate AI Teacher generation — Notebook client (Phase 8).
 *
 * Only the excerpt the student explicitly selected is ever transferred. There is no
 * whole-page or whole-document path. All calls go through the allowlisted Slate
 * academic proxy to FOUNDRY's protected generation routes; identity, tenant and
 * approval are enforced server-side.
 */
import { ACADEMIC_API_BASE } from "@/lib/academic";

export const GENERATION_API = `${ACADEMIC_API_BASE}/ai-teacher/generation-requests`;
export const TEACHER_EXCERPT_LIMIT = 4000;
export const TEACHER_DISCLOSURE = "Generated from verified course data";
export const TEACHER_NAME = "Slate AI Teacher";

// Only these outputs are Package Contract v2 documents and can enter Phase 2 import preview.
export const PACKAGE_OUTPUTS: ReadonlySet<string> = new Set(["course_package", "course_module", "chapter", "lesson", "learning_objectives", "lesson_components", "resources"]);

export const TEACHER_OUTPUT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "course_package", label: "Course package (can be sent to import preview)" },
  { value: "study_guide", label: "Study guide (review only)" },
  { value: "practice_activity", label: "Practice activity" },
  { value: "flashcards", label: "Flashcards" },
  { value: "survey", label: "Survey" },
  { value: "choice_board", label: "Choice board" },
  { value: "teaching_deck", label: "Teaching deck" },
  { value: "udl_lesson_plan", label: "UDL lesson plan" },
  { value: "study_schedule", label: "Study schedule" },
];

export type TeacherProviderMode = "deterministic" | "ollama";

export interface ExcerptGenerationInput {
  excerpt: string;
  requestedOutput: string;
  courseId: string;
  lessonId?: string | undefined;
  packageId: string;
  packageRevision: number;
  providerMode: TeacherProviderMode;
  model?: string | undefined;
  requestId: string;
  idempotencyKey: string;
}

export type ExcerptRequestResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; error: string };

// Small stable hash so the source id contains no words that the server treats as private markers.
function stableId(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

export function newRequestId(): string {
  const random = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "");
  return `teacher_${random}`;
}

/** Builds the only payload that leaves the Notebook for generation: the selected excerpt and its context. */
export function buildExcerptRequest(input: ExcerptGenerationInput): ExcerptRequestResult {
  const excerpt = input.excerpt.trim();
  if (!excerpt) return { ok: false, error: "Select some text in the page first. Nothing else will be sent." };
  if (excerpt.length > TEACHER_EXCERPT_LIMIT) return { ok: false, error: `The selection is too long (${excerpt.length} characters; limit ${TEACHER_EXCERPT_LIMIT}). Select a shorter part of the page.` };
  if (!input.courseId || !input.packageId) return { ok: false, error: "Open a package lesson first so the draft has course and package context." };
  if (!Number.isInteger(input.packageRevision) || input.packageRevision < 1) return { ok: false, error: "The package revision is not known. Reopen the package lesson." };
  if (input.providerMode === "ollama" && !input.model?.trim()) return { ok: false, error: "Choose a local model name for Ollama, or use deterministic generation." };
  const body: Record<string, unknown> = {
    idempotencyKey: input.idempotencyKey,
    courseContext: { courseId: input.courseId, ...(input.lessonId ? { lessonId: input.lessonId } : {}) },
    packageId: input.packageId,
    packageRevision: input.packageRevision,
    requestedOutput: input.requestedOutput,
    sourceReferences: [{ kind: "notebook_excerpt", id: `nb-excerpt-${stableId(excerpt)}`, title: "Selected Notebook excerpt", summary: excerpt }],
    objectiveReferences: [],
    connectedTransferIds: [],
    providerMode: input.providerMode,
    generationSettings: input.providerMode === "ollama" ? { model: input.model!.trim() } : {},
    visibility: "student_private",
  };
  return { ok: true, body };
}

export interface TeacherGenerationView {
  requestId: string;
  requestedOutput: string;
  packageId: string;
  packageRevision: number;
  state: string;
  contentHash: string | null;
  provider: { mode: string; model: string | null; fallbackFrom: string | null; label: string };
  validation: { code?: string; reason?: string; staleReasons?: string[] };
  stale: { isStale: boolean; reasons: string[] };
  approval: { actorId: string; approvedAt: string; revision: number; contentHash: string } | null;
  importOperationId: string | null;
  draft?: unknown;
}

export interface TeacherActions {
  canApprove: boolean;
  canRegenerate: boolean;
  canCancel: boolean;
  canPreview: boolean;
  fallbackNeedsChoice: boolean;
}

const STATE_LABELS: Record<string, string> = {
  generating: "Generating…",
  review_required: "Draft ready for review",
  draft_ready: "Draft ready for review",
  approved: "Approved (not published)",
  stale: "Stale — sources or package changed",
  failed: "Failed — no draft was kept",
  provider_unavailable: "Provider unavailable — no draft was made",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

const CODE_LABELS: Record<string, string> = {
  OUTPUT_SCHEMA_INVALID: "The model's output did not match the required structure.",
  MALFORMED_JSON: "The model's output was not valid JSON.",
  UNSAFE_MARKUP: "The model's output contained markup, so it was rejected.",
  UNSAFE_URL: "The model's output contained a link, so it was rejected.",
  UNSUPPORTED_PACKAGE_REFERENCE: "The model referred to a package that is not this one.",
  PACKAGE_CONTRACT_INVALID: "The generated package did not pass the package contract.",
  PROVIDER_TIMEOUT: "The local model did not answer in time.",
  OLLAMA_UNREACHABLE: "The local Ollama service is not reachable.",
  MODEL_NOT_SELECTED: "No local model was chosen.",
  PROVIDER_NOT_CONFIGURED: "No local model provider is configured on this server.",
  MODEL_NOT_FOUND: "The chosen model is not installed in Ollama.",
};

export function describeGeneration(view: TeacherGenerationView): { stateLabel: string; reason: string | null; providerLabel: string; disclosure: string; actions: TeacherActions } {
  const isStale = view.state === "stale" || view.stale?.isStale;
  const state = isStale ? "stale" : view.state;
  const code = view.validation?.code;
  const reason = isStale
    ? "The sources or the package changed after this draft was made. Regenerate it from current sources before approving."
    : code
      ? (CODE_LABELS[code] ?? "Generation did not produce a valid draft.")
      : view.state === "cancelled"
        ? "Generation was cancelled. Nothing was kept."
        : null;
  const reviewable = (state === "review_required" || state === "draft_ready") && !isStale;
  return {
    stateLabel: STATE_LABELS[state] ?? state,
    reason,
    providerLabel: view.provider?.label ?? "Unknown provider",
    disclosure: TEACHER_DISCLOSURE,
    actions: {
      canApprove: reviewable,
      canRegenerate: state !== "generating",
      canCancel: state === "generating" || reviewable,
      canPreview: state === "approved" && !isStale && PACKAGE_OUTPUTS.has(view.requestedOutput),
      fallbackNeedsChoice: view.provider?.mode === "ollama" && ["failed", "provider_unavailable", "cancelled"].includes(state),
    },
  };
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GENERATION_API}${path}`, {
    ...init,
    credentials: "same-origin",
    headers: { "content-type": "application/json", accept: "application/json", ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null) as { ok?: boolean; code?: string; error?: string; generation?: T; generations?: T } | null;
  if (!res.ok || !body?.ok) {
    const err = new Error(body?.error || `Request failed (HTTP ${res.status}).`) as Error & { code?: string; status?: number };
    err.code = body?.code || `HTTP_${res.status}`;
    err.status = res.status;
    throw err;
  }
  return (body.generation ?? body.generations) as T;
}

export const teacherApi = {
  create: (body: Record<string, unknown>) => call<TeacherGenerationView>("", { method: "POST", body: JSON.stringify(body) }),
  list: () => call<TeacherGenerationView[]>("", { method: "GET" }),
  get: (requestId: string) => call<TeacherGenerationView>(`/${encodeURIComponent(requestId)}`, { method: "GET" }),
  cancel: (requestId: string) => call<TeacherGenerationView>(`/${encodeURIComponent(requestId)}/cancel`, { method: "POST", body: "{}" }),
  regenerate: (requestId: string, settings: Record<string, unknown>) => call<TeacherGenerationView>(`/${encodeURIComponent(requestId)}/regenerate`, { method: "POST", body: JSON.stringify(settings) }),
  approve: (requestId: string, revision: number, hash: string) => call<TeacherGenerationView>(`/${encodeURIComponent(requestId)}/approve`, { method: "POST", body: JSON.stringify({ revision, hash }) }),
  previewForImport: (requestId: string) => call<TeacherGenerationView & { phase2Preview?: { operationId: string } }>(`/${encodeURIComponent(requestId)}/phase2-preview`, { method: "POST", body: "{}" }),
};
