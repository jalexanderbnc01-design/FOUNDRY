# Foundry Education Server — Administration Portal Communication Requirements

This document defines the Stage E backend APIs consumed by the independent Administration Portal application (built outside `foundry-server`).

## Administrative Workflows Supported

1. **Institutional Attendance Oversight**:
   - `GET /api/v1/admin/attendance/report` for aggregate institutional attendance rates and status distribution.
   - `GET /api/v1/sections/:id/attendance` and `GET /api/v1/attendance/:id/history` for compliance auditing.
2. **Institutional Announcements**:
   - `POST /api/v1/announcements` with `scopeType: "institution"` or `"campus"`, priority controls, expiration dates, and `requiresAcknowledgment`.
3. **Institutional Calendar Governance**:
   - `GET /api/v1/institutions/me/calendar`, `POST /api/v1/calendar/events`, and `PATCH /api/v1/calendar/events/:id` for campus holidays, registration windows, and academic milestones.
4. **Communication Policy Controls**:
   - `PATCH /api/v1/admin/communication-policy` to govern `studentToStudentMessaging` and `messageRetentionDays`.
5. **Student Support Directory Management**:
   - `POST /api/v1/support/services` and `POST /api/v1/support/services/:id/providers` to configure advising, tutoring, accessibility, and wellness services.
6. **Synchronization Health Monitoring**:
   - `GET /api/v1/sync/diagnostics` to monitor active client devices, cursors, and event sequence lag.
