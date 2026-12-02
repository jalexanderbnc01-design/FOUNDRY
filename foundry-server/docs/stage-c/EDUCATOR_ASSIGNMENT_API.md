# Foundry Education Server — Educator Assignment & Roster API (Phase ES-C05)

## Overview

The Educator Assignment Manager binds faculty to class sections with pedagogical roles and role-scoped permissions. It strictly governs educator authorization to view student rosters.

## Instructor Roles Supported

1. `primary_instructor`: Head faculty member with complete pedagogical authority over syllabus, grade submission, and roster management.
2. `co_instructor`: Peer faculty member sharing teaching and grading duties.
3. `teaching_assistant`: Graduate or student assistant with scoped roster and grading permissions.
4. `lab_instructor`: Specialized instructor managing practical lab sections.

## Endpoints

### 1. `POST /api/v1/sections/:id/educators`
Assigns an educator to a section.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "educatorId": "prof_edu_01",
    "role": "primary_instructor",
    "permissions": {
      "roster": true,
      "grades": true,
      "curriculum": true
    }
  }
  ```
- **Security Check**: Enforces role verification. Requests by students return `HTTP 403 Forbidden`.

### 2. `GET /api/v1/sections/:id/educators`
Lists all instructional staff assigned to a section.

### 3. `DELETE /api/v1/sections/:id/educators/:educatorId`
Removes an educator from a section.
- **Access**: `institution_admin`
- **Effect**: Instantly revokes educator access to the section roster, gradebooks, and assigned schedule views.

### 4. `GET /api/v1/sections/:id/roster`
Retrieves the authoritative student roster for a section.
- **Access**: Assigned Educators or `institution_admin`
- **Security & Privacy Enforcement**:
  - If requested by an educator NOT assigned to the section: returns `HTTP 403 Forbidden`.
  - If requested by a student: returns `HTTP 403 Forbidden`. Peers cannot inspect the full institutional roster.
- **Response**:
  ```json
  {
    "ok": true,
    "sectionId": "sec_cs101_a",
    "roster": [
      {
        "enrollmentId": "enr_01",
        "studentProfileId": "prof_stu_001",
        "studentNumber": "STU-2026-001",
        "firstName": "Alex",
        "lastName": "Mercer",
        "displayName": "Alex Mercer",
        "email": "student.alex@example.test",
        "program": "Computer Science",
        "gradeLevel": "Freshman",
        "status": "enrolled",
        "enrolledAt": 1795854000000
      }
    ]
  }
  ```
