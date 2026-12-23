# FOUNDRY UI-STD-001 — Phase 10 Canvas Performance & Interaction Stability Report

**Phase:** 10 — Canvas performance and interaction stability  
**Standard:** FOUNDRY-UI-STD-001  
**Date:** 2026-12-18  
**Runtime:** Managed Foundry runtime, port `3210`

## Objective and scope

Measure and improve Foundry's actual dragging, resizing, zooming, connector rendering, panel movement, and responsiveness on a populated 50-card board, including an extended editing gesture. Preserve existing board data, connector attachment/routing, undo/redo, persistence, and save/recovery semantics.

## Investigation and baseline

The existing implementation already contained memoized element/connector renderers, visibility culling, a spatial index, lightweight drag routes, and throttled cursor broadcasts. The Phase 10 investigation found these remaining hot paths and defects:

- Every pointer move emitted a transient `elements:batch_update` WebSocket/BroadcastChannel message. A matched 60-step drag produced **60 transient batch writes**.
- Transparent connector hit areas were rendered above card bodies, intercepting card dragging and selection.
- Canvas gesture commit operations hardcoded `boardId: "default"`, which could persist a gesture to the wrong board when another board was active.
- The header overflowed at 1024 px and 1280 px, placing the More settings button outside the viewport.
- Contextual toolbars could cover neighboring cards in dense grids. A collision-aware placement improvement was added, but a fully clear slot is not always available in dense layouts.

### Measured baseline

A real Chromium/Playwright drag was performed on a disposable board containing **50 shape cards and 28 connectors**. The card moved from `x=-75` to `x=45` and `y=-220` to `y=-160`.

| Metric | Baseline |
|---|---:|
| Average frame time | 16.666 ms |
| p95 frame time | 16.7 ms |
| Maximum frame time | 16.8 ms |
| Approximate FPS | 60.00 |
| DOM mutations | 1,925 |
| Transient batch writes for 60 pointer moves | **60** |
| Cursor writes | 45 |
| Page errors | 0 |

These are environment-specific measurements, not an assumed 60 FPS guarantee.

## Implemented improvements

### 1. Coalesced transient collaboration broadcasts

`src/hooks/useRealtimeBoard.ts` now keeps local transient geometry immediate while coalescing transient network messages into one trailing message per 40 ms window. Committed saves, board switches, and cleanup cancel pending transient frames so stale drag positions cannot be delivered after a committed state.

A matched 60-step browser drag reduced transient batch writes from **60 to 36** (approximately 40% fewer), while preserving the final card position and approximately 60 FPS.

### 2. Lower-overhead visibility selection

`src/utils/canvas/visibility.ts` now uses a `Set` for selected-ID membership instead of repeatedly scanning the selected-ID array during render culling.

### 3. Correct active-board gesture commits

All four canvas gesture commit paths in `src/components/Canvas.tsx` now use the active `boardId` prop instead of hardcoded `"default"`. Browser verification confirmed that move and resize operations persist to the disposable active board with all 28 connector bindings intact.

### 4. Connector/card interaction layering

Canvas rendering now follows the existing layer contract: connectors render on layer 2 and canvas elements on layer 3. Exposed connector segments remain selectable, while transparent connector hit areas no longer cover card bodies and block dragging.

Browser assertion: an exposed connector segment was clicked and reported **selected: true**.

### 5. Collision-aware contextual controls

`src/utils/layout.ts` adds `placeContextualControls`, which preserves existing above/below viewport behavior and chooses the least obstructive candidate when canvas obstacles are present. `PropertyBar` and `AISelectionToolbar` use the measured toolbar dimensions and canvas obstacle bounds. `AISelectionToolbar` also has the stable `ai-selection-toolbar` hook.

Four focused placement checks pass: normal above placement, above-obstacle flip, below-obstacle flip, and viewport clamping.

### 6. Compact header accessibility

`src/components/Header.tsx` now hides redundant text labels below `xl`, uses compact menu padding below `xl`, and keeps the board title at 160 px through `xl` before restoring 280 px at `2xl`. All menus and icon commands remain present.

Measured browser results:

- 1024×768: More settings button is inside the viewport; Properties panel is visible at `x=688, y=72, width=320, height=632`.
- 1280×800: More settings button ends at `x=1268`, inside the 1280 px viewport.

## Modified files

```text
FOUNDRY/src/hooks/useRealtimeBoard.ts
FOUNDRY/src/utils/canvas/visibility.ts
FOUNDRY/src/components/Canvas.tsx
FOUNDRY/src/utils/layout.ts
FOUNDRY/src/components/PropertyBar.tsx
FOUNDRY/src/components/canvas/AISelectionToolbar.tsx
FOUNDRY/src/components/Header.tsx
FOUNDRY/src/App.tsx
FOUNDRY/tmp/ui-std/contextual-placement-test.ts (NEW)
FOUNDRY/tmp/ui-std/canvas-performance.spec.ts (NEW)
FOUNDRY/docs/UI_STD_001_PHASE10_CANVAS_PERFORMANCE_REPORT.md (NEW)
FOUNDRY/docs/UI_STD_001_PHASE10_CANVAS_PERFORMANCE.png (NEW)
```

The existing Slate registries were also updated: `CHANGELOG.md`, `BUG_LOG.md`, `BUTTON_FUNCTION_MAP.md`, `MODULE_REGISTRY.md`, `WINDOW_REGISTRY.md`, and `PANEL_REGISTRY.md`.

## Verification

### TypeScript, builds, and automated checks

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS |
| Vite production build | PASS — existing large-chunk warning only |
| Server esbuild bundle | PASS |
| Save/recovery pure tests | 14/14 PASS |
| Display-size tests | 26/26 PASS |
| Routing tests | 24/24 PASS |
| Attachment-math tests | 14/14 PASS |
| Layout tests | 12/12 PASS |
| Contextual-placement tests | 4/4 PASS |
| Persistence runtime tests | 8/8 PASS |
| Connector style persistence tests | 17/17 PASS |
| Save acknowledgment tests | 9/9 PASS |
| Save/recovery runtime tests | 36/36 PASS |
| **Total automated checks** | **164/164 PASS** |

Runtime persistence tests continue to confirm that transient drag updates do not write to SQLite.

### Real browser performance and interaction results

Command: `npx --no-install playwright test tmp/ui-std/canvas-performance.spec.ts --reporter=line --workers=1`  
Result: **1/1 browser suite PASS**, with no page errors.

| Measurement | Final result |
|---|---:|
| Populated board | 50 cards, 28 connectors |
| Initial drag | ~60.00 FPS; 16.7 ms p95; 16.8 ms max |
| Extended 180-step drag | ~60.00 FPS; 16.7 ms p95; 16.8 ms max |
| Extended drag transient writes | 126 writes for 180 pointer moves |
| Extended drag DOM mutations | 4,461 |
| Zoom drags | 25%, 50%, 100%, 150%, 200% — all ~60 FPS |
| Zoom p95 frame times | 16.7–16.8 ms |
| Visible cards at 200% | 39 (render culling active) |
| Heap during measured sequence | Approximately 76.6 MB at initial, extended, and zoom checks; no monotonic growth observed |
| Connector selection | PASS |
| Resize and active-board persistence | PASS |
| Floating panel movement | PASS — moved from `(960,80)` to `(1020,120)` |
| Compact header/panel checks | PASS at 1024 and 1280 px |

Final persisted positions included the initial card at `(45,-160)` and the extended card at `(555,-130)`. Connector count and bindings remained intact.

Browser evidence: [Phase 10 screenshot](file:///E:/slate/FOUNDRY/docs/UI_STD_001_PHASE10_CANVAS_PERFORMANCE.png).

## Remaining limitations

- Dense grids can still leave no completely clear above/below slot for the wide contextual toolbars. The new placement logic chooses the least obstructive candidate, but it is not a full obstacle router.
- Pointer-to-render delay was not separately instrumented. Reported performance uses actual `requestAnimationFrame` frame timings and DOM mutation counts, not an inferred input latency.
- The 50-card browser board uses shape cards to isolate canvas rendering. The earlier document-reference dedupe test remains a separate service-level result.
- Chromium `performance.memory` values are approximate and vary between browser runs; the report uses them only to check for growth within a run.
- The production build retains the existing Vite large-chunk warning.

## Deployment status

The verified update was built and deployed to the managed Foundry runtime on port `3210`. The runtime health endpoint returns `{"ok":true,"app":"FOUNDRY","edition":"slate"}`; the manager reports the app running/healthy (`ADOPTED`, `running: true`). Served JS and CSS assets were checked after deployment.
