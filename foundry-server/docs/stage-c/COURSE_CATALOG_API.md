# Foundry Education Server — Course Catalog & DAG API (Phase ES-C03)

## Overview

The Course Catalog maintains reusable course master definitions independent of specific term offerings. It features an automated Directed Acyclic Graph (DAG) cycle detection engine that prevents circular prerequisite dependencies.

## Directed Acyclic Graph (DAG) Cycle Prevention

When establishing course prerequisites via `POST /api/v1/courses/:id/prerequisites`, the system enforces DAG properties:
1. Direct self-prerequisite check: `courseId !== prerequisiteCourseId`.
2. Transitive graph traversal: If course B requires course A, course A cannot be updated to require course B (or any transitive dependent of B).
3. If an indirect cycle is detected, the operation is rejected with `HTTP 400 Bad Request` and message: `"Circular prerequisite detected: adding this requirement creates a dependency loop."`

## Endpoints

### 1. `POST /api/v1/courses`
Creates a course definition.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "departmentId": "dept_cs",
    "code": "CS-301",
    "title": "Compiler Design and Automata",
    "description": "Theory of lexical analysis, parsing, and code generation.",
    "academicLevel": "undergraduate",
    "creditValue": 4.0,
    "instructionalHours": 60,
    "deliveryFormat": "in_person"
  }
  ```
- **Error Response on Duplicate Code**:
  - `HTTP 400 Bad Request`: `{"ok": false, "error": "A course with code 'CS-301' already exists in this institution."}`

### 2. `GET /api/v1/courses`
Searches course definitions.
- **Query Parameters**:
  - `search`: Matches against `title`, `code`, or `description`.
  - `departmentId`: Filters courses belonging to a specific department.
  - `academicLevel`: `undergraduate`, `graduate`, `remedial`, etc.

### 3. `POST /api/v1/courses/:id/prerequisites`
Assigns a prerequisite requirement.
- **Access**: `institution_admin`
- **Request Body**:
  ```json
  {
    "prerequisiteCourseId": "crs_cs101"
  }
  ```

### 4. `GET /api/v1/courses/:id/prerequisites`
Returns full prerequisite course definitions required before a student can register for the course.
