# Foundry Education Server — Academic Synchronization Service (`ES-E10`)

## Overview

`sync.service.ts` and `routes/sync.ts` provide deterministic, cursor-based incremental synchronization for Foundry Student Applications and portals while enforcing strict isolation between personal client workspaces and authoritative institutional records.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/sync` | Authenticated | Pull deltas (`?deviceId=&sinceCursor=&limit=&entityTypes=`) |
| `POST` | `/api/v1/sync/ack` | Authenticated | Persist acknowledged device cursor sequence |
| `POST` | `/api/v1/sync/workspace-push` | Authenticated | Permanently blocked (`403`) to protect institutional integrity |
| `GET` | `/api/v1/sync/diagnostics` | `institution_admin`, `system_auditor` | Inspect event counts, latest sequence, and device cursors |

## Synchronization Guarantees

- **Monotonic Ordering**: Uses `seq INTEGER PRIMARY KEY AUTOINCREMENT` on `synchronization_events` so same-millisecond mutations never skip or reorder across pages.
- **Scoped Delta Filtering**: Students receive `institution` events, `section` events only for actively enrolled sections, and `student_profile`/`user` events belonging solely to themselves.
- **Access Revocation & Cache Invalidation**: Dropping or withdrawing an enrollment emits a `section_access` `revoke` event and populates `revokedSections` in the sync response so client apps immediately purge revoked offline data.
- **Personal Workspace Separation**: Personal Foundry workspace notes/files can never overwrite institutional databases (`POST /api/v1/sync/workspace-push` -> `403`).
