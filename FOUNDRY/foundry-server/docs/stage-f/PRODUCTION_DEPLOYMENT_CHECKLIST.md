# PRODUCTION DEPLOYMENT CHECKLIST
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Pre-Flight Verification Checklist

Complete and verify each item before exposing the server instance to institutional network traffic:

- [ ] **1. Cryptographic Secrets Configured**
  - Generate a 64-character high-entropy secret: `openssl rand -hex 32`.
  - Assign to `JWT_SECRET` in production environment vault.
  - Verify `JWT_PREVIOUS_SECRET` is unset for initial deployment.

- [ ] **2. Persistent Storage Verification**
  - Verify that `SQLITE_DB_PATH`, `UPLOADS_DIR`, and `BACKUP_DIR` reside on durable local block storage (NVMe/SSD).
  - Verify network filesystems (NFS, SMB, CIFS) are NOT used for SQLite files.
  - Verify process user (`foundry` or `node`) has read/write permissions on all storage directories.

- [ ] **3. Environment Profile Guardrails**
  - Set `NODE_ENV=production`.
  - Set `SERVER_MODE=production`.
  - Set `CORS_ORIGINS` to exact client domains (e.g., `https://admin.institution.edu,https://school.institution.edu`).
  - Confirm `MAINTENANCE_MODE=false`.

- [ ] **4. Database Schema Migration**
  - Execute database migration runner: `npm run db:migrate`.
  - Confirm all 5 migrations execute cleanly with 69 tables verified:
    - `001_core_schema.sql`
    - `002_institution_schema.sql`
    - `003_academic_schema.sql`
    - `004_lms_schema.sql`
    - `005_collaboration_schema.sql`

- [ ] **5. Verification of Production Guardrails**
  - Execute `npm run db:reset`.
  - Confirm command aborts with non-zero exit code:
    ```text
    [FATAL] Database reset is permanently prohibited in production mode.
    ```

- [ ] **6. Readiness & Diagnostics Verification**
  - Query readiness probe: `curl -s http://localhost:3000/ready`.
  - Confirm response status is `"ready"` with healthy database and writable storage checks.
  - Query handshake probe: `curl -s http://localhost:3000/api/v1/system/handshake`.
  - Confirm `serverVersion` is `1.0.0-rc.1` and `apiVersion` is `1.5.0`.

- [ ] **7. Automated Backup Job Scheduled**
  - Configure scheduled cron job or systemd timer to invoke `npm run db:backup` or `POST /api/v1/admin/database/backup` daily.
  - Verify that old backup bundles are rotated according to institutional data retention policies.

- [ ] **8. Reverse Proxy & TLS Configuration**
  - Configure TLS 1.3 certificate termination at Nginx/Caddy.
  - Set `client_max_body_size 50M`.
  - Ensure `X-Forwarded-For` and `X-Forwarded-Proto` headers are correctly forwarded to Node.js.
