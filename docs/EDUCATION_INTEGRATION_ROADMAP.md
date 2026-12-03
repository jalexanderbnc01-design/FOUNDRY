# EDU-01 — Integration Roadmap

## Phase A — identity and contracts

Inventory application IDs, owners, health probes, data classifications and stable course/project/material IDs. Define request/response schemas and mode negotiation. Acceptance: no duplicate databases or tool registries.

## Phase B — read-only federation

Expose bounded read-only summaries for materials, routines, projects, research and demonstrations through the shared registry. Acceptance: citations/provenance and unavailable-state handling.

**EDU-02 status:** FOUNDRY now exposes a read-only server bridge for its owned courses, tasks, materials, board summaries and workflow templates. External application descriptors are intentionally unavailable until their receiver contracts are verified; see `EDU_02_SHARED_BRIDGE_RESULTS.md`.

## Phase C — teacher workflow proposals

Slate Mode may request FOUNDRY previews through approved `canvas.*` tools. Add teacher-role policy and evaluation records. Acceptance: all mutations require approval and Standalone Mode works with Slate unavailable.

**EDU-03 status:** Slate AI now has an explicit Ollama-only Education Teacher Mode using the existing Native Tool Registry and authenticated EDU-02 read bridge. The five operational FOUNDRY reads are grounded before reasoning; no write authority, provider fallback, AXISTRATUM integration, or unverified external application capability was added. Actual runtime evidence is recorded in `EDU_03_SLATE_TEACHER_CONNECTION_RESULTS.md`.

**EDU-04 status:** AXISTRATUM remains unavailable after its implementation audit: no owning application, authenticated API, persistent knowledge store, search service, citation model, or read tool was found. No proposed `axistratum.*` capability was registered. Teacher Mode now prevents explicit AXISTRATUM requests from silently substituting FOUNDRY material or another source. See `EDU_04_AXISTRATUM_CONNECTIVITY_RESULTS.md`.

**EDU-05 status:** Slate Regimen and Slate Calendar are connected through the existing Native Tool Registry: bounded reads are operational, while routine activation and study-session proposals stop at approval before any mutation. Teacher Mode can compose those reads with FOUNDRY courses and tasks for Student Command Center requests. Chrono, Sticky Notes, File Browser course materials, and AXISTRATUM remain explicitly unavailable because their owner contracts are unverified; no replacement persistence or synchronization system was added. Challenge #1 remains blocked by the missing Chrono contract. See `EDU_05_EDUCATION_APP_CONNECTION_RESULTS.md`.

**EDU-05B status:** Persistent productivity infrastructure is now implemented. Chrono Precision Timer (SQLite-backed, stable IDs, start/pause/resume/reset, Countdown Lock Screen for Challenge #1), Sticky Notes (SQLite-backed, localStorage migration, explicit data-ownership contract), and Course Material Auth (FOUNDRY bridge adapter, enrollment-gated references) are operational. Six new tools are registered in the Native Tool Registry (`education.get_timers`, `education.create_timer`, `education.control_timer`, `education.get_notes`, `education.create_note`, `education.get_authorized_materials`). Teacher Mode prefetch now includes timers and notes for Student Command Center requests. Write operations require explicit approval. AXISTRATUM remains deferred. Google Calendar deadline references and FOUNDRY UI `educationController.ts` wiring are partial. See `EDU_05B_PRODUCTIVITY_INTEGRATION_RESULTS.md`.

**EDU-09 status:** Scientific Graphing (QUANTUM LAB 3D), learning analytics, and educational workflow templates are connected through the existing Native Tool Registry. The graphing app gained a deterministic localhost command bridge (in-app poller + postMessage, server mailbox, shell window controller) — engine reused, no competing visualizer. Analytics aggregate authorized FOUNDRY records read-only; FOUNDRY remains authoritative. Seven EDUCATION workflow templates seeded into the existing Workflow Template Manager. 8 new `education.*` tools registered; live registry count is 45 education tools with zero duplicates. Live browser acceptance of the graphing iframe and the standing outstanding items (owner-scoped auth, Google exports, PDF/DOCX, accessibility, canvas benchmarks) remain open. See `EDU_09_VERIFICATION_RESULTS.md`.

**EDU-10 status:** A recoverable lesson-state controller now checkpoints the ten instructional stages in the existing FOUNDRY metadata store and delegates App Library launches to the existing registry. Its lifecycle and approval rejection were verified; the compact Education Controller panel renders, but its iframe control path and the five full browser scenarios remain partial. The Teacher Mode allowlist and runtime registry both contain 45 education tools, not 49. See `EDU_10_VERIFICATION_RESULTS.md`.

## Phase D — reviewed optional components

Run license, dependency, resource, accessibility and security reviews before adopting any assessed library. Prefer adapters/export formats to bundled competing applications.

## Outstanding Wave 2 performance acceptance

Run real browser fixtures at 100, 500, 1,000 and 5,000 elements; record initial render, heap/memory, pan/zoom responsiveness, selection/drag manipulation and visible-vs-total DOM counts before and after culling. This remains separate from EDU-01 and is not accepted by deterministic culling benchmarks alone.
