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
import { THEME } from "../../theme";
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
          className={`text-[11px] px-2.5 py-1.5 rounded border inline-block ${
            actionFeedback.isError
              ? "text-rose-300 bg-rose-500/10 border-rose-500/30"
              : "text-[#BCE5F8] bg-[#BCE5F8]/10 border-[#BCE5F8]/30"
          }`}
        >
          {actionFeedback.text}
        </div>
      )}
      <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED]">
            Window Management ({windows.length} registered)
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Coordinate floating windows, companion gap spacing, and saved coordinates.
          </p>
        </div>
        <button
          onClick={() => {
            windowManager.resetLayout();
            showFeedback("Window positions reset to defaults");
          }}
          className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer whitespace-nowrap"
        >
          <RotateCcw size={13} className="text-[#BCE5F8]" />
          Reset Window Positions
        </button>
      </div>

      {/* UI-STD-001 Phase 7 — Layout Management dashboard. All values
          come from actual tracked state; reset only touches interface
          positions, never canvas elements. */}
      <div className="rounded-lg border border-[#35383C] bg-[#17191C] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-[#E8EAED] uppercase tracking-wide">
            Layout Management
          </h4>
          {saveStatus && (
            <span
              className="text-[10px] font-mono px-2 py-0.5 rounded-full border"
              style={{
                color:
                  saveStatus === "saved"
                    ? "#39E58C"
                    : saveStatus === "failed"
                      ? "#F87171"
                      : saveStatus === "offline"
                        ? "#9CA3AF"
                        : "#FBBF24",
                borderColor: "#35383C",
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
            <div className="text-lg font-mono text-[#E8EAED]">{elementsCount ?? "—"}</div>
            <div className="text-[10px] text-[#9CA3AF] uppercase">Tracked elements</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[#E8EAED]">{windows.length}</div>
            <div className="text-[10px] text-[#9CA3AF] uppercase">Tracked panels</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[#E8EAED]">{pendingSaveCount ?? 0}</div>
            <div className="text-[10px] text-[#9CA3AF] uppercase">Pending changes</div>
          </div>
          <div>
            <div className="text-lg font-mono text-[#E8EAED]">{saveErrors ?? 0}</div>
            <div className="text-[10px] text-[#9CA3AF] uppercase">Save errors</div>
          </div>
        </div>

        <div className="text-[11px] text-[#9CA3AF]">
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
            <label key={key} className="flex items-center gap-1.5 text-[11px] text-[#E8EAED] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.windowManagement[key] !== false}
                onChange={(e) =>
                  handleUpdate("windowManagement", {
                    [key]: e.target.checked,
                  } as Partial<FoundrySettings["windowManagement"]>)
                }
                className="accent-[#BCE5F8]"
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
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8] text-[#0B0D0F] hover:bg-[#a5d4ec] cursor-pointer"
          >
            Save Layout
          </button>
          <button
            onClick={() => {
              // Saved layout is applied by WindowManager registration at
              // startup, so restoring means reloading from storage.
              window.location.reload();
            }}
            title="Reloads Foundry; the last saved interface layout is restored at startup"
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
          >
            Restore Last Saved Layout
          </button>
          <button
            onClick={() => {
              windowManager.resetLayout();
              showFeedback("Interface positions reset — canvas elements unchanged");
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
          >
            Reset Interface Positions
          </button>
        </div>

        {/* Workspace layout presets: capture the current interface
            arrangement; applying writes the snapshot to the existing
            window-layout store and reloads to restore it. */}
        <div className="border-t border-[#35383C] pt-3 space-y-2">
          <div className="text-[11px] font-medium text-[#9CA3AF] uppercase">Workspace Presets</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name (e.g. Document Review)"
              className="foundry-control flex-1 bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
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
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer whitespace-nowrap"
            >
              Save Preset
            </button>
          </div>
          {Object.keys(presets).length === 0 ? (
            <div className="text-[11px] text-[#9CA3AF]">
              No custom presets yet. Built-in one-click arrangements (Drawing / Workflow / Document Review)
              can be captured as custom presets.
            </div>
          ) : (
            <div className="space-y-1">
              {Object.keys(presets).map((name) => {
                const preset = presets[name];
                return (
                <div key={name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#E8EAED] truncate">
                    {name}
                    <span className="text-[#9CA3AF] text-[10px] ml-2">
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
                      className="px-2 py-1 rounded text-[11px] bg-[#292C30] hover:bg-[#35383C] text-[#BCE5F8] border border-[#35383C] cursor-pointer"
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
                      className="px-2 py-1 rounded text-[11px] bg-[#292C30] hover:bg-[#35383C] text-[#F87171] border border-[#35383C] cursor-pointer"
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
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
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
            className="w-full accent-[#BCE5F8]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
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
            className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] tabular-nums outline-none focus:border-[#BCE5F8]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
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
            className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] tabular-nums outline-none focus:border-[#BCE5F8]"
          />
        </div>
      </div>

      <label className="flex items-center justify-between py-2.5 border-t border-b border-[#35383C] cursor-pointer">
        <div>
          <div className="text-xs font-medium text-[#E8EAED]">Remember Window Positions</div>
          <div className="text-[11px] text-[#9CA3AF]">
            Persist window coordinates, size, and state in localStorage
          </div>
        </div>
        <input
          type="checkbox"
          checked={settings.windowManagement.rememberPositions}
          onChange={(e) =>
            handleUpdate("windowManagement", { rememberPositions: e.target.checked })
          }
          className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
        />
      </label>

      <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
              <th className="py-2 px-3 font-medium">Window</th>
              <th className="py-2 px-3 font-medium">Mode</th>
              <th className="py-2 px-3 font-medium">Bounds</th>
              <th className="py-2 px-3 font-medium">State</th>
              <th className="py-2 px-3 font-medium text-right">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#35383C]">
            {windows.map((w) => (
              <tr key={w.windowId} className="hover:bg-[#222427]">
                <td className="py-2 px-3">
                  <div className="font-medium text-[#E8EAED]">{w.title}</div>
                  <div className="text-[10px] font-mono text-[#9CA3AF]">
                    {w.windowId}
                    {w.parentWindowId ? ` → ${w.parentWindowId}` : ""}
                  </div>
                </td>
                <td className="py-2 px-3 text-[11px] text-[#9CA3AF]">{w.displayMode}</td>
                <td className="py-2 px-3 text-[11px] font-mono text-[#9CA3AF] tabular-nums whitespace-nowrap">
                  {w.position.x},{w.position.y} · {w.size.width}×{w.size.height}
                </td>
                <td className="py-2 px-3">
                  <div className="flex items-center gap-1.5">
                    {renderBadge(w.state)}
                    {w.focused && (
                      <span className="text-[10px] text-[#BCE5F8] font-medium">Focused</span>
                    )}
                  </div>
                </td>
                <td className="py-2 px-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    {!w.visible ? (
                      <button
                        onClick={() => windowManager.open(w.windowId)}
                        className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#E8EAED] cursor-pointer"
                      >
                        Show
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => windowManager.focus(w.windowId)}
                          className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#BCE5F8] cursor-pointer"
                        >
                          Focus
                        </button>
                        {w.windowId === "education-controller-main" &&
                          (w.state === "minimized" ? (
                            <button
                              onClick={() => windowManager.restore(w.windowId)}
                              className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#39E58C] cursor-pointer"
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              onClick={() => windowManager.minimize(w.windowId)}
                              className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                            >
                              Minimize
                            </button>
                          ))}
                        <button
                          onClick={() => windowManager.close(w.windowId)}
                          className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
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
