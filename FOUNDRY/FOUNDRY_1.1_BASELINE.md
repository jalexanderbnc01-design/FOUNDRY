# FOUNDRY 1.1 — BASELINE DEVELOPMENT CHECKPOINT

## 1. Executive Summary & Checkpoint Overview
- **Version**: Foundry 1.1 (Studio UI Refinement & School Platform Integration Baseline)
- **Role in Ecosystem**: Student-Facing Foundation of the Foundry School Platform
- **Release Baseline Date**: 2026-11-27
- **Runtime Target**: Node.js 22 LTS / Vite 6.2 SPA with TypeScript 5.8
- **Primary AI Provider**: Local Ollama (Ollama native REST API with zero silent cloud fallback)
- **Secondary AI Provider**: Server-Side Google Gemini API (scoped for multimodal capabilities when configured)
- **Persistence Authority**: Local-first SQLite (`src/server/database/SharedDatabase.ts` & `src/server/persistence/SqliteBoardStore.ts`)

---

## 2. Preserved Platform Capabilities (Stages 1–6)

### 2.1 Studio Environments (Education Studio & Research Studio)
Foundry 1.1 provides a studio-first architecture prioritizing **Education Studio** and **Research Studio**:
- **Education Studio**:
  - Full CarPlay-style student dashboard and command center.
  - Interactive Flashcards Studio (spaced repetition, ease factors, quiz generation).
  - Finals Study Guide generator, Choice Board Studio, Universal Design Lesson Planner, and Student Command Center.
  - Countdown timer, presentation deck viewer, and live academic task feed.
  - Supported by `mountEducationController` and `educationControllerAdapter`.
- **Research Studio**:
  - Dedicated investigation environment for literature reviews, research questions, source libraries, evidence mapping, and citations.
  - Integrated research notebook and source citation tracker.
  - Supported by `mountResearchController`.
- **Global Studio Switching**:
  - Studio selector in header and global navigation drawer (`src/components/AppMenuDrawer.tsx`).
  - Hot switching between studios without reloading the application or losing canvas state.

### 2.2 Infinite Whiteboard & Canvas Engine
- **Infinite 2D/3D Canvas**: Pan, zoom (0.1x to 5.0x), tilt (flat, soft-3d, deep-3d, presentation).
- **Spatial Index**: `SpatialIndex.ts` verified up to 5,000 concurrent canvas objects with `<0.05ms` query latency.
- **Tools**: Select, Pan/Hand, Freehand drawing (pressure, stabilization, smoothing), Vector pen & path nodes, Geometric shapes, Sticky notes, Text elements, Orthogonal/Curved/Straight connectors with anchor bindings, Frames, HTML live cards, Comments, Minimap.
- **Deterministic Layout Engine**: `LayoutEngine.ts` (grid, circular, radial, hierarchical, forced tree, and relationship-driven layouts).

### 2.3 Central AI Engine & Tool Execution
- **Centralized Orchestration**: A single unified AI engine (`FoundryAIService.ts` and `OllamaAdapter.ts`) avoiding disjoint engines.
- **Tool Registry**: 141+ validated executable tools across 21 namespaces in `AIToolRegistry.ts`.
- **Permission Policy**: Gated by `AIPermissionPolicy.ts` across 5 operating modes (`chat`, `review`, `assist`, `execute`, `build`).
- **Memory & RAG**: Semantic chunking, cosine similarity vector search, and SQLite-backed episodic and procedural memories in `RAGEngine.ts` and `AIMemoryManager.ts`.
- **Primary AI Chat**: Clean white AI chat modal aware of active studio, active course, research questions, and canvas selection.

### 2.4 Application Registry & Window Manager
- **Application Modes**: Tri-mode application mounting (Floating Windows, Companion Sidecars, Canvas Reference Objects).
- **Window Management**: `WindowManager.ts` controlling Z-index stacking, focus, drag, resize, docking, and layout persistence.
- **Communication Bridge**: `CommunicationBridge.ts` protocol v1.0 enforcing bidirectional postMessage envelopes with correlation IDs.

### 2.5 Workflow Engine & Task Execution
- **Workflows**: `WorkflowEngine.ts` handling sequential, parallel, conditional, and manual approval steps.
- **Task Queue**: Persistent `TaskManager.ts` supporting priority queues, pausing, cancellation, and restart recovery.
- **Automations**: `AutomationManager.ts` managing scheduled cron jobs and event-driven automation rules.

### 2.6 Local SQLite Database Authority
- **Database Engine**: Native SQLite (`node:sqlite`) in `SharedDatabase.ts`.
- **Logical Collections**: 24 relational tables managing boards, courses, assignments, tasks, notes, documents, chunks, embeddings, memories, flashcards, study guides, and audit logs.

---

## 3. Repository State & Integrity

### 3.1 Build & Typecheck Status
- **TypeScript**: `tsc --noEmit` exits with code 0 (zero errors).
- **Vite Production Build**: `npm run build` succeeds cleanly:
  - Client bundle: `dist/index.html` (1.59 kB), `dist/assets/index-*.css` (116 kB), `dist/assets/index-*.js` (2.97 MB).
  - Server bundle: `dist/server.cjs` (198 kB) bundled via esbuild.
- **Lint Validation**: Clean passing state.

### 3.2 Configuration Checkpoint
- `metadata.json`: Name set to `"Foundry"`, permissions preserved, `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` enabled.
- `package.json`: Locked runtime and build dependencies.
- `index.html`: Clean viewport, metadata tags, and font resources.
- `server.ts`: Express backend mounting Vite middleware in dev and static files in production.

---

## 4. Academic Baseline Boundary

```text
+-----------------------------------------------------------------------------------+
|                            FOUNDRY 1.1 CLIENT (STUDENT)                           |
|                                                                                   |
|  +---------------------------+                     +---------------------------+  |
|  |     EDUCATION STUDIO      |                     |      RESEARCH STUDIO      |  |
|  |  (Courses, Study Guides,  |                     |  (Investigations, Evidence|  |
|  |   Flashcards, Quizzes)    |                     |   Sources, Citations)     |  |
|  +---------------------------+                     +---------------------------+  |
|               |                                                  |                |
|               +------------------------+-------------------------+                |
|                                        |                                          |
|                                        v                                          |
|  +-----------------------------------------------------------------------------+  |
|  |                     INSTITUTION CONNECTION MANAGER                          |  |
|  |                 (Endpoint Configuration, Handshake, Auth)                   |  |
|  +-----------------------------------------------------------------------------+  |
|                       |                                   |                       |
+-----------------------|-----------------------------------|-----------------------+
                        | HTTPS (REST / SSE)                | Local Storage & Cache
                        v                                   v
+------------------------------------+    +-----------------------------------------+
|     FOUNDRY EDUCATION SERVER       |    |         LOCAL SQLITE AUTHORITY          |
|    (Separately Developed Project)  |    |     (Personal & Workspace Records)      |
|                                    |    |                                         |
| • Authoritative School Records     |    | • Canvas objects, drawings, notes       |
| • Official Grades & Rubrics        |    | • Personal flashcard decks & sessions   |
| • Educator Feedback & Announcements|    | • Private AI chat conversations         |
| • Institutional Class Sections     |    | • Research notes & draft syntheses      |
| • Multi-Tenant Administration      |    | • Local RAG chunks & embeddings         |
+------------------------------------+    +-----------------------------------------+
```

This checkpoint confirms that Foundry 1.1 is fully stable, self-contained, and ready for integration with the external Foundry School Platform.
