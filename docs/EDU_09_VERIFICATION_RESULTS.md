# EDU-09 — Scientific Demonstrations, Learning Analytics & Teaching Workflows — Verification Results

**Status:** IMPLEMENTED — runtime-verified at bridge/tool level; live browser acceptance of the graphing iframe pending (see Outstanding).
**Date:** 2026-12-02
**Slate branch:** `codex/edu03-slate-foundry-connection` (nested `<SIBLING_SLATE>`)
**Slate root:** `master` (`<WORKSPACE>`)
**FOUNDRY:** `slate-edition` @ `96599dd` (no FOUNDRY code changes required for EDU-09)

---

## 1. Scope delivered

| Assignment item | Result |
| --- | --- |
| A. Scientific Graphing integration | QUANTUM LAB 3D app bridge implemented: in-app command client (`slateBridge.ts`), server-side expiring command mailbox, shell window controller, 4 Native Tools. Existing engine reused — no competing visualizer created. |
| B. Data Manager / learning analytics | `education.get_learning_analytics` + `education.get_course_progress`: bounded read-only aggregation over authorized FOUNDRY academic records (study time, tasks/assignments, SM-2 flashcards, choice boards, guides/plans/presentations, deadlines). FOUNDRY remains authoritative owner; no academic database duplicated. |
| C. Workflow Templates | 7 `EDUCATION`-category templates seeded into the existing `SlateWorkflowTemplateManager` (learning session, exam prep, scientific lesson, research & study, flashcard review, assignment prep, weekly review) + 2 tools to list/execute them through the existing orchestrator. No second workflow engine. |
| D. Native Tool Registry | 8 new `education.*` tools registered through `slate-education-tool-provider.js` inside the existing registry pipeline (schema validation → approval → trace). Live count reconciled: **45 education tools, 0 duplicates** (see §5). |

## 2. Scientific Graphing — actual engine inspection (EDU-09A)

Source: `<WORKSPACE>/2026-04-20-make-me-a-prototype-of-this\codex-intake\apps\3d-scientific-graphing-calculator` (untracked intake copy; served build at `Slate/ui/shell/scientific-graphing/`).

- **App identity:** "QUANTUM LAB 3D" — React 19 + Vite 6 + TypeScript, mathjs expression evaluation.
- **Renderer:** custom Canvas2D software 3D projection in `src/components/3DGraphCanvas.tsx` (~1500 lines). No Three.js/WebGL — "3D" is mathematical projection onto 2D canvas. Preset plots: surface, parametric, spherical, dataset (CSV), simulation.
- **Simulations:** Lorenz attractor (σ/ρ/β), gravitational N-body (G, mass ratio), wave/damping; sliders a/b/c.
- **I/O before EDU-09:** CSV/JSON state export and PNG snapshot existed client-side only; `/api/gemini/analyze` endpoint existed in the intake `server.ts` but is not part of the served static build. **No postMessage or remote-control API existed** — this was the integration gap.
- **Slate window:** `scientificGraphing` app id, route `/scientific-graphing/`, iframe window `ScientificGraphingWindow.js` + `ScientificGraphingRuntimeBridge.js` (ports 8088–8100 pool). Window registry entry unchanged.

## 3. What was built

### 3.1 In-app bridge (`src/slateBridge.ts`, NEW)

- Polls `GET /api/scientific-graphing/commands/pending?audience=app` every 2.5 s; executes `get_state`, `configure`, `load_dataset`, `select_plot`, `export_snapshot`; posts results to `/commands/:id/result`.
- Also accepts same-origin `postMessage` commands (`slate:graphing:command`) for direct shell→iframe pushes.
- Degrades silently on `file://` or unreachable host.
- `App.tsx` installs the bridge with an API over live React state (`latestRef`): `getState`, `applyConfiguration` (plot GraphItem, slider patch, simulation patch, preset select), `loadDataset` (validated x/y/z points → dataset plot with auto-range), `exportSnapshot` (png via largest-canvas `toDataURL` capped at 8 MB, csv, json, state), `selectPlot`.
- Rebuilt via `npm run build` (tsc clean); `index.html` asset paths kept relative (`./assets/`) to preserve `file://` mode; deployed to `Slate/ui/shell/scientific-graphing/`.

### 3.2 Server mailbox (`Slate/server/services/slate-scientific-graphing-bridge.js`, NEW)

- In-memory command store: audiences `shell` + `app`; types `open_demonstration`, `get_state`, `configure`, `load_dataset`, `select_plot`, `export_snapshot`.
- Commands PENDING → DELIVERED → RESULT; TTL 120 s (commands) / 300 s (results); per-audience queue cap 25; payload cap 512 KB; `waitForResult` with bounded timeout; client presence tracking.
- Routes (localhost-IP guarded, registered in `server.js` next to the static mount):
  - `GET /api/scientific-graphing/status`
  - `POST /api/scientific-graphing/commands`
  - `GET /api/scientific-graphing/commands/pending?audience=&limit=&client=`
  - `POST /api/scientific-graphing/commands/:id/result`
  - `GET /api/scientific-graphing/commands/:id`

### 3.3 Shell command client (`ScientificGraphingCommandClient.js`, NEW)

- Loaded via `ui/shell/index.html` (defer, after the window scripts).
- Polls `audience=shell`; `open_demonstration` calls `VAM.SlateWindowRegistry.open('scientificGraphing')` + `focus`, and forwards plot/sliders/simulation/dataset payloads into an `app`-audience `configure`/`load_dataset` command so the visualization applies once the iframe is live.

### 3.4 Education tools (`slate-education-tool-provider.js`)

| Tool | Approval | Behavior |
| --- | --- | --- |
| `education.open_demonstration` | no | enqueue shell `open_demonstration` (+ optional app configure/dataset); waits for window result |
| `education.configure_demonstration` | no | enqueue app `configure`/`load_dataset`/`select_plot`; requires app connected |
| `education.get_visualization_state` | no | returns `{available:false, reason:GRAPHING_APP_NOT_OPEN}` when the app isn't open — never fabricates state |
| `education.export_visualization` | **yes (WRITE)** | png written to `Slate/server/services/data/scientific-graphing-exports/`; csv/json also written; state returned inline |
| `education.get_learning_analytics` | no | aggregates FOUNDRY reads: study-sessions minutes, tasks/assignments completion+progress, flashcard decks/cards (SM-2 ease, due, weak → knowledge gaps), choice-board completion %, guides/plans/presentations counts, upcoming deadlines |
| `education.get_course_progress` | no | per-course rollup of the same records |
| `education.get_teaching_workflows` | no | lists `category=EDUCATION` templates from `SlateWorkflowTemplateManager` |
| `education.execute_learning_workflow` | **yes (WRITE)** | `createFromTemplate()` → workflow + orchestration via existing `slate-code-workflow-manager`/`slate-ai-orchestrator`; EDUCATION-category guard |

New dispatch capabilities: `__graphing__`, `__analytics__`, `__workflow__` inside the existing provider `execute()` — same registry pipeline (input-schema validation → approval governance → execution trace) as all other tools.

### 3.5 Teacher Mode (`slate-education-teacher-mode.js`)

- `EDUCATION_TOOL_IDS` expanded from 15 → **49 ids**: the previous list omitted every EDU-06/07/08 tool, so Teacher Mode could not call presentations, study guides, flashcards, UDL or choice-board tools. All are now allowlisted; approval policy still enforced per-tool by the registry.
- System prompt notes graphing/analytics/workflow availability and approval-gated mutations.

### 3.6 Workflow templates (`slate-workflow-template-manager.js`)

Seven `EDUCATION` templates seeded (steps use descriptive capability ids resolved best-effort through `slate-capability-router`; approval boundaries on record-mutating steps; verification on analytics/graphing-state steps):

`edu-learning-session`, `edu-exam-prep`, `edu-scientific-lesson`, `edu-research-study`, `edu-flashcard-review`, `edu-assignment-prep`, `edu-weekly-review`.

## 4. Verification evidence

| Check | Result |
| --- | --- |
| `tsc --noEmit` (graphing app) | PASS |
| `vite build` + esbuild server bundle | PASS — `index-B_EPo7Kx.js` (970 kB), bridge code confirmed inside bundle |
| `node --check` on all edited/added JS (server.js, provider, bridge, command client, template manager, teacher mode) | PASS |
| Template seeding | `mgr.list({category:'EDUCATION'})` → **7 templates**, correct step counts |
| Bridge mailbox unit flow | enqueue → pull (PENDING→DELIVERED, presence recorded) → submitResult → `getCommand` returns result — PASS |
| Live HTTP on running host (port 3004 test instance) | `GET /status` 200; `POST /commands` 201; `GET /pending` marks DELIVERED; `POST /:id/result` 200; invalid audience → 400 `GRAPHING_AUDIENCE_INVALID` — PASS |
| Live registry count | `getNormalizedTools` → **191 total tools, 45 `education.*`, group EDUCATION, 0 duplicates** |
| Live tool execution through registry pipeline | `education.get_visualization_state` → `state=completed`, `executionSource=mcp-adapter`, truthful `{available:false,GRAPHING_APP_NOT_OPEN}`; `education.get_teaching_workflows` → `state=completed`, 7 templates returned |
| Provider tool registration | all 8 new ids present in `listTools()`; `export_visualization` + `execute_learning_workflow` `requiresApproval=true`, others false |

**27 vs 33 reconciliation:** the "27" figure matched `slate-education-tool-provider.js` alone at EDU-05D; "33" was a stale projected count. Live truth after EDU-09: **45 education tools** across four providers (bridge 35 + applications 4 + productivity 6), zero duplicate ids after registry dedupe. No unintended duplicates were found or removed; no working capability was deleted.

## 5. Files changed

- `<WORKSPACE>/server.js` — bridge route registration (localhost-guarded).
- `<SIBLING_SLATE>\server\services\slate-scientific-graphing-bridge.js` — NEW mailbox + routes.
- `<SIBLING_SLATE>\server\services\slate-education-tool-provider.js` — 8 tools + `__graphing__`/`__analytics__`/`__workflow__` executors.
- `<SIBLING_SLATE>\server\services\slate-education-teacher-mode.js` — allowlist 15→49, prompt line.
- `<SIBLING_SLATE>\server\services\slate-workflow-template-manager.js` — 7 EDUCATION templates.
- `<SIBLING_SLATE>\ui\shell\index.html` — command-client script tag.
- `<SIBLING_SLATE>\ui\shell\src\ui\windows\scientific-graphing\ScientificGraphingCommandClient.js` — NEW.
- `<SIBLING_SLATE>\ui\shell\scientific-graphing\{index.html,assets\*}` — rebuilt app bundle with bridge.
- Graphing source: `…\codex-intake\apps\3d-scientific-graphing-calculator\src\{slateBridge.ts (NEW), App.tsx}`; build output also at `…\codex-intake\scientific-graphing\`.

No FOUNDRY, MORPH, AXISTRATUM, or the seven FOUNDRY App Library applications were modified.

## 6. Outstanding / not claimed complete

- **Live browser acceptance:** the graphing iframe round-trip (open window → configure → get_state → png export) was verified at the bridge/tool/HTTP level, not yet in a real browser session with the app open. The app-side poller activates only when the `scientificGraphing` window is open.
- **Owner-scoped authorization** for education proxy endpoints — still open (bridge routes are localhost-IP guarded only).
- Live Google Slides export; Google Workspace export verification; PDF/DOCX study-guide exports — unchanged, still outstanding.
- Accessibility validation; full Student Command Center browser acceptance; approved mutation execution tests — still outstanding.
- Canvas performance benchmarks at 100/500/1,000/5,000 elements (Wave 2 acceptance) — still outstanding.
- `education.execute_learning_workflow` creates workflow + orchestration records; step-level capability ids (`education.graphing`, `foundry.education`, etc.) resolve best-effort through the capability router and may report `UNKNOWN` system/surface until those capabilities are registered — the run is still created and approval-gated correctly.
- Data Manager service (`slate-data-manager-service.js`) itself was not extended; analytics are served by the education tools over FOUNDRY records per the "aggregated data, no duplicated academic DB" constraint.
