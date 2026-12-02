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

## Phase D — reviewed optional components

Run license, dependency, resource, accessibility and security reviews before adopting any assessed library. Prefer adapters/export formats to bundled competing applications.

## Outstanding Wave 2 performance acceptance

Run real browser fixtures at 100, 500, 1,000 and 5,000 elements; record initial render, heap/memory, pan/zoom responsiveness, selection/drag manipulation and visible-vs-total DOM counts before and after culling. This remains separate from EDU-01 and is not accepted by deterministic culling benchmarks alone.
