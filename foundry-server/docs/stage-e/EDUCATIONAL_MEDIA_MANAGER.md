# Foundry Education Server — Educational Media Manager (`ES-E03`)

## Overview

`media.service.ts` and `routes/media.ts` manage lecture recordings, instructional videos, audio materials, transcripts, chapter markers, WebVTT/SRT captions, and external media provider references (such as Kaltura metadata) without requiring live video streaming infrastructure or paid AI transcription calls.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/sections/:id/media` | Authenticated (enrolled/assigned) | List section educational media (`published` only for students) |
| `POST` | `/api/v1/sections/:id/media` | `institution_admin`, `educator` | Register media metadata, transcript, chapters, and captions |
| `GET` | `/api/v1/media/:id` | Authenticated (scoped) | Retrieve single media record |
| `POST` | `/api/v1/media/:id/publish` | `institution_admin`, `educator` | Publish media and emit `media_resource` sync event |
| `GET` | `/api/v1/media/:id/transcript` | Authenticated (scoped) | Retrieve full transcript text and structured `chapters` |
| `GET` | `/api/v1/media/:id/captions` | Authenticated (scoped) | Retrieve WebVTT/SRT caption tracks |

## Access Controls

- Unpublished (`draft`) media, transcripts, and captions return HTTP `403` to students.
- Students not actively enrolled in the target `section_id` receive HTTP `403`.
- Cross-institution requests fail tenant lookup with HTTP `404`.
