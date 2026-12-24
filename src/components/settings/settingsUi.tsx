// Shared presentational helpers for embedded Foundry settings panels.
// Mirrors the helpers private to SettingsModal.tsx so embedded panels keep
// the same badge/time rendering without importing the modal.

import { useCallback, useEffect, useState } from "react";
import { settingsManager, FoundrySettings } from "../../services/SettingsManager";

// Live subscription to FoundrySettings — same pattern SettingsModal uses.
export function useFoundrySettings() {
  const [settings, setSettings] = useState<FoundrySettings>(() => settingsManager.getSettings());
  useEffect(
    () => settingsManager.subscribe(() => setSettings(settingsManager.getSettings())),
    []
  );
  const update = useCallback(
    <K extends keyof FoundrySettings>(category: K, values: Partial<FoundrySettings[K]>) => {
      settingsManager.updateCategory(category, values);
      setSettings(settingsManager.getSettings());
    },
    []
  );
  return { settings, update };
}

// Transient action feedback ("saved"/"error" toast text) used by window and
// application panels — same 3s auto-clear behavior as the modal.
export function useActionFeedback() {
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);
  const show = useCallback((text: string, isError = false) => {
    setFeedback({ text, isError });
    window.setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  }, []);
  return { feedback, show };
}

export const STATUS_BADGE_MAP: Record<string, { label: string; cls: string }> = {
  healthy: { label: "Healthy", cls: "bg-[var(--su-success-soft)] text-[var(--su-success)] border-[var(--su-success)]/30" },
  running: { label: "Running", cls: "bg-[var(--su-success-soft)] text-[var(--su-success)] border-[var(--su-success)]/30" },
  success: { label: "Success", cls: "bg-[var(--su-success-soft)] text-[var(--su-success)] border-[var(--su-success)]/30" },
  installed: { label: "Installed", cls: "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border-[var(--su-accent)]/30" },
  available: { label: "Available", cls: "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border-[var(--su-accent)]/30" },
  hidden: { label: "Hidden", cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]" },
  minimized: { label: "Minimized", cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]" },
  normal: { label: "Normal", cls: "bg-[var(--su-success-soft)] text-[var(--su-success)] border-[var(--su-success)]/30" },
  expanded: { label: "Expanded", cls: "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border-[var(--su-accent)]/30" },
  docked: { label: "Docked", cls: "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border-[var(--su-accent)]/30" },
  warning: { label: "Warning", cls: "bg-[var(--su-warning-soft)] text-[var(--su-warning)] border-[var(--su-warning)]/30" },
  requires_configuration: {
    label: "Requires Config",
    cls: "bg-[var(--su-warning-soft)] text-[var(--su-warning)] border-[var(--su-warning)]/30",
  },
  info: { label: "Info", cls: "bg-[var(--su-info-soft)] text-[var(--su-info)] border-[var(--su-info)]/30" },
  not_installed: { label: "Not Installed", cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]" },
  disabled: { label: "Disabled", cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]" },
  unverified: { label: "Unverified", cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]" },
  error: { label: "Error", cls: "bg-[var(--su-error-soft)] text-[var(--su-error)] border-[var(--su-error)]/30" },
};

export function renderBadge(status: string, overrideLabel?: string) {
  const entry = STATUS_BADGE_MAP[status] || {
    label: status,
    cls: "bg-[var(--su-glass-bg-control)] text-[var(--su-text-muted)] border-[var(--su-border)]",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap ${entry.cls}`}
    >
      {overrideLabel || entry.label}
    </span>
  );
}

export function formatTime(ts: number): string {
  if (!ts) return "Not checked";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}
