# Plan: "Open lesson notebook" / "Open assignment notebook" as one floating workspace panel

Status: **PLAN ONLY — nothing implemented.** Date: 2026-12-21.

Decisions already made: both menu items use the **same** panel · the panel **floats over the canvas** · its **position (and size) is remembered**. The panel embeds the **real FOUNDRY Notebook app** (no duplicate editor).

## 1. Today

`src/components/EducationAppsMenu.tsx`:
- `openNotebook(ref)` (line ~104) calls `bridge.openApp("foundry-notebook", { courseId })`, which asks the Slate host to open a **separate Slate window** ("FOUNDRY NOTEBOOK"), then sends `SLATE_EDU_OPEN_NOTEBOOK { ref: { courseId, lessonId | assignmentId } }` with retries at 0 / 1.5 / 4 s.
- "Open lesson notebook" → `openNotebook({ lessonId })`; "Open assignment notebook" → `openNotebook({ assignmentId })`.
- The Notebook only accepts `SLATE_*` / `FOUNDRY_EDU_*` packets whose `event.source` equals its own parent window (`lib/slateEduBridge.ts: validIncoming`). Inside a FOUNDRY panel its parent **is FOUNDRY**, so FOUNDRY posting to the iframe directly passes that check — Notebook needs no change.

## 2. Existing pattern to reuse (no new window system)

`StickyNotesPanel.tsx` / `SlateNotesLibraryPanel.tsx` already do exactly this:
`windowManager.register({ windowId, appId, title, displayMode: "floating", position, size, resizable, draggable, zIndex: FOUNDRY_Z_LAYERS.floatingWorkspaceMin + n })`, using `windowManager.getSavedLayout()?.windows?.[id]` for saved position/size/minimized state, `windowManager.mount(...)` callbacks, and `windowManager.open/close/minimize/restore`. Layout persistence (`persistLayout`, key `STORAGE_KEYS.WINDOW_LAYOUT`) is built in, so **remembering position/size comes for free**.

## 3. Design

New component `src/components/LessonNotebookPanel.tsx`, mounted next to `<StickyNotesPanel />` in `App.tsx` (~line 2836):

1. **Window**: `windowId "lesson-notebook"`, `appId "lesson-notebook"`, title "Lesson Notebook", floating, default 520×680 at the right side of the canvas (below the header, clamped to the viewport), `resizable/draggable: true`, `visible:false` until opened. Saved bounds restored via `getSavedLayout()`. Register the app in `ApplicationRegistry` (category education, `displayModes: ["floating"]`, capabilities open/close/focus/minimize/restore/drag/resize) so it shows in the app lists and diagnostics.
2. **Body**: title bar (drag handle, minimize, close, small "Open in Slate window" fallback link) + `<iframe title="FOUNDRY Notebook" src=… sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals">`.
3. **Notebook URL**: ask the Slate host `GET /slate-api/api/foundry-notebook/status` (starts nothing) and, if not running, `POST …/start` through the same API the Slate window uses (`ensure()` in `SlateFoundryNotebookWindow.js`); use the returned `url` (e.g. `http://127.0.0.1:3212`). Standalone FOUNDRY with no Slate host → fallback (§5).
4. **Context hand-off**: a small module `lessonNotebookController` (or events) with `open({ courseId, lessonId?, assignmentId? })`:
   - show/restore the panel (create the iframe on first use; keep it mounted afterwards so the Notebook state survives hide/minimize),
   - on the iframe `load` (and again at 1.5 s / 4 s like today) post `{ type: "SLATE_EDU_OPEN_NOTEBOOK", ref: { courseId, ...ref }, sourceAppId: "foundry-studio" }` to `iframe.contentWindow` with the Notebook's origin as `targetOrigin`,
   - if the panel is already open with another ref, send the new ref (Notebook switches page) and flash the title.
5. **Menu wiring** (`EducationAppsMenu.tsx`): both `openNotebook({ lessonId })` and `openNotebook({ assignmentId })` call `lessonNotebookController.open(...)` instead of `bridge.openApp("foundry-notebook")`. Keep `bridge.openApp` only in the fallback path. "Share course reference with Notebook" keeps its current behaviour (it targets Notebook through the bridge); optionally later also route to the panel.
6. **Layout fit**: start the Notebook with its sidebar collapsed when the panel is narrower than ~560 px (send `{ type: "SLATE_EDU_PANEL_HINT", compact: true }` or use Notebook's existing `sn-reading-prefs`/sidebar toggle; check what Notebook already exposes before adding anything). No Notebook change unless that check shows none exists.
7. **Z-order & overlaps**: use `FOUNDRY_Z_LAYERS.floatingWorkspaceMin + 4`; participates in the same `foundry:interface-layout-changed` event and `windowManager.refreshAutoPlacement()` as the other panels so it avoids the AI Chat pop-out/Teacher dropdown placement logic.

## 4. Persistence

- Position, size, minimized/open state: `windowManager` layout snapshot (existing).
- Last opened ref: `sessionStorage["foundry.lessonNotebook.lastRef"]` so reopening the panel restores the last lesson/assignment (cleared on course change).
- No academic records are written by this feature; the Notebook handles its own pages.

## 5. Fallbacks and failure states

| Situation | Behaviour |
|---|---|
| Slate host present, Notebook not running | panel opens with "Starting Notebook…" placeholder, then loads; retry button if start fails |
| Notebook unreachable / start fails | panel shows an unavailable card with **Retry** and **Open in Slate window** (old behaviour: `bridge.openApp` + `SLATE_EDU_OPEN_NOTEBOOK`) |
| No Slate host (standalone FOUNDRY) | skip the panel and use the existing bridge call; if no bridge, show a toast "Notebook not available in standalone mode" |
| Iframe blocked / CSP | same unavailable card |
| No `courseId` | menu items already disabled; keep |

## 6. Verification (after implementation)

1. In Slate: open "Open lesson notebook" → floating panel appears with the lesson page; no extra Slate window opens.
2. Drag/resize, reload FOUNDRY → panel returns at the same place and size.
3. "Open assignment notebook" while open → same panel, assignment page; no second panel.
4. Minimize/close/reopen keeps Notebook state; close FOUNDRY Notebook server → unavailable card + Retry.
5. Standalone FOUNDRY (3210 only) → fallback path, no errors in console.
6. Screenshots at 1280 and 2000 px; confirm no overlap with AI Chat pop-out, Teacher dropdown, bottom bar.
7. `npm run build` clean, no new console errors; existing `SlateNotesLibraryPanel`/`StickyNotesPanel` unaffected.

## 7. Work order

1. Registry entry + `LessonNotebookPanel` shell (window, title bar, placeholder).
2. Notebook URL resolution + start/retry.
3. Iframe + context hand-off + retries.
4. Wire both menu items; keep fallback.
5. Persistence of last ref; compact-sidebar hint (only if Notebook already supports it).
6. Browser verification + screenshots in `E:\slate\review-evidence\`.

## 8. Risks / open checks

- Notebook served by Slate on `127.0.0.1:3212` — origin and `allow-same-origin` sandbox warnings already exist for the Slate window; the panel uses the same attributes.
- Slate's managed-app API path from inside FOUNDRY (`/slate-api/...`) must be confirmed reachable from the main FOUNDRY window (it is used by Notebook itself for education APIs).
- If Notebook sends receipts (`FOUNDRY_EDU_DELEGATION_ACK`) to its parent, FOUNDRY must ignore or forward them; confirm no handler conflicts.
- Two Notebook instances (this panel and an already-open Slate window) are possible; decide whether opening the panel should close/focus the Slate window (suggest: focus the existing Slate window if open, otherwise open the panel).
