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
  healthy: { label: "Healthy", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  running: { label: "Running", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  success: { label: "Success", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  installed: { label: "Installed", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  available: { label: "Available", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  hidden: { label: "Hidden", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  minimized: { label: "Minimized", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  normal: { label: "Normal", cls: "bg-[#39E58C]/12 text-[#39E58C] border-[#39E58C]/30" },
  expanded: { label: "Expanded", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  docked: { label: "Docked", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  warning: { label: "Warning", cls: "bg-amber-500/12 text-amber-300 border-amber-500/30" },
  requires_configuration: {
    label: "Requires Config",
    cls: "bg-amber-500/12 text-amber-300 border-amber-500/30",
  },
  info: { label: "Info", cls: "bg-[#BCE5F8]/12 text-[#BCE5F8] border-[#BCE5F8]/30" },
  not_installed: { label: "Not Installed", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  disabled: { label: "Disabled", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  unverified: { label: "Unverified", cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]" },
  error: { label: "Error", cls: "bg-rose-500/12 text-rose-300 border-rose-500/30" },
};

export function renderBadge(status: string, overrideLabel?: string) {
  const entry = STATUS_BADGE_MAP[status] || {
    label: status,
    cls: "bg-[#292C30] text-[#9CA3AF] border-[#35383C]",
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${entry.cls}`}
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
