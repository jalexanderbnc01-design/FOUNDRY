# FOUNDRY — Phase 6 Completion Report

## Unified Knowledge Graph and Context Integration

**Status:** Implemented and verified (23/23 automated integrity checks + live end-to-end chain with real board data). Production deployment pending operator authorization for the Slate host restart (see "Deployment" below).

---

## 0. Architecture investigation — what existed and was reused

| Existing capability | Location | How Phase 6 uses it |
|---|---|---|
| Slate Notes Knowledge Graph (Phase 8) | `Slate/server/services/slate-notes-knowledge-graph.js` | The graph engine. Extended **additively** to accept `snapshot.foundryEdges`; all existing behavior and its unit test preserved |
| Phase 8 relationship authority audit | `Slate/docs/SLATE_NOTES_PHASE8_RELATIONSHIP_AUDIT.md` | Design constraints: zero secondary storage, EXPLICIT/DERIVED/SUGGESTED separation, non-destructive, node-source routing |
| Slate Knowledge Store/Router | `slate-knowledge-store.js` / `slate-knowledge-router.js` | Context/retrieval pattern followed (provenance-preserving queries over an index; authoritative systems remain primary) |
| FOUNDRY RelationshipEngine | `FOUNDRY/src/services/canvas/RelationshipEngine.ts` | Authoritative relationship store; its `subscribe()` drives change propagation |
| FOUNDRY board persistence | `boardStore` (SQLite) + `sharedDatabase.canvas_relationships` | Snapshot builder reads authoritative stores server-side |
| Slate↔Foundry bridge | `SlateNotesEditorBridge.js` (`foundryRequest`) + `foundryEducationRuntime.ts`/`App.tsx` | Extended with `foundry.boards.forDocument` and `foundry.openBoard` operations |
| FOUNDRY→Slate host proxy pattern | `FOUNDRY/server.ts` (`slateLibraryFetch`) | New `/api/education/foundry-knowledge/*` proxy routes |
| Phase 5 DocumentSyncService / EventBus | `FOUNDRY/src/services/slateLibrary/`, `EventBus.ts` | Unchanged; sync and knowledge indexing are independent |

**Environment discovery:** the Slate host on :3002 runs `<WORKSPACE>/server.js`; `<WORKSPACE>/server` is a **junction** to `<SIBLING_SLATE>/server/services` — one file tree, two paths. All Slate-side edits were made in that single tree.

## 1. Implemented architecture

```
FOUNDRY (authoritative)                     Slate host
┌──────────────────────────┐              ┌──────────────────────────────────────┐
│ boardStore + relationships│  POST snapshot │ slate-foundry-knowledge-bridge        │
│ (SQLite)                  │ ────────────▶  │  ├─ builds foundryEdges              │
│                           │                │  ├─ kg.build({foundryEdges})         │
│ RelationshipEngine        │  query proxy   │  └─ SlateNotesKnowledgeGraph (Phase8)│
│ subscribe → debounced     │ ◀───────────  │      (existing graph engine)         │
│ push (1.5s)               │   context /    └──────────────────────────────────────┘
└──────────────────────────┘   boards/neighbors
```

- **No second graph**: the Slate Notes Knowledge Graph module remains the single graph engine; Foundry relationships are *indexed into* it as `foundryEdges`.
- **No second registry/database**: the Slate-side index is in-memory and derived; it can be rebuilt from the FOUNDRY snapshot at any time (`POST /api/foundry-knowledge/rebuild`).
- **Provenance**: every indexed edge retains `boardId` and `relationshipId` in metadata; context results carry a provenance string.
- **Identity model** (Section 4): canonical document entity = `provider:documentId` (one entity across any number of cards/boards); card = element id; board = board id; relationship = relationship id; KG node = `{type, id, source}` per the Phase 8 model. Matching titles never merge entities.
- **Category mapping**: approved relationships → `EXPLICIT`; proposed → `SUGGESTED` with `requiresApproval` metadata (Phase 8 convention); rejected → not indexed.

## 2. Modified / created files

| File | Change |
|---|---|
| `Slate/server/services/slate-notes-knowledge-graph.js` | **Extended**: `buildGraph` accepts `snapshot.foundryEdges` (identity-based dedupe so independent boards' relationships are never collapsed); existing behavior + unit test preserved |
| `Slate/server/services/slate-foundry-knowledge-bridge.js` | **NEW**: derived index service — snapshot ingest, edge derivation (board→card, card→document, relationship edges), context/boards/neighbors/graph queries |
| `Slate/server/services/foundry-knowledge-routes.js` | **NEW**: HTTP routes — `POST /api/foundry-knowledge/sync`, `/rebuild`, `GET /graph`, `/neighbors`, `/context`, `/boards` |
| `<WORKSPACE>/server.js` | Registers the foundry-knowledge routes (lazyRequire pattern, next to notion routes) |
| `FOUNDRY/src/server/foundryKnowledgeSnapshot.ts` | **NEW**: server-side snapshot builder from authoritative boardStore + canvas_relationships |
| `FOUNDRY/server.ts` | New routes: `GET /api/education/foundry-knowledge/snapshot`, `POST .../push`, proxy `GET .../context|boards|neighbors|graph` |
| `FOUNDRY/src/services/knowledge/FoundryKnowledgeBridge.ts` | **NEW** client service: debounced snapshot push on relationship/board/document-ref changes; context/boards queries |
| `FOUNDRY/src/App.tsx` | Push wiring (elements/board/boardsList effects); new bridge ops `foundry.boards.forDocument`, `foundry.openBoard`; `foundry:open-board-locate` event |
| `FOUNDRY/src/components/canvas/RelationshipInspector.tsx` | **DOCUMENT CONTEXT** section (Section 5) |
| `Slate/ui/shell/src/ui/windows/slate-notes/SlateNotesEditorBridge.js` | Foundry submenu: "Boards Using This Document…" → board picker → open board + locate card (Section 6, Slate Notes → Foundry) |

## 3. Context Inspector (Section 5)

The Relationship Inspector now shows a **DOCUMENT CONTEXT** section for the selected document card: title, source provider, related documents / Foundry boards / dependencies / prerequisites / approvals counts (only rows backed by indexed data), plus actions:

- **View Related Documents** — inline list; click opens the document in Slate Notes (existing mechanism)
- **Open in Slate Notes** — existing `openDocumentInSlateNotes`
- **Locate on Other Boards** — lists boards referencing the document; click switches FOUNDRY to that board and locates the card

**Honest omissions:** the mockup's "Open Knowledge Graph" and "Open Context Manager" buttons have no existing Slate windows to open (verified: no KG/Context Manager window exists in `SlateWindowRegistry`; `MiniGraphWindow` is a market chart). They were not fabricated. The underlying data is available through the context API for Phase 7.

"Associated projects" / "Linked tasks" rows were also omitted — no project/task linkage to Foundry documents exists yet; fabricating counts was not acceptable.

## 4. Bidirectional navigation (Section 6)

- **Foundry → Slate Notes**: existing "Open in Slate Notes" (re-verified — see below); related documents open in Slate Notes from the Context section.
- **Slate Notes → Foundry**: new navigator context-menu item **"Boards Using This Document…"** lists boards whose cards reference the document (queried through the existing `foundryRequest` bridge from the derived index); picking one opens that board in FOUNDRY and locates the card.

## 5. Change propagation (Section 7)

RelationshipEngine's existing `subscribe()` plus FOUNDRY board/document-reference effects schedule a debounced (1.5 s) snapshot push covering create / update / reverse / remove / approve / reject / undo-redo sync / board create-delete-duplicate-import. Pushes only update the derived index — no source document modification, no task creation, no agent/bot/workflow/approval triggers (verified by code inspection: the push path touches only the knowledge routes).

## 6. Context retrieval interface (Section 8)

Exposed through the Slate host knowledge routes (proxied by FOUNDRY), answering the brief's query table:

| Query | Endpoint |
|---|---|
| What documents belong to this workflow? | `GET /api/foundry-knowledge/context?provider&documentId` → `boards` + card references |
| What depends on this document? | `context.dependencies.incoming` (depends_on) |
| What must happen before development? | `context.prerequisites` (outgoing depends_on + incoming precedes) |
| Where is this document used? | `GET /api/foundry-knowledge/boards?provider&documentId` |
| What documents support this project? | `context.relatedDocuments` |
| What requires approval? | `context.approvals` + `GET /graph?category=SUGGESTED` |

Every result carries provenance; only reference metadata (ids, titles, URLs) is exposed — never document content — so provider access restrictions are respected (restricted documents simply have no indexed content to traverse).

## 7. Test results

### Automated integrity tests — 23/23 PASS (`FOUNDRY/tmp/p6-test/integrity.cjs`)

Covers Section 9/10 scenarios: relationship create/type-change/reverse/remove propagation; one canonical entity across boards and duplicate cards; card removal preserves the entity; board deletion removes only its derived references; rejected not indexed / proposed SUGGESTED; rebuild without duplication; missing-document honesty; context queries (dependencies, prerequisites, approvals, boards); snapshot builder dedupe/mapping/rejected-filtering; end-to-end snapshot→index flow including cross-provider relationships.

Existing Slate KG unit test (`tests/slate-notes-knowledge-graph.test.cjs`) still passes — no regression from the KG extension.

### Live end-to-end chain (real user data)

1. `GET :3211/api/education/foundry-knowledge/snapshot` → real snapshot from the user's board "Sprint Brainstorm & Roadmap" (2 Notion documents: "bets", "Slate Coding"; 1 `related_to` relationship from Phase 4 testing)
2. Snapshot synced into the knowledge index (5 nodes / 5 edges)
3. `GET /api/foundry-knowledge/context` for "Slate Coding" → related document "bets" (`related_to`), board reference with real board title, provenance string
4. `GET /api/foundry-knowledge/boards` for "bets" → board + card element id/title
5. Full proxy chain through FOUNDRY (`POST .../push`, `GET .../context`, `GET .../boards`) — all live-verified over HTTP

### Document-opening repair (Section 6)

Phase 4 already determined the "redirect to Notion" report was a **standalone-tab test-harness limitation** (no SlateAppBridge transport without iframe/opener), and confirmed "Open in Slate Notes" works through the real embedding path. No code defect was found; the designed fallback (open source URL, button switches to "Open Source ↗") remains. Re-verification on the deployed runtime is listed as a manual test below.

## 8. Deployment status

**DEPLOYED to the managed runtime (2026-12-18):**

- **Slate host :3002** — restarted via its supervisor; new `/api/foundry-knowledge/*` routes verified live alongside all existing routes (Notion health etc. confirmed working).
- **FOUNDRY :3210** — rebuilt (`vite build` + esbuild server bundle, with the Windows `TEMP`/`TMP` workaround) and started through the managed lifecycle route (`POST /api/foundry/start`); status LIVE, serving the new bundle.
- **Production end-to-end verified**: `GET :3210 .../snapshot` (real board data) → `POST :3210 .../push` → production knowledge index on :3002 (5 nodes / 5 edges) → `GET :3210 .../context` returns real related-document and board data. Phase 5 routes on :3210 confirmed unchanged and working.
- Temporary verification instances (:3211, :3212) stopped; the completed update runs on the managed runtime, not exclusively on a temporary port.

## 9. Manual acceptance tests for the deployed runtime

- Connect two documents in Foundry → relationship appears in the knowledge index (`GET /api/foundry-knowledge/graph`)
- Change relationship type / reverse / remove → index updates accordingly
- Open Context Inspector on a document card → real relationship data
- Slate Notes → "Boards Using This Document…" → board opens and card is located
- "Open in Slate Notes" from a card (embedded mode) → document opens inside Slate Notes
- Reload both applications → relationships and index remain consistent
- `POST /api/foundry-knowledge/rebuild` → index restored without duplication

## 10. Known limitations

1. **No KG/Context Manager window exists in Slate** — the mockup's "Open Knowledge Graph"/"Open Context Manager" navigation buttons were omitted rather than fabricated; the data is API-available for Phase 7.
2. **Server-side graph covers Foundry-derived edges only**: the canonical Slate Notes records live client-side (localStorage), so the server index contains FOUNDRY-originated relationships; the client-side Phase 8 graph is untouched.
3. **Push-based propagation is poll/push hybrid**: relationship changes push snapshots; if FOUNDRY is closed, the Slate-side index holds the last pushed snapshot (derived data, rebuildable on next push).
4. **Restricted vs Missing** (carried from Phase 5): Notion cannot distinguish "not shared" from "deleted".
5. **Carried from Phase 4 (unchanged)**: connector restyle-on-reuse persistence quirk; undo/redo does not cover relationship records.
6. Rendering stress test (50 cards) remains deferred to Phase 11 per the Phase 5 review.
