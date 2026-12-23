# FOUNDRY — Phase 2 Completion Report
## Unified Slate Notes Library Integration

Date: 2026-12-18
Scope: `E:\slate\FOUNDRY\` (app + server) and two Slate shell files (`SlateNotesRuntimeBridge.js`, `SlateNotesEditorBridge.js`, plus a cache-bust bump in `Slate/ui/shell/index.html`). No document editing in Foundry, no independent Notion integration, no duplicated provider services, no doc previews (Phase 3). Phase 1 work untouched.

---

## 1. What shipped

FOUNDRY can now place **references** to real Slate Notes / Notion / Obsidian / Google Docs documents onto the whiteboard as `document-card` elements, and open them in Slate Notes. Document content is never copied into FOUNDRY: providers and Slate Notes remain the owners; board elements persist only a `SlateDocumentReference` descriptor.

### Data flow

```
FOUNDRY UI (SlateNotesLibraryPanel / drag / paste)
  ├─ provider data (Notion tree/search, Obsidian roots/list, statuses)
  │    → /api/education/slate-library/*  (FOUNDRY server, port 3210)
  │      → SLATE_HOST_URL /api/notion/*, /api/obsidian/*, /api/workspace/providers
  │        (Slate canonical listener, port 3002 — existing services, secret store)
  ├─ local Slate Notes documents
  │    → SLATE_APP_REQUEST {operation:"slate-notes.documents.list|search"}
  │      → SlateAppBridge → "slate-notes" adapter (SlateNotesRuntimeBridge)
  │      → SlateNotesEditorBridge listener (live navigator state)
  │      → SLATE_APP_RESPONSE {documents, statuses}
  └─ insert  → foundry:insert-slate-documents {references, position, boardId?}
               → App.tsx: dedupe → buildSlateDocumentElements → create elements
```

### FOUNDRY server proxy routes (new, `server.ts` ~707–860)

| Route | Forwards to | Notes |
|---|---|---|
| `GET /api/education/slate-library/providers` | `/api/notion/health`, `/api/obsidian/status`, `/api/workspace/providers` | Standalone-mode safe (no `SLATE_HOST_URL` → `mode:"standalone"`) |
| `GET /api/education/slate-library/notion/tree` | `/api/notion/tree` | |
| `GET /api/education/slate-library/notion/search?q=` | `/api/notion/search` | |
| `GET /api/education/slate-library/notion/page/:id` | `/api/notion/page/:id` | |
| `POST /api/education/slate-library/obsidian/roots` / `GET` | `/api/obsidian/roots` | |
| `POST /api/education/slate-library/obsidian/list` | `/api/obsidian/list` | path-confined |
| `POST /api/education/slate-library/resolve` | Notion page lookup / Google Docs URL parse | URL → `SlateDocumentReference` |

### New FOUNDRY modules

- `src/services/slateLibrary/SlateLibraryService.ts` — provider fetchers; `listSlateNotesDocuments()`, `searchSlateNotes()`, `openDocumentInSlateNotes()` via `getFoundryEducationBridge().request(op, payload, "slate-notes")`; provider label/color helpers.
- `src/services/slateLibrary/insertSlateDocuments.ts` — `buildSlateDocumentElements(refs, origin, nextZ)` → `document-card` elements, 3-per-row grid.
- `src/components/SlateNotesLibraryPanel.tsx` — floating window `slate-notes-library` (WindowManager pattern): search, provider tabs (All / Slate Notes / Notion / Obsidian / Google Docs), Notion hierarchy browse (parent-page grouping + expand/collapse), Obsidian directory browser, recents (`foundry:slate-library-recents`), multi-select, "on board" badges, Add to Board, per-row open-in-Slate-Notes, URL paste → resolve → insert, HTML5 drag with `application/x-slate-notes`, opens via `foundry:open-slate-library`.

### FOUNDRY integration points

- `src/types.ts` — `SlateDocumentReference` + `BoardElement.slateDocument?`.
- `src/components/canvas/DocumentAndTableView.tsx` — rewritten: `slateDocument` refs render provider badge, sync status, Open Document; legacy `documentId`-based cards preserved unchanged.
- `src/components/Canvas.tsx` — `handleDrop` parses `application/x-slate-notes` → `foundry:insert-slate-documents`; paste handler resolves Notion/Google Docs URLs → same event (other URLs still make link cards).
- `src/App.tsx` — handlers for `foundry:insert-slate-documents` (dedupe by `provider:documentId`, optional `switchBoard`, grid placement, auto-select), `foundry:slate-send-documents` (from Slate Notes), `foundry:slate-locate-document` (select + center viewport), `foundry:slate-app-request` (answers `foundry.boards.list` / unsupported ops via `SLATE_APP_RESPONSE`); `foundry:slate-board-refs` broadcast on element changes; slate toast; panel mounted; Header gets `onOpenSlateLibrary`.
- `src/lib/foundryEducationRuntime.ts` — `handlePacket` forwards `SLATE_FOUNDRY_SEND_DOCUMENT` / `SLATE_FOUNDRY_LOCATE_DOCUMENT` and non-`education.*` `SLATE_APP_REQUEST` ops as window CustomEvents.
- Entry points: Header Insert menu → "Slate Notes Library" (`BookOpen` icon), canvas context menu → "Insert Document from Library…", Apps drawer (Workspace section).

### Slate shell changes

- `SlateNotesRuntimeBridge.js` — registers the `"slate-notes"` SlateAppBridge adapter (`windowRef: iframeEl`, contract lists the three document ops) on mount; unregisters on window close.
- `SlateNotesEditorBridge.js` — new `doc.__slateNotesFoundryBridgeBound` block inside `createEditorBridge` (after `navigatorCtrl` assignment):
  - `message` listener on `doc.defaultView`: answers `SLATE_APP_REQUEST` ops `slate-notes.documents.list` / `slate-notes.documents.search` / `slate-notes.document.open` with `SLATE_APP_RESPONSE` (`{requestId, ok, result}`) broadcast to `foundry-studio`; resolves pending outbound requests on inbound `SLATE_APP_RESPONSE`.
  - Document listing: local notes (`navigatorCtrl.getLocalNotes()`, trashed excluded) as `provider:"slate-notes"` + live Notion navigator pages (`doc.__slateNotesNotionNavigatorState.pages`) as `provider:"notion"`; `navigatorCtrl.getSourceStatuses()` passed through as `statuses`.
  - `document.open`: local note → `openDocument(note)`; Notion → page lookup (synthetic item fallback → `__slateNotesOpenExternal`); Google Docs → `SlateNotesSourceAdapters.google.read` → `phase9OnOpen`; focuses the Slate Notes window via `SlateWindowRegistry.open("slateNotes")`.
  - Outbound: `doc.__slateNotesFoundryBridge = { request, sendDocument, locateDocument }` — `SLATE_APP_REQUEST` (e.g. `foundry.boards.list`) and push packets `SLATE_FOUNDRY_SEND_DOCUMENT` / `SLATE_FOUNDRY_LOCATE_DOCUMENT`, targeted at `foundry-studio`.
  - Navigator context menu (`showContextMenu`): new **Foundry ▸** item with submenu **Add to Active Board** / **Add to Selected Board…** (fetches boards via `foundry.boards.list`, board picker menu) / **Locate on Board**; submenu and picker are cleaned up by `hideContextMenu()`; the parent menu stays open while the submenu is toggled.
- `Slate/ui/shell/index.html` — editor bridge script cache-bust bumped to `?v=foundry-bridge-20261218`.

## 2. Privacy & authority invariants

- Only descriptors (`documentId`, `provider`, `title`, `sourceUrl`, `lastModified`) cross the bridge or persist on boards — never document content.
- Notion/Obsidian/Google configuration and credentials stay server-side in Slate OS (secret store); FOUNDRY only proxies same-origin requests it receives from its own UI.
- Removing a card from a board never touches the provider; deleting a board never touches providers.
- The Slate Notes context-menu Foundry actions are user-initiated only; nothing auto-syncs or auto-executes.

## 3. Verification

- `npx tsc --noEmit` — clean.
- `vite build` — 1,790 modules, ✓ built (esbuild temp-file cleanup requires `TEMP`/`TMP` pointed at `.build-tmp`, as in `scripts/build-foundry.mjs`; see BUG_LOG Phase 1 note).
- `esbuild server.ts` → `dist/server.cjs` (622.1 kb) — pass.
- Managed FOUNDRY restarted via `POST /api/foundry/restart`; live server now serves the new routes. Live API checks (real connected data, no mocks):
  - `providers` → slate-notes `local`, notion `connected` (LIVE/best-effort), obsidian `connected`, google-docs `url-only`.
  - `notion/tree` and `notion/search?q=Project` → live Notion pages (`bets`, `Projects & Missions`, …).
  - `obsidian/roots` → `SlateVault` reachable; `obsidian/list` → directory entries.
  - `resolve` with a real Notion URL → correct `SlateDocumentReference`.
- Slate shell serves the updated editor bridge (`/src/ui/windows/slate-notes/SlateNotesEditorBridge.js` contains the Foundry bridge block); `node --check` on both bridge files passes.
- FOUNDRY dist bundle on 3210 contains `foundry:insert-slate-documents` and the library panel.
- Shell opened in the browser at `http://127.0.0.1:3002/` for the interactive acceptance pass (drag, context menus, and paste flows require manual interaction).

## 4. Known limits / deferred

- Google Docs listing is `url-only` by design (no Drive browse in Phase 2); paste a Google Docs URL to place a reference card.
- Obsidian/Notion `document.open` for documents not yet in the live navigator state: Notion opens via synthetic item; Obsidian open relies on Search-first flow (same as the navigator).
- Doc previews and richer expanded rendering are Phase 3 (`no doc previews` scope guard).
- Interactive acceptance (drag-drop, context-menu actions, save/reload persistence round-trip incl. `PortableBoardPackage` export/import) is listed in the acceptance checklist below and pending the user's manual pass.

## 5. Acceptance checklist (manual)

1. Open FOUNDRY → Insert menu → "Slate Notes Library"; panel opens as a floating window.
2. Tabs show All / Slate Notes / Notion / Obsidian / Google Docs; Notion tab browses parent pages and expands subpages; Obsidian tab lists vault directories.
3. Search returns live results; recents persist across panel reopen.
4. Select one or more docs → "Add to Board" → document cards appear in a 3-per-row grid; duplicates are refused with a toast.
5. Drag a row from the panel onto the canvas → card at drop position.
6. Paste a Notion page URL (Ctrl+V on empty canvas) → card created.
7. Card "Open Document" → Slate Notes opens and shows the document (local notes immediately; Notion via its opener).
8. Slate Notes → right-click a note → Foundry ▸ Add to Active Board → card appears on the current FOUNDRY board; Add to Selected Board… shows the board picker; Locate on Board selects and centers the card.
9. Save + reload the board (and export/import via Settings ▸ Board Data & Backups) — `slateDocument` refs survive.
10. Disconnect a provider (or stop Slate host) → panel shows provider-disconnected states; FOUNDRY board keeps rendering saved cards.
