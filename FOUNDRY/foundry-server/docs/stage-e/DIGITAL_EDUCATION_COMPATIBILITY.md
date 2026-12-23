# Foundry Education Server — Digital Education Ecosystem Compatibility (`ES-E11`)

## Provenance & External Adapter Readiness

Stage E preserves compatibility with external Digital Education Platforms without implementing live unconfigured third-party connectors during this stage:

1. **Provenance Metadata Columns**:
   - `attendance_records`, `learning_resources`, `media_resources`, and `announcements` include `source_system_id`, `external_record_id`, and `provenance_json` for lineage tracking.
2. **Educational Media Provider Metadata**:
   - `media_resources` records `external_provider` (e.g., `kaltura`, `institutional_media`), `external_url`, and `thumbnail_ref` cleanly while keeping local transcript and WebVTT caption storage self-contained.
3. **Calendar Interoperability Fields**:
   - `calendar_events` retains `external_provider`, `external_event_id`, `timezone`, and `recurrence_rule` so future Outlook / Google Calendar / ICS adapters can bind without schema changes.
4. **Notification Delivery Truthfulness**:
   - `notification_delivery_attempts` logs `not_configured` for `email`, `push`, and `desktop` until real provider adapters are integrated, preventing misleading external delivery claims.
5. **Capability Discovery**:
   - `GET /api/v1/system/capabilities` publishes all Stage E `academicScopes` (`attendance`, `materials`, `media`, `calendar`, `announcements`, `messaging`, `discussions`, `notifications`, `support`, `sync`) under `protocolVersion: "1.1.0"`.
