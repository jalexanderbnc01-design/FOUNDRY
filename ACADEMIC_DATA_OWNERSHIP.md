# FOUNDRY SCHOOL PLATFORM — ACADEMIC DATA OWNERSHIP & BOUNDARY ARCHITECTURE

## 1. Principles of Data Ownership & Privacy

The Foundry School Platform establishes a clear, non-negotiable architectural separation between **Official Institution Records** and **Personal Workspace Data**.

Students own their intellectual property, private study artifacts, notes, and creative thought processes. Educational institutions maintain regulatory governance, auditing, and certification authority over official academic records, published grades, attendance, and accredited curriculum.

```text
======================================================================================
                              DATA OWNERSHIP BOUNDARY
======================================================================================

     OFFICIAL INSTITUTION DATA                       PERSONAL WORKSPACE DATA
   (Authoritative: Education Server)               (Authoritative: Local SQLite)
  ---------------------------------               -------------------------------
  • Student Enrollment & Program                   • Whiteboard Canvas Elements
  • Course Catalog & Class Sections               • Vector Shapes & Freehand Ink
  • Educator Profiles & Rosters                   • Personal Flashcards & Decks
  • Official Assignments & Rubrics                • Spaced Repetition Review Data
  • Formally Submitted Artifacts                  • Custom Study Guides & Outlines
  • Published Grades & Transcripts                • Private Notes & Rough Drafts
  • Attendance Records                            • AI Chat Conversations & Prompts
  • Academic Feedback & Notices                   • Episodic AI Memory Records
  • School Calendar & Announcements               • Personal Research Workspaces
  
  Read-only cached replica on client.             Read/Write local authority.
  Governed by FERPA / Institution Policy.         Never automatically published.
======================================================================================
```

---

## 2. Classification of Data Domains

### 2.1 Domain A: Official Institution Records (Authoritative: Education Server)
1. **Authority**: The Foundry Education Server is the sole authoritative source of truth.
2. **Client Storage**: Cached locally in SQLite (`origin: 'official'`) strictly for offline viewing and fast UI rendering.
3. **Immutability**: Student clients have zero write privileges over these records. Any modification attempt is rejected by the server and prohibited by client validation.
4. **Auditability**: Every read, export, or administrative update is recorded in the Education Server's FERPA-compliant audit log.
5. **Lifecycle**: Governed by the institution's official retention schedule.

### 2.2 Domain B: Personal Workspace Data (Authoritative: Local SQLite)
1. **Authority**: The student's local Foundry 1.1 instance (`SharedDatabase.ts` on device) is the sole authoritative authority.
2. **Privacy**: Personal records are stored locally on the user's computer. They are **never** automatically transmitted, synced, or exposed to educators, school administrators, or cloud telemetry.
3. **AI Confidentiality**:
   - Conversations with the local Ollama AI model remain 100% on the student's hardware.
   - AI memories (`AIMemoryRecord`), custom prompt instructions, and local RAG document embeddings are strictly private to the student's user account.
4. **Ownership**: All notes, canvas drawings, flashcards, study schedules, and research hypotheses remain the exclusive property of the student.

### 2.3 Domain C: Hybrid Boundary Artifacts (Submissions & Feedback)
Certain academic artifacts span both domains through explicit, deliberate user actions:

#### The Submission Boundary Workflow:
1. **Preparation (Domain B)**: A student prepares an assignment draft on the infinite whiteboard, in an interactive document card, or in a rich Markdown editor. This draft is stored in local SQLite and is completely private.
2. **Action (Explicit Boundary Crossing)**: The student opens the Assignment Submission dialog and explicitly clicks **"Submit Assignment"**.
3. **Snapshot & Seal**: The client packages the designated content/files, calculates a cryptographic SHA-256 digest, and transmits the payload to `POST /api/v1/assignments/{id}/submissions`.
4. **Receipt Generation (Domain A)**: The Education Server stores the submission, issues an immutable receipt with a timestamp and receipt hash, and logs the entry in the educator's grading queue.
5. **Local Retain**: The original working draft remains in the student's local SQLite database for future review or revision requests.

#### The Grade Publication Workflow:
1. **Educator Scoring (Domain A)**: An educator evaluates the submission in the separate Educator Portal. While scoring is in draft status, it is hidden from the student.
2. **Publication (Domain A)**: Once finalized and signed, the educator publishes the grade.
3. **Client Ingestion**: On the next sync cycle, Foundry 1.1 fetches `GET /api/v1/grades` and updates its local read-only cache. If educator feedback is attached, it is displayed in the course view.

---

## 3. Data Synchronization & Conflict Resolution Rules

| Record Type | Conflict Scenario | Authoritative Resolution |
|---|---|---|
| **Course Details** (Title, code, credits) | Local cache differs from server | Server record unconditionally overwrites local cache. |
| **Assignment Due Date** | Educator changes deadline | Server record updates local deadline indicator and notifications. |
| **Student Submissions** | Network failure during upload | Client stores queued submission locally; retries on reconnection; warns before deadline. |
| **Published Grade** | Score adjusted after regrading | Server grade overwrites previous score; audit trail noted in grade details. |
| **Personal Course Note** | Student adds notes to course | Stored in `notes` table with `courseId` reference; untouched by server sync. |
| **Personal Flashcard Deck** | Student creates deck from syllabus | Stored in `flashcard_decks`; zero transmission to Education Server. |

---

## 4. Encryption, Integrity & Compliance Guarantees

1. **Local Encryption at Rest**: Student database files in `data/foundry/` and `data/whiteboard/` are isolated to the operating system user profile.
2. **Transit Security**: Communication between Foundry 1.1 and the Education Server requires HTTPS/TLS 1.3 with valid certificate validation. Self-signed certificates are rejected in production.
3. **Cryptographic Non-Repudiation**:
   - Submission receipts include a SHA-256 payload digest signed by the Education Server's private key.
   - Prevents disputes regarding submission timing or altered file contents.
4. **Zero AI Snooping**: School administrators cannot query student local AI conversation histories or inspect unsubmitted drafts.
