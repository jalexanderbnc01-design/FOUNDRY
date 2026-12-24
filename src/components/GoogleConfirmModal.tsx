import React, { useEffect, useState } from "react";
import { ShieldAlert, Check, X } from "lucide-react";
import { googleConfirmManager, GoogleWriteConfirmationRequest } from "../services/google/GoogleConfirmManager";
import { FOUNDRY_Z_LAYERS } from "../theme";

export const GoogleConfirmModal: React.FC = () => {
  const [req, setReq] = useState<GoogleWriteConfirmationRequest | null>(() =>
    googleConfirmManager.getCurrent()
  );

  useEffect(() => {
    return googleConfirmManager.subscribe(setReq);
  }, []);

  if (!req) return null;

  return (
    <div
      className="sg-scrim flex items-center justify-center p-4"
      style={{ zIndex: FOUNDRY_Z_LAYERS.dialog + 40 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-confirm-title"
    >
      <div
        className="foundry-glass-modal w-full max-w-md rounded-2xl border overflow-hidden"
        style={{ color: "var(--su-text-primary)" }}
      >
        <div
          className="foundry-panel-header flex items-center gap-2.5 px-5 py-3.5 border-b rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <ShieldAlert size={18} className="shrink-0" style={{ color: "var(--su-accent)" }} />
          <div className="min-w-0">
            <h3 id="google-confirm-title" className="text-sm font-semibold truncate">
              Confirm Google Workspace Action
            </h3>
            <p className="text-[11px] truncate" style={{ color: "var(--su-text-muted)" }}>
              {req.service}
            </p>
          </div>
        </div>

        <div className="p-5 space-y-3 text-xs">
          <p className="leading-relaxed" style={{ color: "var(--su-text-secondary)" }}>
            <span className="font-semibold" style={{ color: "var(--su-accent)" }}>
              {req.actionLabel}:
            </span>{" "}
            <span className="font-medium" style={{ color: "var(--su-text-primary)" }}>
              {req.targetTitle}
            </span>
            {typeof req.affectedCount === "number" ? ` (${req.affectedCount} items)` : ""}
          </p>

          {req.details.length > 0 && (
            <ul
              className="rounded-xl border p-3 space-y-1.5 text-[11px] list-disc pl-6"
              style={{
                background: "var(--su-glass-bg-control)",
                borderColor: "var(--su-border)",
                color: "var(--su-text-secondary)",
              }}
            >
              {req.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}

          <p className="text-[11px]" style={{ color: "var(--su-text-muted)" }}>
            This will write to your connected Google account. Synthetic Fall 2026 demo records are excluded unless manually selected.
          </p>
        </div>

        <div
          className="flex items-center justify-end gap-2 px-5 py-3.5 border-t"
          style={{ borderColor: "var(--su-border)", background: "var(--su-glass-sheen)" }}
        >
          <button
            type="button"
            onClick={() => googleConfirmManager.respond(req.id, false)}
            className="su-btn text-xs px-3.5"
          >
            <X size={13} />
            Cancel
          </button>
          <button
            type="button"
            onClick={() => googleConfirmManager.respond(req.id, true)}
            className="su-btn su-btn--primary text-xs px-4"
          >
            <Check size={13} />
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
};
