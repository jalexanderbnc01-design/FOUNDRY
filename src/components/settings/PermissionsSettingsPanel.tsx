import React, { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { aiPermissionPolicy } from "../../services/ai/AIPermissionPolicy";
import {
  AIOperatingMode,
  AIPolicyDecision,
  AIToolPermissionCategory,
} from "../../services/ai/types";
import {
  permissionManager,
  PermissionRule,
  PermissionState,
} from "../../services/PermissionManager";
import { renderBadge, useFoundrySettings } from "./settingsUi";

// Embedded "Tools & Permissions" panel — same content as the system Settings
// modal `permissions` tab (AI tool policy + module bridge scopes).
export const PermissionsSettingsPanel: React.FC = () => {
  const { settings, update: handleUpdate } = useFoundrySettings();
  const [aiMode, setAiMode] = useState<AIOperatingMode>(() => aiPermissionPolicy.getOperatingMode());
  const [aiRequireApproval, setAiRequireApproval] = useState<boolean>(() => aiPermissionPolicy.getRequireApproval());
  const [aiPolicy, setAiPolicy] = useState<Record<AIToolPermissionCategory, AIPolicyDecision>>(() =>
    aiPermissionPolicy.getPolicy()
  );
  const [aiToolOverrides, setAiToolOverrides] = useState<Record<string, AIPolicyDecision>>(() =>
    aiPermissionPolicy.getToolOverrides()
  );
  const [aiSessionTools, setAiSessionTools] = useState<string[]>(() =>
    aiPermissionPolicy.getSessionAllowedTools()
  );
  const [rules, setRules] = useState<PermissionRule[]>(() => permissionManager.getRules());
  const [externalRestricted, setExternalRestricted] = useState<boolean>(() =>
    permissionManager.isExternalCommRestricted()
  );

  useEffect(() => {
    const refresh = () => {
      setAiMode(aiPermissionPolicy.getOperatingMode());
      setAiRequireApproval(aiPermissionPolicy.getRequireApproval());
      setAiPolicy(aiPermissionPolicy.getPolicy());
      setAiToolOverrides(aiPermissionPolicy.getToolOverrides());
      setAiSessionTools(aiPermissionPolicy.getSessionAllowedTools());
      setRules(permissionManager.getRules());
      setExternalRestricted(permissionManager.isExternalCommRestricted());
    };
    refresh();
    const unsubs = [
      aiPermissionPolicy.subscribe(refresh),
      permissionManager.subscribe(refresh),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  return (
    <div className="space-y-5">
      <div className="border-b border-[var(--su-border)] pb-3">
        <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
          AI Tool Policy &amp; Access Control (Stage 2)
        </h3>
        <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
          Configure AI operating modes, tool approval policy, and module bridge permissions. Destructive and external scopes remain locked Deny.
        </p>
      </div>

      {/* AI Operating Mode & Approval Policy */}
      <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">AI Operating Mode</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Chat = no tools · Review = read-only · Assist = ask before mutations · Execute = active tools
            </div>
          </div>
          <select
            value={aiMode}
            onChange={(e) => aiPermissionPolicy.setOperatingMode(e.target.value as AIOperatingMode)}
            className="foundry-control foundry-glass-input px-3 py-1.5 text-xs cursor-pointer"
          >
            <option value="chat">Chat (Conversational only)</option>
            <option value="assist">Assist (Read + Ask before edits)</option>
            <option value="execute">Execute (Workspace tool actions)</option>
            <option value="review">Review (Read-only inspection)</option>
          </select>
        </div>
        <label className="flex items-center justify-between pt-2 border-t border-[var(--su-border)] cursor-pointer">
          <span className="text-xs text-[var(--su-text-primary)]">Require explicit user approval for Ask First operations</span>
          <input
            type="checkbox"
            checked={aiRequireApproval}
            onChange={(e) => aiPermissionPolicy.setRequireApproval(e.target.checked)}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
      </div>

      {/* AI Tool Categories */}
      <div className="foundry-glass-raised divide-y divide-[var(--su-border)] border border-[var(--su-border)] rounded-xl">
        {(
          [
            ["read", "Read canvas, apps, windows & active course", "read"],
            ["open_focus", "Open / focus applications and canvas objects", "open_focus"],
            ["create_modify", "Create or modify canvas notes, shapes, frames", "create_modify"],
            ["move_multiple", "Move or resize objects and windows", "move_multiple"],
            ["change_app_data", "Create or modify application study data", "change_app_data"],
            ["delete_data", "Delete workspace or study data", "delete_data"],
            ["external_share", "External sharing / network exfiltration", "external_share"],
            ["system_command", "System / shell commands", "system_command"],
          ] as Array<[AIToolPermissionCategory, string, string]>
        ).map(([cat, label]) => {
          const locked = aiPermissionPolicy.isCategoryLocked(cat);
          const decision = aiPolicy[cat];
          return (
            <div key={cat} className="flex items-center justify-between gap-4 p-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-[var(--su-text-primary)]">{label}</span>
                  <span className="text-[10px] font-mono text-[var(--su-text-muted)]">{cat}</span>
                  {locked && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-[var(--su-error)]">
                      <Lock size={10} /> Locked Deny
                    </span>
                  )}
                </div>
              </div>
              {locked ? (
                renderBadge("error", "Deny")
              ) : (
                <select
                  value={decision}
                  onChange={(e) =>
                    aiPermissionPolicy.setCategoryDecision(cat, e.target.value as AIPolicyDecision)
                  }
                  className="foundry-control foundry-glass-input px-2.5 py-1 text-xs cursor-pointer"
                >
                  <option value="allow">Allow</option>
                  <option value="ask_first">Ask First</option>
                  <option value="deny">Deny</option>
                </select>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-b border-[var(--su-border)] pb-2 pt-2 flex items-center justify-between">
        <div>
          <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">Per-Tool Permissions &amp; Session Grants</h4>
          <p className="text-[11px] text-[var(--su-text-muted)]">
            Review or revoke Always Allow overrides and temporary session permissions granted during AI Chat approvals.
          </p>
        </div>
        {(Object.keys(aiToolOverrides).length > 0 || aiSessionTools.length > 0) && (
          <button
            type="button"
            onClick={() => aiPermissionPolicy.revokeAllToolPermissions()}
            className="su-btn su-btn--danger text-[11px] shrink-0"
          >
            Revoke All
          </button>
        )}
      </div>

      <div className="foundry-glass-raised divide-y divide-[var(--su-border)] border border-[var(--su-border)] rounded-xl">
        {Object.keys(aiToolOverrides).length === 0 && aiSessionTools.length === 0 ? (
          <div className="p-3 text-xs text-[var(--su-text-muted)]">
            No custom per-tool overrides or session grants active. Low-risk local academic tools run without repeated prompts; external/account tools ask first.
          </div>
        ) : (
          <>
            {Object.entries(aiToolOverrides).map(([toolName, decision]) => (
              <div key={`ovr_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[var(--su-text-primary)] truncate">{toolName}</div>
                  <div className="text-[10px] text-[var(--su-text-muted)]">Saved tool preference</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={decision}
                    onChange={(e) =>
                      aiPermissionPolicy.setToolDecision(toolName, e.target.value as AIPolicyDecision)
                    }
                    className="foundry-control foundry-glass-input px-2 py-1 text-xs"
                  >
                    <option value="allow">Always Allow</option>
                    <option value="ask_first">Ask First</option>
                    <option value="deny">Deny</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => aiPermissionPolicy.clearToolOverride(toolName)}
                    className="px-2 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-error-soft)] border border-[var(--su-border)] text-[11px] text-[var(--su-text-secondary)] hover:text-[var(--su-error)] cursor-pointer transition-colors"
                  >
                    Reset
                  </button>
                </div>
              </div>
            ))}
            {aiSessionTools.map((toolName) => (
              <div key={`ses_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[var(--su-accent)] truncate">{toolName}</div>
                  <div className="text-[10px] text-[var(--su-text-muted)]">Allowed for current session</div>
                </div>
                <button
                  type="button"
                  onClick={() => aiPermissionPolicy.revokeSessionTool(toolName)}
                  className="px-2.5 py-1 rounded-md bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-error-soft)] border border-[var(--su-border)] text-[11px] text-[var(--su-error)] cursor-pointer shrink-0 transition-colors"
                >
                  Revoke Session
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="border-b border-[var(--su-border)] pb-2 pt-2">
        <h4 className="text-xs font-semibold text-[var(--su-text-primary)]">Module Bridge Scopes</h4>
      </div>

      <div className="foundry-glass-raised divide-y divide-[var(--su-border)] border border-[var(--su-border)] rounded-xl">
        {rules.map((rule) => (
          <div key={rule.scope} className="flex items-center justify-between gap-4 p-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[var(--su-text-primary)]">{rule.label}</span>
                <span className="text-[10px] font-mono text-[var(--su-text-muted)]">{rule.scope}</span>
                {!rule.mutable && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[var(--su-text-muted)]">
                    <Lock size={10} /> Stage 1 Locked
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[var(--su-text-muted)] mt-0.5">{rule.description}</div>
            </div>
            {rule.mutable ? (
              <select
                value={rule.state}
                onChange={(e) =>
                  permissionManager.setRuleState(
                    rule.scope,
                    e.target.value as PermissionState
                  )
                }
                className="foundry-control foundry-glass-input px-2.5 py-1 text-xs cursor-pointer"
              >
                <option value="allow">Allow</option>
                <option value="ask_first">Ask First</option>
                <option value="deny">Deny</option>
              </select>
            ) : (
              renderBadge(
                rule.state === "unavailable" ? "requires_configuration" : "error",
                rule.state === "unavailable" ? "Unavailable (Stage 2)" : "Denied"
              )
            )}
          </div>
        ))}
      </div>

      <div className="divide-y divide-[var(--su-border)] border-t border-b border-[var(--su-border)]">
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">
              Restrict External Communication
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Block external cross-origin requests beyond verified host handshakes
            </div>
          </div>
          <input
            type="checkbox"
            checked={externalRestricted}
            onChange={(e) => permissionManager.setExternalCommRestricted(e.target.checked)}
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[var(--su-text-primary)]">Allow Guest Edits</div>
            <div className="text-[11px] text-[var(--su-text-muted)]">
              Permit connected collaborators to edit board elements
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.permissions.allowGuestEdits}
            onChange={(e) =>
              handleUpdate("permissions", { allowGuestEdits: e.target.checked })
            }
            className="w-4 h-4 accent-[var(--su-accent)] cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};

export default PermissionsSettingsPanel;
