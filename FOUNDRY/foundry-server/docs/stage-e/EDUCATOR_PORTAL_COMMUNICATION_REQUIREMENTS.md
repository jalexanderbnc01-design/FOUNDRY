# Foundry Education Server — Educator Portal Communication Requirements

This document defines the Stage E APIs consumed by the independent Educator Portal application.

## Educator Classroom Workflows

1. **Classroom Attendance**:
   - Individual & bulk roll call (`POST /api/v1/sections/:id/attendance`, `POST /api/v1/sections/:id/attendance/bulk`).
   - Audited corrections (`PATCH /api/v1/attendance/:id`, `GET /api/v1/attendance/:id/history`).
2. **Learning Materials & Media**:
   - Upload, version, publish, unpublish, and archive resources (`POST /api/v1/sections/:id/materials`, `PATCH /api/v1/materials/:id`, `/publish`, `/unpublish`, `/archive`).
   - Register lecture recordings with transcripts, chapters, and WebVTT captions (`POST /api/v1/sections/:id/media`, `POST /api/v1/media/:id/publish`).
3. **Section Announcements & Discussions**:
   - Draft, publish, and revise section notices (`POST /api/v1/announcements`, `POST /api/v1/announcements/:id/publish`).
   - Create, pin, lock, and moderate class discussions (`POST /api/v1/sections/:id/discussions`, `PATCH /api/v1/discussions/:id`, `POST /api/v1/discussion-posts/:id/moderate`).
4. **Educator Calendar, Messaging & Advising**:
   - View unified assigned schedule & deadlines (`GET /api/v1/educators/me/calendar`).
   - Communicate directly with students (`POST /api/v1/conversations`) and manage assigned support appointments (`POST /api/v1/support/appointments/:id/confirm`).
