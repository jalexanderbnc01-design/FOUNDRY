# FOUNDRY panel grab / drag / resize audit

Date: 2026-12-21. Review only — **no code changed**. Live checks: Playwright on FOUNDRY :3210 at 1500×900, one panel open at a time (evidence: `E:\slate\review-evidence\panels-audit.png`).

## 1. There are four different interaction systems, not one

| # | System | Panels | Input | Where position/size is saved | z-order / focus |
|---|---|---|---|---|---|
| A | `windowManager` + hand-copied drag/resize in each component | Sticky Notes Studio, Slate Notes Library, Lesson Notebook, YouTube Learning Studio | `mousemove`/`mouseup` on `window` (Sticky/YouTube also `pointerup`) | `windowManager` layout snapshot (`WINDOW_LAYOUT`) | `windowManager.focus()` |
| B | Education controller (shadow DOM + iframe) | Console panel (`draghandle` + `grip`), dock snapping | Pointer events + `setPointerCapture`, `blur` cancel, keyboard resize (arrows/Home) | controller's own storage | `foundry:controller-focus` |
| C | Teacher session window (`#tsWin`) | Slate AI Teacher | Pointer events + capture | `localStorage["slate-ts-window-v1"]` | constant `z-index:110`, own |
| D | AI Chat pop-out (added this session) | AI Chat when popped out | Pointer events + capture, CSS `resize:both` | **not saved** | host z + 1 |
| E | No drag at all (fixed docks/drawers/modals) | Properties, Save & Recovery, Comments, History, Settings, AI assistant, templates etc. | — | — | CSS z only |
| F | In-canvas cards (separate by design) | `ApplicationCardView`, `DocumentAndTableView` | canvas world-space handles | board data | canvas order |

## 2. What works (live)

In isolation each system-A panel drags and resizes with the mouse: Sticky ✔, Library ✔, Lesson Notebook ✔, YouTube ✔. Move/resize go through `windowManager.move/resize`, which clamps to the workspace (inside header, left rail, bottom status bar, 8 px margin). Shrinking reaches each panel's minimum.

## 3. Inconsistencies found (cause of "some not working")

1. **Four copies of the same code (system A).** Different minimums: Sticky 280×380, Library 320×360, Lesson 360×360, YouTube 460×380. Different "expanded" sizes: 820, 560, 900, YouTube own. Different drag overlays: Library/Lesson overlay for drag+resize, Sticky overlay for drag only (and its torn-off note cards have a third drag implementation), YouTube overlay for both. Panels with iframes (Lesson, YouTube) depend on that overlay.
2. **Mouse only (A).** No touch or pen: `mousedown/mousemove/mouseup`, no pointer capture, so a touch screen or tablet pen cannot move/resize four of the panels, while the controller (B), Teacher (C) and pop-out (D) can.
3. **No cancel on blur/pointercancel (A).** Alt-tab or a lost `mouseup` can leave a panel stuck following the cursor; only B handles `blur`/`pointercancel`.
4. **Panels hide each other's grab area.** Overlapping panels share one z-range from `windowManager`, but B/C/D use separate z systems (controller 100 via `--foundry-controller-z`, Teacher fixed 110, pop-out host+1). The Teacher window and controller are not raised by clicking an A panel, and A panels are not raised by clicking them if a B/C/D layer sits above. In the live test, dragging the Lesson Notebook title while YouTube overlapped it grabbed the YouTube panel instead.
5. **Attribute mismatch.** Only Library and Lesson carry `data-foundry-floating-panel` / `data-foundry-window-id`; Sticky and YouTube do not. `utils/layout.ts` (`getFloatingPanelObstacles`) uses that selector, so contextual toolbars/auto-placement ignore Sticky and YouTube and can land on top of them.
6. **Clamp differs by system.** A: `windowManager.clampToViewport` (honours header/rail/bottom bar). C: own clamp (`innerHeight-100`, ignores the bottom bar). D: `innerWidth-60`/`innerHeight-30` (can hide most of the panel). B: own `layout()`. Result: a panel can be dragged to places another panel cannot.
7. **Panels taller than the usable area get pinned.** A 770 px-tall Lesson Notebook cannot move vertically at 900 px height (bottom bar inset), so "drag does nothing" in one axis. Sizes persist, so a panel resized large on a big monitor opens pinned on a small one. No re-fit on window resize except `refreshAutoPlacement` (Library only).
8. **Resize is bottom-right corner only (A, C, D).** Cannot grow left/up; the corner is easy to miss (16 px, no visible grip in Sticky/YouTube until hover). B alone has keyboard resize.
9. **Persistence is split.** A in `windowManager`, B own, C own key, D none (pop-out resets position/size every open).
10. **Left dock blocks.** With the console docked, panels cannot be dragged under it (x stops at ≈119 px) — correct, but silent; users read it as "stuck".
11. **Not reproduced:** one test run showed a failed shrink on Lesson/YouTube; repeating it three times in a clean state, shrink worked every time (minimum 360×360). Treat as a flake from overlapping panels in that run, not a confirmed bug.

I could not find a panel in system A that cannot be moved at all when it is the only thing open. The reports of "not working" are most consistent with items 4, 5, 7 and 2 (overlap grabbing the wrong panel, pinned tall panels, missing layout awareness, touch/pen).

## 4. Proposal: one `FloatingPanel` system

Build once, migrate every panel to it. No new window manager — it sits on the existing `windowManager`.

1. **`useFloatingPanel(windowId, options)` hook + `<FloatingPanelFrame>`** in `src/components/FloatingPanelFrame.tsx`:
   - Pointer events with `setPointerCapture` (mouse, touch, pen), `pointercancel` and `blur` cancel, Esc cancels a drag.
   - 8 resize handles (edges + corners) with visible hover affordance, keyboard resize (arrows, Shift ×5, Home reset) and double-click title = expand/restore.
   - Always puts a full-screen shield during drag/resize (fixes iframe panels).
   - Min/max/expanded size come from `ApplicationRegistry.defaultWindow` (add `minWidth/minHeight`), not from each component.
   - Stamps `data-foundry-floating-panel`, `data-foundry-window-id`, ARIA role/dialog label automatically.
   - Re-fits to the workspace on window resize and when its saved size no longer fits (fixes pinned panels).
2. **Migrate** Sticky, Library, Lesson Notebook, YouTube (delete their copy-pasted handlers), then the torn-off sticky notes.
3. **Bring B/C/D under the same rules** without rewriting them: register the controller, Teacher window and AI pop-out with `windowManager` as `external` windows (position/size/z/focus mirrored), use `windowManager.clampToViewport`, save pop-out bounds, one shared z-order so clicking any panel raises it.
4. **Tests:** a Playwright script (the one used for this audit) turned into a regression spec: for every registered panel — open alone, drag, resize to min/max, drag off-screen, resize window, touch (via `dispatchEvent` pointer type touch), overlap + raise.

## 5. Phasing

| Phase | Work | Risk |
|---|---|---|
| 1 | Hook + frame component, migrate Lesson Notebook and Library (newest, least coupled) | low |
| 2 | Migrate Sticky + YouTube (iframe + torn-notes cases) | medium |
| 3 | Register controller/Teacher/pop-out with `windowManager`, shared z + clamp + pop-out persistence | medium-high (shadow DOM boundary) |
| 4 | Regression spec, remove dead handlers | low |

## 6. Questions for the user

1. Which panels specifically felt broken — what did you try (drag, corner resize, or an edge)? That tells me whether the cause is overlap, pinning or touch.
2. Should panels be able to resize from all edges/corners (recommended), or keep one corner?
3. Should every panel save its position (including the AI Chat pop-out and Teacher), or only some?

## 7. Phase 1 status (2026-12-21)

Built `src/components/FloatingPanelFrame.tsx` (`useFloatingWindow` + `FloatingPanelFrame`) and migrated **Lesson Notebook** and **Slate Notes Library** onto it (their copy-pasted drag/resize/registration code is gone). Defaults chosen while the questions in §6 were open: resize from all 8 edges/corners, positions saved through `windowManager`.

Verified live (FOUNDRY :3210, 1500×900, both panels): mouse drag ✔, touch-type pointer drag ✔, Esc cancels a drag ✔, all 8 handles resize ✔ (corner cases at minimum width behave), minimum size (360×360 Lesson / 320×360 Library) ✔, drag off-screen clamps ✔, shrinking the browser window re-fits the panel ✔, data attributes + `role="dialog"` present ✔, clicking the panel raises it ✔, clicking inside the Notebook iframe also raises it ✔ (fixed: iframe clicks never reached the page, so the frame now raises the panel when focus moves into its iframe).

Not done yet: Sticky Notes and YouTube Studio (phase 2), controller / Teacher / pop-out (phase 3), regression spec (phase 4). Side note: the logged-out test session shows a "Welcome back" sign-in card (z 200–205) that covers panels; it is not a panel bug.

## 8. Phase 2 status (2026-12-21)

Migrated **Sticky Notes Studio** and **YouTube Learning Studio** onto `FloatingPanelFrame` (their own register/mount/subscribe, mouse drag/resize, overlay and title-bar code removed), and moved the **torn-off sticky notes** to pointer events with a viewport clamp. The frame gained `surfaceClassName` / `headerClassName` / `radius` (each panel keeps its existing colours and corners), `maxWidth` (YouTube compact mode) and `onClose` (YouTube still flushes playback progress and destroys the player before closing).

Verified live (:3210, 1500×900, one panel open at a time): attributes + dialog role present on both (Sticky and YouTube were missing them before, so layout code now sees them) ✔; mouse drag, touch-type drag, Esc cancel ✔; all 8 handles ✔; minimum sizes preserved (Sticky 280×380, YouTube 460×380) ✔; off-screen clamp ✔; re-fit at 900×600 ✔; torn note drag + clamp ✔; YouTube close path runs without console errors ✔.

Not verified: YouTube compact-mode width cap (the test panel was already narrower than the 540 px cap) and raise-on-click inside the YouTube player iframe (same mechanism as the Notebook iframe, verified there).
Next: phase 3 (console, Teacher window, AI Chat pop-out), phase 4 (regression spec).

## 9. Phase 3 status (2026-12-21)

- **AI Chat pop-out** is now a real `windowManager` window (`ai-chat-popout`) via the new vanilla-DOM helper `src/services/floatingPanelDom.ts` (`attachFloatingDom`): shared workspace clamp, z-order, saved bounds (remembered across close/reopen), 8-edge resize (min 320×320), Esc/blur/pointercancel cancel, window-resize refit, and the layout attributes. Drag uses window-level listeners plus a full-screen shield, because pointer capture was lost and the AI iframe swallowed the pointer mid-drag (found and fixed in testing).
- **Teacher window** keeps its own storage (`slate-ts-window-v1`) but drag and resize now clamp through the shared `windowManager.clampRect()`, so it can no longer sit under the header, left rail or bottom bar.
- **Education controller** raises above an open pop-out when maximized/attached (z bump now accounts for the pop-out's z).
- `WindowManager.clampRect()` added as the shared clamp for non-React floating UI.

Verified live (:3210, 1500×900): pop-out default 480×660, drag, Esc restore, all 8 handles, 320 minimum, off-screen clamp, 900×600 refit, no leftover shields, bounds remembered after close/reopen; Teacher drag and clamp at both corners.
Not verified: Teacher *resize* with the new clamp, controller drag/resize (unchanged), inside the Slate-hosted window.
Remaining: phase 4 (regression spec).

## 10. Phase 4 — regression spec (2026-12-21)

`tests/ui-quality/floating-panels.spec.ts` (run: `npx playwright test tests/ui-quality/floating-panels.spec.ts`). For Slate Notes Library, Lesson Notebook, Sticky Notes Studio and YouTube Learning Studio it checks: layout attributes + `role=dialog`; mouse drag; Esc cancel; touch-type pointer drag; all 8 resize edges (and never below minimum); minimum size; off-screen clamp; refit at 900×600. A fifth test checks that clicking a panel raises it above another.

Result: 5/5 passed. The first full run had one failure — the Library test timed out in `page.goto(... networkidle)` on the cold first load (the app never went network-idle in time), not an assertion; it passed alone (22 s) and on the next full run's other four.
Not covered by the spec: the AI Chat pop-out and Teacher window (they live in the shadow-DOM controller and need the AI frame; verified manually in §9).

## 11. Remaining panels pass (2026-12-22)

Went through the rest of category E (fixed docks, drawers, modals).
- **Finding:** only Search and the App menu handled Esc. The Comments drawer stayed open after Esc (confirmed live), and History, AI Assistant, Templates, Export, Settings, Shortcuts, HTML Source and HTML Upload had no Esc handling at all.
- **Fix:** new `src/hooks/useEscapeToClose.ts` — Esc closes the top-most open overlay only (shared stack, so stacked overlays unwind one at a time). Applied to the nine components above. Not applied to the confirm dialogs (AI approval, Google confirm), where Esc would silently decline.
- Verified live: Comments drawer now closes on Esc (it did not before); AI chat, Templates and Search close on Esc. The overlay counter I used also counted the sign-in card, so the stacked-overlay result (two layers → one Esc each) is NOT conclusively verified.
- **Deliberately not changed:** modals and edge drawers stay non-draggable (centered modals / edge-anchored drawers by design), and the Properties panel remains a fixed right dock (`fixed right-4 top-18 bottom-16 w-80`). Making it a floating panel is a layout/behaviour change — needs a decision. In-canvas cards (`ApplicationCardView`, `DocumentAndTableView`) use canvas world-space handles by design and were not touched.

## 12. Properties panel now floats (2026-12-22)

- `PropertiesPanel` (formerly a fixed right dock) now runs on `FloatingPanelFrame` (`properties-panel`, id `right-properties-panel` kept): drag, 8-edge resize (min 280×320), minimize/expand/close, Esc-cancel, refit, saved bounds, raise. Light/dark theme is kept through the frame's new `textClassName` / `buttonClassName` props. Default is the old spot: right edge, full workspace height. Its tab row stays at the top of the body; the close button moved into the frame's title bar.
- `getInterfaceInsets()` only reserves right-hand workspace space while Properties is still parked at the right edge; once dragged elsewhere it is an ordinary obstacle.
- **Phase-1 regression found and fixed by `panels-and-layout.spec.ts`:** `FloatingPanelFrame`'s refit called `windowManager.move/resize` on mount, which clears `autoPlacement`, so the Library no longer dodged Properties. New `windowManager.refit()` re-clamps without touching `autoPlacement`; used by the frame and `floatingPanelDom`.
- Test infra: `helpers.preparePage` and the panel spec no longer wait for `networkidle` (the app loads fonts/Tailwind from public CDNs, so idle never arrived reliably and tests timed out with no UI cause).
- Results: `floating-panels.spec.ts` (now 5 panels + z-order) and `responsive.spec.ts` pass (7/7); `panels-and-layout.spec.ts` passes (3/3). AI pop-out re-checked live after the refit change: drag, resize and 900×600 refit OK.

## 13. In-canvas app cards stuck in App Mode (2026-12-22)

Reported: "Essay to Slides" / "FOUNDRY Class" cards struggle to move. Cause: in **App Mode** `ApplicationCardView`'s root swallowed every pointer-down (`stopIfAppMode`), header included, so the canvas never saw a drag. Fix: the header strip is now a drag handle (`data-card-drag-handle`, grab cursor) that always passes through; the app body still owns the pointer in App Mode; header buttons still stop propagation themselves.
Verified live: App Mode card now moves by its header (−100/−50 as dragged); the same card in Canvas Mode moves by header and by body. Not re-tested: the "FOUNDRY Class" card itself (off-screen on the test board; same component) and the chromeless Survey Engine card (unchanged).

## 14. Drag "sticks" after releasing the mouse (2026-12-22)

Likely cause: the release happens where this page never receives it (over an embedded app iframe inside a card, or outside the window), so the canvas never sees mouseup and keeps dragging. Canvas already ended drags on window mouseup/pointerup/blur; two gaps closed in `Canvas.tsx` + `index.css`: (1) while a canvas drag is active `body.foundry-canvas-dragging` disables pointer events on all iframes, so they cannot swallow move/release; (2) `handleMouseMove` ends the drag when it sees a move with no button held (`e.buttons === 0`).
Verified: normal drag/release clears the drag state; moving after release does not move the card. NOT reproduced: the exact lost-release case (Playwright always delivers mouseup), so this is a fix for the identified mechanism, not a confirmed repro. The React panels (frame) and pop-out already use a shield + window-level listeners.

## 15. App cards → main app UI now carry the item (2026-12-22)

Before: `openAppCard(appId, artifactId, courseId)` in `App.tsx` dropped `artifactId`/`courseId`, so a card's pop-out opened the app on whatever it last showed.
Now: `educationControllerAdapter.openApp(appId, {artifactId, courseId})` → controller frame `window.foundryOpenArtifact()` (new, next to `syncAllSubframes`) switches the active course and adds `activeArtifactId` to the `foundry:sim-sync` payload that is broadcast to every app frame (re-sent at 0.6 s / 2 s in case the app frame was still loading). Item selection is implemented in **Essay to Slides** (picks the presentation by id) and **Choice Board Studio** (picks the board by id); the other apps follow the **course** switch only (they have no per-item selection hook yet — each would need the same one-line `activeArtifactId` lookup in its sim-sync handler).
Verified live by calling `foundryOpenArtifact` directly: Choice Board switched between the two CS-304 boards and to the MATH-240 board; Essay selected the requested presentation. NOT verified: the full click path from a board card's pop-out button (the test board's cards are in App Mode / off-screen), and apps other than those two.

### 15b. Item selection for the remaining apps (2026-12-22)

Added the same `activeArtifactId`-first lookup to **Digital Flashcards** (deck by id), **UDL Lesson Planner** (lesson plan by id) and **Finals Study Guide** (guide by id, via a new `guideId` on each page).
Verified live: Flashcards selected three different decks by id (across courses) and the Lesson Planner selected three different plans by id. **Finals Study Guide: not verified and probably ineffective** — the frame shows the newer "Welcome Back / Study Guide Collections" workspace, not the older paged guide that the sync handler drives, so the lookup has no visible effect there (the card's own pop-out already just expands the card for this app). **Countdown** (single timer) and **Student Command Center** (no per-item selection state) follow the course switch only.

## 16. Survey Engine panel → Choice Board (2026-12-22)

The Survey Engine card's "Copy Summary" / quick-copy button (`sendToFoundryOutput`) now also posts `foundry:survey-summary` to the parent. `App.tsx` accepts it only from an iframe titled "Survey Engine Panel", then `educationControllerAdapter.sendSurveySummary()` opens the Choice Board and calls the controller's `foundrySurveySummary()`, which rides on `foundry:sim-sync` as `surveySummary`. The Choice Board's Survey tab shows a "Linked Survey Engine panel: … responses, …% completed, top themes …" line.
Verified live with a stand-in iframe posting the message (the real card needs placing on the canvas): the summary reached the controller and the Choice Board's Survey tab. NOT verified: clicking the real button on a real card. Scope: it displays the summary; it does not auto-edit board options.

## 17. Choice Board gets the Survey Engine blueprint's working parts (2026-12-22)

UI kept as is; additions inside the Choice Board app (`educationController.ts`):
- **Feed → "Suggested options from the survey"** (Survey tab): one suggestion per top survey theme (plus a short-form option if completion < 70%). **Use This** adds a *draft* option (marked `fromSurvey`, board unpublished); **Dismiss** hides it. Needs a learning goal first. Human approval stays on the Rigor Review checkbox.
- **Linter → "Wording check"** (Rigor Review tab): flags double-barreled titles (" and ") and leading words (excellent, obviously, clearly, amazing, simply, easy). **Use Fix** / **Keep Old** per finding; advisory only, never blocks approval.
- **Results → "Board results"** (Survey tab): counts each "Submit choice" per option (once per selection), per-option % bars, stored in localStorage on this device. **Save board summary** downloads `choice-board-summary.json` (boardName, version, audience, sourceSurveyId, totalChoices, per-option counts, surveyThemes, completion %), mirroring the blueprint's SummaryPayload provenance.
Verified live (direct clicks inside the frame): suggestions hidden without a goal, shown with one; Use This added the draft with survey provenance; Dismiss removed one; lint fix/keep worked; tally counted one submit, not a double click. NOT built: Flow/branching DAG, time budget, edge heatmap, AI-coded themes; Survey Engine's own DAG and "Sources" tab were left alone.

## 18. Choice Board "Flow" tab: branching routing (2026-12-22)

New **Flow** tab (between Board Builder and Rigor Review); the rest of the UI is untouched. Teachers add questions (Likert 1-5, multiple choice, short text) and rules (`always` / `at most` / `at least` / `equals` -> next question or an option). Comparisons are fixed operators, never `eval`. **Auto-build starter flow** makes a confidence question (<=2 routes to the first option, >=3 to a "which would you most like to do" choice question, then one rule per option).
- **Flow check:** loops (DFS), orphan questions (BFS from start), questions with no rules, rules pointing at removed questions/options, estimated time vs the 7:00 budget.
- **Try the path / Help me choose:** a runner on the Flow tab and (when published) at the bottom of Student Preview; it ends with a suggested option and **Use this option** (selects it). Unmatched answers end with a clear message instead of guessing.
- **Traffic:** each run is stored on this device; rules show "N% of runs".
Verified live (direct clicks in the frame): tab present; starter flow passes its own check; low confidence routed to option 1; high confidence + choice 3 and 6 routed to options 3 and 6 (an early duplicate-label bug in the starter choices was fixed by using option titles); traffic % shown; loop + orphan + dead-end detected; no-match message; rule select edit; Student Preview card and Use this option. NOT built: visual SVG graph and AI-coded themes (the editor is a list, not a drawn graph); flow is saved with the board on this device only.

## 19. Arrange in Grid (2026-12-22)

`WorkspaceArrangementEngine.gridArrangeSelected()`: tidies **selected** canvas objects (all unlocked objects only when nothing is selected) into rows/columns. Every object **keeps its size**; grouped objects move as one block; objects are centred in their cell; the block stays anchored at the selection's top-left; 48 px gaps; connectors and locked objects are skipped. One workspace transaction + one canvas history step, so ARRANGE's undo button and Ctrl+Z revert it.
Entry points: ARRANGE dropdown -> "Grid (selected items)", top **Arrange** menu -> "Arrange in Grid", and **Shift+G** (ignored while typing).
Verified live on the Sprint Brainstorm board: with 2 selected items only those two moved (others untouched, sizes unchanged), and Ctrl+Z restored them; Shift+G with nothing selected tidied every unlocked object and Ctrl+Z restored that too. Floating app windows are not part of this (they have the existing Balanced/Classroom modes). Not checked: undo via the ARRANGE panel's own undo button, and grouped objects.

## 20. Drag a Lesson Notebook page onto the canvas -> live page card (2026-12-22)

- **Notebook (`FOUNDRY-NOTEBOOK/src/components/Workspace.tsx`)**: sidebar page rows are draggable and carry an `application/x-slate-notes` payload (`provider:"notebook"`, page id, title, icon and a text snapshot). While embedded, it also posts `foundry:notebook-pages` (all pages, debounced) to Foundry on every change, and listens for `foundry:notebook-open-page` to jump to a page. `?page=<id>` is honoured on load.
- **Foundry**: `services/slateLibrary/notebookPageStore.ts` keeps a read-only text copy (localStorage `foundry.notebookPages.v1`), accepting updates only from the Lesson Notebook panel's own iframe. `SlateDocumentContentService` has a `notebook` provider; Canvas drop stores the snapshot; the card is created in Preview mode (360x300) and re-reads whenever the store changes. The card's open button opens the Lesson Notebook panel on that page.
- Card header reads **NOTEBOOK** (not NOTION): the content is Notebook's, not Notion's.
Verified live: panel open -> 3 pages synced; Notebook's real `dragstart` produced the payload; dropping it on the canvas made the card with the page text and "Tasks 0/2"; ticking a checkbox in the Notebook updated the card to "1/2" within ~2 s; the Notion-style open icon returned the Notebook to that page; the new `foundry:notebook-open-page` message switched pages. Test edits were reverted (checkbox unticked, card deleted, store cleared).
NOT verified: a physical mouse drag from the iframe to the canvas (Playwright cannot perform native cross-frame drag-and-drop; I replayed the exact payload as a drop event); cards for pages edited while the Notebook panel is closed (they show the last synced text); read-only (edits are made in the Notebook).

## 21. Lesson Notebook <-> Notion, using Slate Notes' own method (2026-12-22)

Slate Notes never keeps a Notion token in the browser: it asks the **Slate host's Notion service** (`/api/notion/health|tree|search|page|blocks`), which owns the token and cache; Foundry's `/api/education/slate-library/notion/*` just proxies it. The Lesson Notebook now does the same through its existing same-origin `/slate-api` proxy: no new credentials, packages, servers or ports; read-only.
- `FOUNDRY-NOTEBOOK/src/lib/notionBridge.ts`: health / list (tree or search) / blocks, and a Notion-block -> Notebook-block mapper (headings, paragraphs, bullets, to-dos with checked state, quotes/callouts; dividers skipped; children flattened).
- `components/NotionNavSection.tsx` (sidebar, under "New page"): "Notion - via Slate Notes" with a status chip, search, and the page list. Clicking a page brings it in as a new Notebook page (a "From Notion" column plus an empty "My notes" column) tagged `page.notion = {id,url,syncedAt}`; clicking it again opens the existing one (no duplicates). "Re-sync" re-reads it (asks first; replaces only the "From Notion" column; "My notes" kept) and a link opens the page in Notion.
Verified live inside the Lesson Notebook panel: status DEGRADED (Slate host reports best-effort search), 50 Notion pages listed, search "bets" returned matches, importing "bets" made a page with 29 blocks (headings and text mapped), re-click did not duplicate, Re-sync button appeared. The test page was then deleted (Notebook back to its 3 pages).
NOT verified: Re-sync confirm flow, to-do check state from Notion (no to-dos on the test page), Notion pages with nested tables/images (those blocks are skipped or flattened as text), the Notebook run outside the Foundry panel. Combined with section 20, an imported Notion page can also be dragged onto the canvas as a NOTEBOOK card.

## 22. Notebook page drag-and-drop: backup path (2026-12-22)

Finding: in the automated browser a real mouse drag from the Notebook iframe fires `dragstart`/`dragend` inside the iframe but the parent page receives **no** `dragenter/over/drop` (same-frame drags work). I cannot tell whether a real Chrome behaves the same, so the drop no longer depends on it.
Fix: the Notebook row also posts `foundry:notebook-drag` (start payload; end position via `onDragEnd`). `notebookPageStore.ts` listens (only to the Lesson Notebook panel's own iframe); on `end` it waits 150 ms and, **only if no native drop arrived**, replays the payload as a `drop` on `#infinite-canvas-viewport` at the end point (frame rect + client coords) - the same `handleDrop` path. Dropping onto another floating panel or back onto the Notebook inserts nothing.
Verified live (messages sent from inside the real iframe with frame-relative coords, as the spec defines `dragend` clientX/Y): empty-board drop inserted one NOTEBOOK card; drop on the Teacher panel inserted nothing; a drag with a native drop did not double-insert. Test card removed.
NOT verified: a physical mouse drag in a real browser. Caveat: the automation harness reports `dragend` coords as page coords instead of frame-relative, so a harness-driven drag lands at the wrong place; real Chrome follows the spec. If a real drag places the card at an odd position, tell me where it landed and I will adjust the coordinate conversion.

## 23. Notebook page drag-and-drop: pointer-based drag (2026-12-22)

Root cause (from the user's screen recording plus a controlled test): the Lesson Notebook runs in a **cross-origin iframe** (3212 inside 3210). In Chromium a native HTML5 drag that starts in a cross-origin iframe never delivers `dragenter/dragover/drop` to the parent page, so the board showed the red "no drop" cursor for **any** drag out of the panel (the Knowledge Base file drag in the recording did the same). A same-origin or `srcdoc` iframe worked; the sandbox attribute was not the cause. `dragend` coordinates from such a drag were also wrong (the diagnostic note in the recording read "released at (1395, 639)" for a release near the left of the board), so the section 22 fallback could not place the card.
Fix: the Notebook sidebar row no longer uses native drag. It uses a pointer drag with pointer capture (6 px threshold, so a plain click still opens the page; Escape cancels; the click after a drag is swallowed) and posts `foundry:notebook-drag` `start`/`move`/`end`/`cancel` with frame-relative coordinates. FOUNDRY (`notebookPageStore.ts`) accepts them only from the Lesson Notebook panel's own iframe, draws a ghost under the pointer ("Release to add to the board" / "Drag onto the board"), converts coordinates with the iframe rect and scale, and on release over the board replays the payload as a `drop` on the canvas so the existing `handleDrop` inserts the NOTEBOOK card. Released over a floating panel or off the board: nothing is inserted and a short note says to use the board. The section 22 debug notes are gone.
Verified live with real mouse input (Playwright pointer events, which cross the iframe boundary): ghost followed the pointer and read "Release to add to the board"; release on empty board inserted one NOTEBOOK card near the release point (card placed by the existing drop code); release over the Teacher panel inserted nothing and showed the note; plain click opened the page and inserted nothing; Escape mid-drag removed the ghost and inserted nothing. Test card and stored pages removed.
NOT verified: a physical mouse in the user's own browser (the recording showed their failure, I have not seen their retry); touch/pen; dragging the Knowledge Base files, which still use native drag and are unaffected by this fix.
Side finding: the Playwright test profile once held a saved window layout with the Lesson Notebook at 120x120 (it reopened as a tiny box until I cleared `foundry-window-layout-v1`). I could not tell what wrote it; if the Notebook ever reopens tiny for you, clearing that key resets it.

## 24. Notion list items can be dragged onto the board too (2026-12-22)

The pointer-drag from section 23 is now a shared helper (`FOUNDRY-NOTEBOOK/src/lib/foundryDrag.ts`, `startFoundryDrag`) used by the Notebook page rows and by the "Notion - via Slate Notes" list. Dragging a Notion item sends the same payload Slate Notes uses (`provider: "notion"`, page id, title, URL, emoji icon), so the board inserts a normal NOTION document card (live content through the existing Notion card path). Click still brings the page into the Notebook; a drag does not (no Notebook page is created).
Verified with real mouse input: ghost read "Release to add to the board"; dropping "Scribble Desk" on empty board added one NOTION card with its content at the drop point and left the Notebook at 3 pages; dropping "Slate Coding" (already on the board) added nothing and the board said "Document already on this board" (existing duplicate guard). Test card removed.
NOT verified in the user's own browser; Notion pages whose content the host cannot read (degraded Notion) will show the card's existing "content unavailable" state. A "NOTEBOOK Social Manager" card already on the board came from an earlier drag test on the user's side and was left alone.
