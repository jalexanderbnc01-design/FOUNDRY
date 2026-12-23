import React, { useEffect, useState } from "react";
import { RefreshCw, Database, CheckCircle2, RotateCcw } from "lucide-react";
import {
  persistenceManager,
  STORAGE_KEYS,
  StorageVerificationResult,
} from "../../services/PersistenceManager";
import { diagnosticsManager } from "../../services/DiagnosticsManager";
import { THEME } from "../../theme";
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
          className={`text-[11px] px-2.5 py-1.5 rounded border inline-block ${
            actionFeedback.isError
              ? "text-rose-300 bg-rose-500/10 border-rose-500/30"
              : "text-[#BCE5F8] bg-[#BCE5F8]/10 border-[#BCE5F8]/30"
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {/* ---- Board Database & Backups (modal `data` tab) ---- */}
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
          <div>
            <h3 className="text-sm font-semibold text-[#E8EAED]">Board Database & Backups</h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Verified SQLite snapshots with automatic daily backups, integrity checks and safe restore.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void refreshBackupInfo()}
              className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
            >
              <RefreshCw size={13} className="text-[#BCE5F8]" />
              Refresh
            </button>
            <button
              onClick={() => void handleCreateBackup()}
              disabled={backupBusy !== null}
              className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#BCE5F8]/15 hover:bg-[#BCE5F8]/25 text-[#E8EAED] border border-[#BCE5F8]/30 cursor-pointer disabled:opacity-50"
            >
              <Database size={13} className="text-[#BCE5F8]" />
              {backupBusy === "create" ? "Backing up…" : "Back up now"}
            </button>
            <button
              onClick={() => void handlePrepareForUpdate()}
              disabled={backupBusy !== null}
              className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 size={13} className="text-[#39E58C]" />
              {backupBusy === "prepare-update" ? "Checking…" : "Check update readiness"}
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#E8EAED]">Database Health</span>
            {renderBadge(
              backupStatus?.databaseHealth === "HEALTHY" ? "healthy" : backupStatus ? "error" : "unverified",
              backupStatus?.databaseHealth || "Unknown"
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#E8EAED]">Backup Schedule</span>
            {renderBadge(
              backupStatus?.backupHealth === "HEALTHY" ? "healthy" : backupStatus ? "warning" : "unverified",
              backupStatus?.status || "Unknown"
            )}
          </div>
          {backupStatus && (
            <div className="text-[11px] text-[#9CA3AF] tabular-nums space-y-0.5">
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
          <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[#E8EAED]">Update Readiness</span>
              {renderBadge(updateReadiness.ready ? "healthy" : "error", updateReadiness.ready ? "READY" : "NOT READY")}
            </div>
            <div className="text-[11px] text-[#9CA3AF] tabular-nums">
              App {updateReadiness.applicationVersion} · schema {updateReadiness.currentSchemaVersion}/{updateReadiness.supportedSchemaVersion} · migration {updateReadiness.migrationRequired ? "required" : "not required"}
            </div>
            <div className="text-[11px] text-[#9CA3AF]">Dependencies: SQLite {updateReadiness.dependencies?.sqlite ? "available" : "unavailable"} · storage {updateReadiness.dependencies?.filesystem ? "available" : "unavailable"}</div>
            {updateReadiness.backup && <div className="text-[11px] text-[#9CA3AF]">Verified recovery backup: {new Date(updateReadiness.backup.createdAt).toLocaleString()}</div>}
          </div>
        )}

        <div className="border border-[#35383C] rounded-lg bg-[#17191C] p-3 text-xs">
          <div className="text-[11px] font-medium text-[#9CA3AF] mb-2">Backup History (restore rolls back safely — a fresh backup of the current database is taken first)</div>
          {backupList.length === 0 ? (
            <div className="text-[11px] text-[#9CA3AF]">No backups yet. Use “Back up now” or wait for the daily 02:00 snapshot.</div>
          ) : (
            <div className="space-y-1.5">
              {backupList.map((backup) => (
                <div key={backup.backupId} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#35383C]/60 last:border-0">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[#E8EAED] truncate">
                      {new Date(backup.createdAt).toLocaleString()} · {backup.reason}
                    </div>
                    <div className="text-[10px] text-[#9CA3AF] tabular-nums">
                      {(backup.fileSize / 1024).toFixed(1)} KB · schema v{backup.schemaVersion} · {backup.integrityStatus}
                    </div>
                  </div>
                  <button
                    onClick={() => void handleRestoreBackup(backup.backupId, backup.createdAt)}
                    disabled={backupBusy !== null || backup.integrityStatus !== "ok"}
                    className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer disabled:opacity-40 shrink-0"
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

      <div className="border-t border-[#35383C] pt-6 space-y-5">
        {/* ---- Storage & Persistence (modal `storage` tab) ---- */}
        <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: THEME.borders }}>
          <div>
            <h3 className="text-sm font-semibold text-[#E8EAED]">Storage & Persistence</h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Manage browser persistence drivers and run real storage round-trip verification.
            </p>
          </div>
          <button
            onClick={handleVerifyStorage}
            className="foundry-control flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#292C30] hover:bg-[#35383C] text-[#E8EAED] border border-[#35383C] cursor-pointer"
          >
            <RefreshCw size={13} className="text-[#BCE5F8]" />
            Verify Storage R/W
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">
            Persistence Driver
          </label>
          <select
            value={settings.storage.persistenceDriver}
            onChange={(e) =>
              handleUpdate("storage", { persistenceDriver: e.target.value as any })
            }
            className="w-full max-w-md bg-[#17191C] border border-[#35383C] rounded-lg px-3 py-2 text-xs text-[#E8EAED] outline-none"
          >
            <option value="localStorage">localStorage + Server SQLite Sync</option>
            <option value="indexedDb">IndexedDB High Capacity</option>
          </select>
        </div>

        <div className="p-3.5 rounded-lg border border-[#35383C] bg-[#17191C] text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[#E8EAED]">Last Storage Probe</span>
            {storageProbe
              ? renderBadge(
                  storageProbe.available && storageProbe.writable ? "healthy" : "error",
                  storageProbe.available && storageProbe.writable ? "Verified R/W" : "Failed"
                )
              : renderBadge("unverified")}
          </div>
          {storageProbe && (
            <div className="text-[11px] text-[#9CA3AF] tabular-nums">
              Keys in localStorage: {storageProbe.keyCount} · Checked at{" "}
              {formatTime(storageProbe.verifiedAt)}
              {storageProbe.error ? ` · ${storageProbe.error}` : ""}
            </div>
          )}
        </div>

        <div className="border border-[#35383C] rounded-lg bg-[#17191C] p-3 text-xs space-y-1.5">
          <div className="text-[11px] font-medium text-[#9CA3AF]">Managed Storage Keys</div>
          {Object.entries(STORAGE_KEYS).map(([name, key]) => (
            <div key={key} className="flex items-center justify-between font-mono text-[11px]">
              <span className="text-[#9CA3AF]">{name}</span>
              <span className="text-[#E8EAED]">{key}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default PrivacySettingsPanel;
