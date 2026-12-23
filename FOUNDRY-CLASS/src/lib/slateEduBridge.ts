/**
 * CONNECT-01 — Shared Slate education bridge client for FOUNDRY ecosystem apps.
 *
 * Framework-agnostic. Each hosted app creates one instance with its Slate appId.
 *
 * Channels:
 *  - postMessage through SlateAppBridge (window.parent / window.opener) for
 *    packets: SLATE_APP_READY, SLATE_APP_STATE_SYNC, SLATE_EDU_*, SLATE_APP_REQUEST/RESPONSE.
 *  - HTTP to the Slate host's /api/education/context via the app's own origin
 *    proxy (`/slate-api` in dev/preview, or VITE_SLATE_API_BASE when set).
 *
 * Standalone mode: when no Slate parent exists or the API is unreachable the
 * app keeps working locally and reports status "disconnected".
 */

export type EduConnectionStatus = "connected" | "disconnected" | "synchronizing" | "error";
export type EduMode = "slate" | "standalone";

export interface EducationContext {
  version?: number;
  ownerId?: string;
  sessionId?: string | null;
  revision?: number;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
  studentId?: string | null;
  courseId?: string | null;
  classId?: string | null;
  lessonId?: string | null;
  assignmentId?: string | null;
  notebookId?: string | null;
  activeApp?: string | null;
  activeAppId?: string | null;
  resources?: unknown;
  progress?: unknown;
  windowLayout?: unknown;
  [key: string]: unknown;
}

export interface EduBridgeOptions {
  appId: string;
  apiBase?: string;
  ownerId?: string;
  /** Show a small status badge (default true when document.body exists). */
  showBadge?: boolean;
  /** Test/embedding hooks. */
  transport?: { postMessage: (msg: unknown, targetOrigin: string) => void } | null;
  fetchImpl?: typeof fetch;
  onStatus?: (status: EduConnectionStatus, mode: EduMode) => void;
  onContext?: (context: EducationContext | null) => void;
  onPacket?: (packet: Record<string, unknown>) => void;
}

export interface EduBridge {
  appId: string;
  status: EduConnectionStatus;
  mode: EduMode;
  context: EducationContext | null;
  sessionId: string | null;
  connect(): Promise<EducationContext | null>;
  updateContext(patch: Partial<EducationContext>, opts?: { broadcast?: boolean }): Promise<{ ok: boolean; context?: EducationContext | null; error?: string | undefined; conflict?: boolean }>;
  beginSession(label?: string): Promise<{ ok: boolean; session?: { id: string } | null; error?: string | undefined }>;
  endSession(): Promise<{ ok: boolean; error?: string | undefined }>;
  openApp(appId: string, context?: Record<string, unknown>): void;
  focusApp(appId: string, context?: Record<string, unknown>): void;
  request(type: string, payload?: Record<string, unknown>, targetAppId?: string, timeoutMs?: number): Promise<{ ok: boolean; result?: unknown; error?: string | undefined }>;
  send(type: string, payload?: Record<string, unknown>, targetAppId?: string | null): void;
  subscribe(listener: (status: EduConnectionStatus, mode: EduMode) => void): () => void;
  destroy(): void;
}

const BRIDGE_VERSION = "slate-app-bridge-1";
const DEFAULT_API_BASE = "/slate-api";
const FETCH_TIMEOUT_MS = 6000;
const SESSION_STORAGE_PREFIX = "slate-edu:session:";
const CONTEXT_FIELDS = [
  "studentId", "courseId", "classId", "lessonId", "assignmentId",
  "notebookId", "activeApp", "activeAppId", "resources", "progress", "windowLayout",
] as const;

function createId(prefix: string): string {
  const c = typeof crypto !== "undefined" ? crypto : null;
  const rand = c && typeof c.randomUUID === "function"
    ? c.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function createSlateEduBridge(options: EduBridgeOptions): EduBridge {
  const appId = options.appId;
  const ownerId = options.ownerId || "slate-local";
  const fetchImpl = options.fetchImpl || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
  const apiBase = (options.apiBase ?? readEnvApiBase() ?? DEFAULT_API_BASE).replace(/\/+$/, "");
  const listeners = new Set<(s: EduConnectionStatus, m: EduMode) => void>();
  const pendingRequests = new Map<string, { resolve: (v: { ok: boolean; result?: unknown; error?: string | undefined }) => void; timer: ReturnType<typeof setTimeout> }>();

  let status: EduConnectionStatus = "disconnected";
  let mode: EduMode = "standalone";
  let context: EducationContext | null = null;
  let sessionId: string | null = null;
  let transport: { postMessage: (msg: unknown, t: string) => void } | null = options.transport !== undefined ? options.transport : detectTransport();
  let badgeEl: HTMLElement | null = null;
  let destroyed = false;

  function readEnvApiBase(): string | undefined {
    try {
      const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
      return env?.["VITE_SLATE_API_BASE"] || undefined;
    } catch (_e) {
      return undefined;
    }
  }

  function detectTransport() {
    if (typeof window === "undefined") return null;
    if (window.parent && window.parent !== window) return window.parent as unknown as { postMessage: (m: unknown, t: string) => void };
    if (window.opener && !window.opener.closed) return window.opener as unknown as { postMessage: (m: unknown, t: string) => void };
    return null;
  }

  function setStatus(next: EduConnectionStatus, nextMode?: EduMode) {
    status = next;
    if (nextMode) mode = nextMode;
    else if (next === "connected") mode = transport ? "slate" : "standalone";
    updateBadge();
    listeners.forEach((l) => { try { l(status, mode); } catch (_e) {} });
    options.onStatus?.(status, mode);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slate-edu:status", { detail: { appId, status, mode } }));
    }
  }

  function updateBadge() {
    if (!badgeEl || typeof document === "undefined") return;
    const labels: Record<EduConnectionStatus, string> = {
      connected: "Slate connected",
      synchronizing: "Slate syncing…",
      disconnected: "Slate disconnected",
      error: "Slate error",
    };
    const colors: Record<EduConnectionStatus, string> = {
      connected: "#3fb950",
      synchronizing: "#d29922",
      disconnected: "#8b949e",
      error: "#f85149",
    };
    badgeEl.textContent = `● ${labels[status]}`;
    badgeEl.style.color = colors[status];
    badgeEl.title = `${appId} — education bridge (${mode})`;
  }

  function mountBadge() {
    if (options.showBadge === false || typeof document === "undefined" || !document.body) return;
    if (badgeEl) return;
    badgeEl = document.createElement("div");
    badgeEl.setAttribute("data-slate-edu-badge", appId);
    badgeEl.style.cssText =
      "position:fixed;right:12px;bottom:12px;z-index:2147483000;font:11px/1.4 system-ui,sans-serif;" +
      "padding:4px 10px;border-radius:999px;background:rgba(10,12,16,.82);border:1px solid rgba(255,255,255,.14);" +
      "color:#8b949e;pointer-events:none;user-select:none;backdrop-filter:blur(4px)";
    document.body.appendChild(badgeEl);
    updateBadge();
  }

  function unmountBadge() {
    badgeEl?.remove();
    badgeEl = null;
  }

  function notifyContext(next: EducationContext | null) {
    context = next;
    if (next?.sessionId) {
      sessionId = next.sessionId;
      storeSessionId(next.sessionId);
    }
    options.onContext?.(next);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slate-edu:context", { detail: { appId, context: next } }));
    }
  }

  function sendPacket(type: string, payload: Record<string, unknown> = {}, targetAppId: string | null = null) {
    if (!transport || destroyed) return;
    const packet = {
      id: createId("pkt"),
      version: BRIDGE_VERSION,
      type,
      sourceAppId: appId,
      appId,
      targetAppId,
      payload,
      timestamp: Date.now(),
    };
    try {
      transport.postMessage(packet, "*");
    } catch (_e) {}
  }

  function validIncoming(data: unknown, source: unknown): data is Record<string, any> {
    if (!isPlainObject(data)) return false;
    const d = data as Record<string, any>;
    if (
      typeof d["type"] !== "string" ||
      (!d["type"].startsWith("SLATE_") && !d["type"].startsWith("FOUNDRY_EDU_"))
    ) return false;
    if (transport && source !== transport) return false;
    if (typeof d["sourceAppId"] === "string" && d["sourceAppId"] === appId) return false;
    return true;
  }

  function extractContextFields(raw: unknown): EducationContext | null {
    if (!isPlainObject(raw)) return null;
    const r = raw as Record<string, any>;
    const src: Record<string, any> = isPlainObject(r["educationContext"]) ? { ...r, ...r["educationContext"] } : r;
    const out: EducationContext = {};
    let touched = false;
    for (const f of CONTEXT_FIELDS) {
      if (src[f] !== undefined) { out[f] = src[f] as never; touched = true; }
    }
    for (const f of ["sessionId", "revision", "ownerId", "updatedBy", "updatedAt", "createdAt", "version"] as const) {
      if (src[f] !== undefined) { out[f] = src[f] as never; touched = true; }
    }
    return touched ? out : null;
  }

  function applyIncomingContext(raw: unknown) {
    const fields = extractContextFields(raw);
    if (!fields) return;
    const merged: EducationContext = { ...(context || {}), ...fields };
    if (merged.sessionId) sessionId = merged.sessionId;
    notifyContext(merged);
  }

  function onMessage(event: MessageEvent) {
    const data = event.data;
    if (!validIncoming(data, event.source)) return;
    const packet = data as Record<string, any>;
    const payload: Record<string, any> = isPlainObject(packet["payload"]) ? packet["payload"] : {};

    if (packet["type"] === "SLATE_APP_STATE_SYNC") {
      const ctx = isPlainObject(payload["context"]) ? payload["context"] : null;
      if (ctx) applyIncomingContext(ctx);
      const shared = isPlainObject(payload["sharedState"]) ? payload["sharedState"] : null;
      if (shared?.["educationContext"]) applyIncomingContext(shared["educationContext"]);
    } else if (packet["type"] === "SLATE_EDU_CONTEXT") {
      applyIncomingContext(payload["context"] ?? payload);
    } else if (packet["type"] === "SLATE_APP_RESPONSE") {
      const requestId = typeof payload["requestId"] === "string" ? payload["requestId"] : null;
      const pending = requestId ? pendingRequests.get(requestId) : null;
      if (pending) {
        pendingRequests.delete(requestId!);
        clearTimeout(pending.timer);
        pending.resolve({ ok: payload["ok"] !== false, result: payload["result"], error: typeof payload["error"] === "string" ? payload["error"] : undefined });
      }
    }
    options.onPacket?.(packet);
  }

  function installListener() {
    if (typeof window === "undefined" || !transport) return;
    window.addEventListener("message", onMessage);
  }

  async function apiFetch(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: any }> {
    if (!fetchImpl) throw new Error("FETCH_UNAVAILABLE");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetchImpl(`${apiBase}${path}`, {
        ...init,
        headers: { "Content-Type": "application/json", Accept: "application/json", ...(init.headers || {}) },
        signal: controller.signal,
      });
      let body: any = null;
      try { body = await res.json(); } catch (_e) { body = null; }
      return { ok: res.ok, status: res.status, body };
    } finally {
      clearTimeout(timer);
    }
  }

  function safeLocalStorage(): Storage | null {
    try {
      // Prefer window.localStorage: some runtimes (Node 26 built-ins) shadow
      // the bare global with an unavailable implementation.
      const ls = typeof window !== "undefined" ? window.localStorage : typeof localStorage !== "undefined" ? localStorage : null;
      return ls || null;
    } catch (_e) {
      return null;
    }
  }

  function loadStoredSessionId(): string | null {
    try {
      return safeLocalStorage()?.getItem(SESSION_STORAGE_PREFIX + appId) || null;
    } catch (_e) { return null; }
  }

  function storeSessionId(id: string | null) {
    try {
      const ls = safeLocalStorage();
      if (!ls) return;
      if (id) ls.setItem(SESSION_STORAGE_PREFIX + appId, id);
      else ls.removeItem(SESSION_STORAGE_PREFIX + appId);
    } catch (_e) {}
  }

  async function fetchContext(sessionOverride?: string | null): Promise<EducationContext | null> {
    const q = sessionOverride ? `?sessionId=${encodeURIComponent(sessionOverride)}` : "";
    const res = await apiFetch(`/api/education/context${q}`);
    if (!res.ok || res.body?.ok === false) {
      const err = new Error(typeof res.body?.error === "string" ? res.body.error : `HTTP ${res.status}`);
      (err as Error & { status?: number }).status = res.status;
      throw err;
    }
    return (res.body?.context as EducationContext) || null;
  }

  async function connect(): Promise<EducationContext | null> {
    if (destroyed) return context;
    setStatus("synchronizing");
    installListener();
    mountBadge();

    if (transport) {
      sendPacket("SLATE_APP_READY", { appId, title: typeof document !== "undefined" ? document.title : appId, url: typeof location !== "undefined" ? location.href : "" });
    }

    if (!fetchImpl) {
      setStatus("disconnected");
      return context;
    }

    try {
      // 1. Latest context for this owner (covers reloads and other apps' writes).
      let latest: EducationContext | null = null;
      try { latest = await fetchContext(null); } catch (_e) { latest = null; }

      // 2. Resolve a session: adopt latest, else stored, else begin a new one.
      if (latest?.sessionId) {
        notifyContext(latest);
      } else {
        const stored = loadStoredSessionId();
        let resumed: EducationContext | null = null;
        if (stored) { try { resumed = await fetchContext(stored); } catch (_e) { resumed = null; } }
        if (resumed?.sessionId) {
          notifyContext(resumed);
        } else {
          const begun = await apiFetch("/api/education/context/session", {
            method: "POST",
            body: JSON.stringify({ action: "begin", ownerId, label: `${appId} session` }),
          });
          const sess = begun.body?.session as { id?: string } | undefined;
          if (begun.ok && sess?.id) {
            sessionId = sess.id;
            storeSessionId(sess.id);
            const fresh = await fetchContext(sess.id).catch(() => null);
            notifyContext(fresh || { version: 1, ownerId, sessionId: sess.id });
          } else {
            notifyContext({ version: 1, ownerId, sessionId: sessionId || stored || null });
          }
        }
      }

      // 3. Mark this app as the active education app (lightweight, merge-safe).
      if (sessionId) {
        await updateContext({ activeApp: appId, activeAppId: appId }, { broadcast: false }).catch(() => null);
      }

      setStatus("connected", transport ? "slate" : "standalone");
      return context;
    } catch (error) {
      const e = error as Error & { status?: number };
      // Network-level failure → disconnected; API answered with an error → error.
      setStatus(e.name === "AbortError" || !e.status ? "disconnected" : "error");
      return context;
    }
  }

  async function updateContext(
    patch: Partial<EducationContext>,
    opts: { broadcast?: boolean } = {}
  ): Promise<{ ok: boolean; context?: EducationContext | null; error?: string; conflict?: boolean }> {
    if (!sessionId && context?.sessionId) sessionId = context.sessionId;
    if (!sessionId) {
      const begun = await beginSession(`${appId} session`);
      if (!begun.ok || !begun.session?.id) return { ok: false, error: begun.error || "NO_SESSION" };
      sessionId = begun.session.id;
    }

    const body: Record<string, unknown> = {
      ownerId,
      sessionId,
      updatedBy: appId,
      ...patch,
    };
    if (context?.revision !== undefined) body["baseRevision"] = context.revision;

    setStatus("synchronizing");
    try {
      let res = await apiFetch("/api/education/context", { method: "PUT", body: JSON.stringify(body) });
      if (res.status === 409) {
        // Revision conflict: refetch authoritative state, re-apply patch once.
        const fresh = await fetchContext(sessionId).catch(() => null);
        if (fresh) notifyContext(fresh);
        body["baseRevision"] = fresh?.revision ?? context?.revision;
        res = await apiFetch("/api/education/context", { method: "PUT", body: JSON.stringify(body) });
        if (res.status === 409) {
          setStatus("error");
          return { ok: false, error: "REVISION_CONFLICT", conflict: true, context };
        }
      }
      if (!res.ok || res.body?.ok === false) {
        setStatus("error");
        return { ok: false, error: typeof res.body?.error === "string" ? res.body.error : `HTTP ${res.status}`, context };
      }
      const next = (res.body?.context as EducationContext) || null;
      notifyContext(next);
      storeSessionId(next?.sessionId || sessionId);
      if (opts.broadcast !== false) {
        sendPacket("SLATE_EDU_CONTEXT", { context: next, updatedBy: appId });
      }
      setStatus("connected", transport ? "slate" : "standalone");
      return { ok: true, context: next };
    } catch (error) {
      const e = error as Error;
      setStatus(e.name === "AbortError" ? "disconnected" : "error");
      return { ok: false, error: e.message || "NETWORK_ERROR", context };
    }
  }

  async function beginSession(label?: string) {
    try {
      const res = await apiFetch("/api/education/context/session", {
        method: "POST",
        body: JSON.stringify({ action: "begin", ownerId, label: label || `${appId} session` }),
      });
      const sess = res.body?.session as { id?: string } | undefined;
      if (!res.ok || !sess?.id) return { ok: false, error: typeof res.body?.error === "string" ? res.body.error : `HTTP ${res.status}` };
      sessionId = sess.id;
      storeSessionId(sess.id);
      return { ok: true, session: sess as { id: string } };
    } catch (error) {
      return { ok: false, error: (error as Error).message || "NETWORK_ERROR" };
    }
  }

  async function endSession() {
    if (!sessionId) return { ok: true };
    try {
      const res = await apiFetch("/api/education/context/session", {
        method: "POST",
        body: JSON.stringify({ action: "end", ownerId, sessionId }),
      });
      if (res.ok) { storeSessionId(null); sessionId = null; }
      return { ok: res.ok, error: res.ok ? undefined : typeof res.body?.error === "string" ? res.body.error : `HTTP ${res.status}` };
    } catch (error) {
      return { ok: false, error: (error as Error).message || "NETWORK_ERROR" };
    }
  }

  function openApp(targetAppId: string, ctx: Record<string, unknown> = {}) {
    sendPacket("SLATE_EDU_OPEN_APP", { appId: targetAppId, targetAppId, context: ctx });
  }

  function focusApp(targetAppId: string, ctx: Record<string, unknown> = {}) {
    sendPacket("SLATE_EDU_FOCUS_APP", { appId: targetAppId, targetAppId, context: ctx });
  }

  function request(type: string, payload: Record<string, unknown> = {}, targetAppId?: string, timeoutMs = 8000) {
    return new Promise<{ ok: boolean; result?: unknown; error?: string | undefined }>((resolve) => {
      const requestId = createId("req");
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        resolve({ ok: false, error: "REQUEST_TIMEOUT" });
      }, timeoutMs);
      pendingRequests.set(requestId, { resolve, timer });
      sendPacket("SLATE_APP_REQUEST", { requestId, operation: type, ...payload }, targetAppId || null);
    });
  }

  function send(type: string, payload: Record<string, unknown> = {}, targetAppId: string | null = null) {
    sendPacket(type, payload, targetAppId);
  }

  function subscribe(listener: (s: EduConnectionStatus, m: EduMode) => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function destroy() {
    destroyed = true;
    if (typeof window !== "undefined") window.removeEventListener("message", onMessage);
    pendingRequests.forEach((p) => { clearTimeout(p.timer); p.resolve({ ok: false, error: "BRIDGE_DESTROYED" }); });
    pendingRequests.clear();
    listeners.clear();
    unmountBadge();
  }

  mountBadge();
  return {
    appId,
    get status() { return status; },
    get mode() { return mode; },
    get context() { return context; },
    get sessionId() { return sessionId; },
    connect,
    updateContext,
    beginSession,
    endSession,
    openApp,
    focusApp,
    request,
    send,
    subscribe,
    destroy,
  };
}

let _default: EduBridge | null = null;

/** Shared singleton accessor — apps call initSlateEduBridge() once at startup. */
export function initSlateEduBridge(options: EduBridgeOptions): EduBridge {
  if (_default) return _default;
  _default = createSlateEduBridge(options);
  return _default;
}

export function getSlateEduBridge(): EduBridge | null {
  return _default;
}
