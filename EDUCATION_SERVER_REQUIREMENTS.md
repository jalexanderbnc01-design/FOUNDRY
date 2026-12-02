# FOUNDRY EDUCATION SERVER — ARCHITECTURAL & SYSTEM REQUIREMENTS

## 1. Project Overview & Scope

### 1.1 Purpose
The **Foundry Education Server** is a standalone, authoritative backend service engineered to manage official academic operations for the Foundry School Ecosystem. It provides the single source of truth for institutions, courses, educators, enrollments, assignments, submissions, published grades, attendance, and school announcements.

### 1.2 Ecosystem Topology
The Foundry School Ecosystem is divided into four distinct applications:
1. **Foundry 1.1 (Student Client)** *(Current Repository)*: Local-first intelligent workspace, canvas, and personal AI study studio used by students.
2. **Foundry Education Server** *(Separate Project)*: Authoritative multi-tenant backend API, database, and authentication authority.
3. **Foundry Educator Portal** *(Separate Project)*: Dedicated web interface for teachers to manage courses, grade assignments with rubrics, record attendance, and post announcements.
4. **Foundry Administration Portal** *(Separate Project)*: Administrative interface for school registrars, IT staff, and district superintendents to provision institutions, terms, courses, and user accounts.

**Explicit Boundary Rule**: Neither the Administration Portal nor the Educator Portal shall be built inside the Foundry 1.1 student repository.

---

## 2. Core Functional Requirements

### 2.1 Multi-Tenant Organization & Institution Management
- Support hierarchical tenancy: District / Organization -> Institution / Campus -> Department / School -> Academic Term.
- Independent configuration per institution: grading scales, terms, accreditation codes, timezone, and calendar schedules.
- Data isolation: Strict row-level or schema-level multi-tenant partitioning preventing cross-institution data leakage.

### 2.2 Student & Educator Identity & Profiles
- Authoritative profiles for students (`student_id`, `student_number`, `first_name`, `last_name`, `email`, `program`, `grade_level`, `enrollment_status`).
- Authoritative profiles for educators (`educator_id`, `name`, `email`, `department`, `office_hours`, `title`, `biography`).
- Course and section enrollment mappings: many-to-many relationship between students, educators, and class sections.

### 2.3 Course Catalog & Section Scheduling
- Course definition: code, title, credits, department, syllabus, prerequisites.
- Class sections: section code, term, assigned educators, meeting times, room locations, maximum capacity.
- Synchronization endpoints for student clients to fetch enrolled sections and schedules.

### 2.4 Official Assignments & Submissions
- Assignment creation: title, instructions, attachments, maximum score, weighting, release date, due date, cutoff date, accepted file types, and grading rubric.
- Submission intake:
  - Versioned student submissions (`version_number`, `submitted_at`, `status`).
  - Text response and file attachment storage (S3/GCS compliant object storage).
  - Cryptographic submission receipt generated upon upload (SHA-256 hash returned to student).
  - Plagiarism / similarity inspection hooks (optional plugin architecture).

### 2.5 Gradebook & Published Grades
- Authoritative gradebook supporting numeric scores, letter grades, percentage calculations, weighted categories, and extra credit.
- Grade publication lifecycle: Draft -> In Review -> Published.
- Students must only receive **Published** grades. Draft educator scoring must remain hidden until official release.
- Audit history for any grade modifications after publication (FERPA requirement).

### 2.6 Attendance & Academic Feedback
- Attendance tracking: daily or per-section records (`present`, `absent`, `excused`, `tardy`, `left_early`, `notes`).
- Academic feedback: formal educator commentary tied to courses or assignments, distinct from informal chat.

### 2.7 Learning Materials & Document Repository
- Course syllabi, lecture slides, reading lists, worksheets, and recorded resources published by educators.
- Access-controlled download URLs with expiration signatures.

### 2.8 School Calendar & Announcements
- Academic calendar: term start/end dates, exam periods, holidays, section meeting recurrence, assignment deadlines.
- Institution & Course announcements: broadcasts categorized by priority (`normal`, `urgent`, `emergency`) with read-receipt tracking.

---

## 3. Security, Authentication & Compliance Requirements

### 3.1 Authentication & Session Management
- **Protocol**: OAuth 2.0 / OpenID Connect (OIDC) with PKCE support for client apps.
- **Tokens**:
  - Access Token: Short-lived JWT (15-minute expiration) containing `sub`, `institution_id`, `roles`, and `scopes`.
  - Refresh Token: Long-lived opaque token (7-day expiration) stored in secure HTTP-only cookies or encrypted client storage with automatic token rotation.
- **Enterprise Federation**: SAML 2.0 / Google Workspace / Microsoft Entra ID integration for institutional Single Sign-On (SSO).

### 3.2 Role-Based Access Control (RBAC)
The server must strictly enforce the following permission matrix:

| Resource | Student (Foundry 1.1) | Educator | Department Head | School Administrator |
|---|---|---|---|---|
| **Student Profile** | Read Own | Read Enrolled | Read Department | Read / Write All |
| **Courses & Sections** | Read Enrolled | Read / Write Assigned | Read Department | Read / Write All |
| **Assignments** | Read Assigned | Read / Write Assigned | Read Department | Read / Write All |
| **Submissions** | Read / Create Own | Read All in Section | Read Department | Read All |
| **Published Grades** | Read Own | Read / Write Assigned | Read Department | Read All |
| **Attendance** | Read Own | Read / Write Assigned | Read Department | Read / Write All |
| **Announcements** | Read Published | Create for Section | Create Department | Create School-Wide |

### 3.3 Regulatory Compliance
- **FERPA (Family Educational Rights and Privacy Act)**: Complete audit trail on student academic record access. No public exposure of grades or student identifiers.
- **COPPA (Children’s Online Privacy Protection Act)**: Strict privacy protections for underage students; no behavioral advertising or third-party tracking.
- **Data Encryption**:
  - In Transit: Mandatory TLS 1.3 with HSTS.
  - At Rest: AES-256 encryption for database volumes and S3 file buckets.

---

## 4. Technical Architecture & Technology Recommendations

### 4.1 Recommended Technology Stack
- **Runtime**: Node.js / TypeScript (Fastify or Express) or Go / Python (FastAPI).
- **Primary Database**: PostgreSQL 16+ with Row-Level Security (RLS) for multi-tenant isolation.
- **Object Storage**: AWS S3, Google Cloud Storage, or MinIO for self-hosted institutions.
- **Cache & Message Broker**: Redis 7+ for session revocation, rate-limiting, and Pub/Sub event broadcasting.
- **Documentation**: OpenAPI 3.1.0 generated schemas validating all endpoints.

### 4.2 High Availability & Performance SLA
- Target Availability: 99.9% uptime during academic terms.
- API Response Time: 95th percentile under 120ms for read endpoints; under 250ms for file submission endpoints.
- Scalability: Horizontal autoscaling behind an API gateway with rate-limiting per student client (e.g., 120 req/min).

---

## 5. Integration Contract with Foundry 1.1
The Education Server must implement the exact REST endpoints and JSON schemas specified in:
- `STUDENT_API_CONTRACT.json`
- `ACADEMIC_DATA_OWNERSHIP.md`
- `SCHOOL_PLATFORM_INTEGRATION_GUIDE.md`
