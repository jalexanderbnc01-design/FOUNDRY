import React, { useCallback, useEffect, useState } from "react";
import {
  Save,
  History,
  ShieldCheck,
  Eye,
  RotateCcw,
  Copy,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
} from "lucide-react";
import type { BoardElement } from "../types";
import { settingsManager, type FoundrySettings } from "../services/SettingsManager";
import { saveStateManager, type SaveStatus } from "../services/SaveStateManager";

interface SaveRecoveryPanelProps {
  boardId: string;
  elements: BoardElement[];
  saveStatus: SaveStatus;
  lastSavedAt?: number | null;
  saveErrors?: number;
  lastSaveError?: string | null;
  pendingSaveCount?: number;
  boardRevision?: number;
  connectionStatus?: "connected" | "connecting" | "offline";
  onSaveNow: () => Promise<any>;
  onBoardChanged: () => void;
  onOpenBoard?: (boardId: string) => void;
  initialView?: "settings" | "history" | "recovery";
  onRecoveryStateChange?: (active: boolean) => void;
}

const statusColor = (status: SaveStatus) => {
  if (status === "saved") return "#39E58C";
  if (status === "failed" || status === "conflict") return "#F87171";
  if (status === "offline") return "#9CA3AF";
  return "#FBBF24";
};

const formatTime = (value?: number | null) => value ? new Date(value).toLocaleString() : "—";

export const SaveRecoveryPanel: React.FC<SaveRecoveryPanelProps> = ({
  boardId,
  elements,
  saveStatus,
  lastSavedAt,
  saveErrors = 0,
  lastSaveError,
  pendingSaveCount = 0,
  boardRevision = 0,
  connectionStatus = "connected",
  onSaveNow,
  onBoardChanged,
  onOpenBoard,
  initialView = "settings",
  onRecoveryStateChange,
}) => {
  const [settings, setSettings] = useState<FoundrySettings>(() => settingsManager.getSettings());
  const [view, setView] = useState<"settings" | "history" | "recovery">(initialView);
  const [checkpoints, setCheckpoints] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [checkpointName, setCheckpointName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => settingsManager.subscribe(setSettings), []);

  const load = useCallback(async () => {
    const [checkpointResult, draftResult, diagnosticResult] = await Promise.allSettled([
      saveStateManager.listCheckpoints(boardId),
      saveStateManager.listRecoveryDrafts(boardId),
      saveStateManager.getDiagnostics(boardId),
    ]);
    if (checkpointResult.status === "fulfilled") setCheckpoints(checkpointResult.value);
    if (draftResult.status === "fulfilled") setDrafts(draftResult.value.filter((draft) => draft.status === "pending"));
    if (diagnosticResult.status === "fulfilled") setDiagnostics(diagnosticResult.value);
  }, [boardId]);

  useEffect(() => { void load(); }, [load]);

  const updatePreferences = (values: Partial<FoundrySettings["saveRecovery"]>) => {
    settingsManager.updateCategory("saveRecovery", values);
    setSettings(settingsManager.getSettings());
  };

  const run = async (action: () => Promise<any>, success: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await action();
      setFeedback({ text: success, error: false });
      await load();
      return result;
    } catch (error: any) {
      setFeedback({ text: error?.message || String(error), error: true });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const runRecovery = async (action: () => Promise<any>, success: string) => {
    onRecoveryStateChange?.(true);
    try {
      return await run(action, success);
    } finally {
      onRecoveryStateChange?.(false);
    }
  };

  const preferenceToggle = (key: keyof FoundrySettings["saveRecovery"], label: string) => (
    <label className="flex items-center justify-between gap-3 text-xs text-[#E8EAED] cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(settings.saveRecovery[key])}
        onChange={(event) => updatePreferences({ [key]: event.target.checked } as Partial<FoundrySettings["saveRecovery"]>)}
        className="accent-[#BCE5F8]"
      />
    </label>
  );

  const renderSettings = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {preferenceToggle("autosave", "Autosave")}
        {preferenceToggle("saveAfterInteractions", "Save after interactions")}
        {preferenceToggle("saveBeforeBoardSwitch", "Save before board switch")}
        {preferenceToggle("restoreLastSession", "Restore last session")}
        {preferenceToggle("recoveryDrafts", "Recovery drafts")}
        {preferenceToggle("automaticCheckpoints", "Automatic checkpoints")}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-[11px] text-[#9CA3AF]">
          Save interval
          <select
            value={settings.saveRecovery.saveIntervalSeconds}
            onChange={(event) => updatePreferences({ saveIntervalSeconds: Number(event.target.value) })}
            className="foundry-control mt-1 w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2 py-1.5 text-xs text-[#E8EAED]"
          >
            {[5, 10, 30, 60].map((value) => <option key={value} value={value}>{value}s</option>)}
          </select>
        </label>
        <label className="text-[11px] text-[#9CA3AF]">
          Checkpoint interval
          <select
            value={settings.saveRecovery.checkpointIntervalMinutes}
            onChange={(event) => updatePreferences({ checkpointIntervalMinutes: Number(event.target.value) })}
            className="foundry-control mt-1 w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2 py-1.5 text-xs text-[#E8EAED]"
          >
            {[5, 15, 30, 60].map((value) => <option key={value} value={value}>{value}m</option>)}
          </select>
        </label>
        <label className="text-[11px] text-[#9CA3AF]">
          Checkpoint retention
          <select
            value={settings.saveRecovery.checkpointRetention}
            onChange={(event) => updatePreferences({ checkpointRetention: Number(event.target.value) })}
            className="foundry-control mt-1 w-full bg-[#17191C] border border-[#35383C] rounded-lg px-2 py-1.5 text-xs text-[#E8EAED]"
          >
            {[10, 20, 50, 100].map((value) => <option key={value} value={value}>{value} versions</option>)}
          </select>
        </label>
      </div>

      <div className="rounded-lg border border-[#35383C] bg-[#17191C] p-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        <div><div className="font-mono text-[#E8EAED]">{diagnostics?.revision ?? boardRevision}</div><div className="text-[10px] text-[#9CA3AF] uppercase">Board revision</div></div>
        <div><div className="font-mono text-[#E8EAED]">{diagnostics?.pendingOperations ?? pendingSaveCount}</div><div className="text-[10px] text-[#9CA3AF] uppercase">Pending operations</div></div>
        <div><div className="font-mono text-[#E8EAED]">{diagnostics?.failedOperations ?? saveErrors}</div><div className="text-[10px] text-[#9CA3AF] uppercase">Failed operations</div></div>
        <div><div className="font-mono text-[#E8EAED]">{drafts.length}</div><div className="text-[10px] text-[#9CA3AF] uppercase">Recovery drafts</div></div>
        <div className="col-span-2 md:col-span-4 text-[11px] text-[#9CA3AF]">
          Last confirmed save: <span className="text-[#E8EAED]">{formatTime(lastSavedAt || diagnostics?.lastSavedAt)}</span>
          {lastSaveError || diagnostics?.lastSaveError ? <span className="text-[#F87171] ml-2">{lastSaveError || diagnostics?.lastSaveError}</span> : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void run(onSaveNow, "Save confirmed")} className="foundry-control px-3 py-1.5 rounded-lg text-xs bg-[#BCE5F8] text-[#0B0D0F] disabled:opacity-40 cursor-pointer">
          <Save size={13} className="inline mr-1.5" />Save Now
        </button>
        <button disabled={busy} onClick={() => void run(() => saveStateManager.createCheckpoint(boardId, checkpointName, "manual", settings.saveRecovery.checkpointRetention), "Checkpoint created")} className="foundry-control px-3 py-1.5 rounded-lg text-xs bg-[#292C30] text-[#E8EAED] border border-[#35383C] disabled:opacity-40 cursor-pointer">
          Create Checkpoint
        </button>
        <button onClick={() => setView("history")} className="foundry-control px-3 py-1.5 rounded-lg text-xs bg-[#292C30] text-[#E8EAED] border border-[#35383C] cursor-pointer">
          <History size={13} className="inline mr-1.5" />Version History
        </button>
        <button onClick={() => setView("recovery")} className="foundry-control px-3 py-1.5 rounded-lg text-xs bg-[#292C30] text-[#E8EAED] border border-[#35383C] cursor-pointer">
          <ShieldCheck size={13} className="inline mr-1.5" />Recovery
        </button>
      </div>
      <input value={checkpointName} onChange={(event) => setCheckpointName(event.target.value)} placeholder="Optional checkpoint name" className="foundry-control w-full bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-1.5 text-xs text-[#E8EAED] outline-none focus:border-[#BCE5F8]" />
    </div>
  );

  const renderHistory = () => (
    <div className="space-y-2">
      <button onClick={() => setView("settings")} className="text-[11px] text-[#BCE5F8] cursor-pointer">← Save & Recovery settings</button>
      {checkpoints.length === 0 && <div className="text-xs text-[#9CA3AF] p-3">No checkpoints yet. Create one or enable automatic checkpoints.</div>}
      {checkpoints.map((checkpoint) => (
        <div key={checkpoint.checkpointId} className="rounded-lg border border-[#35383C] bg-[#17191C] p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[#E8EAED]">{checkpoint.name}</div>
              <div className="text-[10px] text-[#9CA3AF] mt-1">
                {formatTime(checkpoint.createdAt)} · revision {checkpoint.revision} · {checkpoint.elementCount} elements · {checkpoint.relationshipCount} relationships
              </div>
            </div>
            <span className="text-[10px] text-[#9CA3AF] uppercase">{checkpoint.reason}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button onClick={() => void run(() => saveStateManager.getCheckpoint(boardId, checkpoint.checkpointId).then((result) => { setPreview({ kind: "checkpoint", data: result.checkpoint }); return result; }), "Preview ready")} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#BCE5F8] border border-[#35383C] cursor-pointer"><Eye size={12} className="inline mr-1" />Preview</button>
            <button disabled={busy} onClick={() => void runRecovery(() => saveStateManager.restoreCheckpoint(boardId, checkpoint.checkpointId), "Checkpoint restored; current state was preserved").then((result) => { if (result) onBoardChanged(); })} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#E8EAED] border border-[#35383C] disabled:opacity-40 cursor-pointer"><RotateCcw size={12} className="inline mr-1" />Restore</button>
            <button disabled={busy} onClick={() => void run(() => saveStateManager.saveCheckpointAs(boardId, checkpoint.checkpointId), "Independent board created").then((result) => { if (!result) return; if (result?.board?.id) onOpenBoard?.(result.board.id); else onBoardChanged(); })} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#E8EAED] border border-[#35383C] disabled:opacity-40 cursor-pointer"><Copy size={12} className="inline mr-1" />Save As</button>
          </div>
        </div>
      ))}
    </div>
  );

  const renderRecovery = () => (
    <div className="space-y-2">
      <button onClick={() => setView("settings")} className="text-[11px] text-[#BCE5F8] cursor-pointer">← Save & Recovery settings</button>
      {drafts.length === 0 && <div className="text-xs text-[#9CA3AF] p-3">No recovery drafts for this session. Pending work is retained when a save cannot be confirmed.</div>}
      {drafts.map((draft) => (
        <div key={draft.draftId} className="rounded-lg border border-amber-500/30 bg-[#17191C] p-3">
          <div className="text-xs font-medium text-[#E8EAED]">Recovery draft · {draft.elementCount} elements</div>
          <div className="text-[10px] text-[#9CA3AF] mt-1">
            Updated {formatTime(draft.updatedAt)} · base revision {draft.baseRevision} · current revision {diagnostics?.revision ?? boardRevision} · {draft.pendingCount} pending
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button onClick={() => void run(() => saveStateManager.getRecoveryDraft(boardId, draft.draftId).then((result) => { setPreview({ kind: "draft", data: result.draft }); return result; }), "Recovery preview ready")} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#BCE5F8] border border-[#35383C] cursor-pointer"><Eye size={12} className="inline mr-1" />Preview</button>
            <button disabled={busy} onClick={() => void runRecovery(() => saveStateManager.recoverRecoveryDraft(boardId, draft.draftId), "Recovery complete; prior state was checkpointed").then((result) => { if (result) onBoardChanged(); })} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#E8EAED] border border-[#35383C] disabled:opacity-40 cursor-pointer"><ShieldCheck size={12} className="inline mr-1" />Recover</button>
            <button disabled={busy} onClick={() => void run(() => saveStateManager.discardRecoveryDraft(boardId, draft.draftId), "Recovery draft discarded")} className="foundry-control px-2 py-1 rounded-md text-[11px] bg-[#292C30] text-[#F87171] border border-[#35383C] disabled:opacity-40 cursor-pointer"><Trash2 size={12} className="inline mr-1" />Discard</button>
          </div>
        </div>
      ))}
    </div>
  );

  const previewElements = preview?.data?.elements || [];
  return (
    <div className="space-y-4 foundry-panel" id="save-recovery-panel">
      <div className="foundry-panel-header flex items-center justify-between border-b border-[#35383C] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#E8EAED]">Save & Recovery</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">Board {boardId} · {elements.length} loaded elements · connection {connectionStatus}</p>
        </div>
        <span className="text-[10px] font-mono px-2 py-1 rounded-full border border-[#35383C]" style={{ color: statusColor(saveStatus) }}>{saveStatus.toUpperCase()}</span>
      </div>
      {feedback && <div className={`text-xs rounded-lg p-2 flex items-center gap-2 ${feedback.error ? "text-[#F87171] bg-[#F87171]/10" : "text-[#39E58C] bg-[#39E58C]/10"}`}>{feedback.error ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}{feedback.text}</div>}
      {view === "settings" ? renderSettings() : view === "history" ? renderHistory() : renderRecovery()}

      <div className="rounded-lg border border-[#35383C] p-3 text-[11px] text-[#9CA3AF] space-y-1">
        <div className="font-semibold text-[#E8EAED] uppercase tracking-wide">Diagnostics</div>
        <div>Board ID: <span className="font-mono text-[#E8EAED]">{boardId}</span></div>
        <div>Current revision: <span className="font-mono text-[#E8EAED]">{diagnostics?.revision ?? boardRevision}</span></div>
        <div>Last acknowledgment: <span className="font-mono text-[#E8EAED]">{formatTime(lastSavedAt || diagnostics?.lastSavedAt)}</span></div>
        <div>Last save error: <span className={lastSaveError || diagnostics?.lastSaveError ? "text-[#F87171]" : ""}>{lastSaveError || diagnostics?.lastSaveError || "None"}</span></div>
        <div>Recovery availability: <span className="text-[#E8EAED]">{drafts.length > 0 ? `${drafts.length} draft(s)` : "No pending draft"}</span></div>
        <div>Checkpoint storage: <span className="text-[#E8EAED]">{checkpoints.length} retained version(s)</span></div>
        <div>Connection: <span className="text-[#E8EAED]">{connectionStatus}</span></div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black/60">
          <div className="foundry-panel foundry-menu foundry-scroll-area w-full max-w-2xl max-h-[80vh] overflow-auto rounded-lg border border-[#39433F] bg-[#222427] p-5 text-[#E8EAED]">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Read-only {preview.kind} preview</h4>
              <button onClick={() => setPreview(null)} className="p-1 text-[#9CA3AF] cursor-pointer"><X size={16} /></button>
            </div>
            <p className="text-xs text-[#9CA3AF] mt-2">Preview does not change the current board. Restore or Recover is a separate explicit action.</p>
            <div className="grid grid-cols-3 gap-2 my-4 text-center">
              <div className="rounded-lg bg-[#17191C] p-2"><div className="font-mono">{previewElements.length}</div><div className="text-[10px] text-[#9CA3AF]">elements</div></div>
              <div className="rounded-lg bg-[#17191C] p-2"><div className="font-mono">{preview.data?.revision ?? "—"}</div><div className="text-[10px] text-[#9CA3AF]">revision</div></div>
              <div className="rounded-lg bg-[#17191C] p-2"><div className="font-mono">{preview.data?.pendingOperations?.length ?? 0}</div><div className="text-[10px] text-[#9CA3AF]">pending</div></div>
            </div>
            <div className="foundry-scroll-area max-h-64 overflow-auto space-y-1">
              {previewElements.slice(0, 100).map((element: BoardElement) => (
                <div key={element.id} className="flex justify-between gap-2 text-[11px] rounded bg-[#17191C] px-2 py-1">
                  <span className="truncate">{element.title || element.content || element.type}</span>
                  <span className="text-[#9CA3AF] shrink-0">{element.type} · {Math.round(element.x)}, {Math.round(element.y)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
