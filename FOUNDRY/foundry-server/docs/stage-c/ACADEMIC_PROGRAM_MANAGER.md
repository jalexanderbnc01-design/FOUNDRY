# Foundry Education Server — Academic Program Manager (Phase ES-C02)

## Overview

The Academic Program Manager handles curricula, degree tracks, certifications, and student program affiliations.

## Program Types Supported
- `general`: General education foundation
- `high_school`: Secondary school diploma curriculum
- `associates`: Associate degree (e.g. AS, AA)
- `bachelors`: Bachelor of Science / Arts (e.g. BS-CS, BS-EE)
- `graduate`: Master's or Doctoral programs (MS, PhD)
- `certificate`: Specialized professional certificate
- `technical`: Vocational or trade training program

## Endpoints

### 1. `POST /api/v1/programs`
Creates a degree program within an academic department.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "departmentId": "dept_cs",
    "name": "B.S. Computer Science & AI",
    "code": "BS-CSAI",
    "description": "Comprehensive four-year curriculum covering algorithms, systems, and deep learning.",
    "programType": "bachelors",
    "requiredCredits": 128,
    "estimatedDuration": "4 years"
  }
  ```

### 2. `GET /api/v1/programs`
Lists all academic programs offered by the institution, optionally filtered by `departmentId`.

### 3. `POST /api/v1/programs/:id/students`
Associates a student profile with an academic program.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "studentId": "prof_stu_001",
    "enrollmentStatus": "active"
  }
  ```

### 4. `GET /api/v1/programs/:id/students`
Retrieves all student profiles currently enrolled in or completed a program.
