/**
 * Foundry Education Server — CLI Database Restore Tool (ES-F07)
 */
import path from "node:path";
import { config } from "../config/index.js";
import { databaseMaintenanceService } from "../services/database_maintenance.service.js";

async function main() {
  const backupId = process.argv[2];
  if (!backupId) {
    console.error("Usage: tsx src/scripts/db_restore.ts <backupId> [--verify-only]");
    process.exit(1);
  }

  const verifyOnly = process.argv.includes("--verify-only");
  if (verifyOnly) {
    const report = databaseMaintenanceService.testIsolatedRestore(backupId);
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  const res = databaseMaintenanceService.restoreBackupToPaths(
    backupId,
    path.resolve(config.database.sqlitePath),
    path.resolve(config.database.uploadsDir)
  );
  console.log(JSON.stringify({ ok: true, restored: res }, null, 2));
}

main().catch((err) => {
  console.error("[DB Restore CLI] Failed:", err);
  process.exit(1);
});
