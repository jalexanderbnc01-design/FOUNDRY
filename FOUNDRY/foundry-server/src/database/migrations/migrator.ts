/**
 * Foundry Education Server — Database Migrator
 * Reads, verifies, and runs SQL migration scripts with version tracking.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(): Promise<{ applied: string[]; total: number }> {
  await db.initialize();

  // Create schema_migrations tracking table
  await db.execRaw(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = await db.query<{ id: string }>("SELECT id FROM schema_migrations ORDER BY applied_at ASC;");
  const appliedSet = new Set(appliedRows.map((r) => r.id));

  const migrationFiles = fs
    .readdirSync(__dirname)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const freshlyApplied: string[] = [];

  for (const file of migrationFiles) {
    if (!appliedSet.has(file)) {
      console.log(`[Migrator] Applying migration: ${file}`);
      const filePath = path.join(__dirname, file);
      const sql = fs.readFileSync(filePath, "utf-8");

      await db.transaction(async () => {
        await db.execRaw(sql);
        await db.execute("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?);", [file, Date.now()]);
      });

      freshlyApplied.push(file);
      console.log(`[Migrator] Successfully applied: ${file}`);
    }
  }

  return {
    applied: freshlyApplied,
    total: appliedSet.size + freshlyApplied.length,
  };
}

// Allow direct CLI invocation
if (process.argv[1] && process.argv[1].endsWith("migrator.ts")) {
  runMigrations()
    .then((res) => {
      console.log(`[Migrator] Migration process completed. Newly applied: ${res.applied.length}. Total: ${res.total}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[Migrator] Migration failed:", err);
      process.exit(1);
    });
}
