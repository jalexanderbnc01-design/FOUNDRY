# Foundry Education Server — Student Support Services (`ES-E09`)

## Overview

`support.service.ts` and `routes/support.ts` manage institutional advising, tutoring, accessibility accommodations, counseling/wellness, career advising, and tech/library support directories alongside confidential appointment scheduling.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/support/services` | Authenticated | List active institutional support services |
| `POST` | `/api/v1/support/services` | `institution_admin` | Register a support service |
| `GET` | `/api/v1/support/services/:id/providers` | Authenticated | List active providers for a service |
| `POST` | `/api/v1/support/services/:id/providers` | `institution_admin` | Assign staff provider to a service |
| `GET` | `/api/v1/students/me/appointments` | `student` | View own appointments (`providerNotesPrivate` stripped) |
| `POST` | `/api/v1/support/appointments` | `student`, `institution_admin` | Request appointment (validates provider overlap -> `409`) |
| `GET` | `/api/v1/support/appointments/:id` | Scoped | Retrieve appointment (sensitive records restricted) |
| `POST` | `/api/v1/support/appointments/:id/confirm` | `institution_admin`, `educator` | Confirm appointment & record private provider notes |
| `POST` | `/api/v1/support/appointments/:id/reschedule` | Authenticated | Reschedule appointment with conflict re-check |
| `POST` | `/api/v1/support/appointments/:id/cancel` | Authenticated (owner/staff) | Cancel appointment with reason |

## Confidentiality & Scheduling Controls

- **Provider Overlap Conflict Detection**: Concurrent active requests (`requested`, `confirmed`, `rescheduled`) overlapping `[scheduledStart, scheduledEnd]` for the same `providerId` return HTTP `409 Conflict`.
- **Sensitive Record Protection**: Unassigned educators receive HTTP `403` when attempting to read another provider's appointment. `providerNotesPrivate` is always stripped from student responses.
