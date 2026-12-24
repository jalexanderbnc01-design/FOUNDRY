import React, { useEffect, useState } from "react";
import { Play } from "lucide-react";
import {
  communicationBridge,
  BRIDGE_PROTOCOL,
  BRIDGE_VERSION,
  BridgeResponse,
} from "../../services/CommunicationBridge";
import { formatTime, renderBadge } from "./settingsUi";

// Embedded "Communication Bridge" panel — same content as the system Settings
// modal `bridge` tab. communicationBridge has no subscribe(); refresh on a
// light interval while mounted plus after each ping.
export const BridgeSettingsPanel: React.FC = () => {
  const [bridgeHistory, setBridgeHistory] = useState<BridgeResponse[]>(() => communicationBridge.getHistory());
  const [pingResult, setPingResult] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => setBridgeHistory(communicationBridge.getHistory());
    tick();
    const id = window.setInterval(tick, 2000);
    return () => window.clearInterval(id);
  }, []);

  const registeredHostOps = communicationBridge.getRegisteredOperations("foundry-host");
  const unavailableBridgeOps = communicationBridge.getUnavailableOperations();
  const recentBridgeErrors = communicationBridge.getRecentErrors();

  const handleBridgePing = async () => {
    const req = communicationBridge.createRequest({
      source: "foundry-settings",
      target: "foundry-host",
      operation: "system.ping",
      payload: {},
    });
    const res = await communicationBridge.send(req);
    setBridgeHistory(communicationBridge.getHistory());
    if (res.success) {
      setPingResult(
        `OK (${res.requestId}) · ${BRIDGE_PROTOCOL} v${BRIDGE_VERSION} at ${formatTime(res.timestamp)}`
      );
    } else {
      setPingResult(`Error: ${res.error?.message || "Ping failed"}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--su-border)] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
            Communication Bridge ({BRIDGE_PROTOCOL} v{BRIDGE_VERSION})
          </h3>
          <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
            Envelope validation, handshake status, registered operations, and correlated request history.
          </p>
        </div>
        <button
          onClick={handleBridgePing}
          className="su-btn su-btn--primary text-xs whitespace-nowrap"
        >
          <Play size={12} />
          Run system.ping
        </button>
      </div>

      {pingResult && (
        <div className="px-3 py-2 rounded-lg border border-[var(--su-success)]/30 bg-[var(--su-success-soft)] text-xs font-mono text-[var(--su-success)]">
          {pingResult}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="foundry-glass-raised p-3 rounded-xl border border-[var(--su-border)]">
          <div className="text-[11px] text-[var(--su-text-muted)]">Bridge Runtime</div>
          <div className="mt-1 font-medium text-[var(--su-text-primary)]">
            {communicationBridge.isInitialized() ? "Initialized" : "Uninitialized"} ·{" "}
            {communicationBridge.isTransportAttached()
              ? "postMessage active"
              : "Internal only"}
          </div>
        </div>
        <div className="foundry-glass-raised p-3 rounded-xl border border-[var(--su-border)]">
          <div className="text-[11px] text-[var(--su-text-muted)]">Registered Operations</div>
          <div className="mt-1 font-medium text-[var(--su-text-primary)] tabular-nums">
            {registeredHostOps.length} active · {unavailableBridgeOps.length} Stage 2 gated
          </div>
        </div>
        <div className="foundry-glass-raised p-3 rounded-xl border border-[var(--su-border)]">
          <div className="text-[11px] text-[var(--su-text-muted)]">Trusted Modules</div>
          <div className="mt-1 font-medium text-[var(--su-text-primary)] tabular-nums">
            {communicationBridge.getConnectedModules().length} connected
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="foundry-glass-raised p-3 rounded-xl border border-[var(--su-border)]">
          <div className="text-[11px] font-medium text-[var(--su-text-muted)] mb-2">
            Registered Host Operations
          </div>
          <div className="flex flex-wrap gap-1.5">
            {registeredHostOps.map((op) => (
              <span
                key={op}
                className="px-1.5 py-0.5 rounded bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] font-mono text-[10px] text-[var(--su-text-primary)]"
              >
                {op}
              </span>
            ))}
          </div>
        </div>
        <div className="foundry-glass-raised p-3 rounded-xl border border-[var(--su-border)]">
          <div className="text-[11px] font-medium text-[var(--su-text-muted)] mb-2">
            Unavailable Stage 2 Operations & Errors ({recentBridgeErrors.length})
          </div>
          <div className="space-y-1.5">
            {unavailableBridgeOps.map((u) => (
              <div key={u.operation} className="text-[11px] font-mono text-[var(--su-warning)]">
                {u.operation}: <span className="text-[var(--su-text-muted)]">{u.reason}</span>
              </div>
            ))}
            {recentBridgeErrors.slice(0, 4).map((err) => (
              <div key={err.requestId} className="text-[11px] text-[var(--su-error)] font-mono">
                {err.operation} [{err.error?.code}]: {err.error?.message}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="foundry-scroll-area foundry-glass-raised overflow-x-auto border border-[var(--su-border)] rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--su-border)] text-[11px] text-[var(--su-text-muted)]">
              <th className="py-2 px-3 font-medium">Time</th>
              <th className="py-2 px-3 font-medium">Request ID</th>
              <th className="py-2 px-3 font-medium">Operation</th>
              <th className="py-2 px-3 font-medium">Target → Source</th>
              <th className="py-2 px-3 font-medium">Result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--su-border)]">
            {bridgeHistory.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-4 px-3 text-center text-[var(--su-text-muted)]">
                  No bridge requests dispatched yet. Run system.ping to test.
                </td>
              </tr>
            ) : (
              bridgeHistory.slice(0, 20).map((item) => (
                <tr key={item.requestId} className="hover:bg-[var(--su-glass-bg-control)] transition-colors">
                  <td className="py-2 px-3 font-mono text-[11px] text-[var(--su-text-muted)] tabular-nums whitespace-nowrap">
                    {formatTime(item.timestamp)}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[var(--su-text-muted)]">
                    {item.requestId}
                  </td>
                  <td className="py-2 px-3 font-mono text-[var(--su-text-primary)]">
                    {item.operation || "—"}
                  </td>
                  <td className="py-2 px-3 font-mono text-[11px] text-[var(--su-text-muted)]">
                    {item.target} → {item.source}
                  </td>
                  <td className="py-2 px-3">
                    {item.success
                      ? renderBadge("success", "OK")
                      : renderBadge("error", item.error?.code || "Error")}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default BridgeSettingsPanel;
