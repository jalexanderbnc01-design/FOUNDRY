# Permission Model & Tenant Isolation — Foundry Education Server (Stage A)

## 1. Authoritative Roles

| Role | Scope | Description |
| :--- | :--- | :--- |
| `institution_admin` | Organization-wide | Full institutional governance, configuration, user management, and read access to profiles and audit logs within their `organizationId`. |
| `educator` | Assigned courses/sections | Faculty authority to view educator profile, manage courses, assignments, grades, and attendance within their institution. Blocked from `/students/me` self-scope. |
| `student` | Self-scoped | Read access to own student profile, institution info, enrolled courses, grades, and assignment submission authority. Blocked from `/educators/me` and admin routes. |
| `system_auditor` | Organization read-only | Read access to institution metadata and `audit_logs` compliance records. |

## 2. Granular Permissions Seeded in Stage A

| Permission Name | Resource | Action | Granted To |
| :--- | :--- | :--- | :--- |
| `institution:manage` | `institution` | `manage` | `institution_admin` |
| `institution:read` | `institution` | `read` | All roles |
| `users:manage` | `users` | `manage` | `institution_admin` |
| `users:read` | `users` | `read` | `institution_admin`, `educator` |
| `academic:grades:manage` | `grades` | `manage` | `institution_admin`, `educator` |
| `academic:grades:read` | `grades` | `read` | `institution_admin`, `educator`, `student` |
| `academic:assignments:manage` | `assignments` | `manage` | `institution_admin`, `educator` |
| `academic:assignments:read` | `assignments` | `read` | `institution_admin`, `educator`, `student` |
| `academic:assignments:submit` | `assignments` | `create` | `student` |
| `academic:attendance:manage` | `attendance` | `manage` | `institution_admin`, `educator` |
| `academic:attendance:read` | `attendance` | `read` | `institution_admin`, `educator`, `student` |
| `academic:courses:manage` | `courses` | `manage` | `institution_admin`, `educator` |
| `academic:courses:read` | `courses` | `read` | `institution_admin`, `educator`, `student` |
| `audit:read` | `audit` | `read` | `institution_admin`, `system_auditor` |

## 3. Enforcement Rules

1. **Middleware RBAC (`requireRole`)**: Rejects unauthorized roles with HTTP `403` and logs an `access.denied` audit entry containing `requiredRoles` and `userRole`.
2. **Multi-Tenant Institution Isolation (`requireInstitutionScope` & service checks)**: All queries filter or verify `record.organizationId === req.user.organizationId`. Cross-tenant access attempts return HTTP `403` and record `tenant_isolation.denied` in `audit_logs`.
3. **Permission Inspection**: Authenticated clients inspect active permissions via `GET /api/v1/permissions/me`.
