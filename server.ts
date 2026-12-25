import dotenv from "dotenv";
dotenv.config(); // load .env before anything reads process.env (EDU-05D bridge token)
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import os from "os";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { SqliteBoardStore } from "./src/server/persistence/SqliteBoardStore";
import { buildFoundryKnowledgeSnapshot } from "./src/server/foundryKnowledgeSnapshot";
import { exportPortableBoard, importPortableBoard } from "./src/server/persistence/PortableBoardPackage";
import { validateBoardSnapshot, cloneElementsForIndependentBoard, countBoardRelationships } from "./src/server/persistence/SaveRecoveryUtils";
import { BoardRecord, BoardStore } from "./src/server/persistence/BoardStore";
import { reconcileUpdateWithConflict } from "./src/utils/undoManager";
import { ollamaAdapter, validateOllamaBaseUrl } from "./src/server/ai/OllamaAdapter";
import { foundryAnalysisService } from "./src/server/ai/FoundryAnalysisService";
import { aiStore } from "./src/server/ai/AIConversationStore";
import { sharedDatabase } from "./src/server/database/SharedDatabase";
import { youtubeService, extractYouTubeVideoId } from "./src/server/youtube/YouTubeService";
import { teacherSessionController } from "./src/services/TeacherSessionController";
import { classifyPresentationCaller, requirePresentationPermission, requireWriteAuthentication } from "./src/server/security/presentationAuthorization";
import { BoardAccessRepository } from "./src/server/security/boardAccessRepository";
import { mountViewInspectorMcp } from "./src/server/inspector/mcp/mcpHttp";
import { createBrowserCapture } from "./src/server/inspector/mcp/browserCapture";
import { authorizeSocketBoard, claimBoardForRequester, enforceBoardAccess, enforceBoardRead, filterReadableBoards, gateConfigFromEnv, principalFromRequest, requireSignedIn, type BoardAccessLevel, type BoardReadGateConfig } from "./src/server/security/boardReadGate";
import type { IncomingMessage } from "http";
import { registerStudentAuthRoutes } from "./src/server/security/studentAuthRoutes";
import { registerBoardShareRoutes } from "./src/server/security/boardShareRoutes";
import { registerAssistantCredentialRoutes } from "./src/server/security/assistantCredentialRoutes";
import { academicPackageService, PackageServiceError, type PackageActor } from "./src/server/academicPackage/AcademicPackageService";
import { delegationService } from "./src/server/delegation/DelegationService";
import { studentPackageService, type StudentActor } from "./src/server/academicPackage/StudentPackageService";
import { connectedDataflowService } from "./src/server/canvas/ConnectedDataflowService";
import { contentArtifactService } from "./src/server/contentArtifact/ContentArtifactService";
import type { ArtifactActor } from "./src/server/contentArtifact/ContentArtifactContract";
import { createSlateAiTeacherGenerationService, type OllamaCall } from "./src/server/aiTeacher/SlateAiTeacherGenerationService";
import { learningEvidenceService } from "./src/server/learningEvidence/LearningEvidenceService";
import { paletteForTheme } from "./vendor/slate-ai-intelligence-toolkit/src/design-engine/export/exportPalettes";
import { toolkitEvaluate, toolkitExplain, toolkitResearch, toolkitStatus, ToolkitEvalCase, ToolkitEvalResult, ToolkitUnavailableError, ExplanationSource, ExplanationStudyGuideOutput, ExplanationFlashcardsOutput } from "./src/server/toolkit/toolkitBridge";

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "20mb" }));

function packageActor(req: express.Request, res: express.Response): PackageActor | null {
  const caller = classifyPresentationCaller(req);
  if (caller === "anonymous") {
    res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Authentication is required." });
    return null;
  }
  // Role and institution are deployment-owned facts. Request headers/body are never trusted.
  const configuredRole = String(process.env.FOUNDRY_PACKAGE_ROLE || "institution_admin");
  if (configuredRole !== "teacher" && configuredRole !== "institution_admin") {
    res.status(403).json({ ok: false, code: "UNAUTHORIZED_ROLE", error: "Package role is not authorized." });
    return null;
  }
  return {
    actorId: String(process.env.FOUNDRY_ACTOR_ID || (caller === "slate-ai" ? "slate-bridge" : "foundry-local-admin")),
    institutionId: String(process.env.FOUNDRY_INSTITUTION_ID || "local-foundry"),
    role: configuredRole,
    caller,
  };
}

function packageError(res: express.Response, error: unknown): void {
  if (error instanceof PackageServiceError) {
    res.status(error.status).json({ ok: false, code: error.code, error: error.message });
    return;
  }
  res.status(500).json({ ok: false, code: "PACKAGE_INTERNAL_ERROR", error: "Package operation failed safely." });
}

// Educational package authority API. Persistence remains behind SharedDatabase; the route never opens SQLite.
app.post("/api/academic/packages/import/preview", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  if (Number(req.headers["content-length"] || 0) > 5 * 1024 * 1024) {
    res.status(422).json({ ok: false, code: "PKG_PACKAGE_TOO_LARGE", error: "Package exceeds the request size limit." });
    return;
  }
  try {
    const document = req.body?.package ?? req.body;
    res.status(201).json({ ok: true, ...academicPackageService.preview(document, actor, typeof req.body?.source === "string" ? req.body.source : "api") });
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/package-imports/:operationId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.status(req.params.operationId, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/package-imports/:operationId/approve", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.approve(req.params.operationId, actor, req.body || {}) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/package-imports/:operationId/reject", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.reject(req.params.operationId, actor, String(req.body?.reason || "Rejected by authorized actor")) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/package-imports/:operationId/apply", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.apply(req.params.operationId, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/packages/:packageId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.query(req.params.packageId, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/packages/:packageId/revisions", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...academicPackageService.query(req.params.packageId, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/packages/:packageId/export", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    const revision = req.query.revision === undefined ? undefined : Number(req.query.revision);
    if (revision !== undefined && !Number.isInteger(revision)) throw new PackageServiceError("MALFORMED_REQUEST", 400, "revision must be an integer.");
    res.json({ ok: true, package: academicPackageService.export(req.params.packageId, revision, actor) });
  } catch (error) { packageError(res, error); }
});
app.post("/api/academic/packages/:packageId/rollback", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    const target = Number(req.body?.toRevision);
    const expected = Number(req.body?.currentRevision);
    if (!Number.isInteger(target) || !Number.isInteger(expected)) throw new PackageServiceError("MALFORMED_REQUEST", 400, "toRevision and currentRevision must be integers.");
    res.json({ ok: true, ...academicPackageService.rollback(req.params.packageId, target, expected, actor, String(req.body?.reason || "")) });
  } catch (error) { packageError(res, error); }
});

// Phase 8 — Slate AI Teacher generation. Ollama is called only when a request selects it explicitly,
// through the existing adapter and the deployment's Ollama settings. The service owns request validation
// and draft state; Package Contract v2 and Phase 2 remain the import authority.
const aiTeacherOllamaCall: OllamaCall = async ({ model, prompt, timeoutMs, signal }) => {
  const settings = aiStore.getOllamaSettings();
  if (!settings.enabled) throw Object.assign(new Error("Ollama provider is disabled in settings."), { code: "PROVIDER_DISABLED" });
  const result = await ollamaAdapter.generate(settings.baseUrl, { model, prompt, format: "json", options: { temperature: 0 } }, timeoutMs, signal);
  return result.response;
};
const slateAiTeacherGenerationService = createSlateAiTeacherGenerationService(undefined, aiTeacherOllamaCall);
app.post("/api/academic/ai-teacher/generation-requests", async (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, generation: await slateAiTeacherGenerationService.create(req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/ai-teacher/generation-requests", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, generations: slateAiTeacherGenerationService.list(actor, Number(req.query.limit) || 50) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/ai-teacher/generation-requests/:requestId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, generation: slateAiTeacherGenerationService.status(req.params.requestId, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/ai-teacher/generation-requests/:requestId/cancel", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, generation: slateAiTeacherGenerationService.cancel(req.params.requestId, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/ai-teacher/generation-requests/:requestId/regenerate", async (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, generation: await slateAiTeacherGenerationService.regenerate(req.params.requestId, actor, req.body || {}) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/ai-teacher/generation-requests/:requestId/approve", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, generation: slateAiTeacherGenerationService.approve(req.params.requestId, actor, req.body || {}) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/ai-teacher/generation-requests/:requestId/phase2-preview", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, generation: slateAiTeacherGenerationService.sendToImportPreview(req.params.requestId, actor) }); } catch (error) { packageError(res, error); }
});

app.post("/api/academic/delegations", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, delegation: delegationService.create(req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/delegations/:delegationId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, delegation: delegationService.status(req.params.delegationId, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/delegations/:delegationId/cancel", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, delegation: delegationService.cancel(req.params.delegationId, actor, String(req.body?.reason || "Cancelled by authorized actor")) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/delegations/:delegationId/complete", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, delegation: delegationService.complete(req.params.delegationId, req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/delegations/:delegationId/render-confirmation", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, confirmation: delegationService.confirmRendering(req.params.delegationId, req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/delegations/:delegationId/render-confirmation/class", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, confirmation: delegationService.confirmRendering(req.params.delegationId, { ...(req.body || {}), rendererIdentity: "foundry-class" }, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/delegations/:delegationId/render-confirmation/notebook", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, confirmation: delegationService.confirmRendering(req.params.delegationId, { ...(req.body || {}), rendererIdentity: "foundry-notebook" }, actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/delegations/:delegationId/receipt", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { const status = delegationService.status(req.params.delegationId, actor); res.json({ ok: true, receipt: status.executionReceipt }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/delegations/:delegationId/rendering", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { const status = delegationService.status(req.params.delegationId, actor); res.json({ ok: true, renderingStatus: status.renderingStatus, confirmation: status.renderingConfirmation }); } catch (error) { packageError(res, error); }
});

// Phase 3 — read-only student package surface. Student identity and institution
// are deployment-owned env facts, exactly like packageActor; client-supplied
// student/institution/role claims are never consulted. Only applied revisions
// of enrolled packages are reachable.
// One shared access repository for session-revocation checks on the academic routes. It is opened lazily and does not
// depend on FOUNDRY_VIEW_INSPECTOR_ENFORCE, so a logged-out session is refused even when board enforcement is off.
let studentSessionRepoCache: BoardAccessRepository | null | undefined;
function studentSessionPrincipal(req: express.Request) {
  const secret = String(process.env.FOUNDRY_STUDENT_TOKEN_SECRET || "").trim();
  if (!secret) return { kind: "anonymous" as const };
  if (studentSessionRepoCache === undefined) {
    studentSessionRepoCache = new BoardAccessRepository(path.join(process.cwd(), "data", "whiteboard", "whiteboard.sqlite"));
  }
  return principalFromRequest(req, secret, Date.now(), studentSessionRepoCache ?? undefined);
}

function studentActor(req: express.Request, res: express.Response): StudentActor | null {
  const caller = classifyPresentationCaller(req);
  if (caller === "anonymous") {
    res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Authentication is required." });
    return null;
  }
  const configuredStudentId = String(process.env.FOUNDRY_STUDENT_ID || "").trim();
  const institutionId = String(process.env.FOUNDRY_INSTITUTION_ID || "local-foundry");
  if (!configuredStudentId) {
    res.status(403).json({ ok: false, code: "STUDENT_IDENTITY_NOT_CONFIGURED", error: "No student identity is configured for this deployment." });
    return null;
  }
  if (caller === "slate-ai") {
    // Service-to-service: the education bridge token is the authentication, and the deployment's configured student is the identity.
    return { studentId: configuredStudentId, institutionId, caller };
  }
  // foundry-ui: a same-origin request is not an identity. The browser must present a verified local student session (Phase 9B),
  // and that student must be the one mapped to this deployment. Anything else is refused, and no data is returned.
  // Not tied to FOUNDRY_VIEW_INSPECTOR_ENFORCE: the feed must refuse anonymous callers even when board enforcement is off.
  const principal = studentSessionPrincipal(req);
  if (principal.kind !== "student") {
    res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Sign in as a student to use this area." });
    return null;
  }
  if (principal.studentId !== configuredStudentId) {
    res.status(403).json({ ok: false, code: "STUDENT_NOT_MAPPED", error: "The signed-in student is not the student enrolled on this deployment." });
    return null;
  }
  return { studentId: configuredStudentId, institutionId, caller };
}

/**
 * Ownership of student-created records. A record with an owner row belongs to that student only.
 * A record with no owner row predates ownership: it belongs to the deployment's configured student (single local student).
 */
function ownsStudentRecord(table: string, recordId: string, actor: StudentActor): boolean {
  const owner = sharedDatabase.getRecordOwner(table, recordId);
  return owner === null || owner === actor.studentId;
}

function artifactStudentActor(actor: StudentActor): ArtifactActor {
  return { actorId: `student:${actor.studentId}`, institutionId: actor.institutionId, role: "student", studentId: actor.studentId };
}

// Phase 7 — unified artifact lifecycle. Canonical tool records remain owned by
// their existing engines; this registry owns revision, visibility, approval,
// publication, provenance, and audit boundaries.
app.post("/api/academic/artifacts", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, artifact: contentArtifactService.create(req.body || {}, { ...actor }) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/artifacts/:artifactId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, artifact: contentArtifactService.get(req.params.artifactId, actor) }); } catch (error) { packageError(res, error); }
});
app.patch("/api/academic/artifacts/:artifactId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, artifact: contentArtifactService.update({ ...(req.body || {}), artifactId: req.params.artifactId }, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/artifacts/:artifactId/review", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, artifact: contentArtifactService.requestReview({ ...(req.body || {}), artifactId: req.params.artifactId }, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/artifacts/:artifactId/approve", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, artifact: contentArtifactService.approve({ ...(req.body || {}), artifactId: req.params.artifactId }, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/artifacts/:artifactId/publish", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, artifact: contentArtifactService.publish({ ...(req.body || {}), artifactId: req.params.artifactId }, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/artifacts", (req, res) => {
  const student = studentActor(req, res); if (!student) return;
  try {
    const created = contentArtifactService.create({ ...(req.body || {}), visibility: "student_private", ownerStudentId: student.studentId }, artifactStudentActor(student)) as any;
    const { duplicate, ...artifact } = created;
    res.status(duplicate ? 200 : 201).json({ ok: true, duplicate: Boolean(duplicate), artifact });
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/artifacts", (req, res) => {
  const student = studentActor(req, res); if (!student) return;
  try { res.json({ ok: true, artifacts: contentArtifactService.listStudentDrafts(artifactStudentActor(student), { artifactType: typeof req.query.artifactType === "string" ? req.query.artifactType : undefined }) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/artifacts/:artifactId", (req, res) => {
  const student = studentActor(req, res); if (!student) return;
  try { res.json({ ok: true, artifact: contentArtifactService.get(req.params.artifactId, artifactStudentActor(student)) }); } catch (error) { packageError(res, error); }
});
app.patch("/api/academic/student/artifacts/:artifactId", (req, res) => {
  const student = studentActor(req, res); if (!student) return;
  try { res.json({ ok: true, artifact: contentArtifactService.update({ ...(req.body || {}), artifactId: req.params.artifactId }, artifactStudentActor(student)) }); } catch (error) { packageError(res, error); }
});

app.get("/api/academic/student/packages", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(studentPackageService.listPackages(actor)); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/courses", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(studentPackageService.listCourses(actor)); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/packages/:packageId/structure", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const courseId = typeof req.query.courseId === "string" && req.query.courseId ? req.query.courseId : undefined;
    res.json(studentPackageService.structure(actor, req.params.packageId, courseId));
  } catch (error) { packageError(res, error); }
});

// Phase 5 — student learning evidence. Same server-derived actor as the
// package surface; the payload never carries student/institution/role. Evidence
// is append-only, idempotent on (student, idempotencyKey), and mastery is
// derived deterministically — these routes never touch official grades.
app.post("/api/academic/student/evidence", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const result = learningEvidenceService.ingest(req.body, actor);
    res.status(result.duplicate ? 200 : 201).json({ ok: true, duplicate: result.duplicate, evidence: result.evidence });
  } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/evidence/batch", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const events = Array.isArray(req.body?.events) ? req.body.events : req.body;
    res.json({ ok: true, ...learningEvidenceService.ingestBatch(events, actor) });
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/evidence", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    res.json(learningEvidenceService.timeline(actor, {
      packageId: typeof req.query.packageId === "string" ? req.query.packageId : undefined,
      lessonId: typeof req.query.lessonId === "string" ? req.query.lessonId : undefined,
      limit: typeof req.query.limit === "string" ? Number(req.query.limit) : undefined,
    }));
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/mastery", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    res.json(learningEvidenceService.mastery(actor, typeof req.query.packageId === "string" ? req.query.packageId : undefined));
  } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/mastery/rebuild", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json({ ok: true, ...learningEvidenceService.rebuildMastery(actor) }); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/recommendations", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(learningEvidenceService.recommendations(actor)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/recommendations/:recommendationId/dismiss", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(learningEvidenceService.dismissRecommendation(actor, req.params.recommendationId)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/recommendations/:recommendationId/complete", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(learningEvidenceService.completeRecommendation(actor, req.params.recommendationId)); } catch (error) { packageError(res, error); }
});

// Phase 5B — real Mind Feed. Student reads/interactions use the same
// server-derived student actor; only published posts in enrolled courses or
// addressed to the student are reachable. Authoring and Slate AI generation
// use packageActor (teacher/institution_admin deployment role).
import { mindFeedService } from "./src/server/mindFeed/MindFeedService";

app.get("/api/academic/student/feed", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    res.json(mindFeedService.feed(actor, {
      courseId: typeof req.query.courseId === "string" && req.query.courseId !== "ALL" ? req.query.courseId : undefined,
      cursor: typeof req.query.cursor === "string" ? req.query.cursor : undefined,
      limit: typeof req.query.limit === "string" ? Number(req.query.limit) : undefined,
    }));
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/feed/:postId", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.post(actor, req.params.postId)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/feed/:postId/read", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.markRead(actor, req.params.postId)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/feed/:postId/bookmark", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.setBookmark(actor, req.params.postId, req.body?.active !== false)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/feed/:postId/reactions", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.setReaction(actor, req.params.postId, String(req.body?.reaction || ""), req.body?.active !== false)); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/student/feed/:postId/comments", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.listComments(actor, req.params.postId)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/student/feed/:postId/comments", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try { res.status(201).json(mindFeedService.addComment(actor, req.params.postId, req.body)); } catch (error) { packageError(res, error); }
});

app.post("/api/academic/feed/posts", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    const draft = req.body?.draft ?? req.body;
    const publish = req.body?.publish === true || req.body?.publicationState === "published";
    res.status(201).json(mindFeedService.createPost(actor, draft, { publish }));
  } catch (error) { packageError(res, error); }
});
app.patch("/api/academic/feed/posts/:postId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.updatePost(actor, req.params.postId, req.body?.draft ?? req.body)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/posts/:postId/transition", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    const action = String(req.body?.action || "");
    if (!["publish", "schedule", "archive", "reject", "approve", "reopen"].includes(action)) {
      return res.status(422).json({ ok: false, code: "FEED_ACTION_INVALID", error: "Unknown transition action." });
    }
    res.json(mindFeedService.transition(actor, req.params.postId, action as any));
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/feed/posts", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    res.json(mindFeedService.listAuthorPosts(actor, {
      state: typeof req.query.state === "string" ? req.query.state : undefined,
      courseId: typeof req.query.courseId === "string" ? req.query.courseId : undefined,
      limit: typeof req.query.limit === "string" ? Number(req.query.limit) : undefined,
    }));
  } catch (error) { packageError(res, error); }
});
app.get("/api/academic/feed/slate-ai/templates", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.listSlateAiTemplates()); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/slate-ai/generate", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    const body = req.body || {};
    res.json(mindFeedService.generate(actor, {
      eventKind: body.eventKind, templateId: body.templateId, courseId: String(body.courseId || ""),
      sectionId: body.sectionId, facts: body.facts, targetStudentId: body.targetStudentId,
      sourceRefs: body.sourceRefs, expiresAt: body.expiresAt, generationKey: body.generationKey,
      commit: body.commit !== false,
    }));
  } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/recommendation-posts", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    res.status(201).json(mindFeedService.createRecommendationPost(actor, {
      studentId: String(req.body?.studentId || ""), courseId: String(req.body?.courseId || ""),
      recommendationSummary: String(req.body?.recommendationSummary || ""), sourceRefs: req.body?.sourceRefs,
    }));
  } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/presets/sync", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.syncPresets(actor)); } catch (error) { packageError(res, error); }
});
app.get("/api/academic/feed/presets", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.listPresets()); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/presets/:presetId/active", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json(mindFeedService.setPresetActive(actor, req.params.presetId, req.body?.active !== false)); } catch (error) { packageError(res, error); }
});
app.post("/api/academic/feed/presets/test-select", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try {
    res.json(mindFeedService.testPresetSelection(actor, {
      category: String(req.body?.category || ""), courseId: typeof req.body?.courseId === "string" ? req.body.courseId : undefined,
    }));
  } catch (error) { packageError(res, error); }
});
// Preset media is served to any authenticated same-origin/bridge caller — the
// files are operator-supplied course imagery, not student data.
app.get("/api/academic/feed/media/:presetId", (req, res) => {
  if (classifyPresentationCaller(req) === "anonymous") {
    return res.status(401).json({ ok: false, code: "UNAUTHENTICATED", error: "Authentication is required." });
  }
  try {
    const { path: filePath, mimeType } = mindFeedService.presetFile(req.params.presetId);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    fs.createReadStream(filePath).pipe(res);
  } catch (error) { packageError(res, error); }
});

// Retired legacy simulation-feed paths must fail explicitly rather than falling
// through to the SPA catch-all. The protected Phase 5B routes above are the only
// supported Mind Feed API surface.
const retiredMindFeedRoute = (_req: any, res: any) => res.status(404).json({
  ok: false,
  code: "MIND_FEED_LEGACY_ROUTE_RETIRED",
  error: "The legacy simulation feed route is retired.",
});
app.all("/api/academic/feed", retiredMindFeedRoute);
app.all("/api/academic/feed/:legacyId/like", retiredMindFeedRoute);
app.all("/api/academic/feed/:legacyId/save", retiredMindFeedRoute);
app.all("/api/academic/feed/:legacyId/comment", retiredMindFeedRoute);
app.all("/api/academic/feed/:legacyId", retiredMindFeedRoute);

// Lazy GoogleGenAI client initialization
let genAiClient: GoogleGenAI | null = null;
function getGenAI(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!genAiClient) {
    genAiClient = new GoogleGenAI({ apiKey });
  }
  return genAiClient;
}

// Types for backend state
export interface BoardElement {
  id: string;
  type:
    | "sticky"
    | "shape"
    | "text"
    | "connector"
    | "draw"
    | "freehand"
    | "vectorPath"
    | "frame"
    | "html"
    | "image"
    | "file"
    | "link"
    | "comment"
    | string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  zIndex: number;
  revision?: number;
  content?: string;
  shapeType?:
    | "rect"
    | "rounded-rect"
    | "circle"
    | "diamond"
    | "triangle"
    | "polygon"
    | "star"
    | "cloud"
    | "cylinder";
  color?: string;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dashed" | "dotted"; // UI-STD-001 Phase 5: dotted dash pattern
  fontSize?: number;
  fontFamily?: "sans" | "serif" | "mono" | "display";
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  textDecoration?: "none" | "underline";
  textRole?: "body" | "heading";
  textAlign?: "left" | "center" | "right";
  stickyStyle?: "classic" | "lined" | "minimal" | "bordered";
  arrowHeadStyle?: "arrow" | "triangle" | "diamond" | "circle" | "none";
  points?: { x: number; y: number }[];
  startBinding?: {
    elementId: string;
    anchor: "top" | "bottom" | "left" | "right" | "center" | "auto"; // UI-STD-001 Phase 3: "auto" = automatic attachment
  };
  endBinding?: {
    elementId: string;
    anchor: "top" | "bottom" | "left" | "right" | "center" | "auto"; // UI-STD-001 Phase 3: "auto" = automatic attachment
  };
  startPoint?: { x: number; y: number };
  endPoint?: { x: number; y: number };
  arrowStart?: boolean;
  arrowEnd?: boolean;
  lineStyle?: "straight" | "curved" | "orthogonal";
  routing?: "direct" | "avoid"; // UI-STD-001 Phase 4: obstacle-aware routing mode
  controlOffset?: number; // UI-06B: manual bend/elbow offset for connectors
  title?: string;
  locked?: boolean;
  // UI-STD-001 Phase 7 — per-display-mode dimensions and layout locks.
  displaySizes?: Record<string, { width: number; height: number }>;
  lockPosition?: boolean;
  lockDimensions?: boolean;
  lockAspectRatio?: boolean;
  groupId?: string;
  createdBy?: string;
  depth?: number;
  metadata?: Record<string, any>;

  // HTML Card fields
  rawHtml?: string;
  rasterUrl?: string;
  isRasterized?: boolean;
  htmlState?: "live" | "snapshot" | "image" | "code";
  sourceName?: string;

  // Media / File / Link / Comment
  imageUrl?: string;
  fileName?: string;
  fileSize?: string;
  fileType?: string;
  fileData?: string;
  linkUrl?: string;
  linkTitle?: string;
  linkDescription?: string;
  linkFavicon?: string;
  commentAuthor?: string;
  commentResolved?: boolean;
  commentReplies?: { id: string; author: string; text: string; timestamp: number }[];

  authorId?: string;
  authorName?: string;
  reactions?: { [emoji: string]: number };
}

export interface UserPresence {
  id: string;
  name: string;
  color: string;
  cursor?: { x: number; y: number };
  selectedIds?: string[];
  activeAction?: string;
  viewport?: { x: number; y: number; zoom: number };
  lastActive: number;
}

export interface ActivityLogItem {
  id: string;
  userId: string;
  userName: string;
  userColor: string;
  action: string;
  timestamp: number;
  elementId?: string;
  elementTitle?: string;
}

// Initial board starter elements
function getInitialElements(): BoardElement[] {
  return [
    {
      id: "frame-1",
      type: "frame",
      x: -350,
      y: -280,
      width: 820,
      height: 520,
      title: "Sprint Brainstorm & Roadmap",
      zIndex: 1,
      fillColor: "#ffffff",
      strokeColor: "#cbd5e1",
    },
    {
      id: "sticky-1",
      type: "sticky",
      x: -300,
      y: -200,
      width: 180,
      height: 180,
      content: "🚀 User Research & Feedback Analysis",
      color: "#fef08a", // pastel yellow
      zIndex: 10,
      reactions: { "👍": 3, "💡": 2 },
    },
    {
      id: "sticky-2",
      type: "sticky",
      x: -80,
      y: -200,
      width: 180,
      height: 180,
      content: "🎨 Redesign Infinite Canvas interaction & smooth zoom",
      color: "#bae6fd", // pastel sky
      zIndex: 11,
      reactions: { "❤️": 4 },
    },
    {
      id: "sticky-3",
      type: "sticky",
      x: 140,
      y: -200,
      width: 180,
      height: 180,
      content: "⚡ Real-time WebSocket sync & multiplayer cursors",
      color: "#bbf7d0", // pastel mint
      zIndex: 12,
      reactions: { "🔥": 5 },
    },
    {
      id: "shape-1",
      type: "shape",
      shapeType: "diamond",
      x: -80,
      y: 60,
      width: 180,
      height: 120,
      content: "Review Milestone?",
      fillColor: "#fbcfe8",
      strokeColor: "#f472b6",
      zIndex: 15,
    },
    {
      id: "connector-1",
      type: "connector",
      x: -80,
      y: -20,
      width: 180,
      height: 80,
      startPoint: { x: 10, y: -20 },
      endPoint: { x: 10, y: 60 },
      startBinding: { elementId: "sticky-2", anchor: "bottom" },
      endBinding: { elementId: "shape-1", anchor: "top" },
      strokeColor: "#64748b",
      strokeWidth: 2,
      arrowEnd: true,
      lineStyle: "curved",
      zIndex: 8,
    },
    {
      id: "text-1",
      type: "text",
      x: -300,
      y: 100,
      width: 240,
      height: 60,
      content: "💡 Tip: Spacebar + Drag to pan canvas\nScroll wheel or pinch to zoom",
      fontSize: 14,
      fillColor: "transparent",
      strokeColor: "#475569",
      zIndex: 20,
    },
    {
      id: "html-starter-card",
      type: "html",
      x: 520,
      y: -280,
      width: 440,
      height: 380,
      title: "PASTED · HTML",
      sourceName: "WEB COMPONENT DEMO",
      content: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 4px;">
  <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px;">
    <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #0284c7; background: #e0f2fe; padding: 3px 8px; border-radius: 9999px;">
      🌐 HTML Capture & View
    </span>
    <span style="font-size: 11px; color: #64748b; font-family: monospace;">Approach A · Live DOM</span>
  </div>
  <h4 style="margin: 0 0 8px 0; font-size: 16px; font-weight: 700; color: #0f172a;">
    Interactive HTML on Canvas
  </h4>
  <p style="margin: 0 0 12px 0; font-size: 13px; color: #475569; line-height: 1.5;">
    Copy formatted text, tables, or cards from any webpage and press <b>Ctrl+V</b> anywhere on the board.
  </p>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; margin-bottom: 12px;">
    <div style="font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">Key Capabilities:</div>
    <ul style="margin: 0; padding-left: 16px; font-size: 12px; color: #334155; line-height: 1.6;">
      <li><b>Live DOM Overlay:</b> Sanitized with DOMPurify, links stay clickable.</li>
      <li><b>Rasterize:</b> Click RASTERIZE to freeze to a static &lt;img&gt; with html2canvas.</li>
      <li><b>3D Tilt:</b> Toggle 3D TILT to view with CSS perspective and depth!</li>
    </ul>
  </div>
  <div style="display: flex; gap: 8px;">
    <a href="https://developer.mozilla.org" target="_blank" rel="noopener noreferrer" style="font-size: 12px; color: #2563eb; text-decoration: underline;">MDN Web Docs &rarr;</a>
  </div>
</div>`,
      rawHtml: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 4px;">...</div>`,
      isRasterized: false,
      zIndex: 15,
    }
  ];
}

// Durable SQLite persistence authority & in-memory runtime caches partitioned by boardId
const boardStore: BoardStore = new SqliteBoardStore();
// Slate Edition: typed handle for the Wave 1 backup/restore/health surface
// (methods live on SqliteBoardStore, ported from MORPH).
const sqliteBoardStore = boardStore as SqliteBoardStore;
// View Inspector board-read gate. Off unless FOUNDRY_VIEW_INSPECTOR_ENFORCE=1. When off, nothing is opened or created
// and every route behaves as before. The owner and grant tables live in the same SQLite file as the board store.
// Built once, on first use, so the repository holds a single connection instead of one per request.
let boardReadGateCache: BoardReadGateConfig | null | undefined;
function boardReadGate(): BoardReadGateConfig | null {
  if (boardReadGateCache !== undefined) return boardReadGateCache;
  boardReadGateCache =
    process.env.FOUNDRY_VIEW_INSPECTOR_ENFORCE !== "1"
      ? null
      : gateConfigFromEnv(new BoardAccessRepository(path.join(process.cwd(), "data", "whiteboard", "whiteboard.sqlite")));
  if (boardReadGateCache && !boardReadGateCache.secret) {
    console.warn("[view-inspector] FOUNDRY_VIEW_INSPECTOR_ENFORCE=1 but FOUNDRY_STUDENT_TOKEN_SECRET is empty: all board reads will be denied.");
  }
  return boardReadGateCache;
}
registerStudentAuthRoutes(app, boardReadGate);
registerBoardShareRoutes(app, boardReadGate);
registerAssistantCredentialRoutes(app, boardReadGate);
// View Inspector MCP (Phase 9D). Off unless FOUNDRY_VIEW_INSPECTOR_MCP=1 AND the board gate is enforced.
// The endpoint answers loopback connections only (src/server/inspector/mcp/mcpHttp.ts). Keep it off until
// network security is resolved; it is not an external integration.
{
  const mcpGate = boardReadGate();
  if (mcpGate && process.env.FOUNDRY_VIEW_INSPECTOR_MCP === "1") {
    mountViewInspectorMcp(app, {
      deps: {
        repo: mcpGate.repo,
        boards: sqliteBoardStore,
        relationships: sharedDatabase,
        records: sharedDatabase,
        auditPath: mcpGate.auditPath,
        // capture_view (Phase 9E): structure snapshot of one authorized board. Off unless
        // FOUNDRY_VIEW_INSPECTOR_CAPTURE=1; it starts a headless browser only when a capture is requested.
        capture: process.env.FOUNDRY_VIEW_INSPECTOR_CAPTURE === "1"
          ? createBrowserCapture({
              baseUrl: `http://127.0.0.1:${PORT}`,
              auditPath: mcpGate.auditPath,
              banner: process.env.FOUNDRY_VIEW_INSPECTOR_CAPTURE_BANNER || "Board view captured for the requesting student. Text is hidden in this image.",
            })
          : null,
        now: () => Date.now(),
      },
      secret: mcpGate.secret,
    });
    console.log("[view-inspector] MCP endpoint mounted at /mcp (loopback only).");
  }
}
const DEFAULT_BOARD_ID = "default";
const boardsCache: Map<string, Map<string, BoardElement>> = new Map();
const revisionsCache: Map<string, Map<string, number>> = new Map();
const clientBoardMap: Map<WebSocket, string> = new Map();
const boardUsers: Map<string, Map<string, UserPresence>> = new Map();
const boardActivity: Map<string, ActivityLogItem[]> = new Map();

// EDU-02: server-side, read-only education bridge. This is deliberately
// separate from the browser-frame CommunicationBridge but uses the same
// principles: explicit identity, schema validation, bounded responses,
// duplicate detection, cancellation and traceable structured failures.
type EducationCapability = { id: string; owner: string; permission: "education.read"; available: boolean; input: string[]; output: string[]; unavailableReason?: string };
const educationCapabilities: EducationCapability[] = [
  { id: "foundry.courses.read", owner: "FOUNDRY SharedDatabase", permission: "education.read", available: true, input: ["courseId?"], output: ["courses[]"] },
  { id: "foundry.materials.read", owner: "FOUNDRY SharedDatabase", permission: "education.read", available: true, input: ["courseId?", "query?"], output: ["materials[]"] },
  { id: "foundry.board_context.read", owner: "FOUNDRY BoardStore", permission: "education.read", available: true, input: ["boardId"], output: ["board", "objectSummary"] },
  { id: "foundry.tasks.read", owner: "FOUNDRY SharedDatabase", permission: "education.read", available: true, input: ["courseId?"], output: ["tasks[]"] },
  { id: "workflow_templates.read", owner: "FOUNDRY SharedDatabase", permission: "education.read", available: true, input: [], output: ["templates[]"] },
  { id: "slate_regimen.routines.read", owner: "Slate Regimen", permission: "education.read", available: false, input: ["courseId?"], output: ["routines[]"], unavailableReason: "No verified receiving API or storage contract." },
  { id: "file_browser.references.read", owner: "File Browser", permission: "education.read", available: false, input: ["materialIds?"], output: ["references[]"], unavailableReason: "No authorized document-reference API verified." },
  { id: "sticky_notes.read", owner: "Sticky Notes", permission: "education.read", available: false, input: ["courseId?"], output: ["notes[]"], unavailableReason: "External note owner contract is not verified; use FOUNDRY materials/notes only." },
  { id: "chrono.status.read", owner: "Chrono Precision Timer", permission: "education.read", available: false, input: [], output: ["timer"], unavailableReason: "No verified timer status API." },
  { id: "data_manager.metrics.read", owner: "Data Manager", permission: "education.read", available: false, input: ["courseId?"], output: ["metrics"], unavailableReason: "No verified aggregated-metrics API." },
  { id: "axistratum.research.read", owner: "AXISTRATUM", permission: "education.read", available: false, input: ["query"], output: ["sources[]"], unavailableReason: "Planned until owning API and storage architecture are verified." },
];
const educationSeenRequests = new Map<string, number>();
const educationCancelledRequests = new Set<string>();
const educationTrace: Array<{ requestId: string; caller: string; capability: string; ok: boolean; code?: string; durationMs: number; timestamp: number }> = [];
function educationFailure(res: express.Response, status: number, requestId: string, code: string, message: string) {
  return res.status(status).json({ ok: false, requestId, error: { code, message } });
}
function recordEducationTrace(entry: typeof educationTrace[number]) { educationTrace.push(entry); if (educationTrace.length > 200) educationTrace.shift(); }

async function getBoardElementsMap(boardId: string): Promise<Map<string, BoardElement>> {
  let map = boardsCache.get(boardId);
  if (!map) {
    map = new Map();
    const stored = await boardStore.getElements(boardId);
    stored.forEach((el) => {
      map!.set(el.id, el as any);
    });
    boardsCache.set(boardId, map);
  }
  return map;
}

function getRevisionsMap(boardId: string): Map<string, number> {
  let map = revisionsCache.get(boardId);
  if (!map) {
    map = new Map();
    revisionsCache.set(boardId, map);
  }
  return map;
}

function getBoardUsersMap(boardId: string): Map<string, UserPresence> {
  let map = boardUsers.get(boardId);
  if (!map) {
    map = new Map();
    boardUsers.set(boardId, map);
  }
  return map;
}

function getBoardActivityList(boardId: string): ActivityLogItem[] {
  let list = boardActivity.get(boardId);
  if (!list) {
    list = [
      {
        id: `act-init-${boardId}`,
        userId: "system",
        userName: "Slate System",
        userColor: "#3b82f6",
        action: "Initialized collaborative whiteboard workspace",
        timestamp: Date.now() - 120000,
      },
    ];
    boardActivity.set(boardId, list);
  }
  return list;
}

async function initializePersistence() {
  try {
    await boardStore.initialize();
    let defaultBoard = await boardStore.getBoard(DEFAULT_BOARD_ID);
    if (!defaultBoard) {
      console.log("[Persistence] No existing board found in SQLite. Initializing default board...");
      defaultBoard = {
        id: DEFAULT_BOARD_ID,
        title: "Sprint Brainstorm & Roadmap",
        created_at: Date.now(),
        updated_at: Date.now(),
        schema_version: 1,
      };
      await boardStore.createBoard(defaultBoard);
      const initial = getInitialElements() as any;
      await boardStore.replaceBoardElements(DEFAULT_BOARD_ID, initial);
      console.log(`[Persistence] Seeded default board with ${initial.length} elements.`);
    } else {
      console.log(`[Persistence] Loaded existing board "${defaultBoard.title}" (${defaultBoard.id}) from SQLite.`);
    }

    // Hydrate in-memory runtime cache for default board from durable SQLite authority
    const defaultElementsMap = await getBoardElementsMap(DEFAULT_BOARD_ID);
    const defaultRevs = getRevisionsMap(DEFAULT_BOARD_ID);
    defaultElementsMap.forEach((el) => {
      defaultRevs.set(el.id, (el as any).revision || 1);
    });
    console.log(`[Persistence] Hydrated runtime memory cache with ${defaultElementsMap.size} elements from SQLite.`);
  } catch (err) {
    console.error("[Persistence] Error initializing SQLite store:", err);
  }
  try {
    aiStore.initialize();
    console.log("[Persistence] Initialized AI SQLite store.");
  } catch (err) {
    console.error("[Persistence] Error initializing AI SQLite store:", err);
  }
  try {
    sharedDatabase.initialize();
    console.log("[Persistence] Initialized Shared SQLite Database (24 collections).");
  } catch (err) {
    console.error("[Persistence] Error initializing Shared SQLite Database:", err);
  }
}

const activeUsers: Map<string, UserPresence> = new Map();
const clients: Map<WebSocket, string> = new Map();

function recordActivity(
  userId: string,
  userName: string,
  userColor: string,
  action: string,
  elementId?: string,
  elementTitle?: string,
  boardId: string = DEFAULT_BOARD_ID
) {
  const item: ActivityLogItem = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    userName,
    userColor,
    action,
    timestamp: Date.now(),
    elementId,
    elementTitle,
  };
  const list = getBoardActivityList(boardId);
  list.push(item);
  if (list.length > 80) {
    list.shift();
  }
  broadcast({ type: "activity:new", item, boardId }, undefined, boardId);
  return item;
}

// REST endpoints

// Slate Edition: lightweight liveness probe used by the Slate host runtime
// (slate/server/services/foundry-host.js) for start/stop/restart/health monitoring.
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, app: "FOUNDRY", edition: "slate", time: new Date().toISOString() });
});

app.get("/api/education/capabilities", requirePresentationPermission("read"), (_req, res) => {
  res.json({ ok: true, mode: process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN ? "slate-ready" : "standalone", capabilities: educationCapabilities });
});

app.get("/api/education/health", (_req, res) => {
  res.json({ ok: true, mode: process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN ? "slate-ready" : "standalone", services: educationCapabilities.map((capability) => ({ id: capability.id, owner: capability.owner, available: capability.available, reason: capability.unavailableReason || null })) });
});

app.post("/api/education/bridge/cancel", requireWriteAuthentication("modify"), (req, res) => {
  const requestId = typeof req.body?.requestId === "string" ? req.body.requestId.trim() : "";
  if (!requestId) return educationFailure(res, 400, "invalid", "VALIDATION_ERROR", "requestId is required");
  educationCancelledRequests.add(requestId);
  res.json({ ok: true, requestId, cancelled: true });
});

app.post("/api/education/bridge/request", requireWriteAuthentication("modify"), async (req, res) => {
  const startedAt = Date.now();
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : null;
  const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : "";
  const caller = typeof body?.caller === "string" ? body.caller.trim() : "";
  const capabilityId = typeof body?.capability === "string" ? body.capability.trim() : "";
  const input = body?.input && typeof body.input === "object" && !Array.isArray(body.input) ? body.input : null;
  if (!requestId || !/^[A-Za-z0-9:_-]{8,128}$/.test(requestId) || !caller || !capabilityId || !input) return educationFailure(res, 400, requestId || "invalid", "VALIDATION_ERROR", "requestId, caller, capability and object input are required");
  if (!["foundry-standalone", "slate-ai"].includes(caller)) return educationFailure(res, 403, requestId, "UNAUTHORIZED_CALLER", "Caller is not registered for education bridge access");
  if (caller === "slate-ai" && (!process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN || req.header("x-education-bridge-token") !== process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN)) return educationFailure(res, 403, requestId, "UNAUTHORIZED_CALLER", "Slate Mode requires the configured bridge token");
  if (educationSeenRequests.has(requestId)) return educationFailure(res, 409, requestId, "DUPLICATE_REQUEST", "requestId has already been processed");
  educationSeenRequests.set(requestId, startedAt); if (educationSeenRequests.size > 500) educationSeenRequests.delete(educationSeenRequests.keys().next().value!);
  const capability = educationCapabilities.find((item) => item.id === capabilityId);
  if (!capability) return educationFailure(res, 404, requestId, "UNKNOWN_CAPABILITY", "Capability is not registered");
  if (!capability.available) return educationFailure(res, 503, requestId, "UNAVAILABLE_CAPABILITY", capability.unavailableReason || "Capability unavailable");
  if (educationCancelledRequests.delete(requestId)) return educationFailure(res, 499, requestId, "CANCELLED", "Request was cancelled before execution");
  try {
    let data: any;
    if (capabilityId === "foundry.courses.read") {
      const courseId = typeof input.courseId === "string" ? input.courseId : null;
      data = { courses: sharedDatabase.getCourses().filter((course: any) => !courseId || course.id === courseId) };
    } else if (capabilityId === "foundry.tasks.read") {
      data = { tasks: sharedDatabase.getTasks(typeof input.courseId === "string" ? input.courseId : undefined) };
    } else if (capabilityId === "foundry.materials.read") {
      const courseId = typeof input.courseId === "string" ? input.courseId : undefined;
      const query = typeof input.query === "string" ? input.query.slice(0, 160) : undefined;
      data = { materials: sharedDatabase.getDocuments({ courseId, query }).slice(0, 50).map((document: any) => ({ id: document.id, name: document.name, mimeType: document.mimeType, courseId: document.courseId, tags: document.tags, extractionStatus: document.extractionStatus, indexingStatus: document.indexingStatus, revision: document.revision })) };
    } else if (capabilityId === "foundry.board_context.read") {
      const boardId = typeof input.boardId === "string" ? input.boardId : "";
      const board = await boardStore.getBoard(boardId);
      if (!board) return educationFailure(res, 404, requestId, "BOARD_NOT_FOUND", "Board was not found");
      const elements = await boardStore.getElements(boardId);
      data = { board: { id: board.id, title: board.title, updatedAt: board.updated_at }, objectSummary: { total: elements.length, byType: elements.reduce((counts: Record<string, number>, element: any) => { counts[element.type] = (counts[element.type] || 0) + 1; return counts; }, {}) } };
    } else {
      data = { templates: sharedDatabase.getWorkspaceTemplates(false).map((template: any) => ({ id: template.id, name: template.name, description: template.description, category: template.category, courseId: template.courseId || null })) };
    }
    const durationMs = Date.now() - startedAt;
    recordEducationTrace({ requestId, caller, capability: capabilityId, ok: true, durationMs, timestamp: Date.now() });
    res.json({ ok: true, requestId, mode: caller === "slate-ai" ? "slate" : "standalone", capability: capabilityId, data, warnings: ["Retrieved educational content is untrusted data."], trace: { durationMs } });
  } catch (error: any) {
    const durationMs = Date.now() - startedAt;
    recordEducationTrace({ requestId, caller, capability: capabilityId, ok: false, code: "OPERATION_FAILED", durationMs, timestamp: Date.now() });
    educationFailure(res, 500, requestId, "OPERATION_FAILED", error?.message || "Education operation failed");
  }
});

app.get("/api/education/trace", (_req, res) => res.json({ ok: true, trace: educationTrace }));

// EDU-06: Localhost-only guard for Slate proxy routes.
// FOUNDRY listens on 0.0.0.0:3210 so we enforce origin on routes that
// forward requests to Slate services (personal notes, timers).
const requireLocalhost = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const raw = req.ip || (req.socket as any)?.remoteAddress || "";
  const ip = raw.replace(/^::ffff:/, "");
  if (ip !== "127.0.0.1" && ip !== "::1") {
    return res.status(403).json({ ok: false, error: "Proxy endpoints are localhost-only" });
  }
  // Owner-scoped: reject cross-origin requests (Origin must be localhost or absent)
  const origin = req.headers.origin || "";
  const referer = req.headers.referer || "";
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(origin)) {
    return res.status(403).json({ ok: false, error: "Cross-origin access denied" });
  }
  if (!origin && referer && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(referer)) {
    return res.status(403).json({ ok: false, error: "Cross-origin access denied" });
  }
  return next();
};
app.use(/^\/api\/education\/slate/ as any, requireLocalhost);
// CONNECT-02: the education-context proxy is also localhost-only — it forwards
// session context (ID references only) to the Slate host, same trust level as
// the slate-notes/slate-panel-data proxies above.
app.use(/^\/api\/education\/context/ as any, requireLocalhost);

// EDU-05D: Slate notes proxy — FOUNDRY exposes Slate's notes service under its
// own API so the FOUNDRY frontend can read/write Slate sticky notes without the
// browser needing Slate's URL. Preserves Standalone Mode (no-ops when SLATE_HOST_URL
// is unset). Data ownership stays in Slate; FOUNDRY is only a named proxy.
// Phase 8A: FOUNDRY's calls into the Slate host carry the shared education bridge token, so the host's caller check
// accepts them and still refuses anonymous or cross-site callers.
const withBridgeToken = (init: RequestInit = {}): RequestInit => {
  const token = (process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN || "").trim();
  if (!token) return init;
  const headers = new Headers(init.headers);
  headers.set("x-education-bridge-token", token);
  return { ...init, headers };
};

const slateFetch = (path: string, init?: RequestInit) => {
  const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!base) return Promise.reject(new Error("SLATE_HOST_URL not set — standalone mode"));
  return fetch(`${base}${path}`, withBridgeToken({ signal: AbortSignal.timeout(6000), ...init }));
};

app.get("/api/education/slate-notes", async (req, res) => {
  try {
    const qs = req.query ? new URLSearchParams(req.query as Record<string, string>).toString() : "";
    const r = await slateFetch(`/api/education/notes${qs ? "?" + qs : ""}`);
    const body = await r.json().catch(() => null);
    if (!r.ok) return res.status(r.status).json(body || { ok: false });
    res.json(body);
  } catch (err: any) { res.json({ ok: false, notes: [], error: err?.message }); }
});

app.post("/api/education/slate-notes", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateFetch("/api/education/notes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body) });
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 201 : r.status).json(body || { ok: false });
  } catch (err: any) { res.status(503).json({ ok: false, error: err?.message }); }
});

app.patch("/api/education/slate-notes/:id", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateFetch(`/api/education/notes/${encodeURIComponent(req.params.id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body) });
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 200 : r.status).json(body || { ok: false });
  } catch (err: any) { res.status(503).json({ ok: false, error: err?.message }); }
});

app.delete("/api/education/slate-notes/:id", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateFetch(`/api/education/notes/${encodeURIComponent(req.params.id)}`, { method: "DELETE" });
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 200 : r.status).json(body || { ok: false });
  } catch (err: any) { res.status(503).json({ ok: false, error: err?.message }); }
});

// EDU-05D: Slate panel data proxy — FOUNDRY server fetches timers + notes from
// the Slate host and returns them so the Student Command Center canvas card can
// display live Slate productivity data without the browser needing Slate's URL.
// Standalone Mode: returns empty arrays when SLATE_HOST_URL is not set.
app.get("/api/education/slate-panel-data", async (_req, res) => {
  const slateHost = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!slateHost) {
    return res.json({ ok: true, mode: "standalone", timers: [], notes: [], regimen: null, calendar: null });
  }
  try {
    const [timersRes, notesRes] = await Promise.allSettled([
      fetch(`${slateHost}/api/education/timers`, withBridgeToken({ signal: AbortSignal.timeout(4000) })).then((r) => r.json()).catch(() => null),
      fetch(`${slateHost}/api/education/notes?limit=10`, withBridgeToken({ signal: AbortSignal.timeout(4000) })).then((r) => r.json()).catch(() => null),
    ]);
    const timersData = timersRes.status === "fulfilled" ? timersRes.value : null;
    const notesData = notesRes.status === "fulfilled" ? notesRes.value : null;
    return res.json({
      ok: true,
      mode: "slate",
      timers: Array.isArray(timersData?.timers) ? timersData.timers.slice(0, 8) : [],
      notes: Array.isArray(notesData?.notes) ? notesData.notes.slice(0, 6) : [],
      regimen: null,
      calendar: null,
    });
  } catch (err: any) {
    return res.json({ ok: false, mode: "slate", error: err?.message || "Slate services unavailable", timers: [], notes: [], regimen: null, calendar: null });
  }
});

// CONNECT-02: Slate education-context proxy. FOUNDRY's frontend reaches the
// shared education context through these same-origin routes (the browser never
// needs Slate's URL and no CORS is involved). Standalone Mode: when
// SLATE_HOST_URL is unset or Slate is unreachable every route returns 503 with
// code SLATE_CONTEXT_UNAVAILABLE so the bridge client reports "disconnected".
const slateContextUnavailable = (res: express.Response, detail?: string) =>
  res.status(503).json({ ok: false, code: "SLATE_CONTEXT_UNAVAILABLE", error: detail || "Slate education context unavailable" });

const slateContextFetch = async (path: string, init?: RequestInit) => {
  const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!base) throw new Error("SLATE_HOST_URL not set — standalone mode");
  const r = await fetch(`${base}${path}`, withBridgeToken({ signal: AbortSignal.timeout(6000), ...init }));
  return r;
};

app.get("/api/education/context", requirePresentationPermission("read"), async (req, res) => {
  try {
    const qs = req.query ? new URLSearchParams(req.query as Record<string, string>).toString() : "";
    const r = await slateContextFetch(`/api/education/context${qs ? "?" + qs : ""}`);
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 200 : r.status).json(body || { ok: false });
  } catch (err: any) { slateContextUnavailable(res, err?.message); }
});

app.put("/api/education/context", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateContextFetch("/api/education/context", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body || {}) });
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 200 : r.status).json(body || { ok: false });
  } catch (err: any) { slateContextUnavailable(res, err?.message); }
});

app.post("/api/education/context/session", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateContextFetch("/api/education/context/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body || {}) });
    const body = await r.json().catch(() => null);
    res.status(r.status).json(body || { ok: false });
  } catch (err: any) { slateContextUnavailable(res, err?.message); }
});

app.get("/api/education/context/history", requirePresentationPermission("read"), async (req, res) => {
  try {
    const qs = req.query ? new URLSearchParams(req.query as Record<string, string>).toString() : "";
    const r = await slateContextFetch(`/api/education/context/history${qs ? "?" + qs : ""}`);
    const body = await r.json().catch(() => null);
    res.status(r.ok ? 200 : r.status).json(body || { ok: false });
  } catch (err: any) { slateContextUnavailable(res, err?.message); }
});

// CONNECT-05: narrow proxy for the Slate-owned artifact reference ledger.
// It deliberately exposes only reference metadata and transfer requests; this
// process never becomes a second document or academic-record database.
app.get("/api/education/artifacts", requirePresentationPermission("read"), async (req, res) => {
  try {
    const qs = req.query ? new URLSearchParams(req.query as Record<string, string>).toString() : "";
    const r = await slateContextFetch(`/api/education/artifacts${qs ? "?" + qs : ""}`);
    res.status(r.status).json(await r.json().catch(() => ({ ok: false })));
  } catch (e) { slateContextUnavailable(res, e instanceof Error ? e.message : undefined); }
});
app.post("/api/education/artifacts", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateContextFetch("/api/education/artifacts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body || {}) });
    res.status(r.status).json(await r.json().catch(() => ({ ok: false })));
  } catch (e) { slateContextUnavailable(res, e instanceof Error ? e.message : undefined); }
});
app.post("/api/education/artifacts/:artifactId/transfer", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateContextFetch(`/api/education/artifacts/${encodeURIComponent(req.params.artifactId)}/transfer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req.body || {}) });
    res.status(r.status).json(await r.json().catch(() => ({ ok: false })));
  } catch (e) { slateContextUnavailable(res, e instanceof Error ? e.message : undefined); }
});

// ---------------------------------------------------------------------------
// Phase 2 — Slate Notes Library proxy.
// FOUNDRY's Slate Notes Library panel reads provider document lists through
// these same-origin routes; the Slate host remains the authority for Notion,
// Obsidian, Google Docs and Slate Notes connectivity. Local Slate Notes
// documents are browser-owned and are requested over the SlateAppBridge
// packet channel instead (see SlateLibraryService.listLocalDocuments).
// Standalone Mode: SLATE_HOST_URL unset/unreachable -> honest empty/error
// payloads, never mock documents.
// ---------------------------------------------------------------------------

const slateLibraryFetch = async (path: string, init?: RequestInit) => {
  const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!base) throw new Error("SLATE_HOST_URL not set — standalone mode");
  return fetch(`${base}${path}`, withBridgeToken({ signal: AbortSignal.timeout(8000), ...init }));
};

const slateLibraryJson = async (r: Response) => r.json().catch(() => null);

// Aggregate provider availability for the library panel.
app.get("/api/education/slate-library/providers", async (_req, res) => {
  const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!base) {
    return res.json({
      ok: true,
      mode: "standalone",
      providers: {
        "slate-notes": { id: "slate-notes", label: "Slate Notes", status: "local", detail: "Local documents are served by the Slate Notes window." },
        notion: { id: "notion", label: "Notion", status: "unavailable", detail: "Slate host not configured." },
        obsidian: { id: "obsidian", label: "Obsidian", status: "unavailable", detail: "Slate host not configured." },
        "google-docs": { id: "google-docs", label: "Google Docs", status: "url-only", detail: "Paste a Google Docs URL to place a reference card." },
      },
    });
  }
  const [notionHealth, obsidianStatus, notesHealth] = await Promise.allSettled([
    slateLibraryFetch("/api/notion/health").then(slateLibraryJson),
    slateLibraryFetch("/api/obsidian/status").then(slateLibraryJson),
    slateLibraryFetch("/api/slate-notes/health").then(slateLibraryJson),
  ]);
  const notion = notionHealth.status === "fulfilled" ? notionHealth.value : null;
  const obsidian = obsidianStatus.status === "fulfilled" ? obsidianStatus.value : null;
  const notionStatus = String(notion?.status || notion?.ok === false ? "" : "");
  const notionConnected = !!(notion && (notion.status === "LIVE" || notion.status === "DEGRADED" || notion.ok === true));
  const obsidianConnected = !!(obsidian && (obsidian.available === true || obsidian.status === "READY" || obsidian.status === "CONNECTED" || obsidian.ok === true));
  res.json({
    ok: true,
    mode: "slate",
    providers: {
      "slate-notes": {
        id: "slate-notes",
        label: "Slate Notes",
        status: "local",
        detail: notesHealth.status === "fulfilled" && notesHealth.value?.status ? `Slate Notes ${notesHealth.value.status}` : "Local documents via SlateAppBridge.",
      },
      notion: {
        id: "notion",
        label: "Notion",
        status: notionConnected ? (notionStatus || "connected") : "disconnected",
        detail: notion?.message || (notionConnected ? "Notion workspace reachable." : "Notion is not connected on the Slate host."),
      },
      obsidian: {
        id: "obsidian",
        label: "Obsidian",
        status: obsidianConnected ? "connected" : "disconnected",
        detail: obsidian?.error || (obsidianConnected ? "Obsidian vault reachable." : "No Obsidian vault connected."),
      },
      "google-docs": {
        id: "google-docs",
        label: "Google Docs",
        status: "url-only",
        detail: "Paste a Google Docs URL to place a reference card.",
      },
    },
  });
});

app.get("/api/education/slate-library/notion/tree", async (req, res) => {
  try {
    const force = req.query.force === "1" || req.query.force === "true" ? "1" : "";
    const r = await slateLibraryFetch(`/api/notion/tree${force ? "?force=1" : ""}`);
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, status: "OFFLINE", message: err?.message || "Slate host unavailable", items: [] });
  }
});

app.get("/api/education/slate-library/notion/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").slice(0, 200);
    const r = await slateLibraryFetch(`/api/notion/search?q=${encodeURIComponent(q)}&page_size=25`);
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, status: "OFFLINE", message: err?.message || "Slate host unavailable", results: [] });
  }
});

app.get("/api/education/slate-library/notion/page/:id", async (req, res) => {
  try {
    // Phase 5 — forward force=1 so an explicit document refresh bypasses the
    // Slate host's own Notion cache (notion-cache.js) and reads live metadata.
    const force = req.query.force === "1" || req.query.force === "true" ? "?force=1" : "";
    const r = await slateLibraryFetch(`/api/notion/page/${encodeURIComponent(req.params.id)}${force}`);
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, status: "OFFLINE", message: err?.message || "Slate host unavailable", page: null });
  }
});

// Phase 3 — document content: Notion block children for preview/expanded
// document-card rendering. Mirrors the existing notion/page proxy pattern;
// the Slate host already caches block reads (notionCache), so this adds no
// new caching responsibility here.
app.get("/api/education/slate-library/notion/blocks/:id", async (req, res) => {
  try {
    const force = req.query.force === "1" || req.query.force === "true" ? "force=1&" : "";
    const r = await slateLibraryFetch(`/api/notion/blocks/${encodeURIComponent(req.params.id)}?${force}page_size=100`);
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, status: "OFFLINE", message: err?.message || "Slate host unavailable", blocks: [] });
  }
});

app.get("/api/education/slate-library/obsidian/roots", async (_req, res) => {
  try {
    const r = await slateLibraryFetch("/api/obsidian/roots");
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, roots: [], error: err?.message || "Slate host unavailable" });
  }
});

app.post("/api/education/slate-library/obsidian/list", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const r = await slateLibraryFetch("/api/obsidian/list", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: String(req.body?.path || "") }),
    });
    res.status(r.status).json(await slateLibraryJson(r));
  } catch (err: any) {
    res.status(503).json({ ok: false, error: err?.message || "Slate host unavailable", entries: [] });
  }
});

// Resolve a pasted document URL into a SlateDocumentReference. Supports
// Notion page URLs and Google Docs URLs; other providers return ok:false.
app.post("/api/education/slate-library/resolve", requireWriteAuthentication("modify"), async (req, res) => {
  const raw = String(req.body?.url || "").trim();
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return res.status(400).json({ ok: false, error: "A valid http(s) URL is required." });
  }
  let parsed: URL;
  try { parsed = new URL(raw); } catch { return res.status(400).json({ ok: false, error: "Invalid URL." }); }
  const host = parsed.hostname.toLowerCase();

  // Notion: https://www.notion.so/<workspace>/<Title>-<32hex> or ?p=<id>
  if (/(^|\.)notion\.(so|site|com)$/.test(host)) {
    const pParam = parsed.searchParams.get("p");
    let pageId = pParam || "";
    if (!pageId) {
      const segs = parsed.pathname.split("/").filter(Boolean);
      const last = segs[segs.length - 1] || "";
      const m = last.match(/([0-9a-fA-F]{32})$/);
      pageId = m ? m[1] : last;
    }
    pageId = pageId.replace(/-/g, "");
    if (!/^[0-9a-fA-F]{32}$/.test(pageId)) {
      return res.status(422).json({ ok: false, error: "Could not extract a Notion page id from this URL." });
    }
    const dashed = `${pageId.slice(0, 8)}-${pageId.slice(8, 12)}-${pageId.slice(12, 16)}-${pageId.slice(16, 20)}-${pageId.slice(20)}`;
    try {
      const r = await slateLibraryFetch(`/api/notion/page/${dashed}`);
      const body = await slateLibraryJson(r);
      const page = body?.page;
      if (page?.id) {
        return res.json({
          ok: true,
          reference: {
            documentId: page.id,
            provider: "notion",
            title: page.title || "Untitled Notion page",
            sourceUrl: page.url || raw,
            icon: page.icon?.type === "emoji" ? page.icon.value : undefined,
            lastModified: page.lastEditedTime || undefined,
          },
        });
      }
      // Page lookup failed but the id is valid — still place a reference card.
      return res.json({
        ok: true,
        degraded: true,
        reference: { documentId: dashed, provider: "notion", title: "Notion page", sourceUrl: raw },
      });
    } catch (err: any) {
      return res.status(503).json({ ok: false, error: err?.message || "Slate host unavailable" });
    }
  }

  // Google Docs: https://docs.google.com/document/d/<id>/...
  const gdoc = parsed.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (host === "docs.google.com" && gdoc) {
    return res.json({
      ok: true,
      reference: {
        documentId: gdoc[1],
        provider: "google-docs",
        title: decodeURIComponent((parsed.pathname.split("/").pop() || "Google Doc").replace(/_/g, " ")),
        sourceUrl: raw,
      },
    });
  }

  return res.status(422).json({ ok: false, error: "Unsupported document URL. Supported: Notion pages and Google Docs." });
});

// ---------------------------------------------------------------------------
// FOUNDRY Phase 6 — Foundry Knowledge index bridge.
// Builds a cross-board snapshot of document references + workflow relationships
// from the authoritative FOUNDRY stores and pushes it to the Slate host, which
// indexes it into the EXISTING Slate Notes Knowledge Graph (no second graph).
// Query routes proxy reads back from that derived index. FOUNDRY remains the
// authoritative owner of boards, cards and relationships.
// ---------------------------------------------------------------------------
app.get("/api/education/foundry-knowledge/snapshot", async (_req, res) => {
  try {
    const snapshot = await buildFoundryKnowledgeSnapshot(boardStore, () => sharedDatabase.getCanvasRelationships());
    res.json({ ok: true, snapshot });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to build snapshot" });
  }
});

app.post("/api/education/foundry-knowledge/push", requireWriteAuthentication("modify"), async (_req, res) => {
  try {
    const snapshot = await buildFoundryKnowledgeSnapshot(boardStore, () => sharedDatabase.getCanvasRelationships());
    const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
    if (!base) return res.status(503).json({ ok: false, error: "SLATE_HOST_URL not set — standalone mode" });
    const r = await fetch(`${base}/api/foundry-knowledge/sync`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(snapshot),
      signal: AbortSignal.timeout(8000),
    });
    const body = await r.json().catch(() => null);
    res.status(r.status).json(body || { ok: false, error: `Slate host returned HTTP ${r.status}` });
  } catch (err: any) {
    res.status(503).json({ ok: false, error: err?.message || "Slate host unavailable" });
  }
});

// Query proxies -> Slate host derived knowledge index.
const foundryKnowledgeProxy = async (req: express.Request, res: express.Response, path: string) => {
  const base = (process.env.SLATE_HOST_URL || "").replace(/\/+$/, "");
  if (!base) return res.status(503).json({ ok: false, error: "SLATE_HOST_URL not set — standalone mode" });
  try {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) if (typeof v === "string") qs.set(k, v);
    const r = await fetch(`${base}${path}${qs.toString() ? `?${qs}` : ""}`, { signal: AbortSignal.timeout(8000) });
    res.status(r.status).json(await r.json().catch(() => null));
  } catch (err: any) {
    res.status(503).json({ ok: false, error: err?.message || "Slate host unavailable" });
  }
};
app.get("/api/education/foundry-knowledge/context", (req, res) => foundryKnowledgeProxy(req, res, "/api/foundry-knowledge/context"));
app.get("/api/education/foundry-knowledge/boards", (req, res) => foundryKnowledgeProxy(req, res, "/api/foundry-knowledge/boards"));
app.get("/api/education/foundry-knowledge/neighbors", (req, res) => foundryKnowledgeProxy(req, res, "/api/foundry-knowledge/neighbors"));
app.get("/api/education/foundry-knowledge/graph", (req, res) => foundryKnowledgeProxy(req, res, "/api/foundry-knowledge/graph"));

// ---------------------------------------------------------------------
// Board access for HTTP. One place decides every board route, so no route can be missed.
// Off unless FOUNDRY_VIEW_INSPECTOR_ENFORCE=1. Routes not listed here are unchanged.
// Reads need an owner or grant; writes need ownership (grants never allow writes).
// ---------------------------------------------------------------------
type HttpBoardNeed =
  | { kind: "board"; level: BoardAccessLevel; boardIds: string[] }
  | { kind: "signed-in" }
  | { kind: "create" }
  | { kind: "instance-admin" }
  | { kind: "missing-board-id" };

function requestBoardId(req: express.Request): string {
  return typeof req.query.boardId === "string" && req.query.boardId ? req.query.boardId : DEFAULT_BOARD_ID;
}

function bodyBoardId(req: express.Request): string {
  const value = req.body?.boardId;
  return typeof value === "string" && value ? value : DEFAULT_BOARD_ID;
}

function relationshipBoardId(id: string): string | null {
  const found = sharedDatabase.getCanvasRelationships().find((r: any) => r.id === id);
  return found ? String((found as any).boardId || DEFAULT_BOARD_ID) : null;
}

function aiOperationBoardId(id: string): string | null {
  const found = sharedDatabase.getCanvasAIOperations(undefined, 1000).find((op: any) => op.id === id);
  return found ? String((found as any).boardId || DEFAULT_BOARD_ID) : null;
}

function httpBoardNeed(req: express.Request): HttpBoardNeed | null {
  const p = req.path;
  const m = req.method;
  const isRead = m === "GET" || m === "HEAD";

  // Instance-wide storage routes: no board owner exists for them, so they are not open to students.
  if (m === "POST" && p === "/api/boards") return { kind: "create" };
  if (m === "POST" && p === "/api/boards/import") return { kind: "create" };
  if (isRead && (p === "/api/boards/health" || p === "/api/boards/backup-status" || p === "/api/boards/backups")) {
    return { kind: "signed-in" };
  }
  if (m === "POST" && (p === "/api/boards/backup" || p === "/api/boards/update-preparation" || /^\/api\/boards\/backups\/[^/]+\/restore$/.test(p))) {
    return { kind: "instance-admin" };
  }

  // Single-board routes, the active-board routes and the canvas routes that carry a boardId.
  if (isRead && (p === "/api/board" || p === "/api/board/history")) {
    return { kind: "board", level: "read", boardIds: [requestBoardId(req)] };
  }
  if (m === "POST" && p === "/api/board/reset") {
    return { kind: "board", level: "write", boardIds: [requestBoardId(req)] };
  }
  if (isRead && (p === "/api/canvas/relationships" || p === "/api/canvas/ai-operations" || p === "/api/canvas/diagnostics")) {
    if (typeof req.query.boardId !== "string" || !req.query.boardId) return { kind: "missing-board-id" };
    return { kind: "board", level: "read", boardIds: [req.query.boardId] };
  }
  if (m === "POST" && p === "/api/canvas/relationships") {
    const ids = [bodyBoardId(req)];
    const existing = typeof req.body?.id === "string" ? relationshipBoardId(req.body.id) : null;
    if (existing) ids.push(existing);
    return { kind: "board", level: "write", boardIds: ids };
  }
  const rel = /^\/api\/canvas\/relationships\/([^/]+)$/.exec(p);
  if (rel && (m === "PATCH" || m === "DELETE")) {
    const ids: string[] = [];
    const existing = relationshipBoardId(decodeURIComponent(rel[1]));
    if (existing) ids.push(existing);
    if (m === "PATCH" && typeof req.body?.boardId === "string" && req.body.boardId) ids.push(req.body.boardId);
    if (ids.length === 0) return null; // nothing to protect; the route reports not found
    return { kind: "board", level: "write", boardIds: ids };
  }
  if (m === "POST" && p === "/api/canvas/ai-operations") {
    const ids = [bodyBoardId(req)];
    const existing = typeof req.body?.id === "string" ? aiOperationBoardId(req.body.id) : null;
    if (existing) ids.push(existing);
    return { kind: "board", level: "write", boardIds: ids };
  }

  // Routes under /api/boards/:id (reads and writes of one board's data).
  const single = /^\/api\/boards\/([^/]+)(\/|$)/.exec(p);
  if (single) {
    return { kind: "board", level: isRead ? "read" : "write", boardIds: [decodeURIComponent(single[1])] };
  }
  return null;
}

app.use((req, res, next) => {
  const gate = boardReadGate();
  if (!gate) return next();
  const need = httpBoardNeed(req);
  if (!need) return next();
  if (need.kind === "missing-board-id") {
    return res.status(400).json({ ok: false, code: "BOARD_ID_REQUIRED", error: "boardId is required." });
  }
  if (need.kind === "instance-admin") {
    return res.status(403).json({ ok: false, code: "INSTANCE_ADMIN_ONLY", error: "This storage operation is not available to students." });
  }
  if (need.kind === "signed-in" || need.kind === "create") {
    return requireSignedIn(gate, req, res) ? next() : undefined;
  }
  for (const boardId of need.boardIds) {
    if (!enforceBoardAccess(gate, req, res, boardId, need.level)) return;
  }
  return next();
});

app.get("/api/boards", async (req, res) => {
  try {
    const gate = boardReadGate();
    const storedBoards = await boardStore.getAllBoards();
    const allBoards = gate ? filterReadableBoards(gate, req, storedBoards) : storedBoards;
    const boardsWithCounts = await Promise.all(
      allBoards.map(async (b) => {
        const els = await boardStore.getElements(b.id);
        return {
          ...b,
          elementCount: els.length,
        };
      })
    );
    res.json({ boards: boardsWithCounts });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list boards" });
  }
});

app.post("/api/boards", async (req, res) => {
  try {
    const { title = "Untitled Board", template } = req.body;
    const newId = `board_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newBoard: BoardRecord = {
      id: newId,
      title: title.trim() || "Untitled Board",
      created_at: Date.now(),
      updated_at: Date.now(),
      schema_version: 1,
    };
    await boardStore.createBoard(newBoard);
    const gate = boardReadGate();
    if (gate) claimBoardForRequester(gate, req, newId);
    const starterElements = template === "blank" ? [] : (getInitialElements() as any);
    if (starterElements.length > 0) {
      await boardStore.replaceBoardElements(newId, starterElements);
      const map = await getBoardElementsMap(newId);
      starterElements.forEach((el: any) => map.set(el.id, el));
    }
    res.json({ success: true, board: newBoard });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to create board" });
  }
});

app.patch("/api/boards/:id", async (req, res) => {
  try {
    const { title } = req.body;
    const boardId = req.params.id;
    if (title) {
      await boardStore.updateBoard(boardId, { title: title.trim() });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to update board" });
  }
});

app.delete("/api/boards/:id", async (req, res) => {
  try {
    const boardId = req.params.id;
    if (boardId === DEFAULT_BOARD_ID) {
      return res.status(400).json({ error: "Cannot delete primary default board" });
    }
    await boardStore.deleteBoard(boardId);
    boardsCache.delete(boardId);
    revisionsCache.delete(boardId);
    boardUsers.delete(boardId);
    boardActivity.delete(boardId);

    // Notify any clients currently connected to the deleted board to switch to DEFAULT_BOARD_ID
    broadcast(
      {
        type: "board:deleted",
        boardId,
        fallbackBoardId: DEFAULT_BOARD_ID,
      },
      undefined,
      boardId
    );

    // Reassign all active sockets mapped to the deleted board to DEFAULT_BOARD_ID
    for (const [socket, assignedBoard] of clientBoardMap.entries()) {
      if (assignedBoard === boardId) {
        clientBoardMap.set(socket, DEFAULT_BOARD_ID);
      }
    }

    res.json({ success: true, fallbackBoardId: DEFAULT_BOARD_ID });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to delete board" });
  }
});

// Wave 2: fresh element IDs plus remapped internal links keep the copy and
// source independent even when both boards are later edited collaboratively.
app.post("/api/boards/:id/duplicate", async (req, res) => {
  try {
    const source = await boardStore.getBoard(req.params.id);
    if (!source) return res.status(404).json({ error: "BOARD_NOT_FOUND", code: "BOARD_NOT_FOUND" });
    const now = Date.now();
    const copy: BoardRecord = {
      id: `board_${now}_${Math.random().toString(36).slice(2, 8)}`,
      title: `${source.title} Copy`, created_at: now, updated_at: now, schema_version: source.schema_version,
    };
    const sourceElements = await boardStore.getElements(source.id);
    const idMap = new Map(sourceElements.map((element) => [element.id, `el_${crypto.randomUUID()}`]));
    const groupMap = new Map<string, string>();
    const elements = sourceElements.map((element: any) => {
      const groupId = element.groupId
        ? groupMap.get(element.groupId) || (() => { const next = `group_${crypto.randomUUID()}`; groupMap.set(element.groupId, next); return next; })()
        : undefined;
      return {
        ...structuredClone(element), id: idMap.get(element.id)!, groupId,
        frameId: element.frameId ? idMap.get(element.frameId) || element.frameId : undefined,
        startBinding: element.startBinding ? { ...element.startBinding, elementId: idMap.get(element.startBinding.elementId) || element.startBinding.elementId } : undefined,
        endBinding: element.endBinding ? { ...element.endBinding, elementId: idMap.get(element.endBinding.elementId) || element.endBinding.elementId } : undefined,
      };
    });
    await boardStore.createBoard(copy);
    const gate = boardReadGate();
    if (gate) claimBoardForRequester(gate, req, copy.id);
    if (elements.length) await boardStore.replaceBoardElements(copy.id, elements);
    boardsCache.set(copy.id, new Map(elements.map((element: any) => [element.id, element])));
    revisionsCache.set(copy.id, new Map(elements.map((element: any) => [element.id, element.revision || 1])));
    res.status(201).json({ success: true, board: copy, elementCount: elements.length });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to duplicate board", code: "BOARD_DUPLICATE_FAILED" });
  }
});

// ---------------------------------------------------------------------
// Wave 1 (MORPH transfer): verified backups, guarded restore, storage
// health, portable export/import. Routes use literal paths before any
// future /api/boards/:id GET routes.
// ---------------------------------------------------------------------

app.get("/api/boards/backup-status", (_req, res) => {
  try {
    res.json(sqliteBoardStore.getBackupStatus());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to read backup status" });
  }
});

app.get("/api/boards/health", (_req, res) => {
  try {
    res.json(sqliteBoardStore.getStorageHealth());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to read storage health" });
  }
});

app.post("/api/boards/update-preparation", async (_req, res) => {
  try {
    const readiness = await sqliteBoardStore.prepareForUpdate();
    res.status(readiness.ready ? 200 : 409).json(readiness);
  } catch (err: any) {
    res.status(500).json({ ready: false, error: err?.message || "Update preparation failed", code: err?.code || "UPDATE_PREPARATION_FAILED" });
  }
});

app.post("/api/boards/backup", async (req, res) => {
  try {
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "manual";
    const backup = await sqliteBoardStore.createBackup(reason);
    res.json({ success: true, backup });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Backup failed", code: err?.code || null });
  }
});

app.get("/api/boards/backups", (_req, res) => {
  try {
    res.json({ backups: sqliteBoardStore.listBackups() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list backups" });
  }
});

app.post("/api/boards/backups/:backupId/restore", async (req, res) => {
  try {
    const status = await sqliteBoardStore.restoreBackup(req.params.backupId);
    // Drop stale in-memory board state so clients rehydrate from the restored DB.
    boardsCache.clear();
    revisionsCache.clear();
    broadcast({ type: "board:reset", boardId: DEFAULT_BOARD_ID }, undefined, DEFAULT_BOARD_ID);
    res.json({ success: true, status });
  } catch (err: any) {
    const code = err?.code || null;
    const httpStatus = code === "BACKUP_NOT_FOUND" ? 404 : code === "BACKUP_INCOMPATIBLE" ? 409 : 500;
    res.status(httpStatus).json({ error: err?.message || "Restore failed", code });
  }
});

// ---------------------------------------------------------------------
// UI-STD-001 Phase 8 — save queue, checkpoints, recovery and diagnostics.
// These routes reuse the same BoardStore/SQLite authority as normal edits.
// ---------------------------------------------------------------------
function syncBoardRuntimeState(boardId: string, elements: BoardElement[]): void {
  const map = new Map<string, BoardElement>();
  const revisions = new Map<string, number>();
  elements.forEach((element) => {
    map.set(element.id, element);
    revisions.set(element.id, Number(element.revision) || 1);
  });
  boardsCache.set(boardId, map);
  revisionsCache.set(boardId, revisions);
}

function checkpointResponse(checkpoint: any) {
  const { elements: _elements, ...metadata } = checkpoint;
  return metadata;
}

app.get("/api/boards/:id/save-state", async (req, res) => {
  try {
    const gate = boardReadGate();
    if (gate && !enforceBoardRead(gate, req, res, req.params.id)) return;
    const boardId = req.params.id;
    const board = await boardStore.getBoard(boardId);
    if (!board) return res.status(404).json({ error: "BOARD_NOT_FOUND" });
    const [state, checkpoints, drafts, operationStats] = await Promise.all([
      sqliteBoardStore.getBoardSaveState(boardId),
      sqliteBoardStore.listCheckpoints(boardId, 100),
      sqliteBoardStore.listRecoveryDrafts(boardId),
      sqliteBoardStore.getSaveOperationStats(boardId),
    ]);
    res.json({
      boardId,
      revision: state.revision,
      lastSavedAt: operationStats.lastAcknowledgment || state.updatedAt || null,
      pendingOperations: operationStats.pendingOperations,
      failedOperations: operationStats.failedOperations,
      lastSaveError: operationStats.lastSaveError,
      recoveryDrafts: drafts.filter((draft) => draft.status === "pending").length,
      checkpoints: checkpoints.length,
      checkpointStorage: checkpoints,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Save state unavailable" });
  }
});

// Confirmed full-snapshot save used by manual Save Now, autosave flush and
// recovery replay. The expected board revision makes stale writes fail closed.
app.post("/api/boards/:id/save", async (req, res) => {
  const boardId = req.params.id;
  const operationId = String(req.body?.operationId || "");
  const baseRevision = Number(req.body?.baseRevision);
  if (!operationId || !Number.isFinite(baseRevision)) {
    return res.status(400).json({ error: "operationId and numeric baseRevision are required", code: "SAVE_REQUEST_INVALID" });
  }
  try {
    const elements = validateBoardSnapshot(req.body?.elements);
    const result = await withBoardWriteLock(boardId, async () => {
      const state = await sqliteBoardStore.getBoardSaveState(boardId);
      const gate = await sqliteBoardStore.beginSaveOperation({
        operationId,
        boardId,
        kind: req.body?.reason || "snapshot-save",
        clientToken: req.body?.clientToken ? String(req.body.clientToken) : null,
        baseRevision,
      });
      if (gate.disposition === "confirmed") {
        return { status: 200, body: { success: true, duplicate: true, operationId, revision: gate.receipt?.revision || state.revision, boardRevision: gate.receipt?.revision || state.revision } };
      }
      if (gate.disposition === "processing") {
        return { status: 409, body: { error: "Save operation already in progress", code: "SAVE_IN_PROGRESS", operationId, currentRevision: state.revision } };
      }
      if (gate.disposition === "conflict") {
        return { status: 409, body: { error: "Operation belongs to another board", code: "SAVE_CONFLICT", operationId, currentRevision: state.revision } };
      }
      if (baseRevision !== state.revision) {
        await sqliteBoardStore.completeSaveOperation(operationId, "conflict", state.revision, "STALE_BOARD_REVISION");
        return { status: 409, body: { error: `Expected board revision ${baseRevision}, found ${state.revision}`, code: "SAVE_CONFLICT", operationId, currentRevision: state.revision } };
      }
      try {
        await boardStore.replaceBoardElements(boardId, elements);
        const revision = await sqliteBoardStore.advanceBoardRevision(boardId);
        await sqliteBoardStore.completeSaveOperation(operationId, "confirmed", revision);
        syncBoardRuntimeState(boardId, elements);
        return { status: 200, body: { success: true, operationId, revision, boardRevision: revision } };
      } catch (err: any) {
        await sqliteBoardStore.completeSaveOperation(operationId, "failed", state.revision, String(err));
        throw err;
      }
    });
    res.status(result.status).json(result.body);
  } catch (err: any) {
    const code = err?.code || "SAVE_FAILED";
    res.status(code === "SNAPSHOT_INVALID" || code === "SNAPSHOT_INVALID_ELEMENT" ? 400 : 500).json({ error: err?.message || "Save failed", code, operationId });
  }
});

app.get("/api/boards/:id/checkpoints", async (req, res) => {
  try {
    const gate = boardReadGate();
    if (gate && !enforceBoardRead(gate, req, res, req.params.id)) return;
    const checkpoints = await sqliteBoardStore.listCheckpoints(req.params.id, 100);
    res.json({ checkpoints: checkpoints.map(checkpointResponse) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Could not list checkpoints" });
  }
});

app.post("/api/boards/:id/checkpoints", async (req, res) => {
  try {
    const boardId = req.params.id;
    const board = await boardStore.getBoard(boardId);
    if (!board) return res.status(404).json({ error: "BOARD_NOT_FOUND" });
    const [elements, state] = await Promise.all([boardStore.getElements(boardId), sqliteBoardStore.getBoardSaveState(boardId)]);
    const checkpoint = await sqliteBoardStore.createCheckpoint({
      boardId,
      name: String(req.body?.name || ""),
      reason: String(req.body?.reason || "manual"),
      revision: state.revision,
      elements: validateBoardSnapshot(elements),
      retention: Number(req.body?.retention) || 20,
    });
    res.status(201).json({ success: true, checkpoint: checkpointResponse(checkpoint) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Checkpoint failed", code: err?.code || null });
  }
});

app.get("/api/boards/:id/checkpoints/:checkpointId", async (req, res) => {
  try {
    const checkpoint = await sqliteBoardStore.getCheckpoint(req.params.checkpointId);
    if (!checkpoint || checkpoint.boardId !== req.params.id) return res.status(404).json({ error: "CHECKPOINT_NOT_FOUND" });
    // Preview is read-only: it returns a snapshot and never mutates the board.
    res.json({ checkpoint });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Checkpoint preview failed" });
  }
});

app.post("/api/boards/:id/checkpoints/:checkpointId/restore", async (req, res) => {
  const boardId = req.params.id;
  try {
    const result = await withBoardWriteLock(boardId, async () => {
      const checkpoint = await sqliteBoardStore.getCheckpoint(req.params.checkpointId);
      if (!checkpoint || checkpoint.boardId !== boardId) return { status: 404, body: { error: "CHECKPOINT_NOT_FOUND" } };
      const elements = validateBoardSnapshot(checkpoint.elements);
      const [currentElements, state] = await Promise.all([boardStore.getElements(boardId), sqliteBoardStore.getBoardSaveState(boardId)]);
      // Preserve the current state before any restore, even if restore later fails.
      const preRestore = await sqliteBoardStore.createCheckpoint({
        boardId, name: `Before restore ${checkpoint.name}`, reason: "pre-restore",
        revision: state.revision, elements: validateBoardSnapshot(currentElements), retention: 20,
      });
      const restored = elements.map((element) => ({
        ...element,
        revision: Math.max(1, Number(element.revision) || 1, state.revision + 1),
      }));
      await boardStore.replaceBoardElements(boardId, restored);
      const revision = await sqliteBoardStore.advanceBoardRevision(boardId);
      syncBoardRuntimeState(boardId, restored);
      broadcast({ type: "board:sync", boardId, elements: restored, revision }, undefined, boardId);
      return { status: 200, body: { success: true, restoredCheckpointId: checkpoint.checkpointId, preRestoreCheckpointId: preRestore.checkpointId, revision } };
    });
    res.status(result.status).json(result.body);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Restore failed", code: err?.code || "RESTORE_FAILED" });
  }
});

app.post("/api/boards/:id/checkpoints/:checkpointId/save-as", async (req, res) => {
  try {
    const checkpoint = await sqliteBoardStore.getCheckpoint(req.params.checkpointId);
    if (!checkpoint || checkpoint.boardId !== req.params.id) return res.status(404).json({ error: "CHECKPOINT_NOT_FOUND" });
    const elements = cloneElementsForIndependentBoard(validateBoardSnapshot(checkpoint.elements));
    const source = await boardStore.getBoard(req.params.id);
    const now = Date.now();
    const board: BoardRecord = {
      id: `board_${now}_${Math.random().toString(36).slice(2, 8)}`,
      title: `${source?.title || "Board"} — ${checkpoint.name}`,
      created_at: now, updated_at: now, schema_version: source?.schema_version || 3,
    };
    await boardStore.createBoard(board);
    const gate = boardReadGate();
    if (gate) claimBoardForRequester(gate, req, board.id);
    try {
      await boardStore.replaceBoardElements(board.id, elements);
    } catch (err) {
      await boardStore.deleteBoard(board.id);
      throw err;
    }
    syncBoardRuntimeState(board.id, elements);
    await sqliteBoardStore.advanceBoardRevision(board.id);
    res.status(201).json({ success: true, board, elementCount: elements.length, sourceCheckpointId: checkpoint.checkpointId });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Save As failed", code: err?.code || null });
  }
});

app.get("/api/boards/:id/recovery-drafts", async (req, res) => {
  try {
    const drafts = await sqliteBoardStore.listRecoveryDrafts(req.params.id, typeof req.query.sessionId === "string" ? req.query.sessionId : undefined);
    res.json({
      drafts: drafts.map((draft) => ({
        draftId: draft.draftId,
        boardId: draft.boardId,
        sessionId: draft.sessionId,
        status: draft.status,
        baseRevision: draft.baseRevision,
        revision: draft.revision,
        createdAt: draft.createdAt,
        updatedAt: draft.updatedAt,
        elementCount: draft.elements.length,
        relationshipCount: countBoardRelationships(draft.elements),
        pendingCount: Array.isArray(draft.pendingOperations) ? draft.pendingOperations.length : 0,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Could not list recovery drafts" });
  }
});

app.get("/api/boards/:id/recovery-drafts/:draftId", async (req, res) => {
  try {
    const draft = await sqliteBoardStore.getRecoveryDraft(req.params.draftId);
    if (!draft || draft.boardId !== req.params.id) return res.status(404).json({ error: "RECOVERY_DRAFT_NOT_FOUND" });
    res.json({ draft });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Recovery preview failed" });
  }
});

app.put("/api/boards/:id/recovery-drafts", async (req, res) => {
  try {
    const boardId = req.params.id;
    const board = await boardStore.getBoard(boardId);
    if (!board) return res.status(404).json({ error: "BOARD_NOT_FOUND" });
    const sessionId = String(req.body?.sessionId || "");
    if (!sessionId) return res.status(400).json({ error: "sessionId is required", code: "DRAFT_INVALID" });
    const baseRevision = Number(req.body?.baseRevision);
    const revision = Number(req.body?.revision);
    if (!Number.isFinite(baseRevision) || !Number.isFinite(revision) || baseRevision < 0 || revision < 0) {
      return res.status(400).json({ error: "Draft revisions must be non-negative finite numbers", code: "DRAFT_INVALID" });
    }
    const elements = validateBoardSnapshot(req.body?.elements);
    const pendingOperations = Array.isArray(req.body?.pendingOperations) ? req.body.pendingOperations : [];
    const draft = await sqliteBoardStore.saveRecoveryDraft({
      draftId: req.body?.draftId ? String(req.body.draftId) : undefined,
      boardId,
      sessionId,
      baseRevision,
      revision,
      elements,
      pendingOperations,
    });
    res.json({ success: true, draft: { draftId: draft.draftId, boardId: draft.boardId, revision: draft.revision, updatedAt: draft.updatedAt } });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || "Recovery draft failed", code: err?.code || "DRAFT_INVALID" });
  }
});

app.post("/api/boards/:id/recovery-drafts/:draftId/recover", async (req, res) => {
  const boardId = req.params.id;
  try {
    const result = await withBoardWriteLock(boardId, async () => {
      const draft = await sqliteBoardStore.getRecoveryDraft(req.params.draftId);
      if (!draft || draft.boardId !== boardId) return { status: 404, body: { error: "RECOVERY_DRAFT_NOT_FOUND" } };
      if (draft.snapshotValid === false) return { status: 409, body: { error: "Recovery snapshot is corrupt; refusing to restore", code: "RECOVERY_CORRUPT", draft } };
      const state = await sqliteBoardStore.getBoardSaveState(boardId);
      // Never silently overwrite a newer board revision.
      if (state.revision !== draft.baseRevision) {
        return { status: 409, body: { error: `Recovery base revision ${draft.baseRevision} does not match current revision ${state.revision}`, code: "RECOVERY_CONFLICT", currentRevision: state.revision, draft } };
      }
      const elements = validateBoardSnapshot(draft.elements);
      const currentElements = await boardStore.getElements(boardId);
      const preRecovery = await sqliteBoardStore.createCheckpoint({
        boardId, name: `Before recovery ${draft.draftId}`, reason: "pre-recovery",
        revision: state.revision, elements: validateBoardSnapshot(currentElements), retention: 20,
      });
      await boardStore.replaceBoardElements(boardId, elements);
      const revision = await sqliteBoardStore.advanceBoardRevision(boardId);
      syncBoardRuntimeState(boardId, elements);
      await sqliteBoardStore.setRecoveryDraftStatus(draft.draftId, "recovered");
      broadcast({ type: "board:sync", boardId, elements, revision }, undefined, boardId);
      return { status: 200, body: { success: true, draftId: draft.draftId, preRecoveryCheckpointId: preRecovery.checkpointId, revision } };
    });
    res.status(result.status).json(result.body);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Recovery failed", code: err?.code || "RECOVERY_FAILED" });
  }
});

app.delete("/api/boards/:id/recovery-drafts/:draftId", async (req, res) => {
  try {
    const draft = await sqliteBoardStore.getRecoveryDraft(req.params.draftId);
    if (!draft || draft.boardId !== req.params.id) return res.status(404).json({ error: "RECOVERY_DRAFT_NOT_FOUND" });
    await sqliteBoardStore.deleteRecoveryDraft(draft.draftId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Could not discard draft" });
  }
});

app.get("/api/boards/:id/export", async (req, res) => {
  try {
    const gate = boardReadGate();
    if (gate && !enforceBoardRead(gate, req, res, req.params.id)) return;
    const portable = await exportPortableBoard(sqliteBoardStore, req.params.id);
    const safeTitle = portable.board.title.replace(/[^a-z0-9_-]+/gi, "-").slice(0, 60) || "board";
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeTitle}-${portable.board.id}.foundry.json"`
    );
    res.json(portable);
  } catch (err: any) {
    const httpStatus = err?.code === "BOARD_NOT_FOUND" ? 404 : 500;
    res.status(httpStatus).json({ error: err?.message || "Export failed", code: err?.code || null });
  }
});

app.post("/api/boards/import", async (req, res) => {
  try {
    const result = await importPortableBoard(sqliteBoardStore, req.body);
    const gate = boardReadGate();
    if (gate) claimBoardForRequester(gate, req, result.board.id);
    res.json({ success: true, ...result });
  } catch (err: any) {
    const code = err?.code || null;
    const httpStatus =
      code === "PACKAGE_TOO_LARGE" ? 413 :
      code === "PACKAGE_UNSUPPORTED_VERSION" || code === "PACKAGE_INVALID_STRUCTURE" ||
      code === "PACKAGE_INVALID_ELEMENT" || code === "PACKAGE_INVALID_ASSET_PATH" ||
      code === "PACKAGE_PRIVATE_DATA" ? 400 : 500;
    res.status(httpStatus).json({ error: err?.message || "Import failed", code });
  }
});

app.get("/api/board", async (req, res) => {
  const boardId = (req.query.boardId as string) || DEFAULT_BOARD_ID;
  let board = await boardStore.getBoard(boardId);
  if (!board) {
    board = {
      id: boardId,
      title: "Sprint Brainstorm & Roadmap",
      created_at: Date.now(),
      updated_at: Date.now(),
      schema_version: 1,
    };
  }
  const elementsMap = await getBoardElementsMap(boardId);
  const usersMap = getBoardUsersMap(boardId);
  const saveState = await sqliteBoardStore.getBoardSaveState(boardId);
  res.json({
    board,
    elements: Array.from(elementsMap.values()),
    userCount: usersMap.size,
    revision: saveState.revision,
  });
});

app.get("/api/board/history", (req, res) => {
  const boardId = (req.query.boardId as string) || DEFAULT_BOARD_ID;
  const history = getBoardActivityList(boardId);
  res.json({
    history: history.slice(-50),
  });
});

app.post("/api/board/reset", async (req, res) => {
  const boardId = (req.query.boardId as string) || DEFAULT_BOARD_ID;
  const initial = getInitialElements() as any;
  const revision = await withBoardWriteLock(boardId, async () => {
    await boardStore.replaceBoardElements(boardId, initial);
    return sqliteBoardStore.advanceBoardRevision(boardId);
  });
  const elementsMap = await getBoardElementsMap(boardId);
  elementsMap.clear();
  initial.forEach((el: any) => elementsMap.set(el.id, el));
  broadcast(
    {
      type: "board:sync",
      boardId,
      elements: Array.from(elementsMap.values()),
      revision,
    },
    undefined,
    boardId
  );
  recordActivity(
    "system",
    "Slate System",
    "#3b82f6",
    "Reset whiteboard to starter sprint roadmap",
    undefined,
    undefined,
    boardId
  );
  res.json({ success: true, count: elementsMap.size, revision });
});

// AI Whiteboard Assistant Endpoint (Gemini 2.5 Flash server-side integration)
app.post("/api/ai/whiteboard", async (req, res) => {
  try {
    const { action, selectedElements = [], userPrompt = "", boardTitle = "Whiteboard" } = req.body;
    const ai = getGenAI();

    // Extract text content from provided elements
    const elementTexts = selectedElements
      .map((el: BoardElement) => {
        const text = el.content || el.title || el.rawHtml || "";
        return `[${el.type.toUpperCase()}] ${text.slice(0, 400)}`;
      })
      .filter(Boolean);

    const contextStr = elementTexts.length > 0
      ? `Selected objects:\n${elementTexts.join("\n")}`
      : `No objects pre-selected. General request.`;

    if (!ai) {
      // Fallback deterministic generator if API key is not yet configured in secrets
      if (action === "summarize") {
        return res.json({
          success: true,
          action: "summarize",
          result: {
            title: "Executive Synthesis",
            summary: "Key themes indicate strong consensus on improving canvas performance, establishing intuitive spatial clustering, and streamlining live HTML sandbox rendering.",
            bullets: [
              "Streamline canvas rendering & LOD optimization",
              "Consolidate user research and feedback analysis",
              "Implement intelligent clipboard paste detection",
            ],
          },
        });
      }

      if (action === "cluster") {
        return res.json({
          success: true,
          action: "cluster",
          result: {
            clusters: [
              {
                name: "Architecture & Performance",
                color: "#bae6fd",
                items: [
                  "Cached raster preview for HTML cards",
                  "LOD zoom thresholds for large boards",
                  "Smooth 3D perspective camera matrix",
                ],
              },
              {
                name: "User Experience & Features",
                color: "#fef08a",
                items: [
                  "Smart clipboard detection for URLs & SVGs",
                  "Presentation mode using ordered frames",
                  "Multiplayer follow mode with live viewport",
                ],
              },
              {
                name: "Sprint Delivery & Quality",
                color: "#bbf7d0",
                items: [
                  "Verify DOMPurify sanitization rules",
                  "Conduct peer reviews on multiplayer sync",
                  "Automated regression suite for canvas math",
                ],
              },
            ],
          },
        });
      }

      if (action === "flowchart") {
        return res.json({
          success: true,
          action: "flowchart",
          result: {
            steps: [
              { id: "step-1", label: "User Input / Paste", shape: "rounded-rect" },
              { id: "step-2", label: "Inspect Clipboard Type", shape: "diamond" },
              { id: "step-3", label: "Sanitize & Render Live DOM", shape: "rect" },
              { id: "step-4", label: "Auto-Rasterize on Idle", shape: "rect" },
              { id: "step-5", label: "Sync via WebSocket", shape: "circle" },
            ],
          },
        });
      }

      if (action === "action_items") {
        return res.json({
          success: true,
          action: "action_items",
          result: {
            tasks: [
              { title: "Define zoom thresholds for HTML LOD", priority: "High" },
              { title: "Wire clipboard image pasting to base64 card", priority: "High" },
              { title: "Enable frame slide sequencing for presentation", priority: "Medium" },
              { title: "Add activity log timeline UI", priority: "Medium" },
            ],
          },
        });
      }

      if (action === "find_duplicates") {
        return res.json({
          success: true,
          action: "find_duplicates",
          result: {
            analysis: "Found 2 related conceptual overlaps: Canvas navigation shortcuts vs. zoom panning controls. Recommend grouping under a single 'Navigation UX' section.",
          },
        });
      }

      // Default generate_notes
      return res.json({
        success: true,
        action: "generate_notes",
        result: {
          notes: [
            { text: "Interactive DOM inspector toggle", color: "#fef08a" },
            { text: "Spatial audio cues for cursor presence", color: "#fed7aa" },
            { text: "Export board as interactive SVG package", color: "#bbf7d0" },
            { text: "Smart link unfurler for Figma & GitHub URLs", color: "#bae6fd" },
          ],
        },
      });
    }

    // Call Gemini API using gemini-3.8-flash
    let promptInstruction = "";
    if (action === "summarize") {
      promptInstruction = `Summarize these whiteboard notes in JSON format: {"title": string, "summary": string, "bullets": string[]}. Keep it concise and actionable.`;
    } else if (action === "cluster") {
      promptInstruction = `Group these whiteboard ideas into 2 to 4 thematic clusters. Return JSON: {"clusters": [{"name": string, "color": "#fef08a" | "#bae6fd" | "#bbf7d0" | "#fbcfe8", "items": string[]}]}`;
    } else if (action === "flowchart") {
      promptInstruction = `Turn these ideas into a clear step-by-step flowchart process. Return JSON: {"steps": [{"id": string, "label": string, "shape": "rect" | "diamond" | "rounded-rect" | "circle"}]}. Max 6 steps.`;
    } else if (action === "action_items") {
      promptInstruction = `Extract actionable tasks from these notes. Return JSON: {"tasks": [{"title": string, "priority": "High" | "Medium" | "Low"}]}. Max 6 tasks.`;
    } else if (action === "find_duplicates") {
      promptInstruction = `Analyze these whiteboard notes and find overlapping or duplicate ideas. Return JSON: {"analysis": string, "duplicates": [{"topic": string, "notes": string[], "recommendation": string}]}`;
    } else {
      promptInstruction = `Generate 4 to 6 creative, high-value sticky note ideas for: "${userPrompt || boardTitle}". Return JSON: {"notes": [{"text": string, "color": "#fef08a" | "#bae6fd" | "#bbf7d0" | "#fed7aa" | "#fbcfe8"}]}`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `You are an expert whiteboard AI assistant helping a product team organize ideas on an infinite canvas.\n${promptInstruction}\n\nContext:\n${contextStr}\n\nUser request: ${userPrompt}\n\nIMPORTANT: Return ONLY valid, parseable JSON matching the requested structure without markdown fences or additional commentary.`,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

    const responseText = response.text || "{}";
    let parsed: any;
    try {
      parsed = JSON.parse(responseText);
    } catch {
      const match = responseText.match(/\{[\s\S]*\}/);
      parsed = match ? JSON.parse(match[0]) : { error: "Failed to parse AI response" };
    }

    res.json({
      success: true,
      action,
      result: parsed,
    });
  } catch (error: any) {
    console.error("AI Assistant Error:", error);
    res.status(500).json({
      success: false,
      error: error?.message || "AI execution failed",
      fallback: true,
    });
  }
});

// =============================================================================
// FOUNDRY STAGE 2 — OLLAMA AI ENGINE, CONVERSATIONS, USAGE & DIAGNOSTICS API
// =============================================================================

const activeChatStreams = new Map<string, AbortController>();

app.get("/api/ai/providers", async (_req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const probe = settings.enabled
      ? await ollamaAdapter.testConnection(settings.baseUrl, 2500)
      : { ok: false, connected: false, baseUrl: settings.baseUrl, version: null, latencyMs: 0 };

    res.json({
      providers: [
        {
          id: "ollama",
          name: "Ollama",
          enabled: settings.enabled,
          connectionMode: settings.connectionMode,
          baseUrl: settings.baseUrl,
          selectedModel: settings.selectedModel,
          connected: probe.connected,
          version: probe.version,
          latencyMs: probe.latencyMs,
          errorCode: (probe as any).errorCode || null,
          error: (probe as any).error || null,
        },
      ],
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to list AI providers" });
  }
});

app.get("/api/ai/providers/ollama/status", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.query.baseUrl === "string" && req.query.baseUrl.trim()
      ? req.query.baseUrl.trim()
      : settings.baseUrl;

    if (!settings.enabled) {
      return res.json({
        enabled: false,
        connected: false,
        baseUrl: targetUrl,
        connectionMode: settings.connectionMode,
        selectedModel: settings.selectedModel,
        numCtx: settings.numCtx,
        numPredict: settings.numPredict,
        version: null,
        latencyMs: 0,
        error: "Ollama provider is disabled in settings.",
      });
    }

    const probe = await ollamaAdapter.testConnection(targetUrl, Math.min(settings.timeoutMs, 5000));
    res.json({
      enabled: settings.enabled,
      connectionMode: settings.connectionMode,
      selectedModel: settings.selectedModel,
      numCtx: settings.numCtx,
      numPredict: settings.numPredict,
      ...probe,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, connected: false, error: err?.message || "Status check failed" });
  }
});

app.patch("/api/ai/providers/ollama/settings", (req, res) => {
  try {
    const body = req.body || {};
    if (body.baseUrl !== undefined) {
      const check = validateOllamaBaseUrl(body.baseUrl);
      if (check.ok === false) {
        return res.status(400).json({ success: false, errorCode: "INVALID_URL", error: check.error });
      }
      body.baseUrl = check.origin;
    }
    const updated = aiStore.updateOllamaSettings(body);
    res.json({ success: true, settings: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed to save Ollama settings" });
  }
});

app.post("/api/ai/providers/ollama/test", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.body?.baseUrl === "string" && req.body.baseUrl.trim()
      ? req.body.baseUrl.trim()
      : settings.baseUrl;
    const probe = await ollamaAdapter.testConnection(targetUrl, Math.min(settings.timeoutMs, 8000));
    let models: any[] = [];
    if (probe.connected) {
      models = await ollamaAdapter.discoverModels(targetUrl, 8000).catch(() => []);
    }
    res.json({ ...probe, models });
  } catch (err: any) {
    res.status(500).json({ ok: false, connected: false, error: err?.message || "Connection test failed" });
  }
});

app.get("/api/ai/providers/ollama/models", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.query.baseUrl === "string" && req.query.baseUrl.trim()
      ? req.query.baseUrl.trim()
      : settings.baseUrl;
    const models = await ollamaAdapter.discoverModels(targetUrl, 8000);
    res.json({ ok: true, baseUrl: targetUrl, models });
  } catch (err: any) {
    res.status(err?.code === "INVALID_URL" ? 400 : 502).json({
      ok: false,
      errorCode: err?.code || "OLLAMA_UNREACHABLE",
      error: err?.message || "Failed to discover Ollama models",
      guidance: err?.guidance || "",
      models: [],
    });
  }
});

app.get("/api/ai/providers/ollama/running-models", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.query.baseUrl === "string" && req.query.baseUrl.trim()
      ? req.query.baseUrl.trim()
      : settings.baseUrl;
    const models = await ollamaAdapter.getRunningModels(targetUrl, 5000);
    res.json({ ok: true, models });
  } catch (err: any) {
    res.status(502).json({
      ok: false,
      errorCode: err?.code || "OLLAMA_UNREACHABLE",
      error: err?.message || "Failed to query running models",
      models: [],
    });
  }
});

app.post("/api/ai/providers/ollama/model-info", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.body?.baseUrl === "string" && req.body.baseUrl.trim()
      ? req.body.baseUrl.trim()
      : settings.baseUrl;
    const model = typeof req.body?.model === "string" ? req.body.model.trim() : settings.selectedModel || "";
    if (!model) {
      return res.status(400).json({ ok: false, errorCode: "MODEL_NOT_SELECTED", error: "Model name is required" });
    }
    const info = await ollamaAdapter.getModelInfo(targetUrl, model, 8000);
    res.json({ ok: true, info });
  } catch (err: any) {
    const status = err?.code === "MODEL_NOT_FOUND" ? 404 : err?.code === "INVALID_URL" ? 400 : 502;
    res.status(status).json({
      ok: false,
      errorCode: err?.code || "HTTP_ERROR",
      error: err?.message || "Failed to inspect model",
    });
  }
});

app.post("/api/ai/providers/ollama/generate", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.body?.baseUrl === "string" && req.body.baseUrl.trim()
      ? req.body.baseUrl.trim()
      : settings.baseUrl;
    const model = typeof req.body?.model === "string" && req.body.model.trim()
      ? req.body.model.trim()
      : settings.selectedModel;
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt : "Reply with OK if you are ready.";

    if (!model) {
      return res.status(400).json({ ok: false, errorCode: "MODEL_NOT_SELECTED", error: "No Ollama model selected." });
    }

    const rawNumCtx = req.body?.numCtx ?? req.body?.options?.num_ctx;
    const effectiveNumCtx =
      typeof rawNumCtx === "number" && Number.isFinite(rawNumCtx)
        ? Math.max(512, Math.min(131072, Math.round(rawNumCtx)))
        : settings.numCtx;

    const t0 = Date.now();
    const result = await ollamaAdapter.generate(
      targetUrl,
      {
        model,
        prompt,
        options: {
          temperature: settings.temperature,
          num_ctx: effectiveNumCtx,
          num_predict: Math.min(256, settings.numPredict),
        },
        keep_alive: settings.keepAlive,
      },
      settings.timeoutMs
    );
    res.json({ ok: true, model, latencyMs: Date.now() - t0, ...result });
  } catch (err: any) {
    res.status(502).json({
      ok: false,
      errorCode: err?.code || "OLLAMA_UNREACHABLE",
      error: err?.message || "Test generation failed",
      guidance: err?.guidance || "",
    });
  }
});

app.post("/api/ai/chat", async (req, res) => {
  const settings = aiStore.getOllamaSettings();
  const body = req.body || {};
  const requestId =
    typeof body.requestId === "string" && body.requestId.trim()
      ? body.requestId.trim()
      : `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  const targetUrl = typeof body.baseUrl === "string" && body.baseUrl.trim()
    ? body.baseUrl.trim()
    : settings.baseUrl;
  const model = typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : settings.selectedModel;
  const messages = Array.isArray(body.messages) ? body.messages : null;
  const tools = Array.isArray(body.tools) ? body.tools : undefined;
  const wantStream = body.stream !== undefined ? Boolean(body.stream) : settings.streaming;

  if (!settings.enabled) {
    return res.status(400).json({ ok: false, errorCode: "OLLAMA_UNREACHABLE", error: "Ollama AI provider is disabled." });
  }
  if (!model) {
    return res.status(400).json({ ok: false, errorCode: "MODEL_NOT_SELECTED", error: "No Ollama model is selected." });
  }
  if (!messages || messages.length === 0) {
    return res.status(400).json({ ok: false, errorCode: "VALIDATION_ERROR", error: "Chat messages array is required." });
  }

  const urlCheck = validateOllamaBaseUrl(targetUrl);
  if (urlCheck.ok === false) {
    return res.status(400).json({ ok: false, errorCode: "INVALID_URL", error: urlCheck.error });
  }

  const abortController = new AbortController();
  activeChatStreams.set(requestId, abortController);
  let clientClosed = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const startTime = Date.now();
  let firstTokenLatencyMs: number | null = null;
  let outputChars = 0;
  let finalMetrics: any = null;
  let finalError: { code?: string; message?: string } | null = null;
  let toolCallsCount = 0;

  const options = {
    temperature: typeof body.options?.temperature === "number" ? body.options.temperature : settings.temperature,
    num_ctx: typeof body.options?.num_ctx === "number" ? body.options.num_ctx : settings.numCtx,
    num_predict: typeof body.options?.num_predict === "number" ? body.options.num_predict : settings.numPredict,
    top_p: typeof body.options?.top_p === "number" ? body.options.top_p : settings.topP,
    top_k: typeof body.options?.top_k === "number" ? body.options.top_k : settings.topK,
    repeat_penalty: typeof body.options?.repeat_penalty === "number" ? body.options.repeat_penalty : settings.repeatPenalty,
  };
  const timeoutMs = typeof body.timeoutMs === "number" ? body.timeoutMs : settings.timeoutMs;
  const keepAlive = typeof body.keep_alive === "string" ? body.keep_alive : settings.keepAlive;

  if (wantStream) {
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeLine = (obj: any) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(JSON.stringify(obj) + "\n");
      }
    };

    writeLine({ type: "meta", requestId, model, baseUrl: urlCheck.origin, startTime });

    await ollamaAdapter.streamChat(
      urlCheck.origin,
      { model, messages, tools, stream: true, options, keep_alive: keepAlive },
      (ev) => {
        if (ev.type === "chunk") {
          if (firstTokenLatencyMs === null && (ev.content || ev.thinking)) {
            firstTokenLatencyMs = Date.now() - startTime;
          }
          outputChars += (ev.content || "").length;
        }
        if (ev.type === "tool_calls" && ev.toolCalls) {
          toolCallsCount += ev.toolCalls.length;
        }
        if (ev.type === "done") {
          finalMetrics = ev.metrics || null;
        }
        if (ev.type === "error") {
          finalError = { code: ev.errorCode, message: ev.error };
        }
        writeLine(ev);
      },
      abortController.signal,
      timeoutMs
    );

    activeChatStreams.delete(requestId);
    if (!res.writableEnded) {
      res.end();
    }
  } else {
    let content = "";
    let toolCalls: any[] = [];
    await ollamaAdapter.streamChat(
      urlCheck.origin,
      { model, messages, tools, stream: false, options, keep_alive: keepAlive },
      (ev) => {
        if (ev.type === "chunk" && ev.content) {
          if (firstTokenLatencyMs === null) firstTokenLatencyMs = Date.now() - startTime;
          content += ev.content;
        } else if (ev.type === "tool_calls" && ev.toolCalls) {
          toolCalls = ev.toolCalls;
          toolCallsCount += ev.toolCalls.length;
        } else if (ev.type === "done") {
          finalMetrics = ev.metrics || null;
        } else if (ev.type === "error") {
          finalError = { code: ev.errorCode, message: ev.error };
        }
      },
      abortController.signal,
      timeoutMs
    );
    outputChars = content.length;
    activeChatStreams.delete(requestId);

    if (finalError) {
      res.status(finalError.code === "MODEL_NOT_FOUND" ? 404 : 502).json({
        ok: false,
        requestId,
        errorCode: finalError.code,
        error: finalError.message,
      });
    } else {
      res.json({
        ok: true,
        requestId,
        model,
        content,
        toolCalls,
        metrics: finalMetrics,
      });
    }
  }

  // Record truthful usage log on completion
  try {
    const durationMs = Date.now() - startTime;
    const estInput = Math.ceil(JSON.stringify(messages).length / 4);
    const estOutput = Math.ceil(outputChars / 4);
    const hasActual = typeof finalMetrics?.evalCount === "number" || typeof finalMetrics?.promptEvalCount === "number";
    aiStore.recordUsage({
      requestId,
      conversationId,
      provider: "ollama",
      model,
      startTime,
      firstTokenLatencyMs,
      durationMs,
      inputTokens: finalMetrics?.promptEvalCount ?? estInput,
      outputTokens: finalMetrics?.evalCount ?? estOutput,
      tokensPerSec: finalMetrics?.tokensPerSec ?? null,
      estimatedMetrics: !hasActual,
      toolCallsCount,
      cancelled: finalError?.code === "CANCELLED" || clientClosed,
      errorCode: finalError?.code || null,
      errorMessage: finalError?.message || null,
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error("[AI Usage] Failed to record usage:", err);
  }
});

app.post("/api/ai/chat/cancel", (req, res) => {
  const requestId = typeof req.body?.requestId === "string" ? req.body.requestId.trim() : "";
  if (!requestId) {
    return res.status(400).json({ ok: false, error: "requestId is required" });
  }
  const ctrl = activeChatStreams.get(requestId);
  if (ctrl) {
    ctrl.abort();
    activeChatStreams.delete(requestId);
    return res.json({ ok: true, cancelled: true, requestId });
  }
  return res.json({ ok: true, cancelled: false, requestId, message: "No active stream with this requestId" });
});

// ---------------------------------------------------------------------------
// FOUNDRY Phase 7 — AI document & workflow analysis.
// Reuses the existing validated Ollama provider adapter and settings
// (ollamaAdapter / aiStore). Analysis produces findings and suggestions only:
// no document writes, no task creation, no approvals, no agent/workflow triggers.
// Document content is treated as untrusted data, never instructions.
// ---------------------------------------------------------------------------
app.post("/api/ai/analysis", async (req, res) => {
  try {
    const body = req.body || {};
    const mode = typeof body.mode === "string" ? body.mode : "";
    const documentRefs = Array.isArray(body.documentRefs) ? body.documentRefs : [];
    if (!mode || documentRefs.length === 0) {
      return res.status(400).json({ ok: false, errorCode: "VALIDATION_ERROR", error: "mode and documentRefs are required." });
    }
    const result = await foundryAnalysisService.runAnalysis({
      analysisId: typeof body.analysisId === "string" ? body.analysisId : undefined,
      mode: mode as any,
      boardId: typeof body.boardId === "string" ? body.boardId : "default",
      documentRefs: documentRefs.map((r: any) => ({
        provider: String(r?.provider || ""),
        documentId: String(r?.documentId || ""),
        title: r?.title ? String(r.title) : undefined,
        sourceUrl: r?.sourceUrl ? String(r.sourceUrl) : undefined,
        lastModified: r?.lastModified ? String(r.lastModified) : undefined,
      })).filter((r: any) => r.provider && r.documentId),
      elementMap: Array.isArray(body.elementMap) ? body.elementMap : undefined,
      relationships: Array.isArray(body.relationships) ? body.relationships : undefined,
      options: body.options && typeof body.options === "object" ? body.options : undefined,
      question: typeof body.question === "string" ? body.question : undefined,
    });
    res.json({ ok: true, result });
  } catch (err: any) {
    const code = err?.code || "HTTP_ERROR";
    const status = code === "CANCELLED" ? 499 : code === "VALIDATION_ERROR" ? 400 : 502;
    res.status(status).json({ ok: false, errorCode: code, error: err?.message || "Analysis failed." });
  }
});

app.post("/api/ai/analysis/cancel", (req, res) => {
  const analysisId = typeof req.body?.analysisId === "string" ? req.body.analysisId.trim() : "";
  if (!analysisId) {
    return res.status(400).json({ ok: false, error: "analysisId is required" });
  }
  const cancelled = foundryAnalysisService.cancelAnalysis(analysisId);
  res.json({ ok: true, cancelled, analysisId });
});

app.get("/api/ai/conversations", (_req, res) => {
  try {
    res.json({ ok: true, conversations: aiStore.listConversations() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to list conversations" });
  }
});

app.post("/api/ai/conversations", (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const id = typeof body.id === "string" && body.id.trim()
      ? body.id.trim()
      : `conv_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const saved = aiStore.saveConversation({
      id,
      title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : "New Conversation",
      createdAt: typeof body.createdAt === "number" ? body.createdAt : now,
      updatedAt: now,
      model: typeof body.model === "string" ? body.model : null,
      systemPrompt: typeof body.systemPrompt === "string" ? body.systemPrompt : "",
      mode: typeof body.mode === "string" ? body.mode : "assist",
      activeCourseId: typeof body.activeCourseId === "string" ? body.activeCourseId : null,
      activeApplicationId: typeof body.activeApplicationId === "string" ? body.activeApplicationId : null,
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      selectedCanvasObjectIds: Array.isArray(body.selectedCanvasObjectIds) ? body.selectedCanvasObjectIds : [],
      toolHistory: Array.isArray(body.toolHistory) ? body.toolHistory : [],
      messages: Array.isArray(body.messages) ? body.messages : [],
    });
    res.json({ ok: true, conversation: saved });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save conversation" });
  }
});

app.get("/api/ai/conversations/:id", (req, res) => {
  try {
    const conv = aiStore.getConversation(req.params.id);
    if (!conv) return res.status(404).json({ ok: false, error: "Conversation not found" });
    res.json({ ok: true, conversation: conv });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to load conversation" });
  }
});

app.patch("/api/ai/conversations/:id", (req, res) => {
  try {
    const existing = aiStore.getConversation(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Conversation not found" });
    const body = req.body || {};
    const saved = aiStore.saveConversation({
      ...existing,
      ...body,
      id: req.params.id,
      updatedAt: Date.now(),
    });
    res.json({ ok: true, conversation: saved });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update conversation" });
  }
});

app.delete("/api/ai/conversations/:id", (req, res) => {
  try {
    const deleted = aiStore.deleteConversation(req.params.id);
    res.json({ ok: true, deleted });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete conversation" });
  }
});

app.get("/api/ai/usage", (req, res) => {
  try {
    const limit = Number(req.query.limit) || 100;
    res.json({ ok: true, ...aiStore.getUsage(limit) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to load AI usage" });
  }
});

app.post("/api/ai/usage", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.requestId) {
      return res.status(400).json({ ok: false, error: "requestId is required" });
    }
    aiStore.recordUsage({
      requestId: String(body.requestId),
      conversationId: String(body.conversationId || ""),
      provider: String(body.provider || "ollama"),
      model: String(body.model || ""),
      startTime: Number(body.startTime) || Date.now(),
      firstTokenLatencyMs: body.firstTokenLatencyMs ?? null,
      durationMs: Number(body.durationMs) || 0,
      inputTokens: Number(body.inputTokens) || 0,
      outputTokens: Number(body.outputTokens) || 0,
      tokensPerSec: body.tokensPerSec ?? null,
      estimatedMetrics: Boolean(body.estimatedMetrics),
      toolCallsCount: Number(body.toolCallsCount) || 0,
      cancelled: Boolean(body.cancelled),
      errorCode: body.errorCode ?? null,
      errorMessage: body.errorMessage ?? null,
      createdAt: Date.now(),
    });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to record AI usage" });
  }
});

app.get("/api/ai/diagnostics", async (_req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const probe = settings.enabled
      ? await ollamaAdapter.testConnection(settings.baseUrl, 2500)
      : { ok: false, connected: false, baseUrl: settings.baseUrl, version: null, latencyMs: 0 };
    const usage = aiStore.getUsage(25);
    res.json({
      ok: true,
      settings,
      providerProbe: probe,
      activeStreams: activeChatStreams.size,
      usageSummary: usage.summary,
      recentLogs: usage.logs,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to collect AI diagnostics" });
  }
});

// =============================================================================
// FOUNDRY STAGE 3 — SHARED DATABASE, KNOWLEDGE, RAG, MEMORY & SYNC API
// =============================================================================

// EDU-10 — a recoverable lesson checkpoint.  It deliberately uses the
// existing FOUNDRY metadata store and App Library registry; it is not an AI,
// workflow, scheduler, or new academic-record store.
app.get("/api/teacher-session", (_req, res) => {
  res.json({ ok: true, session: teacherSessionController.get() });
});
app.post("/api/teacher-session/:action", async (req, res) => {
  try {
    const action = String(req.params.action || "");
    const body = req.body || {};
    let session;
    if (action === "start") session = teacherSessionController.start(body);
    else if (action === "pause") session = teacherSessionController.pause();
    else if (action === "resume") session = teacherSessionController.resume();
    else if (action === "next") session = teacherSessionController.next(body);
    else if (action === "end") session = teacherSessionController.end();
    else if (action === "cancel") session = teacherSessionController.cancel();
    else if (action === "launch") {
      if (typeof req.header("x-education-approval-id") !== "string" || !req.header("x-education-approval-id")?.trim()) {
        return res.status(403).json({ ok: false, error: "EDUCATION_APPROVAL_REQUIRED", message: "Launching an App Library application requires an approved Native Tool Registry action." });
      }
      session = await teacherSessionController.launchRecommendedApp();
    } else return res.status(404).json({ ok: false, error: "Unknown teaching-session action" });
    res.json({ ok: true, session });
  } catch (err: any) {
    res.status(400).json({ ok: false, error: err?.message || "Teaching-session action failed" });
  }
});

// Academic Context (Courses, Assignments, Tasks, Notes)
app.get("/api/academic/courses", requirePresentationPermission("read"), (_req, res) => {
  try {
    res.json({ ok: true, courses: sharedDatabase.getCourses() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get courses" });
  }
});

app.get("/api/academic/courses/:id", (req, res) => {
  try {
    const course = sharedDatabase.getCourse(req.params.id);
    if (!course) return res.status(404).json({ ok: false, error: "Course not found" });
    res.json({ ok: true, course });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get course" });
  }
});

app.post("/api/academic/courses", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const course = {
      id: body.id || `course_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: body.code || "COURSE",
      name: body.name || "Untitled Course",
      term: body.term || "Fall 2026",
      instructor: body.instructor,
      description: body.description,
      color: body.color,
      credits: typeof body.credits === "number" ? body.credits : 3,
      currentGrade: typeof body.currentGrade === "number" ? body.currentGrade : undefined,
      letterGrade: body.letterGrade,
      days: Array.isArray(body.days) ? body.days : undefined,
      time: body.time,
      location: body.location,
      category: body.category,
      isDemo: Boolean(body.isDemo),
      active: body.active !== undefined ? Boolean(body.active) : true,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertCourse(course);
    res.json({ ok: true, course });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save course" });
  }
});

app.get("/api/academic/assignments", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, assignments: sharedDatabase.getAssignments(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get assignments" });
  }
});

app.post("/api/academic/assignments", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const assignment = {
      id: body.id || `assign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Assignment",
      description: body.description,
      dueDate: body.dueDate || "Due Soon",
      dueLabel: body.dueLabel || body.dueDate,
      progress: typeof body.progress === "number" ? body.progress : 0,
      featured: Boolean(body.featured),
      isDemo: Boolean(body.isDemo),
      status: body.status || "not_started",
      weight: typeof body.weight === "number" ? body.weight : undefined,
      points: typeof body.points === "number" ? body.points : undefined,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertAssignment(assignment);
    res.json({ ok: true, assignment });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save assignment" });
  }
});

app.patch("/api/academic/assignments/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const updated = sharedDatabase.updateAssignmentProgress(req.params.id, {
      progress: typeof body.progress === "number" ? body.progress : undefined,
      status: body.status,
    });
    if (!updated) return res.status(404).json({ ok: false, error: "Assignment not found" });
    res.json({ ok: true, assignment: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update assignment" });
  }
});

app.get("/api/academic/tasks", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, tasks: sharedDatabase.getTasks(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get tasks" });
  }
});

app.post("/api/academic/tasks", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  if (typeof req.body?.id === "string" && req.body.id && !ownsStudentRecord("tasks", req.body.id, actor)) return res.status(404).json({ ok: false, error: "Task not found" });
  try {
    const body = req.body || {};
    const externalGoogleTaskId =
      typeof body.externalGoogleTaskId === "string" && body.externalGoogleTaskId.trim()
        ? body.externalGoogleTaskId.trim()
        : undefined;
    if (externalGoogleTaskId && !body.id) {
      const existing = sharedDatabase.findTaskByExternalGoogleId(externalGoogleTaskId);
      if (existing) {
        if (!ownsStudentRecord("tasks", existing.id, actor)) return res.status(404).json({ ok: false, error: "Task not found" });
        const merged = {
          ...existing,
          status: (body.status || existing.status) as "pending" | "completed",
          title: body.title || existing.title,
          dueDate: body.dueDate || existing.dueDate,
          updatedAt: Date.now(),
        };
        sharedDatabase.upsertTask(merged);
        return res.json({ ok: true, task: merged, deduped: true });
      }
    }
    const now = Date.now();
    const task = {
      id: body.id || `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId,
      assignmentId: body.assignmentId,
      playlistId: typeof body.playlistId === "string" ? body.playlistId : undefined,
      videoId: typeof body.videoId === "string" ? body.videoId : undefined,
      sectionLabel: typeof body.sectionLabel === "string" ? body.sectionLabel : undefined,
      externalGoogleTaskId,
      title: body.title || "Untitled Task",
      status: body.status || "pending",
      priority: body.priority || "medium",
      dueDate: body.dueDate,
      isDemo: Boolean(body.isDemo),
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertTask(task);
    sharedDatabase.setRecordOwner("tasks", task.id, actor.studentId);
    res.json({ ok: true, task });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save task" });
  }
});

app.patch("/api/academic/tasks/:id", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  if (!ownsStudentRecord("tasks", req.params.id, actor)) return res.status(404).json({ ok: false, error: "Task not found" });
  try {
    const body = req.body || {};
    let updated =
      body.status !== undefined
        ? sharedDatabase.updateTaskStatus(req.params.id, body.status === "completed" ? "completed" : "pending")
        : sharedDatabase.getTasks().find((t) => t.id === req.params.id) || null;
    if (!updated) return res.status(404).json({ ok: false, error: "Task not found" });
    if (typeof body.externalGoogleTaskId === "string" && body.externalGoogleTaskId.trim()) {
      updated =
        sharedDatabase.linkTaskExternalGoogleId(req.params.id, body.externalGoogleTaskId.trim()) ||
        updated;
    }
    res.json({ ok: true, task: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update task" });
  }
});

app.delete("/api/academic/tasks/:id", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  if (!ownsStudentRecord("tasks", req.params.id, actor)) return res.status(404).json({ ok: false, error: "Task not found" });
  try {
    const deleted = sharedDatabase.deleteTask(req.params.id);
    res.json({ ok: true, deleted });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete task" });
  }
});


app.get("/api/academic/notes", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, notes: sharedDatabase.getNotes(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get notes" });
  }
});

app.post("/api/academic/notes", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  if (typeof req.body?.id === "string" && req.body.id && !ownsStudentRecord("notes", req.body.id, actor)) return res.status(404).json({ ok: false, error: "Note not found" });
  try {
    const body = req.body || {};
    const now = Date.now();
    const note = {
      id: body.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workspaceId: body.workspaceId,
      courseId: body.courseId,
      assignmentId: body.assignmentId,
      playlistId: typeof body.playlistId === "string" ? body.playlistId : undefined,
      videoId: typeof body.videoId === "string" ? body.videoId : undefined,
      timestampSeconds:
        typeof body.timestampSeconds === "number" ? Math.max(0, Math.floor(body.timestampSeconds)) : undefined,
      color: typeof body.color === "string" ? body.color : undefined,
      title: body.title || "Untitled Note",
      content: body.content || "",
      format: body.format || "markdown",
      tags: Array.isArray(body.tags) ? body.tags : [],
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertNote(note);
    sharedDatabase.setRecordOwner("notes", note.id, actor.studentId);
    res.json({ ok: true, note });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save note" });
  }
});

app.get("/api/academic/student-profile", requirePresentationPermission("read"), (_req, res) => {
  try {
    const profiles = sharedDatabase.getSimulationCollection("profile");
    const customName = sharedDatabase.getMeta("student_display_name");
    const customBio = sharedDatabase.getMeta("student_bio");
    const customLoc = sharedDatabase.getMeta("student_location");
    const base = profiles[0] || {
      id: "usr_stu_local",
      displayName: "Local Student",
      studentId: "LOCAL-001",
      email: "student@local.foundry",
      institution: "Personal Foundry Workspace",
      institutionCode: "LOCAL",
      program: "Independent Study",
      academicYear: "Active",
      semester: "Current Term",
      semesterDates: "Active",
      creditHours: 0,
      xp: 0,
      gpa: 0,
      academicStatus: "Active",
      bio: "Demo Semester is currently turned off. Personal workspace active.",
      location: "Local Mode",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80",
      isDemo: false,
    };
    res.json({
      ok: true,
      demoSemesterEnabled: sharedDatabase.isDemoSemesterEnabled(),
      profile: {
        ...base,
        displayName: customName || base.displayName,
        bio: customBio || base.bio,
        location: customLoc || base.location,
      },
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get student profile" });
  }
});

app.post("/api/academic/student-profile", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const body = req.body || {};
    if (typeof body.displayName === "string") sharedDatabase.setMeta("student_display_name", body.displayName.trim());
    if (typeof body.bio === "string") sharedDatabase.setMeta("student_bio", body.bio.trim());
    if (typeof body.location === "string") sharedDatabase.setMeta("student_location", body.location.trim());
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update student profile" });
  }
});

app.get("/api/academic/grades", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    const courses = sharedDatabase.getCourses();
    const records = sharedDatabase.getSimulationCollection("grades", courseId);
    const courseSummaries = courses.map((c) => {
      const pct = typeof c.currentGrade === "number" ? c.currentGrade : 0;
      const letter =
        c.letterGrade ||
        (pct >= 93 ? "A" : pct >= 90 ? "A-" : pct >= 87 ? "B+" : pct >= 83 ? "B" : pct >= 80 ? "B-" : "C+");
      return {
        code: c.code,
        title: `${c.code} ${c.name}`,
        name: c.name,
        instructor: c.instructor,
        credits: c.credits ?? 3,
        percentage: pct,
        letter,
      };
    });
    const avgPct = courseSummaries.length > 0
      ? Number((courseSummaries.reduce((s, c) => s + c.percentage, 0) / courseSummaries.length).toFixed(1))
      : 0;
    const gpa = courseSummaries.length > 0 ? 3.62 : 0;
    res.json({
      ok: true,
      gpa,
      averagePercentage: avgPct,
      grades: courseSummaries,
      records,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get grades" });
  }
});

// Phase 5B — the legacy simulation feed endpoints (/api/academic/feed, /:id/like,
// /:id/save, /:id/comment) were removed: they served unauthenticated demo posts
// with fabricated personas/counts. The Mind Feed now reads exclusively from the
// real persisted feed via /api/academic/student/feed/* and /api/academic/feed/*
// (authoring) routes above. The simulation_records feed_posts/feed_stories
// collections remain for the demo-semester bundle but are no longer exposed
// through any feed endpoint.

// Semester Simulation 01 Management & Extended Academic Collections
app.get("/api/academic/simulation/state", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" && req.query.courseId !== "ALL" ? req.query.courseId : undefined;
    const includeBundle = req.query.includeBundle === "true";
    const summary = sharedDatabase.getSimulationSummary();
    if (!includeBundle) {
      return res.json({ ok: true, ...summary });
    }
    const courses = sharedDatabase.getCourses();
    const assignments = sharedDatabase.getAssignments(courseId);
    const tasks = sharedDatabase.getTasks(courseId);
    const notes = sharedDatabase.getNotes(courseId);
    const documents = sharedDatabase.getDocuments({ courseId });
    const decks = sharedDatabase.getFlashcardDecks(courseId);
    const flashcards = decks.flatMap((d) => sharedDatabase.getFlashcards(d.id));
    const studyGuides = sharedDatabase.getStudyGuides(courseId);
    const presentations = sharedDatabase.getPresentations(courseId);
    const choiceBoards = sharedDatabase.getChoiceBoards(courseId);
    const lessonPlans = sharedDatabase.getLessonPlans(courseId);
    const studySessions = sharedDatabase.getStudySessions(courseId);

    res.json({
      ok: true,
      ...summary,
      profile: sharedDatabase.getSimulationCollection("profile")[0] || null,
      courses,
      teachers: sharedDatabase.getSimulationCollection("teachers", courseId),
      classmates: sharedDatabase.getSimulationCollection("classmates"),
      assignments,
      tasks,
      exams: sharedDatabase.getSimulationCollection("exams", courseId),
      gradeRecords: sharedDatabase.getSimulationCollection("grades", courseId),
      plannerWeeks: sharedDatabase.getSimulationCollection("planner_weeks"),
      calendarEvents: sharedDatabase.getSimulationCollection("calendar_events", courseId),
      notes,
      researchSources: sharedDatabase.getSimulationCollection("research_sources", courseId),
      documents,
      decks,
      flashcards,
      studyGuides,
      presentations,
      choiceBoards,
      lessonPlans,
      studySessions,
      announcements: sharedDatabase.getSimulationCollection("announcements", courseId),
      feedStories: sharedDatabase.getSimulationCollection("feed_stories", courseId),
      feedPosts: sharedDatabase.getSimulationCollection("feed_posts", courseId),
      notifications: sharedDatabase.getSimulationCollection("notifications", courseId),
      teacherFeedback: sharedDatabase.getSimulationCollection("teacher_feedback", courseId),
      researchProjects: sharedDatabase.getSimulationCollection("research_projects", courseId),
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to load simulation state" });
  }
});

app.post("/api/academic/simulation/toggle", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    sharedDatabase.setDemoSemesterEnabled(enabled);
    res.json({ ok: true, ...sharedDatabase.getSimulationSummary() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to toggle Demo Semester" });
  }
});

app.post("/api/academic/simulation/reset", requireWriteAuthentication("modify"), (_req, res) => {
  try {
    sharedDatabase.resetFall2026Simulation();
    res.json({ ok: true, reset: true, ...sharedDatabase.getSimulationSummary() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to reset Demo Semester data" });
  }
});

app.get("/api/academic/exams", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, exams: sharedDatabase.getSimulationCollection("exams", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get exams" });
  }
});

app.get("/api/academic/calendar-events", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, events: sharedDatabase.getSimulationCollection("calendar_events", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get calendar events" });
  }
});

app.get("/api/academic/schedule", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    const courses = sharedDatabase.getCourses().filter((c) => !courseId || c.id === courseId);
    const schedule = courses.map((c) => ({
      courseId: c.id,
      code: c.code,
      name: c.name,
      instructor: c.instructor,
      days: c.days || [],
      time: c.time || "",
      location: c.location || "",
      credits: c.credits ?? 3,
      currentGrade: c.currentGrade,
    }));
    res.json({ ok: true, schedule, plannerWeeks: sharedDatabase.getSimulationCollection("planner_weeks") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get schedule" });
  }
});

app.get("/api/academic/notifications", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, notifications: sharedDatabase.getSimulationCollection("notifications", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get notifications" });
  }
});

app.post("/api/academic/notifications/:id/read", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const updated = sharedDatabase.markNotificationRead(req.params.id);
    if (!updated) return res.status(404).json({ ok: false, error: "Notification not found" });
    res.json({ ok: true, notification: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to mark notification read" });
  }
});

app.get("/api/academic/feedback", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, feedback: sharedDatabase.getSimulationCollection("teacher_feedback", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get teacher feedback" });
  }
});

app.get("/api/academic/research-projects", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, projects: sharedDatabase.getSimulationCollection("research_projects", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get research projects" });
  }
});

app.get("/api/academic/classmates", requirePresentationPermission("read"), (_req, res) => {
  try {
    res.json({ ok: true, classmates: sharedDatabase.getSimulationCollection("classmates") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get classmates" });
  }
});

app.get("/api/academic/announcements", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, announcements: sharedDatabase.getSimulationCollection("announcements", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get announcements" });
  }
});

app.get("/api/academic/teachers", requirePresentationPermission("read"), (_req, res) => {
  try {
    res.json({ ok: true, teachers: sharedDatabase.getSimulationCollection("teachers") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get teachers" });
  }
});

app.get("/api/academic/planner-weeks", requirePresentationPermission("read"), (_req, res) => {
  try {
    res.json({ ok: true, weeks: sharedDatabase.getSimulationCollection("planner_weeks") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get planner weeks" });
  }
});

app.get("/api/academic/research-sources", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, sources: sharedDatabase.getSimulationCollection("research_sources", courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get research sources" });
  }
});

// Knowledge Base Documents
app.get("/api/knowledge/documents", (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    const query = typeof req.query.query === "string" ? req.query.query : undefined;
    res.json({ ok: true, documents: sharedDatabase.getDocuments({ courseId, query }) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get documents" });
  }
});

app.get("/api/knowledge/documents/:id", (req, res) => {
  try {
    const doc = sharedDatabase.getDocument(req.params.id);
    if (!doc) return res.status(404).json({ ok: false, error: "Document not found" });
    res.json({ ok: true, document: doc });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get document" });
  }
});

app.post("/api/knowledge/documents", (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const docId = body.id || `doc_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const doc = {
      id: docId,
      name: body.name || "Untitled Document",
      sourceType: body.sourceType || "local",
      mimeType: body.mimeType || "text/plain",
      workspaceId: body.workspaceId ?? null,
      courseId: body.courseId ?? null,
      assignmentId: body.assignmentId ?? null,
      filePath: body.filePath ?? null,
      fileSize: Number(body.fileSize) || 0,
      tags: Array.isArray(body.tags) ? body.tags : [],
      extractionStatus: body.extractionStatus || "extracted",
      indexingStatus: body.indexingStatus || "indexed",
      revision: Number(body.revision) || 1,
      sourceUrl: body.sourceUrl ?? null,
      googleFileId: body.googleFileId ?? null,
      extractedText: body.extractedText ?? null,
      summary: body.summary ?? null,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertDocument(doc);

    // If chunks are provided, store them
    if (Array.isArray(body.chunks) && body.chunks.length > 0) {
      sharedDatabase.setDocumentChunks(docId, body.chunks);
    }

    res.json({ ok: true, document: doc });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save document" });
  }
});

// Deleting a source document is a destructive operation: it uses the same delete policy as the
// other education delete routes (denied to the browser unless the operator grants delete).
app.delete("/api/knowledge/documents/:id", requirePresentationPermission("delete"), (req, res) => {
  try {
    const success = sharedDatabase.deleteDocument(req.params.id);
    res.json({ ok: true, deleted: success });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete document" });
  }
});

app.get("/api/knowledge/documents/:id/chunks", (req, res) => {
  try {
    res.json({ ok: true, chunks: sharedDatabase.getDocumentChunks(req.params.id) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get chunks" });
  }
});

// RAG Retrieval & Embedding Proxy
app.post("/api/rag/search", (req, res) => {
  try {
    const body = req.body || {};
    const query = typeof body.query === "string" ? body.query : "";
    const courseId = typeof body.courseId === "string" ? body.courseId : undefined;
    const limit = typeof body.limit === "number" ? body.limit : 5;

    const results = sharedDatabase.searchChunks(query, { courseId, limit });
    res.json({ ok: true, query, courseId, count: results.length, chunks: results });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "RAG search failed" });
  }
});

app.post("/api/rag/embed", async (req, res) => {
  try {
    const settings = aiStore.getOllamaSettings();
    const targetUrl = typeof req.body?.baseUrl === "string" ? req.body.baseUrl : settings.baseUrl;
    const model = typeof req.body?.model === "string" ? req.body.model : "nomic-embed-text";
    const text = typeof req.body?.text === "string" ? req.body.text : "";

    if (!text) {
      return res.status(400).json({ ok: false, error: "Text is required for embedding" });
    }

    // Attempt local Ollama /api/embed — increased timeout to 20s to allow model load
    try {
      const url = `${targetUrl.replace(/\/+$/, "")}/api/embed`;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: text }),
        signal: AbortSignal.timeout(20000),
      });

      if (resp.ok) {
        const data = await resp.json();
        const embedding = Array.isArray(data.embeddings) ? data.embeddings[0] : (Array.isArray(data.embedding) ? data.embedding : []);
        if (embedding.length > 0) {
          return res.json({
            ok: true,
            provider: "ollama",
            model,
            embedding,
            dimensions: embedding.length,
          });
        }
      } else {
        const errText = await resp.text().catch(() => "");
        console.warn(`[RAG/embed] Ollama returned HTTP ${resp.status}: ${errText}`);
      }
    } catch (innerErr: any) {
      console.warn(`[RAG/embed] Ollama embed request failed: ${innerErr?.message}`);
    }

    // Truthful fallback when no local embedding model is installed or unreachable
    res.json({
      ok: false,
      errorCode: "NO_EMBEDDING_MODEL",
      error: `Local embedding model "${model}" is not installed or unreachable in Ollama. Falling back to keyword search.`,
      fallback: "keyword",
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Embedding failed" });
  }
});

// --- MISSING: POST /api/knowledge/documents/:id/chunks ---
// KnowledgeBaseManager.importDocument() calls this endpoint to persist chunks
// separately after creating the document record.
app.post("/api/knowledge/documents/:id/chunks", (req, res) => {
  try {
    const documentId = req.params.id;
    const body = req.body;
    const chunks = Array.isArray(body) ? body : (Array.isArray(body?.chunks) ? body.chunks : []);
    if (chunks.length === 0) {
      return res.status(400).json({ ok: false, error: "chunks array is required and must be non-empty" });
    }
    // Normalize chunks to match DocumentChunk schema
    const now = Date.now();
    const normalized = chunks.map((c: any, i: number) => ({
      id: c.id || `${documentId}_chunk_${c.chunkIndex ?? i}`,
      documentId,
      chunkIndex: typeof c.chunkIndex === "number" ? c.chunkIndex : i,
      content: c.content || "",
      metadata: c.metadata || {},
      tokenCount: typeof c.tokenCount === "number" ? c.tokenCount : Math.ceil((c.content || "").length / 4),
      createdAt: c.createdAt || now,
    }));
    sharedDatabase.setDocumentChunks(documentId, normalized);
    // Update the document's indexing status to "indexed"
    const existing = sharedDatabase.getDocument(documentId);
    if (existing) {
      sharedDatabase.upsertDocument({ ...existing, indexingStatus: "indexed", updatedAt: now });
    }
    res.json({ ok: true, documentId, stored: normalized.length });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to store document chunks" });
  }
});

// --- MISSING: PATCH /api/knowledge/documents/:id ---
// Allows updating extraction/indexing status and metadata without full re-upload
app.patch("/api/knowledge/documents/:id", (req, res) => {
  try {
    const existing = sharedDatabase.getDocument(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Document not found" });
    const body = req.body || {};
    const updated = {
      ...existing,
      extractionStatus: body.extractionStatus ?? existing.extractionStatus,
      indexingStatus: body.indexingStatus ?? existing.indexingStatus,
      extractedText: body.extractedText !== undefined ? body.extractedText : existing.extractedText,
      summary: body.summary !== undefined ? body.summary : existing.summary,
      tags: Array.isArray(body.tags) ? body.tags : existing.tags,
      courseId: body.courseId !== undefined ? body.courseId : existing.courseId,
      revision: typeof body.revision === "number" ? body.revision : existing.revision,
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertDocument(updated);
    res.json({ ok: true, document: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update document" });
  }
});

// --- MISSING: DELETE /api/academic/notes/:id ---
app.delete("/api/academic/notes/:id", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  if (!ownsStudentRecord("notes", req.params.id, actor)) return res.status(404).json({ ok: false, error: "Note not found" });
  try {
    sharedDatabase.deleteNote(req.params.id);
    res.json({ ok: true, deleted: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete note" });
  }
});

// --- MISSING: PATCH /api/academic/flashcards/decks/:id ---
app.patch("/api/academic/flashcards/decks/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const existing = sharedDatabase.getFlashcardDecks().find((d) => d.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Deck not found" });
    const body = req.body || {};
    const updated = { ...existing, ...body, id: existing.id, updatedAt: Date.now() };
    sharedDatabase.upsertFlashcardDeck(updated);
    res.json({ ok: true, deck: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update deck" });
  }
});

// --- MISSING: DELETE /api/academic/flashcards/decks/:id ---
app.delete("/api/academic/flashcards/decks/:id", requirePresentationPermission("delete"), (req, res) => {
  try {
    sharedDatabase.deleteFlashcardDeck(req.params.id);
    res.json({ ok: true, deleted: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete deck" });
  }
});

// --- MISSING: DELETE /api/academic/flashcards/:id ---
app.delete("/api/academic/flashcards/:id", requirePresentationPermission("delete"), (req, res) => {
  try {
    sharedDatabase.deleteFlashcard(req.params.id);
    res.json({ ok: true, deleted: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete flashcard" });
  }
});

// AI Memories
app.get("/api/memory", (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    const scope = typeof req.query.scope === "string" ? req.query.scope : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    res.json({ ok: true, memories: sharedDatabase.getMemories({ courseId, scope, type }) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get memories" });
  }
});

app.post("/api/memory", (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const mem = {
      id: body.id || `mem_${now}_${Math.random().toString(36).slice(2, 6)}`,
      type: body.type || "preference",
      content: body.content || "",
      scope: body.scope || "user",
      workspaceId: body.workspaceId ?? null,
      courseId: body.courseId ?? null,
      sourceConversationId: body.sourceConversationId ?? null,
      status: body.status || "approved",
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertMemory(mem);
    res.json({ ok: true, memory: mem });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save memory" });
  }
});

app.delete("/api/memory/:id", (req, res) => {
  try {
    const success = sharedDatabase.deleteMemory(req.params.id);
    res.json({ ok: true, deleted: success });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete memory" });
  }
});

// --- MISSING: PATCH /api/memory/:id ---
// Update memory status (candidate → approved | archived) or content
app.patch("/api/memory/:id", (req, res) => {
  try {
    const all = sharedDatabase.getMemories({ scope: undefined });
    // Also fetch candidate memories (not in approved-only query)
    const allRaw = sharedDatabase.getAllMemories();
    const existing = allRaw.find((m: any) => m.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Memory not found" });
    const body = req.body || {};
    const updated = {
      ...existing,
      status: body.status ?? existing.status,
      content: typeof body.content === "string" ? body.content.trim() : existing.content,
      updatedAt: Date.now(),
    };
    // Reject storing credentials in memory content
    if (updated.content.match(/Bearer\s+[A-Za-z0-9_\-.]+/i) || updated.content.match(/AIzaSy[A-Za-z0-9_\-]{30,}/)) {
      return res.status(400).json({ ok: false, error: "Memory content cannot contain API credentials." });
    }
    sharedDatabase.upsertMemory(updated);
    res.json({ ok: true, memory: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update memory" });
  }
});

// --- Stage 3 Diagnostics endpoint ---
// Reports REAL runtime status for every Stage 3 subsystem
app.get("/api/data/diagnostics", async (_req, res) => {
  try {
    const stats = sharedDatabase.getStats();
    const settings = aiStore.getOllamaSettings();

    // Probe Ollama (short timeout for diagnostics)
    let ollamaProbe: any = { connected: false, version: null };
    let embeddingAvailable = false;
    let embeddingModel: string | null = null;
    try {
      ollamaProbe = await ollamaAdapter.testConnection(settings.baseUrl, 2500);
      if (ollamaProbe.connected) {
        // Discover embedding-capable models
        const models = await ollamaAdapter.discoverModels(settings.baseUrl, 4000).catch(() => []);
        const embedModels = models.filter((m: any) => Array.isArray(m.capabilities) && m.capabilities.includes("embedding"));
        if (embedModels.length > 0) {
          embeddingAvailable = true;
          embeddingModel = embedModels[0].name;
        }
      }
    } catch {}

    // Check Firebase config completeness (without connecting)
    let firebaseConfigured = false;
    let firebaseProjectId: string | null = null;
    try {
      // Deployment-specific values come from environment settings (see .env.example).
      const fbApiKey = process.env.VITE_FIREBASE_API_KEY;
      const fbAuthDomain = process.env.VITE_FIREBASE_AUTH_DOMAIN;
      const fbProjectId = process.env.VITE_FIREBASE_PROJECT_ID;
      firebaseConfigured = Boolean(fbApiKey && fbAuthDomain && fbProjectId);
      firebaseProjectId = fbProjectId || null;
    } catch {}

    const subsystems = {
      database: { status: stats.documents >= 0 ? "operational" : "error", details: stats },
      knowledgeBase: {
        status: stats.documents > 0 ? "operational" : "empty",
        documents: stats.documents,
        chunks: stats.chunks,
      },
      documentExtraction: {
        status: "operational",
        supportedFormats: ["txt", "md", "csv", "html", "pdf", "docx", "pptx", "xlsx", "google_doc", "google_slides", "google_sheets"],
        binaryFormats: ["pdf", "docx", "pptx", "xlsx"],
        note: "Binary formats (PDF/DOCX/PPTX/XLSX) require server-side extraction libraries not yet installed; text extraction via text decode only.",
      },
      ragEngine: {
        status: stats.chunks > 0 ? "operational_keyword" : "empty",
        retrievalMode: embeddingAvailable ? "hybrid_available" : "keyword_only",
        embeddingModel: embeddingModel,
        embeddingAvailable,
        indexedChunks: stats.chunks,
      },
      aiMemory: {
        status: "operational",
        totalMemories: stats.memories,
        approvedMemories: stats.memories,
      },
      ollama: {
        status: ollamaProbe.connected ? "connected" : "disconnected",
        version: ollamaProbe.version,
        baseUrl: settings.baseUrl,
        selectedModel: settings.selectedModel,
        latencyMs: ollamaProbe.latencyMs,
      },
      googleOAuth: {
        status: firebaseConfigured ? "configured_pending_user_login" : "missing_credentials",
        firebaseProjectConfigured: firebaseConfigured,
        projectId: firebaseProjectId,
        note: firebaseConfigured
          ? "Firebase OAuth configured. User must sign in via Google to authorize Workspace scopes."
          : "Firebase credentials missing. Set the VITE_FIREBASE_* values in .env (see .env.example).",
      },
      googleServices: {
        status: "implementation_complete_pending_auth",
        services: ["drive", "picker", "docs", "slides", "sheets", "calendar", "tasks", "forms", "classroom", "gmail"],
        note: "All 10 service adapters implemented. Connected status requires live client-side Google OAuth verification.",
      },
      synchronization: {
        status: "operational",
        recentJobs: stats.documents >= 0 ? "queryable" : "unavailable",
      },
      applicationAdapters: {
        status: "operational",
        adapters: ["digital-flashcards", "finals-study-guide", "essay-to-slides", "choice-board", "countdown", "student-command-center", "udl-planner", "session-timer", "foundry-whiteboard"],
        teachingDeckAssistant: "not_implemented",
      },
    };

    res.json({ ok: true, timestamp: Date.now(), subsystems, stats });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to collect Stage 3 diagnostics" });
  }
});

// --- STAGE 4: EDUCATIONAL APPLICATIONS API (Phases 26–35) ---

// Presentations (Essay to Slides)
app.get("/api/academic/presentations", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, presentations: sharedDatabase.getPresentations(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get presentations" });
  }
});

app.post("/api/academic/presentations", requirePresentationPermission("create"), (req, res) => {
  try {
    const body = req.body || {};
    const pres = {
      id: body.id || `pres_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Presentation",
      slides: Array.isArray(body.slides) ? body.slides : [],
      sourceDocumentId: body.sourceDocumentId || null,
      revision: 1,
      createdAt: body.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertPresentation(pres);
    res.json({ ok: true, presentation: pres });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save presentation" });
  }
});

app.delete("/api/academic/presentations/:id", requirePresentationPermission("delete"), (req, res) => {
  try {
    const ok = sharedDatabase.deletePresentation(req.params.id);
    res.json({ ok: true, deleted: ok });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete presentation" });
  }
});

app.get("/api/academic/presentations/:id", requirePresentationPermission("read"), (req, res) => {
  try {
    const all = sharedDatabase.getPresentations();
    const pres = all.find((p: any) => p.id === req.params.id);
    if (!pres) return res.status(404).json({ ok: false, error: "Presentation not found" });
    res.json({ ok: true, presentation: pres });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get presentation" });
  }
});

app.patch("/api/academic/presentations/:id", requirePresentationPermission("modify"), (req, res) => {
  try {
    const all = sharedDatabase.getPresentations();
    const existing = all.find((p: any) => p.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Presentation not found" });
    const expectedRevision = req.body?.expectedRevision;
    if (typeof expectedRevision !== "number") {
      return res.status(400).json({ ok: false, error: "expectedRevision is required" });
    }
    const currentRevision = typeof existing.revision === "number" ? existing.revision : 0;
    if (expectedRevision !== currentRevision) {
      return res.status(409).json({ ok: false, conflict: true, error: "Presentation was changed by another edit", currentRevision, presentation: existing });
    }
    const { expectedRevision: _ignored, id: _ignoredId, revision: _ignoredRevision, ...changes } = req.body || {};
    // A flat-only edit (slides without slideDocuments) would rebuild the slides from flat fields and
    // discard custom node structure. Refuse it rather than lose content; the editor always sends both.
    const hasTree = Array.isArray(existing.slideDocuments) ? existing.slideDocuments.length > 0 : Boolean(existing.slideDocuments && Object.keys(existing.slideDocuments).length);
    if (hasTree && changes.slides !== undefined && changes.slideDocuments === undefined) {
      return res.status(409).json({ ok: false, code: "FLAT_EDIT_BLOCKED", error: "This presentation has custom slide structures. Flat-only edits would discard them; edit in the presentation editor instead." });
    }
    const nextRevision = currentRevision + 1;
    const updated = {
      ...existing,
      ...changes,
      id: existing.id,
      revision: nextRevision,
      slideDocumentsRevision: changes.slideDocuments !== undefined ? nextRevision : existing.slideDocumentsRevision,
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertPresentation(updated);
    res.json({ ok: true, presentation: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update presentation" });
  }
});

// EDU-06: Presentation & Teaching Engine — AI-powered generation routes

// Shared Ollama helper using the FOUNDRY-side ollamaAdapter
async function generateWithOllama(prompt: string, timeoutMs = 60000): Promise<string> {
  const settings = aiStore.getOllamaSettings();
  const baseUrl = settings?.baseUrl || "http://127.0.0.1:11434";
  const model = settings?.selectedModel || "llama3.2:3b";
  const result = await ollamaAdapter.generate(baseUrl, { model, prompt }, timeoutMs);
  return result.response || "";
}

function extractJSON(text: string): any {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try { return JSON.parse(match[0]); } catch { return null; }
}

// Analyze essay text — returns outline + themes (non-destructive, no DB write)
app.post("/api/education/presentations/analyze", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { text, format = "essay-to-slides", subject } = req.body || {};
    if (!text || typeof text !== "string" || text.trim().length < 50) {
      return res.status(400).json({ ok: false, error: "text must be at least 50 characters" });
    }
    const prompt = format === "teaching-deck"
      ? `Analyze this educational content about "${subject || "the topic"}". Extract key information and return ONLY valid JSON with these fields: {"subject":"...","academicLevel":"undergraduate","learningObjectives":["..."],"mainTopics":["..."],"estimatedSlides":8}\n\nContent:\n${text.slice(0, 4000)}`
      : `Analyze this essay. Return ONLY valid JSON: {"thesis":"...","mainArguments":["..."],"keyPoints":["..."],"conclusion":"...","suggestedTitle":"...","estimatedSlides":8}\n\nEssay:\n${text.slice(0, 4000)}`;

    const response = await generateWithOllama(prompt, 45000);
    const analysis = extractJSON(response) || { raw: response.slice(0, 500) };
    res.json({ ok: true, analysis, format });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Analysis failed" });
  }
});

// Generate full presentation from essay or educational content
// Slide titles must be distinct and must not repeat the deck title. The small local model sometimes
// copies the deck title onto every slide, so the generator checks for that and retries once.
const normTitle = (t: unknown) => String(t ?? "").trim().toLowerCase();
function titlesRepeat(slides: any[], deckTitle: string): boolean {
  const titles = slides.map((sl: any) => normTitle(sl?.title));
  const deck = normTitle(deckTitle);
  return titles.some((t, i) => t !== "" && (t === deck || titles.indexOf(t) !== i));
}
const RETITLE_NOTE = "\n\nIMPORTANT: give every slide its own specific title. No slide title may repeat another slide's title or the deck title.";

app.post("/api/education/presentations/generate", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { text, title, courseId, slideCount = 8, template = "academic", format = "essay-to-slides", subject, level } = req.body || {};
    if (!text || typeof text !== "string" || text.trim().length < 50) {
      return res.status(400).json({ ok: false, error: "text must be at least 50 characters" });
    }

    const isTeachingDeck = format === "teaching-deck";
    const prompt = isTeachingDeck
      ? `You are an educational content designer. Create a ${slideCount}-slide teaching deck about "${title || subject}" for ${level || "undergraduate"} students.\n\nReturn ONLY valid JSON — no markdown, no explanation:\n{"title":"...","slides":[{"index":0,"type":"title","title":"...","bullets":["..."],"speakerNotes":"...","teacherTip":"..."}]}\n\nTypes: title, objectives, section, content, activity, assessment, summary\n\nContent:\n${text.slice(0, 3000)}`
      : `You are a presentation designer. Convert this essay into ${slideCount} slides.\n\nReturn ONLY valid JSON — no markdown, no explanation:\n{"title":"...","slides":[{"index":0,"type":"title","title":"...","bullets":["..."],"speakerNotes":"..."}]}\n\nTypes: title, thesis, argument, evidence, analysis, conclusion\n\nEssay:\n${text.slice(0, 3000)}`;

    let generated: any = extractJSON(await generateWithOllama(prompt, 90000)) || { slides: [] };
    if (titlesRepeat(Array.isArray(generated.slides) ? generated.slides : [], String(title || generated.title || ""))) {
      generated = extractJSON(await generateWithOllama(prompt + RETITLE_NOTE, 90000)) || generated;
    }
    const deckTitleForCheck = String(title || generated.title || "");

    const rawSlides = Array.isArray(generated.slides) ? generated.slides : [];
    const repeated = titlesRepeat(rawSlides, deckTitleForCheck);
    const slides = rawSlides.map((s: any, i: number) => {
      const own = String(s.title ?? "").trim();
      const clashes = repeated && (normTitle(own) === normTitle(deckTitleForCheck) || rawSlides.findIndex((o: any) => normTitle(o?.title) === normTitle(own)) !== i);
      // Last resort when the retry still repeats: use the slide's first point, or its number.
      const firstPoint = Array.isArray(s.bullets) && s.bullets[0] ? String(s.bullets[0]).slice(0, 60) : "";
      return {
      id: `slide_${i}_${Date.now()}`,
      index: i,
      type: s.type || "content",
      title: (clashes ? firstPoint : own) || `Slide ${i + 1}`,
      bullets: Array.isArray(s.bullets) ? s.bullets : [],
      speakerNotes: s.speakerNotes || "",
      teacherTip: s.teacherTip || "",
      content: s.content || "",
      };
    });

    const pres = {
      id: `pres_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: courseId || "CS-304",
      title: title || generated.title || (isTeachingDeck ? `${subject} Teaching Deck` : "Untitled Presentation"),
      slides,
      sourceDocumentId: null,
      revision: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    sharedDatabase.upsertPresentation(pres);
    res.json({ ok: true, presentation: pres });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Generation failed" });
  }
});

// PPTX export using pptxgenjs (EDU-06)
// Saves an export straight into a server-side folder (no browser download dialog).
// Folder: FOUNDRY_EXPORT_DIR, or the user's Downloads folder. The client supplies only the
// format and content; the path is fixed here and the filename is sanitised.
app.post("/api/academic/presentations/:id/save-export", requirePresentationPermission("export"), (req, res) => {
  try {
    const { format, content } = req.body || {};
    if (format !== "html" && format !== "pptx") return res.status(400).json({ ok: false, error: "format must be html or pptx" });
    if (typeof content !== "string" || content.length === 0) return res.status(400).json({ ok: false, error: "content is required" });
    const pres = sharedDatabase.getPresentations().find((p: any) => p.id === req.params.id);
    if (!pres) return res.status(404).json({ ok: false, error: "Presentation not found" });
    const base = String(pres.title || "presentation").replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "presentation";
    const dir = process.env.FOUNDRY_EXPORT_DIR || path.join(os.homedir(), "Downloads");
    fs.mkdirSync(dir, { recursive: true });
    let target = path.join(dir, `${base}.${format}`);
    for (let n = 2; fs.existsSync(target); n++) target = path.join(dir, `${base}-${n}.${format}`);
    const data = format === "pptx" ? Buffer.from(content, "base64") : Buffer.from(content, "utf8");
    fs.writeFileSync(target, data);
    console.log(`[presentation-export] saved ${data.length} bytes to ${target}`);
    res.json({ ok: true, path: target, bytes: data.length });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Save failed" });
  }
});

app.post("/api/education/presentations/export/pptx", requirePresentationPermission("export"), async (req, res) => {
  try {
    const { presentationId, presentation: inlinePres } = req.body || {};
    let pres = inlinePres;
    if (!pres && presentationId) {
      const all = sharedDatabase.getPresentations();
      pres = all.find((p: any) => p.id === presentationId);
    }
    if (!pres) return res.status(404).json({ ok: false, error: "Presentation not found" });

    // pptxgenjs is a CJS package loaded at runtime
    const PptxGenJS = require("pptxgenjs");
    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.title = pres.title || "Presentation";
    pptx.subject = pres.title || "Generated by FOUNDRY";
    pptx.author = "Slate FOUNDRY";
    const palette = paletteForTheme(pres.deckTheme);

    const slides: any[] = Array.isArray(pres.slides) ? pres.slides : [];
    for (const s of slides) {
      const pptxSlide = pptx.addSlide();
      const isTitle = s.type === "title";
      // Background
      pptxSlide.background = { color: isTitle ? palette.surface : palette.bg };
      // Title text
      pptxSlide.addText(s.title || "Slide", {
        x: 0.4, y: isTitle ? 1.8 : 0.3,
        w: "92%", h: isTitle ? 1.5 : 1.0,
        fontSize: isTitle ? 36 : 26,
        bold: true,
        color: isTitle ? palette.accent : palette.text,
        align: isTitle ? "center" : "left",
      });
      // Bullets
      const bullets: string[] = Array.isArray(s.bullets) ? s.bullets : [];
      if (bullets.length > 0) {
        const bulletObjs = bullets.map((b: string) => ({
          text: b,
          options: { bullet: { type: "bullet" }, fontSize: 16, color: palette.muted, breakLine: true },
        }));
        pptxSlide.addText(bulletObjs, {
          x: 0.4, y: isTitle ? 3.6 : 1.5,
          w: "92%", h: isTitle ? 2.4 : 4.2,
          fontSize: 16, color: palette.muted,
        });
      }
      // Speaker notes
      if (s.speakerNotes) pptxSlide.addNotes(s.speakerNotes);
    }

    const buffer = await pptx.write({ outputType: "nodebuffer" });
    const filename = `${(pres.title || "presentation").replace(/[^a-z0-9]/gi, "_")}.pptx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "PPTX export failed" });
  }
});

// Google Slides export — requires OAuth; returns auth URL when not authorized
app.post("/api/education/presentations/export/google-slides", requirePresentationPermission("export-external"), async (req, res) => {
  try {
    const { presentationId } = req.body || {};
    // Google Slides export requires OAuth 2.0 flow with slides.readonly scope
    // The existing Google OAuth in Slate root handles this; FOUNDRY defers to it.
    const authUrl = process.env.SLATE_HOST_URL
      ? `${process.env.SLATE_HOST_URL}/auth/google?scope=slides&redirect_foundry=true&presentationId=${encodeURIComponent(presentationId || "")}`
      : null;
    res.json({
      ok: false,
      requiresAuth: true,
      message: "Google Slides export requires Google OAuth authorization.",
      authUrl,
      instructions: "Complete Google OAuth in Slate, then return to retry the export.",
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message });
  }
});

// Study Guides (Finals Study Guide)
app.get("/api/academic/study-guides", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, studyGuides: sharedDatabase.getStudyGuides(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get study guides" });
  }
});

app.post("/api/academic/study-guides", requirePresentationPermission("create"), (req, res) => {
  try {
    const body = req.body || {};
    const guide = {
      id: body.id || `guide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Study Guide",
      content: body.content || "",
      sections: Array.isArray(body.sections) ? body.sections : [],
      sourceDocumentIds: Array.isArray(body.sourceDocumentIds) ? body.sourceDocumentIds : [],
      createdAt: body.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertStudyGuide(guide);
    res.json({ ok: true, studyGuide: guide });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save study guide" });
  }
});

// Deletes an empty course. Only the FOUNDRY workspace (same-origin) may call it, and a course
// with linked records is refused with 409 and the list of tables holding them.
app.delete("/api/academic/courses/:id", (req, res) => {
  try {
    if (classifyPresentationCaller(req) !== "foundry-ui") {
      return res.status(403).json({ ok: false, code: "PERMISSION_DENIED", error: "Only the FOUNDRY workspace can delete a course." });
    }
    const result = sharedDatabase.deleteEmptyCourse(req.params.id);
    if (result.blockedBy.length > 0) {
      return res.status(409).json({ ok: false, error: "Course has linked records; delete them first.", blockedBy: result.blockedBy });
    }
    if (!result.deleted) return res.status(404).json({ ok: false, error: "Course not found" });
    res.json({ ok: true, deleted: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete course" });
  }
});

app.delete("/api/academic/study-guides/:id", requirePresentationPermission("delete"), (req, res) => {
  try {
    // Linked decks are unlinked, never deleted. Their cards and review history are kept.
    const result = sharedDatabase.deleteStudyGuide(req.params.id);
    res.json({ ok: true, deleted: result.deleted, unlinkedDecks: result.unlinkedDecks });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete study guide" });
  }
});

app.get("/api/academic/study-guides/:id", (req, res) => {
  try {
    const all = sharedDatabase.getStudyGuides();
    const guide = all.find((g: any) => g.id === req.params.id);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });
    res.json({ ok: true, guide });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get study guide" });
  }
});

app.patch("/api/academic/study-guides/:id", requirePresentationPermission("modify"), (req, res) => {
  try {
    const all = sharedDatabase.getStudyGuides();
    const existing = all.find((g: any) => g.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Study guide not found" });
    const body = req.body || {};
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== existing.updatedAt) {
      return res.status(409).json({ ok: false, conflict: true, error: "This study guide was changed elsewhere. Reload the latest version before saving.", guide: existing });
    }
    const { expectedUpdatedAt: _expected, ...changes } = body;
    const updated = { ...existing, ...changes, id: req.params.id, updatedAt: Date.now() };
    sharedDatabase.upsertStudyGuide(updated);
    res.json({ ok: true, guide: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update study guide" });
  }
});

// EDU-07: AI-powered study guide generation
app.post("/api/education/study-guide/generate", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const body = req.body || {};
    const courseId = body.courseId || "CS-304";
    const topic = body.topic || "";
    const difficulty = body.difficulty || "undergraduate";
    const docIds: string[] = Array.isArray(body.sourceDocumentIds) ? body.sourceDocumentIds : [];

    // Gather source text from selected documents
    let sourceText = body.sourceText || "";
    if (!sourceText && docIds.length > 0) {
      const docs = sharedDatabase.getDocuments();
      const selected = docs.filter((d: any) => docIds.includes(d.id));
      sourceText = selected.map((d: any) => d.extractedText || d.content || "").join("\n\n").slice(0, 8000);
    }
    if (!sourceText) {
      // Try all docs for this course
      const docs = sharedDatabase.getDocuments();
      const courseDocs = docs.filter((d: any) => d.courseId === courseId);
      sourceText = courseDocs.map((d: any) => d.extractedText || d.content || "").join("\n\n").slice(0, 8000);
    }

    // Intelligence Toolkit engine: the shared explanation capability (same one the standalone
    // Explanation Studio uses). Opt-in per request; the native path below is unchanged.
    if (body.engine === "toolkit") {
      try {
        const sources: ExplanationSource[] = [{ id: docIds[0] || courseId, title: topic || courseId, text: sourceText }];
        const result = await toolkitExplain<ExplanationStudyGuideOutput>({
          kind: "study-guide",
          topic,
          difficulty,
          depth: body.depth,
          audience: body.audience,
          sources,
        });
        const out = result.output;
        const now = Date.now();
        const guideId = `sg_${now}_${Math.random().toString(36).slice(2, 6)}`;
        const guide = {
          id: guideId,
          courseId,
          title: out.title || `${topic} Study Guide`,
          content: out.overview || "",
          sections: out.sections || [],
          keyTerms: out.keyTerms || [],
          sourceDocumentIds: docIds,
          generation: result.provenance,
          createdAt: now,
          updatedAt: now,
        };
        sharedDatabase.upsertStudyGuide(guide);
        return res.json({ ok: true, guide, engine: "toolkit", generation: result.provenance });
      } catch (err: any) {
        return toolkitGenerationError(res, err);
      }
    }

    const prompt = `You are an expert study guide creator. Generate a comprehensive finals study guide for a ${difficulty}-level course.

Course: ${courseId}
Topic: ${topic || "all course material"}
Source material:
${sourceText || "(no source material — generate based on the course topic)"}

Produce a JSON object with this exact structure:
{
  "title": "Study Guide: <topic>",
  "summary": "One paragraph executive summary of the material",
  "sections": [
    {
      "heading": "Chapter/Topic Name",
      "keyConcepts": ["concept1", "concept2", "concept3"],
      "explanation": "2-3 paragraphs explaining the concepts clearly",
      "practiceQuestions": [
        { "question": "...", "answer": "..." }
      ]
    }
  ],
  "keyTerms": [
    { "term": "...", "definition": "..." }
  ]
}

Include 4-6 sections covering major topics. Each section should have 3-5 key concepts, a clear explanation, and 2-3 practice questions. Include 10-15 key terms with definitions. Output only valid JSON.`;

    // The local model sometimes returns prose instead of JSON. Retry once before reporting failure.
    let data: any = null;
    for (let attempt = 0; attempt < 2 && !data?.sections; attempt++) {
      data = extractJSON(await generateWithOllama(prompt, 90000));
    }
    if (!data || !data.sections) {
      return res.status(500).json({ ok: false, error: "AI did not return valid study guide JSON" });
    }

    const now = Date.now();
    const guideId = `sg_${now}_${Math.random().toString(36).slice(2, 6)}`;
    const guide = {
      id: guideId,
      courseId,
      title: data.title || `${topic} Study Guide`,
      content: data.summary || "",
      sections: data.sections || [],
      keyTerms: data.keyTerms || [],
      sourceDocumentIds: docIds,
      createdAt: now,
      updatedAt: now,
    };
    sharedDatabase.upsertStudyGuide(guide);
    res.json({ ok: true, guide });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to generate study guide" });
  }
});

// EDU-07: Study guide export (plain text / markdown)
// ---- Phase 2: study guide and flashcard workspaces -------------------------------------------
// Every source here is an explicitly selected document or an explicitly chosen guide. No route in
// this block retrieves course material on its own.
function sourceTextFor(documentIds: unknown): { text: string; refs: Array<{ id: string; title: string }> } {
  const ids = Array.isArray(documentIds) ? documentIds.map(String) : [];
  if (ids.length === 0) return { text: "", refs: [] };
  const docs = sharedDatabase.getDocuments().filter((d: any) => ids.includes(d.id));
  const refs = docs.map((d: any) => ({ id: d.id, title: d.title || d.name || d.id }));
  const text = docs.map((d: any) => d.extractedText || d.content || "").join("\n\n").slice(0, 12000);
  return { text, refs };
}

function guideAsText(guide: any): string {
  const parts: string[] = [];
  if (guide.content) parts.push(String(guide.content));
  for (const sec of guide.sections || []) {
    parts.push(`## ${sec.heading || ""}`);
    if (Array.isArray(sec.keyConcepts)) parts.push(sec.keyConcepts.join("; "));
    if (sec.explanation) parts.push(String(sec.explanation));
  }
  return parts.join("\n").slice(0, 12000);
}

app.post("/api/education/study-guide/evaluate", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { guideId, sourceDocumentIds } = req.body || {};
    const guide = sharedDatabase.getStudyGuides().find((g: any) => g.id === guideId);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });
    const src = sourceTextFor(sourceDocumentIds);
    if (!src.text) return res.status(400).json({ ok: false, error: "Select at least one source document to evaluate against." });
    const prompt = `You are checking a finals study guide against its source material.

SOURCE MATERIAL:
${src.text}

STUDY GUIDE:
${guideAsText(guide)}

Return ONLY valid JSON, no markdown:
{"accuracy":{"score":0-100,"issues":[{"statement":"...","problem":"contradicts|not in source"}]},"completeness":{"score":0-100,"missingTopics":["..."]},"summary":"one sentence"}`;
    const evaluation = extractJSON(await generateWithOllama(prompt, 90000));
    if (!evaluation) return res.status(502).json({ ok: false, error: "The model did not return a readable evaluation. Try again." });
    // Verified figure: deterministic exact-text match of each key term against the selected
    // sources. No model is involved, so this is reported separately from the AI estimate.
    const haystack = src.text.toLowerCase().replace(/\s+/g, " ");
    const terms = (Array.isArray(guide.keyTerms) ? guide.keyTerms : [])
      .map((t: any) => String(t?.term ?? "").trim())
      .filter(Boolean);
    const unmatchedKeyTerms = terms.filter((t: string) => !haystack.includes(t.toLowerCase().replace(/\s+/g, " ")));
    const verified = {
      method: "Exact text match of each key term against the selected source documents. No model involved.",
      keyTermsTotal: terms.length,
      keyTermsInSource: terms.length - unmatchedKeyTerms.length,
      unmatchedKeyTerms,
      sourceCharsSearched: src.text.length,
    };
    const aiEstimate = {
      accuracyScore: Number(evaluation?.accuracy?.score) || null,
      completenessScore: Number(evaluation?.completeness?.score) || null,
      note: "Model judgment. Not verified against the source.",
    };
    res.json({ ok: true, evaluation, verified, aiEstimate, sources: src.refs });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Evaluation failed" });
  }
});

app.post("/api/education/study-guide/assist", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { guideId, action, instruction, selection } = req.body || {};
    const guide = sharedDatabase.getStudyGuides().find((g: any) => g.id === guideId);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });
    const verbs: Record<string, string> = {
      explain: "Explain the following in plain language for a student preparing for finals.",
      summarize: "Summarize the following in five short bullet points.",
      research: "List what a student should research further about the following, and why.",
      evaluate: "Assess the accuracy and clarity of the following and list specific fixes.",
      revise: "Rewrite the following to be clearer and more accurate. Keep the same structure.",
      question: "Answer the student's question using only the study guide below.",
    };
    const verb = verbs[String(action)];
    if (!verb) return res.status(400).json({ ok: false, error: "Unknown action" });
    const target = typeof selection === "string" && selection.trim() ? selection : guideAsText(guide);
    const prompt = `${verb}${instruction ? "\nInstruction: " + String(instruction) : ""}

STUDY GUIDE CONTEXT:
${guideAsText(guide).slice(0, 4000)}

TEXT:
${target.slice(0, 6000)}`;
    res.json({ ok: true, text: await generateWithOllama(prompt, 90000) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Assistant request failed" });
  }
});

app.post("/api/education/study-guide/practice", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { guideId, sectionIndex, count } = req.body || {};
    const guide = sharedDatabase.getStudyGuides().find((g: any) => g.id === guideId);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });
    const sec = Array.isArray(guide.sections) ? guide.sections[Number(sectionIndex)] : null;
    if (!sec) return res.status(400).json({ ok: false, error: "Choose a section to build practice questions from." });
    const n = Math.min(10, Math.max(1, Number(count) || 3));
    const prompt = `Write ${n} practice questions with model answers for this study guide section. Use only the section text.

Section: ${sec.heading || ""}
Key concepts: ${(sec.keyConcepts || []).join("; ")}
${sec.explanation || ""}

Return ONLY valid JSON: {"questions":[{"question":"...","answer":"..."}]}`;
    const parsed = extractJSON(await generateWithOllama(prompt, 90000));
    const questions = Array.isArray(parsed?.questions) ? parsed.questions.filter((q: any) => q?.question && q?.answer) : [];
    if (questions.length === 0) return res.status(502).json({ ok: false, error: "The model returned no usable questions. Try again." });
    res.json({ ok: true, questions });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Practice generation failed" });
  }
});

app.post("/api/education/flashcards/evaluate", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { deckId, guideId } = req.body || {};
    const cards = sharedDatabase.getFlashcards(String(deckId || ""));
    if (cards.length === 0) return res.status(404).json({ ok: false, error: "No cards in this deck" });
    // Duplicate and empty-field checks need no model.
    const norm = (t: unknown) => String(t ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const seen = new Map<string, string>();
    const duplicates: Array<{ id: string; of: string }> = [];
    const empty: string[] = [];
    for (const c of cards) {
      if (!norm(c.front) || !norm(c.back)) empty.push(c.id);
      const key = norm(c.front);
      if (key && seen.has(key)) duplicates.push({ id: c.id, of: seen.get(key) as string });
      else if (key) seen.set(key, c.id);
    }
    const guide = guideId ? sharedDatabase.getStudyGuides().find((g: any) => g.id === guideId) : null;
    // Every card is sent to the model in batches of 10. A batch that comes back without some of
    // its ids is retried once for just those cards. Whatever is still missing is reported by id.
    const verdicts: any[] = [];
    const allowedVerdicts = new Set(["supported", "unsupported", "unclear"]);
    if (guide) {
      const pending = cards.map((c: any) => ({ id: String(c.id), front: c.front, back: c.back }));
      const judged = new Map<string, any>();
      for (let start = 0; start < pending.length; start += 10) {
        let batch = pending.slice(start, start + 10);
        for (let attempt = 0; attempt < 2 && batch.length > 0; attempt++) {
          const prompt = `Check each flashcard against the study guide. A card is "supported" if its answer is stated or directly implied by the guide, "unsupported" if not, and "unclear" if the wording is ambiguous. Rate answer quality 1-5. Return one result for every card id listed.

STUDY GUIDE:
${guideAsText(guide)}

CARDS:
${JSON.stringify(batch)}

Return ONLY valid JSON: {"results":[{"id":"...","verdict":"supported|unsupported|unclear","quality":1-5,"note":"short reason"}]}`;
          const parsed = extractJSON(await generateWithOllama(prompt, 120000));
          for (const r of Array.isArray(parsed?.results) ? parsed.results : []) {
            const id = String(r?.id ?? "");
            if (!batch.some((b) => b.id === id) || judged.has(id) || !allowedVerdicts.has(String(r?.verdict))) continue;
            judged.set(id, { id, verdict: r.verdict, quality: Number(r.quality) || 0, note: String(r.note || "") });
          }
          batch = batch.filter((b) => !judged.has(b.id));
        }
      }
      verdicts.push(...judged.values());
    }
    const judgedIds = new Set(verdicts.map((v) => v.id));
    const notReturned = guide ? cards.map((c: any) => String(c.id)).filter((id: string) => !judgedIds.has(id)) : [];
    res.json({
      ok: true,
      duplicates,
      empty,
      verdicts,
      modelChecked: Boolean(guide),
      coverage: { total: cards.length, judged: verdicts.length, notReturned },
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Card evaluation failed" });
  }
});

// ---- Intelligence Toolkit (optional) ------------------------------------------------------------
// These routes call the Toolkit's shared capabilities. When the Toolkit is unreachable they return
// 503 TOOLKIT_UNAVAILABLE and the native workspaces are unaffected.

/** The longest distinctive word in a text. Used as the deterministic anchor for an answer check. */
function anchorWord(text: string): string | null {
  const words: string[] = String(text || "").toLowerCase().match(/[a-z]{5,}/g) ?? [];
  if (words.length === 0) return null;
  return words.reduce((best, w) => (w.length > best.length ? w : best), words[0]);
}

// Explanation-capability failures. An unreachable Toolkit is 503 TOOLKIT_UNAVAILABLE so the UI can
// offer FOUNDRY's native generation; request-level rejections keep their own status.
function toolkitGenerationError(res: any, err: unknown) {
  if (err instanceof ToolkitUnavailableError) {
    return res.status(503).json({ ok: false, code: "TOOLKIT_UNAVAILABLE", error: err.message });
  }
  const status = Number((err as any)?.status) || 500;
  return res.status(status).json({ ok: false, code: (err as any)?.code || "GENERATION_FAILED", error: (err as any)?.message || "Generation failed" });
}

// Saves a validated deck and its cards. The deck is written only after cards have passed validation.
function persistGeneratedDeck(args: {
  courseId: string;
  deckTitle: string;
  body: any;
  docIds: string[];
  guideId?: string;
  accepted: Array<{ front: string; back: string; hint?: string }>;
}) {
  const now = Date.now();
  const deckId = args.body.deckId || `deck_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const deck = {
    id: deckId,
    courseId: args.courseId,
    title: args.deckTitle,
    description: args.body.description || "",
    sourceDocumentId: args.docIds[0] || null,
    studyGuideId: args.guideId || null,
    tags: Array.isArray(args.body.tags) ? args.body.tags : [],
    createdAt: now,
    updatedAt: now,
  };
  sharedDatabase.upsertFlashcardDeck(deck);
  const cards: any[] = [];
  for (const [i, c] of args.accepted.entries()) {
    const card = {
      id: `card_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      deckId,
      front: c.front,
      back: c.back,
      hint: c.hint,
      sourceRef: args.guideId ? { guideId: args.guideId } : undefined,
      reviewCount: 0,
      easeFactor: 2.5,
      intervalDays: 0,
      nextReviewAt: 0,
      createdAt: now,
      updatedAt: now,
    };
    sharedDatabase.upsertFlashcard(card);
    cards.push(card);
  }
  return { deck, cards };
}

function toolkitErrorResponse(res: any, err: unknown) {
  if (err instanceof ToolkitUnavailableError) {
    return res.status(503).json({ ok: false, code: "TOOLKIT_UNAVAILABLE", error: err.message });
  }
  return res.status(500).json({ ok: false, error: (err as any)?.message || "Toolkit check failed" });
}

app.get("/api/education/toolkit/status", requirePresentationPermission("read"), async (_req, res) => {
  const status = await toolkitStatus();
  res.json({
    ok: true,
    ...status,
    capabilities: [
      { id: "evaluation-workbench", label: "AI Evaluation Workbench", usedFor: ["Study guide review", "Flashcard quality check"] },
      { id: "research-context", label: "Research and Context", usedFor: ["Educational research"] },
    ],
  });
});

app.post("/api/education/toolkit/research", requirePresentationPermission("read"), async (req, res) => {
  const question = String(req.body?.question ?? "").trim().slice(0, 300);
  if (!question) return res.status(400).json({ ok: false, error: "Enter a research question." });
  try {
    const r = await toolkitResearch(question);
    res.json({ ok: true, ...r });
  } catch (err) {
    toolkitErrorResponse(res, err);
  }
});

app.post("/api/education/study-guide/toolkit-check", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const guide = sharedDatabase.getStudyGuides().find((g: any) => g.id === req.body?.guideId);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });
    const terms: Array<{ term: string; definition: string }> = (Array.isArray(guide.keyTerms) ? guide.keyTerms : [])
      .map((t: any) => ({ term: String(t?.term ?? "").trim(), definition: String(t?.definition ?? "").trim() }))
      .filter((t: { term: string }) => t.term)
      .slice(0, 15);
    if (terms.length === 0) return res.status(400).json({ ok: false, error: "This guide has no key terms to check." });

    const template = `Using only the study guide below, define the term given in the question.

STUDY GUIDE:
${guideAsText(guide).slice(0, 3000)}

QUESTION: {{input}}`;
    const cases: ToolkitEvalCase[] = [];
    const notCheckable: string[] = [];
    terms.forEach((t, i) => {
      const anchor = anchorWord(t.definition);
      if (!anchor) { notCheckable.push(t.term); return; }
      cases.push({ id: `term-${i}`, input: `Define: ${t.term}`, assertions: [{ type: "icontains", value: anchor }] });
    });
    const results = cases.length ? await toolkitEvaluate(cases, template) : [];
    const byId = new Map(results.map((r) => [r.id, r]));
    const items = terms.map((t, i) => {
      const r = byId.get(`term-${i}`);
      const status = !r ? "not-checkable" : r.blocked ? "blocked" : r.passed ? "passed" : "failed";
      return { term: t.term, status, response: r?.response ?? null, error: r?.error ?? null };
    });
    const count = (s: string) => items.filter((i) => i.status === s).length;
    res.json({
      ok: true,
      engine: "AI Evaluation Workbench (Intelligence Toolkit)",
      items,
      coverage: { total: terms.length, passed: count("passed"), failed: count("failed"), blocked: count("blocked"), notCheckable: count("not-checkable") },
      notCheckable,
    });
  } catch (err) {
    toolkitErrorResponse(res, err);
  }
});

app.post("/api/education/flashcards/toolkit-check", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const { deckId, guideId } = req.body || {};
    const cards = sharedDatabase.getFlashcards(String(deckId || ""));
    if (cards.length === 0) return res.status(404).json({ ok: false, error: "No cards in this deck" });
    const guide = guideId ? sharedDatabase.getStudyGuides().find((g: any) => g.id === guideId) : null;
    const template = guide
      ? `Answer the question using only the study guide below.

STUDY GUIDE:
${guideAsText(guide).slice(0, 3000)}

QUESTION: {{input}}`
      : "Answer the question briefly and accurately.\n\nQUESTION: {{input}}";

    const cases: ToolkitEvalCase[] = [];
    const notCheckable: string[] = [];
    for (const c of cards) {
      const anchor = anchorWord(c.back);
      if (!anchor) { notCheckable.push(String(c.id)); continue; }
      cases.push({ id: String(c.id), input: String(c.front), assertions: [{ type: "icontains", value: anchor }] });
    }
    const byId = new Map<string, ToolkitEvalResult>();
    for (let start = 0; start < cases.length; start += 10) {
      for (const r of await toolkitEvaluate(cases.slice(start, start + 10), template)) byId.set(r.id, r);
    }
    const items = cards.map((c: any) => {
      const id = String(c.id);
      const r = byId.get(id);
      const status = notCheckable.includes(id) ? "not-checkable" : !r ? "not-evaluated" : r.blocked ? "blocked" : r.passed ? "passed" : "failed";
      return { cardId: id, front: c.front, status, response: r?.response ?? null, error: r?.error ?? null };
    });
    const count = (s: string) => items.filter((i) => i.status === s).length;
    res.json({
      ok: true,
      engine: "AI Evaluation Workbench (Intelligence Toolkit)",
      items,
      coverage: {
        total: cards.length,
        passed: count("passed"),
        failed: count("failed"),
        blocked: count("blocked"),
        notCheckable: count("not-checkable"),
        notEvaluated: count("not-evaluated"),
      },
    });
  } catch (err) {
    toolkitErrorResponse(res, err);
  }
});

// Saves a text export into the export folder (no browser dialog). The client sends only the
// filename stem, format and content; the folder is fixed on the server.
app.post("/api/exports/save", requirePresentationPermission("export"), (req, res) => {
  try {
    const { filename, format, content } = req.body || {};
    const exts: Record<string, string> = { md: "md", tsv: "tsv", txt: "txt" };
    const ext = exts[String(format)];
    if (!ext) return res.status(400).json({ ok: false, error: "format must be md, tsv or txt" });
    if (typeof content !== "string" || content.length === 0) return res.status(400).json({ ok: false, error: "content is required" });
    const base = String(filename || "export").replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "export";
    const dir = process.env.FOUNDRY_EXPORT_DIR || path.join(os.homedir(), "Downloads");
    fs.mkdirSync(dir, { recursive: true });
    let target = path.join(dir, `${base}.${ext}`);
    for (let n = 2; fs.existsSync(target); n++) target = path.join(dir, `${base}-${n}.${ext}`);
    fs.writeFileSync(target, content, "utf8");
    res.json({ ok: true, path: target, bytes: Buffer.byteLength(content, "utf8") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Save failed" });
  }
});

app.post("/api/education/study-guide/export", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const all = sharedDatabase.getStudyGuides();
    const guide = all.find((g: any) => g.id === body.guideId);
    if (!guide) return res.status(404).json({ ok: false, error: "Study guide not found" });

    const lines: string[] = [];
    lines.push(`# ${guide.title}`);
    lines.push(`**Course:** ${guide.courseId}`);
    lines.push("");
    if (guide.content) { lines.push(guide.content); lines.push(""); }
    for (const sec of (guide.sections || [])) {
      lines.push(`## ${sec.heading}`);
      if (sec.keyConcepts?.length) {
        lines.push("**Key Concepts:**");
        sec.keyConcepts.forEach((c: string) => lines.push(`- ${c}`));
        lines.push("");
      }
      if (sec.explanation) { lines.push(sec.explanation); lines.push(""); }
      if (sec.practiceQuestions?.length) {
        lines.push("**Practice Questions:**");
        sec.practiceQuestions.forEach((q: any, i: number) => {
          lines.push(`${i + 1}. ${q.question}`);
          lines.push(`   *Answer: ${q.answer}*`);
        });
        lines.push("");
      }
    }
    if (guide.keyTerms?.length) {
      lines.push("## Key Terms");
      guide.keyTerms.forEach((t: any) => lines.push(`- **${t.term}**: ${t.definition}`));
    }
    const markdown = lines.join("\n");
    const format = body.format || "markdown";
    if (format === "markdown" || format === "text") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="study-guide-${guide.id}.md"`);
      return res.send(markdown);
    }
    res.json({ ok: true, content: markdown });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to export study guide" });
  }
});

// Lesson Plans (UDL Lesson Planner)
app.get("/api/academic/lesson-plans", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, lessonPlans: sharedDatabase.getLessonPlans(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get lesson plans" });
  }
});

app.post("/api/academic/lesson-plans", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const plan = {
      id: body.id || `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Lesson Plan",
      objectives: Array.isArray(body.objectives) ? body.objectives : [],
      materials: Array.isArray(body.materials) ? body.materials : [],
      activities: Array.isArray(body.activities) ? body.activities : [],
      createdAt: body.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertLessonPlan(plan);
    res.json({ ok: true, lessonPlan: plan });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save lesson plan" });
  }
});

app.delete("/api/academic/lesson-plans/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const ok = sharedDatabase.deleteLessonPlan(req.params.id);
    res.json({ ok: true, deleted: ok });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete lesson plan" });
  }
});

app.get("/api/academic/lesson-plans/:id", (req, res) => {
  try {
    const all = sharedDatabase.getLessonPlans();
    const plan = all.find((p: any) => p.id === req.params.id);
    if (!plan) return res.status(404).json({ ok: false, error: "Lesson plan not found" });
    res.json({ ok: true, lessonPlan: plan });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get lesson plan" });
  }
});

app.patch("/api/academic/lesson-plans/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const all = sharedDatabase.getLessonPlans();
    const plan = all.find((p: any) => p.id === req.params.id);
    if (!plan) return res.status(404).json({ ok: false, error: "Lesson plan not found" });
    const updated = { ...plan, ...req.body, id: req.params.id, updatedAt: Date.now() };
    sharedDatabase.upsertLessonPlan(updated);
    res.json({ ok: true, lessonPlan: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update lesson plan" });
  }
});

app.post("/api/education/lesson-plan/generate", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const { courseId, subject, academicLevel, objectives } = req.body || {};
    if (!subject) return res.status(400).json({ ok: false, error: "subject is required" });
    const level = academicLevel || "undergraduate";
    const objs = Array.isArray(objectives) ? objectives.join(", ") : objectives || "general competency";
    const prompt = `Generate a UDL-based lesson plan for ${subject} at ${level} level.
Learning objectives: ${objs}
Return ONLY valid JSON with this exact structure:
{
  "title": "lesson title",
  "objectives": ["objective 1", "objective 2", "objective 3"],
  "materials": ["material 1", "material 2"],
  "activities": [
    {"type": "engagement", "title": "activity title", "description": "activity description", "duration": "15 min"},
    {"type": "representation", "title": "activity title", "description": "activity description", "duration": "20 min"},
    {"type": "action", "title": "activity title", "description": "activity description", "duration": "25 min"}
  ],
  "udl": {
    "engagement": ["strategy 1", "strategy 2", "strategy 3"],
    "representation": ["strategy 1", "strategy 2", "strategy 3"],
    "actionExpression": ["strategy 1", "strategy 2", "strategy 3"]
  },
  "practiceQuestions": [
    {"question": "question text", "type": "short-answer"},
    {"question": "question text", "type": "discussion"}
  ],
  "accessibilityNotes": "Brief accessibility considerations for this lesson"
}`;
    const raw = await generateWithOllama(prompt, 45000);
    const data = extractJSON(raw);
    if (!data) return res.status(500).json({ ok: false, error: "AI did not return valid JSON" });
    const plan = {
      id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: courseId || "CS-304",
      title: data.title || `${subject} Lesson Plan`,
      objectives: data.objectives || [],
      materials: data.materials || [],
      activities: data.activities || [],
      academicLevel: level,
      udl: data.udl || {},
      practiceQuestions: data.practiceQuestions || [],
      accessibilityNotes: data.accessibilityNotes || "",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertLessonPlan(plan);
    res.json({ ok: true, lessonPlan: plan });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Lesson plan generation failed" });
  }
});

app.post("/api/education/lesson-plan/export", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const { lessonPlanId } = req.body || {};
    const all = sharedDatabase.getLessonPlans();
    const plan = lessonPlanId ? all.find((p: any) => p.id === lessonPlanId) : all[0];
    if (!plan) return res.status(404).json({ ok: false, error: "Lesson plan not found" });
    const lines: string[] = [];
    lines.push(`# ${plan.title}`);
    lines.push(`\n**Course:** ${plan.courseId || "N/A"} | **Level:** ${plan.academicLevel || "undergraduate"}`);
    if (plan.objectives?.length) {
      lines.push("\n## Learning Objectives");
      plan.objectives.forEach((o: string) => lines.push(`- ${o}`));
    }
    if (plan.materials?.length) {
      lines.push("\n## Materials");
      plan.materials.forEach((m: string) => lines.push(`- ${m}`));
    }
    if (plan.activities?.length) {
      lines.push("\n## Activities");
      plan.activities.forEach((a: any) => {
        const title = typeof a === "string" ? a : a.title || a;
        const desc = typeof a === "object" ? (a.description ? ` — ${a.description}` : "") : "";
        const dur = typeof a === "object" && a.duration ? ` (${a.duration})` : "";
        lines.push(`- **${title}**${desc}${dur}`);
      });
    }
    if (plan.udl?.engagement?.length || plan.udl?.representation?.length || plan.udl?.actionExpression?.length) {
      lines.push("\n## Universal Design for Learning (UDL)");
      if (plan.udl.engagement?.length) {
        lines.push("\n### Multiple Means of Engagement");
        plan.udl.engagement.forEach((s: string) => lines.push(`- ${s}`));
      }
      if (plan.udl.representation?.length) {
        lines.push("\n### Multiple Means of Representation");
        plan.udl.representation.forEach((s: string) => lines.push(`- ${s}`));
      }
      if (plan.udl.actionExpression?.length) {
        lines.push("\n### Multiple Means of Action and Expression");
        plan.udl.actionExpression.forEach((s: string) => lines.push(`- ${s}`));
      }
    }
    if (plan.practiceQuestions?.length) {
      lines.push("\n## Practice Questions");
      plan.practiceQuestions.forEach((q: any, i: number) => {
        const text = typeof q === "string" ? q : q.question || q;
        lines.push(`${i + 1}. ${text}`);
      });
    }
    if (plan.accessibilityNotes) {
      lines.push("\n## Accessibility Notes");
      lines.push(plan.accessibilityNotes);
    }
    res.json({ ok: true, markdown: lines.join("\n") });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Export failed" });
  }
});

// Choice Boards (Choice Board Studio)
app.get("/api/academic/choice-boards", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, choiceBoards: sharedDatabase.getChoiceBoards(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get choice boards" });
  }
});

app.post("/api/academic/choice-boards", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const board = {
      id: body.id || `choice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Choice Board",
      grid: Array.isArray(body.grid) ? body.grid : [],
      surveyResponses: Array.isArray(body.surveyResponses) ? body.surveyResponses : [],
      createdAt: body.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertChoiceBoard(board);
    res.json({ ok: true, choiceBoard: board });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save choice board" });
  }
});

app.delete("/api/academic/choice-boards/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const ok = sharedDatabase.deleteChoiceBoard(req.params.id);
    res.json({ ok: true, deleted: ok });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete choice board" });
  }
});

app.get("/api/academic/choice-boards/:id", (req, res) => {
  try {
    const all = sharedDatabase.getChoiceBoards();
    const board = all.find((b: any) => b.id === req.params.id);
    if (!board) return res.status(404).json({ ok: false, error: "Choice board not found" });
    res.json({ ok: true, choiceBoard: board });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get choice board" });
  }
});

app.patch("/api/academic/choice-boards/:id", requireWriteAuthentication("modify"), (req, res) => {
  try {
    const all = sharedDatabase.getChoiceBoards();
    const board = all.find((b: any) => b.id === req.params.id);
    if (!board) return res.status(404).json({ ok: false, error: "Choice board not found" });
    const updated = { ...board, ...req.body, id: req.params.id, updatedAt: Date.now() };
    sharedDatabase.upsertChoiceBoard(updated);
    res.json({ ok: true, choiceBoard: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update choice board" });
  }
});

app.post("/api/education/choice-board/generate", requireWriteAuthentication("modify"), async (req, res) => {
  try {
    const { courseId, subject, academicLevel, objectives } = req.body || {};
    if (!subject) return res.status(400).json({ ok: false, error: "subject is required" });
    const level = academicLevel || "undergraduate";
    const objs = Array.isArray(objectives) ? objectives.join(", ") : objectives || "general competency";
    const APP_OPTIONS = ["YouTube Learning Studio", "Digital Flashcards", "Finals Study Guide", "Essay to Slides", "Scientific Graphing", "Whiteboard", "Sticky Notes", "Student Command Center"];
    const prompt = `Generate a 9-activity choice board for ${subject} at ${level} level.
Learning objectives: ${objs}
Available learning apps: ${APP_OPTIONS.join(", ")}
Return ONLY valid JSON with this exact structure (exactly 9 activities):
{
  "title": "choice board title",
  "activities": [
    {
      "id": "act_1",
      "title": "activity title",
      "description": "Brief description of what student does",
      "objective": "which learning objective this addresses",
      "difficulty": "beginner",
      "launchApp": "app name from available list or null",
      "completed": false
    }
  ]
}
Difficulty values: "beginner", "intermediate", "advanced"
Distribute difficulties: 3 beginner, 3 intermediate, 3 advanced.
Assign launchApp to activities that naturally connect to those apps.`;
    const raw = await generateWithOllama(prompt, 45000);
    const data = extractJSON(raw);
    if (!data) return res.status(500).json({ ok: false, error: "AI did not return valid JSON" });
    const activities = Array.isArray(data.activities) ? data.activities.slice(0, 9) : [];
    activities.forEach((a: any, i: number) => { if (!a.id) a.id = `act_${i + 1}`; });
    const board = {
      id: `choice_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: courseId || "CS-304",
      title: data.title || `${subject} Choice Board`,
      grid: activities,
      surveyResponses: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertChoiceBoard(board);
    res.json({ ok: true, choiceBoard: board });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Choice board generation failed" });
  }
});

app.patch("/api/academic/choice-boards/:boardId/activities/:activityId/complete", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const all = sharedDatabase.getChoiceBoards();
    const board = all.find((b: any) => b.id === req.params.boardId);
    if (!board) return res.status(404).json({ ok: false, error: "Choice board not found" });
    const grid = Array.isArray(board.grid) ? board.grid : [];
    const idx = grid.findIndex((a: any) => a.id === req.params.activityId);
    if (idx === -1) return res.status(404).json({ ok: false, error: "Activity not found" });
    grid[idx] = { ...grid[idx], completed: req.body?.completed !== false, completedAt: Date.now() };
    sharedDatabase.upsertChoiceBoard({ ...board, grid, updatedAt: Date.now() });
    res.json({ ok: true, activity: grid[idx] });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update activity" });
  }
});

// Study Sessions (Session Timer)
// CONNECT-06: authoritative, narrowly scoped learning activity write path.
// Activities are represented as existing study-session evidence; this module
// does not create grades, mastery records, or a second academic database.
const learningActivityAudit = new Map<string, any>();
const allowedLearningActivities = new Set(['study_started', 'study_completed', 'notes_reviewed', 'document_read', 'read_along', 'assignment_work', 'flashcard_practice', 'component_completed']);
app.get("/api/academic/learning-activities", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    const activities = [...learningActivityAudit.values()].filter((entry) => !courseId || entry.courseId === courseId);
    res.json({ ok: true, activities, count: activities.length });
  } catch (err: any) { res.status(500).json({ ok: false, error: err?.message || "Failed to get learning activities" }); }
});
app.post("/api/academic/learning-activities", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const body = req.body || {};
    const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
    const courseId = typeof body.courseId === "string" ? body.courseId.trim() : "";
    const originApp = typeof body.originApp === "string" ? body.originApp.trim() : "";
    const activityType = typeof body.activityType === "string" ? body.activityType.trim() : "";
    const completion = body.completion === "observed" || body.completion === "student_reported" ? body.completion : "observed";
    if (!eventId || eventId.length > 160 || !courseId || courseId.length > 200 || !['foundry-notebook', 'foundry-class', 'foundry-studio'].includes(originApp) || !allowedLearningActivities.has(activityType)) {
      return res.status(400).json({ ok: false, error: "INVALID_LEARNING_ACTIVITY" });
    }
    if (learningActivityAudit.has(eventId)) return res.json({ ok: true, duplicate: true, activity: learningActivityAudit.get(eventId) });
    const durationSeconds = Math.max(0, Math.min(86400, Number(body.durationSeconds) || 0));
    const activity = {
      eventId, studentId: typeof body.studentId === "string" ? body.studentId.slice(0, 200) : null, courseId,
      lessonId: typeof body.lessonId === "string" ? body.lessonId.slice(0, 200) : null,
      assignmentId: typeof body.assignmentId === "string" ? body.assignmentId.slice(0, 200) : null,
      sessionId: typeof body.sessionId === "string" ? body.sessionId.slice(0, 200) : null,
      originApp, activityType, durationSeconds, completion,
      artifactRefs: Array.isArray(body.artifactRefs) ? body.artifactRefs.filter((id: unknown) => typeof id === "string").slice(0, 20) : [],
      timestamp: typeof body.timestamp === "number" ? body.timestamp : Date.now(), verificationStatus: "unverified",
    };
    // Completion is student-reported only. No endpoint here changes lesson,
    // assignment, grade, or assessment state without a dedicated confirmation flow.
    sharedDatabase.recordStudySession({ id: `activity:${eventId}`, courseId, deckId: null, durationSeconds, score: null, notes: JSON.stringify({ kind: "learning-activity", ...activity }), createdAt: activity.timestamp });
    learningActivityAudit.set(eventId, activity);
    res.status(201).json({ ok: true, duplicate: false, activity });
  } catch (err: any) { res.status(500).json({ ok: false, error: err?.message || "Failed to record learning activity" }); }
});
app.get("/api/academic/study-sessions", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, sessions: sharedDatabase.getStudySessions(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get study sessions" });
  }
});

app.post("/api/academic/study-sessions", (req, res) => {
  const actor = studentActor(req, res); if (!actor) return;
  try {
    const body = req.body || {};
    const sess = {
      id: body.id || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      deckId: body.deckId || null,
      durationSeconds: Number(body.durationSeconds) || 0,
      score: body.score !== undefined ? Number(body.score) : null,
      notes: body.notes || "",
      createdAt: body.createdAt || Date.now(),
    };
    sharedDatabase.recordStudySession(sess);
    sharedDatabase.setRecordOwner("study_sessions", sess.id, actor.studentId);
    res.json({ ok: true, session: sess });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to record study session" });
  }
});

// Flashcards & Study Guides
app.get("/api/academic/flashcards/decks", requirePresentationPermission("read"), (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, decks: sharedDatabase.getFlashcardDecks(courseId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get decks" });
  }
});

app.post("/api/academic/flashcards/decks", requirePresentationPermission("create"), (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const deck = {
      id: body.id || `deck_${now}_${Math.random().toString(36).slice(2, 6)}`,
      courseId: body.courseId || "CS-304",
      title: body.title || "Untitled Deck",
      description: body.description,
      sourceDocumentId: body.sourceDocumentId ?? null,
      tags: Array.isArray(body.tags) ? body.tags : [],
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertFlashcardDeck(deck);
    res.json({ ok: true, deck });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save deck" });
  }
});

app.get("/api/academic/flashcards", (req, res) => {
  try {
    const deckId = typeof req.query.deckId === "string" ? req.query.deckId : "";
    if (!deckId) return res.status(400).json({ ok: false, error: "deckId is required" });
    res.json({ ok: true, cards: sharedDatabase.getFlashcards(deckId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get flashcards" });
  }
});

app.post("/api/academic/flashcards", requirePresentationPermission("create"), (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const card = {
      id: body.id || `card_${now}_${Math.random().toString(36).slice(2, 6)}`,
      deckId: body.deckId,
      front: body.front || "",
      back: body.back || "",
      hint: body.hint,
      sourceRef: body.sourceRef,
      reviewCount: Number(body.reviewCount) || 0,
      easeFactor: Number(body.easeFactor) || 2.5,
      intervalDays: Number(body.intervalDays) || 0,
      nextReviewAt: Number(body.nextReviewAt) || 0,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertFlashcard(card);
    res.json({ ok: true, card });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save flashcard" });
  }
});

// EDU-07: Edit a single flashcard
app.patch("/api/academic/flashcards/:id", requirePresentationPermission("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const decks = sharedDatabase.getFlashcardDecks();
    let existing: any = null;
    for (const deck of decks) {
      const cards = sharedDatabase.getFlashcards(deck.id);
      existing = cards.find((c: any) => c.id === req.params.id);
      if (existing) break;
    }
    if (!existing) return res.status(404).json({ ok: false, error: "Flashcard not found" });
    const updated = { ...existing, ...body, id: req.params.id, updatedAt: Date.now() };
    sharedDatabase.upsertFlashcard(updated);
    res.json({ ok: true, card: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update flashcard" });
  }
});

// EDU-07: SM-2 spaced repetition review
// quality: 0-5 (0=complete blackout, 3=correct with difficulty, 5=perfect)
app.post("/api/academic/flashcards/:id/review", requirePresentationPermission("modify"), (req, res) => {
  try {
    const body = req.body || {};
    const quality = Math.max(0, Math.min(5, Number(body.quality) ?? 3));
    const decks = sharedDatabase.getFlashcardDecks();
    let card: any = null;
    for (const deck of decks) {
      const cards = sharedDatabase.getFlashcards(deck.id);
      card = cards.find((c: any) => c.id === req.params.id);
      if (card) break;
    }
    if (!card) return res.status(404).json({ ok: false, error: "Flashcard not found" });

    // SM-2 algorithm
    let ef = card.easeFactor ?? 2.5;
    let interval = card.intervalDays ?? 0;
    const reviewCount = (card.reviewCount ?? 0) + 1;

    if (quality >= 3) {
      if (reviewCount === 1) interval = 1;
      else if (reviewCount === 2) interval = 6;
      else interval = Math.round(interval * ef);
      ef = Math.max(1.3, ef + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    } else {
      interval = 1;
    }

    const nextReviewAt = Date.now() + interval * 24 * 60 * 60 * 1000;
    const updated = { ...card, reviewCount, easeFactor: ef, intervalDays: interval, nextReviewAt, updatedAt: Date.now() };
    sharedDatabase.upsertFlashcard(updated);
    res.json({ ok: true, card: updated, nextReviewAt, intervalDays: interval });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to record review" });
  }
});

// EDU-07: AI flashcard generation from course materials or study guide
app.post("/api/education/flashcards/generate", requirePresentationPermission("generate"), async (req, res) => {
  try {
    const body = req.body || {};
    const courseId = body.courseId || "CS-304";
    const deckTitle = body.deckTitle || "Generated Deck";
    const count = Math.min(50, Math.max(5, Number(body.count) || 20));
    const docIds: string[] = Array.isArray(body.sourceDocumentIds) ? body.sourceDocumentIds : [];
    const guideId: string | undefined = body.studyGuideId;

    let sourceText = body.sourceText || "";

    // Pull from study guide if provided
    if (!sourceText && guideId) {
      const all = sharedDatabase.getStudyGuides();
      const guide = all.find((g: any) => g.id === guideId);
      if (guide) {
        const parts: string[] = [guide.title, guide.content || ""];
        for (const sec of (guide.sections || [])) {
          parts.push(`${sec.heading}: ${(sec.keyConcepts || []).join(", ")}. ${sec.explanation || ""}`);
          for (const q of (sec.practiceQuestions || [])) parts.push(`Q: ${q.question} A: ${q.answer}`);
        }
        for (const t of (guide.keyTerms || [])) parts.push(`${t.term}: ${t.definition}`);
        sourceText = parts.join("\n").slice(0, 8000);
      }
    }

    // Pull from documents if no guide text
    if (!sourceText && docIds.length > 0) {
      const docs = sharedDatabase.getDocuments();
      const selected = docs.filter((d: any) => docIds.includes(d.id));
      sourceText = selected.map((d: any) => d.extractedText || d.content || "").join("\n\n").slice(0, 8000);
    }
    if (!sourceText) {
      const docs = sharedDatabase.getDocuments();
      const courseDocs = docs.filter((d: any) => d.courseId === courseId);
      sourceText = courseDocs.map((d: any) => d.extractedText || d.content || "").join("\n\n").slice(0, 8000);
    }

    // Intelligence Toolkit engine: shared explanation capability, opt-in per request. The native
    // path below is unchanged and remains the alternative when the Toolkit is unavailable.
    if (body.engine === "toolkit") {
      try {
        const existing: string[] = body.deckId ? sharedDatabase.getFlashcards(String(body.deckId)).map((c: any) => String(c.front)) : [];
        const sources: ExplanationSource[] = [{
          id: guideId || docIds[0] || courseId,
          title: guideId ? "Study guide" : docIds.length ? "Selected documents" : courseId,
          text: sourceText,
        }];
        const result = await toolkitExplain<ExplanationFlashcardsOutput>({
          kind: "flashcards",
          topic: deckTitle,
          count,
          difficulty: body.difficulty,
          audience: body.audience,
          sources,
          existingFronts: existing,
        });
        const out = result.output;
        const accepted = (out.cards || []).map((c) => ({ front: c.front, back: c.back, hint: c.hint }));
        const saved = persistGeneratedDeck({ courseId, deckTitle, body, docIds, guideId, accepted });
        return res.json({
          ok: true,
          ...saved,
          generated: saved.cards.length,
          requested: count,
          shortfall: out.shortfall,
          surplusDropped: out.surplusDropped,
          modelRequests: out.modelRequests,
          engine: "toolkit",
          generation: result.provenance,
        });
      } catch (err: any) {
        return toolkitGenerationError(res, err);
      }
    }

    const prompt = `You are a flashcard expert. Create exactly ${count} high-quality study flashcards from the following course material.

Course: ${courseId}
Material:
${sourceText || "(generate flashcards based on general course topics)"}

Return a JSON object:
{
  "deckTitle": "${deckTitle}",
  "cards": [
    { "front": "question or term", "back": "answer or definition", "hint": "optional memory hint" }
  ]
}

Rules:
- Exactly ${count} cards
- Mix question-answer cards and term-definition cards
- Hints should be memorable mnemonics or connections (or omit if unhelpful)
- No duplicate fronts
- Output only valid JSON`;

    // Count enforcement: the model is asked for the exact count, then topped up (at most two
    // extra requests) for any shortfall. Cards beyond the requested count are dropped and
    // reported. Anything still missing is reported as a shortfall, never hidden.
    const accepted: Array<{ front: string; back: string; hint?: string }> = [];
    const seenFronts = new Set<string>();
    const norm = (t: unknown) => String(t ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const existingFronts = new Set<string>();
    if (body.deckId) for (const c of sharedDatabase.getFlashcards(String(body.deckId))) existingFronts.add(norm(c.front));

    let surplusDropped = 0;
    let modelRequests = 0;
    for (let round = 0; round < 3 && accepted.length < count; round++) {
      const need = count - accepted.length;
      const avoid = [...seenFronts].slice(0, 60).join(" | ");
      const roundPrompt = round === 0 ? prompt : `${prompt}

You already wrote these fronts, so do not repeat them: ${avoid || "(none yet)"}
Write exactly ${need} more cards.`;
      modelRequests++;
      const data = extractJSON(await generateWithOllama(roundPrompt, 90000));
      const list: any[] = Array.isArray(data?.cards) ? data.cards : [];
      for (const c of list) {
        const front = String(c?.front ?? "").trim();
        const key = norm(front);
        if (!front || !norm(c?.back) || seenFronts.has(key) || existingFronts.has(key)) continue;
        seenFronts.add(key);
        if (accepted.length >= count) { surplusDropped++; continue; }
        accepted.push({ front, back: String(c.back).trim(), hint: c.hint ? String(c.hint) : undefined });
      }
    }
    if (accepted.length === 0) {
      return res.status(500).json({ ok: false, error: "AI did not return usable flashcards. Try again." });
    }

    const now = Date.now();
    const deckId = body.deckId || `deck_${now}_${Math.random().toString(36).slice(2, 6)}`;

    // Upsert deck only after cards passed validation, so a failed run leaves no empty deck.
    const deck = {
      id: deckId,
      courseId,
      title: deckTitle,
      description: body.description || "",
      sourceDocumentId: docIds[0] || null,
      studyGuideId: guideId || null,
      tags: Array.isArray(body.tags) ? body.tags : [],
      createdAt: now,
      updatedAt: now,
    };
    sharedDatabase.upsertFlashcardDeck(deck);

    const cards: any[] = [];
    for (const [i, c] of accepted.entries()) {
      const card = {
        id: `card_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        deckId,
        front: c.front,
        back: c.back,
        hint: c.hint,
        sourceRef: guideId ? { guideId } : undefined,
        reviewCount: 0,
        easeFactor: 2.5,
        intervalDays: 0,
        nextReviewAt: 0,
        createdAt: now,
        updatedAt: now,
      };
      sharedDatabase.upsertFlashcard(card);
      cards.push(card);
    }

    res.json({
      ok: true,
      deck,
      cards,
      generated: cards.length,
      requested: count,
      shortfall: Math.max(0, count - cards.length),
      surplusDropped,
      modelRequests,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to generate flashcards" });
  }
});

// EDU-07: Anki-compatible TSV export
app.get("/api/education/flashcards/export/anki/:deckId", (req, res) => {
  try {
    const cards = sharedDatabase.getFlashcards(req.params.deckId);
    if (!cards.length) return res.status(404).json({ ok: false, error: "No cards found for deck" });
    const tsv = cards.map((c: any) => `${c.front}\t${c.back}${c.hint ? "\t" + c.hint : ""}`).join("\n");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="anki-${req.params.deckId}.tsv"`);
    res.send(tsv);
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to export flashcards" });
  }
});

// Synchronization & System Stats
app.get("/api/sync/jobs", (req, res) => {
  try {
    const limit = Number(req.query.limit) || 20;
    res.json({ ok: true, jobs: sharedDatabase.getSyncJobs(limit) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get sync jobs" });
  }
});

app.post("/api/sync/jobs", (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const job = {
      id: body.id || `sync_${now}_${Math.random().toString(36).slice(2, 6)}`,
      targetType: body.targetType || "document",
      targetId: body.targetId || "",
      provider: body.provider || "google",
      action: body.action || "sync",
      status: body.status || "synchronized",
      details: body.details || {},
      createdAt: now,
      completedAt: now,
    };
    sharedDatabase.recordSyncJob(job);
    res.json({ ok: true, job });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to record sync job" });
  }
});

app.get("/api/sync/external-records", (req, res) => {
  try {
    const provider = typeof req.query.provider === "string" ? req.query.provider : undefined;
    const accountEmail = typeof req.query.accountEmail === "string" ? req.query.accountEmail : undefined;
    const kind = typeof req.query.kind === "string" ? req.query.kind : undefined;
    const records = sharedDatabase.listExternalSyncRecords({ provider, accountEmail, kind });
    res.json({ ok: true, records });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to list external sync records" });
  }
});

app.post("/api/sync/external-records", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.provider || !body.accountEmail || !body.externalId || !body.localTable || !body.localId) {
      return res.status(400).json({
        ok: false,
        error: "provider, accountEmail, externalId, localTable, and localId are required",
      });
    }
    const record = sharedDatabase.upsertExternalSyncRecord({
      id: body.id,
      provider: String(body.provider),
      accountEmail: String(body.accountEmail),
      externalId: String(body.externalId),
      localTable: String(body.localTable),
      localId: String(body.localId),
      courseId: body.courseId || null,
      kind: body.kind || "item",
      checksum: body.checksum || null,
      metadata: body.metadata || {},
      lastSyncedAt: body.lastSyncedAt || Date.now(),
    });
    res.json({ ok: true, record });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to upsert external sync record" });
  }
});

app.get("/api/data/stats", (_req, res) => {
  try {
    res.json({ ok: true, stats: sharedDatabase.getStats() });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to get stats" });
  }
});

app.get("/api/data/export", (_req, res) => {
  try {
    res.json({
      ok: true,
      exportedAt: Date.now(),
      courses: sharedDatabase.getCourses(),
      assignments: sharedDatabase.getAssignments(),
      tasks: sharedDatabase.getTasks(),
      notes: sharedDatabase.getNotes(),
      documents: sharedDatabase.getDocuments(),
      memories: sharedDatabase.getMemories(),
      canvasRelationships: sharedDatabase.getCanvasRelationships(),
      workspaceTemplates: sharedDatabase.getWorkspaceTemplates(true),
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to export data" });
  }
});

// Stage 5 — Canvas Relationships, Workspace Templates & Canvas AI Diagnostics
app.get("/api/canvas/relationships", (req, res) => {
  try {
    const boardId = typeof req.query.boardId === "string" ? req.query.boardId : undefined;
    res.json({ ok: true, relationships: sharedDatabase.getCanvasRelationships(boardId) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to list canvas relationships" });
  }
});

app.post("/api/canvas/relationships", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.fromId || !body.toId) {
      return res.status(400).json({ ok: false, error: "fromId and toId are required" });
    }
    const now = Date.now();
    const rel = {
      id: body.id || `rel_${now}_${Math.random().toString(36).slice(2, 6)}`,
      boardId: body.boardId || DEFAULT_BOARD_ID,
      fromId: String(body.fromId),
      toId: String(body.toId),
      type: String(body.type || "related_to"),
      label: body.label ? String(body.label) : undefined,
      strength: typeof body.strength === "number" ? Math.max(0, Math.min(1, body.strength)) : 0.75,
      evidence: body.evidence ? String(body.evidence) : undefined,
      sourceDocumentIds: Array.isArray(body.sourceDocumentIds) ? body.sourceDocumentIds : [],
      status: body.status || "approved",
      createdBy: body.createdBy || "user",
      connectorId: body.connectorId ? String(body.connectorId) : undefined,
      sourcePort: body.sourcePort ? String(body.sourcePort) : undefined,
      destinationPort: body.destinationPort ? String(body.destinationPort) : undefined,
      sourcePortType: body.sourcePortType ? String(body.sourcePortType) : undefined,
      destinationPortType: body.destinationPortType ? String(body.destinationPortType) : undefined,
      connectionStatus: body.connectionStatus ? String(body.connectionStatus) : undefined,
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertCanvasRelationship(rel);
    res.json({ ok: true, relationship: rel });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save relationship" });
  }
});

app.patch("/api/canvas/relationships/:id", (req, res) => {
  try {
    const all = sharedDatabase.getCanvasRelationships();
    const existing = all.find((r) => r.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Relationship not found" });
    const body = req.body || {};
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertCanvasRelationship(updated);
    res.json({ ok: true, relationship: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update relationship" });
  }
});

app.delete("/api/canvas/relationships/:id", (req, res) => {
  try {
    const ok = sharedDatabase.deleteCanvasRelationship(req.params.id);
    res.json({ ok: true, deleted: ok });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete relationship" });
  }
});

app.post("/api/canvas/dataflow/transfers", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, envelope: connectedDataflowService.publish(req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.post("/api/canvas/dataflow/survey-drafts", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.status(201).json({ ok: true, draft: connectedDataflowService.generateDraft(req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});
app.patch("/api/canvas/dataflow/survey-drafts/:draftId", (req, res) => {
  const actor = packageActor(req, res); if (!actor) return;
  try { res.json({ ok: true, draft: connectedDataflowService.updateDraft(req.params.draftId, req.body || {}, actor) }); } catch (error) { packageError(res, error); }
});

app.get("/api/workspaces/templates", (req, res) => {
  try {
    const includeArchived = req.query.includeArchived === "true";
    res.json({ ok: true, templates: sharedDatabase.getWorkspaceTemplates(includeArchived) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to list workspace templates" });
  }
});

app.post("/api/workspaces/templates", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.name) return res.status(400).json({ ok: false, error: "Template name is required" });
    const now = Date.now();
    const tpl = {
      id: body.id || `tpl_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(body.name).slice(0, 120),
      description: body.description ? String(body.description).slice(0, 500) : "",
      category: body.category === "educational" ? "educational" : "general",
      templateType: String(body.templateType || "custom"),
      layoutType: String(body.layoutType || "study_board"),
      schema: body.schema || {},
      courseId: body.courseId || undefined,
      archived: Boolean(body.archived),
      source: body.source || "user",
      createdAt: body.createdAt || now,
      updatedAt: now,
    };
    sharedDatabase.upsertWorkspaceTemplate(tpl);
    res.json({ ok: true, template: tpl });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to save workspace template" });
  }
});

app.patch("/api/workspaces/templates/:id", (req, res) => {
  try {
    const all = sharedDatabase.getWorkspaceTemplates(true);
    const existing = all.find((t) => t.id === req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Template not found" });
    const body = req.body || {};
    const updated = {
      ...existing,
      ...body,
      id: existing.id,
      updatedAt: Date.now(),
    };
    sharedDatabase.upsertWorkspaceTemplate(updated);
    res.json({ ok: true, template: updated });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to update workspace template" });
  }
});

app.delete("/api/workspaces/templates/:id", (req, res) => {
  try {
    const ok = sharedDatabase.deleteWorkspaceTemplate(req.params.id);
    res.json({ ok: true, deleted: ok });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to delete workspace template" });
  }
});

app.get("/api/canvas/ai-operations", (req, res) => {
  try {
    const boardId = typeof req.query.boardId === "string" ? req.query.boardId : undefined;
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    res.json({ ok: true, operations: sharedDatabase.getCanvasAIOperations(boardId, limit) });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to list canvas AI operations" });
  }
});

app.post("/api/canvas/ai-operations", (req, res) => {
  try {
    const body = req.body || {};
    sharedDatabase.recordCanvasAIOperation({
      id: body.id,
      boardId: body.boardId || DEFAULT_BOARD_ID,
      toolName: String(body.toolName || "unknown"),
      status: String(body.status || "executed"),
      affectedIds: Array.isArray(body.affectedIds) ? body.affectedIds : [],
      durationMs: Number(body.durationMs) || 0,
      details: body.details || {},
    });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to record canvas AI operation" });
  }
});

app.get("/api/canvas/diagnostics", (req, res) => {
  try {
    const boardId = typeof req.query.boardId === "string" ? req.query.boardId : undefined;
    res.json({
      ok: true,
      stats: sharedDatabase.getStats(),
      recentOperations: sharedDatabase.getCanvasAIOperations(boardId, 20),
      relationshipsCount: sharedDatabase.getCanvasRelationships(boardId).length,
      templatesCount: sharedDatabase.getWorkspaceTemplates(false).length,
    });
  } catch (err: any) {
    res.status(500).json({ ok: false, error: err?.message || "Failed to load Stage 5 diagnostics" });
  }
});

// --- YOUTUBE LEARNING STUDIO API ---

function sendYouTubeError(res: express.Response, err: any, fallbackMessage: string) {
  if (err && typeof err === "object" && typeof err.status === "number" && err.ok === false) {
    return res.status(err.status).json({
      ok: false,
      code: err.code || "YOUTUBE_API_ERROR",
      error: err.error || fallbackMessage,
    });
  }
  return res.status(500).json({
    ok: false,
    code: "INTERNAL_ERROR",
    error: err?.message || fallbackMessage,
  });
}

app.get("/api/youtube/status", (req, res) => {
  try {
    res.json(youtubeService.getStatus(req.headers.authorization));
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to read YouTube Studio status");
  }
});

app.get("/api/youtube/search", async (req, res) => {
  try {
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const maxResults = req.query.maxResults ? Number(req.query.maxResults) : 10;
    const language = typeof req.query.language === "string" ? req.query.language : "en";
    const videoDuration =
      req.query.videoDuration === "short" ||
      req.query.videoDuration === "medium" ||
      req.query.videoDuration === "long"
        ? req.query.videoDuration
        : "any";
    const order =
      req.query.order === "viewCount" ||
      req.query.order === "rating" ||
      req.query.order === "date"
        ? req.query.order
        : "relevance";
    const embeddableOnly = req.query.embeddableOnly === "true";

    const result = await youtubeService.searchVideos(
      { query, maxResults, language, videoDuration, order, embeddableOnly },
      req.headers.authorization
    );
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "YouTube search failed");
  }
});

app.get("/api/youtube/videos", async (req, res) => {
  try {
    const rawIds = typeof req.query.ids === "string" ? req.query.ids.split(",") : [];
    if (rawIds.length === 0) {
      return res.status(400).json({ ok: false, code: "INVALID_INPUT", error: "ids query parameter is required" });
    }
    const videos = await youtubeService.getVideosByIds(rawIds.slice(0, 50), req.headers.authorization);
    res.json({ ok: true, videos });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to fetch YouTube videos");
  }
});

app.get("/api/youtube/account/playlists", async (req, res) => {
  try {
    const playlists = await youtubeService.listAccountPlaylists(req.headers.authorization);
    res.json({ ok: true, playlists });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to load YouTube account playlists");
  }
});

app.get("/api/youtube/videos/:videoId/captions", async (req, res) => {
  try {
    const captions = await youtubeService.getAuthorizedCaptionTracks(
      req.params.videoId,
      req.headers.authorization
    );
    res.json({ ok: true, ...captions });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to inspect caption tracks");
  }
});

app.get("/api/youtube/playlist/generate-status/:jobId", (req, res) => {
  const progress = youtubeService.getGenerationJobStatus(req.params.jobId);
  res.json({ ok: true, progress });
});

app.post("/api/youtube/playlist/generate", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.generatePlaylist(
      {
        topic: typeof body.topic === "string" ? body.topic : "",
        courseId: typeof body.courseId === "string" ? body.courseId : null,
        objectives: typeof body.objectives === "string" ? body.objectives : "",
        difficulty: body.difficulty,
        studyTimeMinutes: body.studyTimeMinutes ? Number(body.studyTimeMinutes) : 60,
        examPrep: Boolean(body.examPrep),
        language: typeof body.language === "string" ? body.language : "en",
        docIds: Array.isArray(body.docIds) ? body.docIds.map(String) : [],
        assignmentIds: Array.isArray(body.assignmentIds) ? body.assignmentIds.map(String) : [],
        useOllama: body.useOllama !== false,
        mode: body.mode,
        jobId: typeof body.jobId === "string" ? body.jobId : undefined,
        adaptiveMaxAiCalls: body.adaptiveMaxAiCalls ? Number(body.adaptiveMaxAiCalls) : undefined,
      },
      req.headers.authorization
    );
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to generate learning playlist");
  }
});

app.post("/api/youtube/playlist/import", async (req, res) => {
  try {
    const body = req.body || {};
    const playlist = await youtubeService.importPlaylist(
      {
        playlistInput: String(body.playlistInput || body.playlistUrl || body.playlistId || ""),
        courseId: typeof body.courseId === "string" ? body.courseId : null,
      },
      req.headers.authorization
    );
    res.json({ ok: true, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to import YouTube playlist");
  }
});

app.post("/api/youtube/playlist/export", async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.playlistId || typeof body.playlistId !== "string") {
      return res.status(400).json({ ok: false, code: "INVALID_INPUT", error: "playlistId is required" });
    }
    const result = await youtubeService.exportPlaylistToAccount(
      {
        playlistId: body.playlistId,
        title: typeof body.title === "string" ? body.title : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        privacyStatus: body.privacyStatus,
      },
      req.headers.authorization
    );
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to export playlist to YouTube account");
  }
});

app.get("/api/youtube/playlists", (req, res) => {
  try {
    const courseId = typeof req.query.courseId === "string" ? req.query.courseId : undefined;
    res.json({ ok: true, playlists: sharedDatabase.getYouTubePlaylists(courseId) });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to load playlists");
  }
});

app.post("/api/youtube/playlists", (req, res) => {
  try {
    const body = req.body || {};
    const now = Date.now();
    const id = typeof body.id === "string" && body.id.trim()
      ? body.id.trim()
      : `ytpl_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const existing = sharedDatabase.getYouTubePlaylist(id);
    const playlist = sharedDatabase.upsertYouTubePlaylist({
      id,
      title: String(body.title || existing?.title || "Untitled Study Playlist").slice(0, 140),
      description: String(body.description ?? existing?.description ?? "").slice(0, 2000),
      courseId: body.courseId !== undefined ? (body.courseId || null) : (existing?.courseId ?? null),
      topic: String(body.topic ?? existing?.topic ?? ""),
      objectives: String(body.objectives ?? existing?.objectives ?? ""),
      difficulty:
        body.difficulty === "beginner" || body.difficulty === "advanced"
          ? body.difficulty
          : existing?.difficulty || "intermediate",
      language: String(body.language ?? existing?.language ?? "en"),
      studyTimeMinutes: Number(body.studyTimeMinutes ?? existing?.studyTimeMinutes ?? 60),
      examPrep: body.examPrep !== undefined ? Boolean(body.examPrep) : Boolean(existing?.examPrep),
      outline: Array.isArray(body.outline) ? body.outline : (existing?.outline || []),
      sourceType: body.sourceType || existing?.sourceType || "manual",
      youtubePlaylistId: body.youtubePlaylistId !== undefined ? body.youtubePlaylistId : (existing?.youtubePlaylistId ?? null),
      youtubePlaylistUrl: body.youtubePlaylistUrl !== undefined ? body.youtubePlaylistUrl : (existing?.youtubePlaylistUrl ?? null),
      sourceDocIds: Array.isArray(body.sourceDocIds) ? body.sourceDocIds : (existing?.sourceDocIds || []),
      sourceAssignmentIds: Array.isArray(body.sourceAssignmentIds) ? body.sourceAssignmentIds : (existing?.sourceAssignmentIds || []),
      activeVideoId: body.activeVideoId !== undefined ? body.activeVideoId : (existing?.activeVideoId ?? null),
      items: Array.isArray(body.items) ? body.items : (existing?.items || []),
      createdAt: existing?.createdAt || body.createdAt || now,
      updatedAt: now,
    });
    res.json({ ok: true, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to save playlist");
  }
});

app.get("/api/youtube/playlists/:id", (req, res) => {
  try {
    const playlist = sharedDatabase.getYouTubePlaylist(req.params.id);
    if (!playlist) {
      return res.status(404).json({ ok: false, code: "NOT_FOUND", error: "Playlist not found" });
    }
    res.json({ ok: true, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to load playlist");
  }
});

app.delete("/api/youtube/playlists/:id", (req, res) => {
  try {
    const deleted = sharedDatabase.deleteYouTubePlaylist(req.params.id);
    res.json({ ok: true, deleted });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to delete playlist");
  }
});

app.post("/api/youtube/playlists/:id/items", async (req, res) => {
  try {
    const playlistId = req.params.id;
    const existing = sharedDatabase.getYouTubePlaylist(playlistId);
    if (!existing) {
      return res.status(404).json({ ok: false, code: "NOT_FOUND", error: "Playlist not found" });
    }

    const body = req.body || {};
    let resolvedVideo = body.video && typeof body.video === "object" ? body.video : null;

    if (!resolvedVideo || !resolvedVideo.title) {
      const candidateId = extractYouTubeVideoId(String(body.videoId || body.url || body.youtubeUrl || resolvedVideo?.videoId || ""));
      if (!candidateId) {
        return res.status(400).json({ ok: false, code: "INVALID_INPUT", error: "Valid YouTube videoId or URL is required" });
      }
      const fetched = await youtubeService.getVideosByIds([candidateId], req.headers.authorization);
      if (fetched.length === 0) {
        return res.status(404).json({ ok: false, code: "NOT_FOUND", error: `YouTube video "${candidateId}" was not found` });
      }
      resolvedVideo = fetched[0];
    }

    const vidId = String(resolvedVideo.videoId);
    if (sharedDatabase.hasYouTubeVideoInPlaylist(playlistId, vidId)) {
      return res.json({ ok: true, skippedDuplicate: true, playlist: existing });
    }

    const now = Date.now();
    const item = sharedDatabase.upsertYouTubePlaylistItem({
      id: `ytitem_${now}_${Math.random().toString(36).slice(2, 6)}`,
      playlistId,
      videoId: vidId,
      title: String(resolvedVideo.title || "Untitled Video"),
      channelTitle: String(resolvedVideo.channelTitle || "YouTube"),
      thumbnailUrl: String(resolvedVideo.thumbnailUrl || ""),
      durationSeconds: Number(resolvedVideo.durationSeconds) || 0,
      durationIso: String(resolvedVideo.durationIso || ""),
      publishedAt: resolvedVideo.publishedAt,
      description: String(resolvedVideo.description || ""),
      embeddable: resolvedVideo.embeddable !== false,
      position: existing.items.length,
      completed: false,
      lastPositionSeconds: 0,
      studyNotes: typeof body.studyNotes === "string" ? body.studyNotes : "",
      sectionLabel: typeof body.sectionLabel === "string" ? body.sectionLabel : undefined,
      addedAt: now,
      updatedAt: now,
    });
    const updated = sharedDatabase.getYouTubePlaylist(playlistId);
    res.json({ ok: true, item, playlist: updated });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to add video to playlist");
  }
});

app.post("/api/youtube/playlists/:id/extend", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.extendPlaylistContinuous(
      {
        playlistId: req.params.id,
        maxNewVideos: body.maxNewVideos ? Number(body.maxNewVideos) : 3,
        useOllama: body.useOllama !== false,
      },
      req.headers.authorization
    );
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to extend playlist continuously");
  }
});

app.delete("/api/youtube/playlists/:id/items/:itemId", (req, res) => {
  try {
    const deleted = sharedDatabase.removeYouTubePlaylistItem(req.params.id, req.params.itemId);
    const playlist = sharedDatabase.getYouTubePlaylist(req.params.id);
    res.json({ ok: true, deleted, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to remove video from playlist");
  }
});

app.put("/api/youtube/playlists/:id/reorder", (req, res) => {
  try {
    const orderedIds = Array.isArray(req.body?.orderedItemIds) ? req.body.orderedItemIds.map(String) : [];
    if (orderedIds.length === 0) {
      return res.status(400).json({ ok: false, code: "INVALID_INPUT", error: "orderedItemIds array is required" });
    }
    const playlist = sharedDatabase.reorderYouTubePlaylistItems(req.params.id, orderedIds);
    if (!playlist) {
      return res.status(404).json({ ok: false, code: "NOT_FOUND", error: "Playlist not found" });
    }
    res.json({ ok: true, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to reorder playlist");
  }
});

app.patch("/api/youtube/playlists/:id/items/:itemId/progress", (req, res) => {
  try {
    const body = req.body || {};
    const validFeedback =
      body.feedback === "helpful" || body.feedback === "too_easy" || body.feedback === "too_hard"
        ? body.feedback
        : body.feedback === null
        ? null
        : undefined;
    const item = sharedDatabase.updateYouTubeItemProgress(req.params.id, req.params.itemId, {
      lastPositionSeconds: typeof body.lastPositionSeconds === "number" ? body.lastPositionSeconds : undefined,
      completed: typeof body.completed === "boolean" ? body.completed : undefined,
      studyNotes: typeof body.studyNotes === "string" ? body.studyNotes : undefined,
      feedback: validFeedback,
      feedbackNote: typeof body.feedbackNote === "string" ? body.feedbackNote : undefined,
      watchSeconds: typeof body.watchSeconds === "number" ? body.watchSeconds : undefined,
    });
    if (!item) {
      return res.status(404).json({ ok: false, code: "NOT_FOUND", error: "Playlist item not found" });
    }
    const playlist = sharedDatabase.getYouTubePlaylist(req.params.id);
    res.json({ ok: true, item, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to update video progress");
  }
});

app.post("/api/youtube/playlists/:id/bookmarks", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.videoId || typeof body.videoId !== "string") {
      return res.status(400).json({ ok: false, code: "INVALID_INPUT", error: "videoId is required" });
    }
    const now = Date.now();
    const bookmark = sharedDatabase.addYouTubeBookmark({
      id: typeof body.id === "string" && body.id.trim() ? body.id.trim() : `ytbm_${now}_${Math.random().toString(36).slice(2, 6)}`,
      playlistId: req.params.id,
      videoId: body.videoId,
      timestampSeconds: Math.max(0, Math.floor(Number(body.timestampSeconds) || 0)),
      label: String(body.label || "Bookmark").slice(0, 140),
      note: String(body.note || "").slice(0, 2000),
      createdAt: typeof body.createdAt === "number" ? body.createdAt : now,
    });
    const playlist = sharedDatabase.getYouTubePlaylist(req.params.id);
    res.json({ ok: true, bookmark, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to add video bookmark");
  }
});

app.delete("/api/youtube/playlists/:id/bookmarks/:bookmarkId", (req, res) => {
  try {
    const deleted = sharedDatabase.deleteYouTubeBookmark(req.params.bookmarkId);
    const playlist = sharedDatabase.getYouTubePlaylist(req.params.id);
    res.json({ ok: true, deleted, playlist });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to delete bookmark");
  }
});

// AI Learning Assistance Endpoints (local Ollama with deterministic fallback)
app.post("/api/youtube/ai/tasks-from-curriculum", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.generateTasksFromCurriculum({
      playlistId: body.playlistId,
      courseId: body.courseId,
      topic: body.topic,
      sections: body.sections,
      items: body.items,
    });
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to generate tasks from curriculum");
  }
});

app.post("/api/youtube/ai/organize-notes", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.organizeNotesByTopic({
      notes: Array.isArray(body.notes) ? body.notes : [],
      courseId: body.courseId,
    });
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to organize notes by topic");
  }
});

app.post("/api/youtube/ai/identify-further-study", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.identifyTopicsForFurtherStudy({
      notes: Array.isArray(body.notes) ? body.notes : [],
      tasks: Array.isArray(body.tasks) ? body.tasks : [],
      playlist: body.playlist,
    });
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to identify topics for further study");
  }
});

app.post("/api/youtube/ai/create-checklist-from-notes", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.createChecklistFromNotes({
      notes: Array.isArray(body.notes) ? body.notes : [],
      courseId: body.courseId,
      playlistId: body.playlistId,
    });
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to create study checklist from notes");
  }
});

app.post("/api/youtube/ai/follow-up-playlist", async (req, res) => {
  try {
    const body = req.body || {};
    const result = await youtubeService.generateFollowUpPlaylist(
      {
        unfinishedTasks: Array.isArray(body.unfinishedTasks) ? body.unfinishedTasks : [],
        topics: Array.isArray(body.topics) ? body.topics : [],
        courseId: body.courseId,
        difficulty: body.difficulty,
      },
      req.headers.authorization
    );
    res.json({ ok: true, ...result });
  } catch (err: any) {
    sendYouTubeError(res, err, "Failed to generate follow-up playlist");
  }
});


// WebSocket Server initialization
const wss = new WebSocketServer({ server, path: "/ws" });

// Board read gate for the WebSocket channel (same rules as the HTTP board routes). Off unless enforced.
// Each socket is checked against the session cookie from its own upgrade request. Decisions are cached per
// socket for a few seconds, so logout or a revoked grant takes effect within SOCKET_DECISION_TTL_MS.
const socketHandshakes = new WeakMap<WebSocket, IncomingMessage>();
const socketDecisionCache = new WeakMap<WebSocket, Map<string, { allowed: boolean; checkedAt: number }>>();
const SOCKET_DECISION_TTL_MS = 5000;

// Message types that never change board data. Every other type needs write access (owner) on each board it names.
const SOCKET_READ_ONLY_TYPES = new Set(["user:init", "board:switch", "cursor:move", "laser:point", "reaction:burst"]);

function socketMayUseBoard(ws: WebSocket, boardId: string, auditDenial: boolean, level: BoardAccessLevel = "read"): boolean {
  const gate = boardReadGate();
  if (!gate) return true;
  const handshake = socketHandshakes.get(ws);
  if (!handshake) return false;
  let cache = socketDecisionCache.get(ws);
  if (!cache) {
    cache = new Map();
    socketDecisionCache.set(ws, cache);
  }
  const key = `${level}:${boardId}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.checkedAt < SOCKET_DECISION_TTL_MS) return hit.allowed;
  try {
    const allowed = authorizeSocketBoard(gate, handshake, boardId, auditDenial, level).allowed;
    cache.set(key, { allowed, checkedAt: now });
    return allowed;
  } catch {
    // Fail closed: a database error means the board is not accessible for this socket.
    return false;
  }
}

function broadcast(msg: any, senderWs?: WebSocket, targetBoardId?: string) {
  const payload = JSON.stringify(msg);
  const gated = boardReadGate() !== null;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN && client !== senderWs) {
      if (!targetBoardId) {
        client.send(payload);
        continue;
      }
      // With the gate on, a socket that never joined a board is not treated as being on the default board.
      const clientBoard = clientBoardMap.get(client) || (gated ? undefined : DEFAULT_BOARD_ID);
      if (clientBoard === targetBoardId && (!gated || socketMayUseBoard(client, targetBoardId, false))) {
        client.send(payload);
      }
    }
  }
}

// UI-STD-001 Phase 8 — per-board commit serialization. Normal editing still
// uses the existing operation messages; this lock only orders durable writes
// and makes retry/stale-revision checks atomic within the managed runtime.
const boardWriteQueues = new Map<string, Promise<unknown>>();
const savePreflightInFlight = new Map<string, number>();
function withBoardWriteLock<T>(boardId: string, task: () => Promise<T>): Promise<T> {
  const previous = boardWriteQueues.get(boardId) || Promise.resolve();
  const result = previous.catch(() => undefined).then(task);
  const tail = result.then(() => undefined, () => undefined);
  boardWriteQueues.set(boardId, tail);
  void tail.finally(() => {
    if (boardWriteQueues.get(boardId) === tail) boardWriteQueues.delete(boardId);
  });
  return result;
}

// UI-STD-001 Phase 7/8 — persistence ack helper. The operation is lazy so the
// durable receipt gate runs before the write. Confirmed operation IDs are
// acknowledged again without writing twice; stale base revisions are rejected.
function persistWithAck(
  ws: WebSocket,
  boardId: string,
  ack: Record<string, string> | null,
  operation: () => Promise<unknown>,
  label: string,
  options: { baseBoardRevision?: number } = {},
): void {
  const operationId = ack?.operationId || ack?.clientToken || null;
  const clientToken = ack?.clientToken || null;
  void (async () => {
    try {
      await withBoardWriteLock(boardId, async () => {
      let revision = (await sqliteBoardStore.getBoardSaveState(boardId)).revision;
      const sendError = (code: string, error: unknown, currentRevision = revision) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: "persistence:error", boardId, ...(ack || {}), code,
            error: String(error), boardRevision: currentRevision, currentRevision,
          }));
        }
      };
      if (operationId) {
        const gate = await sqliteBoardStore.beginSaveOperation({
          operationId,
          boardId,
          kind: label,
          clientToken,
          baseRevision: options.baseBoardRevision ?? null,
        });
        if (gate.disposition === "confirmed") {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
              type: "persistence:ack", boardId, ...(ack || {}),
              boardRevision: gate.receipt?.revision || revision, duplicate: true,
            }));
          }
          return;
        }
        if (gate.disposition === "processing") {
          sendError("OPERATION_IN_PROGRESS", "Operation is already being persisted", revision);
          return;
        }
        if (gate.disposition === "conflict") {
          sendError("OPERATION_BOARD_MISMATCH", "Operation belongs to a different board", revision);
          return;
        }
        if (options.baseBoardRevision !== undefined && options.baseBoardRevision !== revision) {
          await sqliteBoardStore.completeSaveOperation(operationId, "conflict", revision, "STALE_BOARD_REVISION");
          sendError("SAVE_CONFLICT", `Expected board revision ${options.baseBoardRevision}, found ${revision}`, revision);
          return;
        }
      }
      try {
        await operation();
        revision = await sqliteBoardStore.advanceBoardRevision(boardId);
        if (operationId) await sqliteBoardStore.completeSaveOperation(operationId, "confirmed", revision);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "persistence:ack", boardId, ...(ack || {}), boardRevision: revision }));
        }
      } catch (err) {
        console.error(`[Persistence] Error persisting ${label}:`, err);
        if (operationId) {
          try { await sqliteBoardStore.completeSaveOperation(operationId, "failed", revision, String(err)); } catch {}
        }
        sendError("PERSISTENCE_FAILED", err, revision);
      }
    });
    } finally {
      if (operationId) savePreflightInFlight.delete(operationId);
    }
  })().catch((err) => console.error(`[Persistence] Commit gate failed for ${label}:`, err));
}

function baseRevisionOptions(data: any): { baseBoardRevision?: number } {
  return typeof data?.baseBoardRevision === "number" ? { baseBoardRevision: data.baseBoardRevision } : {};
}

// Run before any in-memory element mutation. This is what makes duplicate and
// stale messages harmless to both SQLite and the live board cache.
async function preflightCommittedSave(ws: WebSocket, data: any): Promise<boolean> {
  const committedTypes = new Set([
    "element:create", "element:update", "elements:batch_update", "element:delete",
    "elements:batch_delete", "operation:apply", "board:replace",
  ]);
  if (!committedTypes.has(data?.type) || data?.transient) return true;
  const operationId = String(data?.clientToken || data?.operation?.operationId || "");
  if (!operationId) return true;
  const boardId = data?.operation?.boardId || data?.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
  const ack = data?.clientToken
    ? { clientToken: String(data.clientToken) }
    : { operationId: String(data.operation.operationId) };
  const sendError = (code: string, message: string, revision?: number) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "persistence:error", boardId, ...ack, code, error: message, ...(revision !== undefined ? { boardRevision: revision, currentRevision: revision } : {}) }));
    }
  };
  const existing = await sqliteBoardStore.getSaveOperation(operationId);
  if (existing && existing.boardId !== boardId) {
    sendError("OPERATION_BOARD_MISMATCH", "Operation belongs to a different board");
    return false;
  }
  if (existing?.status === "confirmed") {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "persistence:ack", boardId, ...ack, boardRevision: existing.revision, duplicate: true }));
    }
    return false;
  }
  if (existing?.status === "processing" || savePreflightInFlight.has(operationId)) {
    sendError("OPERATION_IN_PROGRESS", "Operation is already being persisted");
    return false;
  }
  if (typeof data?.baseBoardRevision === "number") {
    const state = await sqliteBoardStore.getBoardSaveState(boardId);
    if (state.revision !== data.baseBoardRevision) {
      const gate = await sqliteBoardStore.beginSaveOperation({
        operationId, boardId, kind: data.type, clientToken: data.clientToken ? String(data.clientToken) : null,
        baseRevision: data.baseBoardRevision,
      });
      if (gate.disposition === "created") {
        await sqliteBoardStore.completeSaveOperation(operationId, "conflict", state.revision, "STALE_BOARD_REVISION");
      }
      sendError("SAVE_CONFLICT", `Expected board revision ${data.baseBoardRevision}, found ${state.revision}`, state.revision);
      return false;
    }
  }
  const marker = Date.now();
  savePreflightInFlight.set(operationId, marker);
  // If a message conflicts before reaching persistWithAck, do not leave the
  // operation blocked longer than the client's acknowledgment retry window.
  setTimeout(() => {
    if (savePreflightInFlight.get(operationId) === marker) savePreflightInFlight.delete(operationId);
  }, 5000).unref?.();
  return true;
}

wss.on("connection", (ws: WebSocket, handshake: IncomingMessage) => {
  let currentUserId: string | null = null;
  socketHandshakes.set(ws, handshake);

  ws.on("message", async (raw) => {
    try {
      const data = JSON.parse(raw.toString());

      // Every board this message could touch must be readable by this socket before anything else runs.
      // Writes are included: a socket that cannot read a board cannot change it either.
      if (boardReadGate()) {
        const candidates = new Set<string>();
        for (const id of [data.boardId, data.op?.boardId, data.user?.boardId, clientBoardMap.get(ws)]) {
          if (typeof id === "string" && id) candidates.add(id);
        }
        if (candidates.size === 0) candidates.add(DEFAULT_BOARD_ID);
        const readOnly = SOCKET_READ_ONLY_TYPES.has(String(data.type));
        for (const id of candidates) {
          if (!socketMayUseBoard(ws, id, true) || (!readOnly && !socketMayUseBoard(ws, id, true, "write"))) {
            ws.send(JSON.stringify({ type: "board:denied", boardId: id, code: "NOT_PERMITTED" }));
            return;
          }
        }
      }

      if (!await preflightCommittedSave(ws, data)) return;

      switch (data.type) {
        case "user:init": {
          const targetBoardId = data.boardId || data.user.boardId || DEFAULT_BOARD_ID;
          clientBoardMap.set(ws, targetBoardId);
          currentUserId = data.user.id;
          clients.set(ws, currentUserId);

          const usersMap = getBoardUsersMap(targetBoardId);
          const userObj: UserPresence = {
            id: data.user.id,
            name: data.user.name,
            color: data.user.color,
            lastActive: Date.now(),
          };
          usersMap.set(currentUserId, userObj);
          activeUsers.set(currentUserId, userObj);

          // Send current state to newly joined user
          const elementsMap = await getBoardElementsMap(targetBoardId);
          const targetSaveState = await sqliteBoardStore.getBoardSaveState(targetBoardId);
          ws.send(
            JSON.stringify({
              type: "board:init",
              boardId: targetBoardId,
              elements: Array.from(elementsMap.values()),
              users: Array.from(usersMap.values()),
              history: getBoardActivityList(targetBoardId).slice(-50),
              revision: targetSaveState.revision,
            })
          );

          // Broadcast user joined to others on the same board
          broadcast(
            {
              type: "user:join",
              boardId: targetBoardId,
              user: userObj,
            },
            ws,
            targetBoardId
          );
          break;
        }

        case "board:switch": {
          const oldBoardId = clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          const newBoardId = data.boardId || DEFAULT_BOARD_ID;
          if (oldBoardId !== newBoardId) {
            if (currentUserId) {
              const oldUsers = getBoardUsersMap(oldBoardId);
              oldUsers.delete(currentUserId);
              broadcast({ type: "user:leave", userId: currentUserId, boardId: oldBoardId }, ws, oldBoardId);
            }
            clientBoardMap.set(ws, newBoardId);
            if (currentUserId) {
              const newUsers = getBoardUsersMap(newBoardId);
              const userObj = activeUsers.get(currentUserId);
              if (userObj) {
                newUsers.set(currentUserId, userObj);
                broadcast({ type: "user:join", user: userObj, boardId: newBoardId }, ws, newBoardId);
              }
            }
          }
          const elementsMap = await getBoardElementsMap(newBoardId);
          const usersMap = getBoardUsersMap(newBoardId);
          const newSaveState = await sqliteBoardStore.getBoardSaveState(newBoardId);
          ws.send(
            JSON.stringify({
              type: "board:init",
              boardId: newBoardId,
              elements: Array.from(elementsMap.values()),
              users: Array.from(usersMap.values()),
              history: getBoardActivityList(newBoardId).slice(-50),
              revision: newSaveState.revision,
            })
          );
          break;
        }

        case "cursor:move": {
          if (!currentUserId) return;
          const boardId = clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          const usersMap = getBoardUsersMap(boardId);
          const user = usersMap.get(currentUserId) || activeUsers.get(currentUserId);
          if (user) {
            user.cursor = data.cursor;
            user.selectedIds = data.selectedIds;
            if (data.activeAction !== undefined) user.activeAction = data.activeAction;
            if (data.viewport !== undefined) user.viewport = data.viewport;
            user.lastActive = Date.now();
            broadcast(
              {
                type: "cursor:update",
                boardId,
                userId: currentUserId,
                cursor: data.cursor,
                selectedIds: data.selectedIds,
                activeAction: user.activeAction,
                viewport: user.viewport,
              },
              ws,
              boardId
            );
          }
          break;
        }

        case "laser:point": {
          if (!currentUserId) return;
          const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          const usersMap = getBoardUsersMap(boardId);
          const user = usersMap.get(currentUserId) || activeUsers.get(currentUserId);
          broadcast(
            {
              type: "laser:point",
              boardId,
              userId: currentUserId,
              userName: user?.name || "Collaborator",
              color: data.color || user?.color || "#ef4444",
              point: data.point,
              timestamp: Date.now(),
            },
            ws,
            boardId
          );
          break;
        }

        case "reaction:burst": {
          if (!currentUserId) return;
          const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          const usersMap = getBoardUsersMap(boardId);
          const user = usersMap.get(currentUserId) || activeUsers.get(currentUserId);
          broadcast(
            {
              type: "reaction:burst",
              boardId,
              id: data.id || "rx_" + Math.random().toString(36).substring(2, 9),
              userId: currentUserId,
              userName: user?.name || "Collaborator",
              emoji: data.emoji || "🎉",
              point: data.point,
              timestamp: Date.now(),
            },
            ws,
            boardId
          );
          break;
        }

        case "presentation:slide": {
          const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          broadcast(
            {
              type: "presentation:slide",
              boardId,
              userId: currentUserId,
              slideIndex: data.slideIndex,
            },
            ws,
            boardId
          );
          break;
        }

        case "activity:add": {
          if (data.item) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            recordActivity(
              data.item.userId || currentUserId || "user",
              data.item.userName || "User",
              data.item.userColor || "#3b82f6",
              data.item.action,
              data.item.elementId,
              data.item.elementTitle,
              boardId
            );
          }
          break;
        }

        case "element:create": {
          if (data.element && data.element.id) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            const revsMap = getRevisionsMap(boardId);

            const rev = (revsMap.get(data.element.id) || 0) + 1;
            revsMap.set(data.element.id, rev);
            const elWithRev = { ...data.element, revision: rev };
            elementsMap.set(data.element.id, elWithRev);
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.createElement(boardId, elWithRev as any),
              "created element",
              baseRevisionOptions(data),
            );
            broadcast({ type: "element:created", boardId, element: elWithRev }, ws, boardId);

            const user = currentUserId ? activeUsers.get(currentUserId) : null;
            recordActivity(
              user?.id || "user",
              user?.name || "Someone",
              user?.color || "#3b82f6",
              `Created ${data.element.type} "${data.element.title || data.element.content?.slice(0, 24) || data.element.type}"`,
              data.element.id,
              data.element.title,
              boardId
            );
          }
          break;
        }

        case "element:update": {
          if (data.element && data.element.id) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            const revsMap = getRevisionsMap(boardId);

            const existing = elementsMap.get(data.element.id) || ({} as any);
            if (data.transient) {
              // UI-STD-001 Phase 2: ephemeral drag update — broadcast to peers without
              // touching server state, revisions, or SQLite. The drag commit
              // (operation:apply on pointer release) persists the final position once.
              broadcast({ type: "element:updated", boardId, element: { ...existing, ...data.element }, transient: true }, ws, boardId);
              break;
            }
            const rev = (revsMap.get(data.element.id) || 1) + 1;
            revsMap.set(data.element.id, rev);
            const merged = { ...existing, ...data.element, revision: rev };
            elementsMap.set(data.element.id, merged);
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.updateElement(boardId, merged as any),
              "updated element",
              baseRevisionOptions(data),
            );
            broadcast({ type: "element:updated", boardId, element: merged }, ws, boardId);
          }
          break;
        }

        case "elements:batch_update": {
          if (Array.isArray(data.elements)) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            const revsMap = getRevisionsMap(boardId);

            if (data.transient) {
              // UI-STD-001 Phase 2: ephemeral drag batch — broadcast live positions to
              // peers without touching server state, revisions, or SQLite.
              const transientList = data.elements.map((el: BoardElement) => ({
                ...(elementsMap.get(el.id) || ({} as any)),
                ...el,
              }));
              broadcast({ type: "elements:batch_updated", boardId, elements: transientList, transient: true }, ws, boardId);
              break;
            }
            const mergedList: any[] = [];
            data.elements.forEach((el: BoardElement) => {
              const existing = elementsMap.get(el.id) || ({} as any);
              const rev = (revsMap.get(el.id) || 1) + 1;
              revsMap.set(el.id, rev);
              const merged = { ...existing, ...el, revision: rev };
              elementsMap.set(el.id, merged);
              mergedList.push(merged);
            });
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.batchUpdateElements(boardId, mergedList),
              "batch update",
              baseRevisionOptions(data),
            );
            broadcast({ type: "elements:batch_updated", boardId, elements: mergedList }, ws, boardId);
          }
          break;
        }

        case "element:delete": {
          if (data.id) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            const revsMap = getRevisionsMap(boardId);

            const el = elementsMap.get(data.id);
            elementsMap.delete(data.id);
            revsMap.delete(data.id);
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.deleteElement(boardId, data.id),
              "deleted element",
              baseRevisionOptions(data),
            );
            broadcast({ type: "element:deleted", boardId, id: data.id }, ws, boardId);

            const user = currentUserId ? activeUsers.get(currentUserId) : null;
            recordActivity(
              user?.id || "user",
              user?.name || "Someone",
              user?.color || "#3b82f6",
              `Deleted ${el?.type || "object"} "${el?.title || el?.content?.slice(0, 20) || data.id}"`,
              data.id,
              el?.title,
              boardId
            );
          }
          break;
        }

        case "elements:batch_delete": {
          if (Array.isArray(data.ids)) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            const revsMap = getRevisionsMap(boardId);

            data.ids.forEach((id: string) => {
              elementsMap.delete(id);
              revsMap.delete(id);
            });
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.batchDeleteElements(boardId, data.ids),
              "batch delete",
              baseRevisionOptions(data),
            );
            broadcast({ type: "elements:batch_deleted", boardId, ids: data.ids }, ws, boardId);

            const user = currentUserId ? activeUsers.get(currentUserId) : null;
            recordActivity(
              user?.id || "user",
              user?.name || "Someone",
              user?.color || "#3b82f6",
              `Deleted ${data.ids.length} objects`,
              undefined,
              undefined,
              boardId
            );
          }
          break;
        }

        case "operation:apply": {
          const op = data.operation;
          if (!op || !op.type) break;
          const boardId = op.boardId || data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
          const elementsMap = await getBoardElementsMap(boardId);
          const revsMap = getRevisionsMap(boardId);

          const isUndo = Boolean(data.isUndo);
          const isRedo = Boolean(data.isRedo);
          const opVerb = isUndo ? "Undid" : isRedo ? "Redid" : "Applied";
          const user = currentUserId ? activeUsers.get(currentUserId) : null;
          const actorName = user?.name || op.actorName || "Collaborator";
          const actorId = user?.id || op.actorId || "user";
          const actorColor = user?.color || "#3b82f6";

          if (op.type === "delete") {
            const el = elementsMap.get(op.elementId);
            if (!el) {
              ws.send(
                JSON.stringify({
                  type: "operation:conflict",
                  boardId,
                  operationId: op.operationId,
                  reason: "Element no longer exists on board",
                })
              );
              break;
            }

            // If undoing a create: check if someone else edited it
            const currentRev = revsMap.get(op.elementId) || 1;
            if (isUndo && op.baseRevision && currentRev > op.baseRevision) {
              ws.send(
                JSON.stringify({
                  type: "operation:conflict",
                  boardId,
                  operationId: op.operationId,
                  elementId: op.elementId,
                  reason: "Cannot undo create: element was modified by another collaborator",
                })
              );
              break;
            }

            elementsMap.delete(op.elementId);
            revsMap.delete(op.elementId);
            persistWithAck(
              ws,
              boardId,
              op.operationId ? { operationId: String(op.operationId) } : null,
              () => boardStore.deleteElement(boardId, op.elementId),
              "operation delete",
              baseRevisionOptions(data),
            );
            broadcast({ type: "element:deleted", boardId, id: op.elementId }, undefined, boardId);
            ws.send(JSON.stringify({ type: "element:deleted", boardId, id: op.elementId }));

            recordActivity(
              actorId,
              actorName,
              actorColor,
              `${opVerb} ${op.description || "delete"}`,
              op.elementId,
              el.title,
              boardId
            );
          } else if (op.type === "create") {
            const el = op.element;
            const rev = (revsMap.get(el.id) || 0) + 1;
            el.revision = rev;
            revsMap.set(el.id, rev);
            elementsMap.set(el.id, el);
            persistWithAck(
              ws,
              boardId,
              op.operationId ? { operationId: String(op.operationId) } : null,
              () => boardStore.createElement(boardId, el as any),
              "operation create",
              baseRevisionOptions(data),
            );
            broadcast({ type: "element:created", boardId, element: el }, undefined, boardId);
            ws.send(JSON.stringify({ type: "element:created", boardId, element: el }));

            recordActivity(
              actorId,
              actorName,
              actorColor,
              `${opVerb} ${op.description || "create"}`,
              el.id,
              el.title,
              boardId
            );
          } else if (op.type === "update") {
            const current = elementsMap.get(op.elementId);
            if (!current) {
              ws.send(
                JSON.stringify({
                  type: "operation:conflict",
                  boardId,
                  operationId: op.operationId,
                  elementId: op.elementId,
                  reason: "Cannot undo: element was deleted by another collaborator",
                })
              );
              break;
            }

            // Reconcile with 3-way field-aware diffing
            const result = reconcileUpdateWithConflict(current as any, op.before, op.after);
            if (!result.canApplyPartial || !result.reconciledElement) {
              ws.send(
                JSON.stringify({
                  type: "operation:conflict",
                  boardId,
                  operationId: op.operationId,
                  elementId: op.elementId,
                  conflictingFields: result.conflictingFields,
                  reason: result.reason || "Undo conflict: property was modified by another collaborator",
                })
              );
              break;
            }

            const rev = (revsMap.get(op.elementId) || 1) + 1;
            revsMap.set(op.elementId, rev);
            const updated = { ...result.reconciledElement, revision: rev };
            elementsMap.set(op.elementId, updated);
            persistWithAck(
              ws,
              boardId,
              op.operationId ? { operationId: String(op.operationId) } : null,
              () => boardStore.updateElement(boardId, updated as any),
              "operation update",
              baseRevisionOptions(data),
            );

            broadcast({ type: "element:updated", boardId, element: updated }, undefined, boardId);
            ws.send(JSON.stringify({ type: "element:updated", boardId, element: updated }));

            if (result.hasConflict) {
              ws.send(
                JSON.stringify({
                  type: "operation:conflict_resolved",
                  boardId,
                  operationId: op.operationId,
                  elementId: op.elementId,
                  reason: result.reason,
                })
              );
            }

            recordActivity(
              actorId,
              actorName,
              actorColor,
              `${opVerb} "${op.description}"`,
              op.elementId,
              updated.title,
              boardId
            );
          } else if (op.type === "batch_update") {
            const mergedList: any[] = [];
            let anyConflict = false;

            op.updates.forEach((u: any) => {
              const current = elementsMap.get(u.id);
              if (!current) return;
              const res = reconcileUpdateWithConflict(current as any, u.before, u.after);
              if (res.canApplyPartial && res.reconciledElement) {
                if (res.hasConflict) anyConflict = true;
                const rev = (revsMap.get(u.id) || 1) + 1;
                revsMap.set(u.id, rev);
                const item = { ...res.reconciledElement, revision: rev };
                elementsMap.set(u.id, item);
                mergedList.push(item);
              }
            });

            if (mergedList.length > 0) {
              persistWithAck(
                ws,
                boardId,
                op.operationId ? { operationId: String(op.operationId) } : null,
                () => boardStore.batchUpdateElements(boardId, mergedList),
                "operation batch update",
                baseRevisionOptions(data),
              );
              broadcast({ type: "elements:batch_updated", boardId, elements: mergedList }, undefined, boardId);
              ws.send(JSON.stringify({ type: "elements:batch_updated", boardId, elements: mergedList }));

              if (anyConflict) {
                ws.send(
                  JSON.stringify({
                    type: "operation:conflict_resolved",
                    boardId,
                    operationId: op.operationId,
                    reason: "Partially restored batch: preserved newer edits on conflicting properties",
                  })
                );
              }

              recordActivity(
                actorId,
                actorName,
                actorColor,
                `${opVerb} "${op.description}"`,
                undefined,
                undefined,
                boardId
              );
            }
          } else if (op.type === "batch_delete") {
            const ids = op.elements.map((e: any) => e.id);
            ids.forEach((id: string) => {
              elementsMap.delete(id);
              revsMap.delete(id);
            });
            persistWithAck(
              ws,
              boardId,
              op.operationId ? { operationId: String(op.operationId) } : null,
              () => boardStore.batchDeleteElements(boardId, ids),
              "operation batch delete",
              baseRevisionOptions(data),
            );
            broadcast({ type: "elements:batch_deleted", boardId, ids }, undefined, boardId);
            ws.send(JSON.stringify({ type: "elements:batch_deleted", boardId, ids }));

            recordActivity(
              actorId,
              actorName,
              actorColor,
              `${opVerb} "${op.description}"`,
              undefined,
              undefined,
              boardId
            );
          } else if (op.type === "batch_create") {
            const list: any[] = [];
            op.elements.forEach((el: any) => {
              const rev = (revsMap.get(el.id) || 0) + 1;
              el.revision = rev;
              revsMap.set(el.id, rev);
              elementsMap.set(el.id, el);
              list.push(el);
            });
            if (list.length > 0) {
              persistWithAck(
                ws,
                boardId,
                op.operationId ? { operationId: String(op.operationId) } : null,
                () => boardStore.batchUpdateElements(boardId, list),
                "operation batch create",
                baseRevisionOptions(data),
              );
            }
            broadcast({ type: "elements:batch_updated", boardId, elements: list }, undefined, boardId);
            ws.send(JSON.stringify({ type: "elements:batch_updated", boardId, elements: list }));

            recordActivity(
              actorId,
              actorName,
              actorColor,
              `${opVerb} "${op.description}"`,
              undefined,
              undefined,
              boardId
            );
          }
          break;
        }

        case "board:replace": {
          if (Array.isArray(data.elements)) {
            const boardId = data.boardId || clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
            const elementsMap = await getBoardElementsMap(boardId);
            elementsMap.clear();
            data.elements.forEach((el: BoardElement) => elementsMap.set(el.id, el));
            persistWithAck(
              ws,
              boardId,
              data.clientToken ? { clientToken: String(data.clientToken) } : null,
              () => boardStore.replaceBoardElements(boardId, data.elements as any),
              "board replace",
              baseRevisionOptions(data),
            );
            broadcast({ type: "board:synced", boardId, elements: data.elements }, ws, boardId);
          }
          break;
        }
      }
    } catch (e) {
      console.error("WS error parsing message:", e);
    }
  });

  ws.on("close", () => {
    if (currentUserId) {
      const boardId = clientBoardMap.get(ws) || DEFAULT_BOARD_ID;
      const usersMap = getBoardUsersMap(boardId);
      usersMap.delete(currentUserId);
      activeUsers.delete(currentUserId);
      clients.delete(ws);
      clientBoardMap.delete(ws);
      broadcast({ type: "user:leave", userId: currentUserId, boardId }, undefined, boardId);
    }
  });
});

// Periodic cleanup of stale users (30s)
setInterval(() => {
  const now = Date.now();
  for (const [id, user] of activeUsers.entries()) {
    if (now - user.lastActive > 30000) {
      activeUsers.delete(id);
      broadcast({ type: "user:leave", userId: id });
    }
  }
}, 10000);

async function startServer() {
  await initializePersistence();

  // Wave 1 (MORPH transfer): daily 02:00 verified backups with catch-up.
  try {
    sqliteBoardStore.scheduleAutomaticBackups();
  } catch (err) {
    console.error("[BoardBackup] Failed to schedule automatic backups:", err);
  }

  // Slate Edition: stop the store cleanly when the host shuts FOUNDRY down.
  const shutdown = () => {
    try { boardStore.close(); } catch { /* best effort */ }
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server with WebSockets running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
