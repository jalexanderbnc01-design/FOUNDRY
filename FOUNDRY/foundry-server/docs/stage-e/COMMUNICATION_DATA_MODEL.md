# Foundry Education Server — Stage E Communication & Operations Data Model

Migration `005_stage_e_schema.sql` introduces 27 tables organized across 10 functional groups, each anchored to `organizations(id)` via `organization_id`.

## Table Inventory

1. **Attendance (`ES-E01`)**
   - `attendance_records` — Unique on `(section_id, student_id, attendance_date)`; supports `is_published` visibility flag and provenance fields (`source_system_id`, `external_record_id`, `provenance_json`).
   - `attendance_revisions` — Immutable history of status changes with `previous_status`, `new_status`, `reason`, `changed_by`, `changed_at`.

2. **Learning Resources (`ES-E02`)**
   - `learning_resources` — Metadata, confined `storage_key`, `external_url`, `source_attribution`, `license_info`, `status` (`draft`, `published`, `archived`), and `version`.
   - `resource_versions` — Version snapshots linked to `learning_resources(id)`.
   - `resource_permissions` — Role/user download & view overrides.

3. **Educational Media (`ES-E03`)**
   - `media_resources` — Lecture recordings, videos, audio, `external_provider` (`kaltura`, `institutional_media`), duration, and `access_restrictions_json`.
   - `media_transcripts` — Language, format, full text, and `chapters_json` markers.
   - `media_captions` — WebVTT/SRT subtitle tracks.

4. **Announcements (`ES-E04`)**
   - `announcements` — `scope_type` (`institution`, `campus`, `department`, `program`, `section`, `individual`), `priority`, `requires_acknowledgment`, `revision_history_json`.
   - `announcement_audiences` — Explicit audience target mappings.
   - `announcement_reads` — Unique on `(announcement_id, user_id)` recording `read_at` and `acknowledged_at`.

5. **Academic Calendar (`ES-E05`)**
   - `calendar_events` — Unique on `(organization_id, source_record_type, source_record_id)` so synced assignments, assessments, and class schedules never duplicate while allowing multiple manual events (`NULL` source fields).

6. **Academic Messaging (`ES-E06`)**
   - `conversations` — Subject, `conversation_type`, `section_id`, `retention_days`.
   - `conversation_participants` — Unique on `(conversation_id, user_id)` with `last_read_at`.
   - `messages` — Delivery status, optional `reply_to_message_id`, moderation flags.
   - `message_attachments` — Safe filename and storage key metadata.

7. **Class Discussions (`ES-E07`)**
   - `discussion_boards` — Course/section/module boards.
   - `discussion_topics` — `is_pinned`, `status` (`draft`, `published`, `open`, `locked`, `archived`), optional grading fields.
   - `discussion_posts` — Nested `parent_post_id` threading, `is_moderated`, `moderation_reason`.

8. **Notifications (`ES-E08`)**
   - `notifications` — Unique on `(organization_id, recipient_id, dedupe_key)`.
   - `notification_preferences` — Unique on `(organization_id, user_id)` with `category_settings_json`, `channel_settings_json`, quiet hours, and `reminder_lead_minutes`.
   - `notification_delivery_attempts` — Per-channel audit trail (`in_app`: `delivered`, unconfigured external channels: `not_configured`).

9. **Student Support Services (`ES-E09`)**
   - `student_services` — Department, service type, contact info, availability.
   - `service_providers` — Staff user assignments, office locations, office hours.
   - `appointments` — Time window, `is_sensitive`, `student_notes`, `provider_notes_private` (stripped from student responses).

10. **Academic Synchronization (`ES-E10`)**
    - `synchronization_events` — Monotonic `seq INTEGER PRIMARY KEY AUTOINCREMENT` with `access_scope` and `scope_id` for deterministic cursor delta pulls.
    - `synchronization_cursors` — Unique on `(organization_id, user_id, client_device_id)`.
