import React from "react";
import { THEME } from "../../theme";
import { useFoundrySettings } from "./settingsUi";

// Embedded "Workspace & General" panel — same content as the system Settings
// modal `general` tab, shown on the education settings `display` page.
export const GeneralSettingsPanel: React.FC = () => {
  const { settings, update: handleUpdate } = useFoundrySettings();

  return (
    <div className="space-y-5">
      <div className="border-b pb-3" style={{ borderColor: THEME.borders }}>
        <h3 className="text-sm font-semibold text-[#E8EAED]">Workspace & Appearance</h3>
        <p className="text-xs text-[#9CA3AF] mt-0.5">
          Configure workspace identity, saving preferences, and dark surface theme.
        </p>
      </div>
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
            Workspace Display Name
          </label>
          <input
            type="text"
            value={settings.general.workspaceName}
            onChange={(e) => handleUpdate("general", { workspaceName: e.target.value })}
            className="w-full max-w-md bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl">
          <div>
            <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
              Color Theme
            </label>
            <select
              value={settings.appearance.themeMode}
              onChange={(e) =>
                handleUpdate("appearance", { themeMode: e.target.value as any })
              }
              className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
            >
              <option value="dark">Foundry Dark (#0B0D0F)</option>
              <option value="light">Light Mode</option>
              <option value="system">System Preference</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5 tabular-nums">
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
              className="w-full accent-[#BCE5F8] mt-2"
            />
          </div>
        </div>
        <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C] max-w-2xl">
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[#E8EAED]">
                Automatic Workspace Persistence
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Persist canvas changes and sync operations automatically
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.general.autoSave}
              onChange={(e) => handleUpdate("general", { autoSave: e.target.checked })}
              className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[#E8EAED]">
                Show Collaborator Cursors
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Render live peer cursors and names on canvas
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.collaboration.showCursors}
              onChange={(e) =>
                handleUpdate("collaboration", { showCursors: e.target.checked })
              }
              className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-3 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[#E8EAED]">
                Interface Audio Feedback
              </div>
              <div className="text-[11px] text-[#9CA3AF]">
                Play subtle interaction sound cues
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.general.soundEffects}
              onChange={(e) =>
                handleUpdate("general", { soundEffects: e.target.checked })
              }
              className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
};

export default GeneralSettingsPanel;
