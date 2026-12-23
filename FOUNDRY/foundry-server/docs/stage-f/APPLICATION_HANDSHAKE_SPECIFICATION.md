# APPLICATION HANDSHAKE SPECIFICATION
## Endpoint: `GET /api/v1/system/handshake`

### 1. Purpose & Overview

The Application Handshake endpoint is the mandatory initial rendezvous point for all client applications connecting to the Foundry Education Server (`foundry-administration-portal`, `foundry-educator-portal`, and `foundry-school-platform`).

Before presenting interactive interfaces or attempting user authentication, client applications invoke this endpoint to:
1. Verify network reachability and server operational state.
2. Confirm API specification and SDK compatibility.
3. Determine active maintenance mode restrictions.
4. Discover active academic terms and supported server capability flags.
5. Identify supported authentication and token rotation features.

---

### 2. HTTP Request Contract

- **Method**: `GET`
- **Paths**:
  - Authoritative: `/api/v1/system/handshake`
  - Legacy Aliases (Foundry 1.1 Backward Parity): `/handshake`, `/api/v1/handshake`
- **Authentication**: None required (public endpoint).

#### Request Headers (Recommended)
| Header | Type | Description | Example |
| :--- | :--- | :--- | :--- |
| `X-Client-Application` | String | Identifier of connecting client application | `foundry-administration-portal` |
| `X-Client-Version` | String | Semantic version of client application | `1.0.0-rc.1` |
| `Accept` | String | Requested response content type | `application/json` |

---

### 3. Response Contracts

#### A. Standard Success Response (HTTP 200 OK)
Returned when the server is operational, healthy, and accepting traffic.

```json
{
  "status": "ok",
  "serverName": "foundry-education-server",
  "serverVersion": "1.0.0-rc.1",
  "apiVersion": "1.5.0",
  "openApiVersion": "1.5.0",
  "environment": "demo",
  "maintenanceMode": false,
  "maintenanceReason": null,
  "timestamp": "2026-11-29T10:00:00.000Z",
  "activeTerm": {
    "id": "term_fa26",
    "name": "Fall 2026",
    "code": "FA26",
    "startDate": "2026-08-24",
    "endDate": "2026-12-18",
    "status": "active"
  },
  "capabilities": [
    "authentication_pbkdf2_hs256_jwt",
    "jwt_key_rotation_window",
    "single_use_refresh_replay_protection",
    "rbac_and_tenant_isolation",
    "sqlite_wal_persistence_and_migrations",
    "institution_campus_department_governance",
    "academic_terms_programs_courses_sections_enrollments",
    "assignments_submissions_gradebook_rubrics_assessments",
    "attendance_materials_media_announcements_calendar_messaging_discussions",
    "in_app_notifications_and_student_support_appointments",
    "incremental_cursor_sync_and_workspace_isolation",
    "standardized_multi_app_handshake",
    "diagnostics_and_telemetry",
    "database_integrity_backup_and_isolated_restore",
    "foundry_shared_sdk"
  ],
  "auth": {
    "supportedSchemes": ["Bearer"],
    "tokenExpirySeconds": 900,
    "refreshTokenExpirySeconds": 604800,
    "keyRotationSupported": true,
    "singleUseRefresh": true
  },
  "sync": {
    "incrementalSyncSupported": true,
    "workspacePushRestricted": true
  }
}
```

#### B. Maintenance Mode Response (HTTP 503 Service Unavailable)
Returned when the server has been placed in maintenance mode (`MAINTENANCE_MODE=true`).

```json
{
  "status": "maintenance",
  "serverName": "foundry-education-server",
  "serverVersion": "1.0.0-rc.1",
  "apiVersion": "1.5.0",
  "maintenanceMode": true,
  "maintenanceReason": "Scheduled system upgrades in progress. Please check back at 12:00 UTC.",
  "timestamp": "2026-11-29T10:00:00.000Z"
}
```

---

### 4. Client Behavior & Decision Logic

```text
                  Client Application Starts
                              │
                              ▼
                 GET /api/v1/system/handshake
                              │
               ┌──────────────┴──────────────┐
               ▼                             ▼
        HTTP 200 OK                 HTTP 503 Service Unavailable
               │                             │
    Is maintenanceMode true?                 │
     ├── Yes ────────────────────────────────┼──► Render Maintenance Screen
     └── No                                  │    with maintenanceReason
               │
    Is apiVersion compatible?
     ├── No ─────────────────────────────────┼──► Render Upgrade Required Screen
     └── Yes
               │
    Store activeTerm and capabilities in memory
               │
    Mount Main Application Interface
```
