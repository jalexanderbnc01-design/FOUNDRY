/**
 * CONNECT-02 — FOUNDRY side of the Slate education ecosystem.
 *
 * Wires the shared slateEduBridge client (same protocol as FOUNDRY Class and
 * FOUNDRY Notebook) into FOUNDRY's SharedContextManager so course/class/lesson
 * selections synchronize across all three apps through Slate's education
 * context service.
 *
 * Transport:
 *  - postMessage via SlateAppBridge for SLATE_* packets (window.parent/opener).
 *  - HTTP to same-origin /api/education/context/* which server.ts proxies to
 *    the Slate host (SLATE_HOST_URL). No CORS, no browser access to :3002.
 *
 * Standalone Mode: when SLATE_HOST_URL is unset or Slate is unreachable the
 * proxy returns 503 and the fetch wrapper below throws, so the bridge reports
 * "disconnected" and FOUNDRY keeps working normally.
 */
import { createSlateEduBridge, type EduBridge, type EducationContext } from "./slateEduBridge";
import { sharedContextManager } from "../services/SharedContextManager";
import { eventBus, FOUNDRY_EVENTS } from "../services/EventBus";

let bridge: EduBridge | null = null;
let lastAppliedCourseId: string | null = null;
let pendingPublishCourseId: string | null = null;

/** Context courseIds owned by other apps are namespaced so FOUNDRY never adopts them. */
function isFoundryCourseRef(courseId: unknown): courseId is string {
  return typeof courseId === "string" && courseId.length > 0 && courseId.length <= 200 &&
    !courseId.startsWith("local:") && !courseId.startsWith("class:");
}

function applyEducationContext(ctx: EducationContext | null) {
  if (!ctx) return;
  const courseId = ctx.courseId;
  if (!isFoundryCourseRef(courseId)) return;
  if (courseId === lastAppliedCourseId) return;
  lastAppliedCourseId = courseId;
  const current = sharedContextManager.getContext();
  if (current.activeCourseId === courseId) return;
  sharedContextManager.updateContext({
    activeCourseId: courseId,
    ...(typeof ctx.assignmentId === "string" && ctx.assignmentId ? { activeAssignmentId: ctx.assignmentId } : {}),
  });
  try {
    eventBus.emit(FOUNDRY_EVENTS.COURSE_CHANGED, { courseId, source: "slate-education-context" }, "slate-education-context");
  } catch (_e) {}
}

function handlePacket(packet: Record<string, unknown>) {
  if (!bridge) return;
  if (packet["type"] === "SLATE_EDU_ARTIFACT_TRANSFER") {
    const payload = (packet["payload"] && typeof packet["payload"] === "object" ? packet["payload"] : {}) as Record<string, unknown>;
    const artifact = payload["artifact"];
    if (!artifact || typeof artifact !== "object") return;
    // CONNECT-05: retain a reference/card descriptor only. The source app owns
    // its document; FOUNDRY never imports notebook content into SharedDatabase.
    try {
      const key = "foundry:artifact-references";
      const raw = window.localStorage.getItem(key);
      const saved = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(saved) ? saved : [];
      const id = (artifact as Record<string, unknown>)["id"];
      if (typeof id === "string" && !list.some((entry) => entry?.id === id)) {
        window.localStorage.setItem(key, JSON.stringify([...list, {
          ...artifact,
          receivedAt: new Date().toISOString(),
          snapshot: (payload["transfer"] as Record<string, unknown> | undefined)?.["mode"] === "snapshot" ? payload["snapshot"] ?? null : null,
        }]));
      }
      window.dispatchEvent(new CustomEvent("foundry:artifact-reference", { detail: artifact }));
    } catch (_e) { /* browser storage can be unavailable; source remains valid */ }
    return;
  }
  if (packet["type"] === "SLATE_EDU_LEARNING_ACTIVITY") {
    const payload = (packet["payload"] && typeof packet["payload"] === "object" ? packet["payload"] : {}) as Record<string, unknown>;
    // CONNECT-06: receiver writes only through FOUNDRY's constrained endpoint.
    // Failures are returned to Notebook through the same trusted bridge packet.
    void fetch("/api/academic/learning-activities", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })
      .then(async (response) => ({ response, body: await response.json().catch(() => null) }))
      .then(({ response, body }) => bridge?.send("SLATE_EDU_LEARNING_ACTIVITY_RESULT", { eventId: payload["eventId"], ok: response.ok && body?.ok !== false, result: body }, "foundry-notebook"))
      .catch(() => bridge?.send("SLATE_EDU_LEARNING_ACTIVITY_RESULT", { eventId: payload["eventId"], ok: false, error: "FOUNDRY_UNAVAILABLE" }, "foundry-notebook"));
    return;
  }
  // Phase 2 — Slate Notes → Foundry document transfer & locate requests.
  // These arrive as targeted SLATE_* packets via SlateAppBridge; App.tsx owns
  // board mutation so we forward them as window CustomEvents.
  if (packet["type"] === "SLATE_FOUNDRY_SEND_DOCUMENT" || packet["type"] === "SLATE_FOUNDRY_LOCATE_DOCUMENT") {
    const payload = (packet["payload"] && typeof packet["payload"] === "object" ? packet["payload"] : {}) as Record<string, unknown>;
    window.dispatchEvent(
      new CustomEvent(
        packet["type"] === "SLATE_FOUNDRY_LOCATE_DOCUMENT" ? "foundry:slate-locate-document" : "foundry:slate-send-documents",
        { detail: payload }
      )
    );
    return;
  }
  if (packet["type"] !== "SLATE_APP_REQUEST") return;
  const payload = (packet["payload"] && typeof packet["payload"] === "object" ? packet["payload"] : {}) as Record<string, unknown>;
  const operation = typeof payload["operation"] === "string" ? payload["operation"] : "";
  const requestId = typeof payload["requestId"] === "string" ? payload["requestId"] : null;
  if (!requestId) return;

  // Phase 2 — non-education requests (e.g. foundry.boards.list from Slate
  // Notes "Add to Selected Board") are answered by the App layer, which owns
  // board state. Forward and let it respond via SLATE_APP_RESPONSE.
  if (!operation.startsWith("education.")) {
    window.dispatchEvent(
      new CustomEvent("foundry:slate-app-request", {
        detail: { requestId, operation, payload },
      })
    );
    return;
  }

  if (operation === "education.context.get") {
    bridge.send("SLATE_APP_RESPONSE", { requestId, ok: true, result: { context: bridge.context } });
    return;
  }
  if (operation === "education.course.get") {
    const ctx = sharedContextManager.getContext();
    bridge.send("SLATE_APP_RESPONSE", {
      requestId,
      ok: true,
      result: { courseId: ctx.activeCourseId, assignmentId: ctx.activeAssignmentId },
    });
    return;
  }
}

/**
 * Initialize the FOUNDRY education bridge. Safe to call once at startup;
 * returns the singleton bridge (or null in non-DOM environments).
 */
export function initFoundryEducationRuntime(): EduBridge | null {
  if (bridge) return bridge;
  if (typeof window === "undefined") return null;

  // The same-origin /api/education/context proxy returns 503 whenever Slate is
  // unavailable; translate that into a thrown error so the bridge reports an
  // honest disconnected/error state instead of "connected".
  const slateAwareFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await fetch(input, init);
    if (res.status === 503) throw new Error("SLATE_CONTEXT_UNAVAILABLE");
    return res;
  }) as typeof fetch;

  bridge = createSlateEduBridge({
    appId: "foundry-studio",
    apiBase: "",
    fetchImpl: slateAwareFetch,
    showBadge: false,
    onContext: applyEducationContext,
    onPacket: handlePacket,
  });

  // FOUNDRY → shared context: when FOUNDRY's own course selection changes
  // (education controller, workspace), publish it so Class/Notebook follow.
  const publishCourseSelection = (courseId: string, assignmentId: string | null) => {
    if (!bridge) return;
    // Skip the one-time echo of a context that originated from Slate; any
    // different value means FOUNDRY drove the change, so re-arm the guard.
    if (courseId === lastAppliedCourseId) return;
    lastAppliedCourseId = null;
    if (bridge.context?.courseId === courseId) return;
    const patch = {
      courseId,
      classId: `class:${courseId}`,
      ...(assignmentId ? { assignmentId } : {}),
      activeApp: "foundry-studio",
      activeAppId: "foundry-studio",
    };
    if (bridge.status !== "connected") {
      // Bridge still connecting — queue and flush once Slate is reachable.
      pendingPublishCourseId = courseId;
      return;
    }
    void bridge.updateContext(patch);
  };

  sharedContextManager.subscribe((ctx) => {
    const courseId = ctx.activeCourseId;
    if (!isFoundryCourseRef(courseId)) return;
    publishCourseSelection(courseId, ctx.activeAssignmentId);
  });

  // Flush a queued selection as soon as the bridge reports connected.
  bridge.subscribe((status) => {
    if (status !== "connected" || !pendingPublishCourseId || !bridge) return;
    const queued = pendingPublishCourseId;
    pendingPublishCourseId = null;
    const ctx = sharedContextManager.getContext();
    if (ctx.activeCourseId === queued && isFoundryCourseRef(queued)) {
      publishCourseSelection(queued, ctx.activeAssignmentId);
    }
  });

  void bridge.connect();
  return bridge;
}

export function getFoundryEducationBridge(): EduBridge | null {
  return bridge;
}
