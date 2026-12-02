# Foundry Education Server — Educator Portal API Requirements (Stage C)

## Overview

This specification details the backend services provided to the separately developed Educator Portal. It enforces instructional boundaries, privacy rules, and curriculum authoring capabilities.

## Endpoints Consumed by Educator Portal

### 1. `GET /api/v1/educators/me/classes`
Retrieves all class sections where the authenticated educator is assigned as primary instructor, co-instructor, or TA.
- **Payload**:
  ```json
  {
    "ok": true,
    "classes": [
      {
        "id": "sec_cs101_a",
        "sectionCode": "CS101-A",
        "sectionName": "Introduction to Computer Science (Section A)",
        "courseCode": "CS-101",
        "courseTitle": "Introduction to Computer Science",
        "deliveryFormat": "in_person",
        "location": "Science Hall 204",
        "termName": "Fall 2026",
        "role": "primary_instructor",
        "permissions": {
          "roster": true,
          "grades": true,
          "curriculum": true
        }
      }
    ]
  }
  ```

### 2. `GET /api/v1/sections/:id/roster`
Retrieves the class roster for an assigned section.
- Returns student names, emails, student IDs, grade levels, and enrollment statuses (`enrolled`, `waitlisted`).
- Unassigned faculty attempts return `HTTP 403 Forbidden`.

### 3. `POST /api/v1/courses/:id/curriculum`
Allows educators to author and publish curriculum modules, assign syllabus outlines, and configure learning objectives.

### 4. `GET /api/v1/schedules?sectionId=:id`
Provides the weekly timetable for assigned classes to render in the educator's weekly calendar view.
