# Database Schema — Foundry Education Server (Stage A)

## 1. Storage Architecture

- **Development / Embedded Runtime**: Node.js `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.
- **Production Target**: PostgreSQL 16 (configured via `docker-compose.yml` and `DATABASE_DRIVER=postgres`).
- **Migrations**: Versioned DDL scripts under `src/database/migrations/` tracked in `schema_migrations(id, applied_at)`.

## 2. Entity Relationship Overview

```text
organizations (1) ──< users (N)
organizations (1) ──< academic_terms (N)
organizations (1) ──< student_profiles (N)
organizations (1) ──< educator_profiles (N)
organizations (1) ──< administrator_profiles (N)
organizations (1) ──< sessions (N)

users (1) ──< user_roles (N) >── (1) roles
roles (1) ──< role_permissions (N) >── (1) permissions

users (1) ── (0..1) student_profiles
users (1) ── (0..1) educator_profiles
users (1) ── (0..1) administrator_profiles
users (1) ──< sessions (N)
```

## 3. Tables (Migration `001_initial_schema.sql`)

### `organizations`
Multi-tenant institutional boundary.
- `id` (TEXT PK), `name`, `code` (UNIQUE), `domain`, `status` (`active|suspended|maintenance`), `timezone`, `settings_json`, `created_at`, `updated_at`.

### `users`
Core identity table across all institutional personas.
- `id` (TEXT PK), `organization_id` (FK -> `organizations.id`), `email` (UNIQUE), `password_hash`, `first_name`, `last_name`, `display_name`, `avatar_url`, `status` (`active|suspended|pending_verification`), `created_at`, `updated_at`, `last_login_at`.
- Indexes: `idx_users_org`, `idx_users_email`.

### `roles`, `permissions`, `role_permissions`, `user_roles`
Normalized RBAC tables.
- `roles`: `institution_admin`, `educator`, `student`, `system_auditor`.
- `permissions`: `name` (e.g. `academic:grades:manage`), `resource`, `action`, `description`.
- `role_permissions`: composite PK `(role_id, permission_id)`.
- `user_roles`: composite PK `(user_id, role_id)`.

### `student_profiles`
Official institutional student enrollment metadata.
- `id` (TEXT PK), `user_id` (UNIQUE FK -> `users.id`), `organization_id` (FK -> `organizations.id`), `student_number` (UNIQUE), `program`, `grade_level`, `enrollment_status`, `cohort_year`, `created_at`, `updated_at`.

### `educator_profiles`
Official faculty metadata.
- `id` (TEXT PK), `user_id` (UNIQUE FK -> `users.id`), `organization_id` (FK -> `organizations.id`), `employee_number` (UNIQUE), `department`, `title`, `office_hours`, `biography`, `created_at`, `updated_at`.

### `administrator_profiles`
Institutional administrator metadata.
- `id` (TEXT PK), `user_id` (UNIQUE FK -> `users.id`), `organization_id` (FK -> `organizations.id`), `administrative_title`, `department`, `emergency_contact`, `created_at`, `updated_at`.

### `sessions`
Persistent server-side session registry supporting revocation and single-use refresh token rotation.
- `id` (TEXT PK), `user_id` (FK -> `users.id`), `organization_id` (FK -> `organizations.id`), `token_hash`, `refresh_token_hash`, `ip_address`, `user_agent`, `expires_at`, `refresh_expires_at`, `is_revoked`, `created_at`, `last_used_at`.

### `academic_terms`
Institutional term definitions (e.g., `FA26` Fall 2026, `SP27` Spring 2027).
- `id` (TEXT PK), `organization_id` (FK), `name`, `code`, `start_date`, `end_date`, `is_current`, `created_at`, `updated_at`.

### `audit_logs`
Append-only security and domain event log.
- `id` (TEXT PK), `organization_id`, `user_id`, `actor_role`, `action`, `resource`, `resource_id`, `status` (`success|denied|error`), `ip_address`, `user_agent`, `details_json`, `timestamp`.
