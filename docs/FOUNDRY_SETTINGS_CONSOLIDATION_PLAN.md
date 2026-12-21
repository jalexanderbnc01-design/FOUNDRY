# Plan: move Foundry System Settings into the Education Settings UI

Status: **PLAN ONLY — nothing below is implemented.** Awaiting approval. Date: 2026-12-21.

## 1. What exists today

| | Foundry System Settings (modal) | Education Settings (center view) |
|---|---|---|
| Where | React `SettingsModal.tsx` (3,172 lines), opened from header/menu; `ai.open_settings` bridge op opens a tab (e.g. `ollama`) | Static HTML inside the controller iframe: `#centerSettingsView` → `.es-nav` + `.es-main` `<section data-es-page=…>` in `educationController.ts` |
| Pages | 15 tabs: general, ollama, knowledge, google (APIs), academic, privacy, canvas, window, save, applications, bridge, permissions, storage, data, diagnostics | 14 pages: home, personal, display, apps, ai, assistants, permissions, knowledge, academic, workflows, apis, challenges, diagnostics, privacy (+search) |
| Nature | **Real**: bound to live state (Ollama connection test, model list, save/recovery, window manager, bridge, permissions) | Mostly **prototype / draft**: copy says "policy drafts only", "not connected", "RAG not connected", "execution not connected" |
| Tech | React state, services (`FoundryAIService`, `windowManager`, `permissionManager`, `SaveStateManager`…) | Vanilla DOM in a same-origin `srcdoc` iframe; no direct access to those services (only host events / bridge) |

Key constraint: the education pages cannot import the React panels (different document, no React, no service singletons). Anything "moved" must either be **embedded** (host renders the real panel over/in the education page) or **ported** (re-implemented against the bridge).

## 2. Page mapping (one home for every setting)

| System tab | Education destination | Overlap / note |
|---|---|---|
| Workspace & General | Appearance & navigation (+ Personal info for profile bits) | merge; keep one source of truth (`localStorage`/board prefs) |
| Ollama & AI Engine | **AI Intelligence** | education page already says "Stage 2 AI Engine — connected via bridge & Ollama": make it the real panel |
| Knowledge & Memory | Knowledge & Memory | duplicate; keep system one (real), retire education stub |
| APIs & Integrations (google) | APIs & Integrations | duplicate; education page stores no credentials — keep that rule |
| Academic Management | Academic Management | duplicate; education page already shows SQLite/simulation state |
| Data & Privacy | Data & privacy | merge |
| Canvas & Engines | *new* "Canvas & Engines" | no education equivalent |
| Window Management | *new* "Windows & Layout" (next to Appearance) | no equivalent |
| Save & Recovery | *new* "Save & Recovery" | no equivalent |
| Applications | Study apps | related (app registry vs study-app prefs): merge in one list |
| Communication Bridge | System Diagnostics (sub-section) | diagnostics group |
| Permissions | Tools & Permissions | education page is drafts; system one enforces — system wins |
| Storage & Persistence | Data & privacy (sub-section) | |
| Board Data & Backups | Data & privacy (sub-section) | |
| Diagnostics & Log | System Diagnostics | duplicate; merge |
| *(education only)* AI Assistants, Automation & Workflows, Challenge Manager, Overview, Personal info | stay | no system equivalent |

Result: 14 education pages + 3 new (Canvas & Engines, Windows & Layout, Save & Recovery) = 17 pages; system modal retired or reduced to a shortcut that opens the matching education page.

## 3. Approach options

- **A. Embed (recommended first step).** Host (React) renders the existing tab component into a container positioned exactly over `.es-main` of `#centerSettingsView` (same technique as the Teacher dropdown: host reads the iframe rect and scale). Education nav click → `postMessage` `education-settings-open {tab}` → host shows the real panel; non-migrated pages stay as they are. Pros: real, connected panels immediately; zero duplicate state; reversible. Cons: two UI skins side by side until restyled; scale/overlay handling.
- **B. Port per page via bridge.** Re-implement each panel as DOM in the iframe using bridge ops. Pros: native look. Cons: large (3k+ lines), risk of drift/duplicate state, bridge ops needed for every setting. Use only for small pages (Appearance, Personal info).
- **C. Replace the modal with the education view.** Switch `ai.open_settings` and the header gear to open the education settings view at the right page. Do this last, after A covers every tab.

## 4. Phases

1. **Inventory & contract (no UI change):** list each tab's state sources; define `education-settings-open` / `-close` host messages and a tab→page map (table above). Add the 3 new nav entries (hidden until their panel exists).
2. **Embed host container:** React `EducationSettingsHost` that tracks the education iframe rect/scale (rAF, as in Teacher dropdown), mounts a tab component when asked, unmounts on page change. Make `SettingsModal` tab bodies importable as components (split file by tab: no behaviour change).
3. **Migrate, highest value first:** Ollama→AI Intelligence, Permissions, Save & Recovery, Diagnostics, Window Management, Canvas & Engines, Applications/Study apps, Data & privacy group, Knowledge, APIs, Academic, General→Appearance. After each: verify in browser, keep old modal path working.
4. **Restyle** embedded panels to the education settings look (only after you confirm the target style).
5. **Redirect entry points:** header gear, menu, `ai.open_settings` payload `{tab}` → open education settings page via the map; keep modal behind a flag for one release; then remove.
6. **Cleanup:** delete duplicate education stubs ("drafts only"), update docs, add tests for the tab→page map and message contract.

## 5. Risks / decisions

- Do the education "draft" pages (Assistants, Workflows, Permissions policy) have saved user data that must be migrated? (localStorage keys to audit before removing stubs.)
- Embedded overlay inside a scaled, draggable controller window: needs rect+scale tracking and clipping; keyboard focus and Esc handling must be tested.
- Controller window width (~1,100 px) is narrower than the modal's 15-item list + content; confirm the education nav scrolls cleanly with 17 items.
- Keep the rule from the education page: **no credentials stored in the iframe**; API keys stay in the host panels.

## 6. Questions for you — ANSWERED 2026-12-21

1. **A → C** (embed first, replace entry points last). Approved.
2. Styling deferred — embedded panels keep the current system dark style until the education look is confirmed.
3. Yes — retire the system Settings modal once every tab has an education destination; keep it behind a flag for one release.

---

## Phase 1 — Inventory & Contract (completed 2026-12-21)

### 1a. System tab inventory (SettingsModal.tsx, 3,172 lines)

| Tab | Render lines | Live state / services | Notes |
|---|---|---|---|
| general | 670–781 | `settingsManager` (via `settings`/`handleUpdate`) | workspace name, theme, canvas/nav/drawing defaults, window mgmt, save/recovery, html engine, storage, collaboration, permissions, integrations |
| ollama | 782–1170 | `aiProviderManager`, `aiPermissionPolicy`, `aiExecutionMonitor`, `aiToolRegistry` | connection test, model list, operating mode, policy, run metrics |
| knowledge | — | `sharedDatabaseClient`, `knowledgeBaseManager`, `ragEngine`, `aiMemoryManager` state fetched | **DEAD TAB — renders nothing (silent button). BUG** |
| google | 1171–1526 | `googleOAuthManager`, `googleWorkspaceService`, `institutionConnectionManager`, `synchronizationManager` | sign-in, probes, institution config, sync targets |
| academic | — | `sharedDatabaseClient` (courses/assignments/tasks) | **DEAD TAB — renders nothing. BUG** |
| privacy | — | — | **DEAD TAB — renders nothing. BUG** |
| canvas | 1527–1806 | `canvasIntelligenceService`, `visualContextService`, `applicationObjectManager`, `sharedSpatialIndex` | vision capability, canvas ops, object manager |
| window | 1832–2209 | `windowManager`, `persistenceManager`, `localStorage` | window list, layout presets (STORAGE_KEYS.LAYOUT_PRESETS) |
| save | 1807–1831 | `SaveRecoveryPanel` + modal props (saveStatus, onSaveNow, boardId…) | thin wrapper — needs prop drilling into embed host |
| applications | 2210–2378 | `applicationRegistry` | app list, inspect, enable/disable |
| bridge | 2379–2510 | `communicationBridge` | protocol info, history, ping |
| permissions | 2511–2754 | `permissionManager`, `aiPermissionPolicy` | rules, external comm restriction, AI policy |
| storage | 2869–2933 | `localStorage`, `persistenceManager` | storage keys, verification probe |
| data | 2755–2868 | `fetch("/api/boards/…")` | backup status/list/create/restore, update readiness |
| diagnostics | 2934–3171 | `diagnosticsManager`, `aiToolRegistry`, `sharedSpatialIndex` | metrics, exec log, log filter |

Entry points today: header gear (`App.tsx:2265`, `settingsInitialTab="general"`), AppMenuDrawer workspace settings (`"google"`), `foundryAIService.setOpenSettingsCallback` (`ai.open_settings` bridge op → `App.tsx:876`), `openSaveRecovery` (`"save"`).

### 1b. Education settings view (educationController.ts srcdoc)

- `#centerSettingsView` (`position:absolute;inset:0;z-index:45`) appended into `#widgetShell`; opened via `switchNavSection('settings')` (global in iframe); closed via `.es-back` → `switchNavSection('home')`.
- 14 nav pages (`data-es`): home, personal, display, apps, ai, assistants, permissions, knowledge, academic, workflows, apis, challenges, diagnostics, privacy (+ `search` results page, not in nav).
- Page switching is a closure `show(k)` inside an IIFE — **not reachable directly**, but nav buttons carry `data-es` and a delegated click handler on the root calls `show()`. Host can trigger page changes by clicking `.es-nav [data-es="…"]` (same-origin `contentDocument` access already used by `mountEducationController`/`syncPanels`/`openAI`).
- Prefs persist to iframe `localStorage` key `education-admin-prefs-v1` (`data-pref` controls); profile to `education-account-profile`. srcdoc iframe shares the host origin → same localStorage as the React app.
- Draft pages already bridge-connected: `ai` page calls `ai.update_ollama_settings`, `ai.set_mode`, `ai.get_diagnostics` via `eduBridgeCall`; google state via `google.get_status`.

### 1c. Contract (replaces postMessage plan — same-origin DOM is simpler and matches existing patterns)

**Host → iframe:**
- `ctrl.openEducationSettings(page?: EsPageId)` — new method on the controller handle (alongside `openAI()`): calls `switchNavSection('settings')`, then clicks `.es-nav [data-es="page"]` if given. Implemented in `educationController.ts` host code (not srcdoc).
- `ctrl.getEducationSettingsState()` — returns `{ open, page }` read from iframe DOM.

**Iframe → host:**
- Extend `readInternalWorkspaceState()` to include `settingsOpen` (centerSettingsView visible) and `settingsPage` (active `.es-nav button.active` `data-es`, `null` when search/home overlay states apply). Flows through the existing `foundry:controller-state` CustomEvent — **no new message types required**.
- Embed host (React) subscribes to `foundry:controller-state` on `ctrl.getHost()`; when `settingsOpen && MIGRATED_PAGES.has(settingsPage)`, mount the mapped tab component.

**Embed geometry:** iframe internal coords → screen: `screen = frameEl.getBoundingClientRect().left/top + internal * density` (density=0.8, `transform-origin:0 0`). The frame element is clipped by a `clip-path` union of visible boxes — the overlay must be clipped to the same region or confined to `.es-main`'s rect (which is inside the main controller box, so normally safe). Track via rAF while settings open (same approach as `syncPanels`).

**Tab → page map (final):**

| System tab | Education page | Phase |
|---|---|---|
| ollama | `ai` | 3a |
| permissions | `permissions` | 3a |
| save | `save` (NEW page) | 3b |
| diagnostics + bridge | `diagnostics` | 3b |
| window | `windows` (NEW page) | 3c |
| canvas | `canvas` (NEW page) | 3c |
| applications | `apps` | 3c |
| storage + data + privacy | `privacy` | 3d |
| knowledge (+dead tab content) | `knowledge` | 3d |
| google | `apis` | 3d |
| academic (+dead tab content) | `academic` | 3d |
| general | `display` | 3e |

New nav entries `canvas`, `windows`, `save` are added hidden/disabled until their embed panel exists (phase 2 adds the nav items + empty sections; embeds fill them).

---

## Progress log

- **2026-12-21 — Phase 1 done; Phase 2 infra + first migration (3a pilot) done.**
  - `educationController.ts`: `settingsOpen`/`settingsPage` in controller state; `openEducationSettings(page)`; observers feed `foundry:controller-state`.
  - srcdoc: `windows`, `canvas`, `save` nav pages + placeholder sections added (17 pages + search).
  - New: `src/components/settings/EducationSettingsHost.tsx` (overlay on `.es-main`, rAF rect tracking), `settingsUi.tsx` (shared badge/time helpers), `OllamaSettingsHost`-equivalent `OllamaSettingsPanel.tsx`.
  - `App.tsx` mounts `EducationSettingsHost`; `SETTINGS_PAGE_PANELS = { ai: OllamaSettingsPanel }`.
  - Verified in browser (dist on :3210): pixel-exact overlay, page-switch show/hide, placeholders render; tsc + build PASS.
- **2026-12-21 — Phase 3 (all live tabs) + Phase 5 (entry-point redirect) done.**
  - New panels: `SaveSettingsPanel`, `DiagnosticsPagePanel` (bridge+diagnostics), `CanvasSettingsPanel`, `WindowSettingsPanel`, `ApplicationsSettingsPanel`, `GoogleSettingsPanel`, `PermissionsSettingsPanel`, `PrivacySettingsPanel` (data+storage), `GeneralSettingsPanel`. Shared hooks `useFoundrySettings`/`useActionFeedback` in `settingsUi.tsx`.
  - `SETTINGS_PAGE_PANELS` covers: ai, save, diagnostics, canvas, windows, apps, apis, permissions, privacy, display — every tab that had JSX in SettingsModal.
  - Phase 5: `openSystemSettings(tab)` + `SETTINGS_TAB_TO_EDU_PAGE` in App.tsx route header Settings, File-menu save/recovery, workspace settings and `ai.open_settings` to education pages. Escape hatch `localStorage["foundry.settingsModal"]="legacy"`; controller-absent falls back to modal.
  - Verified in browser (dist on :3210): all 10 pages render live embedded panels; header Settings opens `display`. tsc + build PASS.
- **Next:** Phase 4 restyle (awaiting user style decision) → Phase 6 cleanup (retire modal, dedupe education stubs, audit `education-admin-prefs-v1`, contract tests).

### 1d. Open risks confirmed

- `save` tab is only 25 lines — it delegates to `SaveRecoveryPanel`, which needs ~10 modal props (saveStatus, onSaveNow, boardId, elements…). The embed host must receive these from App.tsx (they already exist as App state).
- `data` tab calls `fetch("/api/boards/…")` — works unchanged inside embed (same origin).
- Dead tabs mean knowledge/academic/privacy system settings were never actually reachable — the education pages are currently the only UI. Their "draft" localStorage data (`education-admin-prefs-v1`) should be audited before stub removal (phase 6).
