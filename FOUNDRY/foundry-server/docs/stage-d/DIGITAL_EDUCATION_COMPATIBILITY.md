# Digital Education Ecosystem Compatibility (ES-D09)

## 1. Overview
`FOUNDRY-SERVER` preserves backward compatibility with the Foundry 1.1 student client handshake (`/api/v1/health`, `/api/v1/system/version`, `/api/v1/system/capabilities`, `/api/v1/institution/info`, `/api/v1/student/profile`) while supporting bidirectional provenance for external Digital Education LMS integrations.

---

## 2. Provenance Fields
Tables `assignments`, `submissions`, and `gradebook_entries` carry three provenance columns:
- `source_system_id`: Identifier of the originating external platform (e.g., `"canvas-lms"`, `"google-classroom"`, `"blackboard"`).
- `external_record_id`: Foreign record key in the source system.
- `provenance_json`: Structured synchronization metadata (`importedAt`, `syncAgent`, checksums).

---

## 3. Separation of Concerns
- **Authoritative Institution Records**: Managed exclusively by `FOUNDRY-SERVER` under institution RBAC and `organization_id` tenant scoping.
- **Personal Student Workspace**: Stored locally in the Foundry 1.1 client SQLite workspace (whiteboards, personal notes, AI chat, local research). What-if grade projections (`POST /students/me/grades/projection`) explicitly tag responses `isUnofficial: true` and never write to institutional tables.
