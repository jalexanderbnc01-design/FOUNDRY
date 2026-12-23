import React from "react";

/**
 * Shared presentation for system states (Phase 6). Styling lives in styles/student-ui.css (.su-state*).
 * Every state has an icon AND text, so status is never communicated by color alone.
 * Failures are shown as failures: this component never substitutes demo data.
 */
export type SystemStateKind =
  | "loading"
  | "empty"
  | "offline"
  | "unavailable"
  | "unauthorized"
  | "expired"
  | "stale"
  | "syncing"
  | "success"
  | "warning"
  | "error";

export interface StateMessageProps {
  kind: SystemStateKind;
  title: string;
  message?: string;
  /** Optional single action (for example Retry). Keep to one primary action per area. */
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

const ICON_PATHS: Record<SystemStateKind, React.ReactNode> = {
  loading: <path d="M12 3a9 9 0 1 0 9 9" />,
  syncing: (
    <>
      <path d="M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4" />
      <path d="M18 3v4h-4M6 21v-4h4" />
    </>
  ),
  empty: (
    <>
      <path d="M4 7h16v12H4z" />
      <path d="M4 7l2-3h12l2 3" />
    </>
  ),
  offline: (
    <>
      <path d="M2 2l20 20" />
      <path d="M8.5 8.5A9 9 0 0 1 21 11M5 11a9 9 0 0 1 3-2M9 16a5 5 0 0 1 6 0M12 20h.01" />
    </>
  ),
  unavailable: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </>
  ),
  unauthorized: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  expired: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  stale: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5h.01" />
    </>
  ),
};

/** Errors interrupt assistive tech; everything else is announced politely. */
const ASSERTIVE: ReadonlySet<SystemStateKind> = new Set(["error", "unauthorized"]);

export const StateMessage: React.FC<StateMessageProps> = ({ kind, title, message, actionLabel, onAction, className }) => {
  const spinning = kind === "loading" || kind === "syncing";
  return (
    <div
      role={ASSERTIVE.has(kind) ? "alert" : "status"}
      aria-live={ASSERTIVE.has(kind) ? "assertive" : "polite"}
      aria-busy={spinning || undefined}
      data-state-kind={kind}
      className={`su-state su-state--${kind}${className ? ` ${className}` : ""}`}
    >
      <svg
        className={`su-state__icon${spinning ? " su-spin" : ""}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ICON_PATHS[kind]}
      </svg>
      <div className="su-state__body">
        <p className="su-state__title">{title}</p>
        {message ? <p className="su-state__text">{message}</p> : null}
      </div>
      {actionLabel && onAction ? (
        <button type="button" className="su-btn su-state__action" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
};

export default StateMessage;
