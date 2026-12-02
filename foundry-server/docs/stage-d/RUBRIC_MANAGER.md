# Rubric Manager Specification (ES-D05)

## 1. Overview
Provides structured, reusable grading rubrics with criteria definitions, performance levels, template duplication, and versioned evaluations linked to student submissions.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/rubrics` | `institution_admin`, `educator` | Creates a rubric with structured `criteria` JSON (`name`, `weight`, `maxPoints`, `levels`). |
| `GET` | `/api/v1/rubrics` | Authenticated | Lists rubrics within the caller's institution (`organization_id`). |
| `GET` | `/api/v1/rubrics/:id` | Authenticated | Retrieves a single rubric definition and parsed criteria. |
| `POST` | `/api/v1/rubrics/:id/duplicate` | `institution_admin`, `educator` | Clones an existing rubric into a new template owned by the caller. |
| `POST` | `/api/v1/submissions/:id/rubric-evaluation` | `institution_admin`, `educator` | Scores a submission against a rubric (`criterionScores`, `comments`), recording `rubricVersion`. |
| `GET` | `/api/v1/submissions/:id/rubric-evaluation` | Authenticated | Retrieves rubric evaluations for a submission. |

---

## 3. Versioning Guarantees
Each evaluation in `rubric_evaluations` snapshots `rubric_version` at evaluation time (e.g., `"1.0"`), preserving historical scoring accuracy even if the underlying rubric template is later duplicated or revised.
