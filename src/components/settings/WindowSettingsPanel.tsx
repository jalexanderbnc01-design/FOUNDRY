import React, { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  windowManager,
  FoundryWindow,
  PersistedLayoutSnapshot,
} from "../../services/WindowManager";
import {
  persistenceManager,
  STORAGE_KEYS,
} from "../../services/PersistenceManager";
import { FoundrySettings } from "../../services/SettingsManager";
import { renderBadge, useActionFeedback, useFoundrySettings } from "./settingsUi";
import type { SaveStatus } from "../../services/SaveStateManager";

// Embedded "Window Management" panel — same content as the system Settings
// modal `window` tab. Live layout/save counters arrive via panelProps.
export interface WindowSettingsPanelProps {
  elementsCount?: number;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  pendingSaveCount?: number;
  saveErrors?: number;
}

export const WindowSettingsPanel: React.FC<{ panelProps?: WindowSettingsPanelProps }> = ({
  panelProps,
}) => {
  const { elementsCount, saveStatus, lastSavedAt, pendingSaveCount, saveErrors } =
    panelProps || {};
  const { settings, update: handleUpdate } = useFoundrySettings();
  const { feedback: actionFeedback, show: showFeedback } = useActionFeedback();

  const [windows, setWindows] = useState<FoundryWindow[]>(() => windowManager.getWindows());
  const [presets, setPresets] = useState<
    Record<string, { savedAt: number; snapshot: PersistedLayoutSnapshot }>
  >(
    () =>
      persistenceManager.getJson<Record<string, { savedAt: number; snapshot: PersistedLayoutSnapshot }>>(
        STORAGE_KEYS.LAYOUT_PRESETS
      ) || {}
  );
  const [presetName, setPresetName] = useState("");

  useEffect(() => windowManager.subscribe(() => setWindows(windowManager.getWindows())), []);

  return (
    <div className="space-y-5">
      {actionFeedback && (
        <div
          className={`text-[11px] px-2.5 py-1.5 rounded-lg border inline-block ${
            actionFeedback.isError
              ? "text-[var(--su-error)] bg-[var(--su-error-soft)] border-[var(--su-error)]/30"
              : "text-[var(--su-accent)] bg-[var(--su-accent-soft)] border-[var(--su-accent)]/30"
          }`}
        >
          {actionFeedback.text}
        </div>
      )}
      <div className="flex items-center justify-between border-b border-[var(--su-border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
            Window Management ({windows.length} registered)
          </h3>
          <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
            Coordinate floating windows, companion gap spacing, and saved coordinates.
          </p>
        </div>
        <button
          onClick={() => {
            windowManager.resetLayout();
            showFeedback("Window positions reset to defaults");
          }}
          className="su-btn text-xs whitespace-nowrap"
        >
          <RotateCcw size={13} className="text-[var(--su-accent)]" />
          Reset Window Positions
        </button>
      </div>

      {/* UI-STD-001 Phase 7 — Layout Management dashboard. All values
          come from actual tracked state; reset only touches interface
          positions, never canvas elements. */}
      <div className="foundry-glass-raised rounded-xl border border-[var(--su-border)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)] uppercase tracking-wide">
            Layout Management
          </h4>
          {saveStatus && (
            <span
              className="text-[10px] font-mono px-2 py-0.5 rounded-full border border-[var(--su-border)]"
              style={{
                color:
                  saveStatus === "saved"
                    ? "var(--su-success)"
                    : saveStatus === "failed"
                      ? "var(--su-error)"
                      : saveStatus === "offline"
                        ? "var(--su-text-muted)"
                        : "var(--su-warning)",
              }}
            >
              {saveStatus === "saved"
                ? "SAVED"
                : saveStatus === "saving"
                  ? "SAVING…"
                  : saveStatus === "pending"
                    ? "PENDING"
                    : saveStatus === "failed"
                      ? "FAILED"
                      : "OFFLINE"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
          <div>
            <div className="text-lg font-mono text-[var(--su-text-primary)] tabular-nums">{elementsCount ?? "—"}</div>
            <div className="text-[10px] text-[var(--su-text-muted)] uppercase">Tracked elements</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[var(--su-text-primary)] tabular-nums">{windows.length}</div>
            <div className="text-[10px] text-[var(--su-text-muted)] uppercase">Tracked panels</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[var(--su-text-primary)] tabular-nums">{pendingSaveCount ?? 0}</div>
            <div className="text-[10px] text-[var(--su-text-muted)] uppercase">Pending changes</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[var(--su-text-primary)] tabular-nums">{saveErrors ?? 0}</div>
            <div className="text-[10px] text-[var(--su-text-muted)] uppercase">Save errors</div>
          </div>
        </div>

        <div className="text-[11px] text-[var(--su-text-muted)]">
          Last saved: {lastSavedAt ? new Date(lastSavedAt).toLocaleTimeString() : "No confirmed save this session"}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {(
            [
              ["restoreViewport", "Restore viewport"],
              ["rememberPositions", "Remember panel positions"],
              ["rememberDisplaySizes", "Remember display sizes"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5 text-[11px] text-[var(--su-text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.windowManagement[key] !== false}
                onChange={(e) =>
                  handleUpdate("windowManagement", {
                    [key]: e.target.checked,
                  } as Partial<FoundrySettings["windowManagement"]>)
                }
                className="accent-[var(--su-accent)]"
              />
              {label}
            </label>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              windowManager.persistLayout();
              showFeedback("Interface layout saved to local storage");
            }}
            className="su-btn su-btn--primary text-xs"
          >
            Save Layout
          </button>
          <button
            onClick={() => {
              window.location.reload();
            }}
            title="Reloads Foundry; the last saved interface layout is restored at startup"
            className="su-btn text-xs"
          >
            Restore Last Saved Layout
          </button>
          <button
            onClick={() => {
              windowManager.resetLayout();
              showFeedback("Interface positions reset — canvas elements unchanged");
            }}
            className="su-btn text-xs"
          >
            Reset Interface Positions
          </button>
        </div>

        {/* Workspace layout presets */}
        <div className="border-t border-[var(--su-border)] pt-3 space-y-2">
          <div className="text-[11px] font-medium text-[var(--su-text-muted)] uppercase">Workspace Presets</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name (e.g. Document Review)"
              className="foundry-control foundry-glass-input flex-1 px-3 py-1.5 text-xs"
            />
            <button
              onClick={() => {
                const name = presetName.trim();
                if (!name) return;
                windowManager.persistLayout();
                const snapshot = windowManager.getSavedLayout();
                if (!snapshot) {
                  showFeedback("Could not capture current layout", true);
                  return;
                }
                const next = { ...presets, [name]: { savedAt: Date.now(), snapshot } };
                persistenceManager.setJson(STORAGE_KEYS.LAYOUT_PRESETS, next);
                setPresets(next);
                setPresetName("");
                showFeedback(`Preset "${name}" saved`);
              }}
              className="su-btn text-xs whitespace-nowrap"
            >
              Save Preset
            </button>
          </div>
          {Object.keys(presets).length === 0 ? (
            <div className="text-[11px] text-[var(--su-text-muted)]">
              No custom presets yet. Built-in one-click arrangements (Drawing / Workflow / Document Review)
              can be captured as custom presets.
            </div>
          ) : (
            <div className="space-y-1">
              {Object.keys(presets).map((name) => {
                const preset = presets[name];
                return (
                <div key={name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--su-text-primary)] truncate">
                    {name}
                    <span className="text-[var(--su-text-muted)] text-[10px] ml-2">
                      {new Date(preset.savedAt).toLocaleString()}
                    </span>
                  </span>
                  <span className="flex gap-1 shrink-0">
                    <button
                      onClick={() => {
                        if (windowManager.replaceSavedLayout(preset.snapshot)) {
                          window.location.reload();
                        } else {
                          showFeedback("Could not apply preset", true);
                        }
                      }}
                      className="px-2 py-1 rounded-md text-[11px] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-accent)] border border-[var(--su-border)] cursor-pointer transition-colors"
                    >
                      Apply
                    </button>
                    <button
                      onClick={() => {
                        const next = { ...presets };
                        delete next[name];
                        persistenceManager.setJson(STORAGE_KEYS.LAYOUT_PRESETS, next);
                        setPresets(next);
                      }}
                      className="px-2 py-1 rounded-md text-[11px] bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-error-soft)] text-[var(--su-error)] border border-[var(--su-border)] cursor-pointer transition-colors"
                    >
                      Delete
                    </button>
                  </span>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Companion Gap ({settings.windowManagement.companionGap}px)
          </label>
          <input
            type="range"
            min="16"
            max="48"
            step="2"
            value={settings.windowManagement.companionGap}
            onChange={(e) =>
              handleUpdate("windowManagement", {
                companionGap: parseInt(e.target.value, 10),
              })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Default Width (px)
          </label>
          <input
            type="number"
            min={360}
            max={1200}
            value={settings.windowManagement.defaultControllerWidth}
            onChange={(e) =>
              handleUpdate("windowManagement", {
                defaultControllerWidth: Math.max(360, parseInt(e.target.value || "600", 10)),
              })
            }
            className="foundry-control foundry-glass-input w-full px-3 py-1.5 text-xs tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Default Height (px)
          </label>
          <input
            type="number"
            min={240}
            max={900}
            value={settings.windowManagement.defaultControllerHeight}
            onChange={(e) =>
              handleUpdate("windowManagement", {
                defaultControllerHeight: Math.max(240, parseInt(e.target.value || "330", 10)),
              })
            }
            className="foundry-control foundry-glass-input w-full px-3 py-1.5 text-xs tabular-nums"
          />
        </div>
      </div>

      <label className="flex items-center justify-between py-2.5 border-t border-b border-[var(--su-border)] cursor-pointer">
        <div>
          <div className="text-xs font-medium text-[var(--su-text-primary)]">Remember Window Positions</div>
          <div className="text-[11px] text-[var(--su-text-muted)]">
            Persist window coordinates, size, and state in localStorage
          </div>
        </div>
        <input
          type="checkbox"
          checked={settings.windowManagement.rememberPositions}
          onChange={(e) =>
            handleUpdate("windowManagement", { rememberPositions: e.target.checked })
          }
          className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
        />
      </label>

      <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto border border-[var(--su-border)] rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
              <th className="py-2 px-3 font-medium">Window</th>
              <th className="py-2 px-3 font-medium">Mode</th>
              <th className="py-2 px-3 font-medium">Bounds</th>
              <th className="py-2 px-3 font-medium">State</th>
              <th className="py-2 px-3 font-medium text-right">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--su-border)]">
            {windows.map((w) => (
              <tr key={w.windowId} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                <td className="py-2 px-3">
                  <div className="font-medium text-[var(--su-text-primary)]">{w.title}</div>
                  <div className="text-[10px] font-mono text-[var(--su-text-muted)]">
                    {w.windowId}
                    {w.parentWindowId ? ` → ${w.parentWindowId}` : ""}
                  </div>
                </td>
                <td className="py-2 px-3 text-[11px] text-[var(--su-text-muted)]">{w.displayMode}</td>
                <td className="py-2 px-3 text-[11px] font-mono text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                  {w.position.x},{w.position.y} · {w.size.width}×{w.size.height}
                </td>
                <td className="py-2 px-3">
                  <div className="flex items-center gap-1.5">
                    {renderBadge(w.state)}
                    {w.focused && (
                      <span className="text-[10px] text-[var(--su-accent)] font-medium">Focused</span>
                    )}
                  </div>
                </td>
                <td className="py-2 px-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    {!w.visible ? (
                      <button
                        onClick={() => windowManager.open(w.windowId)}
                        className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-primary)] cursor-pointer transition-colors"
                      >
                        Show
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => windowManager.focus(w.windowId)}
                          className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-accent)] cursor-pointer transition-colors"
                        >
                          Focus
                        </button>
                        {w.windowId === "education-controller-main" &&
                          (w.state === "minimized" ? (
                            <button
                              onClick={() => windowManager.restore(w.windowId)}
                              className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-success)] cursor-pointer transition-colors"
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              onClick={() => windowManager.minimize(w.windowId)}
                              className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer transition-colors"
                            >
                              Minimize
                            </button>
                          ))}
                        <button
                          onClick={() => windowManager.close(w.windowId)}
                          className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer transition-colors"
                        >
                          Hide
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default WindowSettingsPanel;
