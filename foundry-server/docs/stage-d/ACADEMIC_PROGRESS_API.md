# Academic Progress API Specification (ES-D08)

## 1. Overview
Aggregates authoritative LMS data into role-scoped progress views for students, educators, and institution administrators.

---

## 2. Endpoints

| Method | Path | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/students/me/progress` | `student` | Returns enrolled course count, calculated section grades, submitted/pending assignments, and upcoming deadlines. |
| `GET` | `/api/v1/sections/:id/progress` | `institution_admin`, `educator` | Returns section enrollment total, published assignment count, submission rate, and grade distribution metrics. |
| `GET` | `/api/v1/admin/academic-progress` | `institution_admin`, `system_auditor` | Returns tenant-scoped institution totals (`totalStudents`, `totalCourses`, `totalSections`, `totalAssignments`, `totalSubmissions`, `totalPublishedGrades`). |

---

## 3. Tenant Isolation Guarantees
Every SQL aggregation filters explicitly on `organization_id = ?` using the authenticated user's JWT tenant context. Cross-institution statistics leakage is impossible even for administrators of another tenant (`org_sut_01` vs. `org_nis_01`).
