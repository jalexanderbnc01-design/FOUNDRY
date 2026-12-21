# FOUNDRY × SLATE Handshake Education — Secondary Independent Review

Date: 2026-12-21 · Reviewer: Claude (independent second opinion) · Mode: review only
Companion files (same folder): `FOUNDRY_CHALLENGE_READINESS_MATRIX.md`, `FOUNDRY_UNRESOLVED_ISSUES.md`, `FOUNDRY_ARCHITECTURE_COMPLIANCE.md`, `FOUNDRY_RUNTIME_VERIFICATION.md`, `FOUNDRY_CORRECTIVE_ACTION_PLAN.md`, `FOUNDRY_FINAL_REVIEW_VERDICT.md`

## 1. Scope and method

Eight challenges were in scope: #01 Countdown Lock Screen, #07 Essay Into Slides, #08 Finals Study Guide, #11 Student Command Center, #14 Digital Flashcards, #28 Teaching Deck Assistant, #30 Universal Design Lesson Planner, #37 Student Choice Board. #07 was the primary target.

Planning reference: the Notion tracker "SLATE × Handshake — 46 Challenge Development Tracker" (fetched). Its own wording says production Slate integration and official completion are **not verified** (0/45), and lists for #07 the remaining work "AI conversion, persistent saving, presentation export". Those three items are what I checked first.

What I did:
- Read source for the presentation stack end to end (server routes, database, authorization, client panel manager, embedded editor, document adapter, canvas card).
- Probed the **running** FOUNDRY server (`127.0.0.1:3210`) with read-only HTTP GETs and loaded the app in the browser pane.
- Cross-checked the application registry, diagnostics and routes for the other seven challenges.
- Did **not** accept earlier reports (`docs/EDU_0x_VERIFICATION_RESULTS.md`, etc.) as evidence. They were used only to learn what was claimed.

What I did **not** do (see `FOUNDRY_RUNTIME_VERIFICATION.md` for why): generate a deck, save from the editor, trigger the revision conflict, run PPTX/HTML export, click Ask AI, resize or dock the card, or exercise the other seven apps interactively. These write to the database, the Downloads folder, or start model runs; the brief said not to modify code or restart services, and I judged writes to live data out of bounds for a review. Every status below is therefore marked by what was actually established.

The Codebase Memory MCP graph tools named in the repo's `.claude/CLAUDE.md` were not available in this session; Grep/Read/curl were used instead.

## 2. Headline findings

1. **#07 core path exists and is better engineered than the tracker implied.** Generation, persistence in SQLite, optimistic-concurrency saves (`expectedRevision` → HTTP 409), an embedded editor, PPTX and HTML export, and a 409 "reload latest" UI are all present in source.
2. **#07 has confirmed defects**, three of them provable from source plus live data:
   - A generated deck can be stored **empty**. A live record has 0 slides (`pres_1796249960383_ounu`).
   - `POST /api/academic/presentations` silently **overwrites** an existing deck and resets its revision to 1, bypassing the revision check.
   - **PPTX export does not reflect the visual deck.** It reads only flat title/bullets/notes, so anything added in the editor beyond those is missing, and the subtitle is dropped.
3. **The server-side permission model is weaker than the code comments claim.** The caller is classified by a client-supplied `Sec-Fetch-Site: same-origin` header. I forged it with `curl` and got presentation data back. The server listens on `0.0.0.0:3210`. Separately, most `/api/academic/*` routes (courses, assignments, tasks, notes, lesson plans, choice boards) have **no** permission middleware at all.
4. **#28 Teaching Deck Assistant is not implemented as an application.** The registry says `not_installed`, and the diagnostics endpoint hard-codes `"not_implemented"`. A "teaching-deck" mode exists inside the Essay card and the generate route, so some behaviour exists, but not the registered app.
5. **No automated test covers any of this.** There are no presentation tests anywhere in the repo (searched `*.test.*` / `*.spec.*`); `tests/ui-quality` has 13 UI specs unrelated to presentations.
6. **Runtime verification is incomplete.** Only page load, API reachability and authorization behaviour were verified live.

## 3. Phase assessment

The previous implementer's work on #07 is substantial and mostly sound in design, but the phase is **not** genuinely complete: one challenge is unimplemented, #07 has confirmed defects, authorization is inconsistent, and nothing has automated or end-to-end runtime proof. See `FOUNDRY_FINAL_REVIEW_VERDICT.md` for the classification and `FOUNDRY_CORRECTIVE_ACTION_PLAN.md` for the single corrective phase.

## 4. #07 Essay Into Slides — detailed findings

Files: `server.ts` (presentation routes 3379–3671), `src/server/database/SharedDatabase.ts` (1958–2020), `src/server/security/presentationAuthorization.ts`, `src/services/adapters/FoundryToolkitPanelManager.ts`, `src/components/presentation/EmbeddedPresentationEditor.tsx`, `src/services/presentation/presentationDocumentAdapter.ts`, `src/components/canvas/ApplicationCardView.tsx` (essay panel ~678–940, editor mount 744–752).

### 4.1 Generation
- `POST /api/education/presentations/generate` (server.ts:3511) builds a prompt, calls Ollama through `generateWithOllama`, parses the first-`{`-to-last-`}` span with `extractJSON`, and stores the result.
- **Defect G1 (confirmed in source + data):** `extractJSON(...) || { slides: [] }` (3523). If the model returns unparsable text the route still saves a presentation with zero slides and answers `ok: true`. The live database holds exactly that: `pres_1796249960383_ounu`, "Computer Architecture: From Gates to Cores", `slides: 0`. The *cause* of that particular record (bad model output) is inferred, not proven; the code path that permits it is certain.
- **Defect G2:** essay text is silently truncated to 3000 characters (3521; 4000 for analyze at 3489/3490). Long essays lose their tail with no warning to the user. The card does not mention the limit.
- The title-repeat retry (3501–3546) is sensible and uses one retry only. Not runtime-tested.
- Model dependency: the route is hard-wired to the local Ollama adapter. If Ollama is down the user gets a 500 string; no fallback to FOUNDRY's AI service. (Ollama was listening on `127.0.0.1:11434` during this review.)

### 4.2 Persistence and revision conflicts
- `PATCH /api/academic/presentations/:id` (3428) requires a numeric `expectedRevision`, compares it to the stored revision, and returns 409 with `currentRevision` and the stored presentation. It increments the revision and stamps `slideDocumentsRevision`. The read-compare-write sequence has no `await`, so within one Node process it is effectively atomic. Good.
- It also blocks "flat-only" edits (`FLAT_EDIT_BLOCKED`, 3445) when a tree already exists, to avoid discarding editor structure. Good design; side effect: AI tools that patch flat fields cannot edit a deck once it has been edited visually (see issues list).
- **Defect P1 (confirmed in source):** `POST /api/academic/presentations` (3388) always writes `revision: 1` and no `slideDocuments`. Because `upsertPresentation` is `ON CONFLICT(id) DO UPDATE`, posting a body with an existing `id` overwrites that deck, nulls the slide tree, and resets the revision, **bypassing the conflict check entirely**. The client AI tool at `AIToolRegistry.ts:1002` uses this route.
- **Limitation P2:** on a 409 the editor shows the message and a "Reload latest" button (`EmbeddedPresentationEditor.tsx:151–154`). Reloading discards the user's edits (a confirm dialog guards it). There is no "save as copy", merge, or export-my-version option, so a conflict can cost real work.
- Legacy rows from before revisioning have `revision = 0` (all four live rows). A numeric `0` passes the type check, so the first save works and moves to revision 1. Not runtime-tested.

### 4.3 Editor and document mapping
- The editor reuses the Slate Intelligence Toolkit `PresentationEngine` via **relative cross-repo imports** (`../../../../Slate/apps/slate-ai-intelligence-toolkit/...`). Reuse is correct per the architecture rules, but the build depends on the sibling checkout existing at that relative path; it did exist during this review.
- **Defect M1 (confirmed in source):** `fromDesignDocument` (`presentationDocumentAdapter.ts:108–125`) takes `previous = previousSlides[i]` by array **index**. After a slide is inserted, deleted or reordered in the editor, `id`, `type` and `teacherTip` from the old slide at that position are attached to a different slide.
- **Defect M2:** flat `bullets` are rebuilt only from nodes whose name starts with `Point `; the flat subtitle comes only from `Slide Subtitle`. Any other content the user adds (extra text boxes, shapes, images dropped from the component palette) exists only in `slideDocuments`.

### 4.4 Export
- HTML export is built client-side from the live `DesignDocument` by the toolkit's `ExportServices.buildHtmlPresentation`, so it reflects the visual deck.
- **Defect E1 (confirmed in source):** PPTX export (`server.ts:3591–3650`) is built server-side from the **flat** slides: title, bullets, speaker notes only. The slide `content`/subtitle, extra nodes, images and shapes are not exported. A deck edited visually can therefore yield a PPTX that does not match the HTML export or the editor. The two exports are produced by two different code paths with different fidelity.
- `save-export` (3570) writes the file into `FOUNDRY_EXPORT_DIR` or the user's Downloads folder on the **server** machine, with a sanitised name and no overwrite (`-2`, `-3` suffixes). It accepts arbitrary content for `html`, and any base64 bytes for `pptx`, without validating that the bytes are a PPTX. Only the permission gate in §5 protects it.
- Google Slides export is correctly denied for all callers (`export-external`).
- Not tested: whether the produced `.pptx` opens in PowerPoint; whether notes survive.

### 4.5 Ask AI, docking, resizing
- Ask AI (`ApplicationCardView.tsx:902–915`) builds an outline from the preview slides and calls `canvasIntelligenceService.getAdapter().askAIForSelection(...)`, which App.tsx:865 wires to `educationControllerAdapter.openApp("education-ai")` and `foundryAIService.sendMessage`. The wiring exists. It reuses the existing AI system, as required. It is **only** on the card preview; the full editor has no Ask AI control. It passes scope `"selection"` even when the card is not the selected object. Not runtime-tested.
- "Edit slides" sets `expanded: true`, `interactionMode: "app"` and grows the card to at least 980×680 (`ApplicationCardView.tsx:888–896`). Closing the editor only clears `editingPresId` (750); I found no code restoring the previous size. **Likely defect (source only, not observed):** the card stays large after closing. The editor container has `minHeight: 560`; behaviour when the user resizes the card smaller than that was not observed.
- Docking: the board has docking logic for the System Console and app windows (App.tsx), but I found nothing presentation-specific; behaviour of the expanded card against docked panels was not observed.

## 5. Authorization (affects all challenges)

`presentationAuthorization.ts` classifies a caller as `slate-ai` (bridge token), `foundry-ui` (header `Sec-Fetch-Site: same-origin`) or `anonymous`. The file's comment says page script cannot forge the header. That is true for scripts in a browser, but the header is trivially set by any non-browser client.

Verified live: `curl` with no header → `403 PERMISSION_DENIED` on `/api/academic/presentations`; the same request with `-H "Sec-Fetch-Site: same-origin"` → 4 presentations returned. `server.listen(PORT, "0.0.0.0")` (server.ts:6624) and `netstat` show `0.0.0.0:3210 LISTENING`. Whether a firewall blocks other machines was not tested. The same classifier gates `DELETE /api/academic/courses/:id` and the file-writing `save-export`.

Routes **without** the middleware (verified by listing every `requirePresentationPermission(` use, 32 in total, and by live GET): courses, assignments, tasks, notes (GET returned 200 with no header), `study-guides` GET, and all mutating lesson-plan and choice-board routes (`POST/PATCH/DELETE`, generate, activity `complete`). I did not send write requests to confirm.

## 6. What is good (so the corrections are proportionate)
- Single SQLite authority (`SharedDatabase`), no second database for presentations.
- Revision-checked PATCH with a clear 409 contract and a client error type.
- Delete is denied for every caller by default; external export denied.
- Reuse of the Toolkit design engine and FOUNDRY AI rather than a new editor/AI.
- No OpenClaw introduced by this work (a pre-existing placeholder is noted in the compliance file).

## 7. Open items needing a runtime pass
See `FOUNDRY_RUNTIME_VERIFICATION.md` §4 for the exact scripted checks that should be run after approval, using a disposable database copy and a throwaway `FOUNDRY_EXPORT_DIR`.
