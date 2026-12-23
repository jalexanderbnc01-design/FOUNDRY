# Plan: clean up the bottom panels (A + C + D)

Status: **PLAN ONLY — nothing implemented.** Date: 2026-12-21. Scope: FOUNDRY main window bottom area. Option B (grouping GRID/SNAP/GUIDES/ARRANGE/FIT in menus) is intentionally out of scope.

## Current structure (verified in source)

| Element | File | Position |
|---|---|---|
| Bottom dock container `#canvas-bottom-dock` (status left, FLAT/SLIDES centre, controls right) | `src/components/StatusBar.tsx:183` | `fixed bottom-4 inset-x-5 z-[175]` |
| Left status strip: tool, selection, X/Y, Sync, SAVED, `?` | `StatusBar.tsx` ~190–260 | inside dock |
| Right bar: GRID, SNAP, GUIDES, zoom −/%/+/fit, MINIMAP, ARRANGE, FIT | `StatusBar.tsx` ~295–480 | inside dock |
| **Floating zoom pill** (−, %, +, fit, compass) + minimap drawer | `src/components/Minimap.tsx:92` | `fixed bottom-16 right-5 z-40` (rendered from `App.tsx` ~2634, gated by `showMinimap`) |
| Slides play bar (`PresentationBar`) | `src/components/PresentationBar.tsx:218` | `fixed bottom-6 left-1/2 z-[200]` — same spot as the FLAT/SLIDES pill |
| "Slate connected" badge | `src/lib/slateEduBridge.ts` `mountBadge()` (created in `src/main.tsx:17`) | `position:fixed; right:12px; bottom:12px; z-index:2147483000` — covers the end of the right bar |

## A. One zoom control (remove the duplicate)

Problem: zoom −/%/+/fit exists in both `Minimap.tsx` (pill) and `StatusBar.tsx` (bar); both show the same percentage.

Plan:
1. Keep the **StatusBar** zoom group (it is the one with reset-to-100 %, shortcuts and `onFitToScreen`).
2. In `Minimap.tsx` delete the zoom buttons (−, %, +, fit) from the floating pill. Keep **only** the minimap drawer.
3. The pill's compass button duplicates the bar's MINIMAP button (one toggles the drawer, the other mounts/unmounts the component). Merge: bar `MINIMAP` button = show/hide the drawer; remove the compass pill entirely. Result: no floating pill at all, the 60 px row above the bar is free, and the minimap drawer anchors to the bar (`bottom-16 right-5` stays or moves to `bottom-20`).
4. Check `handleZoom`/`onResetZoom`/`onFitToScreen` props are still used by StatusBar; drop now-unused props/imports in `Minimap.tsx` (`ZoomIn`, `ZoomOut`, `Maximize2`, `Compass`).
5. Keep keyboard shortcuts (`+`, `-`, `0`, `Shift+1`) untouched (they live elsewhere).

Verify: no second "27 %"; minimap opens/closes from the bar; shortcuts still zoom; bar zoom works.

## C. Slimmer status strip

Current: `● Select (V) | No selection | X: 0 Y: 0 | ● Sync: Realtime (5 on board) | ● SAVED | ?`

Target: `● Select (V) · ● 5 · ● SAVED · ?`
1. **Selection** text: show only when something is selected (`1 item (rect)` / `N items selected`); hide "No selection".
2. **X/Y coordinates**: hide by default; show while the pointer is over the canvas **and** as a tooltip on the tool badge (or a setting "Show coordinates" in Settings → Workspace; default off). Keep `tabular-nums` so width doesn't jitter when shown.
3. **Sync**: replace "Sync: Realtime (5 on board)" with a dot + count (`● 5`), colours unchanged; full text moves to the `title`/`aria-label` ("Sync: Realtime — 5 on board").
4. **Separators**: drop the `|` characters; use `gap-3` only.
5. Keep SAVED button (opens Save & Recovery) and `?` as is.
6. Accessibility: every collapsed piece keeps an accessible name; sync dot gets `role="status"`.

Verify: strip width roughly halves; selecting an object reveals the selection text; screen-reader labels intact; narrow widths (<1280) still show tool + SAVED.

## D. Fix the overlaps

D1. **"Slate connected" badge**
- In `main.tsx`, create the bridge with `showBadge: false` (option already exists in `slateEduBridge.ts`).
- Render the status inside the StatusBar left strip as a small dot (`● Slate`) driven by the existing `slate-edu:status` window event (`detail: { status, mode }`); colours reuse the badge palette; label in `title`. Hide the dot entirely when mode is `standalone`.
- Result: nothing is fixed over the bar's right end any more.

D2. **Slides mode**
- When `viewMode === "presentation"`, StatusBar hides the centre FLAT/SLIDES pill (the `PresentationBar` already has Exit); show it again on exit.
- Move `PresentationBar`'s fixed position from `bottom-6` to the same baseline as the dock (`bottom-4`) so the bar height doesn't jump, and give it `z-[176]` or place it in the centre slot of the dock instead of a separate fixed layer.
- Its popovers (`bottom-24 left-1/2`, `bottom-24 right-8`) keep the same offset relative to the new baseline.

D3. **Right edge clipping**
- After A removes the pill and D1 removes the badge, re-measure the right cluster. If FIT still clips at <1500 px, allow the right bar to `flex-wrap`/shrink `gap` and collapse labels (GRID/SNAP/GUIDES/MINIMAP) to icons below 1400 px.

Verify: at 1280, 1500 and 2000 px — no overlaps in flat mode, slides mode, and with the AI Chat pop-out open; badge dot appears/disappears with Slate connection.

## Work order

1. A (Minimap.tsx + StatusBar minimap toggle) → build → check.
2. D1 (badge) → build → check.
3. D2 (slides mode) → build → check.
4. C (status strip) → build → check.
5. D3 (right-edge, only if still clipped).
6. Screenshots before/after in `E:\slate\review-evidence\` and a short results note.

## Risks / questions

- Removing the compass pill changes where users toggle the minimap drawer: confirm you're happy with `MINIMAP` in the bar as the only toggle.
- Hidden coordinates: some users rely on X/Y — confirm "hidden until hover/selection" or a setting.
- The badge dot moves into FOUNDRY chrome, but the badge code is shared by other apps (`slateEduBridge.ts` is also used by Class/Notebook copies); only FOUNDRY's `main.tsx` option changes.
- The first-load drawer/sign-in overlays seen in automated runs are unrelated.
