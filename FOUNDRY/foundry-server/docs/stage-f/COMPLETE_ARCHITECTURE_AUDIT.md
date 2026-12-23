# COMPLETE ARCHITECTURE AUDIT
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Executive Summary

This architecture audit provides an exhaustive, factual inventory of the Foundry Education Server codebase at the completion of Stage F (`ES-F01` through `ES-F14`). The server serves as the authoritative backend for the Foundry educational ecosystem, supporting the Foundry School Platform, the Foundry Administration Portal, and the Foundry Educator Portal.

The audit verified all server modules, database tables, API routes, security boundaries, and operational mechanisms against the master architectural specifications in `FOUNDRY_APP_DNA.md`.

---

### 2. Runtime Environment & Core Technologies

| Component | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Runtime** | Node.js | v22.14.0+ | Server-side JavaScript runtime with native SQLite support (`node:sqlite`) |
| **Language** | TypeScript | 5.8.2 | Strict-mode static typing across server and SDK |
| **HTTP Framework** | Express | 4.21.2 | Minimalist HTTP server with routing and middleware pipelines |
| **Database Engine** | SQLite (WAL mode) | 3.45+ via `node:sqlite` | Single-file embedded relational storage with Write-Ahead Logging |
| **Execution Tool** | tsx | 4.21.0 | TypeScript execution and development runner |
| **Cryptography** | Node.js `node:crypto` | Built-in | PBKDF2-SHA512 password hashing, HMAC-SHA256 JWT tokens, SHA-256 backup checksums |
| **Specification** | OpenAPI | 3.1.0 (v1.5.0) | Complete REST API contract in `OPENAPI.yaml` |
| **Client SDK** | `@foundry/education-sdk` | 1.0.0-rc.1 | Typed client library in `/foundry-server/sdk/` |

---

### 3. Database Architecture & Schema Evolution

The database operates on a single connection coordinator using SQLite's Write-Ahead Logging (`PRAGMA journal_mode = WAL`), with foreign keys strictly enforced (`PRAGMA foreign_keys = ON`), normal synchronous commits (`PRAGMA synchronous = NORMAL`), and optimized busy timeouts (`PRAGMA busy_timeout = 5000`).

The database schema comprises **69 tables** across **5 sequential migrations**:

#### Migration Inventory
1. **`001_core_schema.sql` (Stage A)**:
   - Core administrative entities: `organizations`, `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `sessions`, `refresh_tokens`, `audit_logs`.
   - Core tenant isolation and authentication primitives.
2. **`002_institution_schema.sql` (Stage B)**:
   - Institutional governance entities: `campuses`, `departments`, `buildings`, `rooms`, `user_profiles`, `organization_policies`, `academic_calendars`, `holiday_schedules`.
   - Comprehensive multi-role user profile extension.
3. **`003_academic_schema.sql` (Stage C)**:
   - Academic structure: `academic_years`, `academic_terms`, `academic_programs`, `program_requirements`, `courses`, `course_prerequisites`, `class_sections`, `student_enrollments`, `educator_assignments`, `curriculum_modules`, `class_schedules`.
   - Authoritative relationships between departments, courses, sections, faculty, and students.
4. **`004_lms_schema.sql` (Stage D)**:
   - Coursework and grading entities: `assignments`, `submissions`, `submission_attachments`, `grading_categories`, `gradebook_entries`, `rubrics`, `rubric_criteria`, `rubric_evaluations`, `feedback_entries`, `assessments`, `assessment_questions`, `assessment_attempts`, `assessment_responses`.
   - Authoritative assessment and evaluation engine.
5. **`005_collaboration_schema.sql` (Stage E)**:
   - Communication and sync entities: `attendance_records`, `learning_resources`, `media_assets`, `announcements`, `calendar_events`, `event_attendees`, `direct_messages`, `message_recipients`, `discussion_topics`, `discussion_posts`, `notifications`, `notification_delivery_attempts`, `support_appointments`, `sync_events`, `sync_cursors`.
   - Multi-device delta synchronization, messaging, media distribution, and attendance tracking.

---

### 4. API Surface & Module Inventory

The API surface spans **36 route modules** providing **251 individual endpoints**, all prefixed under `/api/v1` (with standard `/health` and `/ready` probes at root).

| Module File | Top-Level Prefix | Endpoint Count | Primary Capabilities |
| :--- | :--- | :--- | :--- |
| `routes/auth.ts` | `/api/v1/auth` | 6 | Login, token refresh, logout, session revocation, current user profile |
| `routes/system.ts` | `/api/v1/system` | 4 | Handshake, system capabilities, version checks, legacy handshake parity |
| `routes/admin.ts` | `/api/v1/admin` | 14 | System diagnostics, database integrity, backup generation, backup verification, restore, audit logs |
| `routes/organizations.ts` | `/api/v1/organizations` | 8 | Institution CRUD, policies, status updates, tenant metadata |
| `routes/campuses.ts` | `/api/v1/campuses` | 6 | Multi-campus management, buildings, physical locations |
| `routes/departments.ts` | `/api/v1/departments` | 6 | Academic departments, departmental leadership, budget codes |
| `routes/academic_terms.ts` | `/api/v1/terms` | 8 | Academic years, terms, quarters, semesters, enrollment windows |
| `routes/academic_programs.ts` | `/api/v1/programs` | 8 | Degree and certificate programs, credit requirements, catalog |
| `routes/courses.ts` | `/api/v1/courses` | 8 | Course catalog, course codes, syllabus links, prerequisites |
| `routes/sections.ts` | `/api/v1/sections` | 12 | Class section scheduling, capacity, roster queries, educator assignments |
| `routes/enrollments.ts` | `/api/v1/enrollments` | 8 | Student enrollment management, drop/withdraw workflows, waitlists |
| `routes/educators.ts` | `/api/v1/educators` | 6 | Educator profiles, departmental assignments, teaching load |
| `routes/students.ts` | `/api/v1/students` | 8 | Student profiles, academic records, enrollment history, Foundry 1.1 aliases |
| `routes/assignments.ts` | `/api/v1/assignments` | 10 | Coursework creation, publication, due dates, learning objectives |
| `routes/submissions.ts` | `/api/v1/submissions` | 8 | Student work submission, drafts, final turns, attachments |
| `routes/gradebook.ts` | `/api/v1/sections/:id/gradebook` | 8 | Section gradebook views, grading categories, grade calculation |
| `routes/rubrics.ts` | `/api/v1/rubrics` | 8 | Rubric templates, criterion levels, scoring guides, evaluation records |
| `routes/feedback.ts` | `/api/v1/feedback` | 6 | Written qualitative feedback, audio feedback notes, publication status |
| `routes/assessments.ts` | `/api/v1/assessments` | 12 | Quizzes, exams, auto-grading, attempt tracking, secure question delivery |
| `routes/attendance.ts` | `/api/v1/attendance` | 8 | Authoritative attendance recording, excused notes, section attendance views |
| `routes/materials.ts` | `/api/v1/materials` | 8 | Course learning materials, file upload, stream/download, access tracking |
| `routes/media.ts` | `/api/v1/media` | 6 | Educational media asset management, metadata, streaming tokens |
| `routes/announcements.ts` | `/api/v1/announcements` | 8 | Institution, department, and section-level broadcasts, priority flags |
| `routes/calendar.ts` | `/api/v1/calendar` | 8 | Institutional and academic calendar events, schedules, deadlines |
| `routes/messaging.ts` | `/api/v1/messages` | 10 | Direct messaging between educators and students, thread history |
| `routes/discussions.ts` | `/api/v1/discussions` | 10 | Classroom discussion forums, topics, threaded replies, moderation |
| `routes/notifications.ts` | `/api/v1/notifications` | 8 | In-app notification inbox, read/unread states, user preferences |
| `routes/appointments.ts` | `/api/v1/appointments` | 8 | Office hours scheduling, academic advising, student support slots |
| `routes/sync.ts` | `/api/v1/sync` | 6 | Incremental cursor synchronization, delta queries, workspace push control |
| `routes/curriculum.ts` | `/api/v1/curriculum` | 6 | Curriculum modules, learning standards, course mapping |
| `routes/schedules.ts` | `/api/v1/schedules` | 6 | Timetables, meeting times, conflict detection endpoint |
| `routes/roles.ts` | `/api/v1/roles` | 6 | RBAC role definitions and permission mapping |
| `routes/users.ts` | `/api/v1/users` | 8 | User lifecycle, status updates, suspension revocation |
| `routes/audit.ts` | `/api/v1/audit` | 4 | Security and administrative audit trail querying |
| `routes/demo.ts` | `/api/v1/demo` | 2 | Deterministic demo database reset (environment-restricted) |
| `routes/health.ts` | `/health`, `/ready` | 2 | Liveness and readiness probes |

---

### 5. Architectural Quality Attributes

1. **Multi-Tenant Isolation**:
   - Every database query for tenant-owned data incorporates explicit `organization_id` matching.
   - Admin and Educator tokens are cryptographically signed with `orgId` and strictly validated at the middleware layer (`requireTenantAccess`).
2. **Section-Level Educator Authorization**:
   - In addition to role validation, educator endpoints for submissions, gradebook, rubrics, feedback, and discussions enforce `sectionService.isEducatorAssigned(orgId, sectionId, educatorId)`. Educators cannot view or modify sections they do not teach.
3. **Assessment Integrity**:
   - Quizzes with `manual` release policies strictly conceal `correctAnswer`, `correctAnswerJson`, and `explanation` from students until the educator releases results.
4. **File Confinement & Upload Security**:
   - Uploads are assigned random UUID storage keys and stored in `data/uploads/`, completely isolated from executable server paths.
   - Extension blocklists and magic-byte checks prevent binary and script masquerading. Path traversal and symlink dereferencing are completely blocked.
5. **Database Resilience & Hot Backups**:
   - SQLite WAL concurrency enables non-blocking atomic backups via `VACUUM INTO`.
   - Tamper-proofing with SHA-256 integrity digests and isolated in-memory verification before restoration.
