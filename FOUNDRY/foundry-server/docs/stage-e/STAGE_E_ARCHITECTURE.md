# Foundry Education Server — Stage E Architecture

## 1. Architectural Scope & Foundations

Stage E extends the `FOUNDRY-SERVER` modular monolith with institutional communication, classroom attendance, learning resource distribution, educational media metadata, unified academic calendars, messaging, threaded discussions, notifications, student support services, and cursor-based incremental synchronization (`ES-E01` through `ES-E12`).

### Preserved Foundations
- **Modular Monolith**: All Stage E services operate inside the existing TypeScript Express runtime backed by native SQLite (`node:sqlite`) with deterministic ACID transactions.
- **Class Section & Institution Boundaries**: `organization_id` and `section_id` serve as the authoritative boundaries across attendance, materials, media, announcements, calendar events, discussions, and sync feeds.
- **Strict Separation from Personal Workspaces**: Personal Foundry workspace notes or files are never auto-pushed into institutional records (`POST /api/v1/sync/workspace-push` is strictly blocked with HTTP 403).

---

## 2. Stage E Subsystems (`ES-E01` – `ES-E12`)

```
+-----------------------------------------------------------------------------------+
|                        FOUNDRY EDUCATION SERVER — STAGE E                         |
+-----------------------------------------------------------------------------------+
| [ES-E01] Attendance Manager       | Individual/bulk roll call, revisions, reports |
| [ES-E02] Learning Resources       | Confined uploads, versioning, OER metadata    |
| [ES-E03] Educational Media        | Video/audio refs, transcripts, chapters, VTT  |
| [ES-E04] Announcement Manager     | Scoped notices, expiration, acknowledgments   |
| [ES-E05] Academic Calendar        | Unified source deduplication & timezone views |
| [ES-E06] Academic Messaging       | Policy-gated DMs, participants, attachments   |
| [ES-E07] Class Discussions        | Boards, topics, nested replies, moderation    |
| [ES-E08] Notification Engine      | In-app delivery, preferences, dedupe, guard   |
| [ES-E09] Student Support Services | Directory, providers, confidential booking    |
| [ES-E10] Synchronization Service  | Monotonic cursor deltas, scope & revoke sync  |
| [ES-E11] Ecosystem Compatibility  | Digital Ed provenance, Portal & App contracts |
| [ES-E12] Verification & Docs      | 88 tests (E01–E88) + 284 total regression     |
+-----------------------------------------------------------------------------------+
```

---

## 3. Event-Driven Hooks Across Stages C, D, and E

- **Assignments (`ES-D01`)**: Creating/publishing/updating/cancelling assignments synchronizes `calendar_events`, triggers section student notifications, and records `synchronization_events`.
- **Assessments (`ES-D07`)**: Publishing assessments synchronizes `assessment_window` calendar events, notifies enrolled students, and appends sync deltas.
- **Class Schedules (`ES-C06`)**: Creating schedules synchronizes `class_meeting` entries into `calendar_events` with `(organization_id, source_record_type, source_record_id)` uniqueness.
- **Gradebook (`ES-D03`)**: Publishing or correcting grades generates student notifications and sync events, while `draft` grades never emit notifications.
- **Enrollments (`ES-C05`)**: Dropping or withdrawing an enrollment emits a `section_access` `revoke` sync event so offline client caches purge stale classroom data.
