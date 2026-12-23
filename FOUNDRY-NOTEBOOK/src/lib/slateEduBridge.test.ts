// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createSlateEduBridge, type EducationContext } from "./slateEduBridge";

// Deterministic fixtures — no network, no AI, no Slate required.

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFetch(handlers: {
  getContext?: () => Response | Promise<Response>;
  putContext?: (body: any) => Response | Promise<Response>;
  session?: (body: any) => Response | Promise<Response>;
}) {
  return vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || "GET";
    if (url.includes("/api/education/context/session")) {
      return handlers.session ? handlers.session(JSON.parse(String(init?.body || "{}"))) : jsonResponse({ ok: false, error: "no session handler" }, 500);
    }
    if (url.includes("/api/education/context")) {
      if (method === "PUT") return handlers.putContext ? handlers.putContext(JSON.parse(String(init?.body || "{}"))) : jsonResponse({ ok: true, context: {} });
      return handlers.getContext ? handlers.getContext() : jsonResponse({ ok: true, context: null });
    }
    return jsonResponse({ ok: false, error: "unmocked" }, 404);
  }) as unknown as typeof fetch;
}

function fakeTransport() {
  const sent: any[] = [];
  return {
    sent,
    transport: { postMessage: (msg: any) => sent.push(msg) },
  };
}

describe("slateEduBridge", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    // This jsdom build exposes no localStorage; install a minimal Storage stub
    // on window so session persistence paths are exercised deterministically.
    const store = new Map<string, string>();
    const storageMock: Storage = {
      get length() { return store.size; },
      clear: () => store.clear(),
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => { store.delete(k); },
      setItem: (k: string, v: string) => { store.set(k, String(v)); },
    };
    Object.defineProperty(window, "localStorage", { value: storageMock, configurable: true });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("connects, adopts latest context and marks itself active", async () => {
    const existing: EducationContext = {
      version: 1, sessionId: "eds-1", revision: 3, courseId: "c-1",
    };
    const puts: any[] = [];
    const fetchImpl = makeFetch({
      getContext: () => jsonResponse({ ok: true, context: existing }),
      putContext: (body) => { puts.push(body); return jsonResponse({ ok: true, context: { ...existing, revision: 4, activeApp: "foundry-class" } }); },
    });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport: null, showBadge: false });
    const ctx = await bridge.connect();
    expect(bridge.status).toBe("connected");
    expect(ctx?.sessionId).toBe("eds-1");
    expect(ctx?.courseId).toBe("c-1");
    // activeApp write went out with baseRevision for optimistic concurrency.
    expect(puts.length).toBe(1);
    expect(puts[0].activeApp).toBe("foundry-class");
    expect(puts[0].baseRevision).toBe(3);
    bridge.destroy();
  });

  it("begins a session when no context exists", async () => {
    let sessionCreated = false;
    const fetchImpl = makeFetch({
      getContext: () => jsonResponse({ ok: true, context: sessionCreated ? { version: 1, sessionId: "eds-new", revision: 1 } : null }),
      session: (body) => {
        expect(body.action).toBe("begin");
        sessionCreated = true;
        return jsonResponse({ ok: true, session: { id: "eds-new" } }, 201);
      },
      putContext: () => jsonResponse({ ok: true, context: { version: 1, sessionId: "eds-new", revision: 2 } }),
    });
    const bridge = createSlateEduBridge({ appId: "foundry-notebook", apiBase: "/slate-api", fetchImpl, transport: null, showBadge: false });
    await bridge.connect();
    expect(bridge.sessionId).toBe("eds-new");
    expect(window.localStorage.getItem("slate-edu:session:foundry-notebook")).toBe("eds-new");
    bridge.destroy();
  });

  it("updateContext PUTs a patch, broadcasts SLATE_EDU_CONTEXT and merges revision", async () => {
    const { sent, transport } = fakeTransport();
    const fetchImpl = makeFetch({
      getContext: () => jsonResponse({ ok: true, context: { version: 1, sessionId: "eds-1", revision: 5 } }),
      putContext: (body) => jsonResponse({ ok: true, context: { version: 1, sessionId: "eds-1", revision: 6, lessonId: body.lessonId, courseId: "c-9" } }),
    });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport, showBadge: false });
    await bridge.connect();
    const res = await bridge.updateContext({ lessonId: "l-42", courseId: "c-9" });
    expect(res.ok).toBe(true);
    expect(res.context?.revision).toBe(6);
    const broadcast = sent.find((m) => m.type === "SLATE_EDU_CONTEXT");
    expect(broadcast).toBeTruthy();
    expect(broadcast.payload.context.lessonId).toBe("l-42");
    bridge.destroy();
  });

  it("retries once on 409 revision conflict", async () => {
    let conflicted = false;
    let eduPuts = 0;
    const fetchImpl = makeFetch({
      getContext: () => jsonResponse({ ok: true, context: { version: 1, sessionId: "eds-1", revision: conflicted ? 9 : 2 } }),
      putContext: (body) => {
        // Only count the education patch PUTs — connect() also PUTs activeApp.
        if (body.courseId === "c-2") {
          eduPuts += 1;
          if (!conflicted) {
            conflicted = true;
            return jsonResponse({ ok: false, error: "REVISION_CONFLICT", context: { revision: 9 } }, 409);
          }
        }
        return jsonResponse({ ok: true, context: { version: 1, sessionId: "eds-1", revision: 10, courseId: "c-2" } });
      },
    });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport: null, showBadge: false });
    await bridge.connect();
    const res = await bridge.updateContext({ courseId: "c-2" });
    expect(res.ok).toBe(true);
    expect(res.context?.revision).toBe(10);
    expect(eduPuts).toBe(2);
    bridge.destroy();
  });

  it("reports disconnected when the API is unreachable (standalone preserved)", async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport: null, showBadge: false });
    await bridge.connect();
    expect(bridge.status).toBe("disconnected");
    expect(bridge.mode).toBe("standalone");
    bridge.destroy();
  });

  it("ignores malformed and self-originated packets", async () => {
    const { transport } = fakeTransport();
    const onPacket = vi.fn();
    const fetchImpl = makeFetch({ getContext: () => jsonResponse({ ok: true, context: { sessionId: "eds-1", revision: 1 } }) });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport, showBadge: false, onPacket });
    await bridge.connect();
    const win = window as any;
    const fire = (data: any, source: any = transport) =>
      window.dispatchEvent(new MessageEvent("message", { data, source: source as MessageEventSource }));

    fire(null);
    fire("string");
    fire({ type: "NOT_SLATE", payload: {} });
    fire({ type: "SLATE_EDU_CONTEXT", sourceAppId: "foundry-class", payload: { context: { courseId: "self" } } });
    fire({ type: "SLATE_EDU_CONTEXT", sourceAppId: "foundry-notebook", payload: { context: { courseId: "nb-1" } } }, {});
    expect(onPacket).not.toHaveBeenCalled();
    // Wrong source is rejected.
    fire({ type: "SLATE_EDU_CONTEXT", sourceAppId: "foundry-notebook", payload: { context: { courseId: "nb-2" } } }, { postMessage() {} });
    expect(onPacket).not.toHaveBeenCalled();
    // Right source merges context.
    fire({ type: "SLATE_EDU_CONTEXT", sourceAppId: "foundry-notebook", payload: { context: { courseId: "nb-3", lessonId: "l-7" } } });
    expect(onPacket).toHaveBeenCalledTimes(1);
    expect(bridge.context?.courseId).toBe("nb-3");
    expect(bridge.context?.lessonId).toBe("l-7");
    bridge.destroy();
    void win;
  });

  it("openApp/focusApp emit SLATE_EDU packets for the shell to route", async () => {
    const { sent, transport } = fakeTransport();
    const fetchImpl = makeFetch({ getContext: () => jsonResponse({ ok: true, context: { sessionId: "eds-1", revision: 1 } }) });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport, showBadge: false });
    await bridge.connect();
    sent.length = 0;
    bridge.openApp("foundry-notebook", { courseId: "c-1" });
    bridge.focusApp("foundry-studio", { lessonId: "l-1" });
    const open = sent.find((m) => m.type === "SLATE_EDU_OPEN_APP");
    const focus = sent.find((m) => m.type === "SLATE_EDU_FOCUS_APP");
    expect(open.payload.appId).toBe("foundry-notebook");
    expect(open.payload.context.courseId).toBe("c-1");
    expect(focus.payload.appId).toBe("foundry-studio");
    bridge.destroy();
  });

  it("request() resolves on a matching SLATE_APP_RESPONSE and times out otherwise", async () => {
    const { sent, transport } = fakeTransport();
    const fetchImpl = makeFetch({ getContext: () => jsonResponse({ ok: true, context: { sessionId: "eds-1", revision: 1 } }) });
    const bridge = createSlateEduBridge({ appId: "foundry-class", apiBase: "/slate-api", fetchImpl, transport, showBadge: false });
    await bridge.connect();
    sent.length = 0;

    const pending = bridge.request("edu.ping", { probe: true }, "foundry-notebook", 1000);
    const reqPacket = sent.find((m) => m.type === "SLATE_APP_REQUEST");
    expect(reqPacket).toBeTruthy();
    expect(reqPacket.payload.operation).toBe("edu.ping");
    expect(reqPacket.targetAppId).toBe("foundry-notebook");

    // Peer replies with the same requestId.
    window.dispatchEvent(new MessageEvent("message", {
      data: {
        type: "SLATE_APP_RESPONSE",
        sourceAppId: "foundry-notebook",
        payload: { requestId: reqPacket.payload.requestId, ok: true, result: { pong: true } },
      },
      source: transport as unknown as MessageEventSource,
    }));
    const res = await pending;
    expect(res.ok).toBe(true);
    expect((res.result as any).pong).toBe(true);

    const timeout = await bridge.request("edu.never", {}, "foundry-notebook", 30);
    expect(timeout.ok).toBe(false);
    expect(timeout.error).toBe("REQUEST_TIMEOUT");
    bridge.destroy();
  });
});
