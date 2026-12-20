# FOUNDRY — UI-STD-001 Phase 4: Intelligent Connector Routing

**Date:** 2026-12-18
**Status:** Implemented, built, deployed to managed runtime :3210. Routing algorithm verified (24/24 unit tests, measured ~1ms avg with 40 obstacles). Interactive browser tests remain manual (see §6).

---

## 1. Current routing system (inspected)

- `getConnectorPath(start, end, style)` — straight / curved (Bezier) / orthogonal (simple mid-X dogleg). No obstacle awareness.
- Endpoints derive from Phase 3 bindings (`resolveConnectorEndpoints`, auto/fixed anchors).
- Phase 2: memoized `ConnectorView`, transient drag updates broadcast-only, commit persists once.
- Phase 3: snap points, endpoint handles, auto/fixed attachment.

## 2. What was added

### Obstacle-aware routing (`routeOrthogonalAvoid`)
1. **Direct candidates first** — L-shape (H→V), L-shape (V→H), and mid-X dogleg; the first candidate clear of all obstacles (with clearance) wins — no unnecessary detours.
2. **Grid A*** — 4-directional A* over a coarse adaptive grid (capped at ~110 cells per axis). A cell is blocked if its **whole square** overlaps a padded obstacle, so segments between adjacent free cells can never clip an obstacle. Start/end cells are forced free.
3. **Validated connections** — start/end connect to the cell path with axis-aligned segments, inserting a corner when the direct connection would be diagonal or blocked.
4. **Connected elements** are included as slightly-shrunk obstacles (−2px) so routes never cross through the attached cards while their edge attachment points stay reachable.
5. **Fallback** — when no route exists (e.g., start walled in), the function returns null and the connector renders with its direct path: predictable, visible, editable.

### Rounded orthogonal rendering (`roundedOrthogonalPath`)
Waypoints render as an SVG path with quadratic rounded corners (radius clamped to half the shorter adjacent segment). Arrowheads, hit area, selection highlight and labels work unchanged.

### Routing mode (opt-in per connector)
- New optional `routing: "direct" | "avoid"` on connectors. Absent = existing behavior — **all old boards and connectors are unchanged**.
- **New workflow connectors default to `routing: "avoid"`** (RelationshipEngine) — rounded orthogonal lines as the proposed default.
- **PropertiesPanel → Routing** toggle (Direct / Avoid obstacles) in the connector section.

### Responsive during dragging
- `connectorRoutes` memo with a signature cache: **lightweight direct route while dragging**, **refined obstacle route after release**.
- Cache keyed by connector id + input signature (endpoints + obstacle rects) keeps unaffected connectors' `routePoints` identity stable → memoized `ConnectorView` skips re-render. Only affected paths recalculate.
- Measured: A* route computation averages **~1ms with 40 obstacles** (unit-test measurement, Node).

## 3. Changed files

| File | Change |
|---|---|
| `FOUNDRY/src/utils/canvasMath.ts` | `routeOrthogonalAvoid`, `roundedOrthogonalPath`, `RouteObstacle`, segment/rect helpers |
| `FOUNDRY/src/types.ts` | `BoardElement.routing?: "direct" \| "avoid"` |
| `FOUNDRY/server.ts` | Server `BoardElement.routing` type (type-only) |
| `FOUNDRY/src/components/ElementView.tsx` | `ConnectorView` `routePoints` prop + rounded orthogonal rendering |
| `FOUNDRY/src/components/Canvas.tsx` | `connectorRoutes` memo + cache, passes `routePoints` |
| `FOUNDRY/src/services/canvas/RelationshipEngine.ts` | New workflow connectors default `routing: "avoid"` |
| `FOUNDRY/src/components/PropertiesPanel.tsx` | Routing toggle (Direct / Avoid obstacles) |

## 4. Runtime results

| Check | Result |
|---|---|
| `tsc --noEmit` | PASS — clean |
| Production build (vite + esbuild) | PASS |
| Deployment to managed :3210 | PASS — LIVE, health OK, served bundle contains Phase 4 code ("Avoid obstacles" toggle, routing props) |
| Routing unit tests | **PASS 24/24** — direct routes, single/multi-obstacle avoidance with clearance, orthogonal-only segments, connected-element edge attachment without crossing through cards, walled-in → null fallback, rounded path output |
| A* performance | **~0.99ms avg** route computation with 40 obstacles (20 iterations, Node measurement) |
| Phase 2 persistence regression | **PASS 8/8** — no regression |

## 5. Acceptance tests

| Test | Expected | Result |
|---|---|---|
| Connect two cards using snap points | Endpoint attaches accurately | **BLOCKED (manual)** — Phase 3 logic unit-tested; click-through needs a browser |
| Move and resize connected cards | Line follows without detaching | **BLOCKED (manual)** — endpoint derivation unit-tested |
| Place an obstacle between cards | Route avoids the obstacle | **PASS (logic)** — unit tests verify clearance; visual check manual |
| Move the obstacle | Affected route recalculates | **PASS (logic)** — cache signature includes obstacle rects; recalculates on change; visual check manual |
| Use fixed-edge attachment | Chosen edge remains fixed | **PASS (logic)** — Phase 3 unit tests; routing does not alter anchors |
| Use automatic attachment | Edge selection updates appropriately | **PASS (logic)** — Phase 3 unit tests |
| Test at multiple zoom levels | Paths and handles stay aligned | **BLOCKED (manual)** — world-space routing is zoom-independent by construction; visual check needs a browser |
| Undo, redo and reload | Bindings and routes remain correct | **BLOCKED (manual)** — routing is derived (not stored), so reload recomputes; bindings persist via existing commit path |
| Load an older board | Existing connectors still work | **PASS (logic)** — `routing` absent → existing rendering unchanged |
| Drag connected cards repeatedly | No visible degradation | **BLOCKED (manual)** — lightweight-during-drag design implemented; FPS not measurable on this host |

**Phase 2/3 previously blocked interaction checks:** still **BLOCKED (manual)** — this host has no browser input/screenshot capture. The brief's requirement to complete them "as part of this work" could not be fulfilled here; they remain on the operator checklist (see Phase 3 report §5 and the procedure below).

## 6. Known limitations

- Interactive visual verification of routing (obstacle avoidance appearance, recalculation on obstacle move, zoom alignment, repeated dragging) is pending on the operator's browser — **not** marked passed.
- Full-board drag FPS was not measurable on this host; only the routing algorithm itself was measured (~1ms/40 obstacles). During drags, avoid-mode connectors use the lightweight direct route by design.
- Connected elements get only a −2px shrink (not full clearance) so edge attachment points remain reachable; other obstacles get the full 14px clearance.
- Grid A* is capped at ~110 cells/axis; extremely large spans use a coarser cell (min 16px) — very tight gaps smaller than a cell may not be found (fallback to direct route).
- No screenshots/recordings could be captured on this Windows host.

## 7. Operator verification procedure

1. Open `http://localhost:3210`; create two cards with a connector between them; select the connector → PropertiesPanel → Routing → **Avoid obstacles**.
2. Place a card between them → the line should route around it with rounded orthogonal segments and clearance.
3. Move the obstacle → the route recalculates after release.
4. Drag a connected card → the line follows (lightweight during drag); release → refined route.
5. Repeat the Phase 2/3 checklist: snap-point connection, endpoint handle detach/reconnect, undo/redo, reload, zoom 25–200%, second-view transient sync.
6. Record FPS during dragging on a populated board (DevTools Performance panel) and compare with the Phase 2 baseline if one exists (none was captured — state that).

## 8. Deployment status

**Deployed and live on the managed Foundry runtime :3210** (managed restart via Slate host :3002; host unchanged). Health OK; routing tests 24/24; Phase 2 persistence 8/8.
