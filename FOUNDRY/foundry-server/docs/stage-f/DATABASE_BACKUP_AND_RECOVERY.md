# DATABASE BACKUP & DISASTER RECOVERY
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Overview & Architecture

The Foundry Education Server relies on SQLite running in Write-Ahead Logging (WAL) mode as its authoritative database engine. The backup and recovery subsystem provides:
- **Zero-Downtime Hot Backups**: Uses SQLite's atomic `VACUUM INTO` command, capturing a consistent snapshot without interrupting active readers or writers.
- **Archive Bundling**: Packages the database snapshot, manifest metadata, and storage records into timestamped backup archives.
- **Cryptographic Tamper Verification**: Computes SHA-256 digests upon creation and validates them prior to any restore operation.
- **Isolated Sandbox Restore Verification**: Restores are executed first in a temporary, isolated environment where `PRAGMA integrity_check` and `PRAGMA foreign_key_check` validate database consistency before replacing production data.
- **Multi-Interface Control**: Available via Admin REST API endpoints and command-line maintenance scripts.

---

### 2. Backup Archive Structure

Backup bundles are stored in the directory specified by `BACKUP_DIR` (default: `data/backups/`). Each archive is named according to the convention `backup_<timestamp>_<id>.tar.gz` and contains:
```text
backup_bundle/
├── database.sqlite       # Consistent hot snapshot created via VACUUM INTO
├── manifest.json         # Metadata: timestamp, serverVersion, sha256 checksum, table stats
└── uploads_inventory.json # Inventory of uploaded course materials and media assets
```

---

### 3. Hot Backup Workflow

```text
    Admin API / CLI Trigger
               │
               ▼
      VACUUM INTO ? (temp.sqlite)
               │
               ▼
      Calculate SHA-256 of temp.sqlite
               │
               ▼
      Extract table row counts & metadata
               │
               ▼
      Bundle snapshot + manifest into .tar.gz
               │
               ▼
      Save to BACKUP_DIR & log audit record
```

Because `VACUUM INTO` creates an atomic transaction-safe point-in-time copy of the database, backup operations do not block web requests, grading, or sync operations.

---

### 4. Verification & Restore Safeguards

Before a backup archive can be restored into production, it must pass verification:

1. **SHA-256 Digest Match**: The extracted database file's SHA-256 hash is compared to the hash recorded in `manifest.json`.
2. **SQLite Integrity Verification**: The server connects to the extracted database snapshot and executes:
   ```sql
   PRAGMA integrity_check;
   PRAGMA foreign_key_check;
   ```
   If the file is not a valid SQLite database, contains corrupted pages, or violates foreign key constraints, `databaseIntegrityValid` is set to `false`, and the restore operation is aborted.
3. **Pre-Restore Rollback Snapshot**: Prior to overwriting the active `SQLITE_DB_PATH`, the server automatically creates a rollback copy of the current database. If any step of the restore fails, the server reverts to the rollback copy automatically.

---

### 5. Administrative API Endpoints

| Endpoint | Method | Role | Description |
| :--- | :--- | :--- | :--- |
| `/api/v1/admin/database/backup` | `POST` | `super_admin`, `admin` | Triggers immediate hot database backup. |
| `/api/v1/admin/database/backups` | `GET` | `super_admin`, `admin` | Lists all available backup archives with metadata. |
| `/api/v1/admin/database/backups/:id/verify` | `GET` | `super_admin`, `admin` | Verifies SHA-256 checksum and executes integrity check. |
| `/api/v1/admin/database/restore` | `POST` | `super_admin` | Restores a verified backup into production. |

---

### 6. Command-Line Maintenance Scripts

For system administrators executing scheduled cron jobs or container maintenance:

#### Create Hot Backup
```bash
npm --prefix foundry-server run db:backup
# Output:
# [BACKUP] Initiating hot SQLite backup...
# [BACKUP] Snapshot created via VACUUM INTO.
# [BACKUP] SHA-256 checksum: a4f8e...
# [BACKUP] Archive written to data/backups/backup_2026-11-29T10-00-00_a4f8.tar.gz
```

#### Restore Backup Archive
```bash
npm --prefix foundry-server run db:restore -- data/backups/backup_2026-11-29T10-00-00_a4f8.tar.gz
# Output:
# [RESTORE] Validating archive integrity...
# [RESTORE] Integrity check passed: ok.
# [RESTORE] Restoring database to active path...
# [RESTORE] Database restored successfully.
```
