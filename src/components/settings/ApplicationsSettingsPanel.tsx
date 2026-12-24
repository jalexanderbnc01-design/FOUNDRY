import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import {
  applicationRegistry,
  ApplicationManifest,
} from "../../services/ApplicationRegistry";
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
          className={`text-[11px] px-2.5 py-1.5 rounded-lg border inline-block ${
            actionFeedback.isError
              ? "text-[var(--su-error)] bg-[var(--su-error-soft)] border-[var(--su-error)]/30"
              : "text-[var(--su-accent)] bg-[var(--su-accent-soft)] border-[var(--su-accent)]/30"
          }`}
        >
          {actionFeedback.text}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--su-border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
            Application Registry ({apps.length} manifests)
          </h3>
          <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
            Installed apps, Stage 1 unconfigured apps, operational capabilities, and AI status.
          </p>
        </div>
        <div className="relative w-64">
          <Search size={13} className="absolute left-2.5 top-2.5 text-[var(--su-text-muted)]" />
          <input
            type="text"
            placeholder="Filter applications..."
            value={appSearch}
            onChange={(e) => setAppSearch(e.target.value)}
            className="foundry-control foundry-glass-input w-full pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto border border-[var(--su-border)] rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
              <th className="py-2 px-3 font-medium">Application</th>
              <th className="py-2 px-3 font-medium">Category</th>
              <th className="py-2 px-3 font-medium">Install</th>
              <th className="py-2 px-3 font-medium">Runtime</th>
              <th className="py-2 px-3 font-medium">AI</th>
              <th className="py-2 px-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--su-border)]">
            {filteredApps.map((app) => {
              const installed = applicationRegistry.isInstalled(app.id);
              const isInspected = inspectedAppId === app.id;
              const canOpenClose =
                app.host === "education-controller" || app.id === "education-controller";

              return (
                <React.Fragment key={app.id}>
                  <tr className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[var(--su-text-primary)]">
                        {app.name}{" "}
                        <span className="text-[10px] font-mono text-[var(--su-text-muted)] tabular-nums">
                          v{app.version}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--su-text-muted)] font-mono">{app.id}</div>
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[var(--su-text-muted)] capitalize">
                      {app.category}
                    </td>
                    <td className="py-2.5 px-3">
                      {installed
                        ? renderBadge("installed", "Installed")
                        : renderBadge("not_installed", "Not Installed")}
                    </td>
                    <td className="py-2.5 px-3">{renderBadge(app.status)}</td>
                    <td className="py-2.5 px-3 text-[11px] text-[var(--su-text-muted)] whitespace-nowrap">
                      {app.ai.connected ? "Connected" : "Not Connected"}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {canOpenClose && (
                          <>
                            <button
                              onClick={() => handleAppLaunch(app)}
                              className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-accent)] cursor-pointer transition-colors"
                            >
                              Open
                            </button>
                            {app.status === "running" && (
                              <>
                                <button
                                  onClick={() => handleAppFocus(app)}
                                  className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-primary)] cursor-pointer transition-colors"
                                >
                                  Focus
                                </button>
                                <button
                                  onClick={() => handleAppClose(app)}
                                  className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer transition-colors"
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
                            className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] cursor-pointer transition-colors"
                          >
                            Test Launch
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setInspectedAppId(isInspected ? null : app.id)
                          }
                          className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] cursor-pointer transition-colors"
                        >
                          {isInspected ? "Close" : "Inspect"}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {isInspected && (
                    <tr className="bg-[var(--su-glass-bg-control)]">
                      <td colSpan={6} className="p-3 text-[11px] space-y-2 border-t border-[var(--su-border)]">
                        <div className="text-[var(--su-text-primary)]">{app.description}</div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                          <div>
                            <span className="text-[var(--su-text-muted)] block mb-0.5">
                              Display Modes & Host
                            </span>
                            <span className="font-mono text-[var(--su-text-primary)]">
                              host={app.host} · modes=
                              {app.displayModes.length ? app.displayModes.join(", ") : "none"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--su-text-muted)] block mb-0.5">Dependencies</span>
                            <span className="font-mono text-[var(--su-text-primary)]">
                              {app.dependencies.length ? app.dependencies.join(", ") : "None"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--su-text-muted)] block mb-0.5">
                              Operational Capabilities (Stage 1)
                            </span>
                            <span className="font-mono text-[var(--su-success)]">
                              {app.capabilities.length ? app.capabilities.join(", ") : "None"}
                            </span>
                          </div>
                          <div>
                            <span className="text-[var(--su-text-muted)] block mb-0.5">
                              Planned Capabilities (Stage 2)
                            </span>
                            <span className="font-mono text-[var(--su-text-muted)]">
                              {app.plannedCapabilities.length
                                ? app.plannedCapabilities.join(", ")
                                : "None"}
                            </span>
                          </div>
                        </div>
                        {app.recentErrors && app.recentErrors.length > 0 && (
                          <div className="pt-1 text-[var(--su-error)] font-mono">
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
