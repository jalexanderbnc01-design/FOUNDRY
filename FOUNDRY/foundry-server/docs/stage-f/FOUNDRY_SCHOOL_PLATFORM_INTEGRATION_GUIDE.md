# FOUNDRY SCHOOL PLATFORM INTEGRATION GUIDE
## Target Application: `foundry-school-platform` (Foundry 1.1 Compatibility)

### 1. Scope & Primary Architectural Boundaries

The **Foundry School Platform** is the student-facing learning environment and desktop application. It integrates two primary functional workspaces:

1. **Education Studio**: The authoritative institutional space where students view official course schedules, enrolled sections, assignments, course materials, gradebook entries, qualitative feedback, attendance records, and announcements.
2. **Research Studio**: The student's private, creative, and exploratory sandbox for personal projects, experimental code, and independent notes.

---

### 2. Workspace Push Restriction & Authority Boundary

To prevent unauthorized tampering with institutional records, the Foundry Education Server enforces strict one-way authority over classroom data.

The server exposes `POST /api/v1/sync/workspace-push` as a deliberate, protected endpoint that returns **HTTP 403 Forbidden** for standard client synchronization attempts:

```json
{
  "error": "forbidden",
  "message": "Pushing local workspace changes to the authoritative server is restricted to authorized institution workflows."
}
```

#### Synchronization Principles for School Platform:
- **Server-Authoritative**: Assignments, due dates, course materials, attendance records, and official grades flow downstream from the server to the client.
- **Controlled Upstream Actions**: Students interact with institutional records exclusively through dedicated domain endpoints:
  - Submitting coursework: `POST /api/v1/submissions`
  - Taking assessments: `POST /api/v1/assessments/:id/attempts`
  - Contributing to class discussions: `POST /api/v1/discussions/:id/posts`
  - Direct messaging: `POST /api/v1/messages`
- **Local Research Studio Isolation**: Personal projects created within the Research Studio remain on the student's local machine or personal cloud storage; they are never synched directly into institutional course sections without explicit assignment submission.

---

### 3. Student Surfaces & API Endpoints

| Student Surface | Primary API Endpoints | Core Operations |
| :--- | :--- | :--- |
| **Student Profile** | `GET /api/v1/students/:id/profile` | View profile, student ID, program, academic standing. |
| **Enrolled Sections** | `GET /api/v1/students/:id/sections` | Active course schedule, room locations, instructor info. |
| **Assignments & Due Dates** | `GET /api/v1/students/:id/assignments` | View upcoming tasks, instructions, rubrics, point values. |
| **Submissions** | `GET, POST /api/v1/submissions` | Upload assignment solutions, attach project archives. |
| **Grades & Feedback** | `GET /api/v1/students/:id/grades` | View released assignment scores, rubric breakdowns, instructor feedback. |
| **Assessments & Quizzes** | `GET /api/v1/assessments/:id`<br>`POST /api/v1/assessments/:id/attempts` | Take online quizzes; correct answers concealed until release. |
| **Course Materials** | `GET /api/v1/materials?sectionId=...` | Download syllabi, slide decks, readings, exercise files. |
| **Attendance History** | `GET /api/v1/students/:id/attendance` | Review attendance records, absences, and excused statuses. |
| **Announcements** | `GET /api/v1/announcements` | Section and campus announcements. |
| **Calendar & Deadlines** | `GET /api/v1/calendar` | Unified view of course meetings, assignment deadlines, holidays. |
| **Incremental Sync** | `GET /api/v1/sync/pull`<br>`POST /api/v1/sync/cursors/ack` | Receive delta updates since last local cursor. |

---

### 4. Foundry 1.1 Backward Parity Endpoints

For backward compatibility with existing Foundry 1.1 client builds, the server maintains aliased endpoints and parameter support:

| Legacy Endpoint | Modern Endpoint Mapping | Compatibility Notes |
| :--- | :--- | :--- |
| `GET /handshake` | `GET /api/v1/system/handshake` | Returns full handshake payload with 1.1 compatibility flags. |
| `GET /api/v1/handshake` | `GET /api/v1/system/handshake` | Same payload as root handshake. |
| `GET /api/v1/students/:id/profile` | Direct Support | Matches legacy student profile response shape. |
| `GET /api/v1/students/:id/sections`| Direct Support | Returns active sections with educator names and room codes. |
| `GET /api/v1/students/:id/progress`| Direct Support | Returns aggregate GPA, credits earned, and completion %. |

---

### 5. Incremental Sync Integration Pattern

The desktop platform maintains an offline cache using SQLite or IndexedDB. On startup or network reconnection, it queries the sync endpoint:

```typescript
import { FoundryClient } from '@foundry/education-sdk';

const client = new FoundryClient({ baseUrl: 'https://education.foundry.local' });

export async function synchronizeStudentData(lastCursor: number) {
  // 1. Pull changes since local cursor
  const delta = await client.sync.pull({
    sinceCursor: lastCursor,
    limit: 100
  });

  // 2. Apply delta events to local database
  for (const event of delta.events) {
    if (event.action === 'revoke' && event.entityType === 'section_access') {
      // Student dropped section; purge section materials from local cache
      await localDb.purgeSection(event.entityId);
    } else {
      // Upsert updated entity (assignment, announcement, calendar event)
      await localDb.upsert(event.entityType, event.payload);
    }
  }

  // 3. Acknowledge new cursor position
  if (delta.nextCursor > lastCursor) {
    await client.sync.acknowledgeCursor({ cursor: delta.nextCursor });
  }

  return delta.nextCursor;
}
```
