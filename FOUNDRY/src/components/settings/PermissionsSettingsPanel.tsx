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
import { THEME } from "../../theme";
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
      <div className="border-b pb-3" style={{ borderColor: THEME.borders }}>
        <h3 className="text-sm font-semibold text-[#E8EAED]">
          AI Tool Policy &amp; Access Control (Stage 2)
        </h3>
        <p className="text-xs text-[#9CA3AF] mt-0.5">
          Configure AI operating modes, tool approval policy, and module bridge permissions. Destructive and external scopes remain locked Deny.
        </p>
      </div>

      {/* AI Operating Mode & Approval Policy */}
      <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-[#E8EAED]">AI Operating Mode</div>
            <div className="text-[11px] text-[#9CA3AF]">
              Chat = no tools · Review = read-only · Assist = ask before mutations · Execute = active tools
            </div>
          </div>
          <select
            value={aiMode}
            onChange={(e) => aiPermissionPolicy.setOperatingMode(e.target.value as AIOperatingMode)}
            className="bg-[#222427] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
          >
            <option value="chat">Chat (Conversational only)</option>
            <option value="assist">Assist (Read + Ask before edits)</option>
            <option value="execute">Execute (Workspace tool actions)</option>
            <option value="review">Review (Read-only inspection)</option>
          </select>
        </div>
        <label className="flex items-center justify-between pt-2 border-t border-[#35383C] cursor-pointer">
          <span className="text-xs text-[#E8EAED]">Require explicit user approval for Ask First operations</span>
          <input
            type="checkbox"
            checked={aiRequireApproval}
            onChange={(e) => aiPermissionPolicy.setRequireApproval(e.target.checked)}
            className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
          />
        </label>
      </div>

      {/* AI Tool Categories */}
      <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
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
                  <span className="text-xs font-medium text-[#E8EAED]">{label}</span>
                  <span className="text-[10px] font-mono text-[#9CA3AF]">{cat}</span>
                  {locked && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-rose-300">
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
                  className="bg-[#222427] border border-[#35383C] rounded-lg px-2.5 py-1 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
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

      <div className="border-b pb-2 pt-2 flex items-center justify-between" style={{ borderColor: THEME.borders }}>
        <div>
          <h4 className="text-xs font-semibold text-[#E8EAED]">Per-Tool Permissions &amp; Session Grants</h4>
          <p className="text-[11px] text-[#9CA3AF]">
            Review or revoke Always Allow overrides and temporary session permissions granted during AI Chat approvals.
          </p>
        </div>
        {(Object.keys(aiToolOverrides).length > 0 || aiSessionTools.length > 0) && (
          <button
            type="button"
            onClick={() => aiPermissionPolicy.revokeAllToolPermissions()}
            className="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] text-rose-300 cursor-pointer shrink-0"
          >
            Revoke All
          </button>
        )}
      </div>

      <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
        {Object.keys(aiToolOverrides).length === 0 && aiSessionTools.length === 0 ? (
          <div className="p-3 text-xs text-[#9CA3AF]">
            No custom per-tool overrides or session grants active. Low-risk local academic tools run without repeated prompts; external/account tools ask first.
          </div>
        ) : (
          <>
            {Object.entries(aiToolOverrides).map(([toolName, decision]) => (
              <div key={`ovr_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[#E8EAED] truncate">{toolName}</div>
                  <div className="text-[10px] text-[#9CA3AF]">Saved tool preference</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={decision}
                    onChange={(e) =>
                      aiPermissionPolicy.setToolDecision(toolName, e.target.value as AIPolicyDecision)
                    }
                    className="bg-[#222427] border border-[#35383C] rounded-lg px-2 py-1 text-xs text-[#E8EAED] outline-none"
                  >
                    <option value="allow">Always Allow</option>
                    <option value="ask_first">Ask First</option>
                    <option value="deny">Deny</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => aiPermissionPolicy.clearToolOverride(toolName)}
                    className="px-2 py-1 rounded bg-[#222427] hover:bg-rose-500/20 border border-[#35383C] text-[11px] text-[#9CA3AF] hover:text-rose-300 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
            ))}
            {aiSessionTools.map((toolName) => (
              <div key={`ses_${toolName}`} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[#BCE5F8] truncate">{toolName}</div>
                  <div className="text-[10px] text-[#9CA3AF]">Allowed for current session</div>
                </div>
                <button
                  type="button"
                  onClick={() => aiPermissionPolicy.revokeSessionTool(toolName)}
                  className="px-2.5 py-1 rounded bg-[#222427] hover:bg-rose-500/20 border border-[#35383C] text-[11px] text-rose-300 cursor-pointer shrink-0"
                >
                  Revoke Session
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="border-b pb-2 pt-2" style={{ borderColor: THEME.borders }}>
        <h4 className="text-xs font-semibold text-[#E8EAED]">Module Bridge Scopes</h4>
      </div>

      <div className="divide-y divide-[#35383C] border border-[#35383C] rounded-lg bg-[#17191C]">
        {rules.map((rule) => (
          <div key={rule.scope} className="flex items-center justify-between gap-4 p-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#E8EAED]">{rule.label}</span>
                <span className="text-[10px] font-mono text-[#9CA3AF]">{rule.scope}</span>
                {!rule.mutable && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#9CA3AF]">
                    <Lock size={10} /> Stage 1 Locked
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#9CA3AF] mt-0.5">{rule.description}</div>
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
                className="bg-[#222427] border border-[#35383C] rounded-lg px-2.5 py-1 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8] cursor-pointer"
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

      <div className="divide-y divide-[#35383C] border-t border-b border-[#35383C]">
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[#E8EAED]">
              Restrict External Communication
            </div>
            <div className="text-[11px] text-[#9CA3AF]">
              Block external cross-origin requests beyond verified host handshakes
            </div>
          </div>
          <input
            type="checkbox"
            checked={externalRestricted}
            onChange={(e) => permissionManager.setExternalCommRestricted(e.target.checked)}
            className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between py-3 cursor-pointer">
          <div>
            <div className="text-xs font-medium text-[#E8EAED]">Allow Guest Edits</div>
            <div className="text-[11px] text-[#9CA3AF]">
              Permit connected collaborators to edit board elements
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.permissions.allowGuestEdits}
            onChange={(e) =>
              handleUpdate("permissions", { allowGuestEdits: e.target.checked })
            }
            className="w-4 h-4 accent-[#BCE5F8] cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
};

export default PermissionsSettingsPanel;
