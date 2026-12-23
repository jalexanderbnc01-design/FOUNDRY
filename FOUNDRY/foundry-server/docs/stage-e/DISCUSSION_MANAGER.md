# Foundry Education Server — Class Discussion Manager (`ES-E07`)

## Overview

`discussion.service.ts` and `routes/discussions.ts` manage section-scoped discussion boards, topics, nested threaded replies, topic pinning/locking, and human educator moderation.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/sections/:id/discussions` | Authenticated (enrolled/assigned) | List section discussion topics (pinned first; drafts hidden from students) |
| `POST` | `/api/v1/sections/:id/discussions` | `institution_admin`, `educator` (assigned) | Create discussion topic |
| `GET` | `/api/v1/discussions/:id` | Authenticated (scoped) | Get topic and ordered posts |
| `PATCH` | `/api/v1/discussions/:id` | `institution_admin`, `educator` (assigned) | Update `status` (`open`, `locked`, `archived`) or `isPinned` |
| `GET` | `/api/v1/discussions/:id/posts` | Authenticated (scoped) | List posts for a topic |
| `POST` | `/api/v1/discussions/:id/posts` | Authenticated (enrolled/assigned) | Post root comment or reply via `parentPostId` |
| `POST` | `/api/v1/discussion-posts/:id/moderate` | `institution_admin`, `educator` | Mark post moderated with explicit reason and optional redaction |

## Safeguards

- Posting to `locked`, `archived`, or `draft` topics fails with HTTP `400`.
- Unenrolled students receive HTTP `403` on all section/topic/post routes.
- Moderation actions are strictly human-initiated and preserve an explicit `moderation_reason`.
