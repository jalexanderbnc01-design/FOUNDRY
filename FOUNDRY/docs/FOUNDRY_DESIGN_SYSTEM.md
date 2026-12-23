# FOUNDRY Design System Audit — EDU-10A

## Existing visual languages

| Surface | Character | Audit finding |
| --- | --- | --- |
| FOUNDRY canvas | Dark workspace, cyan controls, compact utility typography | Dense but coherent within the canvas shell. |
| Education Controller | CarPlay-inspired classroom with rounded cards and muted teal | Visually distinct from FOUNDRY and uses a separate navigation model. |
| Account modal | Warm peach/cream card with large rounded inputs | Strong contrast with the dark canvas; feels like a separate product. |
| Study sidecars | Individual embedded application themes | Helpful task identity, but inconsistent chrome, icon vocabulary, and spacing. |

## Current tokens inferred from live review

- Canvas base: near-black (`#0a0b0d` to `#0c1419`), cyan/blue action accents, compact system typography.
- Classroom base: muted teal backgrounds, rounded cards, dark navigation rail, dense 12–13px interface text.
- Modal base: warm orange header, white content, large 20–28px radii.
- Interaction language: mixture of labelled buttons, icon-only buttons, textual links and bespoke controls.

## Consistency rules for future refinement

1. Keep the established FOUNDRY canvas and Education Controller shells; do not merge or redesign them wholesale.
2. Use a shared semantic status palette for ready, loading, approval-required, error and unavailable states across embedded apps.
3. Every icon-only control requires an accessible name and a visible-on-focus or discoverable text affordance.
4. Preserve compact density in professional controls, but reserve one clear primary action per active educational task.
5. Keep source-specific app theming inside content areas; controller/window chrome should remain consistent.
6. Treat reduced width as a first-class layout, not a scaled desktop canvas.

## EDU-10C Design Token Updates (2026-12-02)

### Status grammar (STATUS_DISPLAY in theme.ts)
Shared across ApplicationCardView, Teaching Session panel, and all app surfaces:

| State | Token | Hex |
| --- | --- | --- |
| ready | `statusReady` | `#39E58C` |
| loading | `statusLoading` | `#BCE5F8` |
| ai-processing | `statusAiProcessing` | `#C4934B` |
| approval-required | `statusApproval` | `#E5C84B` |
| completed | `statusCompleted` | `#39E58C` |
| error | `statusError` | `#A55445` |
| unavailable | `statusUnavailable` | `#8B929C` |
| disconnected | `statusDisconnected` | `#557C7B` |

### Typography scale (FOUNDRY_TYPE in theme.ts)
- Minimum secondary label: `11px` (labelSm)
- Primary interface text: `12px` (labelBase)
- Section headers: `13px` (labelMd)
- Panel headers: `14px` (labelLg)
- Mono data: `12–14px`

### Shared StatusBadge component
Located in `ApplicationCardView.tsx` before the main component export. Import `STATUS_DISPLAY` and `StatusState` from `src/theme.ts` to extend to other surfaces.
