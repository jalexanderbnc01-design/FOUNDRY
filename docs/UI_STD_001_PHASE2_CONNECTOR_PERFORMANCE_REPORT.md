# FOUNDRY — UI-STD-001 Phase 2: Connector Dragging Performance & Smooth Rendering

**Date:** 2026-12-18
**Status:** Implemented, built, deployed to managed runtime :3210; persistence behavior verified end-to-end (8/8). Live FPS measurement is a manual step (see §7).

---

## 1. Identified performance bottlenecks (diagnosed before modifying code)

Code-path analysis of `Canvas.tsx`, `ElementView.tsx`, `useRealtimeBoard.ts`, and `server.ts` identified five concrete causes:

| # | Bottleneck | Evidence |
|---|---|---|
| 1 | **SQLite write per pointermove** | `useRealtimeBoard.updateElement/batchUpdateElements` sent a WS event on every move (even with `recordHistory=false`); `server.ts` `element:update`/`elements:batch_update` handlers called `boardStore.updateElement/batchUpdateElements` (SQLite upsert) per message — 60+ disk writes/sec per dragged element, plus revision-counter inflation per move. |
| 2 | **Connector line visually lagged** | The visible connector path carried `className="transition-all …"`. Chrome transitions the SVG `d` attribute, so lines animated toward their target instead of tracking the pointer in the same frame — the visible "delayed movement / temporary detachment". |
| 3 | **Full element-tree re-render per frame** | `ElementView` was not memoized; Canvas passed a new `allElements` array identity and new inline arrow-function props every render, so every card and connector re-rendered on every pointermove. |
| 4 | **O(C×N) endpoint resolution** | Each connector resolved bound endpoints with `allElements.find()` per bound endpoint per render. |
| 5 | **Redundant per-move work** | Drag handlers did per-item `elements.find` scans and maintained an `activeTransforms` **state** mirror on top of the elements state that was already updated in the same handler (`onUpdateElement(…, false)`), forcing an extra full-list recompute (`effectiveElements`) per move. |

## 2. Files changed

| File | Change |
|---|---|
| `FOUNDRY/src/components/ElementView.tsx` | Connector rendering extracted into exported memoized `ConnectorView` (props: element + resolved bound elements only); visible path has **no CSS transition**; `ElementView` wrapped in `React.memo`; `allElements` prop and O(N) `find` resolution removed |
| `FOUNDRY/src/components/Canvas.tsx` | Renders `ConnectorView` for connector elements with bound elements resolved from a new `elementById` Map (O(1)); stable `useCallback` handlers (`handleStartEditing`, `handleUpdateContent`, `handleDeleteElement`, `handleDuplicateElement`, `handleOpenSourceModal`) with an `elementsRef` mirror; drag move/resize/rotate handlers and mouse-up commit use `elementById.get()` instead of `Array.find`; redundant `setActiveTransforms` state mirror removed from the 4 drag branches (ref mirror kept for `getEffectiveElement`) |
| `FOUNDRY/src/hooks/useRealtimeBoard.ts` | Transient updates (`recordHistory=false`) now send `transient: true` in the network event |
| `FOUNDRY/server.ts` | `element:update` / `elements:batch_update` handlers: when `transient` → broadcast to peers only; **no** server-state merge, **no** revision bump, **no** SQLite write. Committed updates (incl. `operation:apply` on pointer release) behave exactly as before |

## 3. Optimizations implemented

1. **Persistence/network:** drag moves are ephemeral — broadcast live to peers, never persisted. Final position persists exactly once on pointer release via the existing `operation:apply` commit. Revision counters no longer inflate during drags (also removes a latent false-conflict risk at commit).
2. **Same-frame connector tracking:** no CSS transition on the connector path — geometry updates in the same frame as the pointer.
3. **Targeted re-renders:** memoized `ConnectorView` re-renders only when its own element or a bound element changes; memoized `ElementView` with stable callbacks skips re-render for unchanged cards. Only connectors affected by the moving element require live geometry updates.
4. **O(1) lookups:** `elementById` Map replaces per-item `Array.find` scans in all hot drag paths.
5. **No architecture replacement:** the existing connector engine, binding model, relationship types, line/arrowhead styles, saved board data, undo/redo (operation-based commits untouched), and persistence system are all preserved.

## 4. Measurements

**Structural (measured by code-path analysis):**

| Metric | Before | After |
|---|---|---|
| SQLite writes during a drag | 1 per pointermove per element (60+/sec) | 1 per drag (on pointer release) |
| Revision bumps during a drag | 1 per pointermove | 0 (commit bumps once) |
| Connector endpoint resolution | O(N) `find` per bound endpoint per render | O(1) Map lookup |
| Re-renders during a drag | entire element tree per frame | dragged elements + their attached connectors only |
| Connector path CSS transition | `transition-all` (animated `d`) | none (same-frame update) |

**Runtime (measured end-to-end on the managed :3210 runtime, disposable board):**

| Check | Result |
|---|---|
| Non-transient update persists | PASS (stored x=100) |
| Single transient update NOT persisted | PASS (storage unchanged) |
| 25 transient drag moves NOT persisted | PASS (storage unchanged) |
| Final commit persists | PASS (stored x=500) |
| Transient batch NOT persisted | PASS |
| Disposable board cleanup | PASS |
| **Total** | **8/8 passed** |

**Not measured (honestly reported):** Drag FPS, frame-time percentiles, pointer-to-render delay, and memory growth could not be captured on this Windows host (no browser input/screenshot/JS-execution capture available). No FPS numbers are claimed. See §7 for the operator measurement procedure.

## 5. Actual UI test results

- `tsc --noEmit`: clean.
- Production builds (vite + esbuild): successful; deployed via managed `POST /api/foundry/restart`; :3210 LIVE and healthy.
- Served bundle verified to contain the new client code (new asset hash, `transient` flags, `ConnectorView`/`ElementView` display names).
- Persistence behavior: 8/8 automated checks passed against the live server (table above).
- Interactive browser tests (connector following a dragged card, resize, multiple connectors, zoom levels 25–200%, undo/redo, reload persistence) are **manual steps for the operator** — they cannot be automated on this host. They are **not** marked passed.

## 6. Remaining defects or limitations

- Live FPS/frame-time measurement and before/after recordings pending operator verification (§7).
- Multi-peer live-follow behavior during drags is preserved (transient broadcasts still sent), but was not tested with a second connected client on this host.
- Carried known issues (unchanged by this phase): connector restyle-on-reuse persistence quirk; relationship *records* not covered by undo/redo (element moves are); Restricted-vs-Missing Notion ambiguity.
- Magnetic edge snap points and obstacle-aware routing are deferred to later phases per the brief and were not touched.

## 7. Operator measurement procedure (for live FPS verification)

1. Open `http://localhost:3210` in a browser with DevTools open (Performance panel).
2. Create a board with ~25 elements and several connectors attached to one card.
3. Start a DevTools recording, then drag the connected card slowly across the canvas at 100% zoom; repeat at 25/50/150/200% zoom (StatusBar zoom controls).
4. Record: average/low-percentile FPS, average/95th-percentile frame time, and observe that only the dragged card and its attached connectors update while unrelated cards/connectors stay static.
5. On pointer release, confirm the board persists (reload restores positions) and undo (Ctrl+Z) restores the pre-drag position.
6. Capture before/after screenshots or recordings if desired; attach them to this report.

## 8. Deployment status

**Deployed and live on the managed Foundry runtime :3210** (restarted via `POST /api/foundry/restart` on the Slate host :3002; host itself unchanged). Health check OK; persistence test 8/8 against the live runtime.
