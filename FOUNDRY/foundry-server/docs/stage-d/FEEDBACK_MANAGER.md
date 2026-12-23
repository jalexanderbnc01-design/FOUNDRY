# Feedback Manager Specification (ES-D06)

## 1. Overview
Supports instructor written feedback, revision requests, and strictly isolated private pedagogical notes (`private_note`) attached to student submissions.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/students/me/feedback` | `student` | Lists all published non-private feedback addressed to the authenticated student. |
| `POST` | `/api/v1/submissions/:id/feedback` | `institution_admin`, `educator` | Creates a `written`, `revision_request`, or `private_note` record on a submission. |
| `GET` | `/api/v1/submissions/:id/feedback` | Authenticated | Lists feedback for a submission. Students only see published non-private entries and must own the submission (`403` otherwise). |
| `PATCH` | `/api/v1/feedback/:id` | `institution_admin`, `educator` | Updates feedback text or attachments. |
| `POST` | `/api/v1/feedback/:id/publish` | `institution_admin`, `educator` | Publishes feedback to the student. Explicitly rejects `private_note` records. |

---

## 3. Private Educator Notes Isolation
- When `feedbackType === 'private_note'`, `isPublished` is forced to `0` at creation time.
- Student queries filter `WHERE is_published = 1 AND feedback_type != 'private_note'`.
- `publishFeedback` rejects any attempt to publish a `private_note`, guaranteeing internal instructor notes never leak to students.
