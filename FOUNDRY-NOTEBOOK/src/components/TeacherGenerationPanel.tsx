import { useEffect, useRef, useState } from "react";
import { getPackageStudyContext } from "@/lib/packageStudyContext";
import {
  buildExcerptRequest,
  describeGeneration,
  newRequestId,
  TEACHER_DISCLOSURE,
  TEACHER_EXCERPT_LIMIT,
  TEACHER_OUTPUT_OPTIONS,
  teacherApi,
  type TeacherGenerationView,
  type TeacherProviderMode,
} from "@/lib/aiTeacherGeneration";

type Notice = { tone: "info" | "error"; text: string };

function errorText(error: unknown): string {
  const e = error as { message?: string; code?: string };
  return e?.code ? `${e.message ?? "Request failed."} (${e.code})` : (e?.message ?? "Request failed.");
}

/**
 * Slate AI Teacher drafting from one explicitly selected Notebook excerpt.
 * Only `excerpt` is sent. Drafts are never published, assigned or applied from here;
 * approval binds to the exact revision and hash shown on the draft.
 */
export function TeacherGenerationPanel({ excerpt, onClose }: { excerpt: string; onClose: () => void }) {
  const context = getPackageStudyContext();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [output, setOutput] = useState("study_guide");
  const [mode, setMode] = useState<TeacherProviderMode>("deterministic");
  const [model, setModel] = useState("");
  const [acceptFallback, setAcceptFallback] = useState(false);
  const [current, setCurrent] = useState<TeacherGenerationView | null>(null);
  const [recent, setRecent] = useState<TeacherGenerationView[]>([]);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Focus restoration: return focus to whatever opened the panel when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    return () => {
      if (opener && document.contains(opener)) { opener.focus(); return; }
      // The toolbar that opened the panel unmounts when the selection clears; fall back to the page surface.
      const surface = document.querySelector<HTMLElement>("main");
      if (surface) { if (!surface.hasAttribute("tabindex")) surface.setAttribute("tabindex", "-1"); surface.focus(); }
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const refreshRecent = async () => {
    try {
      setRecent(await teacherApi.list());
      setRecentError(null);
    } catch (error) {
      setRecentError(errorText(error));
    }
  };
  useEffect(() => { void refreshRecent(); }, []);

  const described = current ? describeGeneration(current) : null;
  const excerptPreview = excerpt.trim();

  // Same request body and idempotency key on retry: the server returns the existing draft instead of creating a duplicate.
  const [retryBody, setRetryBody] = useState<Record<string, unknown> | null>(null);

  // The server assigns its own request id and writes the row as "generating" before the model call. While busy,
  // the panel finds that row in the list so Cancel can target the real id (the client-side id is not stored).
  const [pendingServerId, setPendingServerId] = useState<string | null>(null);

  const send = async (body: Record<string, unknown>, requestId: string) => {
    setBusy(true); setPendingId(requestId); setPendingServerId(null);
    setNotice({ tone: "info", text: mode === "ollama" ? "Asking the local model… You can cancel while it works." : "Building the deterministic draft…" });
    const watcher = window.setInterval(async () => {
      try {
        const rows = await teacherApi.list();
        const hit = rows.find((r) => r.state === "generating" && r.packageId === body["packageId"] && r.requestedOutput === body["requestedOutput"]);
        if (hit) setPendingServerId(hit.requestId);
      } catch { /* the watcher is best-effort; Cancel stays disabled until a row is seen */ }
    }, 800);
    try {
      const view = await teacherApi.create(body);
      setCurrent(view);
      setRetryBody(null);
      setNotice(view.state === "failed" || view.state === "provider_unavailable" || view.state === "cancelled"
        ? { tone: "error", text: describeGeneration(view).reason ?? "No draft was made." }
        : { tone: "info", text: "Draft created. It is not approved, published or sent anywhere." });
    } catch (error) {
      setRetryBody(body);
      setNotice({ tone: "error", text: `${errorText(error)}. The server may still be finishing this request. Retry reuses the same request and will not create a duplicate.` });
    } finally {
      window.clearInterval(watcher);
      setBusy(false); setPendingId(null); setPendingServerId(null);
      void refreshRecent();
    }
  };

  const create = async () => {
    const requestId = newRequestId();
    const built = buildExcerptRequest({
      excerpt,
      requestedOutput: output,
      courseId: context?.courseId ?? "",
      lessonId: context?.lessonId,
      packageId: context?.packageId ?? "",
      packageRevision: context?.packageRevision ?? 0,
      providerMode: mode,
      model,
      requestId,
      idempotencyKey: `nb-${requestId}`,
    });
    if (!built.ok) { setNotice({ tone: "error", text: built.error }); return; }
    await send(built.body, requestId);
  };

  const retry = async () => {
    if (!retryBody) return;
    const requestId = String(retryBody["idempotencyKey"]);
    await send(retryBody, requestId);
  };

  const cancel = async () => {
    const id = pendingServerId ?? current?.requestId;
    if (!id) return;
    try {
      const view = await teacherApi.cancel(id);
      setCurrent(view);
      setNotice({ tone: "info", text: "Cancelled. Nothing was kept from the model." });
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    }
  };

  const regenerate = async () => {
    if (!current) return;
    if (described?.actions.fallbackNeedsChoice && mode === "deterministic" && !acceptFallback) {
      setNotice({ tone: "error", text: "Tick the deterministic fallback option first. The draft will then be labelled as deterministic, not AI." });
      return;
    }
    setBusy(true);
    try {
      const view = await teacherApi.regenerate(current.requestId, {
        providerMode: mode,
        ...(mode === "ollama" && model.trim() ? { model: model.trim() } : {}),
        ...(mode === "deterministic" && acceptFallback ? { acceptDeterministicFallback: true } : {}),
      });
      setCurrent(view);
      setNotice({ tone: "info", text: "Regenerated. Earlier approval no longer applies; the previous draft is kept in history." });
      void refreshRecent();
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!current) return;
    try {
      const view = await teacherApi.approve(current.requestId, current.packageRevision, current.contentHash ?? "");
      setCurrent(view);
      setNotice({ tone: "info", text: "Approved this exact revision and hash. It is still not published or applied." });
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    }
  };

  const preview = async () => {
    if (!current) return;
    try {
      const view = await teacherApi.previewForImport(current.requestId);
      setCurrent(view);
      setNotice({ tone: "info", text: `Sent to import preview${view.importOperationId ? ` (${view.importOperationId})` : ""}. Nothing is applied until an authorized reviewer applies it.` });
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    }
  };

  const reopen = async (requestId: string) => {
    try {
      setCurrent(await teacherApi.get(requestId));
      setNotice(null);
    } catch (error) {
      setNotice({ tone: "error", text: errorText(error) });
    }
  };

  const draftTitle = current?.draft && typeof (current.draft as { title?: unknown }).title === "string"
    ? (current.draft as { title: string }).title
    : null;

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="teacher-generation-title"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== "Tab" || !dialogRef.current) return;
          // Focus trap: keep Tab and Shift+Tab inside the dialog.
          const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex=\"-1\"])"));
          if (items.length === 0) return;
          const first = items[0]!;
          const last = items[items.length - 1]!;
          const active = document.activeElement;
          if (event.shiftKey && (active === first || active === dialogRef.current)) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
        }}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-background p-5 text-foreground shadow-xl focus:outline-none"
      >
        <header className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 id="teacher-generation-title" className="text-lg font-semibold">Draft with Slate AI Teacher</h2>
            <p className="text-xs text-muted-foreground">{TEACHER_DISCLOSURE}. Drafts stay private to you until an authorized role approves and publishes them.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-sm hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Close</button>
        </header>

        <section aria-labelledby="teacher-source-heading" className="mb-4">
          <h3 id="teacher-source-heading" className="text-sm font-medium">Source: the excerpt you selected</h3>
          <p className="mb-1 text-xs text-muted-foreground">Only this text is sent. Nothing else from the page leaves the Notebook. Limit {TEACHER_EXCERPT_LIMIT} characters.</p>
          <blockquote className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-2 text-sm">{excerptPreview || "No text selected."}</blockquote>
          {context ? (
            <p className="mt-1 text-xs text-muted-foreground">Package {context.packageId}, revision {context.packageRevision}{context.courseId ? `, course ${context.courseId}` : ""}{context.lessonId ? `, lesson ${context.lessonId}` : ""}.</p>
          ) : (
            <p role="status" className="mt-1 text-xs text-amber-700">No package lesson is open. Open a package lesson first so the draft has course context.</p>
          )}
        </section>

        <fieldset className="mb-4 space-y-2">
          <legend className="text-sm font-medium">Output</legend>
          <label className="block text-sm">
            <span className="mr-2">Type</span>
            <select value={output} onChange={(e) => setOutput(e.target.value)} className="rounded-md border border-border bg-background px-2 py-1 text-sm" disabled={busy}>
              {TEACHER_OUTPUT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </fieldset>

        <fieldset className="mb-4 space-y-2">
          <legend className="text-sm font-medium">How the draft is made</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="teacher-mode" checked={mode === "deterministic"} onChange={() => setMode("deterministic")} disabled={busy} />
            <span>Deterministic (no AI). Built from your excerpt by fixed rules. The draft is labelled deterministic.</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="teacher-mode" checked={mode === "ollama"} onChange={() => setMode("ollama")} disabled={busy} />
            <span>Local Ollama model on this computer. Used only when you choose it.</span>
          </label>
          {mode === "ollama" && (
            <label className="ml-6 block text-sm">
              <span className="mr-2">Model name</span>
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="for example bonsai-2:latest" className="rounded-md border border-border bg-background px-2 py-1 text-sm" disabled={busy} />
            </label>
          )}
        </fieldset>

        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void create()} disabled={busy || !excerptPreview} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Create draft</button>
          {retryBody && !busy && <button type="button" onClick={() => void retry()} className="rounded-md border border-border px-3 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Retry same request</button>}
          {busy && pendingId && <button type="button" disabled={!pendingServerId} onClick={() => void cancel()} className="rounded-md border border-border px-3 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Cancel generation</button>}
        </div>

        {notice && <p role="status" className={`mb-3 text-sm ${notice.tone === "error" ? "text-red-700" : "text-foreground"}`}>{notice.text}</p>}

        {current && described && (
          <section aria-labelledby="teacher-draft-heading" className="mb-4 rounded-md border border-border p-3">
            <h3 id="teacher-draft-heading" className="text-sm font-semibold">{draftTitle ?? "Draft"}</h3>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Status</dt><dd>{described.stateLabel}</dd>
              <dt className="text-muted-foreground">Made by</dt><dd>{described.providerLabel}{current.provider.model ? ` · ${current.provider.model}` : ""}{current.provider.fallbackFrom ? ` · replaced ${current.provider.fallbackFrom} output by explicit choice` : ""}</dd>
              <dt className="text-muted-foreground">Revision</dt><dd>{current.packageRevision}</dd>
              <dt className="text-muted-foreground">Content hash</dt><dd className="font-mono break-all">{current.contentHash ? current.contentHash.slice(0, 16) + "…" : "none"}</dd>
              <dt className="text-muted-foreground">Disclosure</dt><dd>{described.disclosure}</dd>
            </dl>
            {described.reason && <p role="status" className="mt-2 text-sm text-amber-800">{described.reason}</p>}
            {current.draft !== undefined && current.draft !== null && (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer">Show draft content (read only)</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted/40 p-2">{JSON.stringify(current.draft, null, 2)}</pre>
              </details>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {described.actions.canApprove && (
                <button type="button" onClick={() => void approve()} className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  Approve revision {current.packageRevision}, hash {current.contentHash?.slice(0, 8)}…
                </button>
              )}
              {described.actions.canPreview && (
                <button type="button" onClick={() => void preview()} className="rounded-md border border-border px-3 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Send to import preview</button>
              )}
              {described.actions.canRegenerate && (
                <button type="button" onClick={() => void regenerate()} disabled={busy} className="rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">Regenerate</button>
              )}
            </div>
            {described.actions.fallbackNeedsChoice && (
              <label className="mt-2 flex items-start gap-2 text-xs">
                <input type="checkbox" checked={acceptFallback} onChange={(e) => setAcceptFallback(e.target.checked)} />
                <span>If the model failed, I accept a deterministic draft instead. It will be labelled deterministic, not AI.</span>
              </label>
            )}
          </section>
        )}

        <section aria-labelledby="teacher-recent-heading">
          <h3 id="teacher-recent-heading" className="mb-1 text-sm font-medium">Your recent drafts</h3>
          {recentError && <p role="status" className="text-xs text-red-700">Saved drafts are unavailable: {recentError}</p>}
          {!recentError && recent.length === 0 && <p className="text-xs text-muted-foreground">No drafts yet.</p>}
          <ul className="space-y-1">
            {recent.slice(0, 10).map((r) => (
              <li key={r.requestId}>
                <button type="button" onClick={() => void reopen(r.requestId)} className="w-full rounded-md px-2 py-1 text-left text-xs hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
                  {r.requestedOutput} · revision {r.packageRevision} · {describeGeneration(r).stateLabel} · {r.provider.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
