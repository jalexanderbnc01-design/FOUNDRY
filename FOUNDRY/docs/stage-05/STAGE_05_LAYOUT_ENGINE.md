# FOUNDRY — STAGE 5 INTELLIGENT LAYOUT ENGINE
## Deterministic Geometry & Layout Strategies (`LayoutEngine.ts`)

## 1. Architecture
The AI interprets organizational intent and invokes `layout.*` tools; `LayoutEngine` computes all target coordinates deterministically in TypeScript, previews proposed displacements via `CanvasPreviewLayer`, preserves locked elements, avoids overlaps with unrelated canvas elements, and applies changes as a single undoable transaction (`updateObjectsTransaction`).

## 2. Verified Supported Layout Types (12)
All 12 layout algorithms were executed against test elements including a locked anchor (`note-locked`):

| Layout Type | Category | Verified Compute Time (4 items) | Locked Objects Skipped |
|---|---|---|---|
| `grid` | structured | 0.17 ms | Yes (`note-locked`) |
| `timeline` | structured | 0.08 ms | Yes (`note-locked`) |
| `mind_map` | spatial | 0.12 ms | Yes (`note-locked`) |
| `tree` | structured | 0.21 ms | Yes (`note-locked`) |
| `flowchart` | structured | 0.08 ms | Yes (`note-locked`) |
| `kanban` | structured | 0.17 ms | Yes (`note-locked`) |
| `matrix` | structured | 0.09 ms | Yes (`note-locked`) |
| `radial` | spatial | 0.03 ms | Yes (`note-locked`) |
| `study_board` | academic | 0.04 ms | Yes (`note-locked`) |
| `presentation_board` | academic | 0.02 ms | Yes (`note-locked`) |
| `research_board` | academic | 0.03 ms | Yes (`note-locked`) |
| `freeform_cluster` | spatial | 0.04 ms | Yes (`note-locked`) |

## 3. Layout Safety Rules & Lifecycle
- **Locked Protection**: `locked: true` objects are filtered into `skippedLockedIds` before layout calculation and never appear in `preview.items` or mutations.
- **Settings Integration**: Configurable via `SettingsManager.intelligentLayouts` (`defaultLayout`, `objectSpacing`, `groupSpacing`, `framePadding`, `collisionAvoidance`, `preserveLocked`, `previewBeforeApply`).
- **Preview → Apply / Cancel → Undo**: `previewLayout()` populates `CanvasOperationPreview` without mutating canvas elements; `applyLayoutNow()` commits one transaction and resets preview state; `undo()` restores exact pre-layout positions.
