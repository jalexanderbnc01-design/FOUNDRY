# Foundry Education Server — Attendance Manager API (`ES-E01`)

## Overview

`attendance.service.ts` and `routes/attendance.ts` maintain authoritative institutional classroom attendance records without automated offline presence inference or AI behavioral assumptions.

## Supported States

- Default states: `present`, `absent`, `late`, `excused`, `remote`, `partial`, `not_recorded`
- Custom institutional states: Configurable via `institution_policies` (`policy_type = 'academic'`, `customAttendanceStates` array).

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/students/me/attendance` | `student` | List student's published attendance records |
| `GET` | `/api/v1/students/me/attendance/summary` | `student` | Attendance counts & computed attendance rate |
| `GET` | `/api/v1/sections/:id/attendance` | `institution_admin`, `educator` (assigned) | Section attendance log (optional `?date=YYYY-MM-DD`) |
| `POST` | `/api/v1/sections/:id/attendance` | `institution_admin`, `educator` (assigned) | Record/update single student attendance |
| `POST` | `/api/v1/sections/:id/attendance/bulk` | `institution_admin`, `educator` (assigned) | Record bulk session roll call |
| `GET` | `/api/v1/attendance/:id` | Authenticated (scoped) | Retrieve single record (`is_published = 1` enforced for students) |
| `PATCH` | `/api/v1/attendance/:id` | `institution_admin`, `educator` (assigned) | Correct attendance & record `attendance_revisions` + audit log |
| `GET` | `/api/v1/attendance/:id/history` | Authenticated (scoped) | Retrieve immutable status correction history |
| `GET` | `/api/v1/admin/attendance/report` | `institution_admin`, `system_auditor` | Institution-wide attendance breakdown |

## Safeguards

- Recording attendance for an unenrolled student fails with HTTP `400`.
- Educators can only view, record, or correct attendance for sections they are assigned to in `section_educators`.
- All corrections append to `attendance_revisions` and `audit_logs` (`attendance.correct`).
