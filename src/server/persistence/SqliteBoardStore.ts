import { DatabaseSync, StatementSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { BoardElement } from "../../types";
import { BoardRecord, BoardStore } from "./BoardStore";

export const CURRENT_SCHEMA_VERSION = 3;

// Slate Edition (Wave 1 transfer from MORPH): application version recorded on
// every backup so restores can report provenance.
export const APP_VERSION = "1.1.0-slate-edition";

const DAILY_BACKUP_RETENTION = 14;
const WEEKLY_BACKUP_RETENTION = 8;

export interface BackupRecord {
  backupId: string;
  createdAt: number;
  reason: string;
  schemaVersion: number;
  applicationVersion: string;
  fileSize: number;
  integrityStatus: string;
  includedAssets: number;
}

export interface StorageHealth {
  databaseHealth: "HEALTHY" | "RECOVERY_REQUIRED";
  backupHealth: "HEALTHY" | "BACKUP_OVERDUE" | "WARNING";
  recoveryAvailability: "AVAILABLE" | "UNAVAILABLE";
  currentSchemaVersion: number | null;
}

// UI-STD-001 Phase 8 — durable save/recovery records. These are metadata and
// snapshots owned by the same SQLite store as boards and elements.
export interface BoardSaveState {
  boardId: string;
  revision: number;
  updatedAt: number;
}

export interface SaveOperationReceipt {
  operationId: string;
  boardId: string;
  kind: string;
  clientToken?: string | null;
  status: "processing" | "confirmed" | "failed" | "conflict";
  revision: number;
  baseRevision?: number | null;
  error?: string | null;
  createdAt: number;
  updatedAt: number;
  acknowledgedAt?: number | null;
}

export interface RecoveryDraftRecord {
  draftId: string;
  boardId: string;
  sessionId: string;
  status: "pending" | "recovered" | "discarded";
  baseRevision: number;
  revision: number;
  elements: BoardElement[];
  pendingOperations: unknown[];
  snapshotValid?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BoardCheckpointRecord {
  checkpointId: string;
  boardId: string;
  name: string;
  reason: string;
  revision: number;
  elementCount: number;
  relationshipCount: number;
  elements: BoardElement[];
  createdAt: number;
}

// Stepwise migrations: key N upgrades schema version N -> N+1. Each must be
// idempotent-safe because it runs inside a transaction with a version bump.
const SCHEMA_MIGRATIONS: Record<number, (db: DatabaseSync) => void> = {
  // v1 -> v2: verified backup ledger (Wave 1, ported from MORPH).
  1: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS whiteboard_backups (
        backup_id TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL,
        reason TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        application_version TEXT NOT NULL DEFAULT 'unknown',
        file_size INTEGER NOT NULL,
        integrity_status TEXT NOT NULL,
        backup_path TEXT NOT NULL,
        included_assets INTEGER NOT NULL DEFAULT 0
      );
    `);
  },
  // v2 -> v3: board-scoped save state, idempotent operation receipts,
  // durable recovery drafts, and restorable board checkpoints. All data stays
  // in the existing whiteboard SQLite database; no second save authority.
  2: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS board_save_state (
        board_id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS save_operation_receipts (
        operation_id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        client_token TEXT,
        status TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        base_revision INTEGER,
        error TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        acknowledged_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS recovery_drafts (
        draft_id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        status TEXT NOT NULL,
        base_revision INTEGER NOT NULL,
        revision INTEGER NOT NULL,
        elements_json TEXT NOT NULL,
        pending_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS board_checkpoints (
        checkpoint_id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        name TEXT NOT NULL,
        reason TEXT NOT NULL,
        revision INTEGER NOT NULL,
        element_count INTEGER NOT NULL,
        relationship_count INTEGER NOT NULL,
        elements_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_recovery_drafts_board ON recovery_drafts(board_id);
      CREATE INDEX IF NOT EXISTS idx_checkpoints_board ON board_checkpoints(board_id, created_at);
    `);
  },
};

export class SqliteBoardStore implements BoardStore {
  private dbPath: string;
  private db: DatabaseSync | null = null;
  private backupInFlight: Promise<BackupRecord> | null = null;
  private nextAutomaticBackupAt: number | null = null;
  private backupTimer: NodeJS.Timeout | null = null;

  // Cached prepared statements
  private stmtGetBoard: StatementSync | null = null;
  private stmtInsertBoard: StatementSync | null = null;
  private stmtUpdateBoardTitle: StatementSync | null = null;
  private stmtGetAllBoards: StatementSync | null = null;
  private stmtDeleteBoard: StatementSync | null = null;

  private stmtGetElements: StatementSync | null = null;
  private stmtGetElement: StatementSync | null = null;
  private stmtUpsertElement: StatementSync | null = null;
  private stmtDeleteElement: StatementSync | null = null;
  private stmtDeleteAllElements: StatementSync | null = null;

  constructor(customPath?: string) {
    this.dbPath =
      customPath ||
      path.join(process.cwd(), "data", "whiteboard", "whiteboard.sqlite");
  }

  public async initialize(): Promise<void> {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);

    // Optimize performance and enforce constraints
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA synchronous = NORMAL;");

    // Initialize base tables
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        schema_version INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS elements (
        id TEXT NOT NULL,
        board_id TEXT NOT NULL,
        type TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(board_id, id),
        FOREIGN KEY(board_id) REFERENCES boards(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_elements_board_id ON elements(board_id);
    `);

    // Check schema version
    this.verifyAndApplySchemaVersion();
    // Receipts left processing by a terminated process are retryable, never
    // treated as confirmed after a restart.
    await this.recoverInterruptedOperations();

    // Prepare statement caches
    this.stmtGetBoard = this.db.prepare(
      "SELECT id, title, created_at, updated_at, schema_version FROM boards WHERE id = ?"
    );
    this.stmtInsertBoard = this.db.prepare(
      "INSERT INTO boards (id, title, created_at, updated_at, schema_version) VALUES (?, ?, ?, ?, ?)"
    );
    this.stmtUpdateBoardTitle = this.db.prepare(
      "UPDATE boards SET title = ?, updated_at = ? WHERE id = ?"
    );
    this.stmtGetAllBoards = this.db.prepare(
      "SELECT id, title, created_at, updated_at, schema_version FROM boards ORDER BY updated_at DESC"
    );
    this.stmtDeleteBoard = this.db.prepare(
      "DELETE FROM boards WHERE id = ?"
    );

    this.stmtGetElements = this.db.prepare(
      "SELECT data_json FROM elements WHERE board_id = ? ORDER BY created_at ASC"
    );
    this.stmtGetElement = this.db.prepare(
      "SELECT data_json FROM elements WHERE board_id = ? AND id = ?"
    );
    this.stmtUpsertElement = this.db.prepare(`
      INSERT INTO elements (id, board_id, type, data_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(board_id, id) DO UPDATE SET
        type = excluded.type,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `);
    this.stmtDeleteElement = this.db.prepare(
      "DELETE FROM elements WHERE board_id = ? AND id = ?"
    );
    this.stmtDeleteAllElements = this.db.prepare(
      "DELETE FROM elements WHERE board_id = ?"
    );
  }

  private verifyAndApplySchemaVersion(): void {
    if (!this.db) throw new Error("Database not initialized");

    const getMeta = this.db.prepare(
      "SELECT value FROM schema_meta WHERE key = 'schema_version'"
    );
    const row = getMeta.get() as { value?: string } | undefined;

    if (!row || !row.value) {
      // Fresh database: apply every migration from empty, then stamp the version.
      for (let v = 1; v <= CURRENT_SCHEMA_VERSION; v++) {
        SCHEMA_MIGRATIONS[v]?.(this.db);
      }
      const setMeta = this.db.prepare(
        "INSERT INTO schema_meta (key, value) VALUES ('schema_version', ?)"
      );
      setMeta.run(String(CURRENT_SCHEMA_VERSION));
      return;
    }

    const storedVersion = parseInt(row.value, 10);
    if (storedVersion > CURRENT_SCHEMA_VERSION) {
      // Refuse to open a database written by a newer FOUNDRY: halting is safer
      // than silently corrupting student data (contract from MORPH).
      throw new Error(
        `Unsupported newer database schema version ${storedVersion} (maximum supported is ${CURRENT_SCHEMA_VERSION}). Halting to prevent data corruption.`
      );
    }

    // Stepwise migration path: apply each pending migration in order.
    for (let v = storedVersion; v < CURRENT_SCHEMA_VERSION; v++) {
      const migration = SCHEMA_MIGRATIONS[v];
      if (!migration) continue;
      this.db.exec("BEGIN IMMEDIATE;");
      try {
        migration(this.db);
        this.db
          .prepare("UPDATE schema_meta SET value = ? WHERE key = 'schema_version'")
          .run(String(v + 1));
        this.db.exec("COMMIT;");
        console.log(
          `[SqliteBoardStore] Migrated database schema ${v} -> ${v + 1}.`
        );
      } catch (err) {
        this.db.exec("ROLLBACK;");
        throw err;
      }
    }
  }

  public async getBoard(boardId: string): Promise<BoardRecord | null> {
    if (!this.stmtGetBoard) throw new Error("Store not initialized");
    const row = this.stmtGetBoard.get(boardId) as any;
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      created_at: Number(row.created_at),
      updated_at: Number(row.updated_at),
      schema_version: Number(row.schema_version),
    };
  }

  public async createBoard(board: BoardRecord): Promise<void> {
    if (!this.stmtInsertBoard) throw new Error("Store not initialized");
    this.stmtInsertBoard.run(
      board.id,
      board.title,
      board.created_at || Date.now(),
      board.updated_at || Date.now(),
      board.schema_version || CURRENT_SCHEMA_VERSION
    );
  }

  public async updateBoard(
    boardId: string,
    patch: Partial<BoardRecord>
  ): Promise<void> {
    if (!this.db || !this.stmtUpdateBoardTitle)
      throw new Error("Store not initialized");
    if (patch.title !== undefined) {
      this.stmtUpdateBoardTitle.run(patch.title, Date.now(), boardId);
    }
  }

  public async getAllBoards(): Promise<BoardRecord[]> {
    if (!this.stmtGetAllBoards) throw new Error("Store not initialized");
    const rows = this.stmtGetAllBoards.all() as any[];
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      created_at: Number(r.created_at),
      updated_at: Number(r.updated_at),
      schema_version: Number(r.schema_version),
    }));
  }

  public async deleteBoard(boardId: string): Promise<void> {
    if (!this.stmtDeleteBoard) throw new Error("Store not initialized");
    this.stmtDeleteBoard.run(boardId);
    // Phase 8: board-scoped recovery/history data must not leak across boards
    // or remain as orphaned storage after a board is deleted.
    if (this.db) {
      for (const table of ["board_save_state", "save_operation_receipts", "recovery_drafts", "board_checkpoints"]) {
        this.db.prepare(`DELETE FROM ${table} WHERE board_id = ?`).run(boardId);
      }
    }
  }

  public async getElements(boardId: string): Promise<BoardElement[]> {
    if (!this.stmtGetElements) throw new Error("Store not initialized");
    const rows = this.stmtGetElements.all(boardId) as { data_json: string }[];
    const result: BoardElement[] = [];
    for (const r of rows) {
      try {
        result.push(JSON.parse(r.data_json));
      } catch (e) {
        console.error("Failed to parse element JSON from database:", e);
      }
    }
    return result;
  }

  public async getElement(
    boardId: string,
    elementId: string
  ): Promise<BoardElement | null> {
    if (!this.stmtGetElement) throw new Error("Store not initialized");
    const row = this.stmtGetElement.get(boardId, elementId) as
      | { data_json: string }
      | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.data_json);
    } catch {
      return null;
    }
  }

  public async createElement(
    boardId: string,
    element: BoardElement
  ): Promise<void> {
    if (!this.stmtUpsertElement) throw new Error("Store not initialized");
    const now = Date.now();
    this.stmtUpsertElement.run(
      element.id,
      boardId,
      element.type || "shape",
      JSON.stringify(element),
      now,
      now
    );
  }

  public async updateElement(
    boardId: string,
    element: BoardElement
  ): Promise<void> {
    if (!this.stmtUpsertElement) throw new Error("Store not initialized");
    const now = Date.now();
    this.stmtUpsertElement.run(
      element.id,
      boardId,
      element.type || "shape",
      JSON.stringify(element),
      now,
      now
    );
  }

  public async batchUpdateElements(
    boardId: string,
    elements: BoardElement[]
  ): Promise<void> {
    if (!this.db || !this.stmtUpsertElement)
      throw new Error("Store not initialized");
    if (elements.length === 0) return;

    this.db.exec("BEGIN;");
    try {
      const now = Date.now();
      for (const el of elements) {
        this.stmtUpsertElement.run(
          el.id,
          boardId,
          el.type || "shape",
          JSON.stringify(el),
          now,
          now
        );
      }
      this.db.exec("COMMIT;");
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  public async deleteElement(
    boardId: string,
    elementId: string
  ): Promise<void> {
    if (!this.stmtDeleteElement) throw new Error("Store not initialized");
    this.stmtDeleteElement.run(boardId, elementId);
  }

  public async batchDeleteElements(
    boardId: string,
    elementIds: string[]
  ): Promise<void> {
    if (!this.db || !this.stmtDeleteElement)
      throw new Error("Store not initialized");
    if (elementIds.length === 0) return;

    this.db.exec("BEGIN;");
    try {
      for (const id of elementIds) {
        this.stmtDeleteElement.run(boardId, id);
      }
      this.db.exec("COMMIT;");
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  public async replaceBoardElements(
    boardId: string,
    elements: BoardElement[]
  ): Promise<void> {
    if (!this.db || !this.stmtDeleteAllElements || !this.stmtUpsertElement) {
      throw new Error("Store not initialized");
    }

    this.db.exec("BEGIN;");
    try {
      this.stmtDeleteAllElements.run(boardId);
      const now = Date.now();
      for (const el of elements) {
        this.stmtUpsertElement.run(
          el.id,
          boardId,
          el.type || "shape",
          JSON.stringify(el),
          now,
          now
        );
      }
      this.db.exec("COMMIT;");
    } catch (err) {
      this.db.exec("ROLLBACK;");
      throw err;
    }
  }

  // ------------------------------------------------------------------
  // Wave 1 transfer from MORPH: verified backups, retention, integrity,
  // guarded restore, storage health. Logic adapted from Slate's
  // collaborative-whiteboard-service.js (proven reference implementation).
  // ------------------------------------------------------------------

  public async createBackup(reason = "manual"): Promise<BackupRecord> {
    // node:sqlite is synchronous, so the backup itself runs to completion
    // atomically; the promise wrapper keeps concurrent callers shared.
    if (this.backupInFlight) return this.backupInFlight;
    const inFlight = Promise.resolve(this._createBackup(reason));
    this.backupInFlight = inFlight;
    try {
      return await inFlight;
    } finally {
      this.backupInFlight = null;
    }
  }

  private _createBackup(reason = "manual"): BackupRecord {
    if (!this.db) throw new Error("STORE_NOT_INITIALIZED");
    const backupDir = path.join(path.dirname(this.dbPath), "backups");
    fs.mkdirSync(backupDir, { recursive: true });
    const safeReason = String(reason).replace(/[^a-z0-9_-]/gi, "-").slice(0, 40) || "manual";
    const backupId = `wb_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const backupPath = path.join(backupDir, `${backupId}-${safeReason}.sqlite`);
    this.db.exec("PRAGMA wal_checkpoint(FULL);");
    const escapedPath = backupPath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escapedPath}';`);
    const verification = this.verifyBackupFile(backupPath);
    if (verification.integrityStatus !== "ok" || verification.schemaVersion > CURRENT_SCHEMA_VERSION) {
      try { fs.rmSync(backupPath, { force: true }); } catch { /* best effort */ }
      const err = new Error("BACKUP_VERIFICATION_FAILED") as Error & { code: string };
      err.code = "BACKUP_VERIFICATION_FAILED";
      throw err;
    }
    const record: BackupRecord & { backupPath: string } = {
      backupId,
      createdAt: Date.now(),
      reason: safeReason,
      schemaVersion: verification.schemaVersion,
      applicationVersion: APP_VERSION,
      fileSize: fs.statSync(backupPath).size,
      integrityStatus: verification.integrityStatus,
      includedAssets: verification.includedAssets,
      backupPath,
    };
    this.db
      .prepare(
        `INSERT INTO whiteboard_backups
        (backup_id, created_at, reason, schema_version, application_version, file_size, integrity_status, backup_path, included_assets)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.backupId, record.createdAt, record.reason, record.schemaVersion,
        record.applicationVersion, record.fileSize, record.integrityStatus,
        record.backupPath, record.includedAssets
      );
    fs.writeFileSync(`${backupPath}.json`, JSON.stringify(record, null, 2), "utf8");
    this.pruneBackups();
    return record;
  }

  public verifyBackupFile(backupPath: string): {
    integrityStatus: "ok" | "failed";
    schemaVersion: number;
    boardCount: number;
    elementCount: number;
    includedAssets: number;
  } {
    let backupDb: DatabaseSync;
    try {
      backupDb = new DatabaseSync(backupPath, { readOnly: true });
    } catch {
      // A file SQLite cannot even open is corrupt by definition.
      return { integrityStatus: "failed", schemaVersion: 0, boardCount: 0, elementCount: 0, includedAssets: 0 };
    }
    try {
      const integrity = backupDb.prepare("PRAGMA integrity_check").get() as any;
      const schema = backupDb
        .prepare("SELECT value FROM schema_meta WHERE key = 'schema_version'")
        .get() as any;
      const counts = backupDb
        .prepare(
          "SELECT (SELECT COUNT(*) FROM boards) AS boards, (SELECT COUNT(*) FROM elements) AS elements"
        )
        .get() as any;
      return {
        integrityStatus:
          String(integrity?.integrity_check || "").toLowerCase() === "ok" ? "ok" : "failed",
        schemaVersion: Number(schema?.value || 0),
        boardCount: Number(counts?.boards || 0),
        elementCount: Number(counts?.elements || 0),
        includedAssets: Number(
          (backupDb.prepare("SELECT COUNT(*) AS count FROM elements WHERE type IN ('html', 'image')").get() as any)?.count || 0
        ),
      };
    } catch {
      return { integrityStatus: "failed", schemaVersion: 0, boardCount: 0, elementCount: 0, includedAssets: 0 };
    } finally {
      backupDb.close();
    }
  }

  public listBackups(): BackupRecord[] {
    if (!this.db) return [];
    const rows = this.db
      .prepare(
        `SELECT backup_id, created_at, reason, schema_version, file_size,
        application_version, integrity_status, backup_path, included_assets
        FROM whiteboard_backups ORDER BY created_at DESC`
      )
      .all() as any[];
    return rows
      .filter((row) => fs.existsSync(row.backup_path))
      .map((row) => ({
        backupId: row.backup_id,
        createdAt: Number(row.created_at),
        reason: row.reason,
        schemaVersion: Number(row.schema_version),
        applicationVersion: row.application_version || "unknown",
        fileSize: Number(row.file_size),
        integrityStatus: row.integrity_status,
        includedAssets: Number(row.included_assets),
      }));
  }

  public getLastDailyBoundary(now = new Date()): number {
    const boundary = new Date(now);
    boundary.setHours(2, 0, 0, 0);
    if (boundary > now) boundary.setDate(boundary.getDate() - 1);
    return boundary.getTime();
  }

  public getStorageHealth(backups: BackupRecord[] = this.listBackups()): StorageHealth {
    if (!this.db) {
      return {
        databaseHealth: "RECOVERY_REQUIRED",
        backupHealth: "WARNING",
        recoveryAvailability: backups.length ? "AVAILABLE" : "UNAVAILABLE",
        currentSchemaVersion: null,
      };
    }
    try {
      const integrity = this.db.prepare("PRAGMA quick_check").get() as any;
      const schema = this.db
        .prepare("SELECT value FROM schema_meta WHERE key = 'schema_version'")
        .get() as any;
      const databaseHealth =
        String(integrity?.quick_check || "").toLowerCase() === "ok" &&
        Number(schema?.value || 0) <= CURRENT_SCHEMA_VERSION
          ? "HEALTHY"
          : "RECOVERY_REQUIRED";
      const last = backups.find((item) => item.integrityStatus === "ok");
      const backupHealth =
        last && last.createdAt >= this.getLastDailyBoundary() ? "HEALTHY" : "BACKUP_OVERDUE";
      return {
        databaseHealth,
        backupHealth,
        recoveryAvailability: backups.length ? "AVAILABLE" : "UNAVAILABLE",
        currentSchemaVersion: Number(schema?.value || 0),
      };
    } catch {
      return {
        databaseHealth: "RECOVERY_REQUIRED",
        backupHealth: "WARNING",
        recoveryAvailability: backups.length ? "AVAILABLE" : "UNAVAILABLE",
        currentSchemaVersion: null,
      };
    }
  }

  public pruneBackups(): void {
    const backups = this.listBackups();
    if (!this.db) return;
    const daily = backups.filter((item) => !item.reason.includes("weekly"));
    const weekly = backups.filter((item) => item.reason.includes("weekly"));
    const keep = new Set(
      [
        ...daily.slice(0, DAILY_BACKUP_RETENTION).map((item) => item.backupId),
        ...weekly.slice(0, WEEKLY_BACKUP_RETENTION).map((item) => item.backupId),
        backups.find((item) => item.integrityStatus === "ok")?.backupId,
      ].filter(Boolean) as string[]
    );
    for (const item of backups) {
      if (keep.has(item.backupId)) continue;
      const row = this.db
        .prepare("SELECT backup_path FROM whiteboard_backups WHERE backup_id = ?")
        .get(item.backupId) as any;
      try {
        fs.rmSync(row?.backup_path, { force: true });
        fs.rmSync(`${row?.backup_path}.json`, { force: true });
      } catch { /* best effort */ }
      this.db.prepare("DELETE FROM whiteboard_backups WHERE backup_id = ?").run(item.backupId);
    }
  }

  public getBackupStatus() {
    const backups = this.listBackups();
    const last = backups.find((item) => item.integrityStatus === "ok") || null;
    const storageBytes = backups.reduce((sum, item) => sum + item.fileSize, 0);
    const health = this.getStorageHealth(backups);
    return {
      enabled: true,
      frequency: "daily",
      lastBackup: last,
      nextBackupAt: this.nextAutomaticBackupAt,
      status:
        health.databaseHealth === "RECOVERY_REQUIRED"
          ? "RECOVERY_REQUIRED"
          : health.backupHealth === "BACKUP_OVERDUE"
            ? "BACKUP_OVERDUE"
            : last
              ? "ACTIVE"
              : "WAITING_FOR_FIRST_BACKUP",
      storageBytes,
      backupCount: backups.length,
      databasePath: this.dbPath,
      backupDirectory: path.join(path.dirname(this.dbPath), "backups"),
      databaseHealth: health.databaseHealth,
      backupHealth: health.backupHealth,
      lastVerifiedBackup: last,
      currentSchemaVersion: health.currentSchemaVersion,
      recoveryAvailability: health.recoveryAvailability,
      applicationVersion: APP_VERSION,
    };
  }

  /** Pre-update gate: report compatibility and create a verified recovery point. */
  public async prepareForUpdate() {
    const before = this.getBackupStatus();
    const dependencies = { sqlite: Boolean(this.db), filesystem: fs.existsSync(path.dirname(this.dbPath)) };
    const migrationRequired = (before.currentSchemaVersion ?? CURRENT_SCHEMA_VERSION) < CURRENT_SCHEMA_VERSION;
    if (before.databaseHealth !== "HEALTHY" || !dependencies.sqlite || !dependencies.filesystem) {
      return { ready: false, applicationVersion: APP_VERSION, currentSchemaVersion: before.currentSchemaVersion, supportedSchemaVersion: CURRENT_SCHEMA_VERSION, migrationRequired, dependencies, recoveryAvailability: before.recoveryAvailability, integrityStatus: before.databaseHealth, backup: null };
    }
    const backup = await this.createBackup(migrationRequired ? "before-migration" : "before-update");
    const after = this.getBackupStatus();
    return { ready: after.databaseHealth === "HEALTHY" && backup.integrityStatus === "ok", applicationVersion: APP_VERSION, currentSchemaVersion: after.currentSchemaVersion, supportedSchemaVersion: CURRENT_SCHEMA_VERSION, migrationRequired, dependencies, recoveryAvailability: after.recoveryAvailability, integrityStatus: after.databaseHealth, backup };
  }

  public async restoreBackup(backupId: string) {
    if (!this.db) throw new Error("STORE_NOT_INITIALIZED");
    const row = this.db
      .prepare("SELECT backup_id, backup_path FROM whiteboard_backups WHERE backup_id = ?")
      .get(backupId) as any;
    if (!row || !fs.existsSync(row.backup_path)) {
      const err = new Error("BACKUP_NOT_FOUND") as Error & { code: string };
      err.code = "BACKUP_NOT_FOUND";
      throw err;
    }
    // Rollback protection: never restore from an unverified or newer-schema file.
    const verification = this.verifyBackupFile(row.backup_path);
    if (verification.integrityStatus !== "ok" || verification.schemaVersion > CURRENT_SCHEMA_VERSION) {
      const err = new Error("BACKUP_INCOMPATIBLE") as Error & { code: string };
      err.code = "BACKUP_INCOMPATIBLE";
      throw err;
    }
    // Safety net: snapshot the current (possibly broken) database first.
    await this.createBackup("before-restore");
    const stagePath = `${this.dbPath}.restore-${Date.now()}`;
    const safetyPath = `${this.dbPath}.pre-restore-${Date.now()}`;
    try {
      this.db.close();
      this.db = null;
      fs.copyFileSync(row.backup_path, stagePath);
      for (const suffix of ["", "-wal", "-shm"]) {
        try { fs.renameSync(`${this.dbPath}${suffix}`, `${safetyPath}${suffix}`); } catch { /* optional */ }
      }
      fs.renameSync(stagePath, this.dbPath);
      await this.initialize();
      console.log(`[SqliteBoardStore] Restored backup ${backupId} (boards: ${verification.boardCount}, elements: ${verification.elementCount}).`);
    } catch (error) {
      // Rollback: put the previous database back in place.
      try { if (this.db) this.db.close(); } catch { /* best effort */ }
      this.db = null;
      try { fs.rmSync(this.dbPath, { force: true }); } catch { /* best effort */ }
      try { fs.renameSync(safetyPath, this.dbPath); } catch { /* best effort */ }
      await this.initialize();
      throw error;
    }
    return this.getBackupStatus();
  }

  // Daily 02:00 schedule with catch-up after downtime (ported from MORPH).
  public scheduleAutomaticBackups(): void {
    if (this.backupTimer) clearTimeout(this.backupTimer);
    const now = new Date();
    const next = new Date(now);
    next.setHours(2, 0, 0, 0);
    const missedBoundary = new Date(now);
    missedBoundary.setHours(2, 0, 0, 0);
    if (missedBoundary > now) missedBoundary.setDate(missedBoundary.getDate() - 1);
    if (next <= now) next.setDate(next.getDate() + 1);
    this.nextAutomaticBackupAt = next.getTime();
    const backups = this.listBackups();
    const lastVerified = backups.find((item) => item.integrityStatus === "ok");
    if (!lastVerified || lastVerified.createdAt < missedBoundary.getTime()) {
      this.createBackup("daily-catch-up")
        .then(() => console.log("[BoardBackup] Catch-up verified backup completed after a missed schedule."))
        .catch((error) => console.error("[BoardBackup] Catch-up backup failed:", error?.message || error));
    }
    const delay = Math.max(1000, next.getTime() - Date.now());
    this.backupTimer = setTimeout(() => {
      this.createBackup("daily")
        .then(() => console.log("[BoardBackup] Daily verified backup completed."))
        .catch((error) => console.error("[BoardBackup] Daily backup failed:", error?.message || error))
        .finally(() => this.scheduleAutomaticBackups());
    }, delay);
    this.backupTimer.unref?.();
  }

  // ------------------------------------------------------------------
  // UI-STD-001 Phase 8 — save state, recovery drafts and checkpoints.
  // All methods use this store's existing SQLite connection. Board content
  // remains canonical in `elements`; snapshots are only version/recovery data.
  // ------------------------------------------------------------------
  private requireDb(): DatabaseSync {
    if (!this.db) throw new Error("Store not initialized");
    return this.db;
  }

  public async getBoardSaveState(boardId: string): Promise<BoardSaveState> {
    const db = this.requireDb();
    const row = db.prepare("SELECT revision, updated_at FROM board_save_state WHERE board_id = ?").get(boardId) as any;
    return {
      boardId,
      revision: Number(row?.revision || 0),
      updatedAt: Number(row?.updated_at || 0),
    };
  }

  /** Called inside the server's per-board write lock. */
  public async advanceBoardRevision(boardId: string): Promise<number> {
    const db = this.requireDb();
    const current = await this.getBoardSaveState(boardId);
    const revision = current.revision + 1;
    const now = Date.now();
    db.prepare(`
      INSERT INTO board_save_state (board_id, revision, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(board_id) DO UPDATE SET revision = excluded.revision, updated_at = excluded.updated_at
    `).run(boardId, revision, now);
    return revision;
  }

  public async beginSaveOperation(input: {
    operationId: string;
    boardId: string;
    kind: string;
    clientToken?: string | null;
    baseRevision?: number | null;
  }): Promise<{ disposition: "created" | "confirmed" | "processing" | "conflict"; receipt: SaveOperationReceipt | null }> {
    const db = this.requireDb();
    const row = db.prepare("SELECT * FROM save_operation_receipts WHERE operation_id = ?").get(input.operationId) as any;
    const mapReceipt = (r: any): SaveOperationReceipt => ({
      operationId: r.operation_id,
      boardId: r.board_id,
      kind: r.kind,
      clientToken: r.client_token,
      status: r.status,
      revision: Number(r.revision || 0),
      baseRevision: r.base_revision === null || r.base_revision === undefined ? null : Number(r.base_revision),
      error: r.error || null,
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      acknowledgedAt: r.acknowledged_at ? Number(r.acknowledged_at) : null,
    });
    if (row) {
      const receipt = mapReceipt(row);
      if (receipt.boardId !== input.boardId) return { disposition: "conflict", receipt };
      if (receipt.status === "confirmed") return { disposition: "confirmed", receipt };
      if (receipt.status === "processing") return { disposition: "processing", receipt };
      const now = Date.now();
      db.prepare(`
        UPDATE save_operation_receipts
        SET status = 'processing', kind = ?, client_token = ?, base_revision = ?, error = NULL,
            revision = 0, updated_at = ?, acknowledged_at = NULL
        WHERE operation_id = ?
      `).run(input.kind, input.clientToken || null, input.baseRevision ?? null, now, input.operationId);
      return { disposition: "created", receipt: { ...receipt, status: "processing", error: null } };
    }
    const now = Date.now();
    db.prepare(`
      INSERT INTO save_operation_receipts
      (operation_id, board_id, kind, client_token, status, revision, base_revision, error, created_at, updated_at, acknowledged_at)
      VALUES (?, ?, ?, ?, 'processing', 0, ?, NULL, ?, ?, NULL)
    `).run(input.operationId, input.boardId, input.kind, input.clientToken || null, input.baseRevision ?? null, now, now);
    return { disposition: "created", receipt: null };
  }

  public async completeSaveOperation(
    operationId: string,
    status: "confirmed" | "failed" | "conflict",
    revision: number,
    error?: string | null,
  ): Promise<void> {
    const db = this.requireDb();
    const now = Date.now();
    db.prepare(`
      UPDATE save_operation_receipts
      SET status = ?, revision = ?, error = ?, updated_at = ?,
          acknowledged_at = CASE WHEN ? = 'confirmed' THEN ? ELSE acknowledged_at END
      WHERE operation_id = ?
    `).run(status, revision, error || null, now, status, status === "confirmed" ? now : null, operationId);
  }

  public async getSaveOperation(operationId: string): Promise<SaveOperationReceipt | null> {
    const row = this.requireDb().prepare("SELECT * FROM save_operation_receipts WHERE operation_id = ?").get(operationId) as any;
    if (!row) return null;
    return {
      operationId: row.operation_id,
      boardId: row.board_id,
      kind: row.kind,
      clientToken: row.client_token,
      status: row.status,
      revision: Number(row.revision || 0),
      baseRevision: row.base_revision === null || row.base_revision === undefined ? null : Number(row.base_revision),
      error: row.error || null,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      acknowledgedAt: row.acknowledged_at ? Number(row.acknowledged_at) : null,
    };
  }

  public async getSaveOperationStats(boardId: string): Promise<{
    pendingOperations: number;
    failedOperations: number;
    lastAcknowledgment: number | null;
    lastSaveError: string | null;
  }> {
    const rows = this.requireDb().prepare(`
      SELECT status, error, acknowledged_at, updated_at FROM save_operation_receipts WHERE board_id = ?
    `).all(boardId) as any[];
    // Pending means genuinely in flight: a receipt still in 'processing'. Failed and conflict receipts are
    // rejected saves that the client may retry; they are counted once, as failures, not as pending.
    const pendingOperations = rows.filter((row) => row.status === "processing").length;
    const failedOperations = rows.filter((row) => row.status === "failed" || row.status === "conflict").length;
    const acknowledged = rows.filter((row) => row.acknowledged_at).map((row) => Number(row.acknowledged_at));
    const errors = rows.filter((row) => row.error).sort((a, b) => Number(b.updated_at) - Number(a.updated_at));
    return {
      pendingOperations,
      failedOperations,
      lastAcknowledgment: acknowledged.length ? Math.max(...acknowledged) : null,
      lastSaveError: errors.length ? String(errors[0].error) : null,
    };
  }

  /** A processing receipt left by a terminated process is retryable, never confirmed. */
  public async recoverInterruptedOperations(): Promise<number> {
    const result = this.requireDb().prepare("UPDATE save_operation_receipts SET status = 'failed', error = 'Interrupted before acknowledgment', updated_at = ? WHERE status = 'processing'").run(Date.now());
    return Number(result.changes || 0);
  }

  public async createCheckpoint(input: {
    boardId: string;
    name: string;
    reason: string;
    revision: number;
    elements: BoardElement[];
    retention?: number;
  }): Promise<BoardCheckpointRecord> {
    const db = this.requireDb();
    const now = Date.now();
    const checkpoint: BoardCheckpointRecord = {
      checkpointId: `cp_${now}_${crypto.randomBytes(5).toString("hex")}`,
      boardId: input.boardId,
      name: input.name.trim() || `Checkpoint ${new Date(now).toLocaleString()}`,
      reason: input.reason || "manual",
      revision: input.revision,
      elementCount: input.elements.length,
      relationshipCount: input.elements.filter((el) => el.type === "connector" && (el.startBinding || el.endBinding)).length,
      elements: input.elements.map((el) => structuredClone(el)),
      createdAt: now,
    };
    db.prepare(`
      INSERT INTO board_checkpoints
      (checkpoint_id, board_id, name, reason, revision, element_count, relationship_count, elements_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      checkpoint.checkpointId, checkpoint.boardId, checkpoint.name, checkpoint.reason,
      checkpoint.revision, checkpoint.elementCount, checkpoint.relationshipCount,
      JSON.stringify(checkpoint.elements), checkpoint.createdAt,
    );
    await this.pruneCheckpoints(input.boardId, input.retention || 20);
    return checkpoint;
  }

  public async listCheckpoints(boardId: string, limit = 50): Promise<BoardCheckpointRecord[]> {
    const rows = this.requireDb().prepare(`
      SELECT checkpoint_id, board_id, name, reason, revision, element_count, relationship_count, created_at
      FROM board_checkpoints WHERE board_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(boardId, limit) as any[];
    return rows.map((row) => ({
      checkpointId: row.checkpoint_id,
      boardId: row.board_id,
      name: row.name,
      reason: row.reason,
      revision: Number(row.revision),
      elementCount: Number(row.element_count),
      relationshipCount: Number(row.relationship_count),
      elements: [],
      createdAt: Number(row.created_at),
    }));
  }

  public async getCheckpoint(checkpointId: string): Promise<BoardCheckpointRecord | null> {
    const row = this.requireDb().prepare("SELECT * FROM board_checkpoints WHERE checkpoint_id = ?").get(checkpointId) as any;
    if (!row) return null;
    let elements: BoardElement[] = [];
    try { elements = JSON.parse(row.elements_json); } catch {
      const error = new Error("CHECKPOINT_CORRUPT") as Error & { code: string };
      error.code = "CHECKPOINT_CORRUPT";
      throw error;
    }
    return {
      checkpointId: row.checkpoint_id,
      boardId: row.board_id,
      name: row.name,
      reason: row.reason,
      revision: Number(row.revision),
      elementCount: Number(row.element_count),
      relationshipCount: Number(row.relationship_count),
      elements,
      createdAt: Number(row.created_at),
    };
  }

  public async pruneCheckpoints(boardId: string, retention = 20): Promise<void> {
    const keep = Math.max(1, Math.min(100, Math.floor(retention)));
    const rows = this.requireDb().prepare(`
      SELECT checkpoint_id FROM board_checkpoints WHERE board_id = ? ORDER BY created_at DESC
    `).all(boardId) as any[];
    if (rows.length <= keep) return;
    const remove = rows.slice(keep).map((row) => row.checkpoint_id);
    const stmt = this.requireDb().prepare("DELETE FROM board_checkpoints WHERE checkpoint_id = ?");
    remove.forEach((id) => stmt.run(id));
  }

  public async saveRecoveryDraft(input: {
    draftId?: string;
    boardId: string;
    sessionId: string;
    baseRevision: number;
    revision: number;
    elements: BoardElement[];
    pendingOperations: unknown[];
  }): Promise<RecoveryDraftRecord> {
    const db = this.requireDb();
    if (input.draftId) {
      const owner = db.prepare("SELECT board_id FROM recovery_drafts WHERE draft_id = ?").get(input.draftId) as any;
      if (owner && owner.board_id !== input.boardId) {
        const error = new Error("RECOVERY_DRAFT_BOARD_MISMATCH") as Error & { code: string };
        error.code = "RECOVERY_DRAFT_BOARD_MISMATCH";
        throw error;
      }
    }
    const now = Date.now();
    const existing = input.draftId
      ? db.prepare("SELECT draft_id, created_at FROM recovery_drafts WHERE draft_id = ? AND board_id = ?").get(input.draftId, input.boardId) as any
      : null;
    const draft: RecoveryDraftRecord = {
      draftId: existing?.draft_id || `draft_${now}_${crypto.randomBytes(5).toString("hex")}`,
      boardId: input.boardId,
      sessionId: input.sessionId,
      status: "pending",
      baseRevision: input.baseRevision,
      revision: input.revision,
      elements: input.elements.map((el) => structuredClone(el)),
      pendingOperations: input.pendingOperations,
      createdAt: existing ? Number(existing.created_at) : now,
      updatedAt: now,
    };
    db.prepare(`
      INSERT INTO recovery_drafts
      (draft_id, board_id, session_id, status, base_revision, revision, elements_json, pending_json, created_at, updated_at)
      VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
      ON CONFLICT(draft_id) DO UPDATE SET
        session_id = excluded.session_id, status = 'pending', base_revision = excluded.base_revision,
        revision = excluded.revision, elements_json = excluded.elements_json,
        pending_json = excluded.pending_json, updated_at = excluded.updated_at
    `).run(
      draft.draftId, draft.boardId, draft.sessionId, draft.baseRevision, draft.revision,
      JSON.stringify(draft.elements), JSON.stringify(draft.pendingOperations), draft.createdAt, draft.updatedAt,
    );
    return draft;
  }

  private mapRecoveryDraft(row: any): RecoveryDraftRecord {
    let elements: BoardElement[] = [];
    let pendingOperations: unknown[] = [];
    let snapshotValid = true;
    try { elements = JSON.parse(row.elements_json); } catch { snapshotValid = false; }
    try { pendingOperations = JSON.parse(row.pending_json); } catch { /* pending metadata is not needed for a full-snapshot recovery */ }
    return {
      draftId: row.draft_id,
      boardId: row.board_id,
      sessionId: row.session_id,
      status: row.status,
      baseRevision: Number(row.base_revision),
      revision: Number(row.revision),
      elements,
      pendingOperations,
      snapshotValid,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  public async getRecoveryDraft(draftId: string): Promise<RecoveryDraftRecord | null> {
    const row = this.requireDb().prepare("SELECT * FROM recovery_drafts WHERE draft_id = ?").get(draftId) as any;
    return row ? this.mapRecoveryDraft(row) : null;
  }

  public async listRecoveryDrafts(boardId?: string, sessionId?: string): Promise<RecoveryDraftRecord[]> {
    const clauses: string[] = [];
    const params: string[] = [];
    if (boardId) { clauses.push("board_id = ?"); params.push(boardId); }
    if (sessionId) { clauses.push("session_id = ?"); params.push(sessionId); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.requireDb().prepare(`SELECT * FROM recovery_drafts ${where} ORDER BY updated_at DESC LIMIT 100`).all(...params) as any[];
    return rows.map((row) => this.mapRecoveryDraft(row));
  }

  public async setRecoveryDraftStatus(draftId: string, status: "pending" | "recovered" | "discarded"): Promise<void> {
    this.requireDb().prepare("UPDATE recovery_drafts SET status = ?, updated_at = ? WHERE draft_id = ?").run(status, Date.now(), draftId);
  }

  public async deleteRecoveryDraft(draftId: string): Promise<void> {
    this.requireDb().prepare("DELETE FROM recovery_drafts WHERE draft_id = ?").run(draftId);
  }

  public async close(): Promise<void> {
    if (this.backupTimer) clearTimeout(this.backupTimer);
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
