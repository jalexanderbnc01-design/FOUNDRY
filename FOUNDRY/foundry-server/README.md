# Foundry Education Server (`FOUNDRY-SERVER`) — Stage A

Authoritative backend platform providing institutional identity, role-based access control, session management, multi-tenant data isolation, and academic API services for the Foundry School Ecosystem (Foundry 1.1 Student Client, Educator Portal, and Administration Portal).

## Stage A Scope

Stage A establishes the foundational server infrastructure:
- Modular TypeScript + Express monolith (`foundry-server/`)
- Relational SQL database layer with versioned SQL migrations (`schema_migrations`) and transaction support (SQLite WAL for zero-dependency development/testing, PostgreSQL configuration for production)
- PBKDF2-SHA512 salted password hashing and constant-time comparison
- HMAC-SHA256 JWT access tokens + single-use rotating refresh tokens tracked in the `sessions` table
- Role-Based Access Control (RBAC) and strict `organization_id` tenant scoping
- Authoritative audit trail (`audit_logs`)
- Synthetic demonstration ecosystem (1 institution, 1 administrator, 2 educators, 5 students, 2 academic terms)

## Directory Structure

```text
foundry-server/
├── src/
│   ├── app.ts                  # Express application factory & API v1 mounting
│   ├── server.ts               # Server lifecycle bootstrap, migrations & seeding
│   ├── config/                 # Environment configuration loader
│   ├── database/
│   │   ├── index.ts            # Relational DB connection & transaction manager
│   │   ├── schema.ts           # TypeScript entity interfaces
│   │   ├── migrations/         # SQL migration scripts & migrator
│   │   └── seed/               # Synthetic university demonstration seed
│   ├── middleware/             # Auth verification, RBAC, validation, error handler
│   ├── routes/                 # REST route modules (/health, /api/v1/*)
│   ├── security/               # Password hashing, JWT tokens, rate limiter
│   └── services/               # Auth, Institution, Student, Educator, Audit services
├── tests/
│   └── stage_a_integration.test.ts
├── Dockerfile
├── docker-compose.yml
└── package.json
```

## Quick Start

```bash
cd foundry-server
npm install
npm run dev
```

By default in this environment, the server listens on port `4000` (configurable via `PORT`, e.g., `8080` in standalone Docker/VM deployments).

## Verification

Run the automated integration suite from the workspace root or `foundry-server/`:

```bash
npx tsx foundry-server/tests/stage_a_integration.test.ts
```

## Documentation Index

- `SERVER_ARCHITECTURE.md` — Modular monolith architecture, ports, and request lifecycle
- `DATABASE_SCHEMA.md` — Relational tables, foreign keys, and migration model
- `AUTHENTICATION.md` — Login, JWT issuance, refresh rotation, and session revocation
- `PERMISSION_MODEL.md` — Roles, permissions, and tenant scoping rules
- `OPENAPI.yaml` — OpenAPI 3.1.0 specification for Stage A endpoints
- `DEVELOPMENT_SETUP.md` — Local and Docker setup instructions
- `SECURITY_REQUIREMENTS.md` — Cryptographic, rate-limiting, and audit guarantees
- `STAGE_A_IMPLEMENTATION_REPORT.md` — Stage A deliverables summary
- `STAGE_A_TEST_RESULTS.md` — Recorded Stage A automated and handshake test outputs
- `STAGE_B_READINESS.md` — Readiness checklist for Stage B academic domain modules
