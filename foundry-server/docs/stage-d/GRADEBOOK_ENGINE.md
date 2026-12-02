# Gradebook Engine Specification (ES-D03)

## 1. Overview
Provides the authoritative grade ledger for class sections. Separates unpublished educator `draft` grades from student-visible `published`, `corrected`, and `excused` records, and maintains an immutable audit trail in `grade_revisions`.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/students/me/grades` | `student` | Returns official published/corrected/excused grades (`draft` strictly excluded). |
| `GET` | `/api/v1/students/me/grades/summary` | `student` | Calculates current course grades across all enrolled sections. |
| `POST` | `/api/v1/students/me/grades/projection` | `student` | Runs an unofficial what-if grade calculation without modifying official records. |
| `GET` | `/api/v1/sections/:id/gradebook` | `institution_admin`, `educator` | Retrieves full section gradebook (educators must be assigned to the section). |
| `POST` | `/api/v1/sections/:id/grades` | `institution_admin`, `educator` | Records a `draft`, `published`, or `excused` grade entry. |
| `POST` | `/api/v1/sections/:id/grades/publish` | `institution_admin`, `educator` | Bulk-publishes all `draft` grades in the section. |
| `GET` | `/api/v1/grades/:id` | Authenticated | Retrieves a single grade. Students receive `403` for `draft` or other students' grades. |
| `POST` | `/api/v1/grades/:id/publish` | `institution_admin`, `educator` | Publishes an individual draft grade. |
| `POST` | `/api/v1/grades/:id/correct` | `institution_admin`, `educator` | Updates a published grade to `corrected` with mandatory `reason`, writing to `grade_revisions`. |
| `GET` | `/api/v1/grades/:id/history` | `institution_admin`, `educator`, `system_auditor` | Returns chronological grade revision audit entries. |

---

## 3. Grade Revision Auditing
Every call to `POST /api/v1/grades/:id/correct` runs inside a database transaction that:
1. Captures `previousPoints`, `previousLetterGrade`, and `previousStatus`.
2. Updates `gradebook_entries` with `newPoints`, recalculated `percentage` and `letter_grade`, and `status = 'corrected'`.
3. Inserts an immutable row into `grade_revisions` recording `modified_by` and `reason`.
4. Logs `grade.correct` in `audit_logs`.
