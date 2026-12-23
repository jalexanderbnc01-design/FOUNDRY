# FOUNDRY Challenge Readiness Matrix

Date: 2026-12-21 · Companion to `FOUNDRY_SECONDARY_REVIEW.md`

Status key: **PASS** independently verified · **PARTIAL** implemented, incompletely verified · **FAIL** confirmed defect · **BLOCKED** missing dependency/permission · **NOT IMPLEMENTED** does not exist.

"Test evidence" lists only what I actually ran or read. "Live" means observed on the running server at `127.0.0.1:3210` during this review. Nothing here relies on earlier reports.

| Challenge | Existing functionality | Missing functionality | Test evidence | Status |
|---|---|---|---|---|
| **#01 Countdown Lock Screen** | App `countdown` registered (`ApplicationRegistry.ts:156`); canvas card exists; deadline assistant profile and `countdown.set_deadline` AI tool exist (`ApplicationIntelligenceService.ts`, `AIToolRegistry.ts`). | Lock-screen output and the official rubric are listed as remaining work in the Notion tracker; I found no lock-screen verification. Source of the countdown UI not read in depth. | Registry entry read. No runtime test. | **PARTIAL** (existence only) |
| **#07 Essay Into Slides** | Generate (`server.ts:3511`), analyze (3482), SQLite persistence, revision-checked PATCH with 409 (3428), embedded Toolkit editor, HTML and PPTX export, Ask AI button, auth middleware on all presentation routes. 4 presentation rows exist live. | See defects below: empty decks accepted, POST overwrite bypasses revisions, PPTX loses visual content, slide-index mapping bug, edits lost on conflict, silent text truncation, no Ask AI inside the editor, card size not restored (source only). No automated tests. | Source read end to end. Live: `GET /api/academic/presentations` → 403 without header, 200 with 4 rows; one row has 0 slides. App loads; `/api/academic/presentations?courseId=CS-304` returned 200 in the browser. Generation, save, conflict, export, Ask AI, resize and docking **not run**. | **FAIL** (confirmed defects G1, P1, E1, M1; core path otherwise unverified at runtime) |
| **#08 Finals Study Guide** | Card plus routes for list/create/get/patch/delete, generate, evaluate, assist, practice, toolkit-check, export (`server.ts:3674–4300`). Mutations and generate are permission-gated. 8 guides exist live. | `GET /api/academic/study-guides` is unguarded (live 200 with no header). Generation, editing, reopening and export not exercised. | Route list read; live GET shows 8 guides. | **PARTIAL** |
| **#11 Student Command Center** | Canvas card using `sharedDatabaseClient` for assignments and tasks, Slate timers/notes via `slate-panel-data`; registered and in the workspace builder. | Card is mostly read-only (4 assignments shown, task toggle only), heading prints a raw course id, no notes/course filter. Underlying `/api/academic/courses|assignments|tasks|notes` writes are unguarded. See `docs/COMMAND_CENTER_SECONDARY_REVIEW.md`. | Source read; live GETs on courses/assignments/tasks return 200 without any header. | **PARTIAL** |
| **#14 Digital Flashcards** | Decks, cards, review (spaced repetition) routes, generate, evaluate, toolkit-check, Anki export (`server.ts:3174–4995`). Mutations gated. 6 decks live. | Behaviour of review scheduling, Anki export file validity and the card UI not exercised. | Route list read; live GET shows 6 decks. | **PARTIAL** |
| **#28 Teaching Deck Assistant** | A `teaching-deck` mode toggle inside the Essay card (`ApplicationCardView.tsx:155,765`) and a `format: "teaching-deck"` branch in generate/analyze. An assistant profile lists the app id (`ApplicationIntelligenceService.ts:93`). | The registered app is `status: "not_installed"`, `enabled: false`, no display modes (`ApplicationRegistry.ts:310–322`); diagnostics hard-codes `teachingDeckAssistant: "not_implemented"` (`server.ts:3366`). No standalone app, no rubric alignment, no teacher tips editing. Registry, diagnostics and code contradict each other. | Registry and server read. No runtime test of the mode. | **NOT IMPLEMENTED** (as an application; a partial mode lives in #07) |
| **#30 Universal Design Lesson Planner** | Card `udl-lesson-planner`, `lesson_plans` table and routes, generate and export (`server.ts:4316–4480`). 7 lesson plans live. | Mutating and generate routes have **no** permission middleware. The embedded planner also keeps lessons in browser `localStorage` (`uds-lessons-v1`) separately from the `lesson_plans` table: two stores. Not exercised. | Source read; live GET shows 7 plans. | **PARTIAL** |
| **#37 Student Choice Board** | Card `choice-board`, `choice_boards` table, routes incl. activity completion, generate (`server.ts:4490–4680`). 7 boards live. | Mutating routes, generate and `activities/:id/complete` are unguarded. Not exercised. | Source read; live GET shows 7 boards. | **PARTIAL** |

## Confirmed defects behind the #07 "FAIL"

| ID | Defect | Evidence |
|---|---|---|
| G1 | Generate stores a deck with 0 slides and reports success when model output is unparsable | `server.ts:3523`; live row `pres_1796249960383_ounu` has 0 slides |
| P1 | `POST /api/academic/presentations` overwrites an existing deck, sets revision 1, drops the slide tree, skips the revision check | `server.ts:3388–3402`, `SharedDatabase.ts:1986–2013` |
| E1 | PPTX export uses flat title/bullets/notes only; visual edits, subtitle, shapes and images are not exported | `server.ts:3610–3640` |
| M1 | Flat metadata (`id`, `type`, `teacherTip`) is re-attached by array index, so it migrates after reorder/insert/delete | `presentationDocumentAdapter.ts:108–125` |

## Counts
PASS 0 · PARTIAL 6 · FAIL 1 · BLOCKED 0 · NOT IMPLEMENTED 1. No challenge reaches PASS because none was exercised end to end in the running app.
