# Foundry Education Server — Announcement Manager (`ES-E04`)

## Overview

`announcement.service.ts` and `routes/announcements.ts` deliver targeted academic notices across institution, campus, department, program, class section, and individual scopes with priority levels, expiration filtering, revision tracking, and read/acknowledgment receipts.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/announcements` | `institution_admin`, `educator`, `system_auditor` | List institution announcements |
| `POST` | `/api/v1/announcements` | `institution_admin`, `educator` | Create announcement with scope checks |
| `GET` | `/api/v1/students/me/announcements` | `student` | List active, published announcements eligible for the student |
| `GET` | `/api/v1/sections/:id/announcements` | Authenticated (enrolled/assigned) | List section-scoped announcements |
| `GET` | `/api/v1/announcements/:id` | Authenticated | Retrieve announcement (`draft`/`archived` blocked for students) |
| `PATCH` | `/api/v1/announcements/:id` | `institution_admin`, `educator` | Update announcement and append `revision_history_json` |
| `POST` | `/api/v1/announcements/:id/publish` | `institution_admin`, `educator` | Publish announcement and emit notifications/sync |
| `POST` | `/api/v1/announcements/:id/read` | Authenticated | Record `read_at` and optional `acknowledged_at` |

## Scope Enforcement

- Educators cannot create or publish `institution` or `campus` scope announcements (`403`).
- Educators creating `section` announcements must be assigned to the target section (`403` otherwise).
- Expired announcements (`expiration_date < today`) are automatically omitted from active student feeds.
