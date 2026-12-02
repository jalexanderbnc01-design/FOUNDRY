# Foundry Education Server — Student Platform Communication Requirements

This document defines the Stage E contracts consumed by the Foundry Student Platform.

## Student Capabilities

1. **Attendance & Schedules**:
   - `GET /api/v1/students/me/attendance` and `GET /api/v1/students/me/attendance/summary` for verified attendance history.
   - `GET /api/v1/students/me/calendar?timezone=...` for unified class schedules, assignment due dates, assessment windows, and campus milestones.
2. **Course Materials & Media**:
   - `GET /api/v1/students/me/materials`, `GET /api/v1/materials/:id/download`, `GET /api/v1/sections/:id/media`, `/media/:id/transcript`, `/media/:id/captions`.
3. **Announcements, Messaging & Discussions**:
   - `GET /api/v1/students/me/announcements` and `POST /api/v1/announcements/:id/read`.
   - `GET /api/v1/conversations`, `POST /api/v1/conversations`, `POST /api/v1/conversations/:id/messages`.
   - `GET /api/v1/sections/:id/discussions` and `POST /api/v1/discussions/:id/posts`.
4. **Notifications & Student Support**:
   - `GET /api/v1/notifications`, `PATCH /api/v1/notifications/preferences`, `POST /api/v1/notifications/:id/read`.
   - `GET /api/v1/support/services`, `POST /api/v1/support/appointments`, `GET /api/v1/students/me/appointments`.
5. **Offline & Incremental Sync**:
   - `GET /api/v1/sync` and `POST /api/v1/sync/ack` with automatic cache invalidation via `revokedSections`.
   - Local personal Foundry workspaces remain strictly separated from institutional records (`POST /api/v1/sync/workspace-push` rejected).
