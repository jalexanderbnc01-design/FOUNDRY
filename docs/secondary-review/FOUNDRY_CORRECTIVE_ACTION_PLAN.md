# FOUNDRY Corrective Action Plan — one phase

Date: 2026-12-21 · **Proposal only. No change will be made until you approve.**

All corrections are consolidated into a single phase, **C1 — Handshake Education Corrective Phase**, delivered in the order below. It stays inside the current architecture: SharedDatabase is the only store, FOUNDRY AI and the Education Controller are kept, the Toolkit engine is reused, no OpenClaw, no new database.

## C1 work items

### A. Security and permissions (first, because it gates everything else)
1. **A1 — Replace the spoofable caller check.** Keep the policy table in `presentationAuthorization.ts`. Replace the `Sec-Fetch-Site` test with a per-session token issued to the FOUNDRY UI (the existing bridge-token pattern), or at minimum also require a matching `Origin`/`Host`. Fixes U1, U14.
2. **A2 — Bind to loopback** (`127.0.0.1`) by default; make `0.0.0.0` an explicit env opt-in. `server.ts:6624`. Fixes the exposure part of U1.
3. **A3 — One router-level guard** for `/api/academic/*` and `/api/education/*` so new routes inherit permissions, then classify every existing route (read/create/modify/delete/generate/export). Closes U2 for courses, assignments, tasks, notes, lesson plans, choice boards, study-guide reads.
4. **A4 — Validate `save-export` content** (PPTX zip magic bytes; HTML size limit) and cap size.

### B. #07 Essay Into Slides
5. **B1 — Reject empty or invalid generation.** If parsing yields no slides, retry once, then return an error and store nothing. Add a minimum-slide check. Fixes U3.
6. **B2 — Protect revisions on POST.** `POST /api/academic/presentations` must fail with 409 if the id exists (or require `expectedRevision`), never reset revision, never drop `slideDocuments`. Fixes U4.
7. **B3 — Make PPTX export faithful.** Build PPTX from the same visual tree as HTML export (Toolkit export service) or, if it cannot, from flat data *plus* warn the user which content is excluded. Include subtitle. Fixes U6.
8. **B4 — Fix slide metadata mapping.** Key flat metadata by slide id, not array index (`presentationDocumentAdapter.ts`). Fixes U7.
9. **B5 — Conflict recovery.** On 409 offer "Save my version as a copy" and "Export my version" besides "Reload latest". Fixes U8.
10. **B6 — Truncation notice.** Show the character limit in the card and warn before generation; or chunk long essays. Fixes U9.
11. **B7 — Size restore and Ask AI.** Remember the pre-edit card size and restore it on close; add an Ask AI control in the editor toolbar; send scope only when something is selected. Fixes U11, U12.
12. **B8 — AI/editor coexistence.** Let Slate/FOUNDRY AI tools send a slide-tree patch (or reject with a readable message) instead of `FLAT_EDIT_BLOCKED`. Fixes U10.
13. **B9 — Generation fallback.** Route generation through one AI entry point (or show a clear "Ollama not reachable" message with the existing settings link). Fixes U15.

### C. Other challenges
14. **C1 — #28 Teaching Deck Assistant.** Decide: (a) promote the existing teaching-deck mode to a registered app, or (b) formally fold #28 into #07 and update the registry, diagnostics and tracker so they agree. Option (a) needs rubric alignment, teacher tips and speaker notes per the registry's `plannedCapabilities`. Fixes U5, U19.
15. **C2 — #30 single lesson store.** Migrate `uds-lessons-v1` into `lesson_plans` through the API; keep local storage only as an offline cache. Fixes U13.
16. **C3 — #11 / #08 / #14 / #37 / #01** each get the end-to-end check in `FOUNDRY_RUNTIME_VERIFICATION.md` V12, and defects found are fixed within this phase rather than opened as new phases.

### D. Verification (required to close the phase)
17. **D1 — Automated tests**: server tests (Node test runner or the existing Playwright API context) for: auth matrix per route, generation rejection, POST-overwrite refusal, PATCH 409, export validity, `FLAT_EDIT_BLOCKED` behaviour. Add one Playwright spec in `tests/ui-quality` for generate → edit → save → reload → export on a scratch DB.
18. **D2 — Run V1–V12** from the runtime file on a scratch copy and attach logs and screenshots.
19. **D3 — Reconcile documents**: registry, diagnostics string at `server.ts:3366`, tracker and `docs/EDU_*` so they state the same status.

## Acceptance criteria for closing C1
- Anonymous or header-forged requests are refused on every state-changing route, proven by tests.
- No path can store an empty deck or overwrite an existing deck without a revision check.
- PPTX opens in PowerPoint with all slide content that the HTML export shows (or the exclusions are disclosed in the UI).
- Reopening after a server restart returns identical content and order.
- #28 status agrees across registry, diagnostics, and tracker.
- Each of the eight challenges has recorded runtime evidence: PASS, or a documented reason for BLOCKED.

## Order and effort (estimate, not measured)
A (security) first; B1/B2 next because they protect data; then B3–B9 and C1–C2 in parallel by file; D last. Roughly: A small–medium, B medium, C medium (C1 depends on the #28 decision), D medium.

## Needs your decision before work starts
1. #28: build a standalone app, or fold into #07?
2. Is FOUNDRY ever run on a non-local network? If not, loopback-only binding can be the default.
3. May the corrective phase create a scratch database copy and run a second server on port 3299 for testing (no restart of 3210 needed)?
