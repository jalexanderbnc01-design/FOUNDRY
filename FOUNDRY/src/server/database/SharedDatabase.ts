/**
 * Foundry Stage 3 — Shared Database Authority (Phases 12–24)
 * Local-first SQLite database supporting all 24 logical collections,
 * schema versioning, migrations, full-text search, and academic context.
 */
import { DatabaseSync, StatementSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { buildSimulationBundle, FALL_2026_BASE_TS } from "../simulation/fall2026Simulation";

export const SHARED_DB_SCHEMA_VERSION = 2;

export interface AcademicCourse {
  id: string;
  code: string;
  name: string;
  term: string;
  instructor?: string;
  description?: string;
  color?: string;
  credits?: number;
  currentGrade?: number;
  letterGrade?: string;
  days?: string[];
  time?: string;
  location?: string;
  category?: string;
  isDemo?: boolean;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AcademicAssignment {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  dueDate: string;
  dueLabel?: string;
  progress?: number;
  featured?: boolean;
  isDemo?: boolean;
  status: "not_started" | "in_progress" | "submitted" | "graded";
  weight?: number;
  points?: number;
  createdAt: number;
  updatedAt: number;
}

export interface AcademicTask {
  id: string;
  courseId?: string;
  assignmentId?: string;
  playlistId?: string;
  videoId?: string;
  sectionLabel?: string;
  externalGoogleTaskId?: string;
  title: string;
  status: "pending" | "completed";
  priority: "low" | "medium" | "high";
  dueDate?: string;
  isDemo?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AcademicNote {
  id: string;
  workspaceId?: string;
  courseId?: string;
  assignmentId?: string;
  playlistId?: string;
  videoId?: string;
  timestampSeconds?: number;
  color?: string;
  title: string;
  content: string;
  format: "plain" | "markdown" | "html";
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeDocument {
  id: string;
  name: string;
  sourceType: "local" | "google_drive" | "google_docs" | "google_slides" | "google_sheets" | "canvas_note" | "course_note";
  mimeType: string;
  workspaceId: string | null;
  courseId: string | null;
  assignmentId: string | null;
  filePath?: string | null;
  fileSize: number;
  tags: string[];
  extractionStatus: "pending" | "extracted" | "failed" | "unsupported";
  indexingStatus: "pending" | "indexed" | "failed";
  revision: number;
  sourceUrl?: string | null;
  googleFileId?: string | null;
  extractedText?: string | null;
  summary?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  metadata: {
    documentName: string;
    courseId?: string | null;
    pageNumber?: number;
    slideNumber?: number;
    sheetName?: string;
    sectionHeading?: string;
    revision: number;
  };
  tokenCount: number;
  createdAt: number;
}

export interface DocumentEmbedding {
  chunkId: string;
  model: string;
  embedding: number[];
  createdAt: number;
}

export interface AIMemoryRecord {
  id: string;
  type: "conversation" | "working" | "workspace" | "course" | "project" | "preference" | "knowledge" | "procedural";
  content: string;
  scope: "user" | "workspace" | "course";
  workspaceId?: string | null;
  courseId?: string | null;
  sourceConversationId?: string | null;
  status: "candidate" | "approved" | "archived";
  createdAt: number;
  updatedAt: number;
}

export interface FlashcardDeck {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  sourceDocumentId?: string | null;
  studyGuideId?: string | null;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface FlashcardItem {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  sourceRef?: any;
  reviewCount: number;
  easeFactor: number;
  intervalDays: number;
  nextReviewAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface SynchronizationJob {
  id: string;
  targetType: string;
  targetId: string;
  provider: string;
  action: string;
  status: "pending" | "in_progress" | "synchronized" | "failed" | "conflict";
  details: any;
  createdAt: number;
  completedAt?: number | null;
}

export interface YouTubeOutlineSection {
  sectionLabel: string;
  focus: string;
  searchQuery: string;
  targetMinutes: number;
}

export interface YouTubePlaylistItemRecord {
  id: string;
  playlistId: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
  durationIso: string;
  publishedAt?: string;
  description?: string;
  embeddable: boolean;
  position: number;
  completed: boolean;
  lastPositionSeconds: number;
  studyNotes: string;
  sectionLabel?: string;
  feedback?: "helpful" | "too_easy" | "too_hard" | null;
  feedbackNote?: string;
  watchSeconds?: number;
  addedAt: number;
  updatedAt: number;
}

export interface YouTubeVideoBookmarkRecord {
  id: string;
  playlistId: string;
  videoId: string;
  timestampSeconds: number;
  label: string;
  note?: string;
  createdAt: number;
}

export interface YouTubePlaylistRecord {
  id: string;
  title: string;
  description: string;
  courseId?: string | null;
  topic: string;
  objectives?: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  language: string;
  studyTimeMinutes: number;
  examPrep: boolean;
  outline: YouTubeOutlineSection[];
  sourceType: "ai_generated" | "imported" | "custom";
  youtubePlaylistId?: string | null;
  youtubePlaylistUrl?: string | null;
  sourceDocIds: string[];
  sourceAssignmentIds: string[];
  activeVideoId?: string | null;
  items?: YouTubePlaylistItemRecord[];
  bookmarks?: YouTubeVideoBookmarkRecord[];
  createdAt: number;
  updatedAt: number;
}

export class SharedDatabase {
  private dbPath: string;
  private db: DatabaseSync | null = null;
  private initialized = false;

  constructor(customPath?: string) {
    this.dbPath =
      customPath ||
      process.env.FOUNDRY_SHARED_DB_PATH ||
      path.join(process.cwd(), "data", "foundry", "foundry_shared.sqlite");
  }

  public initialize(): void {
    if (this.initialized && this.db) return;

    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA synchronous = NORMAL;");

    this.createTables();
    this.seedDefaultData();
    this.initialized = true;
  }

  private createTables() {
    if (!this.db) return;

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS db_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'student',
        preferences_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        settings_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        term TEXT NOT NULL,
        instructor TEXT,
        description TEXT,
        color TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS assignments (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'not_started',
        weight REAL,
        points REAL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(course_id) REFERENCES courses(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS record_owners (
        table_name TEXT NOT NULL,
        record_id TEXT NOT NULL,
        owner_student_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (table_name, record_id)
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        assignment_id TEXT,
        title TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        priority TEXT NOT NULL DEFAULT 'medium',
        due_date TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        workspace_id TEXT,
        course_id TEXT,
        assignment_id TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'markdown',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        workspace_id TEXT,
        course_id TEXT,
        assignment_id TEXT,
        file_path TEXT,
        file_size INTEGER NOT NULL DEFAULT 0,
        tags_json TEXT NOT NULL DEFAULT '[]',
        extraction_status TEXT NOT NULL DEFAULT 'pending',
        indexing_status TEXT NOT NULL DEFAULT 'pending',
        revision INTEGER NOT NULL DEFAULT 1,
        source_url TEXT,
        google_file_id TEXT,
        extracted_text TEXT,
        summary TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_chunks (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        chunk_index INTEGER NOT NULL,
        content TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        token_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS document_embeddings (
        chunk_id TEXT NOT NULL,
        model TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY(chunk_id, model),
        FOREIGN KEY(chunk_id) REFERENCES document_chunks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'user',
        workspace_id TEXT,
        course_id TEXT,
        source_conversation_id TEXT,
        status TEXT NOT NULL DEFAULT 'approved',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS flashcard_decks (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        source_document_id TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS flashcards (
        id TEXT PRIMARY KEY,
        deck_id TEXT NOT NULL,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        hint TEXT,
        source_ref_json TEXT,
        review_count INTEGER NOT NULL DEFAULT 0,
        ease_factor REAL NOT NULL DEFAULT 2.5,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(deck_id) REFERENCES flashcard_decks(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS quiz_questions (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        assignment_id TEXT,
        question TEXT NOT NULL,
        options_json TEXT NOT NULL,
        answer TEXT NOT NULL,
        explanation TEXT,
        source_ref_json TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS study_sessions (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        deck_id TEXT,
        duration_seconds INTEGER NOT NULL,
        score REAL,
        notes TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS study_guides (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        sections_json TEXT NOT NULL DEFAULT '[]',
        source_document_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS presentations (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        title TEXT NOT NULL,
        slides_json TEXT NOT NULL DEFAULT '[]',
        source_document_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS lesson_plans (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        title TEXT NOT NULL,
        objectives_json TEXT NOT NULL DEFAULT '[]',
        materials_json TEXT NOT NULL DEFAULT '[]',
        activities_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS choice_boards (
        id TEXT PRIMARY KEY,
        course_id TEXT,
        title TEXT NOT NULL,
        grid_json TEXT NOT NULL DEFAULT '[]',
        survey_responses_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS integration_accounts (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        account_email TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'connected',
        authorized_scopes_json TEXT NOT NULL DEFAULT '[]',
        credentials_ref TEXT,
        last_sync_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS synchronization_jobs (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        action TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL,
        completed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS execution_logs (
        id TEXT PRIMARY KEY,
        operation TEXT NOT NULL,
        status TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id TEXT PRIMARY KEY,
        resource TEXT NOT NULL,
        action TEXT NOT NULL,
        policy TEXT NOT NULL DEFAULT 'allow',
        last_updated INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS canvas_relationships (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        label TEXT,
        strength REAL NOT NULL DEFAULT 0.7,
        evidence TEXT,
        source_document_ids_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'approved',
        created_by TEXT NOT NULL DEFAULT 'user',
        connector_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workspace_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        category TEXT NOT NULL DEFAULT 'general',
        template_type TEXT NOT NULL,
        layout_type TEXT NOT NULL DEFAULT 'study_board',
        schema_json TEXT NOT NULL,
        course_id TEXT,
        archived INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'user',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS canvas_ai_operations (
        id TEXT PRIMARY KEY,
        board_id TEXT NOT NULL,
        tool_name TEXT NOT NULL,
        status TEXT NOT NULL,
        affected_ids_json TEXT NOT NULL DEFAULT '[]',
        duration_ms INTEGER NOT NULL DEFAULT 0,
        details_json TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS simulation_records (
        collection TEXT NOT NULL,
        id TEXT NOT NULL,
        course_id TEXT,
        data_json TEXT NOT NULL,
        is_demo INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY(collection, id)
      );

      CREATE TABLE IF NOT EXISTS external_sync_records (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        account_email TEXT NOT NULL,
        external_id TEXT NOT NULL,
        local_table TEXT NOT NULL,
        local_id TEXT NOT NULL,
        course_id TEXT,
        kind TEXT NOT NULL DEFAULT 'item',
        checksum TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        last_synced_at INTEGER NOT NULL,
        UNIQUE(provider, account_email, external_id)
      );

      CREATE TABLE IF NOT EXISTS youtube_playlists (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        course_id TEXT,
        topic TEXT NOT NULL DEFAULT '',
        objectives TEXT NOT NULL DEFAULT '',
        difficulty TEXT NOT NULL DEFAULT 'intermediate',
        language TEXT NOT NULL DEFAULT 'en',
        study_time_minutes INTEGER NOT NULL DEFAULT 60,
        exam_prep INTEGER NOT NULL DEFAULT 0,
        outline_json TEXT NOT NULL DEFAULT '[]',
        source_type TEXT NOT NULL DEFAULT 'custom',
        youtube_playlist_id TEXT,
        youtube_playlist_url TEXT,
        source_doc_ids_json TEXT NOT NULL DEFAULT '[]',
        source_assignment_ids_json TEXT NOT NULL DEFAULT '[]',
        active_video_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS youtube_playlist_items (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL,
        video_id TEXT NOT NULL,
        title TEXT NOT NULL,
        channel_title TEXT NOT NULL DEFAULT '',
        thumbnail_url TEXT NOT NULL DEFAULT '',
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        duration_iso TEXT NOT NULL DEFAULT '',
        published_at TEXT,
        description TEXT NOT NULL DEFAULT '',
        embeddable INTEGER NOT NULL DEFAULT 1,
        position INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        last_position_seconds INTEGER NOT NULL DEFAULT 0,
        study_notes TEXT NOT NULL DEFAULT '',
        section_label TEXT,
        added_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY(playlist_id) REFERENCES youtube_playlists(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS youtube_video_bookmarks (
        id TEXT PRIMARY KEY,
        playlist_id TEXT NOT NULL,
        video_id TEXT NOT NULL,
        timestamp_seconds INTEGER NOT NULL DEFAULT 0,
        label TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        FOREIGN KEY(playlist_id) REFERENCES youtube_playlists(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS youtube_api_cache (
        cache_key TEXT PRIMARY KEY,
        endpoint TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_assignments_course ON assignments(course_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_course ON tasks(course_id);
      CREATE INDEX IF NOT EXISTS idx_notes_course ON notes(course_id);
      CREATE INDEX IF NOT EXISTS idx_documents_course ON documents(course_id);
      CREATE INDEX IF NOT EXISTS idx_chunks_doc ON document_chunks(document_id);
      CREATE INDEX IF NOT EXISTS idx_memories_course ON memories(course_id);
      CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_id);
      CREATE INDEX IF NOT EXISTS idx_canvas_rel_board ON canvas_relationships(board_id);
      CREATE INDEX IF NOT EXISTS idx_canvas_ai_ops_board ON canvas_ai_operations(board_id);
      CREATE INDEX IF NOT EXISTS idx_sim_collection_course ON simulation_records(collection, course_id);
      CREATE INDEX IF NOT EXISTS idx_yt_items_playlist ON youtube_playlist_items(playlist_id, position);
      CREATE INDEX IF NOT EXISTS idx_yt_bookmarks_playlist ON youtube_video_bookmarks(playlist_id, video_id);
      CREATE INDEX IF NOT EXISTS idx_yt_cache_exp ON youtube_api_cache(expires_at);
    `);

    this.ensureColumn("courses", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("courses", "metadata_json", "TEXT NOT NULL DEFAULT '{}'");
    this.ensureColumn("assignments", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("assignments", "progress", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("assignments", "due_label", "TEXT");
    this.ensureColumn("assignments", "featured", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("tasks", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("tasks", "playlist_id", "TEXT");
    this.ensureColumn("tasks", "video_id", "TEXT");
    this.ensureColumn("tasks", "section_label", "TEXT");
    this.ensureColumn("tasks", "external_google_task_id", "TEXT");
    this.ensureColumn("notes", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("notes", "color", "TEXT");
    this.ensureColumn("notes", "playlist_id", "TEXT");
    this.ensureColumn("notes", "video_id", "TEXT");
    this.ensureColumn("notes", "timestamp_seconds", "INTEGER");
    this.ensureColumn("youtube_playlist_items", "feedback", "TEXT");
    this.ensureColumn("youtube_playlist_items", "feedback_note", "TEXT");
    this.ensureColumn("youtube_playlist_items", "watch_seconds", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("documents", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("documents", "folder", "TEXT");
    this.ensureColumn("flashcard_decks", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("flashcards", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("flashcards", "interval_days", "REAL NOT NULL DEFAULT 0");
    this.ensureColumn("flashcards", "next_review_at", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("study_sessions", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("study_guides", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("study_guides", "key_terms_json", "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn("presentations", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("lesson_plans", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("lesson_plans", "academic_level", "TEXT NOT NULL DEFAULT 'undergraduate'");
    this.ensureColumn("lesson_plans", "udl_json", "TEXT NOT NULL DEFAULT '{}'");
    this.ensureColumn("lesson_plans", "practice_questions_json", "TEXT NOT NULL DEFAULT '[]'");
    this.ensureColumn("lesson_plans", "accessibility_notes", "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn("choice_boards", "is_demo", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("canvas_relationships", "connector_id", "TEXT");
    this.ensureColumn("presentations", "revision", "INTEGER NOT NULL DEFAULT 0");
    this.ensureColumn("presentations", "slide_documents_json", "TEXT");
    this.ensureColumn("presentations", "slide_documents_revision", "INTEGER");
    this.ensureColumn("presentations", "deck_theme", "TEXT");
    this.ensureColumn("flashcard_decks", "study_guide_id", "TEXT");
    // Provenance of AI generation (engine, model, sources, labelling). NULL for native generation.
    this.ensureColumn("study_guides", "generation_json", "TEXT");
    this.createEducationalPackageTables();
    this.createConnectedDataTables();
    this.createContentArtifactTables();
    this.createMindFeedTables();
    this.createAiTeacherGenerationTables();
  }

  /** Phase 7 registry: canonical tool records remain the payload authorities. */
  private createContentArtifactTables(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS content_artifacts (
        artifact_id TEXT PRIMARY KEY, institution_id TEXT NOT NULL, owner_actor_id TEXT NOT NULL,
        owner_student_id TEXT, artifact_type TEXT NOT NULL, visibility TEXT NOT NULL,
        course_id TEXT, title TEXT NOT NULL, canonical_record_type TEXT, canonical_record_id TEXT,
        revision INTEGER NOT NULL, content_hash TEXT NOT NULL, publication_state TEXT NOT NULL,
        stale INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS content_artifact_revisions (
        artifact_id TEXT NOT NULL, revision INTEGER NOT NULL, content_hash TEXT NOT NULL,
        content_json TEXT NOT NULL, settings_json TEXT NOT NULL, provenance_json TEXT NOT NULL,
        created_by TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (artifact_id, revision),
        FOREIGN KEY (artifact_id) REFERENCES content_artifacts(artifact_id)
      );
      CREATE TABLE IF NOT EXISTS content_artifact_approvals (
        artifact_id TEXT NOT NULL, revision INTEGER NOT NULL, content_hash TEXT NOT NULL,
        approver_id TEXT NOT NULL, institution_id TEXT NOT NULL, approved_at INTEGER NOT NULL,
        PRIMARY KEY (artifact_id, revision, content_hash),
        FOREIGN KEY (artifact_id) REFERENCES content_artifacts(artifact_id)
      );
      CREATE TABLE IF NOT EXISTS content_artifact_sources (
        artifact_id TEXT NOT NULL, revision INTEGER NOT NULL, transfer_id TEXT NOT NULL,
        source_hash TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (artifact_id, revision, transfer_id)
      );
      CREATE TABLE IF NOT EXISTS content_artifact_exports (
        export_id TEXT PRIMARY KEY, artifact_id TEXT NOT NULL, revision INTEGER NOT NULL,
        provider TEXT NOT NULL, external_id TEXT NOT NULL, status TEXT NOT NULL,
        error_code TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        UNIQUE (artifact_id, revision, provider)
      );
      CREATE TABLE IF NOT EXISTS content_artifact_audit (
        audit_id TEXT PRIMARY KEY, artifact_id TEXT NOT NULL, revision INTEGER NOT NULL,
        action TEXT NOT NULL, actor_id TEXT NOT NULL, details_json TEXT NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_content_artifacts_owner ON content_artifacts(institution_id, owner_student_id, updated_at);
    `);
  }

  /** Phase 5B real Mind Feed authority. Separate from simulation_records demo data. */
  private createMindFeedTables(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS mind_feed_posts (
        post_id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        course_id TEXT NOT NULL,
        section_id TEXT,
        author_type TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_display_name TEXT NOT NULL,
        automation_disclosure TEXT,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        media_preset_id TEXT,
        media_alt_text TEXT,
        media_json TEXT,
        source_refs_json TEXT NOT NULL DEFAULT '[]',
        visibility TEXT NOT NULL DEFAULT 'course',
        target_student_id TEXT,
        publication_state TEXT NOT NULL DEFAULT 'draft',
        generation_key TEXT,
        scheduled_at TEXT,
        published_at TEXT,
        expires_at TEXT,
        revision INTEGER NOT NULL DEFAULT 1,
        interaction_settings_json TEXT NOT NULL DEFAULT '{}',
        provenance_json TEXT NOT NULL DEFAULT '{}',
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (institution_id, generation_key)
      );
      CREATE TABLE IF NOT EXISTS mind_feed_post_revisions (
        institution_id TEXT NOT NULL,
        post_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        edited_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (institution_id, post_id, revision)
      );
      CREATE TABLE IF NOT EXISTS mind_feed_interactions (
        institution_id TEXT NOT NULL,
        post_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        reaction TEXT,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (institution_id, post_id, student_id, kind, reaction)
      );
      CREATE TABLE IF NOT EXISTS mind_feed_comments (
        comment_id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        post_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        author_display_name TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mind_feed_media_presets (
        preset_id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL,
        category TEXT NOT NULL,
        alt_text TEXT NOT NULL,
        aspect_ratio TEXT,
        width INTEGER,
        height INTEGER,
        mime_type TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        allowed_categories_json TEXT NOT NULL DEFAULT '[]',
        course_id TEXT,
        theme TEXT,
        attribution TEXT,
        validated_at INTEGER,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mind_feed_audit_events (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        subject_id TEXT,
        detail TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_mind_feed_student ON mind_feed_posts(institution_id, publication_state, published_at);
      CREATE INDEX IF NOT EXISTS idx_mind_feed_course ON mind_feed_posts(institution_id, course_id, publication_state);
      CREATE INDEX IF NOT EXISTS idx_mind_feed_target ON mind_feed_posts(institution_id, target_student_id);
      CREATE INDEX IF NOT EXISTS idx_mind_feed_comments ON mind_feed_comments(institution_id, post_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_mind_feed_audit ON mind_feed_audit_events(institution_id, created_at);
    `);
  }

  /** Phase 8 Slate AI Teacher requests and immutable draft revisions. */
  private createAiTeacherGenerationTables(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ai_teacher_generation_requests (
        request_id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        requested_output TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_revision INTEGER NOT NULL,
        request_json TEXT NOT NULL,
        draft_json TEXT,
        draft_history_json TEXT NOT NULL DEFAULT '[]',
        content_hash TEXT,
        provider_mode TEXT NOT NULL,
        provider_model TEXT,
        state TEXT NOT NULL,
        validation_json TEXT NOT NULL DEFAULT '{}',
        approval_actor_id TEXT,
        approved_at INTEGER,
        import_operation_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        UNIQUE (institution_id, idempotency_key)
      );
      CREATE TABLE IF NOT EXISTS ai_teacher_generation_audit (
        audit_id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL,
        institution_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_teacher_generation_actor ON ai_teacher_generation_requests(institution_id, actor_id, created_at);
    `);
  }

  /** Phase 2 package authority schema. Idempotent and owned by the shared DB. */
  private createEducationalPackageTables(): void {
    if (!this.db) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS educational_packages (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        current_revision INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (institution_id, package_id)
      );
      CREATE TABLE IF NOT EXISTS educational_package_revisions (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        schema_version TEXT NOT NULL,
        canonical_json TEXT NOT NULL,
        canonical_sha256 TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        acting_user TEXT NOT NULL,
        approval_id TEXT,
        application_at INTEGER,
        PRIMARY KEY (institution_id, package_id, revision),
        UNIQUE (institution_id, package_id, revision, canonical_sha256),
        FOREIGN KEY (institution_id, package_id) REFERENCES educational_packages(institution_id, package_id)
      );
      CREATE TABLE IF NOT EXISTS educational_package_import_operations (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        canonical_json TEXT NOT NULL,
        canonical_sha256 TEXT NOT NULL,
        source TEXT NOT NULL,
        state TEXT NOT NULL,
        validation_report_json TEXT NOT NULL,
        diff_report_json TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        approval_id TEXT,
        approved_at INTEGER,
        approved_by TEXT,
        approval_note TEXT,
        failure_code TEXT,
        failure_reason TEXT,
        applied_at INTEGER,
        UNIQUE (institution_id, package_id, revision, canonical_sha256)
      );
      CREATE TABLE IF NOT EXISTS educational_package_approvals (
        id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL UNIQUE,
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        canonical_sha256 TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        approved_at INTEGER NOT NULL,
        note TEXT
      );
      CREATE TABLE IF NOT EXISTS educational_package_courses (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_modules (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        course_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_chapters (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        module_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_lessons (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        course_id TEXT NOT NULL,
        module_id TEXT NOT NULL,
        chapter_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_objectives (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_components (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_resources (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        entity_id TEXT NOT NULL,
        title TEXT NOT NULL,
        entity_json TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, entity_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_prerequisites (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        lesson_id TEXT NOT NULL,
        prerequisite_lesson_id TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, lesson_id, prerequisite_lesson_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_course_mappings (
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        package_course_id TEXT NOT NULL,
        course_id TEXT NOT NULL,
        PRIMARY KEY (institution_id, package_id, revision, package_course_id),
        FOREIGN KEY (institution_id, package_id, revision) REFERENCES educational_package_revisions(institution_id, package_id, revision)
      );
      CREATE TABLE IF NOT EXISTS educational_package_student_enrollments (
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_course_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (institution_id, student_id, package_id, package_course_id)
      );
      CREATE TABLE IF NOT EXISTS educational_package_audit_events (
        id TEXT PRIMARY KEY,
        operation_id TEXT,
        institution_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        canonical_sha256 TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        result TEXT NOT NULL,
        reason TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_edu_pkg_imports_status ON educational_package_import_operations(institution_id, state, created_at);
      CREATE INDEX IF NOT EXISTS idx_edu_pkg_revisions_current ON educational_package_revisions(institution_id, package_id, revision);
      CREATE INDEX IF NOT EXISTS idx_edu_pkg_audit_lookup ON educational_package_audit_events(institution_id, package_id, created_at);
      CREATE TABLE IF NOT EXISTS educational_delegations (
        delegation_id TEXT PRIMARY KEY,
        parent_delegation_id TEXT,
        correlation_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        institution_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        requesting_application TEXT NOT NULL,
        source_agent TEXT NOT NULL,
        target_agent TEXT NOT NULL,
        requested_capability TEXT NOT NULL,
        permission_snapshot_json TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_revision INTEGER NOT NULL,
        context_json TEXT NOT NULL,
        input_references_json TEXT NOT NULL,
        expected_output_type TEXT NOT NULL,
        timeout_ms INTEGER NOT NULL,
        cancellation_policy TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        status TEXT NOT NULL,
        failure_reason TEXT,
        result_references_json TEXT NOT NULL DEFAULT '[]',
        execution_receipt_id TEXT,
        rendering_status TEXT NOT NULL DEFAULT 'not_requested',
        depth INTEGER NOT NULL DEFAULT 0,
        UNIQUE (institution_id, idempotency_key)
      );
      CREATE TABLE IF NOT EXISTS educational_execution_receipts (
        receipt_id TEXT PRIMARY KEY,
        delegation_id TEXT NOT NULL UNIQUE,
        institution_id TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        output_references_json TEXT NOT NULL,
        output_hashes_json TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        completed_at INTEGER NOT NULL,
        status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS educational_rendering_confirmations (
        confirmation_id TEXT PRIMARY KEY,
        delegation_id TEXT NOT NULL,
        institution_id TEXT NOT NULL,
        output_reference TEXT NOT NULL,
        output_hash TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_revision INTEGER NOT NULL,
        context_json TEXT NOT NULL,
        renderer_identity TEXT NOT NULL,
        render_surface TEXT NOT NULL,
        rendered_at INTEGER NOT NULL,
        rendering_result TEXT NOT NULL,
        rejection_reason TEXT,
        UNIQUE (institution_id, delegation_id, output_reference)
      );
      CREATE TABLE IF NOT EXISTS educational_delegation_audit_events (
        id TEXT PRIMARY KEY,
        delegation_id TEXT NOT NULL,
        institution_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        result TEXT NOT NULL,
        reason TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_edu_delegations_status ON educational_delegations(institution_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_edu_delegations_parent ON educational_delegations(institution_id, parent_delegation_id);
      CREATE INDEX IF NOT EXISTS idx_edu_render_confirmations ON educational_rendering_confirmations(institution_id, delegation_id, rendered_at);

      CREATE TABLE IF NOT EXISTS learning_evidence (
        evidence_id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        idempotency_key TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_revision INTEGER NOT NULL,
        course_id TEXT NOT NULL,
        module_id TEXT,
        chapter_id TEXT,
        lesson_id TEXT,
        component_id TEXT,
        activity_type TEXT NOT NULL,
        source TEXT NOT NULL,
        attempt_number INTEGER NOT NULL,
        result TEXT,
        result_value REAL,
        max_value REAL,
        duration_ms INTEGER,
        occurred_at TEXT NOT NULL,
        received_at INTEGER NOT NULL,
        confidence REAL,
        provenance_json TEXT NOT NULL,
        delegation_id TEXT,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        UNIQUE (institution_id, student_id, idempotency_key)
      );
      CREATE TABLE IF NOT EXISTS learning_evidence_objectives (
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        evidence_id TEXT NOT NULL,
        objective_id TEXT NOT NULL,
        PRIMARY KEY (institution_id, student_id, evidence_id, objective_id)
      );
      CREATE TABLE IF NOT EXISTS learning_objective_mastery (
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        objective_id TEXT NOT NULL,
        state TEXT NOT NULL,
        confidence REAL NOT NULL,
        evidence_count INTEGER NOT NULL,
        score REAL NOT NULL,
        supporting_ids_json TEXT NOT NULL DEFAULT '[]',
        last_activity_at TEXT,
        reason_codes_json TEXT NOT NULL DEFAULT '[]',
        package_revision INTEGER NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (institution_id, student_id, package_id, objective_id)
      );
      CREATE TABLE IF NOT EXISTS learning_study_recommendations (
        recommendation_id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        package_id TEXT NOT NULL,
        package_revision INTEGER NOT NULL,
        type TEXT NOT NULL,
        target_kind TEXT NOT NULL,
        target_id TEXT NOT NULL,
        priority REAL NOT NULL,
        reason_codes_json TEXT NOT NULL,
        evidence_refs_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'active',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE (institution_id, student_id, package_id, type, target_kind, target_id)
      );
      CREATE TABLE IF NOT EXISTS learning_recommendation_events (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        recommendation_id TEXT NOT NULL,
        action TEXT NOT NULL,
        detail TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS learning_evidence_audit_events (
        id TEXT PRIMARY KEY,
        institution_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        subject_id TEXT,
        detail TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_learning_evidence_student ON learning_evidence(institution_id, student_id, occurred_at);
      CREATE INDEX IF NOT EXISTS idx_learning_evidence_obj ON learning_evidence_objectives(institution_id, student_id, objective_id);
      CREATE INDEX IF NOT EXISTS idx_learning_mastery_lookup ON learning_objective_mastery(institution_id, student_id, package_id, state);
      CREATE INDEX IF NOT EXISTS idx_learning_recs_student ON learning_study_recommendations(institution_id, student_id, status, priority);
      CREATE INDEX IF NOT EXISTS idx_learning_audit_lookup ON learning_evidence_audit_events(institution_id, student_id, created_at);
    `);
  }

  /** Phase 5A typed transfers and draft provenance, in the existing shared DB. */
  private createConnectedDataTables(): void {
    if (!this.db) return;
    this.ensureColumn("canvas_relationships", "source_port", "TEXT");
    this.ensureColumn("canvas_relationships", "destination_port", "TEXT");
    this.ensureColumn("canvas_relationships", "source_port_type", "TEXT");
    this.ensureColumn("canvas_relationships", "destination_port_type", "TEXT");
    this.ensureColumn("canvas_relationships", "connection_status", "TEXT NOT NULL DEFAULT 'idle'");
      this.ensureColumn("canvas_relationships", "owner_institution_id", "TEXT");
      this.ensureColumn("canvas_relationships", "owner_actor_id", "TEXT");
      this.ensureColumn("canvas_relationships", "owner_student_id", "TEXT");
    this.ensureColumn("connected_data_transfers", "payload_json", "TEXT");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS connected_data_transfers (
        transfer_id TEXT PRIMARY KEY, correlation_id TEXT NOT NULL, workspace_id TEXT NOT NULL, connection_id TEXT NOT NULL,
        source_panel_id TEXT NOT NULL, source_port TEXT NOT NULL, source_port_type TEXT NOT NULL, destination_panel_id TEXT NOT NULL,
        destination_port TEXT NOT NULL, destination_port_type TEXT NOT NULL, institution_id TEXT NOT NULL, actor_id TEXT NOT NULL,
        data_type TEXT NOT NULL, payload_reference TEXT, payload_hash TEXT NOT NULL, package_id TEXT, package_revision INTEGER,
        course_id TEXT, lesson_id TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, provenance_json TEXT NOT NULL,
        permission_classification TEXT NOT NULL, stale INTEGER NOT NULL DEFAULT 0, processing_status TEXT NOT NULL, payload_json TEXT,
        UNIQUE (connection_id, payload_hash)
      );
      CREATE TABLE IF NOT EXISTS connected_survey_drafts (
        draft_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, institution_id TEXT NOT NULL, actor_id TEXT NOT NULL,
        package_id TEXT, package_revision INTEGER, definition_json TEXT NOT NULL, provenance_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_connected_transfer_connection ON connected_data_transfers(institution_id, connection_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_connected_drafts_workspace ON connected_survey_drafts(institution_id, workspace_id, updated_at);
    `);
  }

  /** Run package persistence work in the shared DB's transaction boundary. */
  public withTransaction<T>(fn: (db: DatabaseSync) => T): T {
    if (!this.db) throw new Error("SHARED_DATABASE_NOT_INITIALIZED");
    this.db.exec("BEGIN IMMEDIATE TRANSACTION;");
    try {
      const result = fn(this.db);
      this.db.exec("COMMIT;");
      return result;
    } catch (error) {
      try { this.db.exec("ROLLBACK;"); } catch {}
      throw error;
    }
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    if (!this.db) return;
    try {
      const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as any[];
      if (!cols.some((c) => c.name === column)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
      }
    } catch {}
  }

  public getMeta(key: string): string | null {
    if (!this.db) return null;
    try {
      const row = this.db.prepare("SELECT value FROM db_meta WHERE key = ?").get(key) as any;
      return row ? String(row.value) : null;
    } catch {
      return null;
    }
  }

  public setMeta(key: string, value: string): void {
    if (!this.db) return;
    this.db.prepare("INSERT INTO db_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, value);
  }

  public isDemoSemesterEnabled(): boolean {
    const val = this.getMeta("demo_semester_enabled");
    return val === null ? true : val === "true";
  }

  public setDemoSemesterEnabled(enabled: boolean): void {
    this.setMeta("demo_semester_enabled", enabled ? "true" : "false");
    if (enabled) {
      const hasSim = (this.db?.prepare("SELECT COUNT(*) as c FROM courses WHERE is_demo = 1").get() as any)?.c || 0;
      if (hasSim === 0) {
        this.seedFall2026Simulation(false);
      }
    }
  }

  private demoClause(alias = ""): string {
    if (this.isDemoSemesterEnabled()) return "";
    const prefix = alias ? `${alias}.` : "";
    return `${prefix}is_demo = 0`;
  }

  private seedDefaultData() {
    if (!this.db) return;
    // Remove legacy pre-simulation Stage 3 defaults if still untouched
    try {
      this.db.prepare("DELETE FROM assignments WHERE id IN ('cs304-q4','cs304-l3','cs304-pr')").run();
      this.db.prepare("DELETE FROM documents WHERE id = 'doc-cs304-lec4'").run();
      this.db.prepare("DELETE FROM courses WHERE id IN ('CS-304','MATH-240','PHYS-210') AND instructor IN ('Dr. A. Vance','Prof. S. Kovalev','Dr. E. Thorne')").run();
    } catch {}

    if (this.getMeta("demo_semester_enabled") === null) {
      this.setMeta("demo_semester_enabled", "true");
    }

    const seededVersion = this.getMeta("fall2026_sim_version");
    const demoCourseCount = (this.db.prepare("SELECT COUNT(*) as c FROM courses WHERE is_demo = 1").get() as any)?.c || 0;
    if (seededVersion !== "1" || (this.isDemoSemesterEnabled() && demoCourseCount === 0)) {
      this.seedFall2026Simulation(false);
    }

    // Ensure baseline memories exist
    const memCount = (this.db.prepare("SELECT COUNT(*) as c FROM memories").get() as any)?.c || 0;
    if (memCount === 0) {
      const now = Date.now();
      const insertMem = this.db.prepare(`
        INSERT INTO memories (id, type, content, scope, course_id, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertMem.run("mem-1", "preference", "User prefers concise, step-by-step technical explanations grounded in syllabus documents.", "user", null, "approved", now, now);
      insertMem.run("mem-2", "course", "CS-304 Computer Architecture (Dr. Ryan Chen) covers RISC-V 5-stage pipelining and MSI/MESI cache coherence.", "course", "CS-304", "approved", now, now);
    }
  }

  public resetFall2026Simulation(): void {
    this.seedFall2026Simulation(true);
  }

  public seedFall2026Simulation(forceReset = false): void {
    if (!this.db) return;
    const bundle = buildSimulationBundle();
    const existingSim = (this.db.prepare("SELECT COUNT(*) as c FROM courses WHERE is_demo = 1").get() as any)?.c || 0;
    if (!forceReset && existingSim >= 5 && this.getMeta("fall2026_sim_version") === "1") {
      return;
    }

    this.db.exec("BEGIN TRANSACTION;");
    try {
      // Remove ONLY is_demo = 1 records so user/real records and connected Google items are untouched
      const demoTables = [
        "flashcards",
        "flashcard_decks",
        "assignments",
        "tasks",
        "notes",
        "documents",
        "study_sessions",
        "study_guides",
        "presentations",
        "lesson_plans",
        "choice_boards",
        "courses",
      ];
      for (const tbl of demoTables) {
        this.db.prepare(`DELETE FROM ${tbl} WHERE is_demo = 1`).run();
      }
      this.db.prepare("DELETE FROM document_chunks WHERE id LIKE 'demo_doc_%'").run();
      this.db.prepare("DELETE FROM simulation_records WHERE is_demo = 1").run();

      const baseTs = FALL_2026_BASE_TS;

      // Courses
      const insCourse = this.db.prepare(`
        INSERT INTO courses (id, code, name, term, instructor, description, color, active, is_demo, metadata_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code=excluded.code, name=excluded.name, term=excluded.term, instructor=excluded.instructor,
          description=excluded.description, color=excluded.color, is_demo=1, metadata_json=excluded.metadata_json, updated_at=excluded.updated_at
      `);
      bundle.courses.forEach((c, idx) => {
        insCourse.run(
          c.id,
          c.code,
          c.name,
          c.term,
          c.instructor,
          c.description,
          c.color,
          idx === 0 ? 1 : 0,
          JSON.stringify({
            subject: c.subject,
            instructorEmail: c.instructorEmail,
            credits: c.credits,
            currentGrade: c.currentGrade,
            letterGrade: c.letterGrade,
            days: c.days,
            time: c.time,
            location: c.location,
            category: c.category,
          }),
          baseTs - 86400000 * 90,
          baseTs
        );
      });

      // Assignments (40)
      const insAssign = this.db.prepare(`
        INSERT INTO assignments (id, course_id, title, description, due_date, due_label, progress, featured, status, weight, points, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const a of bundle.assignments) {
        insAssign.run(
          a.id,
          a.courseId,
          a.title,
          a.description,
          a.dueDate,
          a.dueLabel,
          a.progress,
          a.featured ? 1 : 0,
          a.status,
          a.weight,
          a.points,
          baseTs - 86400000 * 20,
          baseTs
        );
      }

      // Tasks (25)
      const insTask = this.db.prepare(`
        INSERT INTO tasks (id, course_id, assignment_id, title, status, priority, due_date, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const t of bundle.tasks) {
        insTask.run(t.id, t.courseId, (t as any).assignmentId || null, t.title, t.status, t.priority, t.dueDate || null, baseTs - 86400000 * 5, baseTs);
      }

      // Notes (30)
      const insNote = this.db.prepare(`
        INSERT INTO notes (id, workspace_id, course_id, assignment_id, title, content, format, tags_json, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const n of bundle.notes) {
        insNote.run(n.id, n.workspaceId, n.courseId, null, n.title, n.content, n.format, JSON.stringify(n.tags), n.createdAt, n.updatedAt);
      }

      // KB Documents (40) & Chunks
      const insDoc = this.db.prepare(`
        INSERT INTO documents (id, name, source_type, mime_type, workspace_id, course_id, assignment_id, file_size, tags_json, extraction_status, indexing_status, revision, extracted_text, summary, folder, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'default', ?, NULL, ?, ?, 'extracted', 'indexed', 1, ?, ?, ?, 1, ?, ?)
      `);
      for (const d of bundle.kbDocuments) {
        insDoc.run(
          d.id,
          d.name,
          d.sourceType,
          d.mimeType,
          d.courseId,
          d.extractedText.length,
          JSON.stringify(d.tags),
          d.extractedText,
          d.summary,
          d.folder,
          d.updatedAt - 3600000,
          d.updatedAt
        );
      }
      const insChunk = this.db.prepare(`
        INSERT INTO document_chunks (id, document_id, chunk_index, content, metadata_json, token_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ch of bundle.documentChunks) {
        insChunk.run(ch.id, ch.documentId, ch.chunkIndex, ch.content, JSON.stringify(ch.metadata), ch.tokenCount, ch.createdAt);
      }

      // Flashcard Decks (5) & Flashcards (150)
      const insDeck = this.db.prepare(`
        INSERT INTO flashcard_decks (id, course_id, title, description, source_document_id, tags_json, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const dk of bundle.flashcardDecks) {
        insDeck.run(dk.id, dk.courseId, dk.title, dk.description, dk.sourceDocumentId, JSON.stringify(dk.tags), dk.createdAt, dk.updatedAt);
      }
      const insCard = this.db.prepare(`
        INSERT INTO flashcards (id, deck_id, front, back, hint, source_ref_json, review_count, ease_factor, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const card of bundle.flashcards) {
        insCard.run(card.id, card.deckId, card.front, card.back, card.hint, JSON.stringify(card.sourceRef), card.reviewCount, card.easeFactor, card.createdAt, card.updatedAt);
      }

      // Study Guides (5)
      const insGuide = this.db.prepare(`
        INSERT INTO study_guides (id, course_id, title, content, sections_json, source_document_ids_json, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const g of bundle.studyGuides) {
        insGuide.run(g.id, g.courseId, g.title, g.content, JSON.stringify(g.sections), JSON.stringify(g.sourceDocumentIds), g.createdAt, g.updatedAt);
      }

      // Presentations (Essay to Slides: 12 slides)
      const insPres = this.db.prepare(`
        INSERT INTO presentations (id, course_id, title, slides_json, source_document_id, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const p of bundle.presentations) {
        insPres.run(p.id, p.courseId, p.title, JSON.stringify(p.slides), p.sourceDocumentId, p.createdAt, p.updatedAt);
      }

      // Choice Boards (5 course boards = 15 activities)
      const insChoice = this.db.prepare(`
        INSERT INTO choice_boards (id, course_id, title, grid_json, survey_responses_json, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const cb of bundle.choiceBoards) {
        insChoice.run(cb.id, cb.courseId, cb.title, JSON.stringify(cb.grid), JSON.stringify(cb.surveyResponses), cb.createdAt, cb.updatedAt);
      }

      // Lesson Plans (5)
      const insPlan = this.db.prepare(`
        INSERT INTO lesson_plans (id, course_id, title, objectives_json, materials_json, activities_json, is_demo, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `);
      for (const lp of bundle.lessonPlans) {
        insPlan.run(lp.id, lp.courseId, lp.title, JSON.stringify(lp.objectives), JSON.stringify(lp.materials), JSON.stringify(lp.activities), lp.createdAt, lp.updatedAt);
      }

      // Study Sessions (30)
      const insSess = this.db.prepare(`
        INSERT INTO study_sessions (id, course_id, deck_id, duration_seconds, score, notes, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const s of bundle.studySessions) {
        insSess.run(s.id, s.courseId, s.deckId, s.durationSeconds, s.score, s.notes, s.createdAt);
      }

      // Simulation Collections (profile, teachers, classmates, exams, grades, plannerWeeks, calendarEvents, researchSources, announcements, feedStories, feedPosts, notifications, teacherFeedback, researchProjects)
      const insSim = this.db.prepare(`
        INSERT INTO simulation_records (collection, id, course_id, data_json, is_demo)
        VALUES (?, ?, ?, ?, 1)
      `);
      insSim.run("profile", bundle.studentProfile.id, null, JSON.stringify(bundle.studentProfile));
      for (const t of bundle.teachers) insSim.run("teachers", t.id, t.courseId, JSON.stringify(t));
      for (const cm of bundle.classmates) insSim.run("classmates", cm.id, cm.sharedCourses[0] || null, JSON.stringify(cm));
      for (const ex of bundle.exams) insSim.run("exams", ex.id, ex.courseId, JSON.stringify(ex));
      for (const gr of bundle.gradeRecords) insSim.run("grades", gr.id, gr.courseId, JSON.stringify(gr));
      for (const pw of bundle.plannerWeeks) insSim.run("planner_weeks", `week_${pw.week}`, pw.focusCourses[0] || null, JSON.stringify(pw));
      for (const ce of bundle.calendarEvents) insSim.run("calendar_events", ce.id, ce.courseId, JSON.stringify(ce));
      for (const rs of bundle.researchSources) insSim.run("research_sources", rs.id, rs.courseId, JSON.stringify(rs));
      for (const ann of bundle.announcements) insSim.run("announcements", ann.id, ann.courseId, JSON.stringify(ann));
      for (const st of bundle.feedStories) insSim.run("feed_stories", st.id, st.courseId, JSON.stringify(st));
      for (const fp of bundle.feedPosts) insSim.run("feed_posts", fp.id, fp.courseId, JSON.stringify(fp));
      for (const nf of bundle.notifications) insSim.run("notifications", nf.id, nf.courseId, JSON.stringify(nf));
      for (const tf of bundle.teacherFeedback) insSim.run("teacher_feedback", tf.id, tf.courseId, JSON.stringify(tf));
      for (const rp of bundle.researchProjects) insSim.run("research_projects", rp.id, rp.courseId, JSON.stringify(rp));

      this.setMeta("fall2026_sim_version", "1");
      if (forceReset) {
        this.setMeta("demo_semester_enabled", "true");
      }
      this.db.exec("COMMIT;");
    } catch (err) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {}
      throw err;
    }
  }

  // --- Collection Queries & Operations ---

  public getCourses(): AcademicCourse[] {
    if (!this.db) return [];
    const dc = this.demoClause();
    const sql = dc ? `SELECT * FROM courses WHERE ${dc} ORDER BY code ASC` : "SELECT * FROM courses ORDER BY code ASC";
    const rows = this.db.prepare(sql).all() as any[];
    return rows.map((r) => {
      let meta: any = {};
      try {
        meta = JSON.parse(r.metadata_json || "{}");
      } catch {}
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        term: r.term,
        instructor: r.instructor || undefined,
        description: r.description || undefined,
        color: r.color || undefined,
        credits: meta.credits ?? 3,
        currentGrade: meta.currentGrade,
        letterGrade: meta.letterGrade,
        days: meta.days,
        time: meta.time,
        location: meta.location,
        category: meta.category,
        isDemo: Boolean(r.is_demo),
        active: Boolean(r.active),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  public getCourse(id: string): AcademicCourse | null {
    if (!this.db) return null;
    const dc = this.demoClause();
    const sql = dc ? `SELECT * FROM courses WHERE id = ? AND ${dc}` : "SELECT * FROM courses WHERE id = ?";
    const r = this.db.prepare(sql).get(id) as any;
    if (!r) return null;
    let meta: any = {};
    try {
      meta = JSON.parse(r.metadata_json || "{}");
    } catch {}
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      term: r.term,
      instructor: r.instructor || undefined,
      description: r.description || undefined,
      color: r.color || undefined,
      credits: meta.credits ?? 3,
      currentGrade: meta.currentGrade,
      letterGrade: meta.letterGrade,
      days: meta.days,
      time: meta.time,
      location: meta.location,
      category: meta.category,
      isDemo: Boolean(r.is_demo),
      active: Boolean(r.active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  /**
   * Deletes a course only when no other table holds a row for it. Returns the blocking
   * tables (with row counts) instead of deleting, so linked records are never orphaned.
   */
  public deleteEmptyCourse(id: string): { deleted: boolean; blockedBy: string[] } {
    if (!this.db) return { deleted: false, blockedBy: [] };
    const tables = this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'courses'").all() as Array<{ name: string }>;
    const blockedBy: string[] = [];
    for (const { name } of tables) {
      const columns = this.db.prepare(`PRAGMA table_info("${name}")`).all() as Array<{ name: string }>;
      if (!columns.some((c) => c.name === "course_id")) continue;
      const count = (this.db.prepare(`SELECT COUNT(*) AS c FROM "${name}" WHERE course_id = ?`).get(id) as { c: number }).c;
      if (count > 0) blockedBy.push(`${name} (${count})`);
    }
    if (blockedBy.length > 0) return { deleted: false, blockedBy };
    const result = this.db.prepare("DELETE FROM courses WHERE id = ?").run(id);
    return { deleted: result.changes > 0, blockedBy: [] };
  }

  public upsertCourse(course: AcademicCourse): void {
    if (!this.db) return;
    const meta = JSON.stringify({
      credits: course.credits ?? 3,
      currentGrade: course.currentGrade,
      letterGrade: course.letterGrade,
      days: course.days,
      time: course.time,
      location: course.location,
      category: course.category,
    });
    this.db.prepare(`
      INSERT INTO courses (id, code, name, term, instructor, description, color, active, is_demo, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        code=excluded.code,
        name=excluded.name,
        term=excluded.term,
        instructor=excluded.instructor,
        description=excluded.description,
        color=excluded.color,
        active=excluded.active,
        is_demo=excluded.is_demo,
        metadata_json=excluded.metadata_json,
        updated_at=excluded.updated_at
    `).run(
      course.id,
      course.code,
      course.name,
      course.term,
      course.instructor || "",
      course.description || "",
      course.color || "",
      course.active ? 1 : 0,
      course.isDemo ? 1 : 0,
      meta,
      course.createdAt,
      course.updatedAt
    );
  }

  public getAssignments(courseId?: string): AcademicAssignment[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM assignments${where} ORDER BY featured DESC, due_date ASC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      description: r.description || undefined,
      dueDate: r.due_date,
      dueLabel: r.due_label || undefined,
      progress: typeof r.progress === "number" ? r.progress : 0,
      featured: Boolean(r.featured),
      isDemo: Boolean(r.is_demo),
      status: r.status,
      weight: r.weight ?? undefined,
      points: r.points ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertAssignment(assignment: AcademicAssignment): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO assignments (id, course_id, title, description, due_date, due_label, progress, featured, status, weight, points, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        description=excluded.description,
        due_date=excluded.due_date,
        due_label=excluded.due_label,
        progress=excluded.progress,
        featured=excluded.featured,
        status=excluded.status,
        weight=excluded.weight,
        points=excluded.points,
        updated_at=excluded.updated_at
    `).run(
      assignment.id,
      assignment.courseId,
      assignment.title,
      assignment.description || "",
      assignment.dueDate,
      assignment.dueLabel || assignment.dueDate,
      typeof assignment.progress === "number" ? assignment.progress : 0,
      assignment.featured ? 1 : 0,
      assignment.status,
      assignment.weight ?? null,
      assignment.points ?? null,
      assignment.isDemo ? 1 : 0,
      assignment.createdAt,
      assignment.updatedAt
    );
  }

  public updateAssignmentProgress(id: string, patch: { progress?: number; status?: AcademicAssignment["status"] }): AcademicAssignment | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM assignments WHERE id = ?").get(id) as any;
    if (!row) return null;
    const nextProgress = typeof patch.progress === "number" ? Math.max(0, Math.min(100, patch.progress)) : row.progress;
    const nextStatus = patch.status || (nextProgress >= 100 ? "submitted" : nextProgress > 0 ? "in_progress" : "not_started");
    const now = Date.now();
    this.db.prepare("UPDATE assignments SET progress = ?, status = ?, updated_at = ? WHERE id = ?").run(nextProgress, nextStatus, now, id);
    return this.getAssignments().find((a) => a.id === id) || null;
  }

  public getTasks(courseId?: string): AcademicTask[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM tasks${where} ORDER BY created_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id || undefined,
      assignmentId: r.assignment_id || undefined,
      playlistId: r.playlist_id || undefined,
      videoId: r.video_id || undefined,
      sectionLabel: r.section_label || undefined,
      externalGoogleTaskId: r.external_google_task_id || undefined,
      title: r.title,
      status: r.status,
      priority: r.priority,
      dueDate: r.due_date || undefined,
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public findTaskByExternalGoogleId(externalGoogleTaskId: string): AcademicTask | null {
    if (!this.db || !externalGoogleTaskId) return null;
    const r = this.db
      .prepare("SELECT * FROM tasks WHERE external_google_task_id = ? LIMIT 1")
      .get(externalGoogleTaskId) as any;
    if (!r) return null;
    return {
      id: r.id,
      courseId: r.course_id || undefined,
      assignmentId: r.assignment_id || undefined,
      playlistId: r.playlist_id || undefined,
      videoId: r.video_id || undefined,
      sectionLabel: r.section_label || undefined,
      externalGoogleTaskId: r.external_google_task_id || undefined,
      title: r.title,
      status: r.status,
      priority: r.priority,
      dueDate: r.due_date || undefined,
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public upsertTask(task: AcademicTask): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO tasks (id, course_id, assignment_id, playlist_id, video_id, section_label, external_google_task_id, title, status, priority, due_date, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        assignment_id=excluded.assignment_id,
        playlist_id=COALESCE(excluded.playlist_id, tasks.playlist_id),
        video_id=COALESCE(excluded.video_id, tasks.video_id),
        section_label=COALESCE(excluded.section_label, tasks.section_label),
        external_google_task_id=COALESCE(excluded.external_google_task_id, tasks.external_google_task_id),
        title=excluded.title,
        status=excluded.status,
        priority=excluded.priority,
        due_date=excluded.due_date,
        updated_at=excluded.updated_at
    `).run(
      task.id,
      task.courseId || null,
      task.assignmentId || null,
      task.playlistId || null,
      task.videoId || null,
      task.sectionLabel || null,
      task.externalGoogleTaskId || null,
      task.title,
      task.status,
      task.priority,
      task.dueDate || null,
      task.isDemo ? 1 : 0,
      task.createdAt ?? Date.now(),
      task.updatedAt ?? Date.now()
    );
  }

  public linkTaskExternalGoogleId(taskId: string, externalGoogleTaskId: string): AcademicTask | null {
    if (!this.db) return null;
    this.db
      .prepare("UPDATE tasks SET external_google_task_id = ?, updated_at = ? WHERE id = ?")
      .run(externalGoogleTaskId, Date.now(), taskId);
    return this.getTasks().find((t) => t.id === taskId) || null;
  }

  public updateTaskStatus(id: string, status: AcademicTask["status"]): AcademicTask | null {
    if (!this.db) return null;
    const now = Date.now();
    this.db.prepare("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?").run(status, now, id);
    return this.getTasks().find((t) => t.id === id) || null;
  }

  /** Owner of a student-created record, or null when no owner row exists (records that predate ownership). */
  public getRecordOwner(tableName: string, recordId: string): string | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT owner_student_id FROM record_owners WHERE table_name = ? AND record_id = ?").get(tableName, recordId) as { owner_student_id: string } | undefined;
    return row?.owner_student_id ?? null;
  }

  /** Records the student who created a record. An existing owner is never replaced. */
  public setRecordOwner(tableName: string, recordId: string, ownerStudentId: string): void {
    if (!this.db) return;
    this.db.prepare("INSERT INTO record_owners (table_name, record_id, owner_student_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(table_name, record_id) DO NOTHING").run(tableName, recordId, ownerStudentId, Date.now());
  }

  public deleteTask(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
    return true;
  }

  public getNotes(courseId?: string): AcademicNote[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM notes${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id || undefined,
      courseId: r.course_id || undefined,
      assignmentId: r.assignment_id || undefined,
      playlistId: r.playlist_id || undefined,
      videoId: r.video_id || undefined,
      timestampSeconds:
        typeof r.timestamp_seconds === "number" ? r.timestamp_seconds : undefined,
      color: r.color || undefined,
      title: r.title,
      content: r.content,
      format: r.format,
      tags: JSON.parse(r.tags_json || "[]"),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertNote(note: AcademicNote & { isDemo?: boolean }): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO notes (id, workspace_id, course_id, assignment_id, playlist_id, video_id, timestamp_seconds, color, title, content, format, tags_json, is_demo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        workspace_id=excluded.workspace_id,
        course_id=excluded.course_id,
        assignment_id=excluded.assignment_id,
        playlist_id=COALESCE(excluded.playlist_id, notes.playlist_id),
        video_id=COALESCE(excluded.video_id, notes.video_id),
        timestamp_seconds=COALESCE(excluded.timestamp_seconds, notes.timestamp_seconds),
        color=COALESCE(excluded.color, notes.color),
        title=excluded.title,
        content=excluded.content,
        format=excluded.format,
        tags_json=excluded.tags_json,
        updated_at=excluded.updated_at
    `).run(
      note.id,
      note.workspaceId || null,
      note.courseId || null,
      note.assignmentId || null,
      note.playlistId || null,
      note.videoId || null,
      typeof note.timestampSeconds === "number" ? Math.max(0, Math.floor(note.timestampSeconds)) : null,
      note.color || null,
      note.title,
      note.content,
      note.format,
      JSON.stringify(note.tags || []),
      note.isDemo ? 1 : 0,
      note.createdAt,
      note.updatedAt
    );
  }

  public deleteNote(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM notes WHERE id = ?").run(id);
    return true;
  }

  // --- Knowledge Documents ---

  public getDocuments(filter?: { courseId?: string; query?: string }): Array<KnowledgeDocument & { folder?: string; isDemo?: boolean }> {
    if (!this.db) return [];
    let sql = "SELECT * FROM documents";
    const params: any[] = [];
    const clauses: string[] = [];

    const dc = this.demoClause();
    if (dc) clauses.push(dc);

    if (filter?.courseId) {
      clauses.push("course_id = ?");
      params.push(filter.courseId);
    }
    if (filter?.query) {
      clauses.push("(name LIKE ? OR extracted_text LIKE ? OR tags_json LIKE ?)");
      const term = `%${filter.query}%`;
      params.push(term, term, term);
    }
    if (clauses.length > 0) {
      sql += " WHERE " + clauses.join(" AND ");
    }
    sql += " ORDER BY updated_at DESC";

    const rows = this.db.prepare(sql).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourceType: r.source_type,
      mimeType: r.mime_type,
      workspaceId: r.workspace_id,
      courseId: r.course_id,
      assignmentId: r.assignment_id,
      filePath: r.file_path,
      fileSize: r.file_size,
      tags: JSON.parse(r.tags_json || "[]"),
      extractionStatus: r.extraction_status,
      indexingStatus: r.indexing_status,
      revision: r.revision,
      sourceUrl: r.source_url,
      googleFileId: r.google_file_id,
      extractedText: r.extracted_text,
      summary: r.summary,
      folder: r.folder || undefined,
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public getDocument(id: string): KnowledgeDocument | null {
    if (!this.db) return null;
    const r = this.db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as any;
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      sourceType: r.source_type,
      mimeType: r.mime_type,
      workspaceId: r.workspace_id,
      courseId: r.course_id,
      assignmentId: r.assignment_id,
      filePath: r.file_path,
      fileSize: r.file_size,
      tags: JSON.parse(r.tags_json || "[]"),
      extractionStatus: r.extraction_status,
      indexingStatus: r.indexing_status,
      revision: r.revision,
      sourceUrl: r.source_url,
      googleFileId: r.google_file_id,
      extractedText: r.extracted_text,
      summary: r.summary,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public upsertDocument(doc: KnowledgeDocument): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO documents (
        id, name, source_type, mime_type, workspace_id, course_id, assignment_id,
        file_path, file_size, tags_json, extraction_status, indexing_status, revision,
        source_url, google_file_id, extracted_text, summary, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        source_type=excluded.source_type,
        mime_type=excluded.mime_type,
        workspace_id=excluded.workspace_id,
        course_id=excluded.course_id,
        assignment_id=excluded.assignment_id,
        file_path=excluded.file_path,
        file_size=excluded.file_size,
        tags_json=excluded.tags_json,
        extraction_status=excluded.extraction_status,
        indexing_status=excluded.indexing_status,
        revision=excluded.revision,
        source_url=excluded.source_url,
        google_file_id=excluded.google_file_id,
        extracted_text=excluded.extracted_text,
        summary=excluded.summary,
        updated_at=excluded.updated_at
    `).run(
      doc.id,
      doc.name,
      doc.sourceType,
      doc.mimeType,
      doc.workspaceId,
      doc.courseId,
      doc.assignmentId,
      doc.filePath || null,
      doc.fileSize,
      JSON.stringify(doc.tags || []),
      doc.extractionStatus,
      doc.indexingStatus,
      doc.revision,
      doc.sourceUrl || null,
      doc.googleFileId || null,
      doc.extractedText || null,
      doc.summary || null,
      doc.createdAt,
      doc.updatedAt
    );
  }

  public deleteDocument(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    return true;
  }

  // --- Document Chunks & RAG Indexing ---

  public setDocumentChunks(documentId: string, chunks: DocumentChunk[]): void {
    if (!this.db) return;
    this.db.prepare("DELETE FROM document_chunks WHERE document_id = ?").run(documentId);

    const insert = this.db.prepare(`
      INSERT INTO document_chunks (id, document_id, chunk_index, content, metadata_json, token_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of chunks) {
      insert.run(
        c.id,
        documentId,
        c.chunkIndex,
        c.content,
        JSON.stringify(c.metadata || {}),
        c.tokenCount,
        c.createdAt
      );
    }
  }

  public getDocumentChunks(documentId: string): DocumentChunk[] {
    if (!this.db) return [];
    const rows = this.db.prepare("SELECT * FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC").all(documentId) as any[];
    return rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      chunkIndex: r.chunk_index,
      content: r.content,
      metadata: JSON.parse(r.metadata_json || "{}"),
      tokenCount: r.token_count,
      createdAt: r.created_at,
    }));
  }

  public searchChunks(query: string, options?: { courseId?: string; limit?: number }): Array<DocumentChunk & { rank: number }> {
    if (!this.db) return [];
    const limit = Math.min(20, Math.max(1, options?.limit || 5));
    const term = `%${query.trim()}%`;
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);

    let sql = `
      SELECT c.*, d.name as doc_name, d.course_id as doc_course_id
      FROM document_chunks c
      JOIN documents d ON c.document_id = d.id
    `;
    const params: any[] = [];
    const whereClauses: string[] = [];
    const dc = this.demoClause("d");
    if (dc) whereClauses.push(dc);
    if (options?.courseId) {
      whereClauses.push("(d.course_id = ? OR c.metadata_json LIKE ?)");
      params.push(options.courseId, `%"courseId":"${options.courseId}"%`);
    }
    if (whereClauses.length > 0) {
      sql += " WHERE " + whereClauses.join(" AND ");
    }

    const rows = this.db.prepare(sql).all(...params) as any[];
    const scored: Array<DocumentChunk & { rank: number }> = [];

    for (const r of rows) {
      const text = r.content.toLowerCase();
      let matchCount = 0;
      for (const t of tokens) {
        if (text.includes(t)) matchCount++;
      }
      if (matchCount > 0) {
        scored.push({
          id: r.id,
          documentId: r.document_id,
          chunkIndex: r.chunk_index,
          content: r.content,
          metadata: JSON.parse(r.metadata_json || "{}"),
          tokenCount: r.token_count,
          createdAt: r.created_at,
          rank: matchCount / tokens.length,
        });
      }
    }

    return scored.sort((a, b) => b.rank - a.rank).slice(0, limit);
  }

  public storeEmbedding(chunkId: string, model: string, embedding: number[]): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO document_embeddings (chunk_id, model, embedding_json, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(chunk_id, model) DO UPDATE SET
        embedding_json=excluded.embedding_json,
        created_at=excluded.created_at
    `).run(chunkId, model, JSON.stringify(embedding), Date.now());
  }

  // --- AI Memories ---

  public getMemories(filter?: { courseId?: string; scope?: string; type?: string }): AIMemoryRecord[] {
    if (!this.db) return [];
    let sql = "SELECT * FROM memories WHERE status = 'approved'";
    const params: any[] = [];

    if (filter?.courseId) {
      sql += " AND (course_id = ? OR scope = 'user')";
      params.push(filter.courseId);
    }
    if (filter?.scope) {
      sql += " AND scope = ?";
      params.push(filter.scope);
    }
    if (filter?.type) {
      sql += " AND type = ?";
      params.push(filter.type);
    }
    sql += " ORDER BY updated_at DESC";

    const rows = this.db.prepare(sql).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      content: r.content,
      scope: r.scope,
      workspaceId: r.workspace_id,
      courseId: r.course_id,
      sourceConversationId: r.source_conversation_id,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertMemory(mem: AIMemoryRecord): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO memories (id, type, content, scope, workspace_id, course_id, source_conversation_id, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        type=excluded.type,
        content=excluded.content,
        scope=excluded.scope,
        workspace_id=excluded.workspace_id,
        course_id=excluded.course_id,
        source_conversation_id=excluded.source_conversation_id,
        status=excluded.status,
        updated_at=excluded.updated_at
    `).run(
      mem.id,
      mem.type,
      mem.content,
      mem.scope,
      mem.workspaceId || null,
      mem.courseId || null,
      mem.sourceConversationId || null,
      mem.status,
      mem.createdAt,
      mem.updatedAt
    );
  }

  public getAllMemories(): AIMemoryRecord[] {
    if (!this.db) return [];
    const rows = this.db.prepare("SELECT * FROM memories ORDER BY updated_at DESC").all() as any[];
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      content: r.content,
      scope: r.scope,
      workspaceId: r.workspace_id,
      courseId: r.course_id,
      sourceConversationId: r.source_conversation_id,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public deleteMemory(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
    return true;
  }

  // --- Flashcard Decks & Cards ---

  public getFlashcardDecks(courseId?: string): FlashcardDeck[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM flashcard_decks${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      description: r.description || undefined,
      sourceDocumentId: r.source_document_id,
      studyGuideId: r.study_guide_id || null,
      tags: JSON.parse(r.tags_json || "[]"),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertFlashcardDeck(deck: FlashcardDeck): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO flashcard_decks (id, course_id, title, description, source_document_id, study_guide_id, tags_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        description=excluded.description,
        source_document_id=excluded.source_document_id,
        study_guide_id=excluded.study_guide_id,
        tags_json=excluded.tags_json,
        updated_at=excluded.updated_at
    `).run(
      deck.id,
      deck.courseId,
      deck.title,
      deck.description || "",
      deck.sourceDocumentId || null,
      deck.studyGuideId || null,
      JSON.stringify(deck.tags || []),
      deck.createdAt,
      deck.updatedAt
    );
  }

  public getFlashcards(deckId: string): FlashcardItem[] {
    if (!this.db) return [];
    const dc = this.demoClause();
    const sql = dc
      ? `SELECT * FROM flashcards WHERE deck_id = ? AND ${dc} ORDER BY created_at ASC`
      : "SELECT * FROM flashcards WHERE deck_id = ? ORDER BY created_at ASC";
    const rows = this.db.prepare(sql).all(deckId) as any[];
    return rows.map((r) => ({
      id: r.id,
      deckId: r.deck_id,
      front: r.front,
      back: r.back,
      hint: r.hint || undefined,
      sourceRef: r.source_ref_json ? JSON.parse(r.source_ref_json) : undefined,
      reviewCount: r.review_count,
      easeFactor: r.ease_factor,
      intervalDays: r.interval_days ?? 0,
      nextReviewAt: r.next_review_at ?? 0,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertFlashcard(item: FlashcardItem): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO flashcards (id, deck_id, front, back, hint, source_ref_json, review_count, ease_factor, interval_days, next_review_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        deck_id=excluded.deck_id,
        front=excluded.front,
        back=excluded.back,
        hint=excluded.hint,
        source_ref_json=excluded.source_ref_json,
        review_count=excluded.review_count,
        ease_factor=excluded.ease_factor,
        interval_days=excluded.interval_days,
        next_review_at=excluded.next_review_at,
        updated_at=excluded.updated_at
    `).run(
      item.id,
      item.deckId,
      item.front,
      item.back,
      item.hint || null,
      item.sourceRef ? JSON.stringify(item.sourceRef) : null,
      item.reviewCount,
      item.easeFactor,
      item.intervalDays ?? 0,
      item.nextReviewAt ?? 0,
      item.createdAt,
      item.updatedAt
    );
  }

  public deleteFlashcardDeck(id: string): boolean {
    if (!this.db) return false;
    // Cards belong to the deck. Remove them in the same transaction so no orphaned cards remain.
    this.db.exec("BEGIN");
    try {
      this.db.prepare("DELETE FROM flashcards WHERE deck_id = ?").run(id);
      this.db.prepare("DELETE FROM flashcard_decks WHERE id = ?").run(id);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return true;
  }

  public deleteFlashcard(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM flashcards WHERE id = ?").run(id);
    return true;
  }

  // --- Study Guides, Presentations, Lessons, Choice Boards, Quizzes, Sessions ---

  public getStudyGuides(courseId?: string): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM study_guides${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      content: r.content,
      sections: JSON.parse(r.sections_json || "[]"),
      keyTerms: JSON.parse(r.key_terms_json || "[]"),
      sourceDocumentIds: JSON.parse(r.source_document_ids_json || "[]"),
      generation: r.generation_json ? JSON.parse(r.generation_json) : null,
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertStudyGuide(guide: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO study_guides (id, course_id, title, content, sections_json, key_terms_json, source_document_ids_json, generation_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        content=excluded.content,
        sections_json=excluded.sections_json,
        key_terms_json=excluded.key_terms_json,
        source_document_ids_json=excluded.source_document_ids_json,
        generation_json=excluded.generation_json,
        updated_at=excluded.updated_at
    `).run(
      guide.id,
      guide.courseId,
      guide.title,
      guide.content || "",
      JSON.stringify(guide.sections || []),
      JSON.stringify(guide.keyTerms || []),
      JSON.stringify(guide.sourceDocumentIds || []),
      guide.generation ? JSON.stringify(guide.generation) : null,
      guide.createdAt || Date.now(),
      guide.updatedAt || Date.now()
    );
  }

  /**
   * Deletes a study guide and unlinks decks that pointed at it. Linked decks are NOT deleted: their
   * cards, review history and source_document_id provenance are kept; only study_guide_id is cleared.
   * One transaction, so a failure leaves the guide and its links unchanged.
   */
  public deleteStudyGuide(id: string): { deleted: boolean; unlinkedDecks: number } {
    if (!this.db) return { deleted: false, unlinkedDecks: 0 };
    this.db.exec("BEGIN");
    try {
      const unlinked = this.db
        .prepare("UPDATE flashcard_decks SET study_guide_id = NULL, updated_at = ? WHERE study_guide_id = ?")
        .run(Date.now(), id) as { changes?: number | bigint };
      const removed = this.db.prepare("DELETE FROM study_guides WHERE id = ?").run(id) as { changes?: number | bigint };
      this.db.exec("COMMIT");
      return { deleted: Number(removed.changes ?? 0) > 0, unlinkedDecks: Number(unlinked.changes ?? 0) };
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  public getPresentations(courseId?: string): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM presentations${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      slides: JSON.parse(r.slides_json || "[]"),
      sourceDocumentId: r.source_document_id,
      isDemo: Boolean(r.is_demo),
      revision: Number(r.revision || 0),
      slideDocuments: r.slide_documents_json ? JSON.parse(r.slide_documents_json) : null,
      slideDocumentsRevision: r.slide_documents_revision ?? null,
      deckTheme: r.deck_theme ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertPresentation(pres: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO presentations (id, course_id, title, slides_json, source_document_id, revision, slide_documents_json, slide_documents_revision, deck_theme, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        slides_json=excluded.slides_json,
        source_document_id=excluded.source_document_id,
        revision=excluded.revision,
        slide_documents_json=excluded.slide_documents_json,
        slide_documents_revision=excluded.slide_documents_revision,
        deck_theme=excluded.deck_theme,
        updated_at=excluded.updated_at
    `).run(
      pres.id,
      pres.courseId || null,
      pres.title,
      JSON.stringify(pres.slides || []),
      pres.sourceDocumentId || null,
      Number(pres.revision || 0),
      pres.slideDocuments ? JSON.stringify(pres.slideDocuments) : null,
      pres.slideDocumentsRevision ?? null,
      pres.deckTheme ?? null,
      pres.createdAt || Date.now(),
      pres.updatedAt || Date.now()
    );
  }

  public deletePresentation(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM presentations WHERE id = ?").run(id);
    return true;
  }

  public getLessonPlans(courseId?: string): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM lesson_plans${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      objectives: JSON.parse(r.objectives_json || "[]"),
      materials: JSON.parse(r.materials_json || "[]"),
      activities: JSON.parse(r.activities_json || "[]"),
      academicLevel: r.academic_level || "undergraduate",
      udl: JSON.parse(r.udl_json || "{}"),
      practiceQuestions: JSON.parse(r.practice_questions_json || "[]"),
      accessibilityNotes: r.accessibility_notes || "",
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertLessonPlan(plan: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO lesson_plans (id, course_id, title, objectives_json, materials_json, activities_json, academic_level, udl_json, practice_questions_json, accessibility_notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        objectives_json=excluded.objectives_json,
        materials_json=excluded.materials_json,
        activities_json=excluded.activities_json,
        academic_level=excluded.academic_level,
        udl_json=excluded.udl_json,
        practice_questions_json=excluded.practice_questions_json,
        accessibility_notes=excluded.accessibility_notes,
        updated_at=excluded.updated_at
    `).run(
      plan.id,
      plan.courseId || null,
      plan.title,
      JSON.stringify(plan.objectives || []),
      JSON.stringify(plan.materials || []),
      JSON.stringify(plan.activities || []),
      plan.academicLevel || "undergraduate",
      JSON.stringify(plan.udl || {}),
      JSON.stringify(plan.practiceQuestions || []),
      plan.accessibilityNotes || "",
      plan.createdAt || Date.now(),
      plan.updatedAt || Date.now()
    );
  }

  public deleteLessonPlan(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM lesson_plans WHERE id = ?").run(id);
    return true;
  }

  public getChoiceBoards(courseId?: string): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM choice_boards${where} ORDER BY updated_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      title: r.title,
      grid: JSON.parse(r.grid_json || "[]"),
      surveyResponses: JSON.parse(r.survey_responses_json || "[]"),
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertChoiceBoard(board: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO choice_boards (id, course_id, title, grid_json, survey_responses_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        title=excluded.title,
        grid_json=excluded.grid_json,
        survey_responses_json=excluded.survey_responses_json,
        updated_at=excluded.updated_at
    `).run(
      board.id,
      board.courseId || null,
      board.title,
      JSON.stringify(board.grid || []),
      JSON.stringify(board.surveyResponses || []),
      board.createdAt || Date.now(),
      board.updatedAt || Date.now()
    );
  }

  public deleteChoiceBoard(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM choice_boards WHERE id = ?").run(id);
    return true;
  }

  public getStudySessions(courseId?: string): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db.prepare(`SELECT * FROM study_sessions${where} ORDER BY created_at DESC`).all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      deckId: r.deck_id,
      durationSeconds: r.duration_seconds,
      score: r.score,
      notes: r.notes,
      isDemo: Boolean(r.is_demo),
      createdAt: r.created_at,
    }));
  }

  public recordStudySession(session: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO study_sessions (id, course_id, deck_id, duration_seconds, score, notes, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      session.id || `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      session.courseId || null,
      session.deckId || null,
      session.durationSeconds || 0,
      session.score ?? null,
      session.notes || null,
      session.isDemo ? 1 : 0,
      session.createdAt || Date.now()
    );
  }

  public getQuizQuestions(courseId?: string): any[] {
    if (!this.db) return [];
    const sql = courseId
      ? "SELECT * FROM quiz_questions WHERE course_id = ? ORDER BY created_at DESC"
      : "SELECT * FROM quiz_questions ORDER BY created_at DESC";
    const stmt = this.db.prepare(sql);
    const rows = (courseId ? stmt.all(courseId) : stmt.all()) as any[];
    return rows.map((r) => ({
      id: r.id,
      courseId: r.course_id,
      assignmentId: r.assignment_id,
      question: r.question,
      options: JSON.parse(r.options_json || "[]"),
      answer: r.answer,
      explanation: r.explanation,
      sourceRef: r.source_ref_json ? JSON.parse(r.source_ref_json) : null,
      createdAt: r.created_at,
    }));
  }

  public upsertQuizQuestion(q: any): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO quiz_questions (id, course_id, assignment_id, question, options_json, answer, explanation, source_ref_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        course_id=excluded.course_id,
        assignment_id=excluded.assignment_id,
        question=excluded.question,
        options_json=excluded.options_json,
        answer=excluded.answer,
        explanation=excluded.explanation,
        source_ref_json=excluded.source_ref_json
    `).run(
      q.id || `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      q.courseId || null,
      q.assignmentId || null,
      q.question,
      JSON.stringify(q.options || []),
      q.answer,
      q.explanation || null,
      q.sourceRef ? JSON.stringify(q.sourceRef) : null,
      q.createdAt || Date.now()
    );
  }

  // --- Synchronization & Execution Logs ---

  public recordSyncJob(job: SynchronizationJob): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO synchronization_jobs (id, target_type, target_id, provider, action, status, details_json, created_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status=excluded.status,
        details_json=excluded.details_json,
        completed_at=excluded.completed_at
    `).run(
      job.id,
      job.targetType,
      job.targetId,
      job.provider,
      job.action,
      job.status,
      JSON.stringify(job.details || {}),
      job.createdAt,
      job.completedAt || null
    );
  }

  public getSyncJobs(limit = 20): SynchronizationJob[] {
    if (!this.db) return [];
    const rows = this.db.prepare("SELECT * FROM synchronization_jobs ORDER BY created_at DESC LIMIT ?").all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      provider: r.provider,
      action: r.action,
      status: r.status,
      details: JSON.parse(r.details_json || "{}"),
      createdAt: r.created_at,
      completedAt: r.completed_at,
    }));
  }

  public listExternalSyncRecords(filter?: { provider?: string; accountEmail?: string; kind?: string }): any[] {
    if (!this.db) return [];
    const clauses: string[] = [];
    const params: any[] = [];
    if (filter?.provider) {
      clauses.push("provider = ?");
      params.push(filter.provider);
    }
    if (filter?.accountEmail) {
      clauses.push("account_email = ?");
      params.push(filter.accountEmail);
    }
    if (filter?.kind) {
      clauses.push("kind = ?");
      params.push(filter.kind);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = this.db
      .prepare(`SELECT * FROM external_sync_records ${where} ORDER BY last_synced_at DESC LIMIT 200`)
      .all(...params) as any[];
    return rows.map((r) => ({
      id: r.id,
      provider: r.provider,
      accountEmail: r.account_email,
      externalId: r.external_id,
      localTable: r.local_table,
      localId: r.local_id,
      courseId: r.course_id,
      kind: r.kind,
      checksum: r.checksum,
      metadata: JSON.parse(r.metadata_json || "{}"),
      lastSyncedAt: r.last_synced_at,
    }));
  }

  public findExternalSyncRecord(provider: string, accountEmail: string, externalId: string): any | null {
    if (!this.db) return null;
    const r = this.db
      .prepare("SELECT * FROM external_sync_records WHERE provider = ? AND account_email = ? AND external_id = ?")
      .get(provider, accountEmail, externalId) as any;
    if (!r) return null;
    return {
      id: r.id,
      provider: r.provider,
      accountEmail: r.account_email,
      externalId: r.external_id,
      localTable: r.local_table,
      localId: r.local_id,
      courseId: r.course_id,
      kind: r.kind,
      checksum: r.checksum,
      metadata: JSON.parse(r.metadata_json || "{}"),
      lastSyncedAt: r.last_synced_at,
    };
  }

  public upsertExternalSyncRecord(rec: {
    id?: string;
    provider: string;
    accountEmail: string;
    externalId: string;
    localTable: string;
    localId: string;
    courseId?: string | null;
    kind?: string;
    checksum?: string | null;
    metadata?: Record<string, any>;
    lastSyncedAt?: number;
  }): any {
    if (!this.db) return rec;
    const now = rec.lastSyncedAt || Date.now();
    const id = rec.id || `ext_${rec.provider}_${now}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare(`
      INSERT INTO external_sync_records (id, provider, account_email, external_id, local_table, local_id, course_id, kind, checksum, metadata_json, last_synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider, account_email, external_id) DO UPDATE SET
        local_table=excluded.local_table,
        local_id=excluded.local_id,
        course_id=excluded.course_id,
        kind=excluded.kind,
        checksum=excluded.checksum,
        metadata_json=excluded.metadata_json,
        last_synced_at=excluded.last_synced_at
    `).run(
      id,
      rec.provider,
      rec.accountEmail,
      rec.externalId,
      rec.localTable,
      rec.localId,
      rec.courseId || null,
      rec.kind || "item",
      rec.checksum || null,
      JSON.stringify(rec.metadata || {}),
      now
    );
    return this.findExternalSyncRecord(rec.provider, rec.accountEmail, rec.externalId);
  }

  public recordExecutionLog(op: { operation: string; status: string; durationMs: number; details: any }): void {
    if (!this.db) return;
    const id = `exec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare(`
      INSERT INTO execution_logs (id, operation, status, duration_ms, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, op.operation, op.status, op.durationMs, JSON.stringify(op.details || {}), Date.now());
  }

  public getExecutionLogs(limit = 30): any[] {
    if (!this.db) return [];
    const rows = this.db.prepare("SELECT * FROM execution_logs ORDER BY created_at DESC LIMIT ?").all(limit) as any[];
    return rows.map((r) => ({
      id: r.id,
      operation: r.operation,
      status: r.status,
      durationMs: r.duration_ms,
      details: JSON.parse(r.details_json || "{}"),
      createdAt: r.created_at,
    }));
  }

  // --- Stage 5: Canvas Relationships, Workspace Templates, Canvas AI Operations ---

  public getCanvasRelationships(boardId?: string): any[] {
    if (!this.db) return [];
    const sql = boardId
      ? "SELECT * FROM canvas_relationships WHERE board_id = ? ORDER BY updated_at DESC"
      : "SELECT * FROM canvas_relationships ORDER BY updated_at DESC";
    const stmt = this.db.prepare(sql);
    const rows = (boardId ? stmt.all(boardId) : stmt.all()) as any[];
    return rows.map((r) => ({
      id: r.id,
      boardId: r.board_id,
      fromId: r.from_id,
      toId: r.to_id,
      type: r.relation_type,
      label: r.label || undefined,
      strength: Number(r.strength ?? 0.7),
      evidence: r.evidence || undefined,
      sourceDocumentIds: JSON.parse(r.source_document_ids_json || "[]"),
      status: r.status || "approved",
      createdBy: r.created_by || "user",
      connectorId: r.connector_id || undefined,
      sourcePort: r.source_port || undefined,
      destinationPort: r.destination_port || undefined,
      sourcePortType: r.source_port_type || undefined,
      destinationPortType: r.destination_port_type || undefined,
      connectionStatus: r.connection_status || "idle",
      ownerInstitutionId: r.owner_institution_id || undefined,
      ownerActorId: r.owner_actor_id || undefined,
      ownerStudentId: r.owner_student_id || undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertCanvasRelationship(rel: any): void {
    if (!this.db) return;
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO canvas_relationships (
        id, board_id, from_id, to_id, relation_type, label, strength, evidence,
        source_document_ids_json, status, created_by, connector_id, source_port, destination_port, source_port_type, destination_port_type, connection_status, owner_institution_id, owner_actor_id, owner_student_id, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        board_id=excluded.board_id,
        from_id=excluded.from_id,
        to_id=excluded.to_id,
        relation_type=excluded.relation_type,
        label=excluded.label,
        strength=excluded.strength,
        evidence=excluded.evidence,
        source_document_ids_json=excluded.source_document_ids_json,
        status=excluded.status,
        connector_id=excluded.connector_id,
        source_port=excluded.source_port,
        destination_port=excluded.destination_port,
        source_port_type=excluded.source_port_type,
        destination_port_type=excluded.destination_port_type,
        connection_status=excluded.connection_status,
        owner_institution_id=excluded.owner_institution_id,
        owner_actor_id=excluded.owner_actor_id,
        owner_student_id=excluded.owner_student_id,
        updated_at=excluded.updated_at
    `).run(
      rel.id,
      rel.boardId || "default",
      rel.fromId,
      rel.toId,
      rel.type || "related_to",
      rel.label || null,
      typeof rel.strength === "number" ? rel.strength : 0.7,
      rel.evidence || null,
      JSON.stringify(rel.sourceDocumentIds || []),
      rel.status || "approved",
      rel.createdBy || "user",
      rel.connectorId || null,
      rel.sourcePort || null,
      rel.destinationPort || null,
      rel.sourcePortType || null,
      rel.destinationPortType || null,
      rel.connectionStatus || "idle",
      rel.ownerInstitutionId || rel.institutionId || null,
      rel.ownerActorId || rel.actorId || null,
      rel.ownerStudentId || rel.studentId || null,
      rel.createdAt || now,
      rel.updatedAt || now
    );
  }

  public deleteCanvasRelationship(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM canvas_relationships WHERE id = ?").run(id);
    return true;
  }

  public getWorkspaceTemplates(includeArchived = false): any[] {
    if (!this.db) return [];
    const sql = includeArchived
      ? "SELECT * FROM workspace_templates ORDER BY updated_at DESC"
      : "SELECT * FROM workspace_templates WHERE archived = 0 ORDER BY updated_at DESC";
    const rows = this.db.prepare(sql).all() as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || "",
      category: r.category || "general",
      templateType: r.template_type,
      layoutType: r.layout_type || "study_board",
      schema: JSON.parse(r.schema_json || "{}"),
      courseId: r.course_id || undefined,
      archived: Boolean(r.archived),
      source: r.source || "user",
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public upsertWorkspaceTemplate(tpl: any): void {
    if (!this.db) return;
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO workspace_templates (
        id, name, description, category, template_type, layout_type,
        schema_json, course_id, archived, source, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name,
        description=excluded.description,
        category=excluded.category,
        template_type=excluded.template_type,
        layout_type=excluded.layout_type,
        schema_json=excluded.schema_json,
        course_id=excluded.course_id,
        archived=excluded.archived,
        source=excluded.source,
        updated_at=excluded.updated_at
    `).run(
      tpl.id,
      tpl.name,
      tpl.description || "",
      tpl.category || "general",
      tpl.templateType || "custom",
      tpl.layoutType || "study_board",
      JSON.stringify(tpl.schema || {}),
      tpl.courseId || null,
      tpl.archived ? 1 : 0,
      tpl.source || "user",
      tpl.createdAt || now,
      tpl.updatedAt || now
    );
  }

  public deleteWorkspaceTemplate(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM workspace_templates WHERE id = ?").run(id);
    return true;
  }

  public recordCanvasAIOperation(op: {
    id?: string;
    boardId: string;
    toolName: string;
    status: string;
    affectedIds?: string[];
    durationMs?: number;
    details?: any;
  }): void {
    if (!this.db) return;
    const id = op.id || `cai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.db.prepare(`
      INSERT INTO canvas_ai_operations (id, board_id, tool_name, status, affected_ids_json, duration_ms, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      op.boardId || "default",
      op.toolName,
      op.status || "executed",
      JSON.stringify(op.affectedIds || []),
      op.durationMs || 0,
      JSON.stringify(op.details || {}),
      Date.now()
    );
  }

  public getCanvasAIOperations(boardId?: string, limit = 50): any[] {
    if (!this.db) return [];
    const sql = boardId
      ? "SELECT * FROM canvas_ai_operations WHERE board_id = ? ORDER BY created_at DESC LIMIT ?"
      : "SELECT * FROM canvas_ai_operations ORDER BY created_at DESC LIMIT ?";
    const stmt = this.db.prepare(sql);
    const rows = (boardId ? stmt.all(boardId, limit) : stmt.all(limit)) as any[];
    return rows.map((r) => ({
      id: r.id,
      boardId: r.board_id,
      toolName: r.tool_name,
      status: r.status,
      affectedIds: JSON.parse(r.affected_ids_json || "[]"),
      durationMs: r.duration_ms,
      details: JSON.parse(r.details_json || "{}"),
      createdAt: r.created_at,
    }));
  }

  // --- Simulation Collections & Interactive Academic Updates ---

  public getSimulationCollection<T = any>(collection: string, courseId?: string): T[] {
    if (!this.db) return [];
    const clauses: string[] = ["collection = ?"];
    const params: any[] = [collection];
    const dc = this.demoClause();
    if (dc) clauses.push(dc);
    if (courseId) {
      clauses.push("course_id = ?");
      params.push(courseId);
    }
    const sql = `SELECT data_json FROM simulation_records WHERE ${clauses.join(" AND ")}`;
    const rows = this.db.prepare(sql).all(...params) as any[];
    return rows.map((r) => JSON.parse(r.data_json));
  }

  public upsertSimulationRecord(collection: string, id: string, data: any, courseId?: string | null, isDemo = false): void {
    if (!this.db) return;
    this.db.prepare(`
      INSERT INTO simulation_records (collection, id, course_id, data_json, is_demo)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(collection, id) DO UPDATE SET
        course_id=excluded.course_id,
        data_json=excluded.data_json
    `).run(collection, id, courseId || null, JSON.stringify(data), isDemo ? 1 : 0);
  }

  public updateFeedPost(id: string, mutator: (post: any) => any): any | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM simulation_records WHERE collection = 'feed_posts' AND id = ?").get(String(id)) as any;
    if (!row) return null;
    const updated = mutator(JSON.parse(row.data_json));
    this.db.prepare("UPDATE simulation_records SET data_json = ? WHERE collection = 'feed_posts' AND id = ?").run(JSON.stringify(updated), String(id));
    return updated;
  }

  public markNotificationRead(id: string): any | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM simulation_records WHERE collection = 'notifications' AND id = ?").get(String(id)) as any;
    if (!row) return null;
    const updated = { ...JSON.parse(row.data_json), read: true };
    this.db.prepare("UPDATE simulation_records SET data_json = ? WHERE collection = 'notifications' AND id = ?").run(JSON.stringify(updated), String(id));
    return updated;
  }

  public getSimulationSummary() {
    const enabled = this.isDemoSemesterEnabled();
    const simCount = (collection: string) => {
      if (!this.db) return 0;
      const dc = this.demoClause();
      const sql = dc
        ? `SELECT COUNT(*) as c FROM simulation_records WHERE collection = ? AND ${dc}`
        : "SELECT COUNT(*) as c FROM simulation_records WHERE collection = ?";
      return (this.db.prepare(sql).get(collection) as any)?.c || 0;
    };
    const tblCount = (table: string) => {
      if (!this.db) return 0;
      const dc = this.demoClause();
      const sql = dc ? `SELECT COUNT(*) as c FROM ${table} WHERE ${dc}` : `SELECT COUNT(*) as c FROM ${table}`;
      return (this.db.prepare(sql).get() as any)?.c || 0;
    };
    const choiceBoards = this.getChoiceBoards();
    const choiceActivities = choiceBoards.reduce((sum, b) => sum + (Array.isArray(b.grid) ? b.grid.length : 0), 0);
    const presentations = this.getPresentations();
    const essaySlides = presentations.reduce((sum, p) => sum + (Array.isArray(p.slides) ? p.slides.length : 0), 0);
    return {
      demoSemesterEnabled: enabled,
      semester: "Fall 2026",
      institution: "Solaris University of Technology",
      studentId: "ST-2026-0042",
      counts: {
        students: simCount("profile"),
        courses: tblCount("courses"),
        teachers: simCount("teachers"),
        classmates: simCount("classmates"),
        assignments: tblCount("assignments"),
        tasks: tblCount("tasks"),
        exams: simCount("exams"),
        gradeRecords: simCount("grades"),
        flashcards: tblCount("flashcards"),
        studyGuides: tblCount("study_guides"),
        documents: tblCount("documents"),
        notes: tblCount("notes"),
        researchSources: simCount("research_sources"),
        feedPosts: simCount("feed_posts"),
        announcements: simCount("announcements"),
        calendarEvents: simCount("calendar_events"),
        studySessions: tblCount("study_sessions"),
        notifications: simCount("notifications"),
        teacherFeedback: simCount("teacher_feedback"),
        researchProjects: simCount("research_projects"),
        choiceActivities,
        essaySlides,
        plannerWeeks: simCount("planner_weeks"),
      },
    };
  }

  // --- Diagnostics & Storage Stats ---

  public getStats(): {
    courses: number;
    assignments: number;
    tasks: number;
    notes: number;
    documents: number;
    chunks: number;
    memories: number;
    flashcards: number;
    canvasRelationships: number;
    workspaceTemplates: number;
    canvasAiOperations: number;
    dbSizeEstimateBytes: number;
  } {
    if (!this.db) {
      return {
        courses: 0,
        assignments: 0,
        tasks: 0,
        notes: 0,
        documents: 0,
        chunks: 0,
        memories: 0,
        flashcards: 0,
        canvasRelationships: 0,
        workspaceTemplates: 0,
        canvasAiOperations: 0,
        dbSizeEstimateBytes: 0,
      };
    }
    const dc = this.demoClause();
    const count = (table: string, filterDemo = false) => {
      try {
        const sql = filterDemo && dc ? `SELECT COUNT(*) as c FROM ${table} WHERE ${dc}` : `SELECT COUNT(*) as c FROM ${table}`;
        const row = this.db!.prepare(sql).get() as any;
        return row?.c || 0;
      } catch {
        return 0;
      }
    };

    let size = 0;
    try {
      const stat = fs.statSync(this.dbPath);
      size = stat.size;
    } catch {}

    return {
      courses: count("courses", true),
      assignments: count("assignments", true),
      tasks: count("tasks", true),
      notes: count("notes", true),
      documents: count("documents", true),
      chunks: count("document_chunks"),
      memories: count("memories"),
      flashcards: count("flashcards", true),
      canvasRelationships: count("canvas_relationships"),
      workspaceTemplates: count("workspace_templates"),
      canvasAiOperations: count("canvas_ai_operations"),
      dbSizeEstimateBytes: size,
    };
  }

  // --- YouTube Learning Studio Playlists, Bookmarks & Policy-Compliant Cache ---

  private mapYouTubePlaylistRow(r: any): YouTubePlaylistRecord {
    return {
      id: r.id,
      title: r.title,
      description: r.description || "",
      courseId: r.course_id || null,
      topic: r.topic || "",
      objectives: r.objectives || "",
      difficulty: (r.difficulty as YouTubePlaylistRecord["difficulty"]) || "intermediate",
      language: r.language || "en",
      studyTimeMinutes: Number(r.study_time_minutes) || 60,
      examPrep: Boolean(r.exam_prep),
      outline: (() => {
        try {
          return JSON.parse(r.outline_json || "[]");
        } catch {
          return [];
        }
      })(),
      sourceType: (r.source_type as YouTubePlaylistRecord["sourceType"]) || "custom",
      youtubePlaylistId: r.youtube_playlist_id || null,
      youtubePlaylistUrl: r.youtube_playlist_url || null,
      sourceDocIds: (() => {
        try {
          return JSON.parse(r.source_doc_ids_json || "[]");
        } catch {
          return [];
        }
      })(),
      sourceAssignmentIds: (() => {
        try {
          return JSON.parse(r.source_assignment_ids_json || "[]");
        } catch {
          return [];
        }
      })(),
      activeVideoId: r.active_video_id || null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private mapYouTubeItemRow(r: any): YouTubePlaylistItemRecord {
    return {
      id: r.id,
      playlistId: r.playlist_id,
      videoId: r.video_id,
      title: r.title,
      channelTitle: r.channel_title || "",
      thumbnailUrl: r.thumbnail_url || "",
      durationSeconds: Number(r.duration_seconds) || 0,
      durationIso: r.duration_iso || "",
      publishedAt: r.published_at || undefined,
      description: r.description || "",
      embeddable: Boolean(r.embeddable),
      position: Number(r.position) || 0,
      completed: Boolean(r.completed),
      lastPositionSeconds: Number(r.last_position_seconds) || 0,
      studyNotes: r.study_notes || "",
      sectionLabel: r.section_label || undefined,
      feedback:
        r.feedback === "helpful" || r.feedback === "too_easy" || r.feedback === "too_hard"
          ? r.feedback
          : null,
      feedbackNote: r.feedback_note || undefined,
      watchSeconds: Number(r.watch_seconds) || 0,
      addedAt: r.added_at,
      updatedAt: r.updated_at,
    };
  }

  private mapYouTubeBookmarkRow(r: any): YouTubeVideoBookmarkRecord {
    return {
      id: r.id,
      playlistId: r.playlist_id,
      videoId: r.video_id,
      timestampSeconds: Number(r.timestamp_seconds) || 0,
      label: r.label,
      note: r.note || "",
      createdAt: r.created_at,
    };
  }

  public getYouTubePlaylists(courseId?: string): YouTubePlaylistRecord[] {
    if (!this.db) return [];
    const rows = courseId
      ? (this.db
          .prepare("SELECT * FROM youtube_playlists WHERE course_id = ? ORDER BY updated_at DESC")
          .all(courseId) as any[])
      : (this.db
          .prepare("SELECT * FROM youtube_playlists ORDER BY updated_at DESC")
          .all() as any[]);
    return rows.map((r) => {
      const playlist = this.mapYouTubePlaylistRow(r);
      playlist.items = this.getYouTubePlaylistItems(playlist.id);
      playlist.bookmarks = this.getYouTubeBookmarks(playlist.id);
      return playlist;
    });
  }

  public getYouTubePlaylist(id: string): YouTubePlaylistRecord | null {
    if (!this.db) return null;
    const row = this.db.prepare("SELECT * FROM youtube_playlists WHERE id = ?").get(id) as any;
    if (!row) return null;
    const playlist = this.mapYouTubePlaylistRow(row);
    playlist.items = this.getYouTubePlaylistItems(playlist.id);
    playlist.bookmarks = this.getYouTubeBookmarks(playlist.id);
    return playlist;
  }

  public getYouTubePlaylistItems(playlistId: string): YouTubePlaylistItemRecord[] {
    if (!this.db) return [];
    const rows = this.db
      .prepare("SELECT * FROM youtube_playlist_items WHERE playlist_id = ? ORDER BY position ASC, added_at ASC")
      .all(playlistId) as any[];
    return rows.map((r) => this.mapYouTubeItemRow(r));
  }

  public upsertYouTubePlaylist(playlist: YouTubePlaylistRecord): YouTubePlaylistRecord {
    if (!this.db) return playlist;
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO youtube_playlists (
        id, title, description, course_id, topic, objectives, difficulty, language,
        study_time_minutes, exam_prep, outline_json, source_type,
        youtube_playlist_id, youtube_playlist_url, source_doc_ids_json,
        source_assignment_ids_json, active_video_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title,
        description=excluded.description,
        course_id=excluded.course_id,
        topic=excluded.topic,
        objectives=excluded.objectives,
        difficulty=excluded.difficulty,
        language=excluded.language,
        study_time_minutes=excluded.study_time_minutes,
        exam_prep=excluded.exam_prep,
        outline_json=excluded.outline_json,
        source_type=excluded.source_type,
        youtube_playlist_id=excluded.youtube_playlist_id,
        youtube_playlist_url=excluded.youtube_playlist_url,
        source_doc_ids_json=excluded.source_doc_ids_json,
        source_assignment_ids_json=excluded.source_assignment_ids_json,
        active_video_id=excluded.active_video_id,
        updated_at=excluded.updated_at
    `).run(
      playlist.id,
      playlist.title,
      playlist.description || "",
      playlist.courseId || null,
      playlist.topic || "",
      playlist.objectives || "",
      playlist.difficulty || "intermediate",
      playlist.language || "en",
      playlist.studyTimeMinutes || 60,
      playlist.examPrep ? 1 : 0,
      JSON.stringify(playlist.outline || []),
      playlist.sourceType || "custom",
      playlist.youtubePlaylistId || null,
      playlist.youtubePlaylistUrl || null,
      JSON.stringify(playlist.sourceDocIds || []),
      JSON.stringify(playlist.sourceAssignmentIds || []),
      playlist.activeVideoId || null,
      playlist.createdAt || now,
      playlist.updatedAt || now
    );

    if (Array.isArray(playlist.items)) {
      this.db.prepare("DELETE FROM youtube_playlist_items WHERE playlist_id = ?").run(playlist.id);
      playlist.items.forEach((item, index) => {
        this.upsertYouTubePlaylistItem({
          ...item,
          playlistId: playlist.id,
          position: index,
        });
      });
    }

    return this.getYouTubePlaylist(playlist.id) || playlist;
  }

  public deleteYouTubePlaylist(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM youtube_playlists WHERE id = ?").run(id);
    return true;
  }

  public upsertYouTubePlaylistItem(item: YouTubePlaylistItemRecord): YouTubePlaylistItemRecord {
    if (!this.db) return item;
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO youtube_playlist_items (
        id, playlist_id, video_id, title, channel_title, thumbnail_url,
        duration_seconds, duration_iso, published_at, description, embeddable,
        position, completed, last_position_seconds, study_notes, section_label,
        feedback, feedback_note, watch_seconds,
        added_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title,
        channel_title=excluded.channel_title,
        thumbnail_url=excluded.thumbnail_url,
        duration_seconds=excluded.duration_seconds,
        duration_iso=excluded.duration_iso,
        published_at=excluded.published_at,
        description=excluded.description,
        embeddable=excluded.embeddable,
        position=excluded.position,
        completed=excluded.completed,
        last_position_seconds=excluded.last_position_seconds,
        study_notes=excluded.study_notes,
        section_label=excluded.section_label,
        feedback=COALESCE(excluded.feedback, youtube_playlist_items.feedback),
        feedback_note=COALESCE(excluded.feedback_note, youtube_playlist_items.feedback_note),
        watch_seconds=MAX(youtube_playlist_items.watch_seconds, excluded.watch_seconds),
        updated_at=excluded.updated_at
    `).run(
      item.id,
      item.playlistId,
      item.videoId,
      item.title,
      item.channelTitle || "",
      item.thumbnailUrl || "",
      Math.max(0, Math.round(item.durationSeconds || 0)),
      item.durationIso || "",
      item.publishedAt || null,
      item.description || "",
      item.embeddable ? 1 : 0,
      Math.max(0, Math.round(item.position || 0)),
      item.completed ? 1 : 0,
      Math.max(0, Math.round(item.lastPositionSeconds || 0)),
      item.studyNotes || "",
      item.sectionLabel || null,
      item.feedback || null,
      item.feedbackNote || null,
      Math.max(0, Math.round(item.watchSeconds || 0)),
      item.addedAt || now,
      item.updatedAt || now
    );
    this.db.prepare("UPDATE youtube_playlists SET updated_at = ? WHERE id = ?").run(now, item.playlistId);
    return item;
  }

  public hasYouTubeVideoInPlaylist(playlistId: string, videoId: string): boolean {
    if (!this.db) return false;
    const row = this.db
      .prepare("SELECT 1 FROM youtube_playlist_items WHERE playlist_id = ? AND video_id = ? LIMIT 1")
      .get(playlistId, videoId) as any;
    return Boolean(row);
  }

  public removeYouTubePlaylistItem(playlistId: string, itemId: string): YouTubePlaylistRecord | null {
    if (!this.db) return null;
    this.db
      .prepare("DELETE FROM youtube_playlist_items WHERE playlist_id = ? AND id = ?")
      .run(playlistId, itemId);
    const remaining = this.getYouTubePlaylistItems(playlistId);
    const updatePos = this.db.prepare(
      "UPDATE youtube_playlist_items SET position = ?, updated_at = ? WHERE id = ? AND playlist_id = ?"
    );
    const now = Date.now();
    remaining.forEach((it, idx) => {
      updatePos.run(idx, now, it.id, playlistId);
    });
    this.db.prepare("UPDATE youtube_playlists SET updated_at = ? WHERE id = ?").run(now, playlistId);
    return this.getYouTubePlaylist(playlistId);
  }

  public reorderYouTubePlaylistItems(playlistId: string, orderedItemIds: string[]): YouTubePlaylistRecord | null {
    if (!this.db) return null;
    const current = this.getYouTubePlaylistItems(playlistId);
    const byId = new Map(current.map((it) => [it.id, it]));
    const nextOrder: YouTubePlaylistItemRecord[] = [];
    for (const id of orderedItemIds) {
      const found = byId.get(id);
      if (found) {
        nextOrder.push(found);
        byId.delete(id);
      }
    }
    byId.forEach((rest) => nextOrder.push(rest));
    const now = Date.now();
    const stmt = this.db.prepare(
      "UPDATE youtube_playlist_items SET position = ?, updated_at = ? WHERE id = ? AND playlist_id = ?"
    );
    nextOrder.forEach((it, idx) => {
      stmt.run(idx, now, it.id, playlistId);
    });
    this.db.prepare("UPDATE youtube_playlists SET updated_at = ? WHERE id = ?").run(now, playlistId);
    return this.getYouTubePlaylist(playlistId);
  }

  public updateYouTubeItemProgress(
    playlistId: string,
    itemId: string,
    patch: {
      completed?: boolean;
      lastPositionSeconds?: number;
      studyNotes?: string;
      setActiveVideo?: boolean;
      feedback?: "helpful" | "too_easy" | "too_hard" | null;
      feedbackNote?: string;
      watchSeconds?: number;
    }
  ): YouTubePlaylistRecord | null {
    if (!this.db) return null;
    const row = this.db
      .prepare("SELECT * FROM youtube_playlist_items WHERE playlist_id = ? AND id = ?")
      .get(playlistId, itemId) as any;
    if (!row) return null;
    const now = Date.now();
    const nextCompleted = patch.completed !== undefined ? (patch.completed ? 1 : 0) : row.completed;
    const nextPosSec =
      typeof patch.lastPositionSeconds === "number" && Number.isFinite(patch.lastPositionSeconds)
        ? Math.max(0, Math.round(patch.lastPositionSeconds))
        : row.last_position_seconds;
    const nextNotes = patch.studyNotes !== undefined ? String(patch.studyNotes) : row.study_notes;
    const nextFeedback = patch.feedback !== undefined ? patch.feedback : row.feedback;
    const nextFeedbackNote =
      patch.feedbackNote !== undefined ? String(patch.feedbackNote) : row.feedback_note;
    const nextWatchSeconds =
      typeof patch.watchSeconds === "number" && Number.isFinite(patch.watchSeconds)
        ? Math.max(Number(row.watch_seconds) || 0, Math.round(patch.watchSeconds))
        : Number(row.watch_seconds) || 0;

    this.db
      .prepare(
        "UPDATE youtube_playlist_items SET completed = ?, last_position_seconds = ?, study_notes = ?, feedback = ?, feedback_note = ?, watch_seconds = ?, updated_at = ? WHERE id = ? AND playlist_id = ?"
      )
      .run(
        nextCompleted,
        nextPosSec,
        nextNotes,
        nextFeedback,
        nextFeedbackNote,
        nextWatchSeconds,
        now,
        itemId,
        playlistId
      );

    if (patch.setActiveVideo) {
      this.db
        .prepare("UPDATE youtube_playlists SET active_video_id = ?, updated_at = ? WHERE id = ?")
        .run(row.video_id, now, playlistId);
    } else {
      this.db.prepare("UPDATE youtube_playlists SET updated_at = ? WHERE id = ?").run(now, playlistId);
    }

    return this.getYouTubePlaylist(playlistId);
  }

  public getYouTubeBookmarks(playlistId: string, videoId?: string): YouTubeVideoBookmarkRecord[] {
    if (!this.db) return [];
    const rows = videoId
      ? (this.db
          .prepare(
            "SELECT * FROM youtube_video_bookmarks WHERE playlist_id = ? AND video_id = ? ORDER BY timestamp_seconds ASC, created_at ASC"
          )
          .all(playlistId, videoId) as any[])
      : (this.db
          .prepare(
            "SELECT * FROM youtube_video_bookmarks WHERE playlist_id = ? ORDER BY timestamp_seconds ASC, created_at ASC"
          )
          .all(playlistId) as any[]);
    return rows.map((r) => this.mapYouTubeBookmarkRow(r));
  }

  public addYouTubeBookmark(bookmark: YouTubeVideoBookmarkRecord): YouTubeVideoBookmarkRecord {
    if (!this.db) return bookmark;
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO youtube_video_bookmarks (id, playlist_id, video_id, timestamp_seconds, label, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           timestamp_seconds=excluded.timestamp_seconds,
           label=excluded.label,
           note=excluded.note`
      )
      .run(
        bookmark.id,
        bookmark.playlistId,
        bookmark.videoId,
        Math.max(0, Math.round(bookmark.timestampSeconds || 0)),
        bookmark.label,
        bookmark.note || "",
        bookmark.createdAt || now
      );
    this.db.prepare("UPDATE youtube_playlists SET updated_at = ? WHERE id = ?").run(now, bookmark.playlistId);
    return bookmark;
  }

  public deleteYouTubeBookmark(id: string): boolean {
    if (!this.db) return false;
    this.db.prepare("DELETE FROM youtube_video_bookmarks WHERE id = ?").run(id);
    return true;
  }

  public getYouTubeCache<T = any>(cacheKey: string): T | null {
    if (!this.db) return null;
    const now = Date.now();
    const row = this.db
      .prepare("SELECT payload_json, expires_at FROM youtube_api_cache WHERE cache_key = ?")
      .get(cacheKey) as any;
    if (!row) return null;
    if (row.expires_at <= now) {
      this.db.prepare("DELETE FROM youtube_api_cache WHERE cache_key = ?").run(cacheKey);
      return null;
    }
    try {
      return JSON.parse(row.payload_json) as T;
    } catch {
      return null;
    }
  }

  public setYouTubeCache(cacheKey: string, endpoint: string, payload: any, ttlMs: number): void {
    if (!this.db) return;
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO youtube_api_cache (cache_key, endpoint, payload_json, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(cache_key) DO UPDATE SET
           endpoint=excluded.endpoint,
           payload_json=excluded.payload_json,
           expires_at=excluded.expires_at,
           created_at=excluded.created_at`
      )
      .run(cacheKey, endpoint, JSON.stringify(payload), now + ttlMs, now);
  }

  public pruneExpiredYouTubeCache(): void {
    if (!this.db) return;
    this.db.prepare("DELETE FROM youtube_api_cache WHERE expires_at <= ?").run(Date.now());
  }
}

export const sharedDatabase = new SharedDatabase();
