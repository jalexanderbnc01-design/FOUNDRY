# FOUNDRY — UI-STD-001 Phase 5: Connector Styling and Editing Controls

**Date:** 2026-12-18
**Status:** Implemented, built, deployed to managed runtime :3210. Style persistence verified end-to-end (17/17, incl. export/import round-trip). All prior logic suites re-verified. Interactive browser tests remain manual (see §6).

---

## 1. Existing controls (inspected)

- Saved connector fields: `strokeColor`, `strokeWidth`, `strokeStyle` (solid/dashed), `arrowStart`/`arrowEnd`, `content`/`label`, `lineStyle`, `routing`, `startBinding`/`endBinding`.
- `ConnectorView` rendered color/thickness/dash/arrows/label; PropertiesPanel had Attachment (Phase 3) and Routing (Phase 4) sections only.
- All property updates go through the history-recorded `onUpdateElement` path (undo/redo + persist + network).

## 2. What was added

### Connector Line properties (PropertiesPanel)
A compact **Line** section in the connector properties, graphite-styled, alongside the existing Attachment and Routing sections:
- **Shape** — Straight / Curved / Orthogonal (`lineStyle`; applies in Direct routing mode)
- **Pattern** — Solid / Dashed / **Dotted** (new; dotted renders as round dots via round line caps)
- **Color** — 6 palette swatches + native color picker (`strokeColor`)
- **Thickness** — 1–8 (`strokeWidth`)
- **Markers** — Start / End arrow toggles (`arrowStart` / `arrowEnd`; end default on)
- **Label** — text field committing on blur/Enter (one history entry per edit, not per keystroke)

Only properties that render, edit and persist reliably are shown. **Unsupported and reported instead of shown as controls:** marker shapes other than arrow/none (the renderer defines only the arrow marker).

### Visual refinements (ConnectorView)
- Arrowhead tip now aligns **exactly** with the path endpoint (marker `refX` 6 → 8); direction follows the path via `orient="auto-start-reverse"`.
- Labels render on a **graphite chip** (readable over lines and cards), anchored at the route midpoint for routed connectors.
- Click target enlarged (min 20px stroke width) for accessible selection.
- Dotted pattern renders as round dots; rounded Avoid routes keep consistent corners (existing radius clamping).
- Style changes never touch bindings or relationship meaning — they only update style fields.

### Defaults
- New connectors keep restrained defaults (existing creation code unchanged).
- **No saved connector is restyled** — all changes are explicit user actions.

## 3. Changed files

| File | Change |
|---|---|
| `FOUNDRY/src/types.ts` | `strokeStyle` += `"dotted"` |
| `FOUNDRY/server.ts` | Server `strokeStyle` type += `"dotted"` (type-only) |
| `FOUNDRY/src/components/ElementView.tsx` | ConnectorView: dotted pattern, marker alignment, label chip, hit target |
| `FOUNDRY/src/components/PropertiesPanel.tsx` | Connector Line properties section |

## 4. Runtime results

| Check | Result |
|---|---|
| `tsc --noEmit` | PASS — clean |
| Production build (vite + esbuild) | PASS |
| Deployment to managed :3210 | PASS — LIVE, health OK, served bundle contains Phase 5 code |
| Style persistence test (disposable board) | **PASS 17/17** — all style fields save; style change persists; other fields untouched; export includes style fields; import restores them on a new board; cleanup OK |
| Routing unit tests | PASS 24/24 (no regression) |
| Attachment math tests | PASS 14/14 (no regression) |
| Phase 2 persistence test | PASS 8/8 (no regression) |

## 5. Persistence and history verification

| Scenario | Result |
|---|---|
| Style change survives save + reload | **PASS** — verified via API level on disposable board (17/17 test) |
| Export includes style fields | **PASS** — export package contains strokeStyle/strokeWidth/routing/content |
| Import restores style fields on new board | **PASS** — round-trip verified |
| Undo/redo of style changes | **BLOCKED (manual)** — updates use the history-recorded path (same mechanism as all other property edits); click-through needs a browser |
| Deselect/reselect retains appearance | **BLOCKED (manual)** — derived rendering; visual check needs a browser |
| Duplicate/delete preserves relationship & document safety | **BLOCKED (manual)** — existing flows unchanged; visual check needs a browser |

## 6. Live interaction tests (Phase 2–5 carry-forward)

All interactive browser tests remain **BLOCKED (manual)** on this Windows host (no browser input/screenshot capture). This includes the Phase 2–4 checklist the brief asked to carry forward: snap-point connection, move/resize connected cards, obstacle + Avoid routing, obstacle move recalculation, style/label changes, save/reload, multiple zoom levels. **Unit tests and successful builds are NOT treated as proof of live UI behavior** — they are reported separately above. Operator procedure: open :3210, run the Phase 4 report §7 checklist plus: select a connector → change Pattern to Dotted, Color, Thickness, toggles, Label → deselect/reselect → Ctrl+Z / Ctrl+Y → reload page → verify appearance persists; repeat at 25/50/100/150/200% zoom.

## 7. Remaining limitations

- Interactive visual verification pending on the operator's browser (all click-through tests).
- Label chip width is estimated from text length (~6.6px/char, capped 220px) — very long labels may overflow the chip; very short connectors may place the label near an endpoint.
- Marker shapes other than arrow/none are unsupported (reported in panel).
- Duplicating a connector duplicates its bindings (parallel line) — existing behavior, unchanged.
- No screenshots/recordings could be captured on this Windows host.

## 8. Deployment status

**Deployed and live on the managed Foundry runtime :3210** (managed restart via Slate host :3002; host unchanged). Health OK; style persistence 17/17; routing 24/24; attachment math 14/14; Phase 2 persistence 8/8.
