# Educator Portal — Classroom Requirements (ES-D09)

## 1. Purpose
Defines the authoritative backend API surface consumed by the future standalone **Foundry Educator Portal** for day-to-day classroom instruction, grading, and assessment operations.

---

## 2. Core Educator Capabilities Exposed
1. **Coursework Authoring & Management**:
   - Create, edit, publish, close, reopen, and archive assignments (`POST/PATCH /sections/:id/assignments`, `POST /assignments/:id/*`).
   - Grant per-student due-date extensions (`POST /assignments/:id/extensions`) and inspect assignment completion statistics (`GET /assignments/:id/statistics`).
2. **Submission Review Queue**:
   - View student submissions for assigned sections (`GET /assignments/:id/submissions`, `GET /submissions/:id`).
   - Return graded work (`POST /submissions/:id/return`) or request revisions (`POST /submissions/:id/request-revision`).
3. **Gradebook & Rubrics**:
   - Inspect section gradebooks (`GET /sections/:id/gradebook`) and configure weighted categories (`POST /sections/:id/grading-categories`).
   - Record draft or excused grades (`POST /sections/:id/grades`), publish individually or in bulk (`POST /grades/:id/publish`, `POST /sections/:id/grades/publish`), and audit corrections (`POST /grades/:id/correct`, `GET /grades/:id/history`).
   - Build reusable rubrics (`POST /rubrics`, `POST /rubrics/:id/duplicate`) and evaluate submissions (`POST /submissions/:id/rubric-evaluation`).
4. **Pedagogical Feedback & Private Notes**:
   - Author official written feedback, revision requests, and educator-only `private_note` records (`POST /submissions/:id/feedback`).
5. **Assessments & Question Banks**:
   - Curate question banks (`POST /question-banks`, `POST /question-banks/:id/questions`).
   - Author assessments, grant student timing accommodations, grade subjective responses, and release assessment results (`POST /assessments/:id/publish-results`).
6. **Classroom Analytics**:
   - Track section progress (`GET /sections/:id/progress`).
