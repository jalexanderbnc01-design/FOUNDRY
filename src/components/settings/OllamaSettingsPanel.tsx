import React, { useEffect, useState } from "react";
import { Zap, RefreshCw, AlertCircle } from "lucide-react";
import { aiProviderManager } from "../../services/ai/AIProviderManager";
import {
  OllamaModel,
  OllamaRunningModel,
  OllamaSettings,
  ProviderStatus,
} from "../../services/ai/types";
import { renderBadge } from "./settingsUi";

// Embedded "Ollama & AI Engine" panel — the same live panel that the system
// Settings modal shows on its `ollama` tab, mounted inside the Education
// Settings `ai` page by EducationSettingsHost. State comes straight from
// aiProviderManager; no credentials are stored here.
export const OllamaSettingsPanel: React.FC = () => {
  const [ollamaSettings, setOllamaSettings] = useState<OllamaSettings>(() => aiProviderManager.getSettings());
  const [ollamaStatus, setOllamaStatus] = useState<ProviderStatus>(() => aiProviderManager.getStatus());
  const [ollamaModels, setOllamaModels] = useState<OllamaModel[]>(() => aiProviderManager.getModels());
  const [runningModels, setRunningModels] = useState<OllamaRunningModel[]>(() => aiProviderManager.getRunningModels());
  const [isTestingOllama, setIsTestingOllama] = useState(false);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [testGenPrompt, setTestGenPrompt] = useState("Reply with OK if you are operational.");
  const [testGenResult, setTestGenResult] = useState<{ ok: boolean; text: string; latencyMs?: number } | null>(null);
  const [isTestingGen, setIsTestingGen] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    const refresh = () => {
      setOllamaSettings(aiProviderManager.getSettings());
      setOllamaStatus(aiProviderManager.getStatus());
      setOllamaModels(aiProviderManager.getModels());
      setRunningModels(aiProviderManager.getRunningModels());
    };
    refresh();
    return aiProviderManager.subscribe(refresh);
  }, []);

  const showFeedback = (text: string, isError = false) => {
    setActionFeedback({ text, isError });
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  };

  const handleOllamaUpdate = async (patch: Partial<OllamaSettings>) => {
    await aiProviderManager.updateSettings(patch);
  };

  const handleTestOllamaConnection = async () => {
    setIsTestingOllama(true);
    try {
      const { probe } = await aiProviderManager.testAndDiscover();
      if (probe.connected) {
        showFeedback(`Connected to Ollama v${probe.version || "?"} (${probe.latencyMs}ms)`);
      } else {
        showFeedback(probe.error || "Ollama connection failed", true);
      }
    } finally {
      setIsTestingOllama(false);
    }
  };

  const handleRefreshOllamaModels = async () => {
    setIsRefreshingModels(true);
    try {
      const models = await aiProviderManager.refreshModels();
      showFeedback(`Discovered ${models.length} installed Ollama model${models.length === 1 ? "" : "s"}`);
    } catch (err: any) {
      showFeedback(err?.message || "Failed to refresh Ollama models", true);
    } finally {
      setIsRefreshingModels(false);
    }
  };

  const handleTestGenerate = async () => {
    setIsTestingGen(true);
    setTestGenResult(null);
    try {
      const res = await aiProviderManager.testGenerate(testGenPrompt);
      setTestGenResult({ ok: true, text: res.response || "(empty response)", latencyMs: res.latencyMs });
    } catch (err: any) {
      setTestGenResult({ ok: false, text: err?.message || "Generation failed" });
    } finally {
      setIsTestingGen(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--su-border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
            Ollama &amp; Local AI Engine (Stage 2)
          </h3>
          <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
            Configure local Ollama connectivity, model discovery, and inference parameters. No silent cloud fallback.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {actionFeedback && (
            <span
              className={`text-[11px] px-2 py-0.5 rounded-md border ${
                actionFeedback.isError
                  ? "text-[var(--su-error)] bg-[var(--su-error-soft)] border-[var(--su-error)]/30"
                  : "text-[var(--su-accent)] bg-[var(--su-accent-soft)] border-[var(--su-accent)]/30"
              }`}
            >
              {actionFeedback.text}
            </span>
          )}
          <button
            onClick={handleTestOllamaConnection}
            disabled={isTestingOllama}
            className="su-btn su-btn--primary text-xs whitespace-nowrap"
          >
            <Zap size={12} />
            {isTestingOllama ? "Testing..." : "Test Connection"}
          </button>
          <button
            onClick={handleRefreshOllamaModels}
            disabled={isRefreshingModels}
            className="su-btn text-xs whitespace-nowrap"
          >
            <RefreshCw size={12} className={isRefreshingModels ? "animate-spin" : ""} />
            Refresh Models
          </button>
        </div>
      </div>

      {/* Live Connection Banner */}
      <div
        className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
          ollamaStatus.connected
            ? "border-[var(--su-success)]/30 bg-[var(--su-success-soft)]"
            : "foundry-glass-raised border-[var(--su-border)]"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                ollamaStatus.connected
                  ? "bg-[var(--su-success)]"
                  : ollamaStatus.lastCheckedAt
                  ? "bg-[var(--su-error)]"
                  : "bg-[var(--su-text-muted)]"
              }`}
            />
            <span className="font-medium text-[var(--su-text-primary)]">
              {ollamaStatus.connected
                ? `Connected to Ollama v${ollamaStatus.version || "unknown"}`
                : ollamaStatus.lastCheckedAt
                ? "Ollama Disconnected"
                : "Ollama Not Verified"}
            </span>
            {ollamaStatus.latencyMs !== null && ollamaStatus.connected && (
              <span className="font-mono text-[11px] text-[var(--su-success)] tabular-nums">
                {ollamaStatus.latencyMs}ms
              </span>
            )}
          </div>
          {renderBadge(
            ollamaStatus.connected ? "healthy" : ollamaStatus.lastCheckedAt ? "error" : "unverified",
            ollamaStatus.connected ? "Connected" : ollamaStatus.lastCheckedAt ? "Offline" : "Unverified"
          )}
        </div>
        {ollamaStatus.error && (
          <div className="text-[11px] text-[var(--su-error)]">{ollamaStatus.error}</div>
        )}
        {ollamaStatus.guidance && (
          <div className="text-[11px] text-[var(--su-text-muted)] leading-relaxed">
            {ollamaStatus.guidance}
          </div>
        )}
        {ollamaStatus.isHostedOrigin && (
          <div className="mt-1 p-2 rounded-lg bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] text-[11px] text-[var(--su-accent)] flex items-start gap-2">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span>
              Running from a remote browser origin ({typeof window !== "undefined" ? window.location.origin : ""}). Use <b>Direct Browser / Local Bridge</b> mode with{" "}
              <code className="px-1 py-0.5 rounded bg-[var(--su-bg-canvas)]">OLLAMA_ORIGINS="{typeof window !== "undefined" ? window.location.origin : "*"}" ollama serve</code> or an HTTPS local tunnel.
            </span>
          </div>
        )}
      </div>

      {/* Connection Config */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Connection Mode
          </label>
          <select
            value={ollamaSettings.connectionMode}
            onChange={(e) =>
              handleOllamaUpdate({ connectionMode: e.target.value as "backend" | "direct" })
            }
            className="foundry-control foundry-glass-input w-full px-3 py-2 text-xs"
          >
            <option value="backend">Local Foundry Backend Proxy (/api/ai → Ollama)</option>
            <option value="direct">Direct Browser / Local AI Bridge (CORS)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Ollama Endpoint URL
          </label>
          <input
            type="text"
            value={ollamaSettings.baseUrl}
            onChange={(e) => handleOllamaUpdate({ baseUrl: e.target.value })}
            placeholder="http://127.0.0.1:11434"
            className="foundry-control foundry-glass-input w-full px-3 py-2 text-xs font-mono"
          />
        </div>
      </div>

      {/* Model Selection & Capabilities */}
      <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">
              Active Ollama Model ({ollamaModels.length} discovered)
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Discovered live via <code className="font-mono">/api/tags</code>. Never hardcoded.
            </div>
          </div>
          <select
            value={ollamaSettings.selectedModel || ""}
            onChange={(e) => aiProviderManager.selectModel(e.target.value || null)}
            className="foundry-control foundry-glass-input min-w-56 px-3 py-1.5 text-xs"
          >
            {ollamaModels.length === 0 ? (
              <option value="">No installed models detected</option>
            ) : (
              ollamaModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                  {m.details?.parameter_size ? ` (${m.details.parameter_size})` : ""}
                </option>
              ))
            )}
          </select>
        </div>

        {ollamaSettings.selectedModel && (() => {
          const activeInfo = ollamaModels.find((m) => m.name === ollamaSettings.selectedModel);
          if (!activeInfo) return null;
          return (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              <span className="px-2 py-0.5 rounded-md bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] text-[var(--su-text-muted)]">
                Tools:{" "}
                <b className={activeInfo.supportsTools ? "text-[var(--su-success)]" : "text-[var(--su-warning)]"}>
                  {activeInfo.supportsTools === undefined
                    ? "Inspecting..."
                    : activeInfo.supportsTools
                    ? "Supported"
                    : "Text-only"}
                </b>
              </span>
              {activeInfo.contextLength && (
                <span className="px-2 py-0.5 rounded-md bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] text-[var(--su-text-muted)] tabular-nums">
                  Model Max Ctx: <b className="text-[var(--su-text-primary)]">{activeInfo.contextLength}</b>
                </span>
              )}
              {activeInfo.details?.quantization_level && (
                <span className="px-2 py-0.5 rounded-md bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] text-[var(--su-text-muted)]">
                  Quant: <b className="text-[var(--su-text-primary)]">{activeInfo.details.quantization_level}</b>
                </span>
              )}
            </div>
          );
        })()}

        {runningModels.length > 0 && (
          <div className="pt-2 border-t border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
            Loaded in memory (`/api/ps`):{" "}
            <span className="font-mono text-[var(--su-success)]">
              {runningModels.map((r) => r.name).join(", ")}
            </span>
          </div>
        )}
      </div>

      {/* Inference Parameters */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1 tabular-nums">
            Temperature ({ollamaSettings.temperature.toFixed(2)})
          </label>
          <input
            type="number"
            min={0}
            max={2}
            step={0.05}
            value={ollamaSettings.temperature}
            onChange={(e) =>
              handleOllamaUpdate({ temperature: Math.max(0, Math.min(2, parseFloat(e.target.value) || 0)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            Context Window (num_ctx)
          </label>
          <input
            type="number"
            min={512}
            max={131072}
            step={512}
            value={ollamaSettings.numCtx}
            onChange={(e) =>
              handleOllamaUpdate({ numCtx: Math.max(512, parseInt(e.target.value || "4096", 10)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            Max Output (num_predict)
          </label>
          <input
            type="number"
            min={64}
            max={16384}
            step={64}
            value={ollamaSettings.numPredict}
            onChange={(e) =>
              handleOllamaUpdate({ numPredict: Math.max(64, parseInt(e.target.value || "1024", 10)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            Keep Alive
          </label>
          <input
            type="text"
            value={ollamaSettings.keepAlive}
            onChange={(e) => handleOllamaUpdate({ keepAlive: e.target.value })}
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            top_p
          </label>
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={ollamaSettings.topP}
            onChange={(e) =>
              handleOllamaUpdate({ topP: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0.9)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            top_k
          </label>
          <input
            type="number"
            min={1}
            max={200}
            value={ollamaSettings.topK}
            onChange={(e) =>
              handleOllamaUpdate({ topK: Math.max(1, parseInt(e.target.value || "40", 10)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            repeat_penalty
          </label>
          <input
            type="number"
            min={0.5}
            max={2.0}
            step={0.05}
            value={ollamaSettings.repeatPenalty}
            onChange={(e) =>
              handleOllamaUpdate({
                repeatPenalty: Math.max(0.5, Math.min(2, parseFloat(e.target.value) || 1.1)),
              })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[var(--su-text-secondary)] mb-1">
            Timeout (ms)
          </label>
          <input
            type="number"
            min={3000}
            max={300000}
            step={1000}
            value={ollamaSettings.timeoutMs}
            onChange={(e) =>
              handleOllamaUpdate({ timeoutMs: Math.max(3000, parseInt(e.target.value || "60000", 10)) })
            }
            className="foundry-control foundry-glass-input w-full px-2.5 py-1.5 text-xs font-mono tabular-nums"
          />
        </div>
      </div>

      {/* Toggles */}
      <div className="divide-y divide-[var(--su-border)] border-t border-b border-[var(--su-border)]">
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Enable Ollama AI Engine</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">Allow Foundry AI Chat to send prompts to Ollama</div>
          </div>
          <input
            type="checkbox"
            checked={ollamaSettings.enabled}
            onChange={(e) => handleOllamaUpdate({ enabled: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Stream Responses</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">Stream tokens incrementally over NDJSON</div>
          </div>
          <input
            type="checkbox"
            checked={ollamaSettings.streaming}
            onChange={(e) => handleOllamaUpdate({ streaming: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-2.5 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Auto-Discover Models on Startup</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">Probe Ollama and refresh installed model list when Foundry loads</div>
          </div>
          <input
            type="checkbox"
            checked={ollamaSettings.autoDiscoverOnStartup}
            onChange={(e) => handleOllamaUpdate({ autoDiscoverOnStartup: e.target.checked })}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
      </div>

      {/* Test Generation */}
      <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] space-y-2.5">
        <div className="text-xs font-medium text-[var(--su-text-primary)]">Test Live Generation</div>
        <div className="flex gap-2">
          <input
            type="text"
            value={testGenPrompt}
            onChange={(e) => setTestGenPrompt(e.target.value)}
            className="foundry-control foundry-glass-input flex-1 px-3 py-1.5 text-xs"
          />
          <button
            onClick={handleTestGenerate}
            disabled={isTestingGen}
            className="su-btn text-xs whitespace-nowrap"
          >
            {isTestingGen ? "Running..." : "Test Generation"}
          </button>
        </div>
        {testGenResult && (
          <div
            className={`p-2.5 rounded-lg border text-xs font-mono whitespace-pre-wrap ${
              testGenResult.ok
                ? "border-[var(--su-success)]/30 bg-[var(--su-success-soft)] text-[var(--su-success)]"
                : "border-[var(--su-error)]/30 bg-[var(--su-error-soft)] text-[var(--su-error)]"
            }`}
          >
            {testGenResult.ok && testGenResult.latencyMs !== undefined
              ? `[${testGenResult.latencyMs}ms] ${testGenResult.text}`
              : testGenResult.text}
          </div>
        )}
      </div>
    </div>
  );
};

export default OllamaSettingsPanel;
