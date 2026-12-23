# FOUNDRY Architecture Compliance

Date: 2026-12-21 · Rules taken from the review brief §4. Verdict per rule, with evidence.

| Rule | Result | Evidence and notes |
|---|---|---|
| Preserve FOUNDRY's existing AI system | **Compliant (with a note)** | Ask AI routes through `foundryAIService.sendMessage` and the `education-ai` window (`App.tsx:865–871`). Slate-facing tools sit in `AIToolRegistry.ts`. **Note:** presentation generation does not use that system; `server.ts:3467` calls `ollamaAdapter` directly (see "execution authority" below). |
| Preserve the Education Controller | **Compliant** | Apps launch through `educationControllerAdapter.openApp`; registry in `ApplicationRegistry.ts`. The only controller edits in the working tree are this session's tab additions (single line 14), not part of the Handshake phase. |
| Reuse existing Slate and FOUNDRY services | **Compliant (fragile)** | Editor and export reuse the Slate Intelligence Toolkit `PresentationEngine`, `DocumentModel`, `ComponentRegistry`, `ExportServices` via relative imports `../../../../Slate/apps/slate-ai-intelligence-toolkit/...`. Reuse is right; the coupling is by file path, so FOUNDRY alone does not build. |
| No duplicate databases | **Mostly compliant, one exception** | Presentations, guides, decks, lesson plans, boards all live in `SharedDatabase` (SQLite). Exception: the embedded planner stores lessons in browser `localStorage` (`uds-lessons-v1`) alongside the `lesson_plans` table. FOUNDRY-CLASS keeps its own local course list (reads FOUNDRY through Slate's read-only proxy). |
| No duplicate execution authorities | **Needs a ruling** | Two places can run generation: FOUNDRY server → Ollama directly (`server.ts:3467`) and the Slate host's tool registry (single-use approvals; `presentationAuthorization.ts` header comment). Authorization comment says Slate's approval gate is what makes `slate-ai` writes safe, but FOUNDRY's own UI path has no approval step and its identity check is spoofable (U1). Two PPTX/HTML export paths (server PPTX from flat data vs client HTML from the visual tree) are an internal duplication that already diverges (U6). |
| No OpenClaw | **Compliant for new work** | Search of FOUNDRY source finds `OpenClaw` only in `src/services/educationController.ts` (a provider `<option>` and a "Not connected" settings section). `git log -S"OpenClaw"` shows it arrived in the initial commit `659383b`, i.e. pre-existing, not introduced by the Handshake work. Noted for the owner; not changed. |
| Do not modify application code during review | **Compliant** | No application file was changed by this review. Only files under `docs/secondary-review/` were created. The working tree already carried uncommitted edits from earlier work in this session (`ApplicationCardView.tsx`, `educationController.ts`, etc.); the running `dist` (built 2026-12-20 09:16) does not include them. |
| No restarts without restart safety | **Compliant** | Nothing was restarted. Processes observed listening: 3210 (FOUNDRY), 3002 (Slate), 8080 (FOUNDRY-CLASS dev server), 11434 (Ollama). |
| Do not accept previous reports as proof | **Compliant** | Reports were read for claims only. Each claim in the matrix is tied to code or to live responses. |

## Server-side permission architecture (rule: "verify API routes and server-side permissions")

- Design intent (`presentationAuthorization.ts`): single-user local app; identity from transport facts; per-operation policy table; delete denied; external export denied.
- Reality: 32 route registrations use the middleware (presentations, study-guides write paths, flashcards write paths, knowledge documents delete, toolkit check/research, `/api/exports/save`). The rest of `/api/academic/*` does not.
- Header spoofing demonstrated (U1). Binding to `0.0.0.0` widens exposure; firewall posture was not checked.
- Recommendation inside existing architecture: keep the policy table, but (a) bind to loopback unless a remote deployment is intended, (b) replace the header check with a per-session token issued to the FOUNDRY UI (the bridge-token mechanism for Slate already exists), (c) apply one router-level guard to `/api/academic/*` and `/api/education/*` instead of per-route calls so new routes cannot be forgotten.

## Database ownership (rule: "verify database ownership and persistence")
- Owner: `SharedDatabase` (`src/server/database/SharedDatabase.ts`), tables created at lines ~282–665; presentations carry `revision`, `slide_documents_json`, `slide_documents_revision`, `deck_theme`.
- Persistence checked in source: upsert on conflict (1986), JSON columns parse on read (1970–1983). Persistence **after server restart** and **reopen in editor** was not run.
- Live counts (read with header): 4 presentations, 8 study guides, 6 flashcard decks, 7 lesson plans, 7 choice boards. Several are likely seeded/demo rows (`demo_pres_eng205_essay`); I did not separate demo from user data.
