/**
 * Foundry Education Server — CLI Database Backup & Integrity Verification Tool (ES-F07)
 */
import { db } from "../database/index.js";
import { databaseMaintenanceService } from "../services/database_maintenance.service.js";

async function main() {
  const label = process.argv[2] || "cli_manual";
  await db.initialize();

  const integrity = await databaseMaintenanceService.checkIntegrity();
  if (!integrity.ok) {
    throw new Error(`Database integrity check failed prior to backup: ${integrity.integrityCheck.join(", ")}`);
  }

  const manifest = await databaseMaintenanceService.createBackup(label);
  const verify = databaseMaintenanceService.verifyBackup(manifest.backupId);
  const isolated = databaseMaintenanceService.testIsolatedRestore(manifest.backupId);

  console.log(
    JSON.stringify(
      {
        ok: verify.ok && isolated.ok,
        backupId: manifest.backupId,
        databaseSizeBytes: manifest.databaseSizeBytes,
        uploadFiles: manifest.uploadFiles.length,
        verified: verify.ok,
        isolatedRestoreVerified: isolated.ok,
      },
      null,
      2
    )
  );

  await db.close();
}

main().catch((err) => {
  console.error("[DB Backup CLI] Failed:", err);
  process.exit(1);
});
