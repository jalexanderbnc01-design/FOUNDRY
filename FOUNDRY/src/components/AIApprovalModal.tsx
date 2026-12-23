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
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${
          isDarkMode
            ? "bg-slate-900 border-slate-700 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between ${
            isDarkMode ? "border-slate-800 bg-slate-950/80" : "border-slate-100 bg-amber-50/50"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-500 border border-amber-500/30">
              <ShieldAlert size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                AI Tool Execution Approval Required
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20">
                  {currentApproval.category}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                Tool: {currentApproval.toolName}
              </p>
            </div>
          </div>
          <button
            onClick={handleReject}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Proposed Operation Purpose &amp; Required Permission
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {currentApproval.summary || `Execute tool "${currentApproval.toolName}" with verified parameters.`}
            </p>
          </div>

          {/* Parameters Inspector */}
          <div>
            <button
              onClick={() => setExpandedId(isExpanded ? null : currentApproval.approvalId)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-750 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Terminal size={14} className="text-blue-500" />
                <span>Inspect Tool Arguments & Payload</span>
              </span>
              {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {isExpanded && (
              <div className="mt-2 p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-48 border border-slate-800">
                <pre>{JSON.stringify(currentApproval.validatedArgs, null, 2)}</pre>
              </div>
            )}
          </div>

          {/* Permission Preference */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-2">
              Approval Permission Rule
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "once" })}
                className={`px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer ${
                  pref === "once"
                    ? "border-amber-500 bg-amber-500/10 text-amber-500 font-bold"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400"
                }`}
              >
                Approve Once
              </button>
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "session" })}
                className={`px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer ${
                  pref === "session"
                    ? "border-blue-500 bg-blue-500/10 text-blue-500 font-bold"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400"
                }`}
              >
                Allow for Session
              </button>
              <button
                type="button"
                onClick={() => setPreferences({ ...preferences, [currentApproval.approvalId]: "always" })}
                className={`px-3 py-2 rounded-xl border text-xs font-medium text-center transition-all cursor-pointer ${
                  pref === "always"
                    ? "border-emerald-500 bg-emerald-500/10 text-emerald-500 font-bold"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400"
                }`}
              >
                Always Allow
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`px-6 py-4 border-t flex items-center justify-between ${
            isDarkMode ? "border-slate-800 bg-slate-950/80" : "border-slate-100 bg-slate-50/80"
          }`}
        >
          <button
            type="button"
            onClick={handleReject}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <X size={15} />
            <span>Reject</span>
          </button>

          <button
            type="button"
            onClick={handleApprove}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold transition-all cursor-pointer shadow-md flex items-center gap-1.5"
          >
            <Check size={16} />
            <span>Approve & Execute</span>
          </button>
        </div>
      </div>
    </div>
  );
};
