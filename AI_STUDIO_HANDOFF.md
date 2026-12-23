# AI Studio UI handoff

This branch (`ai-studio-ui`) is a UI export of the Slate / FOUNDRY student workspace, prepared so AI Studio can run and preview the windows and panels without the full Slate host. It contains source, public assets and configuration only. It contains no credentials, no live databases, no uploads, no personal documents, no student records and no private media.

It is a snapshot taken from the local working copy at FOUNDRY commit `fa58bb5` plus uncommitted Phase 9B-2 changes (see "Checkpoint" below). It is not a redesign. Do not change the UI in this branch as part of the export; AI Studio performs the visual upgrade.

## 1. Layout

The branch uses a mirror layout. The folders sit side by side, the same as on the developer machine:

```
FOUNDRY/              main workspace app (Vite + React, Express/WebSocket server)
FOUNDRY-CLASS/        Class app (Vite + React), standalone
FOUNDRY-NOTEBOOK/     Notebook app (Vite + React), standalone
Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/   shared design engine imported by FOUNDRY
```

The layout is required. FOUNDRY imports the design engine with relative paths such as `../../../../Slate/apps/slate-ai-intelligence-toolkit/...`, which only resolve when `Slate/` is a sibling of the `FOUNDRY/` folder. Do not flatten the tree.

This branch does not share history with `main`. `main` has the FOUNDRY app at the repository root. This branch was created as an orphan so that its history does not contain the live database or uploads that `main` tracks (see section 8).

## 2. Application and window inventory

### FOUNDRY (`FOUNDRY/`)

Main canvas workspace. Entry points: `index.html`, `src/` (React), `server.ts` (Express + WebSocket, bundled to `dist/server.cjs`).

Studio and app windows (ids as used in code, `appId` / `windowId`):

| Window / app | Where it lives | Notes |
|---|---|---|
| Education Studio | `src/services/educationController.ts`, `src/services/ApplicationRegistry.ts`, `src/components/EducationAppsMenu.tsx` | Needs the Slate host bridge for `/api/education/*` (503 standalone) |
| Research Studio | `src/services/researchController.ts`, `src/services/studios/StudioManager.ts` | Opens as a studio window; standalone safe |
| Student Hub | `src/components/studentHub/StudentHubPanel.tsx`, `src/services/studentHub/studentHubClient.ts` | Modal with sections Overview, Courses, Assignments, Progress, Study Plan, Practice, Resources, Academic Information, Action Items, Financial, Personal, Documents. Shows "Identity not configured" standalone (403 on `/api/academic/student/*`, expected) |
| Mind Feed | `src/server/mindFeed/`, `src/components/studentHub/StudentHubPanel.tsx` | Shows "Feed unavailable" standalone (no student identity) |
| Slate Notes Library | `src/components/` (notes library panel) | Notion tree calls return 503 standalone |
| Notebook (lesson notebook) | `src/components/LessonNotebookPanel.tsx`, `src/components/canvas/DocumentAndTableView.tsx` | |
| Class | `src/components/canvas/ApplicationCardView.tsx` and `FOUNDRY-CLASS/` | `FOUNDRY-CLASS/` is the standalone app |
| Settings (Education Account) | settings windows, `src/components/AccountLoginPanel.tsx` | |
| Slate AI Teacher | floating window, `src/services/ai/FoundryAIService.ts` | Ready state, "Start Lesson" |
| Templates, Imports (HTML & JSON), Keyboard Shortcuts | sidebar / menus | |
| Canvas tools | `src/components/Canvas.tsx`, `src/components/canvas/` (relationship inspector, relationship suggestions, property panels) | |
| Presentation editor | `src/components/presentation/EmbeddedPresentationEditor.tsx` | Imports the design engine |
| Properties panel | `src/components/PropertiesPanel.tsx` | Floating panel, manual placement |

Full registry: `src/services/ApplicationRegistry.ts`. Window management: `src/services/WindowManager.ts`.

### FOUNDRY-CLASS (`FOUNDRY-CLASS/`)

Standalone Vite + React app (`src/`, `public/wallpapers/`). Scripts: `dev`, `build`, `preview`, `test` (vitest).

### FOUNDRY-NOTEBOOK (`FOUNDRY-NOTEBOOK/`)

Standalone Vite + React app with Drizzle and Supabase configuration (`drizzle/`, `supabase/config.toml`; no credentials included). Scripts: `dev` (port 3000), `build`, `preview`, `test` (vitest).

### Slate design engine (`Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/`)

Imported by FOUNDRY (`EmbeddedPresentationEditor.tsx`, `FoundryToolkitPanelManager.ts`, `presentationDocumentAdapter.ts`, `server.ts` line 32 for `exportPalettes`, `src/index.css` for Tailwind `@source`). It imports `react`, `lucide-react`, `jszip` and `pptxgenjs`.

## 3. Files and dependencies

- Each app has its own `package.json` and lockfile. Install each app separately (`npm ci`).
- FOUNDRY: `vite.config.ts` aliases `react`, `react-dom`, `lucide-react`, `jszip` and `pptxgenjs` to FOUNDRY's own `node_modules`. The aliases stop the design engine from loading a second copy of React, and let it resolve its packages without a `node_modules` above `Slate/`. Do not remove them.
- `FOUNDRY/firebase-applet-config.json` is a blank placeholder. The real file was not included. `src/services/google/GoogleOAuthManager.ts` and `server.ts` import it, so the file must exist. Google sign-in is disabled until real values are supplied by the developer.
- `FOUNDRY/.env.example` and `FOUNDRY/foundry-server/.env.example` list variable names with placeholder values only. Create a local `.env` from them if needed. Never commit `.env`.
- Playwright is not declared in FOUNDRY's `package.json`. Install it separately to run UI tests.

## 4. UI architecture

- React 19 + TypeScript + Tailwind, built by Vite.
- Canvas-based workspace with floating windows managed by `WindowManager`. Windows can be auto-placed (`metadata.autoPlacement`) or placed manually. Manual placement is authoritative and must not be overridden.
- Relationship (link) inspector and Connect flow: Connect opens the inspector and writes nothing. Proposals are saved only with "Add for review".
- The server (`server.ts`) serves the built UI from `dist/` in production, exposes `/api/*`, and runs WebSocket sync. The shared database is SQLite; the default path is `data/` under the working directory. Do not point it at a real database.
- Education features go through a host bridge (`SLATE_HOST_URL`, `FOUNDRY_EDUCATION_BRIDGE_TOKEN`). When `SLATE_HOST_URL` is unset the app runs in standalone mode.

## 5. Startup instructions

Requirements: Node.js (the test used Node v26.13.1; use the version the developer team uses), npm.

FOUNDRY (main app):

```powershell
cd FOUNDRY
npm ci
npm run build
$env:NODE_ENV = "production"; $env:PORT = "3000"; npm start
```

Open `http://127.0.0.1:3000/`. Choose "Continue as guest" to reach the workspace without an account.

Development server (hot reload): `npm run dev` from `FOUNDRY/`. Use a separate port, and do not expose it.

FOUNDRY-CLASS and FOUNDRY-NOTEBOOK:

```powershell
cd FOUNDRY-CLASS
npm ci
npm run build
npm run preview
```

```powershell
cd FOUNDRY-NOTEBOOK
npm ci
npm run build
npm run preview
```

Tests (optional): `npm test` in each app. In FOUNDRY, UI tests use `npm run test:ui-quality` after installing Playwright.

Important: `npm start` reads `dist/` from the working directory. Run it from the app folder, or copy `dist/` to the folder you run it from.

## 6. Existing functionality to preserve

These behaviours were verified and must not change:

- Standalone start with no Slate host: the UI loads, guest mode works, and there are no page errors.
- The launchers Education Studio, Research Studio, Slate Notes Library, Templates, Imports (HTML & JSON), Student Hub, Settings and Keyboard Shortcuts open without page errors (see section 7).
- Student Hub reports "Identity not configured" rather than showing demo data.
- Mind Feed reports "Feed unavailable" rather than showing demo data.
- Connect in the relationship inspector is preview-only, and "Add for review" is the only write.
- Manual floating-panel placement is preserved after reload.
- Slate AI Teacher shows its "Ready / Start Lesson" state with no active session.

## 7. Test evidence for this branch

Run in an isolated copy, not the developer's working copy or live database.

| Check | Result |
|---|---|
| `npm ci` in FOUNDRY, FOUNDRY-CLASS, FOUNDRY-NOTEBOOK (fresh clone) | Pass (exit 0) |
| `npm run build` in FOUNDRY | Pass (exit 0) after the vite alias fix in section 3 |
| `vite build` in FOUNDRY-CLASS | Pass (exit 0) |
| `vite build` in FOUNDRY-NOTEBOOK | Pass (exit 0) |
| Standalone production server on an isolated port with a scratch working directory | `/` 200, `/api/health` 200, entry script 200 |
| Headless Chromium: guest entry, 8 launchers clicked, page errors | No page errors in any launch |
| Visual check of launches | Research Studio, Settings, Student Hub and Slate Notes Library visually confirmed. Education Studio: the student rail and Mind Feed rendered, the studio window itself was not clearly confirmed. Templates, Imports and Keyboard Shortcuts: clicked, not visually checked |

Expected standalone responses (not defects): `/api/education/context`, `/api/education/context/session`, `/api/education/foundry-knowledge/push` and `/api/education/slate-library/notion/tree` return 503 without the host. `/api/academic/student/*` returns 403 without a student identity.

Not tested: FOUNDRY and Class unit tests (`npm test`), TypeScript typecheck (`npm run lint`), FOUNDRY-CLASS and FOUNDRY-NOTEBOOK runtime behaviour beyond the build, the Slate host integration, the education bridge, mobile layouts, and the Phase 9B-2 overlap probes on this branch.

## 8. Known issues and limitations

1. **Live data exists in `main` history (action needed).** `origin/main` tracks `data/foundry_education.db`, `foundry-server/data/foundry_education.db` and eight files in `foundry-server/data/uploads/`. They are not in this branch, but they remain in `main`'s history. Decide whether to rewrite that history and rotate anything that was in them.
2. **Demo seed data is in the source.** `FOUNDRY/foundry-server/src/database/seed/demo_seed.ts` and `FOUNDRY/src/server/database/SharedDatabase.ts` create a fictional institution (`sut.edu`, `nis.edu`) and a demo student (Alex Rivera, ST-2026-0042). It is fictional and not a live record, but it appears in the UI as seeded data. Remove or review it before any production use. Do not add new demo fallbacks.
3. **Google sign-in is disabled** until `firebase-applet-config.json` has real values.
4. **Standalone mode**: education, academic and Notion-backed features show unavailable states by design (503/403 above).
5. **Known UI issues from the 9B-2 checkpoint** (see section 9): the Slate AI Teacher floating window overlaps Properties and the relationship inspector at 1440 px (pre-existing). The 1024 px Connect-first overlap is not measured. Focus-on-open for the relationship inspector is not implemented. The App coupling and naming items (F6, F7) are not started.
6. **Uncommitted changes are included.** `FOUNDRY/src/components/canvas/RelationshipInspector.tsx` contains Phase 9B-2 changes that are not in commit `fa58bb5`.
7. **Class and Notebook are separate repositories** in the development environment. Their local changes (Class: 15 modified, 17 untracked; Notebook: 66 modified, 14 deleted, 36 untracked, as counted in the working copy at export) are not reconciled with their origin repositories. This branch takes their current working-copy state.
8. **Excluded from this branch on purpose**: `.env` files, all `*.db` / `*.sqlite` files and WAL/SHM files, `foundry-server/data/`, uploads, backups, logs, build output, `node_modules`, the recovery checkpoint folder, zip archives, the AI Studio working assets under `public/assets/aistudio/` (pasted notes, preview dumps and screenshots that may contain personal content), phase evidence screenshots under `FOUNDRY/docs/`, and a stray CSS dump (`extracted_sticky.txt`).
9. **Test-only credentials in source**: `FOUNDRY/foundry-server/scripts/benchmark.ts` and `FOUNDRY/foundry-server/tests/stage_f_integration.test.ts` set `JWT_SECRET` to fixed local test strings. They are not production secrets, but rotate or remove them if the branch is published.

## 9. Checkpoint (development state at export)

- FOUNDRY: HEAD `fa58bb5` on branch `slate-edition`. Phases 8A and 8B passed. Phase 9A investigation complete. Phase 9B-1 (Connect preview-only) complete. Phase 9B-2 (inspector overlap) uncommitted; F2 fixed at 1440 and 1280 px, F3 partly done (role, label, Escape), F4 and F5 done. Open: F3 focus-on-open, F6, F7, and 1024 px Connect-first measurement.
- Evidence: `E:\slate\review-evidence\phase-9b2-inspector-overlap\PHASE_9B2_INSPECTOR_FIXES.md`.
- Resume point for the development work: `E:\slate\review-evidence\ai-studio-ui-checkpoint\CHECKPOINT.md`.
