# FOUNDRY — STAGE 5 WORKSPACE TEMPLATES & BUILDER
## Automated Multi-Object Workspace Generation (`WorkspaceBuilderService.ts`)

## 1. Generation Workflow
```text
User Request (Build / Execute Mode)
  → Retrieve Active Course Documents & Spatial Context
  → WorkspaceBuilderService.generatePlan()
  → Validate Apps & Sources
  → Deterministic Spatial Placement (findAvailableSpace)
  → previewPlan() → CanvasPreviewLayer Ghost Overlay
  → User Approves (applyPlan) or Cancels
  → createObjectsTransaction() + RelationshipEngine + Focus Viewport
```

## 2. Built-In Templates (8 Verified)
| Template ID | Category | Generated Objects (Verified) | Included Surfaces / Sections |
|---|---|---|---|
| `final_exam` | educational | 8 | Course sources, Study Guide, Flashcards, Weak topics, Countdown, Session Timer |
| `essay` | educational | 7 | Source prompt, Thesis, Supporting arguments, Evidence, Counterarguments, Essay to Slides |
| `lesson_planning` | educational | 6 | Learning objective, Source materials, UDL Lesson Planner, Choice Board, Assessment criteria |
| `student_command` | educational | 4 | Student Command Center, Deadlines, Tasks, Study session notes |
| `research` | general | 7 | Research question, Source documents, Findings, Evidence, Contradictions, Conclusions |
| `product_design` | general | 6 | Design brief, Requirements, Concepts, Materials, Specs, Milestones |
| `engineering` | general | 6 | Requirements, Components, Architecture, Dependencies, Constraints, Test results |
| `project_management` | general | 6 | Objective, Deliverables, Timeline, Task board, Progress tracking |

## 3. Custom Template Manager & Privacy Guard
- **REST & SQLite Persistence**: `/api/workspaces/templates` (`GET`, `POST`, `PATCH`, `DELETE`) backed by `workspace_templates` table in `SharedDatabase.ts`.
- **Content Redaction**: `saveSelectionAsTemplate({ includeContent: false })` strips confidential `content` text from saved template schemas (verified `content === undefined` on saved schema items).
- **JSON Export/Import**: `exportTemplateJson(templateId)` verified roundtrip with full JSON serialization; custom test template cleanly created, exported, and deleted from SQLite.
