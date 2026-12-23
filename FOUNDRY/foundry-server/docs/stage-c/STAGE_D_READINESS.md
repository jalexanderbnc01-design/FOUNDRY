# Foundry Education Server — Stage D Readiness Assessment

## Transition to Stage D: Coursework, Submissions & Assessment

Stage C establishes the authoritative structural backbone of courses, sections, faculty assignments, and student enrollments. The system is now primed for Stage D ("Coursework, Submissions, Gradebook & Attendance").

---

## 1. Verified Prerequisite Foundations

| Stage D Requirement | Stage C Enabling Structure | Readiness Status |
| :--- | :--- | :---: |
| **Assignment Distribution** | Sections instantiated with assigned primary educators and enrolled student rosters. | **READY** |
| **Student Submissions** | Verified student profile IDs linked to active `enrolled` statuses in `enrollments`. | **READY** |
| **Weighted Gradebooks** | `grading_periods` table created with weight factors per academic term. | **READY** |
| **Class Attendance Tracking** | `class_schedules` with recurring days, start/end times, and room locations. | **READY** |
| **Curriculum-Linked Tasks** | `curriculum_modules` with structured learning objectives and competency tags. | **READY** |

---

## 2. Recommended Stage D Architecture

1. **Assignments Service**:
   - `assignments`: Linked to `class_sections`, supporting point values, due dates, late policies, and attachments.
   - `assignment_submissions`: Linked to `student_profiles`, supporting versioned student uploads, timestamps, and submission status (`submitted`, `late`, `graded`, `returned`).

2. **Official Gradebook Engine**:
   - `grades`: Official grade entries linked to `enrollments` and `grading_periods`.
   - Calculation engine for weighted score computation and GPA calculation.
   - Gradebook publishing state controls (draft vs published grades).

3. **Attendance Records**:
   - `attendance_records`: Linked to `class_schedules` and `student_profiles`, tracking `present`, `absent`, `tardy`, or `excused` statuses.

---

## 3. Boundary & Non-Functional Commitments
- **No Client Sprawl**: The server will continue to expose clean JSON REST contracts consumable by both student client and future educator/admin portals.
- **Strict Auditing**: Grade alterations and official transcript updates will be routed through `auditService`.
- **Database Engine**: Retain the high-performance relational foundation.
