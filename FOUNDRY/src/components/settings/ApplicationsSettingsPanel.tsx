import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import {
  applicationRegistry,
  ApplicationManifest,
} from "../../services/ApplicationRegistry";
import { THEME } from "../../theme";
import { renderBadge, useActionFeedback } from "./settingsUi";

// Embedded "Applications" panel — same content as the system Settings modal
// `applications` tab (application registry, not study-app prefs).
export const ApplicationsSettingsPanel: React.FC = () => {
  const { feedback: actionFeedback, show: showFeedback } = useActionFeedback();
  const [apps, setApps] = useState<ApplicationManifest[]>(() => applicationRegistry.list());
  const [appSearch, setAppSearch] = useState("");
  const [inspectedAppId, setInspectedAppId] = useState<string | null>(null);

  useEffect(() => applicationRegistry.subscribe(() => setApps(applicationRegistry.list())), []);

  const handleAppLaunch = (app: ApplicationManifest) => {
    const res = applicationRegistry.launch(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not launch ${app.name}`, true);
    } else {
      showFeedback(`${app.name} opened`);
    }
  };

  const handleAppFocus = (app: ApplicationManifest) => {
    const res = applicationRegistry.focus(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not focus ${app.name}`, true);
    } else {
      showFeedback(`${app.name} focused`);
    }
  };

  const handleAppClose = (app: ApplicationManifest) => {
    const res = applicationRegistry.close(app.id);
    if (!res.success) {
      showFeedback(res.error || `Could not hide ${app.name}`, true);
    } else {
      showFeedback(`${app.name} hidden`);
    }
  };

  const filteredApps = appSearch.trim()
    ? applicationRegistry.search(appSearch)
    : apps;

  return (
    <div className="space-y-4">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: THEME.borders }}>
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED]">
            Application Registry ({apps.length} manifests)
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Installed apps, Stage 1 unconfigured apps, operational capabilities, and AI status.
          </p>
        </div>
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-2.5 text-[#9CA3AF]" />
          <input
            type="text"
            placeholder="Filter applications..."
            value={appSearch}
            onChange={(e) => setAppSearch(e.target.value)}
            className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]"
          />
        </div>
      </div>

      <div className="foundry-scroll-area overflow-x-auto border border-[#35383C] rounded-lg bg-[#17191C]">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#35383C] text-[11px] text-[#9CA3AF]">
              <th className="py-2 px-3 font-medium">Application</th>
              <th className="py-2 px-3 font-medium">Category</th>
              <th className="py-2 px-3 font-medium">Install</th>
              <th className="py-2 px-3 font-medium">Runtime</th>
              <th className="py-2 px-3 font-medium">AI</th>
              <th className="py-2 px-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#35383C]">
            {filteredApps.map((app) => {
              const installed = applicationRegistry.isInstalled(app.id);
              const isInspected = inspectedAppId === app.id;
              const canOpenClose =
                app.host === "education-controller" || app.id === "education-controller";

              return (
                <React.Fragment key={app.id}>
                  <tr className="hover:bg-[#222427]">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#E8EAED]">
                        {app.name}{" "}
                        <span className="text-[10px] font-mono text-[#9CA3AF] tabular-nums">
                          v{app.version}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9CA3AF] font-mono">{app.id}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[#9CA3AF] capitalize">
                      {app.category}
                    </td>
                    <td className="py-2.5 px-3">
                      {installed
                        ? renderBadge("installed", "Installed")
                        : renderBadge("not_installed", "Not Installed")}
                    </td>
                    <td className="py-2.5 px-3">{renderBadge(app.status)}</td>
                    <td className="py-2.5 px-3 text-[11px] text-[#9CA3AF] whitespace-nowrap">
                      {app.ai.connected ? "Connected" : "Not Connected"}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canOpenClose && (
                          <>
                            <button
                              onClick={() => handleAppLaunch(app)}
                              className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#BCE5F8] cursor-pointer"
                            >
                              Open
                            </button>
                            {app.status === "running" && (
                              <>
                                <button
                                  onClick={() => handleAppFocus(app)}
                                  className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#E8EAED] cursor-pointer"
                                >
                                  Focus
                                </button>
                                <button
                                  onClick={() => handleAppClose(app)}
                                  className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                                >
                                  Hide
                                </button>
                              </>
                            )}
                          </>
                        )}
                        {!installed && (
                          <button
                            onClick={() => handleAppLaunch(app)}
                            className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] cursor-pointer"
                          >
                            Test Launch
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setInspectedAppId(isInspected ? null : app.id)
                          }
                          className="px-2 py-1 rounded bg-[#292C30] hover:bg-[#35383C] text-[11px] text-[#9CA3AF] hover:text-[#E8EAED] cursor-pointer"
                        >
                          {isInspected ? "Close" : "Inspect"}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isInspected && (
                    <tr className="bg-[#222427]">
                      <td colSpan={6} className="p-3 text-[11px] space-y-2 border-t border-[#35383C]">
                        <div className="text-[#E8EAED]">{app.description}</div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div>
                            <span className="text-[#9CA3AF] block mb-0.5">
                              Display Modes & Host
                            </span>
                            <span className="font-mono text-[#E8EAED]">
                              host={app.host} · modes=
                              {app.displayModes.length ? app.displayModes.join(", ") : "none"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#9CA3AF] block mb-0.5">Dependencies</span>
                            <span className="font-mono text-[#E8EAED]">
                              {app.dependencies.length ? app.dependencies.join(", ") : "None"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#9CA3AF] block mb-0.5">
                              Operational Capabilities (Stage 1)
                            </span>
                            <span className="font-mono text-[#39E58C]">
                              {app.capabilities.length ? app.capabilities.join(", ") : "None"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[#9CA3AF] block mb-0.5">
                              Planned Capabilities (Stage 2)
                            </span>
                            <span className="font-mono text-[#9CA3AF]">
                              {app.plannedCapabilities.length
                                ? app.plannedCapabilities.join(", ")
                                : "None"}
                            </span>
                          </div>
                        </div>
                        {app.recentErrors && app.recentErrors.length > 0 && (
                          <div className="pt-1 text-rose-300 font-mono">
                            Recent errors: {app.recentErrors.join(" | ")}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ApplicationsSettingsPanel;
