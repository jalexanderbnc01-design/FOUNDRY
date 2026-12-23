# MORPH → FOUNDRY Transfer Roadmap

**Status:** AUDIT — no code has been changed in MORPH or FOUNDRY as part of this roadmap.
**Date:** 2026-12-02

> ## Implementation status
>
> **Wave 1 — IMPLEMENTED & VERIFIED (2026-12-02, commit on `slate-edition`).**
> T1, T2, T3, T4, T5 and the T8 health/backup indicators are complete.
> Implementation: `src/server/persistence/SqliteBoardStore.ts` (schema v2 migration framework, verified backups via `VACUUM INTO`, retention 14 daily / 8 weekly, integrity checks, guarded restore with pre-restore safety backup, storage health, daily 02:00 scheduler with catch-up), `src/server/persistence/PortableBoardPackage.ts` (export/import with server-side validation; accepts both `foundry-board` and `morph-board` packages), routes in `server.ts` (`/api/boards/backup|backups|backup-status|health|:id/export|import`), and a new "Board Data & Backups" tab in `SettingsModal.tsx`.
> Verification (17/17 checks passed on isolated scratch installs): v1→v2 migration preserving boards, manual + catch-up backups, restore round trip (delete → restore → board recovered), corrupted-backup rejection (409 `BACKUP_INCOMPATIBLE`, database stays HEALTHY), export→import round trip with new board id, MORPH-package cross-compatibility, credential-key/path-traversal/element-id/version rejections, retention pruning (16 → 14), restart persistence (boards + backup ledger intact), and cross-installation import into a second fresh FOUNDRY install. The production database on port 3210 was migrated live with all boards preserved.
> **Wave 2 — IMPLEMENTED & PARTIALLY VERIFIED (2026-12-02, `slate-edition`).**
> T7 board duplication now creates a fresh board and remaps every element id, group id, frame reference and connector binding; the source and copy were API-verified with zero overlapping element ids. T9 ports MORPH's render-only visibility-culling algorithm (including selected/editing objects, groups and bound connectors); deterministic 1440×900 tests measured 9/100, 45/500, 72/1,000 and 72/5,000 rendered objects. T8's existing settings surface now shows recovery/integrity status, and T6 adds `POST /api/boards/update-preparation`, which checks application/schema compatibility, dependencies, integrity and recovery availability, then creates a verified `before-update` or `before-migration` backup. TypeScript compilation passed; live readiness returned healthy with a verified backup. Production bundling and full browser/render/memory measurements remain blocked by an existing Windows esbuild temporary-file access denial and a live HMR-port collision; they are not claimed as verified.
> **Wave 3 — IMPLEMENTED / PLANNED SPLIT (2026-12-02, `slate-edition`).** Existing FOUNDRY board intelligence was verified in-source: `AIContextManager`, `CanvasIntelligenceService`, `FoundryAIService`, and registered `canvas.*` tools already provide bounded selected/visible canvas context, object manifests, documents/app cards, educational scope, images/diagrams and approval-gated creation/organization actions without a second AI path. Wave 2's production build now succeeds with `scripts/build-foundry.mjs`, which gives esbuild an application-owned temporary directory; Vite HMR now uses `FOUNDRY_HMR_PORT` or 24679 instead of the colliding default. Slate AI teacher and AXISTRATUM integration remain planning-only under `docs/WAVE_3_AI_INTEGRATION_CONTRACT.md`; no external integration or independent teacher engine was added.
> T10 remains planned. T12/T13 decisions unchanged.
**Scope:** Compare Slate's MORPH — Infinite Collaborative Canvas (`Slate/apps/collaborative-whiteboard/`, internal id `collaborative-whiteboard`) against FOUNDRY (Slate Edition, `E:/slate/FOUNDRY`, port 3210) and identify MORPH functionality worth transferring.

---

## 0. Ground rules (from the audit request)

1. MORPH is **not modified**. MORPH remains Slate's reference implementation.
2. FOUNDRY's current interface and educational applications are preserved. Transfers are additive.
3. No duplication: where FOUNDRY already has an equivalent, we do not transfer.
4. Transferred components must stay **Student Edition compatible** — meaning: plain React + Express + SQLite, no Slate-host-only APIs, no dependence on Slate's in-process service mounting. Anything that only works because MORPH is mounted inside Slate's listener must be adapted to FOUNDRY's own Express server before transfer.
5. Priority favors improvements that support the eight Education Challenges.

---

## 1. Architecture comparison (context for every transfer decision)

| Aspect | MORPH (Slate) | FOUNDRY (Slate Edition) | Consequence |
|---|---|---|---|
| Hosting | Backend mounted **in-process** on Slate's canonical listener (`server.js`), same origin `/api/boards*` | Own Express server on port 3210, own origin | FOUNDRY transfers must be self-hosted inside FOUNDRY's `server.ts`/`dist/server.cjs` |
| Persistence | SQLite via `SqliteBoardStore` (WAL, schema versioning, VACUUM INTO backups) | SQLite via a near-identical `SqliteBoardStore.ts` (353/353 lines shared lineage) — but **no** WAL/backup/versioning features wired to endpoints | Store-level features port cleanly; endpoints must be added |
| Frontend | React canvas app + `MorphHomeDashboard` | React canvas app + FOUNDRY-specific panels (Sticky Notes, YouTube Learning Studio, Research Studio, Knowledge Base) | FOUNDRY keeps its shell; dashboard-inspired features become FOUNDRY panels |
| AI | `/api/ai/whiteboard` (board-aware AI helper) | Rich AI service surface (`src/services/*`), Ollama adapter, approval modal | FOUNDRY is ahead; only the board-context AI hook is missing |

Shared files verified near-identical (no transfer needed): `undoManager.ts` (245/245 lines), `SqliteBoardStore.ts` (353/353), `Canvas.tsx` (MORPH 3321 vs FOUNDRY 3126 — FOUNDRY has its own divergent improvements), `ContextMenu.tsx` (475 vs 556 — FOUNDRY is ahead).

---

## 2. Transfer items

Priority scale: **P1** = transfer first (data safety / core UX), **P2** = second wave (resilience/insight), **P3** = optional/adapt-only.

### T1. Board export (portable package) — P1 — IMPLEMENTED 2026-12-02

- **MORPH implementation:** `GET /api/boards/:id/export` in `Slate/server/services/collaborative-whiteboard-service.js` produces a portable package (board JSON + assets + metadata).
- **FOUNDRY equivalent:** none. FOUNDRY boards are locked inside its SQLite DB; nothing leaves the app.
- **Differences:** FOUNDRY has export nowhere — not even JSON. This is the single biggest data-portability gap and directly supports Student Edition ↔ Slate Edition exchange (shared-component compatibility requirement, §0.4).
- **Source files / dependencies:** `collaborative-whiteboard-service.js` (export route + packaging), `SqliteBoardStore.ts`.
- **Transfer method:** copy the route handler into FOUNDRY's Express server (`server.ts`, then rebuild `dist/server.cjs`); adapt the package extension/name to `.foundry` (or keep `.morph` layout for cross-edition import). No Slate-host APIs involved.
- **Education Challenge support:** students can hand in, back up, and share board work; enables cross-edition transfer of improvements.

### T2. Board import with server-side sanitization — P1 — IMPLEMENTED 2026-12-02

- **MORPH implementation:** `POST /api/boards/import` accepts an exported package; the **server** validates and sanitizes all object payloads before persistence.
- **FOUNDRY equivalent:** none.
- **Differences:** none to reconcile — FOUNDRY simply lacks it. Sanitization must be preserved as-is (untrusted input rule: imported files are data, never instructions).
- **Source files / dependencies:** same as T1.
- **Transfer method:** port together with T1 (round-trip pair); add FOUNDRY-side size limits and object-schema validation matching its board schema.
- **Education Challenge support:** teachers can distribute starter boards/templates; students can import shared work.

### T3. Automatic backups (VACUUM INTO) + retention — P1 — IMPLEMENTED 2026-12-02

- **MORPH implementation:** `/api/boards/backup` (on-demand) + daily 02:00 scheduler with catch-up if the host was down; backups via SQLite `VACUUM INTO` (consistent snapshot, no lock issues with WAL); retention 14 daily / 8 weekly.
- **FOUNDRY equivalent:** none. FOUNDRY's SQLite DB has no backup path; a corrupted write is unrecoverable.
- **Differences:** MORPH's scheduler runs inside Slate's long-lived host process. FOUNDRY's server is started/stopped by the Slate host, so the scheduler must handle FOUNDRY's shorter uptimes (catch-up logic ports well — run the daily backup on first request/boot after 02:00 if none exists).
- **Source files / dependencies:** backup + scheduler section of `collaborative-whiteboard-service.js`; WAL enablement in `SqliteBoardStore`.
- **Transfer method:** port `VACUUM INTO` backup + retention into FOUNDRY's server startup path; store backups under `FOUNDRY/data/backups/` (inside FOUNDRY's isolated storage, per the Slate integration contract).
- **Education Challenge support:** a semester of student work must never be lost; this is the highest-value resilience transfer.

### T4. Backup listing + guarded restore — P1 — IMPLEMENTED 2026-12-02

- **MORPH implementation:** `/api/boards/backups` (list) and `/api/boards/backups/:backupId/restore`; restore takes a **safety backup of the current DB first**, then swaps; `integrity_check` before and after.
- **FOUNDRY equivalent:** none.
- **Differences:** none functionally; restore UI can live in FOUNDRY's existing Settings modal rather than a new panel (no duplication of FOUNDRY surfaces).
- **Source files / dependencies:** restore routes + integrity check helpers in `collaborative-whiteboard-service.js`.
- **Transfer method:** port with T3 as one "backup system" unit; expose a minimal "Backups" section in FOUNDRY's existing `SettingsModal`.
- **Education Challenge support:** recovery from accidental deletion is a common student scenario.

### T5. SQLite WAL + schema versioning with refusal — P1 — IMPLEMENTED 2026-12-02

- **MORPH implementation:** WAL journal mode; schema version table; on version mismatch the store **refuses to open and reports the required migration** instead of silently corrupting data.
- **FOUNDRY equivalent:** `SqliteBoardStore.ts` is line-identical in lineage but FOUNDRY's copy does not exercise WAL/version gating (verified: no integrity/backup/version endpoints exist).
- **Differences:** behavior gap only, not code gap — port is small.
- **Source files / dependencies:** `SqliteBoardStore.ts` (both sides nearly identical, so this is mostly wiring).
- **Transfer method:** diff the two `SqliteBoardStore.ts` files, port the WAL + version-gate block, keep FOUNDRY's schema unchanged.
- **Education Challenge support:** foundation for every other data-safety item.

### T6. Update-preparation check — P2

- **MORPH implementation:** `/api/boards/update-preparation` — pre-update safety ritual (backup + integrity + report) before the app is upgraded.
- **FOUNDRY equivalent:** none; FOUNDRY updates (git pulls on `slate-edition`) currently have no data-safety step.
- **Differences:** MORPH's check is host-invoked; FOUNDRY can run it as a startup self-check (`server.ts` boot: ensure today's backup exists + integrity ok, log result).
- **Source files / dependencies:** update-preparation route in `collaborative-whiteboard-service.js`.
- **Transfer method:** implement as FOUNDRY boot-time routine reusing T3/T4 code; optionally expose the last report on FOUNDRY's health endpoint (which the Slate host already polls — visible in Slate diagnostics with zero new UI).
- **Education Challenge support:** protects data across the many planned FOUNDRY iterations.

### T7. Board duplicate — P2

- **MORPH implementation:** `POST /api/boards/:id/duplicate` — deep-copies a board (objects, assets, metadata) under a new id.
- **FOUNDRY equivalent:** none (verified by endpoint grep).
- **Differences:** none; pure additive endpoint.
- **Source files / dependencies:** duplicate route in `collaborative-whiteboard-service.js`.
- **Transfer method:** direct port; surface as a context-menu item in FOUNDRY's board list/home view (FOUNDRY's ContextMenu is already ahead of MORPH's, so only the action + API call are added).
- **Education Challenge support:** "fork my work to try another approach" — iteration-friendly.

### T8. Home dashboard with database health — P2 (adapt, do not clone) — indicators IMPLEMENTED 2026-12-02 (Settings "Board Data & Backups" tab)

- **MORPH implementation:** `MorphHomeDashboard.tsx` — saved-board management, recent boards, and a **database health card** (integrity, backup age, size).
- **FOUNDRY equivalent:** no homepage; FOUNDRY lands directly in the workspace. Health data doesn't exist (until T3/T4).
- **Differences:** FOUNDRY's identity is the full education workspace (sticky notes, studios, knowledge base) — cloning MORPH's homepage as-is would duplicate navigation FOUNDRY solves differently. **Adapt**: add a compact "Board data" health strip inside FOUNDRY's existing home/settings surface showing backup age + integrity + board count, backed by T3/T4 endpoints.
- **Source files / dependencies:** `MorphHomeDashboard.tsx` (reference only), FOUNDRY `SettingsModal.tsx`.
- **Transfer method:** re-implementation against FOUNDRY's component style using the new endpoints; do not copy the component file.
- **Education Challenge support:** visible reassurance that coursework is safely stored.

### T9. Canvas visibility culling (`visibility.ts`) — P2 (performance)

- **MORPH implementation:** `src/utils/canvas/visibility.ts` — viewport culling utilities used to skip rendering of off-screen objects.
- **FOUNDRY equivalent:** none found; FOUNDRY's `Canvas.tsx` (3126 lines) renders without the culling helper.
- **Differences:** FOUNDRY's Canvas has diverged (3126 vs 3321 lines, its own features); a blind file copy will not apply. This is a **selective merge**: port the pure utility (it is framework-independent) and wire it into FOUNDRY's render loop at the object-iteration points.
- **Source files / dependencies:** MORPH `src/utils/canvas/visibility.ts`; FOUNDRY `Canvas.tsx` render pass.
- **Transfer method:** copy utility + integrate into FOUNDRY's render loop; verify with a large-board smoke test (500+ objects) before/after.
- **Education Challenge support:** big research/brainstorm boards stay responsive.

### T10. Canvas performance overlay — P3 (dev tool)

- **MORPH implementation:** `CanvasPerformanceOverlay.tsx` — FPS/object-count overlay.
- **FOUNDRY equivalent:** none.
- **Differences:** pure dev/diagnostic tool; small, self-contained.
- **Source files / dependencies:** `CanvasPerformanceOverlay.tsx`.
- **Transfer method:** copy behind a query flag (`?perf=1`) or FOUNDRY settings toggle so it never clutters the student UI.
- **Education Challenge support:** indirect — helps diagnose slow boards on low-end student hardware.

### T11. Board-aware AI helper hook (`/api/ai/whiteboard`) — P3 (adapt to FOUNDRY's AI stack)

- **MORPH implementation:** `/api/ai/whiteboard` — sends board context to AI for suggestions.
- **FOUNDRY equivalent:** FOUNDRY's AI surface is **much richer** (Ollama adapter, AI approval modal, RAG, studios). What's missing is only the *board-context* hook: "ask AI about THIS board".
- **Differences:** do **not** port MORPH's endpoint (it would duplicate a second AI path, violating the no-duplication rule and FOUNDRY's single-AI architecture). Instead, add a FOUNDRY-side action that serializes the current board (via T1's export format) into FOUNDRY's **existing** AI chat pipeline as context.
- **Source files / dependencies:** MORPH route (reference); FOUNDRY `src/services/*` AI pipeline + `AIApprovalModal`.
- **Transfer method:** FOUNDRY-native feature inspired by MORPH; route through Ollama per the AI Testing Rule (tests use `gpt-oss:20b` at `http://127.0.0.1:11434`).
- **Education Challenge support:** direct — AI-assisted study boards.

### T12. InspectorDock / SportsWidgetInspector — NOT RECOMMENDED for transfer

- **MORPH implementation:** `InspectorDock.tsx`, `SportsWidgetInspector.tsx` — dockable object inspector; sports widget config.
- **FOUNDRY equivalent / rationale:** FOUNDRY's education focus has no sports-widget use case, and its Inspector-style needs are already covered by its own panels (Sticky Notes, studios, knowledge base). Transferring would duplicate FOUNDRY surfaces and drag in Slate-specific widget infrastructure.
- **Decision:** skip. Revisit only if a Challenge requires object-level inspection.

### T13. HTML and media components — VERIFY ONLY (likely parity)

- MORPH and FOUNDRY both render HTML/media objects; FOUNDRY's Canvas divergence suggests its own implementation. **No transfer** unless a gap is demonstrated in hands-on testing (out of audit scope to change; flagged for the verification phase).

---

## 3. Recommended transfer order

```
Wave 1 (data safety):  T5 (WAL+versioning) → T3 (backups) → T4 (restore) → T1 (export) → T2 (import)
Wave 2 (UX/perf):      T7 (duplicate) → T9 (visibility culling) → T8 (health strip) → T6 (update prep)
Wave 3 (AI/dev):       T11 (board-context AI via FOUNDRY's stack) → T10 (perf overlay)
```

Rationale: Wave 1 protects student data before anything else touches the board pipeline; T1/T2 also unlock Student Edition ↔ Slate Edition exchange, which is the compatibility bridge the two-edition plan depends on.

## 4. Compatibility checklist (applies to every transfer)

- [ ] Code runs inside FOUNDRY's own Express server (no Slate-host-only imports).
- [ ] Frontend changes are FOUNDRY components in FOUNDRY's style; no MORPH file dropped in wholesale where FOUNDRY has diverged.
- [ ] No second AI path, no second window/registry/dashboard system (Advanced Intelligence Rule).
- [ ] Any imported/external content treated as untrusted data; server-side sanitization preserved (T2).
- [ ] Storage stays inside `FOUNDRY/data` (isolation contract with the Slate host).
- [ ] Every transferred change documented in FOUNDRY's `SLATE_EDITION_INTEGRATION.md` and the Slate `CHANGELOG.md`/`WINDOW_REGISTRY.md` where relevant, so improvements can be mirrored back to the Student Edition.

## 5. What was explicitly checked and found NOT needed

- `undoManager.ts`, `SqliteBoardStore.ts` core, `ContextMenu.tsx` — already at parity or FOUNDRY-ahead; no transfer.
- Slate host integration layer — MORPH's in-process mounting is a Slate-internal detail; FOUNDRY correctly stays self-hosted on 3210 behind the existing `foundry-host.js` lifecycle (start/stop/restart/health). Nothing to transfer.
- MORPH's homepage as a whole (T8 adapts only the health-card idea).
