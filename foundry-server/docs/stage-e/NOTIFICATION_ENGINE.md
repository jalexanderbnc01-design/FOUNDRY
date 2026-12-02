# Foundry Education Server — Notification Engine (`ES-E08`)

## Overview

`notification.service.ts` and `routes/notifications.ts` deliver authoritative institutional notifications with user preference controls, deduplication keys, truthful channel delivery logging, and strict privacy filtering.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/notifications` | Authenticated | List user notifications (supports `?unreadOnly=true`) |
| `GET` | `/api/v1/notifications/preferences` | Authenticated | Fetch user category/channel/quiet-hour preferences |
| `PATCH` | `/api/v1/notifications/preferences` | Authenticated | Update user notification preferences |
| `POST` | `/api/v1/notifications/:id/read` | Recipient only | Mark notification as read |
| `GET` | `/api/v1/notifications/:id/delivery` | Recipient or `institution_admin` | View `notification_delivery_attempts` |
| `POST` | `/api/v1/notifications/dispatch` | `institution_admin`, `educator` | Dispatch explicit notification |

## Key Guarantees

- **Draft Grade & Private Note Blocking**: Categories `draft_grade` and `private_note` (and matching event types) are explicitly rejected with HTTP `403`. `gradebook.service.ts` only emits notifications when grades reach `published` or `corrected`.
- **Category Opt-Out & Deduplication**: Notifications respect `categorySettings[category] === false` (`suppressed: true`) and `UNIQUE(organization_id, recipient_id, dedupe_key)` (`duplicate: true`).
- **Truthful External Channel Reporting**: In-app inbox delivery records `status: 'delivered'`, while enabled external channels (`email`, `push`, `desktop`) without configured adapters truthfully record `status: 'not_configured'`.
