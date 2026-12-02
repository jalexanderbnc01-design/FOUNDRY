# Foundry Education Server — Stage E Security & Privacy Review

## 1. Tenant & Ownership Isolation
- Every query across all 27 Stage E tables filters explicitly by `organization_id` derived from the verified JWT session.
- Cross-tenant probing (verified across `E78`–`E87` using `admin@example.test` against `org_sut_01` records) returns `404` or empty institution-scoped sets.

## 2. File Upload & Attachment Confinement
- Learning resource uploads (`resource.service.ts`) reject `..`, `/`, and `\` path segments, block executable file extensions (`.exe`, `.sh`, `.bat`, `.cmd`, `.msi`, `.vbs`, `.ps1`, `.dll`, `.so`), enforce a 50 MB size ceiling, and confine disk writes strictly inside `foundry-server/data/uploads`.
- Messaging attachment metadata (`messaging.service.ts`) validates filenames identically before persisting.

## 3. Sensitive Record & Academic Privacy Protection
- **Draft & Private Content Protection**: Draft attendance (`is_published = 0`), draft materials, draft media/transcripts, draft announcements, and draft discussion topics return `403` to students.
- **Notification Guardrails**: `notification.service.ts` rejects `draft_grade` and `private_note` notifications (`403`), and `gradebook.service.ts` never generates notifications for draft grades.
- **Confidential Student Support**: `support.service.ts` strips `providerNotesPrivate` from student responses and blocks unassigned educators (`403`) from accessing another provider's appointment details.
- **Personal Workspace Boundary**: `POST /api/v1/sync/workspace-push` rejects client workspace pushes (`403`), ensuring institutional records remain authoritative.
- **Communication Policies**: Cross-institution messaging is blocked (`403`), and student-to-student messaging defaults to policy-gated restriction unless enabled by an institution administrator.
