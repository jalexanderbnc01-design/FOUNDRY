# Stage B Security Review — Foundry Education Server

- **Tenant Isolation**: Verified across multiple test institutions (SUT vs. Nexus NIS). Unauthorized cross-institution requests return HTTP 403 or 404.
- **RBAC**: Enforced via `requireRole` middleware. Students cannot access educator or admin endpoints.
- **Password & Token Security**: PBKDF2 hashing, JWT access tokens, and rotating refresh tokens.
- **Audit Trails**: All administrative and policy updates generate immutable audit log records.
