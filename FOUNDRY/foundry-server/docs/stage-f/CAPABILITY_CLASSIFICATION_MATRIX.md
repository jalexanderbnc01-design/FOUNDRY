# CAPABILITY CLASSIFICATION MATRIX
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Classification Taxonomy

To ensure absolute engineering transparency, all system capabilities are categorized into one of six standard operational statuses:

| Status Code | Definition | Production Expectation |
| :--- | :--- | :--- |
| **Operational** | Fully implemented, automated tests passing, resilient, and ready for production use. | Ready for general use without modification. |
| **Partially Implemented** | Core business logic functional, but specific edge cases or ancillary features remain stubbed or simplified. | Usable within documented constraints; roadmap items identified. |
| **Configuration Dependent** | Functional logic is complete, but execution depends on deployment-time configuration flags or environment variables. | Requires explicit environment configuration before activation. |
| **Prototype Only** | Initial mock or non-blocking implementation provided to unblock client interface development. | Must not be relied upon for critical production operations. |
| **Not Configured / Adapter Ready** | Architecture and interfaces defined, but external third-party integration service is not provisioned or configured. | Safe fallback behavior executed (e.g., recorded in database without dispatch). |
| **Planned / Missing** | Identified in architectural roadmap but not implemented in the current codebase. | Scheduled for future development stages. |

---

### 2. Comprehensive Capability Matrix

| Capability / Feature Area | Implementation Path | Status | Validation Evidence | Notes / Constraints |
| :--- | :--- | :--- | :--- | :--- |
| **PBKDF2-SHA512 Password Hashing** | `src/services/auth.service.ts` | **Operational** | 334 tests passing | 100,000 iterations, 32-byte unique salt per user. |
| **JWT Key Rotation Window** | `src/middleware/auth.ts` | **Operational** | Test F13 passing | Dual-secret evaluation (`JWT_SECRET` then `JWT_PREVIOUS_SECRET`). |
| **Single-Use Refresh Replay Protection** | `src/services/auth.service.ts` | **Operational** | Test F15 passing | Replayed refresh token revokes all user sessions immediately. |
| **User Suspension Immediate Revocation** | `src/middleware/auth.ts` | **Operational** | Test F14 passing | Active tokens return HTTP 403 instantly upon user suspension. |
| **Role-Based Access Control (RBAC)** | `src/middleware/rbac.ts` | **Operational** | Stages A–F tests | Granular roles: `super_admin`, `admin`, `educator`, `student`. |
| **Multi-Tenant Isolation** | `src/middleware/tenant.ts` | **Operational** | Test F41 passing | Strict `organization_id` boundary enforcement on all entity queries. |
| **Section-Level Educator Authorization** | `src/services/section.service.ts` | **Operational** | Test F36 passing | Unassigned educators cannot grade, review, or evaluate sections. |
| **SQLite WAL Persistence & Migrations** | `src/database/index.ts` | **Operational** | 334 tests passing | Fast WAL mode, foreign keys enabled, single connection coordinator. |
| **Institution Governance (Campuses, Depts)** | `src/routes/organizations.ts` | **Operational** | Stage B tests | Multi-campus, department heads, room directory, policies. |
| **Academic Hierarchy (Terms, Courses, Sections)**| `src/routes/academic_terms.ts` | **Operational** | Stage C tests | Academic years, terms, catalog prerequisites, section capacities. |
| **Coursework & Submissions Lifecycle** | `src/routes/assignments.ts` | **Operational** | Stage D tests | Assignments, student submissions, drafts, attachments, status. |
| **Authoritative Gradebook & Weighted Categories**| `src/routes/gradebook.ts` | **Operational** | Stage D tests | Categorized scoring, weights, overrides, GPA calculation. |
| **Rubric Scoring Engine** | `src/routes/rubrics.ts` | **Operational** | Stage D tests | Criterion definitions, performance levels, point scoring. |
| **Qualitative Feedback & Voice Notes** | `src/routes/feedback.ts` | **Operational** | Stage D tests | Written and audio feedback notes with draft/published state. |
| **Secure Assessments & Question Delivery** | `src/routes/assessments.ts` | **Operational** | Test F38 passing | Strips `correctAnswer` and explanation for students under manual release. |
| **Classroom Attendance Records** | `src/routes/attendance.ts` | **Operational** | Stage E tests | Authoritative attendance statuses, excuses, section tracking. |
| **File Storage & Magic-Byte Validation** | `src/services/resource.service.ts`| **Operational** | Test F25 passing | Isolated `data/uploads/`, UUID keys, extension check, byte header check. |
| **Symlink Dereference & Traversal Blocking** | `src/routes/materials.ts` | **Operational** | Test F27 passing | Absolute path confinement; symlinks refused with HTTP 404. |
| **Multi-App System Handshake** | `src/routes/system.ts` | **Operational** | Test F01 passing | Unified `GET /api/v1/system/handshake` for all Foundry portals. |
| **System Diagnostics & Telemetry** | `src/routes/admin.ts` | **Operational** | Test F28 passing | Memory, DB size, table counts, connection metrics, uptime. |
| **Database Hot Backup & Tamper Verification** | `src/services/database_maintenance.service.ts` | **Operational** | Tests F30–F33 passing | Hot `VACUUM INTO`, SHA-256 integrity check, temp restore test. |
| **Incremental Delta Synchronization** | `src/services/sync.service.ts` | **Operational** | Tests F17–F20 passing | Cursor-based sync, persistent cursor ack, dropped enrollment revocation. |
| **Workspace Push Restriction** | `src/routes/sync.ts` | **Operational** | Test F21 passing | `POST /api/v1/sync/workspace-push` returns HTTP 403 Forbidden. |
| **Foundry Shared SDK (`@foundry/education-sdk`)**| `/foundry-server/sdk/` | **Operational** | Compiles cleanly, used in tests | Fully typed client, auto-refresh on 401, error classification. |
| **Schedule Conflict Detection** | `src/routes/schedules.ts` | **Prototype Only** | Verified in review | `POST /api/v1/schedules/check-conflicts` returns `{ ok: true, hasConflicts: false }`. Complex room/educator overlap calculation is a prototype stub. |
| **Legacy Foundry 1.1 Field Parity** | `src/routes/students.ts` | **Partially Implemented**| Stage A/E tests | Backward-compatible endpoints present; minor casing differences handled via SDK aliases. |
| **Production Mode Safeguards** | `src/config/index.ts` | **Configuration Dependent** | Validated in F10/F42 | Requires `JWT_SECRET` >= 32 chars in production mode; blocks demo seed resets. |
| **Demo Institution Re-seeding** | `src/database/seed/demo_seed.ts`| **Configuration Dependent** | Stage A–F tests | Available in development/demo mode; rejected with exit code 1 in production. |
| **PostgreSQL Connection Pool (`postgres_pool`)**| `src/database/index.ts` | **Planned / Missing** | Checked in audit | Not installed; no `pg` package present. SQLite WAL is the sole active persistence engine. |
| **Outbound Email Delivery (SMTP/SES)** | `src/services/notification.service.ts` | **Not Configured / Adapter Ready** | Audit verified | Recorded truthfully in database as `not_configured`. |
| **Mobile Push & Desktop Notifications** | `src/services/notification.service.ts` | **Not Configured / Adapter Ready** | Audit verified | Recorded truthfully in database as `not_configured`. |
| **External Antivirus / Malware Scanner** | `src/services/resource.service.ts`| **Not Configured / Adapter Ready** | Audit verified | In-process magic-byte checks active; external daemon reported as `not_configured`. |
| **Enterprise SSO (SAML 2.0 / OIDC)** | `src/services/auth.service.ts` | **Not Configured / Adapter Ready** | Audit verified | Architecture ready for identity provider federation; local credentials active. |
