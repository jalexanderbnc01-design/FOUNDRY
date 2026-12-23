# Foundry Education Server — Curriculum Manager (Phase ES-C08)

## Overview

The Curriculum Manager provides structured authoring and version control for course modules, syllabi, and competency objectives. It enforces role-based visibility to safeguard instructional drafts.

## Visibility & Publication Governance

- **Draft Modules (`status: "draft"`)**: Visible only to faculty members assigned to the course and institution administrators. Students cannot see draft curriculum modules under any circumstances.
- **Published Modules (`status: "published"`)**: Authoritative curriculum released to all enrolled students and instructional staff.
- **Learning Objectives**: Stored as a structured JSON array representing demonstrable student competencies.

## Endpoints

### 1. `POST /api/v1/courses/:id/curriculum`
Creates or updates a curriculum module for a course.
- **Access**: `educator` or `institution_admin`
- **Request Body**:
  ```json
  {
    "title": "Module 1: Lexical Analysis",
    "description": "DFA state transitions, regular expressions, and tokenization algorithms.",
    "version": "1.0",
    "status": "published",
    "learningObjectives": [
      "Understand regular grammars and finite state machines",
      "Implement a deterministic lexical scanner in C++"
    ]
  }
  ```

### 2. `GET /api/v1/courses/:id/curriculum`
Retrieves curriculum modules for a course.
- **Behavior**:
  - If caller is a **student**: Automatically applies `WHERE status = 'published'`. Draft modules are excluded.
  - If caller is an **educator** or **admin**: Returns both draft and published modules.
- **Response**:
  ```json
  {
    "ok": true,
    "curriculum": [
      {
        "id": "mod_01",
        "title": "Module 1: Lexical Analysis",
        "description": "DFA state transitions, regular expressions, and tokenization algorithms.",
        "version": "1.0",
        "status": "published",
        "learningObjectives": [
          "Understand regular grammars and finite state machines",
          "Implement a deterministic lexical scanner in C++"
        ],
        "createdAt": 1795854000000
      }
    ]
  }
  ```
