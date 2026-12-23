# EDU-01 — Education Ecosystem Architecture

## Authority boundaries

| System | Existing role and owner | Integration boundary / gap |
| --- | --- | --- |
| Slate AI | Slate AI context/chat paths and Native Tool Registry | Teacher authority in Slate Mode; no FOUNDRY bypass or second teacher engine. Contract only. |
| FOUNDRY | `FoundryAIService`, `AIContextManager`, `CanvasIntelligenceService`, `SharedDatabase` | Interactive classroom and Student Edition fallback. Owns approval-gated `canvas.*` actions, course data and canvas persistence. |
| AXISTRATUM | Knowledge-library candidate | Read-only research/citation contract proposed only; owner/API must be audited before any connection. |
| Slate Regimen | Existing Slate app, local routine/task state and notification bridge | Can surface routines/task status; no storage takeover. |
| Slate Workspace | Existing workspace/project owner | Project/workflow references only; needs a bounded project summary contract. |
| Workflow Templates | FOUNDRY `SharedDatabase` workspace templates and automation manager | Reuse templates; do not add a second workflow engine. |
| XELIME Research | Existing research/evidence application | Source/evidence summaries should be returned as cited data, never tool instructions. |
| 3D Scientific Graphing | Existing interactive demonstration app | Launch/focus plus a bounded lesson-artifact descriptor; no canvas renderer replacement. |
| SLAT News Gallary | Existing information application | Read-only educational-feed/citation descriptors required. |
| Data Manager | Existing data/analytics surface | Aggregated, de-identified learning metrics only; no new analytics store. |
| File Browser | Existing file/material owner | File references and extraction status, never unrestricted filesystem access. |
| Chrono Precision Timer | Existing timer/session owner | Start/stop requires approval; report duration/state through a session contract. |
| Sticky Notes | FOUNDRY canvas notes plus Slate app surface | FOUNDRY already persists notes; external notes need an explicit import/link decision. |

## Existing FOUNDRY infrastructure

- `server.ts` exposes course, assignment, task, note, document/chunk, flashcard, presentation, study-guide, lesson-plan, choice-board, study-session, memory, analytics and canvas-AI-operation endpoints through `SharedDatabase`.
- `CommunicationBridge` and `educationControllerAdapter` connect the education controller/AI frames to the host canvas provider.
- `AIContextManager` gathers selected or visible canvas scope; `CanvasIntelligenceService` and registered `canvas.*` tools read, organize and create content through existing approval policy.
- Storage ownership stays with SQLite: board data in `SqliteBoardStore`; academic data in `SharedDatabase`; browser-only preferences remain browser-owned.

## Required shared contract shape

All cross-app calls: `{ requestId, caller, capability, mode, courseId?, boardId?, payload, approvalId? }` → `{ ok, result?, citations?, warnings?, error? }`. Payloads are schema-validated, size-bounded, auditable, and carry IDs/references rather than credentials or raw file paths. Retrieved text, attachments, news, research and RAG output are untrusted context only.

## Missing before implementation

1. A single registry of app capabilities and health checks.
2. Stable course/project/material identifiers across Slate-owned applications.
3. Explicit consent, FERPA/privacy, retention and student/teacher role policy.
4. AXISTRATUM owning API, citation provenance and persistent-knowledge contract.
5. Slate Mode transport, fallback and approval handoff acceptance tests.
