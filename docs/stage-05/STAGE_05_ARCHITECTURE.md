# FOUNDRY — STAGE 5 ARCHITECTURE
## Intelligent Whiteboard & Spatial AI Workspace (Phases 36–45)

## 1. Architectural Overview
Stage 5 connects Foundry's existing infinite whiteboard (`Canvas.tsx` / `ElementView.tsx`), Primary AI Chat (`educationAIFrame` inside `educationController.ts`), Central AI Engine (`FoundryAIService.ts`), and Shared SQLite Authority (`SharedDatabase.ts`) without introducing a second canvas engine or a second primary chat surface.

```text
Education AI Chat (educationAIFrame) + Canvas Contextual Overlays (AISelectionToolbar, ContextMenu)
                                      ↓ (CommunicationBridge postMessage + origin/token validation)
                           FoundryAIService (Central AI Engine)
                                      ↓
               AIContextManager (Scoped Canvas State Model + Spatial Relationships + RAG/Memory)
                                      ↓
                    AIToolRegistry (141 tools) + AIPermissionPolicy (5 operating modes)
                                      ↓
     ┌────────────────────────────────┼────────────────────────────────┐
     ↓                                ↓                                ↓
CanvasIntelligenceService      LayoutEngine / SpatialIndex      WorkspaceBuilderService
(Transactions, Preview, Undo)  (12 Deterministic Layouts)       (8 Templates + Custom SQLite)
     ↓                                ↓                                ↓
ApplicationObjectManager       RelationshipEngine               VisualContextService
(9 Live Educational Apps)      (SQLite Semantic Edges)          (Local Vision Capability Gate)
     ↓                                ↓                                ↓
               Existing Canvas Engine (Canvas.tsx / ElementView.tsx / UndoManager)
                                      ↓
                 Shared SQLite Database (server.ts + SharedDatabase.ts)
```

## 2. Preserved Stage 1–4 Infrastructure
- **Single Canvas Renderer**: `src/components/Canvas.tsx` and `src/components/ElementView.tsx` remain the sole infinite canvas engine. New rendering modes (`application-card`, `document-card`, `table`, semantic `connector`, preview SVG overlay) extend `ElementView.tsx` and `Canvas.tsx`.
- **Single Primary AI Chat**: `educationAIFrame` (`src/services/educationController.ts`) remains Foundry's single primary AI chat interface, extended via `CommunicationBridge` operations (`ai.set_canvas_scope`, `canvas.apply_preview`, `canvas.cancel_preview`, `canvas.focus_object`, `canvas.undo_operation`, `canvas.open_app_card`, `canvas.open_source_doc`).
- **Central AI & Provider Architecture**: `FoundryAIService.ts` and `OllamaAdapter.ts` remain the single AI orchestration and local-first provider pipeline. No cloud fallback is ever invoked automatically.
- **Persistence & Real-Time Collaboration**: `SqliteBoardStore.ts`, `useRealtimeBoard.ts`, `SynchronizationManager.ts`, and `undoManager.ts` continue to govern board storage, multiplayer WebSocket sync, revision checks, and undo/redo transactions.

## 3. Core Stage 5 Modules
- `src/services/canvas/CanvasIntelligenceService.ts` — Normalized `CanvasStateModel`, `CanvasObjectManifest`, 7-scope filtering, safety guards (`assertUnlocked`, `assertRevision`, `assertValidRect`), transactional batch mutations, preview lifecycle (`setPreview`, `applyActivePreview`, `cancelActivePreview`), and operation diagnostics.
- `src/services/canvas/SpatialIndex.ts` — Cell-based spatial hash grid (`cellSize = 320`) providing fast region queries, nearby lookups, and frame-aware collision detection.
- `src/services/canvas/SpatialContextManager.ts` — Deterministic bounding box geometry, edge distance, overlap detection, containment, spatial relationships (`above`, `below`, `left_of`, `right_of`, `inside`, `outside`, `connected_to`, `adjacent_to`, `overlapping`, `near`, `aligned_with`, `grouped_with`), and spiral empty-space discovery.
- `src/services/canvas/ObjectResolver.ts` — Multi-signal object reference resolver supporting IDs, exact/fuzzy titles, active selection, types, courses, source documents, and ambiguity candidate surfacing.
- `src/services/canvas/LayoutEngine.ts` — Deterministic computation and collision avoidance across 12 layout types while preserving locked objects.
- `src/services/canvas/ApplicationObjectManager.ts` — Registers `canvas_object` display mode on `ApplicationRegistry` for 9 educational applications with LRU instance capping (`maxActiveInstances = 8`).
- `src/services/canvas/RelationshipEngine.ts` — Semantic relationship CRUD, deterministic course/document/keyword/containment suggestions, graph path tracing, and SQLite sync.
- `src/services/vision/VisualContextService.ts` — Selection/region/object visual capture and explicit Ollama vision model capability probing (`/api/tags` + `/api/show`).
- `src/services/workspaces/WorkspaceBuilderService.ts` — Plan generation, validation, preview, transactional build, and SQLite template management across 8 educational/general templates.
- `src/services/ai/Stage5ToolRegistrations.ts` — Registers Stage 5 Canvas, Layout, Vision, Connections, and Workspace tools into `AIToolRegistry`.
- `src/components/canvas/` — Contextual UI overlays (`AISelectionToolbar.tsx`, `ApplicationCardView.tsx`, `CanvasPreviewLayer.tsx`, `DocumentAndTableView.tsx`, `RelationshipInspector.tsx`).
