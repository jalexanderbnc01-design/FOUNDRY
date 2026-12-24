import React, { useState, useEffect } from "react";
import { ShieldAlert, Check, X, ChevronDown, ChevronUp, Lock, Terminal, Sparkles } from "lucide-react";
import { aiPermissionPolicy } from "../services/ai/AIPermissionPolicy";
import { PendingApproval, AIToolPermissionCategory } from "../services/ai/types";

interface AIApprovalModalProps {
  isDarkMode?: boolean;
}

type ApprovalPreference = "once" | "session" | "always";

export const AIApprovalModal: React.FC<AIApprovalModalProps> = ({ isDarkMode = false }) => {
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<Record<string, ApprovalPreference>>({});

  useEffect(() => {
    const update = () => {
      setPendingApprovals(aiPermissionPolicy.getPendingApprovals());
    };
    update();

    const unsubPolicy = aiPermissionPolicy.subscribe(update);
    return () => {
      unsubPolicy();
    };
  }, []);

  if (pendingApprovals.length === 0) {
    return null;
  }

  const currentApproval = pendingApprovals[0];
  const isExpanded = expandedId === currentApproval.approvalId;
  const pref = preferences[currentApproval.approvalId] || "once";

  const handleApprove = () => {
    if (pref === "always") {
      aiPermissionPolicy.setToolDecision(currentApproval.toolName, "allow");
    } else if (pref === "session") {
      aiPermissionPolicy.allowToolForSession(currentApproval.toolName);
    }
    aiPermissionPolicy.resolveApproval(currentApproval.approvalId, true);
  };

  const handleReject = () => {
    aiPermissionPolicy.resolveApproval(currentApproval.approvalId, false);
  };

  return (
    <div className="sg-scrim z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div
        className="foundry-glass-modal w-full max-w-lg rounded-2xl border overflow-hidden flex flex-col"
        style={{ color: "var(--su-text-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="foundry-panel-header px-6 py-4 border-b flex items-center justify-between rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-3">
            <div
              className="p-2.5 rounded-xl border"
              style={{
                background: "var(--su-warning-soft)",
                color: "var(--su-warning)",
                borderColor: "var(--su-border)",
              }}
            >
              <ShieldAlert size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                AI Tool Execution Approval Required
                <span
                  className="text-[10px] font-mono px-2 py-0.5 rounded-md border"
                  style={{
                    background: "var(--su-warning-soft)",
                    color: "var(--su-warning)",
                    borderColor: "var(--su-border)",
                  }}
                >
                  {currentApproval.category}
                </span>
              </h3>
              <p className="text-xs font-mono mt-0.5" style={{ color: "var(--su-text-secondary)" }}>
                Tool: {currentApproval.toolName}
              </p>
            </div>
          </div>
          <button
            onClick={handleReject}
            className="sg-icon-button"
            aria-label="Reject AI tool execution"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div
            className="p-3.5 rounded-xl border"
            style={{
              background: "var(--su-glass-bg-control)",
              borderColor: "var(--su-border)",
            }}
          >
            <p className="text-xs font-semibold mb-1" style={{ color: "var(--su-text-primary)" }}>
              Proposed Operation Purpose &amp; Required Permission
            </p>
            <p className="text-xs leading-relaxed" style={{ color: "var(--su-text-secondary)" }}>
              {currentApproval.summary || `Execute tool "${currentApproval.toolName}" with verified parameters.`}
            </p>
          </div>

          {/* Parameters Inspector */}
          <div>
            <button
              onClick={() => setExpandedId(isExpanded ? null : currentApproval.approvalId)}
              className="su-btn w-full justify-between px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-2">
                <Terminal size={14} style={{ color: "var(--su-accent)" }} />
                <span>Inspect Tool Arguments & Payload</span>
              </span>
              {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {isExpanded && (
              <div
                className="mt-2 p-3 rounded-lg font-mono text-[11px] overflow-x-auto max-h-48 border"
                style={{
                  background: "var(--su-bg-canvas)",
                  color: "var(--su-text-primary)",
                  borderColor: "var(--su-border)",
                }}
              >
                <pre>{JSON.stringify(currentApproval.validatedArgs, null, 2)}</pre>
              </div>
            )}
          </div>

          {/* Permission Preference */}
          <div>
            <label
              className="text-xs font-bold uppercase tracking-wider block mb-2"
              style={{ color: "var(--su-text-secondary)" }}
            >
              Approval Permission Rule
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "once" })}
                className="px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer"
                style={
                  pref === "once"
                    ? {
                        borderColor: "var(--su-warning)",
                        background: "var(--su-warning-soft)",
                        color: "var(--su-warning)",
                        fontWeight: 700,
                      }
                    : {
                        borderColor: "var(--su-border)",
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                      }
                }
              >
                Approve Once
              </button>
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "session" })}
                className="px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer"
                style={
                  pref === "session"
                    ? {
                        borderColor: "var(--su-accent)",
                        background: "var(--su-accent-soft)",
                        color: "var(--su-accent)",
                        fontWeight: 700,
                      }
                    : {
                        borderColor: "var(--su-border)",
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                      }
                }
              >
                Allow for Session
              </button>
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "always" })}
                className="px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer"
                style={
                  pref === "always"
                    ? {
                        borderColor: "var(--su-success)",
                        background: "var(--su-success-soft)",
                        color: "var(--su-success)",
                        fontWeight: 700,
                      }
                    : {
                        borderColor: "var(--su-border)",
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                      }
                }
              >
                Always Allow
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-6 py-4 border-t flex items-center justify-between"
          style={{ borderColor: "var(--su-border)", background: "var(--su-glass-sheen)" }}
        >
          <button
            type="button"
            onClick={handleReject}
            className="su-btn text-xs px-4"
          >
            <X size={15} />
            <span>Reject</span>
          </button>

          <button
            type="button"
            onClick={handleApprove}
            className="su-btn su-btn--primary text-xs px-5"
          >
            <Check size={16} />
            <span>Approve & Execute</span>
          </button>
        </div>
      </div>
    </div>
  );
};
