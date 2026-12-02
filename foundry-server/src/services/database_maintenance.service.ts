/**
 * Foundry Education Server — Database Maintenance, Backup & Recovery Service (ES-F07)
 * Provides SQLite integrity checks, index optimization, hot atomic backups (VACUUM INTO + private uploads),
 * SHA-256 backup verification, isolated restore testing, and capacity/archive monitoring.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config/index.js";
import { db } from "../database/index.js";
import { resourceService } from "./resource.service.js";

export interface BackupManifest {
  backupId: string;
  label: string;
  serverVersion: string;
  driver: string;
  createdAt: number;
  createdIso: string;
  databaseFile: string;
  databaseSizeBytes: number;
  databaseSha256: string;
  uploadFiles: Array<{
    fileName: string;
    sizeBytes: number;
    sha256: string;
  }>;
  tableCounts: Record<string, number>;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function escapeSqlStringLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

export class DatabaseMaintenanceService {
  private getBackupBaseDir(): string {
    const dir = path.resolve(config.database.backupDir);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  public async checkIntegrity(): Promise<{
    ok: boolean;
    integrityCheck: string[];
    foreignKeyViolations: any[];
    databaseSizeBytes: number;
    walSizeBytes: number;
    tableCount: number;
    checkedAt: number;
  }> {
    const integrityRows = await db.query<{ integrity_check: string }>("PRAGMA integrity_check;");
    const fkRows = await db.query<any>("PRAGMA foreign_key_check;");
    const tables = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
    );

    const dbPath = path.resolve(config.database.sqlitePath);
    const walPath = `${dbPath}-wal`;
    const dbSize = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const walSize = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;

    const messages = integrityRows.map((r) => r.integrity_check);
    const ok = messages.length === 1 && messages[0] === "ok" && fkRows.length === 0;

    return {
      ok,
      integrityCheck: messages,
      foreignKeyViolations: fkRows,
      databaseSizeBytes: dbSize,
      walSizeBytes: walSize,
      tableCount: tables.length,
      checkedAt: Date.now(),
    };
  }

  public async runIndexMaintenance(): Promise<{
    ok: boolean;
    durationMs: number;
    indexCount: number;
    executed: string[];
  }> {
    const started = Date.now();
    await db.execRaw("ANALYZE;");
    await db.execRaw("PRAGMA optimize;");
    const indexes = await db.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%';"
    );

    return {
      ok: true,
      durationMs: Date.now() - started,
      indexCount: indexes.length,
      executed: ["ANALYZE", "PRAGMA optimize"],
    };
  }

  public async getCapacityAndArchivePolicy(organizationId?: string): Promise<{
    databasePath: string;
    databaseSizeBytes: number;
    walSizeBytes: number;
    uploadsDirectory: string;
    uploadsFileCount: number;
    uploadsSizeBytes: number;
    backupsDirectory: string;
    backupCount: number;
    backupsTotalBytes: number;
    keyTableCounts: Record<string, number>;
    retentionPolicy: Record<string, any>;
  }> {
    const dbPath = path.resolve(config.database.sqlitePath);
    const walPath = `${dbPath}-wal`;
    const databaseSizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
    const walSizeBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;

    const uploadStats = resourceService.getUploadStorageStats();
    const backups = this.listBackups();
    let backupsTotalBytes = 0;
    for (const b of backups) {
      backupsTotalBytes += b.totalSizeBytes;
    }

    const keyTables = [
      "organizations",
      "users",
      "student_profiles",
      "educator_profiles",
      "courses",
      "class_sections",
      "enrollments",
      "assignments",
      "submissions",
      "gradebook_entries",
      "attendance_records",
      "learning_resources",
      "synchronization_events",
      "audit_logs",
    ];
    const keyTableCounts: Record<string, number> = {};
    for (const tbl of keyTables) {
      const row = await db.queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM ${tbl};`).catch(() => null);
      keyTableCounts[tbl] = row?.c ?? 0;
    }

    let retentionPolicy: Record<string, any> = {
      auditLogRetentionDays: Number(process.env.AUDIT_LOG_RETENTION_DAYS || 90),
      softDeleteArchivePreference: "archive_preferred_over_hard_delete",
    };

    if (organizationId) {
      const priv = await db.queryOne<{ settingsJson: string }>(
        `SELECT settings_json as settingsJson FROM institution_policies WHERE organization_id = ? AND policy_type = 'privacy';`,
        [organizationId]
      );
      if (priv?.settingsJson) {
        try {
          const parsed = JSON.parse(priv.settingsJson);
          retentionPolicy = {
            ...retentionPolicy,
            ...parsed,
          };
        } catch {}
      }
    }

    return {
      databasePath: dbPath,
      databaseSizeBytes,
      walSizeBytes,
      uploadsDirectory: uploadStats.directory,
      uploadsFileCount: uploadStats.fileCount,
      uploadsSizeBytes: uploadStats.totalBytes,
      backupsDirectory: this.getBackupBaseDir(),
      backupCount: backups.length,
      backupsTotalBytes,
      keyTableCounts,
      retentionPolicy,
    };
  }

  public async createBackup(label = "manual"): Promise<BackupManifest> {
    const baseDir = this.getBackupBaseDir();
    const now = Date.now();
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32) || "manual";
    const backupId = `bkp_${now}_${safeLabel}_${crypto.randomBytes(3).toString("hex")}`;
    const bundleDir = path.join(baseDir, backupId);
    const bundleUploadsDir = path.join(bundleDir, "uploads");

    fs.mkdirSync(bundleUploadsDir, { recursive: true });

    const dbSnapshotPath = path.join(bundleDir, "foundry_education.db");
    await db.execRaw(`VACUUM INTO ${escapeSqlStringLiteral(dbSnapshotPath)};`);

    const dbSize = fs.statSync(dbSnapshotPath).size;
    const dbHash = sha256File(dbSnapshotPath);

    // Copy confined upload files
    const srcUploadsDir = resourceService.getUploadBaseDir();
    const uploadFiles: BackupManifest["uploadFiles"] = [];
    for (const entry of fs.readdirSync(srcUploadsDir, { withFileTypes: true })) {
      if (entry.isFile()) {
        const srcFile = path.join(srcUploadsDir, entry.name);
        const destFile = path.join(bundleUploadsDir, entry.name);
        fs.copyFileSync(srcFile, destFile);
        uploadFiles.push({
          fileName: entry.name,
          sizeBytes: fs.statSync(destFile).size,
          sha256: sha256File(destFile),
        });
      }
    }

    const tablesToCount = [
      "organizations",
      "users",
      "student_profiles",
      "educator_profiles",
      "courses",
      "class_sections",
      "enrollments",
      "assignments",
      "submissions",
      "gradebook_entries",
      "learning_resources",
      "audit_logs",
    ];
    const tableCounts: Record<string, number> = {};
    for (const tbl of tablesToCount) {
      const row = await db.queryOne<{ c: number }>(`SELECT COUNT(*) as c FROM ${tbl};`);
      tableCounts[tbl] = row?.c ?? 0;
    }

    const manifest: BackupManifest = {
      backupId,
      label: safeLabel,
      serverVersion: config.version,
      driver: config.database.driver,
      createdAt: now,
      createdIso: new Date(now).toISOString(),
      databaseFile: "foundry_education.db",
      databaseSizeBytes: dbSize,
      databaseSha256: dbHash,
      uploadFiles,
      tableCounts,
    };

    fs.writeFileSync(path.join(bundleDir, "manifest.json"), JSON.stringify(manifest, null, 2));
    return manifest;
  }

  public listBackups(): Array<{
    backupId: string;
    label: string;
    createdAt: number;
    createdIso: string;
    databaseSizeBytes: number;
    uploadFileCount: number;
    totalSizeBytes: number;
    serverVersion: string;
  }> {
    const baseDir = this.getBackupBaseDir();
    const results: Array<{
      backupId: string;
      label: string;
      createdAt: number;
      createdIso: string;
      databaseSizeBytes: number;
      uploadFileCount: number;
      totalSizeBytes: number;
      serverVersion: string;
    }> = [];

    for (const entry of fs.readdirSync(baseDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(baseDir, entry.name, "manifest.json");
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const m: BackupManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const uploadsTotal = m.uploadFiles.reduce((acc, f) => acc + f.sizeBytes, 0);
        results.push({
          backupId: m.backupId,
          label: m.label,
          createdAt: m.createdAt,
          createdIso: m.createdIso,
          databaseSizeBytes: m.databaseSizeBytes,
          uploadFileCount: m.uploadFiles.length,
          totalSizeBytes: m.databaseSizeBytes + uploadsTotal,
          serverVersion: m.serverVersion,
        });
      } catch {
        // Ignore corrupted manifest directories in listing
      }
    }

    return results.sort((a, b) => b.createdAt - a.createdAt);
  }

  private resolveBackupDir(backupId: string): string {
    if (!backupId || backupId.includes("..") || backupId.includes("/") || backupId.includes("\\")) {
      throw new Error("Invalid backup identifier.");
    }
    const baseDir = this.getBackupBaseDir();
    const targetDir = path.resolve(baseDir, backupId);
    if (!targetDir.startsWith(baseDir + path.sep) || !fs.existsSync(targetDir)) {
      throw new Error("Backup not found.");
    }
    return targetDir;
  }

  public verifyBackup(backupId: string): {
    ok: boolean;
    backupId: string;
    databaseChecksumValid: boolean;
    databaseIntegrityValid: boolean;
    uploadsVerifiedCount: number;
    missingOrCorruptFiles: string[];
    tableCountMismatches: string[];
  } {
    const bundleDir = this.resolveBackupDir(backupId);
    const manifestPath = path.join(bundleDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      throw new Error("Backup manifest missing.");
    }
    const manifest: BackupManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const dbPath = path.join(bundleDir, manifest.databaseFile);
    if (!fs.existsSync(dbPath)) {
      throw new Error("Backup database snapshot file missing.");
    }

    const databaseChecksumValid = sha256File(dbPath) === manifest.databaseSha256;
    const missingOrCorruptFiles: string[] = [];

    for (const uf of manifest.uploadFiles) {
      const fPath = path.join(bundleDir, "uploads", uf.fileName);
      if (!fs.existsSync(fPath) || sha256File(fPath) !== uf.sha256) {
        missingOrCorruptFiles.push(uf.fileName);
      }
    }

    let databaseIntegrityValid = false;
    const tableCountMismatches: string[] = [];
    let testDb: DatabaseSync | null = null;
    try {
      testDb = new DatabaseSync(dbPath);
      const integrity = testDb.prepare("PRAGMA integrity_check;").all() as Array<{ integrity_check: string }>;
      databaseIntegrityValid = integrity.length === 1 && integrity[0].integrity_check === "ok";

      for (const [tbl, expected] of Object.entries(manifest.tableCounts)) {
        const row = testDb.prepare(`SELECT COUNT(*) as c FROM ${tbl};`).get() as { c: number };
        if (row.c !== expected) {
          tableCountMismatches.push(`${tbl}: expected ${expected}, got ${row.c}`);
        }
      }
    } catch {
      databaseIntegrityValid = false;
    } finally {
      try {
        testDb?.close();
      } catch {}
    }

    const ok =
      databaseChecksumValid &&
      databaseIntegrityValid &&
      missingOrCorruptFiles.length === 0 &&
      tableCountMismatches.length === 0;

    return {
      ok,
      backupId,
      databaseChecksumValid,
      databaseIntegrityValid,
      uploadsVerifiedCount: manifest.uploadFiles.length - missingOrCorruptFiles.length,
      missingOrCorruptFiles,
      tableCountMismatches,
    };
  }

  public testIsolatedRestore(backupId: string): {
    ok: boolean;
    backupId: string;
    isolatedDirectory: string;
    restoredDatabaseIntegrity: string;
    restoredTableCounts: Record<string, number>;
    restoredUploadsCount: number;
    allUploadChecksumsMatched: boolean;
    cleanedUp: boolean;
  } {
    const bundleDir = this.resolveBackupDir(backupId);
    const manifest: BackupManifest = JSON.parse(fs.readFileSync(path.join(bundleDir, "manifest.json"), "utf8"));
    const tempRestoreDir = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-restore-verify-"));

    let restoredIntegrity = "failed";
    const restoredTableCounts: Record<string, number> = {};
    let restoredUploadsCount = 0;
    let allUploadChecksumsMatched = true;
    let cleanedUp = false;

    try {
      const restoredDbPath = path.join(tempRestoreDir, "foundry_education.db");
      const restoredUploadsDir = path.join(tempRestoreDir, "uploads");
      fs.mkdirSync(restoredUploadsDir, { recursive: true });

      fs.copyFileSync(path.join(bundleDir, manifest.databaseFile), restoredDbPath);

      for (const uf of manifest.uploadFiles) {
        const src = path.join(bundleDir, "uploads", uf.fileName);
        const dest = path.join(restoredUploadsDir, uf.fileName);
        fs.copyFileSync(src, dest);
        if (sha256File(dest) === uf.sha256) {
          restoredUploadsCount += 1;
        } else {
          allUploadChecksumsMatched = false;
        }
      }

      const isolatedDb = new DatabaseSync(restoredDbPath);
      try {
        isolatedDb.exec("PRAGMA foreign_keys = ON;");
        const integrity = isolatedDb.prepare("PRAGMA integrity_check;").all() as Array<{ integrity_check: string }>;
        restoredIntegrity = integrity[0]?.integrity_check || "failed";

        for (const tbl of Object.keys(manifest.tableCounts)) {
          const row = isolatedDb.prepare(`SELECT COUNT(*) as c FROM ${tbl};`).get() as { c: number };
          restoredTableCounts[tbl] = row.c;
        }
      } finally {
        isolatedDb.close();
      }
    } finally {
      fs.rmSync(tempRestoreDir, { recursive: true, force: true });
      cleanedUp = !fs.existsSync(tempRestoreDir);
    }

    const countsMatch = Object.entries(manifest.tableCounts).every(
      ([tbl, expected]) => restoredTableCounts[tbl] === expected
    );

    return {
      ok: restoredIntegrity === "ok" && countsMatch && allUploadChecksumsMatched && restoredUploadsCount === manifest.uploadFiles.length,
      backupId,
      isolatedDirectory: tempRestoreDir,
      restoredDatabaseIntegrity: restoredIntegrity,
      restoredTableCounts,
      restoredUploadsCount,
      allUploadChecksumsMatched,
      cleanedUp,
    };
  }

  public restoreBackupToPaths(backupId: string, targetDbPath: string, targetUploadsDir: string): {
    backupId: string;
    restoredDbPath: string;
    restoredUploadsDir: string;
    restoredFiles: number;
  } {
    const verification = this.verifyBackup(backupId);
    if (!verification.ok) {
      throw new Error(`Backup '${backupId}' failed integrity verification before restore.`);
    }

    const bundleDir = this.resolveBackupDir(backupId);
    const manifest: BackupManifest = JSON.parse(fs.readFileSync(path.join(bundleDir, "manifest.json"), "utf8"));

    fs.mkdirSync(path.dirname(targetDbPath), { recursive: true });
    fs.mkdirSync(targetUploadsDir, { recursive: true });

    // Remove stale WAL/SHM files next to target DB before replacing
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(`${targetDbPath}${suffix}`)) {
        fs.unlinkSync(`${targetDbPath}${suffix}`);
      }
    }
    fs.copyFileSync(path.join(bundleDir, manifest.databaseFile), targetDbPath);

    for (const uf of manifest.uploadFiles) {
      fs.copyFileSync(
        path.join(bundleDir, "uploads", uf.fileName),
        path.join(targetUploadsDir, uf.fileName)
      );
    }

    return {
      backupId,
      restoredDbPath: targetDbPath,
      restoredUploadsDir: targetUploadsDir,
      restoredFiles: manifest.uploadFiles.length,
    };
  }
}

export const databaseMaintenanceService = new DatabaseMaintenanceService();
