# FOUNDRY Runtime Verification

Date: 2026-12-21 · Target: live FOUNDRY at `http://127.0.0.1:3210` (serves prebuilt `dist`, built 2026-12-20 09:16)

## 1. Honest summary
Only a small part of the brief's runtime checklist was executed. Read-only probes and one page load were done. Everything that writes (generate, save, export) or that needs interactive manipulation (conflict, Ask AI, docking, resize) was **not** run. Nothing below was fabricated; items not run are listed as such.

## 2. Environment observed
| Item | Result | How |
|---|---|---|
| FOUNDRY | listening `0.0.0.0:3210` | `netstat -ano` |
| Slate host | listening `0.0.0.0:3002` | `netstat -ano` |
| FOUNDRY-CLASS dev server | listening `:8080` (started earlier this session) | `netstat -ano` |
| Ollama | listening `127.0.0.1:11434`; app reached its status/model endpoints (200) | netstat, browser network log |
| `dist` freshness | `dist/index.html` 2026-12-20 09:16; contains the "Edit slides" and "Reload latest" strings, so the editor is in the live build | `stat`, `grep` on `dist/assets/index-D2QBmzfl.js` |
| Source vs dist | `ApplicationCardView.tsx` modified 2026-12-21 07:08 (this session's FOUNDRY Class fallback), newer than the build. #07 code paths are unaffected by that edit. | `stat` |

## 3. Checks that were run

| # | Check | Result |
|---|---|---|
| R1 | `GET /api/academic/presentations`, no headers | **403** `PERMISSION_DENIED`, caller `anonymous` |
| R2 | Same with `Sec-Fetch-Site: same-origin` (forged by curl) | **200**, 4 presentations: `pres_1796249960383_ounu` (0 slides), `pres_1796249944298_fsg6` (8), `demo_pres_eng205_essay` (12), `pres_1795708690736_sct7` (1); all `revision: 0`, none with a slide tree |
| R3 | Same forged header on study-guides / flashcard decks / lesson-plans / choice-boards | 8 / 6 / 7 / 7 records |
| R4 | No headers on `GET /api/academic/courses`, `/tasks`, `/study-guides` | all **200** (unguarded) |
| R5 | `GET /api/data/stats` | 200 |
| R6 | Load `http://127.0.0.1:3210/` in the browser pane | App renders; a workspace drawer and a sign-in dialog opened over the board (the known pane behaviour). Board is a dark canvas with education cards behind the overlays. |
| R7 | Network log on load | Board, courses, assignments, tasks, presentations (`?courseId=CS-304`), AI/Ollama status all 200. One `PUT /api/education/context` to `:8080/slate-api` returned **409** once, then 200 on retry. Stale failed requests to port 3299 came from an earlier dev copy tab, not the live app. |
| R8 | Static: route registration and middleware coverage | see Architecture Compliance |

Disclosures: R2/R3 deliberately used a forged header to test the authorization claim; they were GET requests and changed nothing. Loading the app in a browser makes the app itself send writes (education context sync, knowledge push, recovery drafts); I did not trigger any presentation write.

Screenshot evidence: `C:\Users\jaime hernandez\.claude\projects\E--slate\78b1f3bd-9c28-4f6d-a24c-1948e6ec2a52\tool-results\mcp-Claude_Browser-blob-1797855714221-40qzn3.jpg` (board with the drawer/dialog overlay). It shows the app loads; it does not show any presentation UI.

## 4. Checks NOT run, with the reason and a safe procedure

Do these after approval, on a **copy**: copy `data/foundry_education.db` (+ `-wal`/`-shm` after a clean checkpoint) to a scratch folder, start a second server on another port with `PORT=3299`, `FOUNDRY_EXPORT_DIR=<scratch>`, and the scratch database. This keeps live data and Downloads untouched and needs no restart of port 3210. (Earlier this session a 3299 dev copy was run the same way with `TEMP`/`TMP` pointed at `.build-tmp`.)

| # | Check | Pass criterion | Why not run |
|---|---|---|---|
| V1 | Generate from a ~500-word essay | ≥1 slide per requested count, distinct titles, non-empty | Writes a row; invokes Ollama |
| V2 | Generate with Ollama stopped / garbage output | Clear error, **no** empty deck stored (expect FAIL today: U3) | Needs stopping a service |
| V3 | Generate from a 6000-char essay | UI warns about truncation (expect FAIL today: U9) | Writes |
| V4 | Open deck in editor → edit title, add text box, reorder → Save → reload page → reopen | Edits and order persist; flat metadata stays with the right slide (U7) | Writes |
| V5 | Two tabs, edit both, save second | Second save shows the 409 banner; first tab's save keeps data; recover path available (U8) | Writes |
| V6 | `POST /api/academic/presentations` with an existing id | Existing deck must not be replaced (expect FAIL today: U4) | Overwrites a record |
| V7 | PPTX export of a deck that has an added text box/subtitle, open in PowerPoint | File opens; shapes, subtitle, notes present (expect missing content: U6) | Writes to Downloads |
| V8 | HTML export, open in a browser | Opens; matches editor | Writes to Downloads |
| V9 | Ask AI from card; Ask AI from editor | Chat opens with the outline; editor has an entry point (U12) | Starts a model run |
| V10 | Expand editor, close it, resize card to 520×420, dock beside a window | Card returns to prior size; no clipping of toolbar/buttons (U11) | Needs interactive manipulation |
| V11 | Forged-header write: `PATCH` a scratch deck | Should be refused once U1 is fixed | Writes |
| V12 | Per challenge, #01/#08/#11/#14/#30/#37: create → edit → save → reopen → export | Round-trip works | Not exercised |

## 5. Result
Runtime verification: **incomplete**. Established live: authorization behaviour (including its bypass), data presence, build contents, service availability. Unverified: every interactive claim in the brief's #07 list (revision conflicts at runtime, presentation generation, Ask AI, docking, resizing, PPTX/HTML export).
