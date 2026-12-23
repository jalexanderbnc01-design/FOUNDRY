# ENVIRONMENT CONFIGURATION REFERENCE
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Complete Environment Variable Inventory

| Variable Name | Type | Default Value | Required in Production | Description |
| :--- | :--- | :--- | :--- | :--- |
| `PORT` | Integer | `3000` | Optional | HTTP port on which the Express server listens. |
| `NODE_ENV` | String | `development` | Yes (`production`) | Node execution environment (`development`, `production`, `test`). |
| `SERVER_MODE` | String | `demo` | Yes (`production`) | Server behavior profile (`development`, `demo`, `production`). In production, seed resets and weak secrets are blocked. |
| `SQLITE_DB_PATH` | Path String | `data/foundry.sqlite` | Optional | Absolute or relative path to the authoritative SQLite database file. |
| `UPLOADS_DIR` | Path String | `data/uploads` | Optional | Filesystem path where uploaded course materials, media, and submission attachments are securely stored. |
| `BACKUP_DIR` | Path String | `data/backups` | Optional | Filesystem path where hot `VACUUM INTO` backup bundles are written. |
| `JWT_SECRET` | String | *(dev-secret)* | **YES (>= 32 chars)** | Primary HMAC-SHA256 secret key used for signing and verifying user access tokens. |
| `JWT_PREVIOUS_SECRET`| String | `""` | Optional | Secondary HMAC secret enabling zero-downtime key rotation windows. Tokens failing `JWT_SECRET` signature check are tested against this key. |
| `CORS_ORIGINS` | CSV String | `*` (dev only) | **YES** | Comma-delimited list of authorized frontend origins allowed to make cross-origin requests (e.g., `https://admin.sut.edu,https://school.sut.edu`). |
| `MAINTENANCE_MODE` | Boolean String| `false` | Optional | When set to `true`, incoming client traffic receives HTTP 503 Service Unavailable with the configured `MAINTENANCE_REASON`. |
| `MAINTENANCE_REASON`| String | `""` | Optional | Human-readable explanation returned in `/health` and `/api/v1/system/handshake` during active maintenance. |

---

### 2. Example Production Configuration (`.env.production`)

```bash
# Server Networking
PORT=3000
NODE_ENV=production
SERVER_MODE=production

# Storage Paths (Durable Block Storage Mounts)
SQLITE_DB_PATH=/var/lib/foundry/data/foundry.sqlite
UPLOADS_DIR=/var/lib/foundry/uploads
BACKUP_DIR=/var/lib/foundry/backups

# Cryptographic Keys (Generate via openssl rand -hex 32)
JWT_SECRET=4f9c8d1e2b3a4f5c6d7e8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d
JWT_PREVIOUS_SECRET=

# Cross-Origin Security
CORS_ORIGINS=https://admin.foundry.edu,https://educator.foundry.edu,https://school.foundry.edu

# Operational Flags
MAINTENANCE_MODE=false
MAINTENANCE_REASON=
```

---

### 3. Startup Validation Logic

When the server process boots (`src/config/index.ts`), the configuration validator enforces:
1. `SERVER_MODE === "production"`:
   - Verifies `JWT_SECRET` is defined, does not match the default development string (`"dev-insecure-jwt-secret-do-not-use-in-production"`), and is at least 32 characters in length.
   - Verifies `CORS_ORIGINS` does not contain wildcard `*`.
2. Storage Directories:
   - Verifies `UPLOADS_DIR` and `BACKUP_DIR` exist or attempts to create them recursively (`fs.mkdirSync(..., { recursive: true })`).
