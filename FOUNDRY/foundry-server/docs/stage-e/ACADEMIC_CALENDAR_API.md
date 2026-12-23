# Foundry Education Server — Academic Calendar API (`ES-E05`)

## Overview

`calendar.service.ts` and `routes/calendar.ts` provide a unified, authoritative academic calendar aggregating class schedules, assignment deadlines, assessment windows, and institutional/manual events without duplicating scheduled source records.

## Source Deduplication

The `calendar_events` table defines `UNIQUE(organization_id, source_record_type, source_record_id)`.
- Synced events from `assignment`, `assessment`, and `class_schedule` automatically upsert cleanly in place on edits and transition to `cancelled` when assignments are cancelled.
- Manual institutional or section events leave `source_record_type` and `source_record_id` as `NULL`, allowing unlimited manual events.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/students/me/calendar` | `student` | Enrolled section, individual, and institution events with `?timezone=...` |
| `GET` | `/api/v1/educators/me/calendar` | `educator`, `institution_admin` | Assigned section & institutional calendar |
| `GET` | `/api/v1/sections/:id/calendar` | Authenticated (enrolled/assigned) | Section-specific calendar |
| `GET` | `/api/v1/institutions/me/calendar` | Authenticated | Institution-wide calendar (self-scoped for students) |
| `POST` | `/api/v1/calendar/events` | `institution_admin`, `educator` | Create manual academic calendar event |
| `PATCH` | `/api/v1/calendar/events/:id` | `institution_admin`, `educator` | Update calendar event details or status |
