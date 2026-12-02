# Server Architecture — Foundry Education Server (Stage A)

## 1. Architectural Pattern: Modular Monolith

`FOUNDRY-SERVER` is structured as a layered TypeScript + Express modular monolith designed for clear separation of concerns, strict domain boundaries, and clean horizontal extraction in future stages if required.

```text
HTTP Request
   │
   ▼
[CORS & JSON Body Parser] ──▶ [IP Rate Limiter] ──▶ [Body Validator]
   │
   ▼
[Express Router (/health, /api/v1/*)]
   │
   ├── Public Routes: /health, /api/v1/health, /api/v1/system/*, /api/v1/auth/login, /api/v1/auth/refresh
   │
   └── Protected Routes:
         │
         ▼
   [requireAuth] ── Verifies HMAC-SHA256 JWT + checks active session row + verifies user.status == 'active'
         │
         ▼
   [requireRole / requireInstitutionScope] ── Enforces role grants and organization_id isolation
         │
         ▼
   [Domain Services] (AuthService, InstitutionService, StudentService, EducatorService, AuditService)
         │
         ▼
   [DatabaseManager] ── Parameterized SQL queries & ACID transactions (SQLite WAL / PostgreSQL)
```

## 2. Core Modules

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| Configuration | `src/config/index.ts` | Loads `.env` parameters (`PORT`, `DATABASE_DRIVER`, `JWT_SECRET`, CORS, rate limits) |
| Database Layer | `src/database/index.ts` | Connection lifecycle, `query`, `queryOne`, `execute`, `transaction` |
| Migrations | `src/database/migrations/` | Versioned `.sql` DDL tracking via `schema_migrations` |
| Security | `src/security/` | PBKDF2-SHA512 hashing, JWT signing/verification, sliding-window rate limiter |
| Middleware | `src/middleware/` | Authentication (`requireAuth`), RBAC (`requireRole`), input validation, sanitized errors |
| Services | `src/services/` | Domain logic for auth, institutions, students, educators, and audit logging |
| Routes | `src/routes/` | REST API handlers mapped to `STUDENT_API_CONTRACT.json` and Stage A specs |
| App & Bootstrap | `src/app.ts`, `src/server.ts` | Express factory, graceful shutdown (`SIGINT`/`SIGTERM`), startup migration/seeding |

## 3. Port & Runtime Alignment

- **Container Environment Note**: In the AI Studio container, port `8080` is occupied by the platform Nginx ingress proxy forwarding into the Foundry 1.1 client server on port `3000`.
- To avoid `EADDRINUSE` collisions when running alongside the Foundry client, `PORT` defaults to `4000` in development (`http://localhost:4000/api/v1`), matching the local server entry in `STUDENT_API_CONTRACT.json`.
- In standalone Docker deployments (`docker-compose.yml`), `PORT` can be mapped to `8080` without conflict.

## 4. Contract Compatibility

Stage A exposes both the canonical resource-oriented paths (`/api/v1/institutions/me`, `/api/v1/students/me`) and the Foundry 1.1 `STUDENT_API_CONTRACT.json` paths (`/api/v1/institution/info`, `/api/v1/student/profile`, `/api/v1/health`) so the client `InstitutionConnectionManager` communicates seamlessly without client-side rewrites.
