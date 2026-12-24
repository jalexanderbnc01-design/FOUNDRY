import React, { useEffect, useState } from "react";
import { FoundrySettings } from "../../services/SettingsManager";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { visualContextService, VisionCapabilityReport } from "../../services/vision/VisualContextService";
import { applicationObjectManager } from "../../services/canvas/ApplicationObjectManager";
import { useFoundrySettings } from "./settingsUi";

// Embedded "Canvas, Vector & HTML Engines" panel — same content as the system
// Settings modal `canvas` tab.
export const CanvasSettingsPanel: React.FC = () => {
  const { settings, update: handleUpdate } = useFoundrySettings();
  const [visionReport, setVisionReport] = useState<VisionCapabilityReport | null>(null);
  const [isCheckingVision, setIsCheckingVision] = useState(false);

  useEffect(() => {
    visualContextService.checkVisionCapability().then((r) => setVisionReport(r)).catch(() => {});
  }, []);

  return (
    <div className="space-y-5">
      <div className="border-b pb-3 border-[var(--su-border)]">
        <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
          Canvas, Vector & HTML Engines
        </h3>
        <p className="text-xs text-[var(--su-text-secondary)] mt-0.5">
          Viewport defaults, grid spacing and opacity, drawing smoothing, and iframe sandbox isolation.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-2xl">
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Default Zoom ({Math.round(settings.canvas.defaultZoom * 100)}%)
          </label>
          <input
            type="range"
            min="0.5"
            max="1.5"
            step="0.1"
            value={settings.canvas.defaultZoom}
            onChange={(e) =>
              handleUpdate("canvas", { defaultZoom: parseFloat(e.target.value) })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Grid Dot Spacing ({settings.canvas.gridDotSpacing}px)
          </label>
          <input
            type="range"
            min="12"
            max="48"
            step="4"
            value={settings.canvas.gridDotSpacing}
            onChange={(e) =>
              handleUpdate("canvas", { gridDotSpacing: parseInt(e.target.value, 10) })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Grid Opacity ({Math.round((settings.wallpaper?.gridOpacity ?? 0.65) * 100)}%)
          </label>
          <input
            type="range"
            min="0.1"
            max="1.0"
            step="0.05"
            value={settings.wallpaper?.gridOpacity ?? 0.65}
            onChange={(e) =>
              handleUpdate("wallpaper", { gridOpacity: parseFloat(e.target.value) })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Pan Speed Multiplier ({settings.navigation.panSpeed.toFixed(1)}x)
          </label>
          <input
            type="range"
            min="0.5"
            max="2.0"
            step="0.1"
            value={settings.navigation.panSpeed}
            onChange={(e) =>
              handleUpdate("navigation", { panSpeed: parseFloat(e.target.value) })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
            Path Smoothing Level ({settings.drawing.smoothingLevel.toFixed(1)})
          </label>
          <input
            type="range"
            min="1.0"
            max="5.0"
            step="0.5"
            value={settings.drawing.smoothingLevel}
            onChange={(e) =>
              handleUpdate("drawing", { smoothingLevel: parseFloat(e.target.value) })
            }
            className="w-full accent-[var(--su-accent)]"
          />
        </div>
      </div>
      <div className="divide-y divide-[var(--su-border)] border-t border-b border-[var(--su-border)] max-w-2xl">
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Smart Alignment Guides</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Display alignment snap guides while dragging objects
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.canvas.smartGuides}
            onChange={(e) => handleUpdate("canvas", { smartGuides: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Invert Vertical Scroll</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Invert wheel direction for vertical canvas pan
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.navigation.invertScroll}
            onChange={(e) =>
              handleUpdate("navigation", { invertScroll: e.target.checked })
            }
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">
              HTML Sandbox Isolation
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Render imported HTML cards inside sandboxed frames
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.htmlEngine.sandboxIsolation}
            onChange={(e) =>
              handleUpdate("htmlEngine", { sandboxIsolation: e.target.checked })
            }
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
      </div>

      {/* Stage 5: Canvas Intelligence & Scopes */}
      <div className="pt-4 space-y-4 max-w-2xl">
        <div className="border-b pb-2 border-[var(--su-border)]">
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">
            Canvas Intelligence & AI Context Scopes
          </h4>
          <p className="text-[11px] text-[var(--su-text-muted)] mt-0.5">
            Control how AI reads spatial board context, proposes links, and protects locked objects.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
              Default AI Context Scope
            </label>
            <select
              value={settings.canvasIntelligence.defaultScope}
              onChange={(e) => {
                const scope = e.target.value as FoundrySettings["canvasIntelligence"]["defaultScope"];
                handleUpdate("canvasIntelligence", { defaultScope: scope });
                canvasIntelligenceService.setActiveScope(scope);
              }}
              className="foundry-control foundry-glass-input w-full rounded-lg px-3 py-1.5 text-xs outline-none"
            >
              <option value="auto">Auto (Selection → Visible)</option>
              <option value="selection">Selection</option>
              <option value="visible">Visible Viewport</option>
              <option value="frame">Active Frame</option>
              <option value="group">Active Group</option>
              <option value="course">Course Objects</option>
              <option value="workspace">Workspace</option>
              <option value="all">Entire Canvas</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
              Default Layout Gap ({settings.intelligentLayouts.defaultGap}px)
            </label>
            <input
              type="range"
              min="12"
              max="64"
              step="4"
              value={settings.intelligentLayouts.defaultGap}
              onChange={(e) =>
                handleUpdate("intelligentLayouts", { defaultGap: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[var(--su-accent)]"
            />
          </div>
        </div>
        <div className="divide-y divide-[var(--su-border)] border border-[var(--su-border)] rounded-xl foundry-glass-raised px-3">
          <label className="flex items-center justify-between py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Preview Layouts Before Apply</div>
              <div className="text-[11px] text-[var(--su-text-muted)]">Show ghost outlines and arrows before committing spatial rearrangements</div>
            </div>
            <input
              type="checkbox"
              checked={settings.intelligentLayouts.previewBeforeApply}
              onChange={(e) => handleUpdate("intelligentLayouts", { previewBeforeApply: e.target.checked })}
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Floating Selection AI Toolbar</div>
              <div className="text-[11px] text-[var(--su-text-muted)]">Show compact Ask AI / Organize / Connect bar over selected objects</div>
            </div>
            <input
              type="checkbox"
              checked={settings.canvasIntelligence.showSelectionToolbar}
              onChange={(e) => handleUpdate("canvasIntelligence", { showSelectionToolbar: e.target.checked })}
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">Confirm Multi-Object Mutations</div>
              <div className="text-[11px] text-[var(--su-text-muted)]">Require explicit confirmation or preview before batch canvas edits</div>
            </div>
            <input
              type="checkbox"
              checked={settings.canvasIntelligence.confirmMultiObjectMutations}
              onChange={(e) => handleUpdate("canvasIntelligence", { confirmMultiObjectMutations: e.target.checked })}
              className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Stage 5: Interactive Application Cards & Visual Intelligence */}
      <div className="pt-2 space-y-4 max-w-2xl">
        <div className="border-b pb-2 border-[var(--su-border)]">
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">
            Interactive App Objects & Visual Intelligence
          </h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5 tabular-nums">
              Max Active Expanded App Cards ({settings.interactiveApps.maxActiveInstances})
            </label>
            <input
              type="range"
              min="2"
              max="16"
              step="1"
              value={settings.interactiveApps.maxActiveInstances}
              onChange={(e) =>
                handleUpdate("interactiveApps", { maxActiveInstances: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[var(--su-accent)]"
            />
            <div className="text-[11px] text-[var(--su-text-muted)] mt-1 tabular-nums">
              Active on canvas: {applicationObjectManager.getActiveCount()} · Suspended: {applicationObjectManager.getSuspendedCount()}
            </div>
          </div>
          <div className="p-3 rounded-xl border border-[var(--su-border)] foundry-glass-raised space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--su-text-primary)]">Local Ollama Vision</span>
              <button
                onClick={() => {
                  setIsCheckingVision(true);
                  visualContextService
                    .checkVisionCapability()
                    .then((r) => setVisionReport(r))
                    .finally(() => setIsCheckingVision(false));
                }}
                disabled={isCheckingVision}
                className="su-btn px-2 py-0.5 text-[10px] text-[var(--su-accent)] cursor-pointer"
              >
                {isCheckingVision ? "Checking..." : "Probe Vision"}
              </button>
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              {visionReport
                ? visionReport.activeModelSupportsVision
                  ? `Ready via ${visionReport.activeModel}`
                  : visionReport.limitationMessage || "No vision model active"
                : "Checking Ollama model capabilities..."}
            </div>
            {visionReport && visionReport.availableVisionModels.length > 0 && (
              <div className="text-[10px] font-mono text-[var(--su-success)]">
                Vision models: {visionReport.availableVisionModels.join(", ")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CanvasSettingsPanel;
