# Foundry Education Server — Student Enrollment API (Phase ES-C06)

## Overview

The Student Enrollment Manager orchestrates course registrations, section capacities, waitlists, and withdrawal history.

## Capacity & Waitlist Workflow

When a student enrolls in a section:
1. **Idempotency**: If the student is already enrolled or waitlisted, the existing enrollment record is returned (`HTTP 201 Created` with existing record ID).
2. **Capacity Validation**:
   - The system checks `currentEnrollment < maxEnrollment`.
   - If space is available, status is set to `enrolled`.
   - If capacity is reached, the student is automatically designated `waitlisted`.
   - If capacity is 0 or section is closed, appropriate lifecycle status is set.
3. **Withdrawal Preservation**:
   - When a student drops or withdraws from a section, the record is NOT deleted.
   - Status is updated to `withdrawn` or `dropped`, preserving chronological enrollment records for transcript integrity and auditing.

## Endpoints

### 1. `POST /api/v1/enrollments`
Enrolls a student in a class section.
- **Access**: `student` (for self) or `institution_admin` (for any student in org)
- **Request Body**:
  ```json
  {
    "sectionId": "sec_cs101_a",
    "studentId": "prof_stu_001" // Optional for students (inferred from JWT)
  }
  ```
- **Response**:
  ```json
  {
    "ok": true,
    "enrollment": {
      "id": "enr_1795854000_a1b2",
      "studentId": "prof_stu_001",
      "sectionId": "sec_cs101_a",
      "termId": "term_fa26",
      "status": "enrolled",
      "enrolledAt": 1795854000000
    }
  }
  ```

### 2. `GET /api/v1/enrollments`
Lists enrollments, filterable by `sectionId`, `studentId`, and `status`.

### 3. `PATCH /api/v1/enrollments/:id`
Updates enrollment status.
- **Access**: `institution_admin` or owning `student` (for withdrawal)
- **Request Body**:
  ```json
  {
    "status": "withdrawn"
  }
  ```
- **Status values**: `enrolled`, `waitlisted`, `dropped`, `withdrawn`, `completed`.
