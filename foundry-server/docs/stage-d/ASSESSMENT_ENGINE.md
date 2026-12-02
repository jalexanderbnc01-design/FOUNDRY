# Assessment Engine Specification (ES-D07)

## 1. Overview
Delivers quizzes, tests, exams, and practice assessments with server-enforced timers, student accommodations, answer-key redaction, deterministic objective auto-scoring, and educator subjective review workflows.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/sections/:id/assessments` | `institution_admin`, `educator` | Creates an assessment (`quiz`, `exam`, `practice`, `diagnostic`). |
| `GET` | `/api/v1/sections/:id/assessments` | Authenticated | Lists assessments (students see published only, with answer keys stripped). |
| `GET` | `/api/v1/assessments/:id` | Authenticated | Retrieves assessment detail (strips `correctAnswer` for `student` role). |
| `POST` | `/api/v1/assessments/:id/publish` | `institution_admin`, `educator` | Publishes assessment for student attempts. |
| `POST` | `/api/v1/assessments/:id/accommodations` | `institution_admin`, `educator` | Grants student-specific `timeMultiplier`, `extraMinutes`, or `maxAttemptsOverride`. |
| `POST` | `/api/v1/assessments/:id/attempts` | `student` | Starts a timed attempt after enforcing enrollment, attempt limits, and accommodations. |
| `GET` | `/api/v1/assessment-attempts/:id` | Authenticated | Retrieves attempt state; hides scores for students while `resultsPublished === 0`. |
| `POST` | `/api/v1/assessment-attempts/:id/submit` | `student` | Submits responses; server checks deadline and deterministically scores objective questions. |
| `POST` | `/api/v1/assessment-attempts/:id/grade-subjective` | `institution_admin`, `educator` | Records educator subjective review score and computes `totalScore`. |
| `POST` | `/api/v1/assessments/:id/publish-results` | `institution_admin`, `educator` | Sets `results_published = 1` so students can view finalized scores. |

---

## 3. Security & Scoring Rules
- **Answer Key Redaction**: `stripAnswerKeys` removes `correctAnswer` and `scoringRules` from all student responses before serialization.
- **Server-Side Timing**: Attempt `expiresAt` is computed server-side as `startedAt + ((baseDuration * timeMultiplier) + extraMinutes) * 60000`.
- **Objective vs. Subjective Split**: `multiple_choice`, `true_false`, `multi_select`, `matching`, `ordering`, `fill_blank`, and `numeric` are auto-scored deterministically; `short_answer` and `essay` flag `requiresReview = 1` until graded by an educator.
