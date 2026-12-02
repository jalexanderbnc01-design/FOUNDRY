# Foundry Education Server — Student Platform API Requirements (Foundry 1.1 Alignment)

## Overview

This document specifies the authoritative contracts consumed by the student-facing Foundry 1.1 application (including the Institution Connection Manager and Education Controller).

## Endpoints Consumed by Student Interface

### 1. `GET /api/v1/students/me/courses`
Provides the student's active enrolled courses for the Education Controller.
- **Contract Schema**:
  ```json
  {
    "ok": true,
    "courses": [
      {
        "enrollmentId": "enr_01",
        "sectionId": "sec_cs101_a",
        "sectionCode": "CS101-A",
        "sectionName": "Introduction to Computer Science (Section A)",
        "courseCode": "CS-101",
        "courseTitle": "Introduction to Computer Science",
        "creditValue": 4.0,
        "deliveryFormat": "in_person",
        "location": "Science Hall 204",
        "termName": "Fall 2026",
        "status": "enrolled",
        "enrolledAt": 1795854000000
      }
    ]
  }
  ```

### 2. `GET /api/v1/courses/:id/curriculum`
Delivers published course curriculum to the student. Draft modules are filtered out server-side.

### 3. `GET /api/v1/schedules` (Student Timetable)
Delivers meeting days, times, and room locations for calendar rendering within the student workspace.

### 4. `POST /api/v1/enrollments`
Enables in-app course registration during open enrollment windows with automatic waitlisting if capacity is reached.

### 5. `GET /api/v1/institution/info` & `/api/v1/health`
Used by the Foundry Institution Connection Manager to authenticate, verify capabilities, and handshake with the authoritative campus server.
