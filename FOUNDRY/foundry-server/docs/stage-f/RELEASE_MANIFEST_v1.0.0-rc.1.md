# RELEASE MANIFEST — v1.0.0-rc.1
## Foundry Education Server

### 1. Release Identification

- **Release Candidate Version**: `1.0.0-rc.1`
- **Release Date**: November 2026
- **Release Stage**: Stage F — Final Integration, Reliability & Release Hardening
- **OpenAPI Specification**: `v1.5.0` (`OPENAPI.yaml`)
- **Shared SDK Package**: `@foundry/education-sdk` (`v1.0.0-rc.1` in `/foundry-server/sdk/`)
- **Master Architecture Reference**: `FOUNDRY_APP_DNA.md`

---

### 2. Deliverables & Artifact Inventory

1. **Backend Server (`foundry-server`)**:
   - 36 route modules under `src/routes/` providing 251 operational REST endpoints.
   - 5 sequential SQL migrations in `src/database/migrations/` establishing 69 relational tables.
   - Dual-secret JWT rotation (`JWT_SECRET` and `JWT_PREVIOUS_SECRET`).
   - Single-use refresh token replay protection and real-time suspension revocation.
   - Atomic hot database backup via `VACUUM INTO`, SHA-256 integrity verification, and isolated sandbox restore.
   - Multi-app system handshake at `GET /api/v1/system/handshake`.
2. **Client SDK (`@foundry/education-sdk`)**:
   - Zero-dependency TypeScript SDK for browser, Electron, and Node.js environments.
   - Typed domain submodules (`auth`, `institutions`, `academic`, `lms`, `collaboration`, `sync`, `admin`).
   - In-memory access token storage and transparent 401 retry interceptor.
3. **Automated Integration Test Suite**:
   - 334 total automated integration tests passing with 0 failures across Stages A through F.
4. **Machine-Readable Manifests (`manifests/`)**:
   - `schema-manifest.json`
   - `endpoint-inventory.json`
   - `permission-inventory.json`
   - `capabilities-manifest.json`
   - `release-manifest.json`

---

### 3. Component Version Summary

| Component | Version | Distribution Format |
| :--- | :--- | :--- |
| **Education Server** | `1.0.0-rc.1` | Node.js Application / Docker Image |
| **Education Client SDK** | `1.0.0-rc.1` | TypeScript / CommonJS / ESM Package |
| **OpenAPI Contract** | `1.5.0` | OpenAPI 3.1.0 YAML (`OPENAPI.yaml`) |
| **Database Schema** | Migration `005` | SQLite WAL schema (69 tables) |
| **Foundry Compatibility**| `1.1` | Full backward-compatible aliased endpoints |

---

### 4. Known Constraints & Roadmap Items

In accordance with transparent engineering principles, the following operational states are documented:
1. **Schedule Conflict Detection**: Endpoint `POST /api/v1/schedules/check-conflicts` is classified as **Prototype Only** (returns a non-blocking empty conflicts array).
2. **Antivirus & Malware Scanning**: Local magic-byte verification and extension blocking are operational; external scanning daemon integration is **Not Configured**.
3. **Outbound Email & Push Dispatch**: Delivery attempts are recorded accurately in the database with status `not_configured` pending external SMTP/SES/APNS provisioning.
4. **PostgreSQL Adapter**: The server is optimized for native SQLite WAL. The `postgres_pool` adapter is **Planned** for enterprise clustering in future releases.
