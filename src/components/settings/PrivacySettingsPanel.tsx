import React, { useEffect, useState } from "react";
import { RefreshCw, Database, CheckCircle2, RotateCcw } from "lucide-react";
import {
  persistenceManager,
  STORAGE_KEYS,
  StorageVerificationResult,
} from "../../services/PersistenceManager";
import { diagnosticsManager } from "../../services/DiagnosticsManager";
import { renderBadge, useActionFeedback, useFoundrySettings, formatTime } from "./settingsUi";

// Embedded "Data & Privacy" panel — merges the system Settings modal `data`
// (board database & backups) and `storage` (persistence driver & probes)
// tabs into the education settings `privacy` page.
export const PrivacySettingsPanel: React.FC = () => {
  const { settings, update: handleUpdate } = useFoundrySettings();
  const { feedback: actionFeedback, show: showFeedback } = useActionFeedback();

  const [storageProbe, setStorageProbe] = useState<StorageVerificationResult | null>(() =>
    persistenceManager.getLastVerification()
  );

  const [backupStatus, setBackupStatus] = useState<any>(null);
  const [backupList, setBackupList] = useState<any[]>([]);
  const [backupBusy, setBackupBusy] = useState<string | null>(null);
  const [updateReadiness, setUpdateReadiness] = useState<any>(null);

  const refreshBackupInfo = async () => {
    try {
      const [statusRes, listRes] = await Promise.all([
        fetch("/api/boards/backup-status"),
        fetch("/api/boards/backups"),
      ]);
      if (statusRes.ok) setBackupStatus(await statusRes.json());
      if (listRes.ok) {
        const data = await listRes.json();
        setBackupList(Array.isArray(data?.backups) ? data.backups : []);
      }
    } catch {
      // Server unreachable: leave previous values visible.
    }
  };

  useEffect(() => {
    void refreshBackupInfo();
  }, []);

  const handleVerifyStorage = () => {
    const res = persistenceManager.verifyStorage();
    setStorageProbe(res);
    diagnosticsManager.verifyAll();
  };

  const handleCreateBackup = async () => {
    setBackupBusy("create");
    try {
      const res = await fetch("/api/boards/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "manual" }),
      });
      const data = await res.json().catch(() => ({}));
      showFeedback(res.ok ? "Backup created and verified" : `Backup failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  const handleRestoreBackup = async (backupId: string, createdAt: number) => {
    const when = new Date(createdAt).toLocaleString();
    if (!window.confirm(`Restore this backup? The current database will be backed up first, then replaced with the snapshot from ${when}.`)) return;
    setBackupBusy(backupId);
    try {
      const res = await fetch(`/api/boards/backups/${encodeURIComponent(backupId)}/restore`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      showFeedback(res.ok ? "Backup restored safely" : `Restore failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  const handlePrepareForUpdate = async () => {
    setBackupBusy("prepare-update");
    try {
      const res = await fetch("/api/boards/update-preparation", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      setUpdateReadiness(data);
      showFeedback(res.ok ? "Update readiness verified; recovery backup created" : `Update readiness failed: ${data?.error || res.status}`, !res.ok);
      await refreshBackupInfo();
    } finally {
      setBackupBusy(null);
    }
  };

  return (
    <div className="space-y-8">
      {actionFeedback && (
        <div
          className={`text-[11px] px-2.5 py-1.5 rounded-lg border inline-block ${
            actionFeedback.isError
              ? "text-[var(--su-error)] bg-[var(--su-error-soft)] border-[var(--su-error)]/30"
              : "text-[var(--su-accent)] bg-[var(--su-accent-soft)] border-[var(--su-accent)]/30"
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {/* ---- Board Database & Backups (modal `data` tab) ---- */}
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b border-[var(--su-border)] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">Board Database & Backups</h3>
            <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
              Verified SQLite snapshots with automatic daily backups, integrity checks and safe restore.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void refreshBackupInfo()}
              className="su-btn text-xs"
            >
              <RefreshCw size={13} className="text-[var(--su-accent)]" />
              Refresh
            </button>
            <button
              onClick={() => void handleCreateBackup()}
              disabled={backupBusy !== null}
              className="su-btn text-xs border-[var(--su-accent)]/30 bg-[var(--su-accent-soft)]"
            >
              <Database size={13} className="text-[var(--su-accent)]" />
              {backupBusy === "create" ? "Backing up…" : "Back up now"}
            </button>
            <button
              onClick={() => void handlePrepareForUpdate()}
              disabled={backupBusy !== null}
              className="su-btn text-xs"
            >
              <CheckCircle2 size={13} className="text-[var(--su-success)]" />
              {backupBusy === "prepare-update" ? "Checking…" : "Check update readiness"}
            </button>
          </div>
        </div>

        <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--su-text-primary)]">Database Health</span>
            {renderBadge(
              backupStatus?.databaseHealth === "HEALTHY" ? "healthy" : backupStatus ? "error" : "unverified",
              backupStatus?.databaseHealth || "Unknown"
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--su-text-primary)]">Backup Schedule</span>
            {renderBadge(
              backupStatus?.backupHealth === "HEALTHY" ? "healthy" : backupStatus ? "warning" : "unverified",
              backupStatus?.status || "Unknown"
            )}
          </div>
          {backupStatus && (
            <div className="text-[11px] text-[var(--su-text-muted)] tabular-nums space-y-0.5">
              <div>Schema version: {backupStatus.currentSchemaVersion ?? "unknown"} · App: {backupStatus.applicationVersion}</div>
              <div>Verified backups: {backupStatus.backupCount} · Total size: {(backupStatus.storageBytes / 1024).toFixed(1)} KB</div>
              <div>
                Last verified backup:{" "}
                {backupStatus.lastBackup ? new Date(backupStatus.lastBackup.createdAt).toLocaleString() : "none yet"}
                {backupStatus.lastBackup ? ` (${backupStatus.lastBackup.reason})` : ""}
              </div>
              {backupStatus.nextBackupAt ? (
                <div>Next automatic backup: {new Date(backupStatus.nextBackupAt).toLocaleString()}</div>
              ) : null}
              <div>Recovery availability: {backupStatus.recoveryAvailability || "unknown"} · Integrity: {backupStatus.databaseHealth || "unknown"}</div>
            </div>
          )}
        </div>

        {updateReadiness && (
          <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--su-text-primary)]">Update Readiness</span>
              {renderBadge(updateReadiness.ready ? "healthy" : "error", updateReadiness.ready ? "READY" : "NOT READY")}
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)] tabular-nums">
              App {updateReadiness.applicationVersion} · schema {updateReadiness.currentSchemaVersion}/{updateReadiness.supportedSchemaVersion} · migration {updateReadiness.migrationRequired ? "required" : "not required"}
            </div>
            <div className="text-[11px] text-[var(--su-text-muted)]">Dependencies: SQLite {updateReadiness.dependencies?.sqlite ? "available" : "unavailable"} · storage {updateReadiness.dependencies?.filesystem ? "available" : "unavailable"}</div>
            {updateReadiness.backup && <div className="text-[11px] text-[var(--su-text-muted)]">Verified recovery backup: {new Date(updateReadiness.backup.createdAt).toLocaleString()}</div>}
          </div>
        )}

        <div className="foundry-glass-raised border border-[var(--su-border)] rounded-xl p-3 text-xs">
          <div className="text-[11px] font-medium text-[var(--su-text-muted)] mb-2">Backup History (restore rolls back safely — a fresh backup of the current database is taken first)</div>
          {backupList.length === 0 ? (
            <div className="text-[11px] text-[var(--su-text-muted)]">No backups yet. Use “Back up now” or wait for the daily 02:00 snapshot.</div>
          ) : (
            <div className="space-y-1.5">
              {backupList.map((backup) => (
                <div key={backup.backupId} className="flex items-center justify-between gap-2 py-1.5 border-b border-[var(--su-border)] last:border-0">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[var(--su-text-primary)] truncate">
                      {new Date(backup.createdAt).toLocaleString()} · {backup.reason}
                    </div>
                    <div className="text-[10px] text-[var(--su-text-muted)] tabular-nums">
                      {(backup.fileSize / 1024).toFixed(1)} KB · schema v{backup.schemaVersion} · {backup.integrityStatus}
                    </div>
                  </div>
                  <button
                    onClick={() => void handleRestoreBackup(backup.backupId, backup.createdAt)}
                    disabled={backupBusy !== null || backup.integrityStatus !== "ok"}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--su-glass-bg-control)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] border border-[var(--su-border)] cursor-pointer disabled:opacity-40 shrink-0 transition-colors"
                  >
                    <RotateCcw size={11} />
                    {backupBusy === backup.backupId ? "Restoring…" : "Restore"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-[var(--su-border)] pt-6 space-y-5">
        {/* ---- Storage & Persistence (modal `storage` tab) ---- */}
        <div className="flex items-center justify-between border-b border-[var(--su-border)] pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">Storage & Persistence</h3>
            <p className="text-xs text-[var(--su-text-muted)] mt-0.5">
              Manage browser persistence drivers and run real storage round-trip verification.
            </p>
          </div>
          <button
            onClick={handleVerifyStorage}
            className="su-btn text-xs"
          >
            <RefreshCw size={13} className="text-[var(--su-accent)]" />
            Verify Storage R/W
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--su-text-secondary)] mb-1.5">
            Persistence Driver
          </label>
          <select
            value={settings.storage.persistenceDriver}
            onChange={(e) =>
              handleUpdate("storage", { persistenceDriver: e.target.value as any })
            }
            className="foundry-control foundry-glass-input w-full max-w-md px-3 py-2 text-xs"
          >
            <option value="localStorage">localStorage + Server SQLite Sync</option>
            <option value="indexedDb">IndexedDB High Capacity</option>
          </select>
        </div>

        <div className="foundry-glass-raised p-3.5 rounded-xl border border-[var(--su-border)] text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--su-text-primary)]">Last Storage Probe</span>
            {storageProbe
              ? renderBadge(
                  storageProbe.available && storageProbe.writable ? "healthy" : "error",
                  storageProbe.available && storageProbe.writable ? "Verified R/W" : "Failed"
                )
              : renderBadge("unverified")}
          </div>
          {storageProbe && (
            <div className="text-[11px] text-[var(--su-text-muted)] tabular-nums">
              Keys in localStorage: {storageProbe.keyCount} · Checked at{" "}
              {formatTime(storageProbe.verifiedAt)}
              {storageProbe.error ? ` · ${storageProbe.error}` : ""}
            </div>
          )}
        </div>

        <div className="foundry-glass-raised border border-[var(--su-border)] rounded-xl p-3 text-xs space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--su-text-muted)]">Managed Storage Keys</div>
          {Object.entries(STORAGE_KEYS).map(([name, key]) => (
            <div key={key} className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[var(--su-text-muted)]">{name}</span>
              <span className="text-[var(--su-text-primary)]">{key}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default PrivacySettingsPanel;
