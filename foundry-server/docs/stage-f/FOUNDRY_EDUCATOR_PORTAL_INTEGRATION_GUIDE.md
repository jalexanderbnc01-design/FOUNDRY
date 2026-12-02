# FOUNDRY EDUCATOR PORTAL INTEGRATION GUIDE
## Target Application: `foundry-educator-portal`

### 1. Scope & Primary Architectural Boundaries

The **Foundry Educator Portal** is the dedicated web and desktop interface for faculty members, instructors, teaching assistants, and academic advisors.

It enables educators to manage their assigned classroom sections, distribute learning materials, record authoritative attendance, evaluate submissions using multi-criteria rubrics, enter grades, and provide qualitative feedback.

---

### 2. Section-Level Authorization Enforcement

In the Foundry Education Server, holding the `educator` role is **necessary but not sufficient** to access or modify classroom data. 

The server strictly verifies that the authenticated educator is explicitly assigned to the specific class section:
```typescript
const isAssigned = await sectionService.isEducatorAssigned(orgId, sectionId, educatorId);
if (!isAssigned) {
  return res.status(403).json({
    error: 'forbidden',
    message: 'Educator is not assigned to this class section.'
  });
}
```

This authorization rule is enforced across all classroom operations:
- Viewing section rosters and student contact information.
- Creating or editing assignments.
- Inspecting student submissions and downloading attached work.
- Authoring qualitative feedback or audio feedback notes.
- Creating or scoring rubric evaluations.
- Viewing or modifying section gradebook entries and category weights.
- Creating section-specific announcements and discussions.

---

### 3. Educator Surfaces & API Endpoints

| Classroom Surface | Primary API Endpoints | Core Operations |
| :--- | :--- | :--- |
| **Assigned Sections** | `GET /api/v1/sections` | Filtered list of sections taught by current educator. |
| **Section Roster** | `GET /api/v1/sections/:id/roster` | List enrolled students, photos, contact emails, status. |
| **Coursework & Tasks** | `GET, POST, PUT /api/v1/assignments` | Create assignments, instructions, learning objectives, due dates. |
| **Submissions Review** | `GET, POST /api/v1/submissions` | Retrieve student turns, download files, verify timestamps. |
| **Authoritative Gradebook** | `GET, POST /api/v1/sections/:id/gradebook` | View master grade grid, enter scores, configure category weights. |
| **Rubric Scoring** | `GET, POST /api/v1/rubrics`<br>`POST /api/v1/rubrics/evaluations` | Define criteria, evaluate student work against levels. |
| **Qualitative Feedback** | `GET, POST /api/v1/feedback` | Author formative feedback, toggle draft/published status. |
| **Attendance Tracking** | `GET, POST /api/v1/attendance` | Record daily attendance (present, absent, late, excused). |
| **Learning Materials** | `GET, POST, DELETE /api/v1/materials` | Upload syllabi, slides, exercises, readings. |
| **Class Announcements** | `GET, POST /api/v1/announcements` | Publish section alerts, priority pins, deadline reminders. |
| **Classroom Discussions** | `GET, POST /api/v1/discussions` | Create discussion topics, moderate student responses. |
| **Office Hours / Support** | `GET, POST /api/v1/appointments` | Post advisory availability, approve student appointments. |

---

### 4. Integration Blueprint with `@foundry/education-sdk`

```typescript
import { FoundryClient, ForbiddenError } from '@foundry/education-sdk';

const client = new FoundryClient({
  baseUrl: process.env.VITE_FOUNDRY_SERVER_URL || 'https://education.foundry.local'
});

// Educator Authentication
export async function authenticateEducator(email: string, pass: string) {
  const session = await client.auth.login({ email, password: pass });
  if (session.user.role !== 'educator' && session.user.role !== 'admin') {
    await client.auth.logout();
    throw new Error('Access denied: User is not an authorized educator.');
  }
  return session.user;
}

// Record Daily Attendance for a Class Meeting
export async function submitDailyAttendance(sectionId: string, records: Array<{ studentId: string; status: 'present' | 'absent' | 'late' | 'excused'; notes?: string }>) {
  return await client.collaboration.recordAttendanceBatch({
    sectionId,
    meetingDate: new Date().toISOString().split('T')[0],
    records
  });
}

// Upload Learning Material with Automatic File Validation
export async function uploadCourseSyllabus(sectionId: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('title', 'Course Syllabus');
  formData.append('sectionId', sectionId);
  formData.append('category', 'syllabus');

  // The server performs magic byte inspection and extension validation
  return await client.collaboration.uploadMaterial(formData);
}
```

---

### 5. Recommended Frontend View Hierarchy

1. `/login`: Educator sign-in with email and password.
2. `/sections`: Active teaching load and assigned class sections.
3. `/sections/:id`: Section dashboard showing upcoming deadlines, enrollment count, and attendance summary.
4. `/sections/:id/roster`: Enrolled student list with academic standing indicators.
5. `/sections/:id/coursework`: Assignment creator, draft manager, and submissions queue.
6. `/sections/:id/submissions/:subId`: Split-screen grading view (document preview + rubric scoring panel + feedback authoring).
7. `/sections/:id/gradebook`: Matrix view with automatic weighted aggregation and override controls.
8. `/sections/:id/attendance`: Daily roster attendance sheet with one-click "Mark All Present" shortcut.
9. `/sections/:id/materials`: Drag-and-drop course repository with upload status and validation feedback.
10. `/office-hours`: Advisory availability calendar and scheduled student appointments.
