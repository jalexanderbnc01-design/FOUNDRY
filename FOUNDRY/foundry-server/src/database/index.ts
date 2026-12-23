/**
 * Foundry Education Server — Database Manager & Connection Layer
 * Supports relational transactions, schema versioning, and parameterized query execution.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config/index.js";

class DatabaseManager {
  private sqliteDb: DatabaseSync | null = null;
  private isInitialized = false;

  public async initialize(): Promise<void> {
    if (this.isInitialized) return;

    if (config.database.driver === "sqlite") {
      const dbPath = config.database.sqlitePath;
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      this.sqliteDb = new DatabaseSync(dbPath);
      // Enforce foreign key constraints and write-ahead logging
      this.sqliteDb.exec("PRAGMA foreign_keys = ON;");
      this.sqliteDb.exec("PRAGMA journal_mode = WAL;");
    } else {
      // In production PostgreSQL mode, pg Pool would connect here
      console.log(`[Database] PostgreSQL connection target: ${config.database.url}`);
    }

    this.isInitialized = true;
    console.log(`[Database] Initialized using driver: ${config.database.driver}`);
  }

  public getRawDb(): DatabaseSync {
    if (!this.sqliteDb) {
      throw new Error("Database not initialized. Call initialize() first.");
    }
    return this.sqliteDb;
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.sqliteDb) {
      const stmt = this.sqliteDb.prepare(sql);
      return stmt.all(...params) as T[];
    }
    throw new Error("Driver not connected");
  }

  public async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  public async execute(sql: string, params: any[] = []): Promise<{ changes: number }> {
    if (this.sqliteDb) {
      const stmt = this.sqliteDb.prepare(sql);
      const info = stmt.run(...params);
      return { changes: info.changes as number };
    }
    throw new Error("Driver not connected");
  }

  public async execRaw(sql: string): Promise<void> {
    if (this.sqliteDb) {
      this.sqliteDb.exec(sql);
      return;
    }
    throw new Error("Driver not connected");
  }

  public async transaction<T>(callback: () => Promise<T>): Promise<T> {
    if (this.sqliteDb) {
      this.sqliteDb.exec("BEGIN TRANSACTION;");
      try {
        const result = await callback();
        this.sqliteDb.exec("COMMIT;");
        return result;
      } catch (err) {
        this.sqliteDb.exec("ROLLBACK;");
        throw err;
      }
    }
    throw new Error("Driver not connected");
  }

  public async close(): Promise<void> {
    if (this.sqliteDb) {
      this.sqliteDb.close();
      this.sqliteDb = null;
      this.isInitialized = false;
    }
  }
}

export const db = new DatabaseManager();
