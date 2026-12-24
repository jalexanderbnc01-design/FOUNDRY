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
    <label className="flex items-center justify-between gap-3 text-xs text-[var(--su-text-primary)] cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(settings.saveRecovery[key])}
        onChange={(event) => updatePreferences({ [key]: event.target.checked } as Partial<FoundrySettings["saveRecovery"]>)}
        style={{ accentColor: "var(--su-accent)" }}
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
        <label className="text-[11px] text-[var(--su-text-secondary)]">
          Save interval
          <select
            value={settings.saveRecovery.saveIntervalSeconds}
            onChange={(event) => updatePreferences({ saveIntervalSeconds: Number(event.target.value) })}
            className="foundry-glass-input mt-1 w-full px-2 py-1.5 text-xs text-[var(--su-text-primary)]"
          >
            {[5, 10, 30, 60].map((value) => <option key={value} value={value} className="bg-[var(--su-bg-panel)]">{value}s</option>)}
          </select>
        </label>
        <label className="text-[11px] text-[var(--su-text-secondary)]">
          Checkpoint interval
          <select
            value={settings.saveRecovery.checkpointIntervalMinutes}
            onChange={(event) => updatePreferences({ checkpointIntervalMinutes: Number(event.target.value) })}
            className="foundry-glass-input mt-1 w-full px-2 py-1.5 text-xs text-[var(--su-text-primary)]"
          >
            {[5, 15, 30, 60].map((value) => <option key={value} value={value} className="bg-[var(--su-bg-panel)]">{value}m</option>)}
          </select>
        </label>
        <label className="text-[11px] text-[var(--su-text-secondary)]">
          Checkpoint retention
          <select
            value={settings.saveRecovery.checkpointRetention}
            onChange={(event) => updatePreferences({ checkpointRetention: Number(event.target.value) })}
            className="foundry-glass-input mt-1 w-full px-2 py-1.5 text-xs text-[var(--su-text-primary)]"
          >
            {[10, 20, 50, 100].map((value) => <option key={value} value={value} className="bg-[var(--su-bg-panel)]">{value} versions</option>)}
          </select>
        </label>
      </div>

      <div className="rounded-lg border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] p-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        <div><div className="font-mono tabular-nums text-[var(--su-text-primary)]">{diagnostics?.revision ?? boardRevision}</div><div className="text-[10px] text-[var(--su-text-muted)] uppercase">Board revision</div></div>
        <div><div className="font-mono tabular-nums text-[var(--su-text-primary)]">{diagnostics?.pendingOperations ?? pendingSaveCount}</div><div className="text-[10px] text-[var(--su-text-muted)] uppercase">Pending operations</div></div>
        <div><div className="font-mono tabular-nums text-[var(--su-text-primary)]">{diagnostics?.failedOperations ?? saveErrors}</div><div className="text-[10px] text-[var(--su-text-muted)] uppercase">Failed operations</div></div>
        <div><div className="font-mono tabular-nums text-[var(--su-text-primary)]">{drafts.length}</div><div className="text-[10px] text-[var(--su-text-muted)] uppercase">Recovery drafts</div></div>
        <div className="col-span-2 md:col-span-4 text-[11px] text-[var(--su-text-secondary)]">
          Last confirmed save: <span className="text-[var(--su-text-primary)] tabular-nums">{formatTime(lastSavedAt || diagnostics?.lastSavedAt)}</span>
          {lastSaveError || diagnostics?.lastSaveError ? <span className="text-[var(--su-error)] ml-2">{lastSaveError || diagnostics?.lastSaveError}</span> : null}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => void run(onSaveNow, "Save confirmed")} className="su-btn su-btn--primary !text-xs">
          <Save size={13} className="inline mr-1" />Save Now
        </button>
        <button disabled={busy} onClick={() => void run(() => saveStateManager.createCheckpoint(boardId, checkpointName, "manual", settings.saveRecovery.checkpointRetention), "Checkpoint created")} className="su-btn !text-xs">
          Create Checkpoint
        </button>
        <button onClick={() => setView("history")} className="su-btn !text-xs">
          <History size={13} className="inline mr-1" />Version History
        </button>
        <button onClick={() => setView("recovery")} className="su-btn !text-xs">
          <ShieldCheck size={13} className="inline mr-1" />Recovery
        </button>
      </div>
      <input value={checkpointName} onChange={(event) => setCheckpointName(event.target.value)} placeholder="Optional checkpoint name" className="foundry-glass-input w-full px-3 py-1.5 text-xs outline-none" />
    </div>
  );

  const renderHistory = () => (
    <div className="space-y-2">
      <button onClick={() => setView("settings")} className="text-[11px] text-[var(--su-text-link)] cursor-pointer">← Save & Recovery settings</button>
      {checkpoints.length === 0 && <div className="text-xs text-[var(--su-text-muted)] p-3">No checkpoints yet. Create one or enable automatic checkpoints.</div>}
      {checkpoints.map((checkpoint) => (
        <div key={checkpoint.checkpointId} className="rounded-lg border border-[var(--su-border)] bg-[var(--su-glass-bg-control)] p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--su-text-primary)]">{checkpoint.name}</div>
              <div className="text-[10px] text-[var(--su-text-muted)] mt-1 tabular-nums">
                {formatTime(checkpoint.createdAt)} · revision {checkpoint.revision} · {checkpoint.elementCount} elements · {checkpoint.relationshipCount} relationships
              </div>
            </div>
            <span className="text-[10px] text-[var(--su-text-muted)] uppercase">{checkpoint.reason}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button onClick={() => void run(() => saveStateManager.getCheckpoint(boardId, checkpoint.checkpointId).then((result) => { setPreview({ kind: "checkpoint", data: result.checkpoint }); return result; }), "Preview ready")} className="su-btn !min-h-7 !px-2 !text-[11px] text-[var(--su-text-link)]"><Eye size={12} className="inline mr-1" />Preview</button>
            <button disabled={busy} onClick={() => void runRecovery(() => saveStateManager.restoreCheckpoint(boardId, checkpoint.checkpointId), "Checkpoint restored; current state was preserved").then((result) => { if (result) onBoardChanged(); })} className="su-btn !min-h-7 !px-2 !text-[11px]"><RotateCcw size={12} className="inline mr-1" />Restore</button>
            <button disabled={busy} onClick={() => void run(() => saveStateManager.saveCheckpointAs(boardId, checkpoint.checkpointId), "Independent board created").then((result) => { if (!result) return; if (result?.board?.id) onOpenBoard?.(result.board.id); else onBoardChanged(); })} className="su-btn !min-h-7 !px-2 !text-[11px]"><Copy size={12} className="inline mr-1" />Save As</button>
          </div>
        </div>
      ))}
    </div>
  );

  const renderRecovery = () => (
    <div className="space-y-2">
      <button onClick={() => setView("settings")} className="text-[11px] text-[var(--su-text-link)] cursor-pointer">← Save & Recovery settings</button>
      {drafts.length === 0 && <div className="text-xs text-[var(--su-text-muted)] p-3">No recovery drafts for this session. Pending work is retained when a save cannot be confirmed.</div>}
      {drafts.map((draft) => (
        <div key={draft.draftId} className="rounded-lg border border-[var(--su-warning)] bg-[var(--su-warning-soft)] p-3">
          <div className="text-xs font-medium text-[var(--su-text-primary)]">Recovery draft · {draft.elementCount} elements</div>
          <div className="text-[10px] text-[var(--su-text-secondary)] mt-1 tabular-nums">
            Updated {formatTime(draft.updatedAt)} · base revision {draft.baseRevision} · current revision {diagnostics?.revision ?? boardRevision} · {draft.pendingCount} pending
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            <button onClick={() => void run(() => saveStateManager.getRecoveryDraft(boardId, draft.draftId).then((result) => { setPreview({ kind: "draft", data: result.draft }); return result; }), "Recovery preview ready")} className="su-btn !min-h-7 !px-2 !text-[11px] text-[var(--su-text-link)]"><Eye size={12} className="inline mr-1" />Preview</button>
            <button disabled={busy} onClick={() => void runRecovery(() => saveStateManager.recoverRecoveryDraft(boardId, draft.draftId), "Recovery complete; prior state was checkpointed").then((result) => { if (result) onBoardChanged(); })} className="su-btn !min-h-7 !px-2 !text-[11px]"><ShieldCheck size={12} className="inline mr-1" />Recover</button>
            <button disabled={busy} onClick={() => void run(() => saveStateManager.discardRecoveryDraft(boardId, draft.draftId), "Recovery draft discarded")} className="su-btn su-btn--danger !min-h-7 !px-2 !text-[11px]"><Trash2 size={12} className="inline mr-1" />Discard</button>
          </div>
        </div>
      ))}
    </div>
  );

  const previewElements = preview?.data?.elements || [];
  return (
    <div className="space-y-4 foundry-panel p-4 border border-[var(--su-border)] text-[var(--su-text-primary)]" id="save-recovery-panel">
      <div className="foundry-panel-header flex items-center justify-between border-b border-[var(--su-border)] pb-3 -mx-4 px-4 -mt-4 pt-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">Save & Recovery</h3>
          <p className="text-xs text-[var(--su-text-secondary)] mt-0.5 tabular-nums">Board {boardId} · {elements.length} loaded elements · connection {connectionStatus}</p>
        </div>
        <span className="text-[10px] font-mono px-2 py-1 rounded-md border border-[var(--su-border)]" style={{ color: statusColor(saveStatus) }}>{saveStatus.toUpperCase()}</span>
      </div>
      {feedback && <div className={`text-xs rounded-lg p-2 flex items-center gap-2 ${feedback.error ? "text-[var(--su-error)] bg-[var(--su-error-soft)]" : "text-[var(--su-success)] bg-[var(--su-success-soft)]"}`}>{feedback.error ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}{feedback.text}</div>}
      {view === "settings" ? renderSettings() : view === "history" ? renderHistory() : renderRecovery()}

      <div className="rounded-lg border border-[var(--su-border)] p-3 text-[11px] text-[var(--su-text-secondary)] space-y-1">
        <div className="font-semibold text-[var(--su-text-primary)] uppercase tracking-wide">Diagnostics</div>
        <div>Board ID: <span className="font-mono text-[var(--su-text-primary)]">{boardId}</span></div>
        <div>Current revision: <span className="font-mono tabular-nums text-[var(--su-text-primary)]">{diagnostics?.revision ?? boardRevision}</span></div>
        <div>Last acknowledgment: <span className="font-mono tabular-nums text-[var(--su-text-primary)]">{formatTime(lastSavedAt || diagnostics?.lastSavedAt)}</span></div>
        <div>Last save error: <span className={lastSaveError || diagnostics?.lastSaveError ? "text-[var(--su-error)]" : ""}>{lastSaveError || diagnostics?.lastSaveError || "None"}</span></div>
        <div>Recovery availability: <span className="text-[var(--su-text-primary)]">{drafts.length > 0 ? `${drafts.length} draft(s)` : "No pending draft"}</span></div>
        <div>Checkpoint storage: <span className="text-[var(--su-text-primary)]">{checkpoints.length} retained version(s)</span></div>
        <div>Connection: <span className="text-[var(--su-text-primary)]">{connectionStatus}</span></div>
      </div>

      {preview && (
        <div className="sg-scrim flex items-center justify-center p-4" style={{ zIndex: 220 }}>
          <div className="foundry-glass-modal foundry-scroll-area w-full max-w-2xl max-h-[80vh] overflow-auto rounded-2xl border p-5 text-[var(--su-text-primary)]">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Read-only {preview.kind} preview</h4>
              <button onClick={() => setPreview(null)} className="sg-icon-button"><X size={16} /></button>
            </div>
            <p className="text-xs text-[var(--su-text-secondary)] mt-2">Preview does not change the current board. Restore or Recover is a separate explicit action.</p>
            <div className="grid grid-cols-3 gap-2 my-4 text-center">
              <div className="rounded-lg bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] p-2"><div className="font-mono tabular-nums">{previewElements.length}</div><div className="text-[10px] text-[var(--su-text-muted)]">elements</div></div>
              <div className="rounded-lg bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] p-2"><div className="font-mono tabular-nums">{preview.data?.revision ?? "—"}</div><div className="text-[10px] text-[var(--su-text-muted)]">revision</div></div>
              <div className="rounded-lg bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] p-2"><div className="font-mono tabular-nums">{preview.data?.pendingOperations?.length ?? 0}</div><div className="text-[10px] text-[var(--su-text-muted)]">pending</div></div>
            </div>
            <div className="foundry-scroll-area max-h-64 overflow-auto space-y-1">
              {previewElements.slice(0, 100).map((element: BoardElement) => (
                <div key={element.id} className="flex justify-between gap-2 text-[11px] rounded bg-[var(--su-glass-bg-control)] px-2 py-1">
                  <span className="truncate">{element.title || element.content || element.type}</span>
                  <span className="text-[var(--su-text-muted)] shrink-0 tabular-nums">{element.type} · {Math.round(element.x)}, {Math.round(element.y)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
