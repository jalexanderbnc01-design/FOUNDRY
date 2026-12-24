import React, { useEffect, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import {
  diagnosticsManager,
  ExecutionLogRecord,
  ExecutionLogStatus,
  SystemMetric,
} from "../../services/DiagnosticsManager";
import { aiExecutionMonitor } from "../../services/ai/AIExecutionMonitor";
import type { AIExecutionMetric } from "../../services/ai/types";
import { aiToolRegistry } from "../../services/ai/AIToolRegistry";
import { canvasIntelligenceService, CanvasOperationRecord } from "../../services/canvas/CanvasIntelligenceService";
import { sharedSpatialIndex } from "../../services/canvas/SpatialIndex";
import { formatTime, renderBadge } from "./settingsUi";

// Embedded "System Diagnostics & Execution Log" panel — same content as the
// system Settings modal `diagnostics` tab, with its own service subscriptions.
export const DiagnosticsSettingsPanel: React.FC = () => {
  const [metrics, setMetrics] = useState<SystemMetric[]>(() => diagnosticsManager.getMetrics());
  const [logFilter, setLogFilter] = useState<"all" | ExecutionLogStatus>("all");
  const [execLogs, setExecLogs] = useState<ExecutionLogRecord[]>(() =>
    diagnosticsManager.getExecutionLog("all")
  );
  const [aiRuns, setAiRuns] = useState<AIExecutionMetric[]>(() => aiExecutionMonitor.getRuns());
  const [aiSummary, setAiSummary] = useState(() => aiExecutionMonitor.getSummary());
  const [canvasDiag, setCanvasDiag] = useState(() => canvasIntelligenceService.getDiagnostics());
  const [canvasOps, setCanvasOps] = useState<CanvasOperationRecord[]>(() =>
    canvasIntelligenceService.getRecentOperations()
  );

  useEffect(() => {
    const refresh = () => {
      setMetrics(diagnosticsManager.getMetrics());
      setExecLogs(diagnosticsManager.getExecutionLog(logFilter));
      setAiRuns(aiExecutionMonitor.getRuns());
      setAiSummary(aiExecutionMonitor.getSummary());
      setCanvasDiag(canvasIntelligenceService.getDiagnostics());
      setCanvasOps(canvasIntelligenceService.getRecentOperations());
    };
    refresh();
    const unsubs = [
      diagnosticsManager.subscribe(refresh),
      aiExecutionMonitor.subscribe(refresh),
      canvasIntelligenceService.subscribe(refresh),
    ];
    return () => unsubs.forEach((u) => u());
  }, [logFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--su-border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
            System Diagnostics & Execution Log
          </h3>
          <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
            Live verified subsystem checks and bounded bridge/lifecycle execution trace.
          </p>
        </div>
        <button
          onClick={() => diagnosticsManager.verifyAll()}
          className="su-btn su-btn--primary text-xs whitespace-nowrap"
        >
          <RefreshCw size={12} />
          Run Verification
        </button>
      </div>

      {/* Subsystem Health Table */}
      <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto border border-[var(--su-border)] rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
              <th className="py-2 px-3 font-medium">Subsystem</th>
              <th className="py-2 px-3 font-medium">Status</th>
              <th className="py-2 px-3 font-medium">Measurement</th>
              <th className="py-2 px-3 font-medium text-right">Verified At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--su-border)]">
            {metrics.map((metric) => (
              <tr key={metric.id} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                <td className="py-2 px-3 font-medium text-[var(--su-text-primary)]">{metric.name}</td>
                <td className="py-2 px-3">{renderBadge(metric.status)}</td>
                <td className="py-2 px-3 text-[11px] text-[var(--su-text-muted)]">
                  <span className="text-[var(--su-text-primary)]">{String(metric.value)}</span>
                  {metric.message ? ` — ${metric.message}` : ""}
                </td>
                <td className="py-2 px-3 text-right font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                  {formatTime(metric.timestamp)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Stage 2 AI Execution Monitor */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">
            AI Execution Monitor ({aiToolRegistry.listTools(false).length} active tools)
          </h4>
          <div className="text-[11px] font-mono text-[var(--su-text-muted)] tabular-nums">
            Runs: {aiSummary.totalRequests} · Completed: {aiSummary.completedRequests} · Cancelled: {aiSummary.cancelledRequests} · Failed: {aiSummary.failedRequests}
            {aiSummary.avgFirstTokenLatencyMs !== null ? ` · Avg TTFT: ${aiSummary.avgFirstTokenLatencyMs}ms` : ""} · Tokens In/Out: {aiSummary.totalInputTokens}/{aiSummary.totalOutputTokens}
          </div>
        </div>
        <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto max-h-48 overflow-y-auto border border-[var(--su-border)] rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--su-bg-surface)]">
              <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
                <th className="py-1.5 px-3 font-medium">Model</th>
                <th className="py-1.5 px-3 font-medium">Status</th>
                <th className="py-1.5 px-3 font-medium">TTFT / Dur</th>
                <th className="py-1.5 px-3 font-medium">Tokens (In/Out)</th>
                <th className="py-1.5 px-3 font-medium text-right">Speed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--su-border)]">
              {aiRuns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-3 px-3 text-center text-[var(--su-text-muted)]">
                    No AI inference runs recorded yet.
                  </td>
                </tr>
              ) : (
                aiRuns.slice(0, 20).map((run) => (
                  <tr key={run.requestId} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                    <td className="py-1.5 px-3 font-mono text-[var(--su-text-primary)]">{run.model}</td>
                    <td className="py-1.5 px-3">
                      {run.cancelled
                        ? renderBadge("warning", "Cancelled")
                        : run.errorCode
                        ? renderBadge("error", run.errorCode)
                        : renderBadge("success", "OK")}
                    </td>
                    <td className="py-1.5 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums">
                      {run.firstTokenLatencyMs !== null ? `${run.firstTokenLatencyMs}ms` : "—"} / {run.durationMs}ms
                    </td>
                    <td className="py-1.5 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums">
                      {run.inputTokens}/{run.outputTokens}
                      {run.estimatedMetrics ? " (est.)" : ""}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums">
                      {run.tokensPerSec ? `${run.tokensPerSec} tok/s` : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stage 5 Canvas Intelligence & Spatial Telemetry */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">
            Stage 5 — Canvas Spatial Index & AI Operations
          </h4>
          <div className="text-[11px] font-mono text-[var(--su-text-muted)] tabular-nums">
            Objects: {canvasDiag.totalObjects} · Cells: {sharedSpatialIndex.getStats().cellCount} · Scope: {canvasDiag.effectiveScope} · Layout: {canvasDiag.performance.lastLayoutComputeMs}ms · Sync: {canvasDiag.performance.lastIndexSyncMs}ms
          </div>
        </div>
        <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto max-h-44 overflow-y-auto border border-[var(--su-border)] rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--su-bg-surface)]">
              <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
                <th className="py-1.5 px-3 font-medium">Tool</th>
                <th className="py-1.5 px-3 font-medium">Status</th>
                <th className="py-1.5 px-3 font-medium">Affected</th>
                <th className="py-1.5 px-3 font-medium">Duration</th>
                <th className="py-1.5 px-3 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--su-border)]">
              {canvasOps.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-3 px-3 text-center text-[var(--su-text-muted)]">
                    No AI canvas operations recorded yet.
                  </td>
                </tr>
              ) : (
                canvasOps.slice(0, 15).map((op) => (
                  <tr key={op.id} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                    <td className="py-1.5 px-3 font-mono text-[var(--su-text-primary)]">{op.toolName}</td>
                    <td className="py-1.5 px-3">{renderBadge(op.status === "executed" ? "success" : op.status === "failed" ? "error" : "info", op.status)}</td>
                    <td className="py-1.5 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums">{op.affectedIds.length}</td>
                    <td className="py-1.5 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums">{op.durationMs}ms</td>
                    <td className="py-1.5 px-3 text-[11px] text-[var(--su-text-muted)] max-w-xs truncate">{op.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Execution Log */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "info", label: "Information" },
                { id: "success", label: "Success" },
                { id: "warning", label: "Warning" },
                { id: "error", label: "Error" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setLogFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  logFilter === f.id
                    ? "bg-[var(--su-accent-soft)] text-[var(--su-text-primary)] border border-[var(--su-border-strong)]"
                    : "text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => diagnosticsManager.clearExecutionLog()}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control)] cursor-pointer transition-colors"
          >
            <Trash2 size={12} />
            Clear Log
          </button>
        </div>

        <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto max-h-64 overflow-y-auto border border-[var(--su-border)] rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[var(--su-bg-surface)] z-10">
              <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
                <th className="py-2 px-3 font-medium">Time</th>
                <th className="py-2 px-3 font-medium">Source → Target</th>
                <th className="py-2 px-3 font-medium">Operation</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium text-right">Duration</th>
                <th className="py-2 px-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--su-border)]">
              {execLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 px-3 text-center text-[var(--su-text-muted)]">
                    No execution log records match this filter.
                  </td>
                </tr>
              ) : (
                execLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                      {formatTime(log.timestamp)}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-[var(--su-text-muted)] whitespace-nowrap">
                      {log.source} → {log.target}
                    </td>
                    <td className="py-2 px-3 font-mono text-[var(--su-text-primary)] whitespace-nowrap">
                      {log.operation}
                    </td>
                    <td className="py-2 px-3">{renderBadge(log.status)}</td>
                    <td className="py-2 px-3 text-right font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                      {log.durationMs}ms
                    </td>
                    <td className="py-2 px-3 text-[11px] text-[var(--su-text-muted)] max-w-xs truncate">
                      {log.error ? `${log.message} (${log.error})` : log.message}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default DiagnosticsSettingsPanel;
