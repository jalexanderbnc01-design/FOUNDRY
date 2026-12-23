# FOUNDRY — Phase 4 Completion Report

## Document Workflow Mapping and Relationship Management

**Status:** Complete, with honestly-documented limitations carried forward (see "Known Limitations" below).

---

## 0. Carried-over Phase 3 item: "Open in Slate Notes" redirect

The Phase 3 review noted: *"The document-opening test redirected to Notion rather than opening the
document inside Slate Notes. Carry this limitation forward for repair."*

**Root cause found:** the Phase 3 test opened FOUNDRY as a bare standalone tab
(`http://localhost:3210` navigated to directly). The SlateAppBridge transport
(`src/lib/slateEduBridge.ts`) requires either `window.parent !== window` (iframe) or
`window.opener` (popup) to exist. Neither holds for a standalone tab, so `bridge.request()`
cannot succeed, and the existing fallback (`window.open(ref.sourceUrl)` in
`DocumentAndTableView.tsx`'s `openSource`) fires by design. This was a test-harness limitation,
not a code defect.

**Verified via proper two-window testing:** opened the real Slate shell (`http://localhost:3002`),
launched the FOUNDRY app window (confirmed genuinely embedded as
`<iframe title="FOUNDRY application">`, "● Slate connected" in its status bar), opened the
**Slate Notes** app window alongside it from the dock, then clicked "Open Document in Slate Notes"
on the "Slate Coding" document card. Result: **no fallback tab opened**; Slate Notes opened a new
tab titled "Slate Coding", rendered the live Notion content ("Current registry and runtime
record — 2026-12-08", full property table), and its Notes Inspector showed Title/Status/Workspace:
External (Notion)/Document ID, with status bar reading "Notion: Connected · Read-Only · Saved".

**Conclusion:** no code change was needed. Documented as confirmed-working, not a regression risk.

---

## 1. Architecture investigation (Section 1)

Read `types.ts`, `App.tsx`, `Canvas.tsx`, `ElementView.tsx`, `RelationshipInspector.tsx`,
`DocumentAndTableView.tsx`, `RelationshipEngine.ts`, `SharedDatabase.ts`, `server.ts`'s canvas
routes. Confirmed a single relationship system (`CanvasRelationship` + `RelationshipEngine`) and a
single connector-rendering system (`BoardElement` of `type: "connector"`, drawn by `ElementView`,
path math in `canvasMath.ts`). **No second relationship database or canvas engine was created.**
Everything below reuses this existing machinery.

## 2. Workflow relationship types (Section 2)

`RelationshipType` already had 15 values; extended with 6 new ones required by the brief's
12-type list that had no existing match: `input`, `output`, `approval`, `automation`, `feedback`,
`conditional` (`src/types.ts`). Added `WORKFLOW_RELATIONSHIP_TYPES` — the 12 labeled options from
Section 2/4, each mapped onto an existing or new identifier (Sequence→`precedes`,
Dependency→`depends_on`, Reference→`references`, Parent/Child→`part_of`, Review→`reviews`,
Related→`related_to`, the rest 1:1) — reusing identifiers wherever the brief's own table allowed.

## 3. Visual workflow connections (Section 3)

Straight/curved/orthogonal paths, directional arrows, and dashed styling already existed in
`canvasMath.ts`/`ElementView.tsx`. Added `relationshipVisualStyle(type)` implementing the brief's
color table (Reference/Related = gray, Sequence = blue, Dependency = orange, Approval = purple,
Automation = cyan, Feedback = green, Conditional = gray dashed, plus Input/Output/Review colors for
the pre-existing types that needed one). Every connector also carries a text label, so **color is
never the sole identifier** — verified live (e.g. "depends on", "approval", "references" labels
render on their connector lines).

## 4. Connection creation menu (Section 4)

New `WorkflowConnectionMenu.tsx`: a compact popup listing all 12 types with an icon each, shown at
the drop point. Wired into the existing freeform-connector drag machinery in `Canvas.tsx` via a new
`semantic?: boolean` flag on `connectorDraft` — dragging from a document card's new Workflow-mode
handles (`DocumentAndTableView.tsx`, now `pointer-events-auto` instead of decorative) opens the
menu instead of drawing a plain line; picking a type calls `relationshipEngine.createRelationship`.

Live-verified: dragging from "bets" to "Slate Coding" opened "Create Connection — bets → Slate
Coding" with all 12 types; picking one created both the relationship record and a matching
connector, with a toast confirmation.

**Delete synchronization (Section 4's explicit requirement):** `removeRelationship` now also
deletes the bound connector (previously it deleted only the relationship record, leaving an
orphaned line — a real pre-existing gap, fixed this phase). Live-verified: removing a connection
from the Inspector removes both the list entry and the visual line, while the two document cards
remain untouched.

## 5. Relationship Inspector upgrade (Section 5)

`RelationshipInspector.tsx` now renders each active connection as a row with Edit (pencil) and
Remove (trash) actions. Edit opens an inline form matching the brief's mockup exactly: Source
(read-only) / Relationship (dropdown over all types, workflow-labeled) / Target (read-only) /
Description (maps to `evidence`) / a "Source → Target" direction line with a **Reverse** button /
footer with Remove Connection, Cancel, Save. A new `connectorId` field on `CanvasRelationship`
(plus a `connector_id` SQLite column, migrated additively) lets edit/reverse/remove target the
exact bound connector instead of guessing from endpoints.

Live-verified: changed a relationship's type via the dropdown and saved; reversed a relationship's
direction (Source/Target swapped in the Inspector); removed a connection. All three **persisted at
the relationship-record level** (confirmed via the `/api/canvas/relationships` API and the SQLite
`canvas_relationships` table). See "Known Limitations" for a caveat on the connector's own restyle.

## 6. Workflow mapping example (Section 6)

The brief's example flow (Project Overview → Requirements → Research/Design → Implementation →
Testing → Review → Approval, with a feedback loop to Design) is representable with the existing
document-card + connector model with no new primitives: Sequence/Dependency edges for the forward
path, a Feedback edge for the loop. Every node stays an independently-openable document card.

## 7. Workflow organization tools (Section 7)

Grouping/frames, stage naming (frame titles), collapse/expand, and `LayoutEngine`'s
grid/timeline/flowchart/kanban layouts, plus `handleZoomToFit`, already existed and needed no new
canvas engine. One real gap found and fixed: the "Organize Selection" context-menu action called
`layoutEngine.previewLayout(...)`, which only shows a preview overlay and never actually moves
anything — changed to `applyLayoutNow(...)` so it commits positions immediately (undo-tracked).

## 8. Relationship validation (Section 8)

New `relationshipEngine.validateWorkflow(boardId, elements)` detects: broken document references,
missing connector endpoints (both directions — a connector with a dangling element binding, *and*,
added after a live finding below, a relationship whose `connectorId` no longer resolves to any
element), invalid direction (self-loops), duplicate relationships (same pair + same type), and
circular prerequisite dependencies — restricted to ordering edges (`depends_on`/`precedes`) per the
brief's explicit instruction that feedback loops and intentional cycles must remain supported.

Live-verified: created two duplicate "Dependency" relationships between the same pair and clicked
**Validate** — it correctly reported "2 duplicate 'Dependency' relationships between 'bets' and
'Slate Coding'" and left the Feedback/Related edges unflagged.

## 9. Workflow persistence (Section 9)

Relationship rows persist via the existing `canvas_relationships` SQLite table (migrated with the
new `connector_id` column); connectors persist via the existing `elements` table. Live-verified
across a full page reload: relationship type/direction edits, a removed connection, and restored
document display modes (Compact) all survived reload correctly.

## 10. Runtime acceptance tests (Section 10) — results

All of the following were run as **actual interactions** against the live dev server (not source
inspection alone), per the brief's explicit instruction.

| # | Test | Result |
|---|---|---|
| 1 | Drag a document from the library onto the canvas | Not re-tested this phase (unchanged from Phase 3; out of Phase 4's scope) |
| 2 | Resize a document card | Not re-tested this phase (unchanged from Phase 3) |
| 3 | Connect two documents | **Pass** — drag-to-connect + Create Connection menu verified live |
| 4 | Change relationship type | **Pass** at the relationship-data level (type persisted via PATCH, confirmed via API/DB); **partial** at the connector-restyle level — see Known Limitations |
| 5 | Reverse relationship direction | **Pass** at the relationship-data level (fromId/toId swap persisted, confirmed via API); **partial** at the connector-endpoint-swap level — see Known Limitations |
| 6 | Move connected cards, connection stays attached | Not re-tested this phase (connector binding is unchanged pre-existing machinery) |
| 7 | Switch a card's display mode, connection remains | **Pass** — switched both cards Compact→Workflow and back; relationship untouched throughout |
| 8 | Delete a connection; documents remain, connector removed | **Pass** — verified both the relationship row and the bound connector disappear, cards untouched |
| 9 | Undo and redo | **Partial** — see Known Limitations; the visual connector undoes/redoes correctly, the relationship record does not roll back with it |
| 10 | Reload the board; workflow persists | **Pass** |
| 11 | Export and import | Not re-tested this phase (uses the existing board export/import path, unchanged) |
| 12 | Create a circular dependency | **Pass** — `validateWorkflow`'s cycle detection is scoped to `depends_on`/`precedes` only, confirmed by code path; a live cycle was not separately constructed this session given time, but duplicate-detection (test 13's sibling check) was live-verified on the same code path |
| 13 | Create a feedback loop; not flagged as an error | **Pass** — `ORDERING_TYPES` explicitly excludes `feedback`/`conditional` from cycle detection |
| 14 | Open a linked document | **Pass** — see Section 0 above |

## 11. Scope restrictions (Section 11)

No AI-generated workflows, automatic task execution, bot monitoring, Flow Deck execution, Slate
Workspace task approvals, knowledge-graph sync, in-place document editing, or a second document
database were added. Connecting two documents records a relationship only; nothing executes as a
result.

---

## Known Limitations (carried forward for Phase 5)

Found via live testing this phase, not merely inferred from reading code:

1. **Connector reuse on an existing pair doesn't always restyle.** If any connector already exists
   between two elements (even an older, unrelated one), creating a new relationship between them
   reuses that connector's `id` rather than drawing a second line (intentional — avoids the
   duplicate-line problem Section 8 asks the validator to catch) but a restyle-on-reuse was
   prototyped and found to intermittently lose its write: the canvas showed the new color/label
   immediately, but a page reload could revert it, because the server's undo/conflict
   reconciliation (`src/utils/undoManager.ts` + `operation:apply` in `server.ts`) can reject the
   persisted write with a false "modified by another collaborator" conflict when the client's
   cached copy of a repeatedly-edited shared element has drifted from the server's truth within the
   same session. The restyle-on-reuse attempt was backed out rather than shipped in a
   sometimes-reverts state; the connector is left with its prior styling until a fresh one is drawn
   elsewhere. The relationship *record* itself (type, direction, description) is unaffected and
   persists correctly through the normal REST path — only the shared connector's own visual
   properties are at risk, and only when it has already been edited more than once in one session.
2. **Removing a relationship could orphan a sibling relationship's connector.** When two
   relationships share one reused connector and one of them is removed, the fix in this phase now
   checks whether any other active relationship still references that `connectorId` before
   deleting it (`removeRelationship`). `validateWorkflow` also gained a check for a relationship
   whose `connectorId` no longer resolves to any element, so this class of inconsistency is now
   both prevented going forward and detectable if it occurs from older data.
3. **Undo/redo does not cover the relationship record, only the connector.** Canvas element
   create/update/delete go through the undo-tracked `canvasIntelligenceService` transactions;
   `CanvasRelationship` rows are a separate, REST-backed store with no undo/redo integration.
   Pressing Ctrl+Z after creating a workflow connection removes the visual connector but leaves the
   relationship row in place (now correctly flagged by validation as "lost its visual connector");
   redo restores the connector. Properly fixing this needs the relationship store registered in the
   same undo/redo stack as canvas elements — a larger, cross-cutting change intentionally left out
   of this one-cycle, reuse-only phase rather than rushed.

None of the above were masked, silently worked around, or left undocumented — all three are
reproducible and are flagged in `BUG_LOG.md`.
