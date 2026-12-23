# Foundry Education Server — Administration Portal Academic Requirements (Stage C)

## Overview

This specification outlines the backend academic services, contracts, and data expectations required by the separately developed Administration Portal.

## Essential Capabilities Required by Admin Portal

1. **Academic Calendar Management**:
   - Create and edit Academic Years (`POST /api/v1/academic-years`).
   - Define Academic Terms (Semesters, Trimesters, Quarters, Summers, Flexible) with registration deadlines (`POST /api/v1/terms`).
   - Define weighted grading periods (`POST /api/v1/terms/:id/grading-periods`).

2. **Program & Degree Catalog**:
   - Manage degree programs and requirements (`/api/v1/programs`).
   - Audit student-program associations (`/api/v1/programs/:id/students`).

3. **Master Course Catalog**:
   - Define institution-wide courses with credit and delivery definitions (`/api/v1/courses`).
   - Establish prerequisite networks with automatic circular reference rejection (`/api/v1/courses/:id/prerequisites`).

4. **Section Scheduling & Faculty Assignment**:
   - Open term sections with maximum seat limits (`/api/v1/sections`).
   - Assign primary instructors, co-instructors, and TAs (`/api/v1/sections/:id/educators`).
   - Configure recurring timetables with automated conflict check (`/api/v1/schedules/check-conflicts`).

5. **Administrative Dashboard & Analytics**:
   - Endpoint: `GET /api/v1/admin/dashboard`
   - Returns live aggregated statistics calculated directly from relational tables:
     - Total registered students
     - Total active educators
     - Total academic programs
     - Total active courses
     - Total scheduled sections
     - Current academic term
