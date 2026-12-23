# FOUNDRY Student Command Center — Secondary Review

Date: 2026-12-21
Scope: review only. No production files were changed, nothing was installed, nothing was implemented. Handshake Challenge #11 was not resumed.
Reference reviewed: `C:\Users\jaime hernandez\Downloads\command_center.html` (read as source; **not executed** in a browser for this review).

## 0. Evidence and limits

- Findings about FOUNDRY come from reading source with Grep/Read. The Codebase Memory MCP graph tools named in `.claude/CLAUDE.md` were not available in this session, so no graph queries were used.
- Route lists come from pattern searches of `server.ts`. "No route found" means no match for that method and path, not proof that none exists elsewhere.
- Line numbers were correct at the time of writing and will drift.
- Studio Sphere and FOUNDRY Notebook were only skimmed (file lists, bridge code, routes that touch them). Their rows in the matrix are lower confidence than the rest.
- Not verified: runtime behaviour of the HTML, runtime behaviour of any FOUNDRY route, whether any route enforces permissions (see 5.6).

## 1. Current HTML review

The file is a single page (Tailwind CDN, Font Awesome CDN, Inter from Google Fonts) with one JS state object saved to `localStorage` key `slate_education_studio_split_v1`. The same key, sample data and shell are copy-pasted into the six sibling pages (essay, teaching deck, study guide, flashcards, UDL, choice board). Only the module body differs.

| Area | What it does | Strengths | Problems found in the source |
|---|---|---|---|
| Course management | Table of code, name, instructor, term; add via modal; delete; name opens a detail drawer | Clear table; sensible columns hide on small widths | No edit. Deleting a course removes only the course (`deleteItem`), leaving its assignments, notes and tasks orphaned; they then show `—` as the course label. Course ids are `c1`, `c2` (not FOUNDRY ids like `CS-304`). |
| Assignments | Table with checkbox, title, course, due date; add and delete | Done state is visually clear (strikethrough) | `toggleDone` flips `done` but leaves `status` as `Pending`, so the two fields disagree. No edit, no sort, no overdue or "due soon" logic. A blank due date is stored as the string `—`. |
| Notes | Card grid, add and delete | Simple and readable | Plain text only, no edit, no tags, no search. |
| Tasks | Table with checkbox, course, priority; add and delete | Priority chip | Only `High` is styled. No due date, no link to an assignment. |
| Dashboard | Four KPI cards: courses, open assignments, notes, open tasks | Good at-a-glance density | "Courses" ignores the course filter while the other three respect it, so the numbers disagree under a filter. No trend, no "due this week". |
| Course filter | Global select in the header | Applies to assignments, notes, tasks, KPIs | Does not apply to the Courses tab or the saved library. Not linked to any shared "active course". |
| Saved library | Grid of artifacts saved from other pages | Useful idea: one place for outputs | Every artifact is labelled "N slides", including non-slide types. Delete only; no open or preview. Items arrive only when a sibling page writes to the same localStorage key. |
| Course drawer | Slide-over with linked assignments, notes, tasks and three quick links | Good progressive disclosure | Quick links call `switchModule()`, which navigates the browser to `essay_slides.html` etc. That cannot work inside FOUNDRY. The drawer does not get focus or Escape handling. |
| Persistence | Whole state serialized on every change; `storage` event refreshes other tabs | Zero setup | One shared key with shallow `Object.assign` merge, no versioning, no schema, last write wins. Quota errors only toast. |
| UI and usability | Dark graphite theme, indigo accent, `h-screen` shell with 64px header | Cohesive and calm | See section 3. |

Sample data in the HTML (ENV 204, EDU 310, CS 220, Dr. Maya Patel…) does not match FOUNDRY's seeded data (CS-304, MATH-240, PHYS-210…), so the two would show different "Fall 2026" worlds side by side.

**Already in FOUNDRY because of this session's earlier work:** this HTML is now a "Command Center" tab in the Student Command Center window (`src/services/educationController.ts`, line 14, inside the `commandFrame` document). It still uses its own `localStorage` and sample data. Because it is embedded with `srcdoc`, it should share the host page's storage origin with the other embedded pages, so they would all read and write the same key. This was not tested.

## 2. Comparison with existing FOUNDRY systems

### 2.1 What already exists (evidence)

**Academic record store — `SharedDatabase` (SQLite).** `src/server/database/SharedDatabase.ts` creates `courses`, `assignments`, `tasks`, `notes`, `documents`, `document_chunks`, `memories`, `flashcard_decks`, `flashcards`, `study_sessions`, `study_guides`, `presentations`, `lesson_plans`, `choice_boards`, `permissions`, `integration_accounts`, `synchronization_jobs` and more. The `courses`, `assignments`, `tasks` and `notes` tables already carry the HTML's fields plus more (assignment `weight`, `points`, `progress`, `featured`, `due_label`; note `tags_json`, `format`; task `assignment_id`, Google task id). Tasks and notes have no foreign key to courses, so deleting a course does not cascade to them (assignments do cascade).

**HTTP API (`server.ts`).**
- Courses: `GET /api/academic/courses`, `GET …/:id`, `POST`, `DELETE …/:id`. No `PATCH` found.
- Assignments: `GET`, `POST`, `PATCH /:id`. No `DELETE` found.
- Tasks: `GET`, `POST`, `PATCH /:id`, `DELETE /:id`.
- Notes: `GET`, `POST`, `DELETE /:id`. No `PATCH` found.
- Also present: `student-profile`, `grades`, `schedule`, `exams`, `calendar-events`, `planner-weeks`, `notifications`, `announcements`, `study-sessions`, `learning-activities`, `simulation/state|toggle|reset`, plus `/api/knowledge/documents*` and `/api/memory*`.
- Study outputs: `/api/academic/{presentations,study-guides,lesson-plans,choice-boards,flashcards/decks,flashcards}`.
- Slate-facing: `/api/education/{context,artifacts,slate-notes,slate-panel-data,slate-library/*,foundry-knowledge/*}`.

**Client layer.** `src/services/data/SharedDatabaseClient.ts` wraps these routes (courses, assignments, tasks, notes, documents, memory), keeps a cache and exposes `subscribe()`. Canvas cards already re-render from it.

**Canvas card.** `student-command-center` is registered in `src/services/canvas/ApplicationObjectManager.ts` (480×390). `ApplicationCardView.tsx` (case at ~line 544) shows up to 4 assignments (read-only), up to 3 tasks (click to toggle complete), and Slate timers and notes from `/api/education/slate-panel-data`. Its heading prints the raw course id ("CS-304 Assignments & Queue"). It has no add, delete, notes, courses, filter or library.

**Shared course context.** `SharedContextManager` holds `activeCourseId` and `activeAssignmentId`. `src/lib/foundryEducationRuntime.ts` syncs them with the Slate education context (`/api/education/context`, proxied to the Slate host) and emits `COURSE_CHANGED` on the event bus. FOUNDRY Class and FOUNDRY Notebook use the same bridge.

### 2.2 System-by-system

| System | Where | What it owns today | Overlap with the HTML | Gap |
|---|---|---|---|---|
| **My Courses** | Slate-hosted panel inside `educationController.ts` | Course tabs, per-course assignments and tasks. Line 14 calls `/api/academic/assignments` and `/api/academic/tasks`. I found no call to `/api/academic/courses` in that file. | Course list, assignments, tasks | Unclear where its course list comes from (not traced). |
| **Education Studio** | `ApplicationRegistry.ts`, `educationControllerAdapter.ts`, `AppMenuDrawer.tsx` | Window and app launching, navigation, sizes stored in `localStorage` (`education-*-size`) | Navigation between apps (the HTML's drawer quick links) | Needs the registry, not page URLs. |
| **FOUNDRY Class** | `E:\slate\FOUNDRY-CLASS` (Vite app, port 8080) | Classroom view: courses, chapters, lessons, assignments, resources, activities. `foundrySync.ts` reads FOUNDRY records through Slate's read-only proxy and keeps local courses and edits. It never writes academic records. | Course and assignment display | Keeps its own local courses (`origin: 'local'`), so a third course list exists. |
| **Studio Sphere** | `session-timer` card, `study_sessions` table and routes, Slate timers (`/api/education/timers`) | Focus timer and study log | None in the HTML | HTML has no study-time or progress. Low-confidence row (see section 0). |
| **Universal Design Studio** | `plannerFrame` in `educationController.ts`; `lesson_plans` table and `/api/academic/lesson-plans*`; `udl-lesson-planner` card | Lesson planning | Only through the HTML's UDL page | Two stores: the embedded planner uses `localStorage` `uds-lessons-v1`, while the card reads the server table. |
| **FOUNDRY Notebook** | `E:\slate\FOUNDRY-NOTEBOOK` | Notes, lessons, activities. Sends `SLATE_EDU_LEARNING_ACTIVITY` packets that FOUNDRY records through `POST /api/academic/learning-activities`. Artifact transfers are references only. | Notes | Notes now live in three places (see 2.3). |
| **FOUNDRY AI** | `src/services/ai/*`, `/api/ai/*` | Chat, tools, memory, permission policy. Tools `academic.get_courses`, `academic.get_assignments`, `academic.get_tasks` (read) and `academic.create_task` (`create_modify`). `ApplicationIntelligenceService` has `deadline_assistant` and `academic_manager` profiles that already list `student-command-center`. | Academic assistance | No tools for creating assignments or notes, or for a weekly plan. |

### 2.3 Duplicate and split-ownership risks

1. **Notes have three stores:** FOUNDRY `notes` table (`/api/academic/notes`), Slate Notes on the host (`/api/education/notes`, surfaced through `slate-panel-data` and the Slate Notes Library), and Notebook documents. A fourth, the HTML's `localStorage` notes, must not be added.
2. **Courses have four lists:** `SharedDatabase.courses`, Class's local courses, the HTML's `c1/c2/c3`, and the embedded My Courses panel.
3. **Lesson plans have two:** `uds-lessons-v1` in the browser and the `lesson_plans` table.
4. **Artifact library already exists in pieces:** Slate's artifact reference ledger (`/api/education/artifacts`) plus FOUNDRY's per-type tables. The HTML's flat `artifacts` list would be a fifth source.
5. **Course filter:** the HTML's global filter duplicates `SharedContextManager.activeCourseId`.

The server's own comments set the rule these overlaps should follow: SharedDatabase is the academic record authority, and Slate's proxy is read-only and never forwards writes.

## 3. UI design review

Preserve FOUNDRY's visual identity: graphite surfaces (`#17191C` / `#222427`), slate text, indigo accent, emerald for success. The HTML already matches this, so no restyle is needed. The problems are about size, structure and accessibility.

**Visual hierarchy and density**
- The KPI row, tab bar, table and library all compete on one scroll at 1280px width. In a 480×390 card they cannot fit. The HTML has no compact layout.
- The 64px header repeats the window title and holds the course filter. In a card, that is 16% of the height for one control.
- Secondary text is `text-slate-500` at 10–11px on `#222427`. My estimate is roughly 3.3:1 contrast, below the 4.5:1 AA target for small text. This was not measured with a tool.

**Panel sizing and responsiveness**
- The body is `h-screen overflow-hidden` with an inner `overflow-y-auto`. That works only when the frame height is fixed. Inside a canvas node that is resized, it clips the bottom of the page unless the frame is the full node height.
- Tailwind is compiled in the browser from a CDN, so there is a flash of unstyled content on load and nothing renders offline.
- Tables use `overflow-x-auto` and hide columns under `sm`/`md`, which is good, but the Assignments table has no responsive fallback to cards.

**Navigation and tabs**
- The four tabs (Courses, Assignments, Notes, Tasks) are plain buttons with no `role="tablist"`, `role="tab"` or `aria-selected`.
- The Student Command Center window now has two nav systems stacked: the Notion guide tabs and this page's own tabs inside the Command Center tab.

**Typography, spacing, alignment**
- Consistent scale and spacing. Mixed `text-[10px]`, `[11px]`, `xs` and `sm` is slightly busy but readable at normal zoom.

**Course selection**
- One global select, no search, shows `CODE — Name`, truncated at 130–180px. With 5+ courses this becomes hard to scan. FOUNDRY already shows course chips/tabs in My Courses; reuse that pattern.

**Accessibility**
- The add modal and course drawer have no `role="dialog"`, `aria-modal`, focus trap, initial focus or Escape-to-close.
- Row checkboxes have no accessible name. Delete buttons are icon-only trash glyphs with no `title` or `aria-label`.
- Toasts are not in an `aria-live` region.
- Status is communicated partly by colour (priority, done).

**Compatibility with the canvas and workspace**
- Fixed-position drawer, modal and toast are positioned against the iframe viewport, which is correct inside an iframe but would break if the markup were ever rendered directly in the React tree (they would escape the node and overlap other cards).
- Pointer and wheel events: the Survey Engine node needed `stopPropagation` and a "click once to select" mode so the canvas does not steal scroll and drag. Any native-React Command Center card will need the same app-mode handling that `ApplicationCardView` already has (`interactionMode: "app"`).

**Overlap and clipping risks**
- Drawer width `max-w-md` (448px) is wider than the 480px default card minus its borders, so the course drawer would cover almost all of the card.
- The modal needs `max-h` and internal scroll for short cards.
- The 560px Command Center window is narrower than the table's natural width once the Actions column is shown.

**Recommendations (identity-preserving)**
1. Build a compact card layout (section 6) and keep the full table layout for the large window only.
2. Move the course filter to the shared active-course chip row; drop the header.
3. Raise secondary text to at least `slate-400` (about 5.6:1 by my estimate) and a 12px minimum.
4. Add tab, dialog, focus and live-region semantics listed above.
5. Replace Tailwind CDN dependence with the app's existing styles when ported.
6. Make the drawer a bottom sheet or inline detail view in cards under ~600px.

## 4. System integration review

### 4.1 Mapping the HTML to FOUNDRY

| HTML feature | Connect to |
|---|---|
| Courses | `sharedDatabaseClient.fetchCourses()` → `GET /api/academic/courses` |
| Assignments | `fetchAssignments(courseId)`, `upsertAssignment`; `PATCH /api/academic/assignments/:id` |
| Tasks | `fetchTasks`, `upsertTask` (already used by the card toggle); `PATCH`/`DELETE /api/academic/tasks/:id` |
| Notes | `GET /api/academic/notes?courseId=` for display; authoring stays in Slate Notes / Notebook |
| Course filter | `sharedContextManager.activeCourseId` + `COURSE_CHANGED`; cross-app via `foundryEducationRuntime.ts` |
| Library | `/api/academic/{presentations,study-guides,flashcards/decks,lesson-plans,choice-boards}?courseId=` plus `/api/education/artifacts` for Slate-owned references |
| Course detail | Compose from the same endpoints; open apps with `applicationRegistry.launch(appId)` or `adapter.openAppCard(appId, artifactId, courseId)` |
| Study progress | `GET /api/academic/study-sessions`; Slate timers via `/api/education/slate-panel-data` |
| Dashboard numbers | Derive client-side from the above; `student-profile`, `grades`, `schedule`, `exams` may already hold some of it |
| Reset sample | `POST /api/academic/simulation/reset` |
| AI | `academic.*` tools, `deadline_assistant` and `academic_manager` profiles, `FoundryAnalysisBridge` `SuggestedTask` |

### 4.2 Database ownership

- FOUNDRY `SharedDatabase` owns courses, assignments, tasks, FOUNDRY notes, documents, study sessions and generated study material.
- The Slate host owns Slate Notes, timers, the education context and the artifact reference ledger. FOUNDRY reads and proxies them and keeps only references.
- FOUNDRY Class and Notebook read FOUNDRY records through Slate's read-only proxy and own their classroom and notebook content.
- The HTML owns nothing real; its data should be treated as a prototype.

### 4.3 Missing API surface (small)

- `PATCH /api/academic/courses/:id` (edit a course)
- `DELETE /api/academic/assignments/:id`
- `PATCH /api/academic/notes/:id`
- A rule for course delete: cascade or block when tasks/notes exist (schema has no FK on those tables)
- Optional: one summary endpoint (counts, due this week) so a small card does not fetch four lists

### 4.4 Cross-application communication

Use what exists: the event bus (`COURSE_CHANGED`), `SharedContextManager`, `slateEduBridge` packets, and `sharedDatabaseClient.subscribe()`. Do not add `storage`-event syncing between pages as the HTML does.

### 4.5 Persistence and synchronization

Replace the single localStorage blob with server-backed records. The card already re-renders on `sharedDatabaseClient` updates. Slate-owned data (timers, notes) is polled via `/api/education/slate-panel-data` when `SLATE_HOST_URL` is set and returns empty arrays in standalone mode, which is the right degradation.

### 4.6 Permissions

- AI: `academic.create_task` is category `create_modify`, so it goes through `AIPermissionPolicy`. Any new write tools should do the same.
- HTTP: in `server.ts` my search found authorization helpers only on the presentation routes (`presentationAuthorization`). I found none on `/api/academic/*`, and did not trace use of the `permissions` table. Treat this as an open question before adding more write routes, especially course edit and delete.
- Slate proxy: GET only by design.

## 5. Review matrix

Legend: REUSE, CONNECT, IMPROVE, NEW, SKIP.

| Feature | HTML implementation | Existing FOUNDRY implementation | Missing functionality | Recommendation |
|---|---|---|---|---|
| Course list | Table from localStorage | `courses` table; `GET /api/academic/courses`; `sharedDatabaseClient.fetchCourses` | Card UI for courses | **CONNECT** |
| Add course | Modal, local only | `POST /api/academic/courses` | Decide who owns courses (FOUNDRY vs Class local) | **CONNECT** |
| Edit course | Not present | No `PATCH` route found | Route and UI | **NEW** (small) |
| Delete course | Removes course only, orphans children | `DELETE /api/academic/courses/:id`; FK cascades assignments only | Cascade or block for tasks and notes | **IMPROVE** |
| Assignment list | Table | `GET /api/academic/assignments`; card shows 4 | Full list, sort by due date, overdue marker | **IMPROVE** |
| Assignment add | Modal | `POST /api/academic/assignments` | UI in card | **CONNECT** |
| Assignment complete | Checkbox flips `done` only | `PATCH /api/academic/assignments/:id`; status field | One status vocabulary | **IMPROVE** |
| Assignment delete | Trash icon | No `DELETE` route found | Route and UI | **NEW** (small) |
| Tasks list and toggle | Table, checkbox | Card shows 3 and toggles via `upsertTask` | Full list, due date, assignment link | **REUSE** + **IMPROVE** |
| Task add and delete | Modal, trash | `POST`, `DELETE /api/academic/tasks` and `academic.create_task` | UI in card | **CONNECT** |
| Notes view | Card grid | `GET /api/academic/notes`; Slate notes in `slate-panel-data` | Read-only combined view | **CONNECT** |
| Notes authoring | Plain-text modal | FOUNDRY notes table, Slate Notes, Notebook | Nothing; a fourth store would be a duplicate | **SKIP** (link out) |
| KPI cards | Four counts | Data available from existing lists; `student-profile`, `grades` exist | Aggregation (client-side or one endpoint) | **NEW** (small) |
| Course filter | Header select, partial | `SharedContextManager.activeCourseId`, `COURSE_CHANGED`, bridge sync | Chip row bound to shared context | **REUSE** |
| Saved library | Flat localStorage list | Per-type tables and routes; Slate artifact ledger | One merged read-only list, open action | **CONNECT** |
| Library delete | Trash | Delete routes exist per type | Confirm and route to the right table | **IMPROVE** |
| Course detail drawer | Slide-over with quick links | None found | Detail view composed from existing endpoints | **NEW** (UI only) |
| App quick links | `switchModule()` page navigation | `applicationRegistry.launch`, `adapter.openAppCard` | Wire links | **CONNECT** |
| Local persistence | One localStorage key, shared by seven pages | SQLite via SharedDatabase | None | **SKIP** |
| Sample data and reset | Hard-coded ENV/EDU/CS | Simulation seed and `simulation/reset` | None | **SKIP** |
| Study time and progress | None | `study_sessions`, `session-timer` card, Slate timers | Show in the card | **CONNECT** |
| AI assistance | None | `academic.*` tools; `deadline_assistant`, `academic_manager` | Weekly plan action; write tools for assignments and notes | **IMPROVE** |
| Toasts | Custom, not announced | Not reviewed | `aria-live` | **IMPROVE** |
| Dialog and tab accessibility | Missing roles and focus | Not reviewed | Roles, focus trap, Escape | **IMPROVE** |
| HITL review gate | Used on sibling pages, not here | n/a | n/a | **SKIP** here |

## 6. Proposed improved workspace layout

Two sizes, one data source.

**Card (default 480×390, canvas node, app mode)**

```
┌──────────────────────────────────────────────┐
│ Student Command Center        ● CS-304 ▾     │  title + shared course chip
├──────────────────────────────────────────────┤
│ 3 due this week · 5 open tasks · 2 overdue   │  one-line summary (replaces 4 KPI tiles)
├──────────────────────────────────────────────┤
│ [Assignments] [Tasks] [Notes] [Library]      │  tablist, 4 tabs
│  ▢ CPU Simulator Build        Dec 3   •      │  rows: checkbox, title, due, status
│  ▢ Cache Coherence Quiz       Dec 5          │
│  ▢ …                                         │
├──────────────────────────────────────────────┤
│ + Add          Slate timer 24:10   ⤢ Expand  │
└──────────────────────────────────────────────┘
```

- Course chip row follows `activeCourseId` and writes back to it.
- Course detail opens inline (replaces the list, with a back arrow) instead of a 448px drawer.
- "Expand" opens the large view.

**Large window (about 900×620)**

```
┌────────────┬─────────────────────────────────────────┐
│ Courses    │ Summary strip (due this week, overdue)  │
│  CS-304 ●  ├─────────────────────────────────────────┤
│  MATH-240  │ Assignments (table)   │ Tasks            │
│  PHYS-210  │                       │                  │
│ + Course   ├───────────────────────┴──────────────────┤
│            │ Notes (read-only, linked)  │ Library      │
└────────────┴─────────────────────────────────────────┘
```

- The left course list replaces the global filter and shows counts per course.
- The course detail view lives in the right pane.

## 7. Prioritized recommendations

| Priority | Item | Why | Size |
|---|---|---|---|
| P0 | Decide ownership: FOUNDRY `SharedDatabase` is the only writer of courses, assignments and tasks; the HTML's localStorage is retired | Stops a fifth data source | Decision only |
| P0 | Check permissions on `/api/academic/*` write routes before adding more | See 4.6 | Small review |
| P1 | Make the canvas card interactive: filter by shared course, full assignment list, add/complete/delete tasks, show the course name not the id | Biggest gain for least new code (all routes exist) | Small–medium |
| P1 | Add the three missing routes (course PATCH, assignment DELETE, note PATCH) and decide course-delete cascade | Unblocks CRUD parity | Small |
| P1 | One status vocabulary for assignments and tasks (HTML `Pending/Done` + `done`, FOUNDRY `not_started` / `pending` / `completed`) | Prevents the HTML's `done`/`status` mismatch | Small |
| P2 | Summary strip and "due this week / overdue" (client-side from existing lists) | Replaces the four KPI tiles at card size | Small |
| P2 | Course detail view and app launch through `applicationRegistry` | Replaces `switchModule` page navigation | Medium |
| P2 | Merged read-only library from the per-type routes and the Slate ledger | One place for outputs | Medium |
| P2 | Accessibility pass (tab roles, dialog focus, live region, contrast) | Applies to the card and large view | Small–medium |
| P3 | AI: weekly study plan from `deadline_assistant` / `academic_manager`; write tools for assignments and notes behind the existing permission policy | Uses what already exists | Medium |
| P3 | Resolve the second lesson-plan store (`uds-lessons-v1` vs `lesson_plans`) and the Class-local course list | Not Command Center scope, but it is the same duplicate-data problem | Separate review |

Out of scope and recommended to skip: a new notes editor, a new artifact table, localStorage persistence, sample-data reset, per-page `switchModule` navigation.

## 8. Relevant source paths

FOUNDRY
- `E:\slate\FOUNDRY\server.ts` — academic routes (~2353–2950, 3164–3260, 3379–3760, 4316–4780), education proxies (~467–1000), AI routes (~1552–2300)
- `E:\slate\FOUNDRY\src\server\database\SharedDatabase.ts` — schema (~281–670), course/assignment/task/note methods (~1051–1430)
- `E:\slate\FOUNDRY\src\services\data\SharedDatabaseClient.ts`
- `E:\slate\FOUNDRY\src\components\canvas\ApplicationCardView.tsx` — `student-command-center` case (~544), data loading (~229–291)
- `E:\slate\FOUNDRY\src\services\canvas\ApplicationObjectManager.ts` — app descriptors
- `E:\slate\FOUNDRY\src\services\ApplicationRegistry.ts`, `src\services\educationControllerAdapter.ts`
- `E:\slate\FOUNDRY\src\services\educationController.ts` — embedded windows (My Courses, UDS, Command Center), line 14
- `E:\slate\FOUNDRY\src\lib\foundryEducationRuntime.ts`, `src\lib\slateEduBridge.ts`, `src\services\SharedContextManager.ts`
- `E:\slate\FOUNDRY\src\services\ai\AIToolRegistry.ts` (~1484–1560), `ApplicationIntelligenceService.ts`, `AIPermissionPolicy.ts`, `FoundryAnalysisBridge.ts`
- `E:\slate\FOUNDRY\src\components\education\` — flashcards and study guide workspaces

Related apps
- `E:\slate\FOUNDRY-CLASS\src\classroom\foundrySync.ts`, `ClassroomContext.tsx`
- `E:\slate\FOUNDRY-NOTEBOOK\src\lib\` (academic, activity stores)
- `E:\slate\server.js` (~10382–10470 timers and notes; ~10582–10589 read-only academic proxy)

Reference
- `C:\Users\jaime hernandez\Downloads\command_center.html`
