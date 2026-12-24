/**
 * Visual inspection layer (Phase 9C, layer 1). Read-only.
 *
 * Captures the viewport, or one panel, from a page that a signed-in session has loaded.
 *
 * Authorization is not reimplemented here. Before every capture, authorizeViewer asks the running server
 * with the viewer's own session cookie:
 *   - GET /api/auth/student/session must report a signed-in student;
 *   - when a board is named, GET /api/board?boardId=... must return 200. The server's Phase 9B HTTP gate
 *     decides that (owner or read grant). A 401 or 403 refuses the capture.
 * Each decision, allowed or refused, is written to the audit log. If the audit line cannot be written,
 * the capture is refused (fail closed). A capture that is refused throws InspectionRefusedError and writes
 * no file.
 *
 * Protection of sensitive data:
 *   - inputs, textareas, selects, contenteditable regions, password and email fields, and anything inside
 *     [data-inspector-sensitive] are masked with a solid box in the image;
 *   - an optional banner is drawn across the top of the image for isolated test captures. It is added to
 *     the page only for the duration of the screenshot and removed afterwards.
 *
 * Limitation: a "board view" is the viewport at the current pan and zoom. Content off-screen is not in
 * the image. The board layer returns every object's geometry, including off-screen objects.
 */
import { mkdirSync } from "fs";
import path from "path";
import type { APIRequestContext, Frame, Locator, Page } from "playwright";
import type { Principal } from "../security/viewInspectorAccess";
import { recordInspection, type InspectionDecision, type InspectionLayer } from "./inspectorCore";

export const SENSITIVE_MASK_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [data-inspector-sensitive], [type="password"], [type="email"]';

export class InspectionRefusedError extends Error {
  constructor(public readonly decision: InspectionDecision, public readonly resource: string) {
    super(`Inspection refused for ${resource}: ${decision.reason}`);
    this.name = "InspectionRefusedError";
  }
}

export interface ViewerGate {
  /** Base URL of the running FOUNDRY server, for example http://127.0.0.1:3320. */
  baseUrl: string;
  /** The viewer's request context. Its cookies are the viewer's session. */
  api: Pick<APIRequestContext, "get">;
  /** Board to inspect. Omit for application-level layers that need only a signed-in student. */
  boardId?: string;
  /** Audit file for inspection decisions. */
  auditPath: string;
  layer: InspectionLayer;
  nowMs?: number;
}

export interface ViewerDecision {
  principal: Principal;
  decision: InspectionDecision;
  serverStatus: number | null;
}

/** Asks the running server whether this viewer may inspect the named resource. Records the decision. */
export async function authorizeViewer(gate: ViewerGate): Promise<ViewerDecision> {
  const nowMs = gate.nowMs ?? Date.now();
  const sessionResponse = await gate.api.get(`${gate.baseUrl}/api/auth/student/session`);
  if (sessionResponse.status() !== 200) {
    // 404 means enforcement is off on the server. Fail closed: the inspector never runs without it.
    const decision: InspectionDecision = { allowed: false, reason: `SESSION_CHECK_${sessionResponse.status()}` };
    const principal: Principal = { kind: "anonymous" };
    recordInspection(gate.auditPath, principal, gate.layer, gate.boardId ? `board:${gate.boardId}` : "session", decision, nowMs);
    return { principal, decision, serverStatus: sessionResponse.status() };
  }
  const session = (await sessionResponse.json()) as { authenticated: boolean; studentId: string | null };
  const principal: Principal = session.authenticated && session.studentId
    ? { kind: "student", studentId: session.studentId }
    : { kind: "anonymous" };

  let decision: InspectionDecision;
  let serverStatus: number | null = null;
  if (principal.kind !== "student") {
    decision = { allowed: false, reason: "UNAUTHENTICATED" };
  } else if (!gate.boardId) {
    decision = { allowed: true, reason: "SIGNED_IN_STUDENT" };
  } else {
    const boardResponse = await gate.api.get(`${gate.baseUrl}/api/board?boardId=${encodeURIComponent(gate.boardId)}`);
    serverStatus = boardResponse.status();
    decision = serverStatus === 200
      ? { allowed: true, reason: "SERVER_BOARD_GATE_200" }
      : { allowed: false, reason: `SERVER_BOARD_GATE_${serverStatus}` };
  }

  const resource = gate.boardId ? `board:${gate.boardId}` : "session";
  const recorded = recordInspection(gate.auditPath, principal, gate.layer, resource, decision, nowMs);
  if (!recorded) {
    return { principal, decision: { allowed: false, reason: "AUDIT_UNAVAILABLE" }, serverStatus };
  }
  return { principal, decision, serverStatus };
}

export interface CaptureOptions {
  /** Path of the PNG to write. Parent folders are created. */
  file: string;
  /** Text drawn across the top of the image. Use for isolated test captures. */
  banner?: string;
}

export interface CaptureResult {
  file: string;
  kind: "viewport" | "panel";
  resource: string;
  principal: string;
  maskedElements: number;
  bannerApplied: boolean;
}

function principalText(p: Principal): string {
  return p.kind === "student" ? `student:${p.studentId}` : "anonymous";
}

async function withBanner<T>(page: Page, text: string | undefined, run: () => Promise<T>): Promise<{ result: T; applied: boolean }> {
  if (!text) return { result: await run(), applied: false };
  await page.evaluate((message) => {
    const bar = document.createElement("div");
    bar.setAttribute("data-inspector-banner", "1");
    bar.textContent = message;
    bar.style.cssText =
      "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#b00020;color:#fff;" +
      "font:700 14px/1.4 Arial,sans-serif;padding:6px 10px;text-align:center;letter-spacing:0.02em;";
    document.body.appendChild(bar);
  }, text);
  try {
    return { result: await run(), applied: true };
  } finally {
    await page.evaluate(() => {
      document.querySelectorAll("[data-inspector-banner]").forEach((n) => n.remove());
    });
  }
}

/**
 * Writes the panel image with the banner above it. Uses a temporary tab in the same browser context, with
 * no network access (the image is embedded as a data URL). The tab is closed afterwards.
 */
async function composeWithBanner(page: Page, png: Buffer, text: string, file: string): Promise<void> {
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const tab = await page.context().newPage();
  try {
    await tab.setContent(
      '<!doctype html><html><head><meta charset="utf-8"></head>' +
        '<body style="margin:0;background:#111;display:inline-block">' +
        '<div style="background:#b00020;color:#fff;font:700 14px/1.4 Arial,sans-serif;padding:6px 10px;text-align:center;letter-spacing:0.02em">' +
        escaped +
        "</div>" +
        `<img alt="" src="data:image/png;base64,${png.toString("base64")}" style="display:block"></body></html>`
    );
    // The body is inline-block, so this crops the image to the banner and the panel.
    await tab.locator("body").screenshot({ path: file });
  } finally {
    await tab.close();
  }
}

/** Captures the viewport at the current pan and zoom. Refused unless the gate allows it. */
export async function captureViewport(page: Page, gate: ViewerGate, options: CaptureOptions): Promise<CaptureResult> {
  const viewer = await authorizeViewer(gate);
  const resource = gate.boardId ? `board:${gate.boardId}` : "session";
  if (!viewer.decision.allowed) throw new InspectionRefusedError(viewer.decision, resource);

  const masks: Locator[] = [page.locator(SENSITIVE_MASK_SELECTOR)];
  const maskedElements = await masks[0].count();
  mkdirSync(path.dirname(options.file), { recursive: true });
  const { applied } = await withBanner(page, options.banner, () =>
    page.screenshot({ path: options.file, mask: masks, maskColor: "#202020", animations: "disabled" })
  );
  return { file: options.file, kind: "viewport", resource, principal: principalText(viewer.principal), maskedElements, bannerApplied: applied };
}

/** Captures one panel, located by a CSS selector. Refused unless the gate allows it. */
export async function capturePanel(
  page: Page,
  gate: ViewerGate,
  panelSelector: string,
  options: CaptureOptions & { frame?: Frame }
): Promise<CaptureResult> {
  const viewer = await authorizeViewer(gate);
  const resource = gate.boardId ? `board:${gate.boardId}` : "session";
  if (!viewer.decision.allowed) throw new InspectionRefusedError(viewer.decision, resource);

  // A panel inside an iframe is located in that frame. The banner and the image stay on the main page.
  const scope: Page | Frame = options.frame ?? page;
  const panel = scope.locator(panelSelector).first();
  if ((await panel.count()) === 0) throw new Error(`No panel matches the selector for ${resource}.`);
  const masks: Locator[] = [panel.locator(SENSITIVE_MASK_SELECTOR)];
  const maskedElements = await masks[0].count();
  mkdirSync(path.dirname(options.file), { recursive: true });
  let applied = false;
  if (options.banner) {
    // A panel is cropped to its own box, so a banner drawn on the page would fall outside the image.
    // The banner is composed above the cropped image instead.
    const png = await panel.screenshot({ mask: masks, maskColor: "#202020", animations: "disabled" });
    await composeWithBanner(page, png, options.banner, options.file);
    applied = true;
  } else {
    await panel.screenshot({ path: options.file, mask: masks, maskColor: "#202020", animations: "disabled" });
  }
  return { file: options.file, kind: "panel", resource, principal: principalText(viewer.principal), maskedElements, bannerApplied: applied };
}
