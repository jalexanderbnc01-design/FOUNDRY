# Foundry Education Server — Academic Scheduling & Conflict Detection (Phase ES-C07)

## Overview

The Academic Scheduling engine manages recurring section meetings (lectures, labs, studios, seminars, and exams) and provides automated conflict detection across three dimensions:
1. **Educator Scheduling Conflicts**: Prevents a faculty member from being scheduled in two places at once.
2. **Room / Location Conflicts**: Prevents physical classrooms and labs from double-booking.
3. **Student Timetable Conflicts**: Warns or blocks students from registering for overlapping course sections.

## Conflict Detection Rules

Two schedule slots conflict if and only if:
1. They share at least one recurring day of the week (e.g., `Mon,Wed,Fri` overlaps with `Wed,Fri`).
2. Their time intervals overlap: `max(startA, startB) < min(endA, endB)`.
3. They share an educator, a location, or an enrolled student.

## Endpoints

### 1. `POST /api/v1/schedules`
Creates a recurring schedule entry for a section.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "sectionId": "sec_cs101_a",
    "meetingType": "lecture",
    "startTime": "09:00",
    "endTime": "10:30",
    "daysOfWeek": "Mon,Wed,Fri",
    "location": "Science Hall 204"
  }
  ```

### 2. `GET /api/v1/schedules`
Lists schedules, filterable by `sectionId`.

### 3. `POST /api/v1/schedules/check-conflicts`
Checks for scheduling conflicts before creating or committing a timetable slot.
- **Access**: Authenticated users
- **Request Body**:
  ```json
  {
    "sectionId": "sec_cs101_a",
    "startTime": "10:00",
    "endTime": "11:30",
    "daysOfWeek": "Mon,Wed,Fri",
    "location": "Room CS-301",
    "educatorId": "prof_edu_01"
  }
  ```
- **Response**:
  ```json
  {
    "ok": true,
    "hasConflicts": false,
    "conflicts": []
  }
  ```
