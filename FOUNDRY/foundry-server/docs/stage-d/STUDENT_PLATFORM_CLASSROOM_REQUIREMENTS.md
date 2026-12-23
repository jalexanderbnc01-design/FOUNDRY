# Foundry School Platform — Student Classroom Requirements (ES-D09)

## 1. Purpose
Documents the authoritative classroom endpoints consumed by the student-facing **Foundry School Platform (Foundry 1.1+)** while keeping personal studio workspaces strictly separated from official institutional records.

---

## 2. Student-Facing Classroom Endpoints

| Capability | Endpoint | Visibility & Boundary Rules |
| :--- | :--- | :--- |
| Enrolled Assignments | `GET /api/v1/students/me/assignments` | Published/open/closed assignments in enrolled sections only (`draft` hidden). |
| Upcoming Deadlines | `GET /api/v1/students/me/deadlines` | Reflects individualized `assignment_extensions` due dates. |
| Submit Coursework | `POST /api/v1/assignments/:id/submissions` | Validates enrollment, attempt caps, accepted extensions, and file safety. |
| My Submissions | `GET /api/v1/students/me/submissions` | Strictly owner-scoped (`student_id = profile.id`). |
| Update Draft/Revision | `PATCH /api/v1/submissions/:id` | Permitted only for student's own `draft` or `resubmission_requested` submission. |
| Published Grades | `GET /api/v1/students/me/grades` | Excludes `draft` grades; includes `published`, `corrected`, `excused`. |
| Grade Summaries | `GET /api/v1/students/me/grades/summary` | Authoritative section averages, letter grades, and pass/fail indicators. |
| What-If Projection | `POST /api/v1/students/me/grades/projection` | Unofficial in-memory projection (`isUnofficial: true`); never persists. |
| Published Feedback | `GET /api/v1/students/me/feedback` | Excludes unpublished items and strictly excludes `private_note` entries. |
| Timed Assessments | `POST /api/v1/assessments/:id/attempts` | Strips answer keys; enforces accommodations and server-side expiry. |
| Submit Assessment | `POST /api/v1/assessment-attempts/:id/submit` | Auto-scores objective questions; queues subjective answers for review. |
| Classroom Progress | `GET /api/v1/students/me/progress` | Aggregates authoritative course standing, submission totals, and deadlines. |
