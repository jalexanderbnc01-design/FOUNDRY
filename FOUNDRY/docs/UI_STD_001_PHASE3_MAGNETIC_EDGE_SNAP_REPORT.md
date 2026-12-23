# FOUNDRY — UI-STD-001 Phase 3: Magnetic Edge Snap Points

**Date:** 2026-12-18
**Status:** Implemented, built, deployed to managed runtime :3210. Attachment math verified (14/14 unit tests); Phase 2 persistence re-verified (8/8). Interactive browser tests are manual (see §6).

---

## 1. Existing connector system (inspected before changes)

| Aspect | Finding |
|---|---|
| Endpoint/binding storage | `BoardElement.startBinding/endBinding: { elementId, anchor }` on the connector element; free endpoints stored as `startPoint/endPoint` |
| Element boundaries | `getAnchorPoint(element, anchor)` — top/right/bottom/left/center edge midpoints (rotation-aware) |
| Follow moved/resized elements | `ConnectorView` derives endpoints from bound elements every render (Phase 2 memoized) |
| Save/restore | Connectors are ordinary board elements persisted via the operation-based commit path |
| Phase 2 paths | Transient drag updates are broadcast-only (no SQLite); pointer-release commit persists once |
| Existing anchor choice | `getNearestAnchor` at creation — a **fixed** edge chosen at drop time |

## 2. What was added

### Edge snap points
- Five snap dots (top/right/bottom/left/center) render on compatible elements while creating a connector or dragging an existing endpoint.
- Constant screen size at any zoom (radius ÷ zoom); hover margin is 20 **screen** px at every zoom level.
- The currently targeted point is highlighted (larger, accent fill); dots are `pointer-events: none` so they never block card buttons, text selection, or other tools.

### Automatic vs fixed attachment
- `AnchorPosition` gains `"auto"`: the endpoint sits on the edge of the bound element **facing the connected element** (center-to-center dominant axis) and re-resolves continuously as either element moves or resizes.
- Explicit edges (top/right/bottom/left/center) remain **fixed** — all pre-Phase-3 boards keep their stored behavior on load (verified by unit test).
- New connectors bind **fixed** to the edge the user drops on; switching to Auto is a deliberate choice in the PropertiesPanel.
- Shared helpers: `resolveAutoAnchor`, `getElementCenter`, `resolveConnectorEndpoints`; the previously-stub `getConnectorEndpoint` now resolves `auto` — which also corrected render-time culling (`visibility.ts`).

### Detach / reconnect
- Selecting a connector shows two endpoint handles (constant screen size). Dragging a handle starts an endpoint drag with live snap preview.
- Release near an element → attaches (binding stored); release on empty canvas → detaches (free endpoint kept at drop point).
- The commit is a **single history-recorded update** → undo/redo restores bindings; the change persists through the existing commit path. Self-loops (both ends on one element) are prevented.

### Attachment controls (PropertiesPanel)
- Selecting a connector shows an **ATTACHMENT** section: per-endpoint **Auto** toggle and fixed edge buttons (T/R/B/L), with the bound element's name. Updates use the existing history-recorded update path.

## 3. Changed files

| File | Change |
|---|---|
| `FOUNDRY/src/types.ts` | `AnchorPosition` += `"auto"` |
| `FOUNDRY/src/utils/canvasMath.ts` | `resolveAutoAnchor`, `getElementCenter`, `resolveConnectorEndpoints`; `getConnectorEndpoint` implemented (auto resolution) |
| `FOUNDRY/src/components/ElementView.tsx` | `ConnectorView` resolves endpoints with auto support |
| `FOUNDRY/src/components/Canvas.tsx` | Snap dots, zoom-aware hover margin, `move_connector_endpoint` drag mode, endpoint handles, detach/reconnect commit |
| `FOUNDRY/src/components/PropertiesPanel.tsx` | ATTACHMENT section (Auto + fixed edges per endpoint) |
| `FOUNDRY/server.ts` | Server `BoardElement` anchor type widened to include `"auto"` (type-only) |

## 4. Runtime results

| Check | Result |
|---|---|
| `tsc --noEmit` | PASS — clean |
| Production build (vite + esbuild) | PASS |
| Deployment to managed :3210 | PASS — LIVE, health OK, served bundle contains Phase 3 code |
| Attachment math unit tests | **PASS 14/14** — auto edge selection (4 directions + diagonal), fixed-edge preservation, move re-resolution (auto flips edges when the other card moves), resize re-resolution, legacy free-connector compatibility |
| Phase 2 persistence regression test | **PASS 8/8** — no regression from the server type change |

## 5. Acceptance tests

| Test | Expected | Result |
|---|---|---|
| Connect to each edge | Endpoint snaps to the selected edge | **BLOCKED (manual)** — logic verified by unit tests (fixed edges resolve exactly); click-through needs a browser |
| Move a connected card | Endpoint stays attached | **BLOCKED (manual)** — derivation verified by unit tests; visual check needs a browser |
| Resize a connected card | Endpoint remains correctly aligned | **BLOCKED (manual)** — unit test PASS (resize re-resolution) |
| Move a card in automatic mode | Appropriate edge updates | **BLOCKED (manual)** — unit tests PASS (auto flips edges on move) |
| Move a card in fixed mode | Chosen attachment remains fixed | **BLOCKED (manual)** — unit test PASS (fixed ignores toward) |
| Reconnect an endpoint | New binding works and persists | **BLOCKED (manual)** — commit path uses the existing history-recorded update |
| Zoom and pan | Snap points and endpoints remain accurate | **BLOCKED (manual)** — constant-screen-size math implemented; visual check needs a browser |
| Undo and redo | Bindings restore correctly | **BLOCKED (manual)** — commit is a single recorded operation |
| Reload an older board | Existing connectors remain intact | **PASS (logic)** — explicit anchors unchanged; unit test confirms legacy behavior preserved |
| Delete a connector | Connected elements remain untouched | **BLOCKED (manual)** — no changes to delete flow |

**Phase 2 live verification (brief §5):** also **BLOCKED (manual)** — no FPS baseline was captured in Phase 2 (no browser capture on this host), and interactive drag testing could not be automated here. The server-side persistence test (8/8) does not by itself prove client behavior, as the brief notes. Operator procedure: drag one card with multiple attached connectors at 25/50/100/150/200% zoom, save/reload, undo/redo, and confirm transient updates reach a second connected view while the final position persists after reload/reconnect.

## 6. Remaining limitations

- Interactive UI verification pending on the operator's browser (snap-point clicking, handle dragging, zoom behavior, undo/redo of rebinding, second-view transient sync).
- Automatic mode chooses edges by dominant center-axis; diagonal layouts resolve to horizontal edges — intentional, documented in `resolveAutoAnchor`.
- Obstacle-aware routing is deferred to Phase 4 as instructed; snap points and attachments are preserved for it.
- No screenshots/recordings could be captured on this Windows host.

## 7. Deployment status

**Deployed and live on the managed Foundry runtime :3210** (managed restart via Slate host :3002; host unchanged). Health OK; attachment math 14/14; Phase 2 persistence 8/8.
