-- Foundry Education Server — Migration 005: Stage E Schema
-- Attendance, Learning Resources, Educational Media, Announcements, Calendar,
-- Messaging, Discussions, Notifications, Student Support, Synchronization

-- ==========================================
-- ES-E01: ATTENDANCE MANAGER
-- ==========================================
CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  schedule_id TEXT,
  attendance_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_recorded',
  recorded_time INTEGER NOT NULL,
  recorded_by TEXT NOT NULL,
  notes TEXT,
  is_published INTEGER NOT NULL DEFAULT 1,
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
  UNIQUE(section_id, student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_org ON attendance_records(organization_id);
CREATE INDEX IF NOT EXISTS idx_attendance_sec_date ON attendance_records(section_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_stu ON attendance_records(student_id);

CREATE TABLE IF NOT EXISTS attendance_revisions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  attendance_id TEXT NOT NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  changed_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (attendance_id) REFERENCES attendance_records(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_attendance_rev_att ON attendance_revisions(attendance_id);

-- ==========================================
-- ES-E02: LEARNING RESOURCE MANAGER
-- ==========================================
CREATE TABLE IF NOT EXISTS learning_resources (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  course_id TEXT,
  section_id TEXT,
  curriculum_module_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  resource_type TEXT NOT NULL DEFAULT 'document',
  author_name TEXT,
  educator_id TEXT NOT NULL,
  storage_key TEXT,
  external_url TEXT,
  file_name TEXT,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT,
  source_attribution TEXT,
  license_info TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  available_from TEXT,
  available_until TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resources_org ON learning_resources(organization_id);
CREATE INDEX IF NOT EXISTS idx_resources_sec ON learning_resources(section_id);
CREATE INDEX IF NOT EXISTS idx_resources_status ON learning_resources(status);

CREATE TABLE IF NOT EXISTS resource_versions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  storage_key TEXT,
  external_url TEXT,
  file_name TEXT,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT,
  change_summary TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (resource_id) REFERENCES learning_resources(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resource_versions_res ON resource_versions(resource_id);

CREATE TABLE IF NOT EXISTS resource_permissions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  role TEXT,
  target_user_id TEXT,
  can_view INTEGER NOT NULL DEFAULT 1,
  can_download INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (resource_id) REFERENCES learning_resources(id) ON DELETE CASCADE
);

-- ==========================================
-- ES-E03: EDUCATIONAL MEDIA RESOURCE MANAGER
-- ==========================================
CREATE TABLE IF NOT EXISTS media_resources (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  section_id TEXT,
  educator_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  media_type TEXT NOT NULL DEFAULT 'lecture_recording',
  storage_location TEXT,
  external_provider TEXT,
  external_url TEXT,
  thumbnail_ref TEXT,
  source_attribution TEXT,
  license_info TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  access_restrictions_json TEXT NOT NULL DEFAULT '{}',
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_org ON media_resources(organization_id);
CREATE INDEX IF NOT EXISTS idx_media_sec ON media_resources(section_id);

CREATE TABLE IF NOT EXISTS media_transcripts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  format TEXT NOT NULL DEFAULT 'text',
  content TEXT NOT NULL,
  chapters_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (media_id) REFERENCES media_resources(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_media_transcripts_media ON media_transcripts(media_id);

CREATE TABLE IF NOT EXISTS media_captions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  format TEXT NOT NULL DEFAULT 'vtt',
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (media_id) REFERENCES media_resources(id) ON DELETE CASCADE
);

-- ==========================================
-- ES-E04: ANNOUNCEMENT MANAGER
-- ==========================================
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'section',
  scope_id TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  priority TEXT NOT NULL DEFAULT 'normal',
  publication_date TEXT,
  expiration_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  requires_acknowledgment INTEGER NOT NULL DEFAULT 0,
  revision_history_json TEXT NOT NULL DEFAULT '[]',
  source_system_id TEXT,
  external_record_id TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_announcements_org ON announcements(organization_id);
CREATE INDEX IF NOT EXISTS idx_announcements_scope ON announcements(scope_type, scope_id);
CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements(status);

CREATE TABLE IF NOT EXISTS announcement_audiences (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  announcement_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS announcement_reads (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  announcement_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  read_at INTEGER NOT NULL,
  acknowledged_at INTEGER,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(announcement_id, user_id)
);

-- ==========================================
-- ES-E05: ACADEMIC CALENDAR
-- ==========================================
CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  event_source TEXT NOT NULL DEFAULT 'manual',
  event_type TEXT NOT NULL DEFAULT 'academic_event',
  section_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  recurrence_rule TEXT,
  location TEXT,
  audience_scope TEXT NOT NULL DEFAULT 'institution',
  audience_id TEXT,
  source_record_type TEXT,
  source_record_id TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  external_provider TEXT,
  external_event_id TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  UNIQUE(organization_id, source_record_type, source_record_id)
);

CREATE INDEX IF NOT EXISTS idx_calendar_org ON calendar_events(organization_id);
CREATE INDEX IF NOT EXISTS idx_calendar_sec ON calendar_events(section_id);
CREATE INDEX IF NOT EXISTS idx_calendar_source ON calendar_events(source_record_type, source_record_id);

-- ==========================================
-- ES-E06: ACADEMIC MESSAGING SYSTEM
-- ==========================================
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  conversation_type TEXT NOT NULL DEFAULT 'direct',
  section_id TEXT,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  retention_days INTEGER NOT NULL DEFAULT 365,
  last_message_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_conversations_org ON conversations(organization_id);

CREATE TABLE IF NOT EXISTS conversation_participants (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  last_read_at INTEGER,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_participants_user ON conversation_participants(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  body TEXT NOT NULL,
  reply_to_message_id TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'delivered',
  is_reported INTEGER NOT NULL DEFAULT 0,
  report_reason TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);

CREATE TABLE IF NOT EXISTS message_attachments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
);

-- ==========================================
-- ES-E07: CLASS DISCUSSION MANAGER
-- ==========================================
CREATE TABLE IF NOT EXISTS discussion_boards (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  course_id TEXT,
  section_id TEXT NOT NULL,
  curriculum_module_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_disc_boards_sec ON discussion_boards(section_id);

CREATE TABLE IF NOT EXISTS discussion_topics (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  board_id TEXT,
  section_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  available_from TEXT,
  available_until TEXT,
  grading_enabled INTEGER NOT NULL DEFAULT 0,
  max_points REAL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (section_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_disc_topics_sec ON discussion_topics(section_id);

CREATE TABLE IF NOT EXISTS discussion_posts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  topic_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  parent_post_id TEXT,
  content TEXT NOT NULL,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  is_moderated INTEGER NOT NULL DEFAULT 0,
  moderation_reason TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (topic_id) REFERENCES discussion_topics(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_disc_posts_topic ON discussion_posts(topic_id);

-- ==========================================
-- ES-E08: NOTIFICATION ENGINE
-- ==========================================
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  category TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  source_type TEXT,
  source_id TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',
  action_url TEXT,
  dedupe_key TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'delivered',
  read_at INTEGER,
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(organization_id, recipient_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  category_settings_json TEXT NOT NULL DEFAULT '{}',
  channel_settings_json TEXT NOT NULL DEFAULT '{"in_app":true,"email":false,"push":false,"desktop":false}',
  quiet_hours_start TEXT,
  quiet_hours_end TEXT,
  reminder_lead_minutes INTEGER NOT NULL DEFAULT 1440,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS notification_delivery_attempts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  notification_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_response TEXT,
  attempted_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
);

-- ==========================================
-- ES-E09: STUDENT SUPPORT SERVICES
-- ==========================================
CREATE TABLE IF NOT EXISTS student_services (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department TEXT NOT NULL,
  name TEXT NOT NULL,
  service_type TEXT NOT NULL DEFAULT 'advising',
  description TEXT,
  availability_json TEXT NOT NULL DEFAULT '{}',
  contact_email TEXT,
  contact_phone TEXT,
  appointment_required INTEGER NOT NULL DEFAULT 1,
  external_website TEXT,
  external_provider TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_student_services_org ON student_services(organization_id);

CREATE TABLE IF NOT EXISTS service_providers (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  bio TEXT,
  office_location TEXT,
  office_hours_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES student_services(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  scheduled_start TEXT NOT NULL,
  scheduled_end TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'requested',
  student_notes TEXT,
  provider_notes_private TEXT,
  is_sensitive INTEGER NOT NULL DEFAULT 0,
  cancellation_reason TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (service_id) REFERENCES student_services(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_appointments_org ON appointments(organization_id);
CREATE INDEX IF NOT EXISTS idx_appointments_stu ON appointments(student_id);
CREATE INDEX IF NOT EXISTS idx_appointments_prov ON appointments(provider_id);

-- ==========================================
-- ES-E10: ACADEMIC SYNCHRONIZATION SERVICE
-- ==========================================
CREATE TABLE IF NOT EXISTS synchronization_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  organization_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL DEFAULT '{}',
  source_system TEXT NOT NULL DEFAULT 'foundry-server',
  source_record_id TEXT,
  access_scope TEXT NOT NULL DEFAULT 'institution',
  scope_id TEXT,
  recorded_at INTEGER NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sync_events_org_seq ON synchronization_events(organization_id, seq);
CREATE INDEX IF NOT EXISTS idx_sync_events_entity ON synchronization_events(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS synchronization_cursors (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_device_id TEXT NOT NULL,
  last_cursor_seq INTEGER NOT NULL DEFAULT 0,
  last_sync_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'healthy',
  diagnostics_json TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(organization_id, user_id, client_device_id)
);
