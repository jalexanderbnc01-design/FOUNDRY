# END-TO-END WORKFLOW VERIFICATION
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Executive Summary

This document verifies the end-to-end execution of the six core multi-user educational workflows supported by the Foundry Education Server. Each workflow connects multiple actors (Institution Administrators, Department Chairs, Assigned Educators, and Enrolled Students) across the API boundary.

All six workflows are exercised directly by automated integration tests in `tests/stage_f_integration.test.ts` (specifically scenarios `F43` through `F48`), demonstrating flawless state transitions, proper role authorization, and tenant isolation.

---

### 2. Workflow 1: Institutional Provisioning & Course Setup
- **Actors**: System Administrator (`admin@example.test`).
- **Validated by**: Test `F43`.
- **Step Sequence**:
  1. Admin creates a new academic department (`dept_cyber`, Cybersecurity).
  2. Admin provisions an academic program (`prog_cyber`, Master of Science in Cybersecurity).
  3. Admin registers a new catalog course (`CYB-501`, Network Defense & Security).
  4. Admin schedules an active section for the Fall 2026 term (`sec_cyb501_a`).
  5. Admin assigns faculty member (`usr_edu_01`, Prof. Chen) as the primary instructor.
- **Verification Criteria**: Querying `GET /api/v1/sections/:id` confirms section is active, linked to department and course, with Prof. Chen assigned as instructor.

---

### 3. Workflow 2: Student Enrollment & Roster Verification
- **Actors**: System Administrator and Enrolled Student (`student.alex@example.test`).
- **Validated by**: Test `F44`.
- **Step Sequence**:
  1. Admin creates an institutional enrollment record linking Student Alex (`usr_stu_001`) to section `sec_cyb501_a` with status `enrolled`.
  2. Educator queries section roster: Alex appears with full contact and academic status.
  3. Student queries their active section schedule: `sec_cyb501_a` appears in enrolled list.
- **Verification Criteria**: Two-way relationship confirmed across both educator and student perspectives.

---

### 4. Workflow 3: Complete Coursework & Grading Lifecycle
- **Actors**: Assigned Educator (`prof.chen@example.test`) and Student (`student.alex@example.test`).
- **Validated by**: Test `F45`.
- **Step Sequence**:
  1. Educator creates assignment `Lab 1: Firewall Configuration` with rubric scoring (2 criteria: Syntax & Correctness, 50 points max).
  2. Student queries assignments, downloads instructions, and submits draft and final turn with attachment.
  3. Educator views submission queue, reviews submission, and creates a multi-criteria rubric evaluation (45/50).
  4. Educator authors qualitative feedback and publishes evaluation.
  5. Student queries `/api/v1/students/:id/grades`: sees 45/50 score, rubric breakdown, and published instructor feedback.
- **Verification Criteria**: Full state transition from assignment creation to student grade visibility confirmed. Unassigned educator attempts to evaluate work were rejected with HTTP 403.

---

### 5. Workflow 4: Authoritative Attendance Tracking
- **Actors**: Assigned Educator (`prof.chen@example.test`) and Student (`student.alex@example.test`).
- **Validated by**: Test `F46`.
- **Step Sequence**:
  1. Educator opens daily attendance sheet for `sec_cs101_a` on meeting date `2026-10-15`.
  2. Educator submits batch attendance: Student Alex marked `present`, Student Jordan marked `excused` with note `Medical appointment`.
  3. Student Alex queries `/api/v1/students/:id/attendance`: sees confirmed `present` record.
- **Verification Criteria**: Attendance record immutably stored with `recorded_by` attributed to Prof. Chen.

---

### 6. Workflow 5: Real-Time Synchronization & Workspace Isolation
- **Actors**: Student Client (`foundry-school-platform`).
- **Validated by**: Tests `F47`, `F18`, `F21`.
- **Step Sequence**:
  1. Student client issues `GET /api/v1/sync/pull?sinceCursor=0`.
  2. Server returns incremental event batch containing assignment creation, attendance, and announcement deltas.
  3. Client updates local database and acknowledges cursor via `POST /api/v1/sync/cursors/ack`.
  4. Client attempts to push local workspace edits via `POST /api/v1/sync/workspace-push`.
  5. Server rejects push with **HTTP 403 Forbidden**.
- **Verification Criteria**: One-way authority boundary maintained; local exploratory workspace strictly isolated from institutional records.

---

### 7. Workflow 6: Database Maintenance & Recovery
- **Actors**: System Administrator (`admin@example.test`).
- **Validated by**: Tests `F48`, `F30`, `F32`.
- **Step Sequence**:
  1. Admin initiates hot atomic backup: `POST /api/v1/admin/database/backup`.
  2. Server executes `VACUUM INTO`, packages database snapshot and manifests into a `.tar.gz` bundle, and generates SHA-256 digest.
  3. Admin requests verification: `GET /api/v1/admin/database/backups/:id/verify`.
  4. Server extracts snapshot into isolated sandbox, executes `PRAGMA integrity_check`, and validates SHA-256 matches manifest.
- **Verification Criteria**: Backup bundle confirmed valid without taking server offline or locking active tables.
