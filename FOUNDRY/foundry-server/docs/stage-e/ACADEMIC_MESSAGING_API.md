# Foundry Education Server — Academic Messaging API (`ES-E06`)

## Overview

`messaging.service.ts` and `routes/messaging.ts` implement policy-governed institutional messaging with strict participant-only visibility, cross-institution isolation, and attachment path safety.

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/conversations` | Authenticated | List active conversations for the current user |
| `POST` | `/api/v1/conversations` | Authenticated | Create thread (enforces tenant & student-to-student policy) |
| `GET` | `/api/v1/conversations/:id` | Participant only | Retrieve conversation metadata |
| `GET` | `/api/v1/conversations/:id/messages` | Participant only | Retrieve conversation messages & attachments |
| `POST` | `/api/v1/conversations/:id/messages` | Participant only | Post reply & validated attachment metadata |
| `POST` | `/api/v1/conversations/:id/read` | Participant only | Update `last_read_at` cursor |
| `GET` | `/api/v1/message-attachments/:id` | Participant only | Retrieve message attachment metadata |
| `PATCH` | `/api/v1/admin/communication-policy` | `institution_admin` | Toggle `studentToStudentMessaging` and retention days |

## Security Controls

- **Cross-Institution Blocking**: Any attempt to include a participant outside `req.user.organizationId` fails with HTTP `403`.
- **Policy-Configurable Peer Messaging**: Students cannot start conversations with other students unless `studentToStudentMessaging` is explicitly enabled in `institution_policies` (`403`).
- **Participant Isolation**: Non-participants receive HTTP `403` across conversation, message, read, and attachment routes.
- **Attachment Validation**: Filenames containing `..`, `/`, or `\` are rejected with HTTP `400`.
