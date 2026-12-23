# Foundry Education Server — Academic Term Manager (Phase ES-C01)

## Overview

The Academic Term Manager establishes the authoritative temporal structure for an educational institution. It organizes time into Academic Years, Terms, and sub-term Grading Periods.

## Endpoints

### 1. `POST /api/v1/academic-years`
Creates an academic year.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "name": "Academic Year 2026-2027",
    "code": "AY26-27",
    "startDate": "2026-08-24",
    "endDate": "2027-05-14",
    "isCurrent": true
  }
  ```
- **Validation**:
  - `startDate` and `endDate` must be valid ISO date strings.
  - `startDate` must be strictly earlier than `endDate`.

### 2. `GET /api/v1/academic-years`
Lists academic years for the caller's institution.
- **Access**: Authenticated users

### 3. `POST /api/v1/terms`
Creates an academic term linked to an academic year.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "academicYearId": "ay_2026_2027",
    "name": "Fall 2026",
    "code": "FA26",
    "termType": "semester",
    "startDate": "2026-08-24",
    "endDate": "2026-12-18",
    "enrollmentOpeningDate": "2026-07-01",
    "enrollmentClosingDate": "2026-09-05",
    "status": "active"
  }
  ```
- **Validation**:
  - Term type must be one of: `semester`, `trimester`, `quarter`, `summer`, `flexible`.
  - Date ordering: `startDate < endDate`. If registration dates provided, `enrollmentOpeningDate <= enrollmentClosingDate`.

### 4. `GET /api/v1/terms/active`
Retrieves the current active term for the institution.
- **Response**:
  ```json
  {
    "ok": true,
    "term": {
      "id": "term_fa26",
      "name": "Fall 2026",
      "code": "FA26",
      "status": "active",
      "isCurrent": 1
    }
  }
  ```

### 5. `POST /api/v1/terms/:id/grading-periods`
Creates a grading evaluation period within a term.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "name": "Midterm Examination Period",
    "startDate": "2026-10-12",
    "endDate": "2026-10-23",
    "weight": 0.4
  }
  ```
