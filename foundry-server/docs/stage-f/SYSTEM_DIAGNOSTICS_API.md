# SYSTEM DIAGNOSTICS & TELEMETRY API
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Overview & Endpoint Hierarchy

The Foundry Education Server exposes three standardized telemetry and health endpoints designed for load balancers, container orchestrators (Kubernetes/Docker), and administrative dashboards:

| Endpoint | Auth Level | Intended Consumer | Primary Purpose |
| :--- | :--- | :--- | :--- |
| `GET /health` | Public | Load Balancers, Cloud Probes | Liveness probe indicating process availability and maintenance status. |
| `GET /ready` | Public | Orchestrators, Ingress Controllers | Readiness probe confirming active DB connectivity and storage readiness. |
| `GET /api/v1/admin/diagnostics` | `admin`, `super_admin` | Admin Portal, Monitoring Dashboards | Deep operational diagnostics, metrics, table counts, adapter states. |

---

### 2. Operational Health Status Taxonomy

All diagnostics endpoints utilize a standardized status vocabulary:

| Status Code | Definition | HTTP Status Code |
| :--- | :--- | :--- |
| `healthy` / `ok` | All core subsystems are operational and operating within expected parameters. | `200 OK` |
| `degraded` | Core operations functional, but non-essential subsystems are slow or reporting errors. | `200 OK` |
| `maintenance` | The server has been intentionally placed into maintenance mode via `MAINTENANCE_MODE=true`. | `503 Service Unavailable` |
| `configuration_required`| Server started but requires missing configuration parameters (e.g. production secret length).| `500 Internal Error` |
| `unavailable` | Database connection lost or storage path unreadable; cannot process traffic. | `503 Service Unavailable` |
| `unknown` | Initializing or indeterminate subsystem state. | `500 Internal Error` |

---

### 3. Detailed Endpoint Contracts

#### A. Liveness Probe (`GET /health`)
- **Success (200 OK)**:
  ```json
  {
    "status": "ok",
    "timestamp": "2026-11-29T10:00:00.000Z",
    "uptimeSeconds": 3412,
    "maintenanceMode": false
  }
  ```
- **Maintenance (503 Service Unavailable)**:
  ```json
  {
    "status": "maintenance",
    "timestamp": "2026-11-29T10:00:00.000Z",
    "uptimeSeconds": 3412,
    "maintenanceMode": true,
    "maintenanceReason": "Scheduled system upgrades in progress."
  }
  ```

#### B. Readiness Probe (`GET /ready`)
- **Success (200 OK)**:
  ```json
  {
    "status": "ready",
    "timestamp": "2026-11-29T10:00:00.000Z",
    "checks": {
      "database": {
        "status": "ok",
        "engine": "sqlite_wal",
        "responseTimeMs": 1.2
      },
      "storage": {
        "status": "ok",
        "uploadsDirectoryWritable": true
      }
    }
  }
  ```
- **Database Failure (503 Service Unavailable)**:
  ```json
  {
    "status": "unavailable",
    "timestamp": "2026-11-29T10:00:00.000Z",
    "checks": {
      "database": {
        "status": "error",
        "error": "Database file is inaccessible or locked"
      }
    }
  }
  ```

#### C. Comprehensive Admin Diagnostics (`GET /api/v1/admin/diagnostics`)
Requires administrative Bearer token.
```json
{
  "status": "healthy",
  "server": {
    "name": "foundry-education-server",
    "version": "1.0.0-rc.1",
    "environment": "demo",
    "nodeVersion": "v22.14.0",
    "uptimeSeconds": 3412,
    "pid": 4819
  },
  "process": {
    "memory": {
      "rssBytes": 182452224,
      "heapTotalBytes": 110100480,
      "heapUsedBytes": 78241920,
      "externalBytes": 14210944
    },
    "cpuUsage": {
      "userMicros": 1240000,
      "systemMicros": 410000
    }
  },
  "database": {
    "engine": "sqlite_wal",
    "path": "data/foundry.sqlite",
    "sizeBytes": 1507328,
    "walSizeBytes": 65536,
    "journalMode": "wal",
    "foreignKeysEnabled": true,
    "totalTables": 69,
    "migrationsApplied": 5
  },
  "subsystemAdapters": {
    "fileStorage": { "status": "operational", "provider": "local_disk" },
    "emailDelivery": { "status": "not_configured", "provider": "none" },
    "pushNotifications": { "status": "not_configured", "provider": "none" },
    "antivirusScanner": { "status": "not_configured", "provider": "none" },
    "postgresPool": { "status": "planned", "provider": "none" }
  }
}
```
