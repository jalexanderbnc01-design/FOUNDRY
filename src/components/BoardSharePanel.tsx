import React, { useCallback, useEffect, useState } from "react";

// Phase 9F — owner-only sharing controls for the Share & Invite modal.
// Talks only to the existing 9E routes (list, create, revoke). The server
// decides every permission; this panel only shows what the server returns.

type ShareState = "active" | "expired" | "revoked";

type ShareRecord = {
  grantId: string;
  granteeStudentId: string;
  resource: { kind: string; id: string };
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  state: ShareState;
};

const STUDENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const OBJECT_ID_PATTERN = /^[A-Za-z0-9._:-]{1,160}$/;

const EXPIRY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "No expiry" },
  { value: "60", label: "1 hour" },
  { value: "1440", label: "1 day" },
  { value: "10080", label: "7 days" },
];

function describeFailure(status: number, body: any, fallback: string): string {
  if (status === 401) return "Sign in as the board owner to manage sharing.";
  if (status === 403) return "Only the board owner can manage sharing.";
  if (status === 409) return "Sharing needs access enforcement to be on for this server.";
  if (body && typeof body.error === "string" && body.error.trim()) return body.error;
  return fallback;
}

function scopeText(resource: { kind: string; id: string }): string {
  if (resource.kind === "board") return "Board (read-only)";
  return `${resource.kind === "page" ? "Page" : "Component"}: ${resource.id} (View Inspector, read-only)`;
}

function stateText(state: ShareState): string {
  if (state === "active") return "Active";
  if (state === "expired") return "Expired";
  return "Revoked";
}

function expiryText(record: ShareRecord): string {
  if (record.state === "revoked") return "Revoked";
  if (!record.expiresAt) return "No expiry";
  return `Expires ${new Date(record.expiresAt).toLocaleString()}`;
}

export const BoardSharePanel: React.FC<{ boardId: string }> = ({ boardId }) => {
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">("loading");
  const [unavailableReason, setUnavailableReason] = useState("");
  const [shares, setShares] = useState<ShareRecord[]>([]);
  const [grantee, setGrantee] = useState("");
  const [expiry, setExpiry] = useState("");
  const [scope, setScope] = useState<"board" | "page" | "component">("board");
  const [objectId, setObjectId] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/shares`, { credentials: "same-origin" });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setStatus("unavailable");
        setUnavailableReason(describeFailure(res.status, body, "Sharing is unavailable for this board."));
        return;
      }
      setShares(Array.isArray(body?.shares) ? (body.shares as ShareRecord[]) : []);
      setStatus("ready");
    } catch {
      setStatus("unavailable");
      setUnavailableReason("Could not reach the server to load sharing.");
    }
  }, [boardId]);

  useEffect(() => {
    setStatus("loading");
    setMessage(null);
    void load();
  }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const id = grantee.trim();
    if (!STUDENT_ID_PATTERN.test(id)) {
      setMessage({ kind: "error", text: "Enter a student ID using letters, numbers, - or _ (up to 64 characters)." });
      return;
    }
    const target = objectId.trim();
    if (scope !== "board" && !OBJECT_ID_PATTERN.test(target)) {
      setMessage({ kind: "error", text: `Enter the ${scope} ID to share (letters, numbers, . : _ or -).` });
      return;
    }
    const payload: Record<string, unknown> = { granteeStudentId: id };
    if (expiry) payload.expiresInMinutes = Number(expiry);
    if (scope !== "board") payload.resource = { kind: scope, id: target };

    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/shares`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ kind: "error", text: describeFailure(res.status, body, "The share was not created.") });
        return;
      }
      setGrantee("");
      setObjectId("");
      setMessage({ kind: "ok", text: `Shared with ${id}.` });
      await load();
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. Nothing was shared." });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (grantId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/shares/${encodeURIComponent(grantId)}/revoke`, {
        method: "POST",
        credentials: "same-origin",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMessage({ kind: "error", text: describeFailure(res.status, body, "The share was not revoked.") });
        return;
      }
      setMessage({ kind: "ok", text: "Share revoked." });
      await load();
    } catch {
      setMessage({ kind: "error", text: "Could not reach the server. The share is unchanged." });
    } finally {
      setBusy(false);
    }
  };

  if (status === "loading") {
    return <div className="text-[11px] text-[var(--su-text-muted)]">Loading sharing…</div>;
  }

  if (status === "unavailable") {
    return <div className="text-[11px] text-[var(--su-text-muted)]">{unavailableReason}</div>;
  }

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-[var(--su-text-muted)]">
        <span className="block">Board: read-only access to the board.</span>
        <span className="block">Page: read-only inspection of the authorised page through View Inspector.</span>
        <span className="block">Component: read-only inspection of the authorised component through View Inspector.</span>
        <span className="block">Only you can edit.</span>
      </p>

      <div className="space-y-2">
        {shares.length === 0 && (
          <div className="text-[11px] text-[var(--su-text-muted)]">No students have access yet.</div>
        )}
        {shares.map((record) => (
          <div
            key={record.grantId}
            className="flex items-center justify-between gap-2 p-2 rounded-[8px] border border-[var(--su-border)] bg-[var(--su-glass-bg-control)]"
          >
            <div className="min-w-0">
              <div className="font-semibold truncate">{record.granteeStudentId}</div>
              <div className="text-[11px] text-[var(--su-text-muted)] truncate">
                {scopeText(record.resource)} · {expiryText(record)} · {stateText(record.state)}
              </div>
            </div>
            {record.state === "active" && (
              <button
                type="button"
                onClick={() => void revoke(record.grantId)}
                disabled={busy}
                className="su-btn text-xs shrink-0 disabled:opacity-50"
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="space-y-2 pt-2 border-t border-[var(--su-border)]">
        <label className="block text-[11px] font-semibold text-[var(--su-text-secondary)]">
          Student ID
          <input
            type="text"
            value={grantee}
            onChange={(e) => setGrantee(e.target.value)}
            maxLength={64}
            className="mt-1 w-full px-2 py-1 rounded text-xs foundry-glass-input outline-hidden"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[11px] font-semibold text-[var(--su-text-secondary)]">
            Share
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as "board" | "page" | "component")}
              className="mt-1 w-full px-2 py-1 rounded text-xs foundry-glass-input outline-hidden"
            >
              <option value="board">Board (read-only)</option>
              <option value="page">Page (View Inspector, read-only)</option>
              <option value="component">Component (View Inspector, read-only)</option>
            </select>
          </label>
          <label className="block text-[11px] font-semibold text-[var(--su-text-secondary)]">
            Expires
            <select
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              className="mt-1 w-full px-2 py-1 rounded text-xs foundry-glass-input outline-hidden"
            >
              {EXPIRY_OPTIONS.map((option) => (
                <option key={option.value || "none"} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>

        {scope !== "board" && (
          <label className="block text-[11px] font-semibold text-[var(--su-text-secondary)]">
            {scope === "page" ? "Page ID" : "Component ID"}
            <input
              type="text"
              value={objectId}
              onChange={(e) => setObjectId(e.target.value)}
              maxLength={160}
              className="mt-1 w-full px-2 py-1 rounded text-xs foundry-glass-input outline-hidden"
            />
          </label>
        )}

        <div className="flex items-center justify-between gap-2">
          {message ? (
            <span
              role="status"
              className={`text-[11px] ${message.kind === "error" ? "text-[var(--su-warning)]" : "text-[var(--su-text-muted)]"}`}
            >
              {message.text}
            </span>
          ) : <span />}
          <button type="submit" disabled={busy} className="su-btn text-xs shrink-0 disabled:opacity-50">
            Share access
          </button>
        </div>
      </form>
    </div>
  );
};
