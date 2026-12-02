# Foundry Education Server — Learning Resource Manager (`ES-E02`)

## Overview

`resource.service.ts` and `routes/materials.ts` manage authorized distribution of course documents, syllabi, slide decks, worksheets, datasets, and external Open Educational Resources (OER).

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/students/me/materials` | `student` | List published materials across enrolled sections |
| `GET` | `/api/v1/sections/:id/materials` | Authenticated (enrolled/assigned) | List section materials (`published` only for students) |
| `POST` | `/api/v1/sections/:id/materials` | `institution_admin`, `educator` (assigned) | Upload file payload or register external link |
| `GET` | `/api/v1/materials/:id` | Authenticated (scoped) | Retrieve resource metadata |
| `PATCH` | `/api/v1/materials/:id` | `institution_admin`, `educator` | Update metadata/file and increment `version` |
| `POST` | `/api/v1/materials/:id/publish` | `institution_admin`, `educator` | Transition to `published` (emits notification & sync) |
| `POST` | `/api/v1/materials/:id/unpublish` | `institution_admin`, `educator` | Revert to `draft` |
| `POST` | `/api/v1/materials/:id/archive` | `institution_admin`, `educator` | Transition to `archived` |
| `GET` | `/api/v1/materials/:id/versions` | Authenticated | List version history from `resource_versions` |
| `GET` | `/api/v1/materials/:id/download` | Authenticated (scoped) | Download resource file bytes |

## File Security Controls

- **Path Confinement**: Files are written strictly inside `foundry-server/data/uploads` using `path.basename` and prefix verification (`resolvedPath.startsWith(UPLOADS_BASE_DIR + path.sep)`).
- **Traversal & Extension Rejection**: Filenames containing `..`, `/`, or `\`, or dangerous executable extensions (`.exe`, `.sh`, `.bat`, `.cmd`, `.msi`, `.vbs`, `.ps1`, `.dll`, `.so`) are rejected with HTTP `400`.
- **Size Limit**: Enforces a 50 MB (`52,428,800` bytes) maximum upload limit.
