# FOUNDRY — Phase 5 Completion Report

## Document Synchronization and Change Detection

**Status:** Complete. All changes type-check (`tsc --noEmit` clean), all modified modules compile through the Vite dev pipeline, 16/16 automated service checks pass, and 3/3 live end-to-end checks pass against the real Slate host (Notion connected).

---

## 0. Phase 4 verification (prerequisite)

Before extending anything, Phase 4 was verified present in the running application:

- The production bundle served on `localhost:3210` (`dist/server.cjs`, built 2026-12-18 13:45) contains the Phase 4 markers: `"Create Connection"` menu, `depends_on` relationship type, `validateWorkflow`, and `documentDisplayMode` persistence.
- Phase 4 source is present in the FOUNDRY working tree (the FOUNDRY repo holds Phases 2–4 as uncommitted working-tree changes; the parent repo's W4 commit captured only the root `CHANGELOG.md` / `BUG_LOG.md` / `BUTTON_FUNCTION_MAP.md` entries).

No Phase 4 regressions were introduced; all Phase 1–4 behavior is preserved (display modes, workflow handles, relationship inspector editing, validation).

---

## 1. Architecture investigation — what was reused

| Existing capability | Location | How Phase 5 uses it |
|---|---|---|
| Slate Library client service (Phase 2) | `FOUNDRY/src/services/slateLibrary/SlateLibraryService.ts` | Provider labels/colors; SlateAppBridge request pattern for Slate Notes |
| Document content service + cache (Phase 3) | `FOUNDRY/src/services/slateLibrary/SlateDocumentContentService.ts` | Full-content refreshes reuse `getDocumentContent`/`invalidateDocumentContent` and its 60 s TTL cache + in-flight dedupe |
| Slate host Notion metadata API | `Slate/server/services/notion-service.js` (`normalizePage`) | Change detection reads **metadata only**: `title`, `lastEditedTime`, `archived`, `inTrash`, `icon` — no block download to detect changes |
| Slate host Notion error classification | `notion-service.js` (`classifyError`) | `NO_ACCESS`→Restricted, `RATE_LIMITED`→Stale, `OFFLINE`→Offline, archived flag→Missing |
| Slate Notes bridge adapter | `Slate/ui/shell/.../SlateNotesEditorBridge.js` (`slate-notes.documents.list`) | Local-document change detection via existing `lastModified` per document |
| Foundry EventBus | `FOUNDRY/src/services/EventBus.ts` | Document/provider events emitted on the existing bus (new event name constants only — no new infrastructure) |
| SettingsManager | `FOUNDRY/src/services/SettingsManager.ts` | New `documentSync` settings category (autoRefresh / refreshOnBoardOpen / refreshIntervalMinutes) |
| Board persistence | existing `elements` table / board store | Untouched — sync never writes card geometry, connections, or grouping |

**No new document library, Notion integration, sync database, provider registry, or event infrastructure was created.** Slate Notes remains the document authority; Foundry stores only references and ephemeral sync state.

---

## 2. Implemented synchronization architecture

### New service: `FOUNDRY/src/services/slateLibrary/DocumentSyncService.ts`

A client-side sync-state registry keyed by canonical document identity (`provider:documentId`, the same key scheme as the existing content cache):

- **Metadata-only change detection**
  - Notion: `GET /api/education/slate-library/notion/page/:id` (proxy → Slate host) returns page metadata only. `server.ts` now forwards `?force=1` so explicit refreshes bypass the Slate host's own `notion-cache.js` TTL cache.
  - Slate Notes (local): existing bridge request `slate-notes.documents.list`, which already reports each document's `lastModified`.
  - Providers without a metadata API (Obsidian, Google Docs url-only): **no sync state is fabricated** — cards keep their Phase 2/3 reference display.
- **Sync states** (only produced from actual provider information): `synced`, `updated`, `syncing`, `stale`, `offline`, `restricted`, `missing`, `error`.
- **Honest change summaries**: title changes and revision timestamps from metadata; checklist progress (`done/total → done/total`) only when both previous and current content snapshots exist. No fictional summaries when previous data is unavailable.
- **Deduplication**: checks and content refreshes are deduplicated per canonical identity — one refresh updates every card referencing the same document with a single provider request. Batch refreshes use bounded concurrency (4) to respect rate limits.
- **Retry with backoff**: temporary failures (offline / rate-limited) schedule one retry at 5 s, then 30 s; retries are cancelled on success and suspended during canvas interaction.
- **Events on the existing eventBus**: `document:updated`, `document:refreshed`, `document:unavailable`, `document:access-changed`, `document:archived`, `provider:connected`, `provider:disconnected`. Informational only — nothing subscribes to trigger agents, bots, or workflow execution.

### Card UI: `FOUNDRY/src/components/canvas/DocumentAndTableView.tsx`

- Every display mode (Compact / Preview / Expanded / Workflow) now has a shared footer with a **sync status chip** (colored dot + label), **"Last checked: … ago"**, an inline **Refresh** action, and the existing open-source action.
- Cards **watch** their document on mount (auto-refresh scope) and **subscribe** to the shared sync state — duplicate references to the same document all update from one refresh.
- When a source change is detected and the card displays content (Preview/Expanded), it pulls fresh content once (deduplicated).
- **Source title rename** is adopted onto the card only when the card title was not user-customized (empty or still equal to the previously known title). Position, dimensions, connections, and group membership are never touched.

### Document Sync section: `FOUNDRY/src/components/DocumentSyncSection.tsx` (in PropertiesPanel)

Board-level panel matching the brief's mockup: Documents on board / Synced / Updates available / Unavailable (+ "Not checked yet" when applicable), **Automatic refresh** and **Refresh on board open** toggles (persisted via SettingsManager; interval defaults to 5 min = the Slate host Notion cache window), **Refresh All Documents** (metadata-only, deduplicated), **Refresh Selected** (full content refresh for selected cards), and **View Changed Documents** (jump list).

### Card inspector: `FOUNDRY/src/components/canvas/RelationshipInspector.tsx`

A **Document Sync** section for the selected document card: Provider, Source document, Status, Last modified (provider timestamp), Last checked, Source revision (the revision identifier the provider exposes — `lastEditedTime`/`updatedAt`), Board references (cards on this board referencing the same document), Connected documents (active relationships), change summaries, and a Refresh action.

### Canvas wiring: `FOUNDRY/src/components/Canvas.tsx`

- **Refresh on board open**: on board mount, all referenced documents get a deduplicated metadata check (when the setting is ON).
- **Automatic refresh**: interval timer at the settings interval calls `checkWatched()` — only documents with mounted cards; skipped while the tab is hidden.
- **Suspension during interaction**: sync requests pause while `dragMode !== "none"` (card movement/resizing).

---

## 3. Modified file paths

| File | Change |
|---|---|
| `FOUNDRY/src/services/slateLibrary/DocumentSyncService.ts` | **NEW** — sync state registry, metadata change detection, deduped refresh, retry backoff, events |
| `FOUNDRY/src/components/DocumentSyncSection.tsx` | **NEW** — Document Sync panel section |
| `FOUNDRY/src/services/EventBus.ts` | Added 7 document/provider event name constants |
| `FOUNDRY/src/services/SettingsManager.ts` | New `documentSync` settings category + defaults + load merge |
| `FOUNDRY/src/components/canvas/DocumentAndTableView.tsx` | Sync chip footer, watch/subscribe, deduped refresh routing, title adoption |
| `FOUNDRY/src/components/PropertiesPanel.tsx` | Mounts DocumentSyncSection in the properties tab |
| `FOUNDRY/src/components/canvas/RelationshipInspector.tsx` | Document Sync info section for the selected card |
| `FOUNDRY/src/components/Canvas.tsx` | Board-open refresh, auto-refresh interval, drag suspension wiring |
| `FOUNDRY/server.ts` | `force=1` forwarding on the Notion page proxy route |
| `FOUNDRY/tmp/p5-test/` | Test harness (esbuild bundle + Node checks + live E2E) — dev artifacts, not shipped |

---

## 4. Supported document providers

| Provider | Change detection | Full content refresh | Notes |
|---|---|---|---|
| Notion | Yes (page metadata: title, lastEditedTime, archived, inTrash) | Yes (existing blocks proxy) | Restricted vs Missing distinction: `NO_ACCESS` (404/object_not_found) maps to **Restricted**; the provider API cannot distinguish "not shared with integration" from "deleted", so archived pages (explicit `archived`/`inTrash` flag) map to **Missing** |
| Slate Notes (local) | Yes (bridge `documents.list` lastModified) | Yes (bridge `document.content`) | Requires the Slate shell + Slate Notes window open (bridge transport) |
| Obsidian / Google Docs (url-only) | No metadata API | No content API | Honestly reported — no sync status displayed, reference card behavior unchanged |

---

## 5. Test results

### Automated service checks (Node harness against the bundled service, mocked provider responses) — 16/16 PASS

Including the **deferred 50-document-card performance test**:

> 50 card references → 5 unique documents → **exactly 5 provider requests** (not 50), all reaching `synced` state, in ~1 ms. Bounded concurrency of 4 respected.

Other checks: synced→updated transition with title + revision summaries; `document:updated` event on the existing eventBus; NO_ACCESS→restricted; archived→missing; network failure→offline; concurrent shared-document refresh = one request set with subscriber fan-out; checklist progress summary (`1/2 → 2/2`); url-only provider produces no fabricated state.

### Live end-to-end checks (real service code → :3211 proxy → live Slate host → real Notion) — 3/3 PASS

| Test | Result |
|---|---|
| Metadata change detection on real page "bets" | **PASS** — `synced`, real `lastEditedTime` returned |
| Full content refresh (page + 41 blocks through proxy) | **PASS** — content `available`, state `synced` with content snapshot |
| Unknown document id | **PASS** — live `NO_ACCESS` mapped to `restricted` |

### Manual / visual acceptance tests

The Phase 5 build is running at **http://localhost:3211** (separate dev instance; the user's production app on :3210 is untouched). The following brief acceptance tests require interactive source modification and are designated for manual verification with disposable test documents:

- Change Notion document title → card adopts title (only when not user-customized)
- Complete source checklist item → Preview card reflects updated progress after refresh
- Disconnect/reconnect provider → Offline chip → recovery on next check (provider:disconnected/connected events fire)
- Reload board → references and sync settings persist (settings in localStorage; card geometry/connections untouched by design)

These were not executed automatically because they require modifying real user documents or interactive canvas gestures; per the brief, no existing user documents were altered.

---

## 6. Performance measurements

- 50 cards / 5 unique documents: **5 provider requests, ~1 ms** total (dedupe verified).
- Change detection is metadata-only: one small JSON page retrieve per document per check — no block downloads.
- Auto-refresh interval defaults to 5 minutes, matching the Slate host's `NOTION_CACHE_TTL_SECONDS` default (300 s), so polling never outpaces the provider cache.
- Sync is fully independent of canvas rendering: no sync request is tied to pan/zoom/resize, and requests suspend during drags.

## 7. Screenshots

The running instance at http://localhost:3211 was opened in the user's browser for visual inspection (document cards show the new sync footer; the Properties panel shows the Document Sync section). Screenshot capture is not available in this environment; visual confirmation is invited via the open browser tab.

## 8. Known limitations

1. **Restricted vs Missing ambiguity**: the Notion API returns the same `object_not_found` for "not shared with the integration" and "deleted". Phase 5 maps that to **Restricted**; only an explicit `archived`/`inTrash` flag produces **Missing**. This is an provider-API limitation, honestly surfaced rather than guessed.
2. **No push change notifications**: change detection is poll-based (board-open + interval + manual). The Slate host has no Notion webhook/subscription channel today; adding one is out of Phase 5 scope (scope restrictions).
3. **Slate Notes (local) detection requires the Slate Notes window to be open**, because the bridge transport lives in the Slate shell. When the bridge is unavailable the card honestly shows **Offline**.
4. **Obsidian / Google Docs url-only references** have no metadata or content API in the existing services, so no sync status is displayed for them (by design — no fabricated statuses).
5. **Carried from Phase 4 (unchanged, still open in BUG_LOG.md)**: connector restyle-on-reuse can fail to persist under the undo/conflict reconciliation quirk; undo/redo does not cover relationship records.
6. The 50-card performance test verified request deduplication and state convergence at the service level; a full visual 50-card canvas stress test remains a Phase 11 (performance) candidate.
