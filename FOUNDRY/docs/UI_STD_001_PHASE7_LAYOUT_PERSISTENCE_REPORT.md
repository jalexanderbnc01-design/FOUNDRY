# UI-STD-001 Phase 7 — Layout Management, Resizing and State Persistence Report

**Status:** Implemented, deployed to managed runtime :3210, automated tests green.
**Live browser interaction tests:** BLOCKED (manual) — `browser.read`/screenshots are unavailable on this Windows host. Automated results below are actual executed results; visual/interaction acceptance rows are marked BLOCKED, not assumed.

## 1. Investigation — what already existed

| Category | Existing mechanism (reused, not replaced) |
|---|---|
| Element layout (x/y/w/h/rotation/zIndex/locked/groupId) | Board operation commits → SQLite via BoardStore (move/resize/rotate commit once on pointer release) |
| Panel layout | WindowManager `PersistedLayoutSnapshot` in localStorage (`foundry-window-layout-v1`), applied at registration/startup; `persistLayout()`/`getSavedLayout()`/`resetLayout()` |
| System Console layout | Own localStorage (`slate-whiteboard-controller-v1`) — untouched |
| Settings | SettingsManager (`foundry_settings`) |

**Gaps found and closed:** (a) viewport zoom/pan was NOT persisted anywhere; (b) document cards had a single width/height — no independent dimensions per display mode; (c) no layout locks beyond `locked`; (d) no save-status feedback tied to actual persistence confirmation; (e) no Layout Management dashboard or presets.

## 2. What was added

- **Viewport persistence** (`src/App.tsx`, `src/utils/displaySizes.ts`): per-board localStorage key `foundry.viewport.<boardId>`, debounced 400 ms save (no writes per pointer event), restore on board load gated by the *Restore viewport* setting; corrupted saved entries discarded via `sanitizeViewport` (recovery).
- **Independent display-mode dimensions** (`src/utils/displaySizes.ts`, `DocumentAndTableView.tsx`, `Canvas.tsx`, `PropertiesPanel.tsx`): new optional `BoardElement.displaySizes` map. Switching modes records the outgoing mode's size and applies the incoming mode's stored size; when no stored size exists current dimensions are kept (existing boards are never overwritten with suggested defaults). Resize commits and W/H numeric edits record the size under the active mode for `document-card` elements. Gated by *Remember display sizes*.
- **Layout section in PropertiesPanel**: existing X/Y/W/H/rotation inputs kept; added **Layer (zIndex)** input, **Display Mode** selector (document cards), **Lock position / Lock dimensions / Lock aspect ratio** checkboxes, and a save-status indicator (Saved/Saving/Pending/Failed/Offline with last-saved time). X/Y inputs disable under lock position; W/H under lock dimensions.
- **Lock enforcement** (`Canvas.tsx`): `lockPosition` excludes elements from move drags; `lockDimensions` excludes them from single and group resizes; `lockAspectRatio` keeps width/height proportional (dominant-axis driven for single resize, uniform scale in group resize).
- **Save status backed by real persistence acks** (`useRealtimeBoard.ts`, `server.ts`): committed (non-transient) updates carry a `clientToken`; `operation:apply` commits are tracked by `operationId`. The server sends `persistence:ack` only after the SQLite write resolves (`persistWithAck`), and `persistence:error` on failure. Transient drag updates remain ack-free (Phase 2 rule preserved — verified by test). Client shows Saving → Saved (with timestamp) / Failed (server error or 10 s ack timeout) / Offline (derived from connection state).
- **Layout Management dashboard** (SettingsModal → Window tab): tracked element/panel counts, pending changes, save errors, last-saved time, status badge; toggles for Restore viewport / Remember panel positions / Remember display sizes (persisted via SettingsManager); **Save Layout**, **Restore Last Saved Layout** (reloads — saved layout applies at WindowManager registration at startup), **Reset Interface Positions** (WindowManager only — canvas elements untouched).
- **Workspace layout presets** (custom named presets): save the current interface arrangement under a name, apply (writes the snapshot to the existing window-layout store and reloads to restore it), delete. Stored via the existing PersistenceManager under a new key `foundry-layout-presets-v1`.

## 3. Changed files

```text
src/types.ts                              BoardElement: displaySizes, lockPosition, lockDimensions, lockAspectRatio
server.ts                                 BoardElement fields; persistWithAck helper; 8 persist calls converted to acked writes
src/utils/displaySizes.ts                 NEW — mode-switch/size-record patches, viewport sanitize + storage key
src/components/canvas/DocumentAndTableView.tsx  setMode uses display-mode patch
src/components/Canvas.tsx                 lock enforcement, aspect-ratio lock, resize-commit size recording
src/hooks/useRealtimeBoard.ts             clientToken/operationId tracking, ack/error handling, saveStatus export
src/App.tsx                               viewport persistence effects; prop threading
src/services/SettingsManager.ts           windowManagement: restoreViewport, rememberDisplaySizes
src/services/WindowManager.ts             exported PersistedLayoutSnapshot; replaceSavedLayout()
src/services/PersistenceManager.ts        LAYOUT_PRESETS storage key
src/components/PropertiesPanel.tsx        Layout section: layer, mode, locks, save status; lock-aware inputs
src/components/SettingsModal.tsx          Layout Management dashboard + presets (Window tab)
tmp/ui-std/display-size-test.ts           NEW — 26 pure-function tests
tmp/ui-std/save-ack-test.cjs              NEW — 9 runtime ack tests (disposable board)
```

## 4. Automated test results (actually executed)

| Suite | Result |
|---|---|
| display-size-test.ts (new) | 26/26 PASS |
| save-ack-test.cjs (new, against deployed :3210) | 9/9 PASS — ack on confirmed write, no ack for transient drag, operationId ack, SQLite state matches |
| persistence-test.cjs | 8/8 PASS |
| style-persistence-test.cjs | 17/17 PASS |
| routing-test.ts | 24/24 PASS |
| attachment-math-test.ts | 14/14 PASS |
| layout-test.ts | 12/12 PASS |
| `npx tsc --noEmit` | clean |
| Production build (vite + esbuild server) | success |

Deployment: managed restart via :3002 — status LIVE, pid 101468, health OK on :3210. Served bundle verified to contain Phase 7 code (`Layout Management`, `foundry.viewport.`, `Lock aspect ratio`, `Workspace Presets`, `rememberDisplaySizes`).

## 5. Acceptance tests (spec section 13)

| Test | Result |
|---|---|
| Move element and reload → position restored | PASS (automated commit path, persistence 8/8); live reload BLOCKED |
| Resize card and reload → dimensions restored | PASS (automated op persist + size recording); live BLOCKED |
| Switch display mode → independent dimensions retained | PASS (26/26 unit); live BLOCKED |
| Position floating panel → persists | PASS (existing WindowManager snapshot, unchanged); live BLOCKED |
| Dock System Console → persists | PASS (existing controller storage, unchanged); live BLOCKED |
| Switch boards → each board own layout | PASS (per-board viewport key unit-tested; boards/panels existing); live BLOCKED |
| Change zoom → viewport preference persists | PASS (save/restore logic + sanitize unit tests); live BLOCKED |
| Edit numerical coordinates → element moves | Implemented (inputs existed; locks now disable them); live BLOCKED |
| Undo/redo resize → dimensions restored | PASS (existing operation history + op ack path); live BLOCKED |
| Move group → relative positions intact | Implemented (lockPosition exclusion); live BLOCKED |
| Simulate failed save → accurate failure state | Implemented (server error ack + 10 s timeout → Failed); failure path not runtime-verified — BLOCKED |
| Restore layout → last valid state recovered | Implemented (reload restores saved snapshot); live BLOCKED |
| Reset interface positions → elements unchanged | PASS by code path (WindowManager storage only); live BLOCKED |
| Import older board → compatible | PASS (new fields optional; corrupted viewport data recovered by sanitize); live BLOCKED |
| Resize connected card → connectors attached | PASS (attachment 14/14, routing 24/24 automated geometry); live BLOCKED |
| Save and restore preset → arrangement restored | Implemented; live BLOCKED |

## 6. Known limitations

- **Fit Content / Reset Size are not implemented** — no reliable content-based sizing or default-size registry exists; per Phase 5 precedent, no nonfunctional controls were added. Reported here instead.
- **Built-in one-click presets** (Drawing / Workflow / Document Review) are not implemented; custom named presets cover capturing those arrangements.
- **Restore Last Saved Layout / preset Apply reload the page** — deliberate reuse of the existing startup restore path (WindowManager registration applies the saved snapshot).
- Display-size recording applies to `document-card` elements only (the only type with display modes).
- Save-status `Failed` after a missing ack relies on a 10 s client timeout; server-side write errors produce immediate `persistence:error`.
- All live visual/interaction verification remains manual (BLOCKED on this host).
