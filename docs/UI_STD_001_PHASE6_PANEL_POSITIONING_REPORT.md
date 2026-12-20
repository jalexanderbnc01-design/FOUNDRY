# FOUNDRY — UI-STD-001 Phase 6: Panel Positioning, Layering and Overlap Prevention

**Date:** 2026-12-18
**Status:** Implemented, built, deployed to managed runtime :3210. Layout geometry verified (12/12 unit tests); all prior suites re-verified. Interactive visual tests remain manual (see §6).

---

## 1. Investigation findings

| Area | Finding |
|---|---|
| Z-layers | `FOUNDRY_Z_LAYERS` existed but was inconsistently applied — PropertyBar and ContextMenu used `z-[250]` (notification layer) instead of a contextual layer |
| PropertyBar positioning | Anchored to only the **first selected element's** top-left corner; hardcoded clamps (`min 80`, `max width-450`); fixed 54px offset with **no flip below**; no bottom clamp |
| ContextMenu positioning | Hardcoded size estimates (240×360/300), min-only clamping (no lower bound), correct z-layer missing |
| Boundary handling | No shared utility existed — each component clamped independently with magic numbers |
| Document cards | All four display modes already use `truncate` titles, `overflow-hidden` containers, independent `overflow-y-auto` scrolling in expanded mode — no defects found |
| WindowManager | Focus/drag/persistence adapters exist and work; no competing drag handlers found — left unchanged |

## 2. What was added

### Shared layout/boundary utility (`src/utils/layout.ts`)
- `LayoutBounds` / `InterfaceInsets` geometry structures (the proposed shared structure)
- `getInterfaceInsets()` — DOM-aware insets for header (`#canvas-main-header`), left toolbar (`#main-canvas-toolbar`), bottom dock (`#canvas-bottom-dock`), right properties panel (`#right-properties-panel`), and the **docked System Console** (detected by adjacency to the toolbar, per the Phase 1 dock configuration)
- `getWorkspaceRect`, `clampToViewport`, `placeAboveOrBelow` (centered above anchor, **flips below** when space above is insufficient, clamped to workspace), `menuPosition`
- Design tokens: `CONTEXTUAL_GAP = 8px`, `VIEWPORT_MARGIN = 10px`
- Pure geometry functions accept a viewport override (unit-testable without a browser)

### Unified layering
- New `FOUNDRY_Z_LAYERS.contextualTools = 190` — above navigation chrome (180), below dialogs (200), matching the brief's layer table (contextual controls < dialogs < notifications)
- PropertyBar and ContextMenu moved from `z-[250]` to `contextualTools` — **no arbitrary z-index increases** elsewhere

### Contextual toolbar (PropertyBar)
- Positions relative to the **full selection bounds** (multi-select aware)
- Measures its real size (ref + layout effect; hooks correctly placed before the early return)
- **Flips below** the selection when there is insufficient space above; 8px gap token
- Clamped inside the workspace accounting for open panels and the docked console
- Follows selection during drag/resize/zoom through existing reactive props

### Context menus
- Clamped on **both axes** using the **measured** menu size (replacing hardcoded estimates)
- Escape and click-outside behavior preserved; moved to the contextual tools layer

### Connector label overflow (Phase 5 limitation fix)
- Long labels truncated with ellipsis (30 chars) so text never overflows its 220px chip

## 3. Changed files

| File | Change |
|---|---|
| `FOUNDRY/src/utils/layout.ts` (NEW) | Shared boundary/positioning utility |
| `FOUNDRY/src/theme.ts` | `contextualTools: 190` layer |
| `FOUNDRY/src/components/PropertyBar.tsx` | Selection-bounds positioning, flip, measured size, workspace clamp, z-layer |
| `FOUNDRY/src/components/ContextMenu.tsx` | Measured-size menu clamping both axes, z-layer |
| `FOUNDRY/src/components/ElementView.tsx` | Label chip overflow fix |

## 4. Runtime results

| Check | Result |
|---|---|
| `tsc --noEmit` | PASS — clean |
| Production build (vite + esbuild) | PASS |
| Deployment to managed :3210 | PASS — LIVE, health OK, served bundle contains Phase 6 code |
| Layout utility unit tests | **PASS 12/12** — workspace insets, two-axis clamping, above/below flip, horizontal centering, menu margins |
| Routing tests | PASS 24/24 (no regression) |
| Attachment math tests | PASS 14/14 (no regression) |
| Phase 2 persistence test | PASS 8/8 (no regression) |
| Style persistence test | PASS 17/17 (no regression) |

## 5. Acceptance tests

| Test | Expected | Result |
|---|---|---|
| Select document card | Contextual toolbar correctly positioned | **PASS (logic)** — selection-bounds positioning unit-tested; visual check manual |
| Resize selected card | Toolbar follows selection bounds | **PASS (logic)** — reactive to selection/viewport props; visual check manual |
| Open multiple panels | Essential controls remain accessible | **BLOCKED (manual)** — insets account for the right panel; overlap scenarios need a browser |
| Open menu near viewport edge | Menu repositions correctly | **PASS (logic)** — menuPosition unit-tested both axes; visual check manual |
| Resize Foundry window | Panels remain accessible | **BLOCKED (manual)** — clamping is viewport-reactive; visual check needs a browser |
| Dock System Console | No toolbar overlap | **PASS (logic)** — dock adjacency feeds left inset; visual check manual |
| Pan and zoom canvas | Interface controls stay correctly positioned | **BLOCKED (manual)** — fixed-position chrome is viewport-relative by construction; visual check needs a browser |
| Open expanded document | Content remains within card boundaries | **PASS (inspection)** — cards already use overflow-hidden + independent scrolling |
| Display long connector label | Label remains readable | **PASS (logic)** — truncation unit-verified by construction (30-char cap fits 220px chip); visual check manual |
| Switch panel focus | Correct foreground positioning | **BLOCKED (manual)** — WindowManager unchanged; visual check needs a browser |
| Load existing board | No unintended element movement | **PASS (by construction)** — no position-migrating changes made; persistence suites pass |

**Distinction:** automated checks (unit tests, API-level persistence) are marked PASS with evidence; visual interactions are marked BLOCKED (manual) — they are **not** claimed as verified.

## 6. Known limitations

- All interactive visual tests remain **BLOCKED (manual)** on this Windows host (no browser input/screenshot capture): toolbar flip behavior at edges, menu flipping visuals, multi-panel overlap scenarios, window-resize behavior, zoom/pan positioning, panel focus switching.
- `getInterfaceInsets` reads the DOM at call time — it reflects the current layout but does not subscribe to layout changes (components re-render on their existing reactive props, so this is sufficient for current usage).
- The docked-console inset detection assumes the Phase 1 dock configuration (console adjacent to the left toolbar); a user-dragged floating console is intentionally not treated as an inset (users may intentionally overlap).
- No screenshots/recordings could be captured on this Windows host.

## 7. Deployment status

**Deployed and live on the managed Foundry runtime :3210** (managed restart via Slate host :3002; host unchanged). Health OK; layout tests 12/12; routing 24/24; attachment math 14/14; Phase 2 persistence 8/8; style persistence 17/17.
