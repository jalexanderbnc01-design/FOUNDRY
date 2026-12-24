import React from "react";
import { useFoundrySettings } from "./settingsUi";
import { WallpaperControls } from "../WallpaperControls";

// Embedded "Workspace & General" panel — shown on the education settings `display` page.
export const GeneralSettingsPanel: React.FC = () => {
  const { settings, update: handleUpdate } = useFoundrySettings();

  return (
    <div className="space-y-6">
      <div className="border-b pb-3 border-[var(--su-border)]">
        <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
          Workspace, Theme & Wallpaper
        </h3>
        <p className="text-xs text-[var(--su-text-secondary)] mt-0.5">
          Configure workspace identity, glass appearance, canvas wallpaper, and accessibility.
        </p>
      </div>

      <div className="space-y-4 max-w-2xl">
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Workspace Display Name
          </label>
          <input
            type="text"
            value={settings.general.workspaceName}
            onChange={(e) => handleUpdate("general", { workspaceName: e.target.value })}
            className="foundry-glass-input w-full max-w-md px-3 py-2 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
              Color Theme
            </label>
            <select
              value={settings.appearance.themeMode}
              onChange={(e) =>
                handleUpdate("appearance", { themeMode: e.target.value as "dark" | "light" | "system" })
              }
              className="foundry-control foundry-glass-input w-full px-3 py-2 text-xs"
            >
              <option value="dark">Foundry Dark Glass</option>
              <option value="light">Foundry Light Frost</option>
              <option value="system">System Preference</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
              Interface Scale ({settings.appearance.uiScale.toFixed(2)}x)
            </label>
            <input
              type="range"
              min="0.8"
              max="1.2"
              step="0.05"
              value={settings.appearance.uiScale}
              onChange={(e) =>
                handleUpdate("appearance", { uiScale: parseFloat(e.target.value) })
              }
              className="w-full accent-[var(--su-accent)] mt-2"
            />
          </div>
        </div>

        <div className="divide-y divide-[var(--su-border)] border-t border-b border-[var(--su-border)]">
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">
                Automatic Workspace Persistence
              </div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Persist canvas changes and sync operations automatically
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.general.autoSave}
              onChange={(e) => handleUpdate("general", { autoSave: e.target.checked })}
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">
                Show Collaborator Cursors
              </div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Render live peer cursors and names on canvas
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.collaboration.showCursors}
              onChange={(e) =>
                handleUpdate("collaboration", { showCursors: e.target.checked })
              }
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">
                Interface Audio Feedback
              </div>
              <div className="text-[11px] text-[var(--su-text-muted)]">
                Play subtle interaction sound cues
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.general.soundEffects}
              onChange={(e) =>
                handleUpdate("general", { soundEffects: e.target.checked })
              }
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
        </div>

        <div className="pt-2">
          <div className="border-b pb-2 mb-4 border-[var(--su-border)]">
            <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">
              Canvas Wallpaper, Grid & Glass Accessibility
            </h4>
          </div>
          <WallpaperControls />
        </div>
      </div>
    </div>
  );
};

export default GeneralSettingsPanel;
