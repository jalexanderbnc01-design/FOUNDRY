# Administration Portal API Requirements — Foundry Education Server

## Endpoints
- `GET /api/v1/admin/dashboard`
- `GET /api/v1/admin/users`
- `GET /api/v1/admin/users/:id`
- `GET /api/v1/admin/audit-logs`
- `GET /api/v1/admin/activity`
- `GET /api/v1/admin/statistics`
- `GET /api/v1/admin/system-health`
- All restricted to `institution_admin` role with strict institution tenant isolation.
