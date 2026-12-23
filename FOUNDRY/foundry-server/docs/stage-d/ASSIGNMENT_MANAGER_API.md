# Assignment Manager API Specification (ES-D01)

## 1. Overview
Manages official coursework across class sections, including lifecycle states (`draft`, `scheduled`, `published`, `open`, `closed`, `cancelled`, `archived`), deadline validation, and individual student due-date extensions.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/students/me/assignments` | `student` | Returns published/open/closed assignments for the student's enrolled sections. |
| `GET` | `/api/v1/students/me/deadlines` | `student` | Returns upcoming deadlines factoring in authorized student extensions. |
| `GET` | `/api/v1/sections/:id/assignments` | Authenticated | Lists assignments in a section. Students do not see `draft` or `scheduled` items. |
| `POST` | `/api/v1/sections/:id/assignments` | `institution_admin`, `educator` | Creates an assignment. Validates `dueDate >= availableDate`. |
| `GET` | `/api/v1/assignments/:id` | Authenticated | Fetches assignment detail; returns `403` if a student requests a `draft`. |
| `PATCH` | `/api/v1/assignments/:id` | `institution_admin`, `educator` | Updates assignment fields, limits, dates, or status. |
| `POST` | `/api/v1/assignments/:id/publish` | `institution_admin`, `educator` | Transitions assignment to `published`. |
| `POST` | `/api/v1/assignments/:id/close` | `institution_admin`, `educator` | Transitions assignment to `closed`. |
| `POST` | `/api/v1/assignments/:id/reopen` | `institution_admin`, `educator` | Reopens a closed or archived assignment. |
| `POST` | `/api/v1/assignments/:id/archive` | `institution_admin`, `educator` | Archives an assignment while preserving all submissions and grades. |
| `POST` | `/api/v1/assignments/:id/extensions` | `institution_admin`, `educator` | Grants a student-specific `extendedDueDate` with optional `reason`. |
| `GET` | `/api/v1/assignments/:id/statistics` | `institution_admin`, `educator` | Returns submission and completion statistics for the assignment. |

---

## 3. Supported Assignment Types & Fields
- **Types**: `homework`, `essay`, `research_paper`, `design_project`, `laboratory_exercise`, `presentation`, `reading_assignment`, `discussion_activity`, `group_project`, `practical_exercise`.
- **Configuration**: `maxPoints`, `maxAttempts`, `acceptedFileTypes`, `maxFileSizeBytes`, `latePolicy`, `rubricId`, `gradingCategoryId`, `curriculumModuleId`, `learningObjectives`, and external provenance (`sourceSystemId`, `externalRecordId`, `provenance`).
