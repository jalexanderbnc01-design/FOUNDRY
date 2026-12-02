# Foundry Education Server — Class Section Manager (Phase ES-C04)

## Overview

The Class Section Manager instantiates catalog courses into term-specific offerings. Sections govern scheduling, enrollment capacity, location, and instructional delivery.

## Section Status Lifecycle

Sections follow strict state transitions:
1. `draft`: Being configured by department administrators.
2. `scheduled`: Placed on academic timetable, awaiting registration opening.
3. `open`: Accepting student enrollments.
4. `full`: Maximum enrollment capacity reached; further requests waitlisted.
5. `active`: Term started; classes in active session.
6. `completed`: Term concluded; grades finalized.
7. `cancelled`: Section discontinued.
8. `archived`: Historical reference.

## Endpoints

### 1. `POST /api/v1/sections`
Creates a new class section.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "courseId": "crs_cs101",
    "termId": "term_fa26",
    "campusId": "camp_sut_main",
    "sectionCode": "CS101-A",
    "sectionName": "Introduction to Computer Science (Section A)",
    "maxEnrollment": 40,
    "deliveryFormat": "in_person",
    "location": "Science Hall 204",
    "startDate": "2026-08-24",
    "endDate": "2026-12-18"
  }
  ```
- **Validation**:
  - `courseId` must exist within caller's institution.
  - `termId` must exist within caller's institution.
  - If course or term is missing/unauthorized, returns `HTTP 400 Bad Request`.

### 2. `GET /api/v1/sections`
Lists class sections with optional filters by `termId`, `courseId`, and `status`.

### 3. `GET /api/v1/sections/:id`
Retrieves comprehensive details for a specific section, including course title, term dates, and current enrollment count.
