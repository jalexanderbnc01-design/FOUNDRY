# EDU-01 — Eight Education Challenges Audit

| Challenge | Existing coverage | Gap / recommended reuse |
| --- | --- | --- |
| #1 Countdown Lock Screen | Chrono/Countdown UI, FOUNDRY study sessions, Slate Regimen notifications | Link timer session to course/task by ID; retain timer owner. |
| #7 Essay-to-Slides | FOUNDRY documents, presentations, AI tools, export paths | Use existing presentation records and approved artifact generation; assess PptxGenJS only for export. |
| #8 Finals Study Guide | Study-guide storage, documents/chunks, RAG and AI context | Add source-backed guide workflow, not another guide database. |
| #11 Student Command Center | Education controller, courses/tasks/assignments, calendars and notifications | Aggregate existing API summaries; no new dashboard authority. |
| #14 Digital Flashcards | Flashcard decks/cards in `SharedDatabase` | Keep native cards canonical; Anki is optional interoperability only. |
| #28 Teaching Deck Assistant | Presentation storage, canvas tools, Slate AI planning contract | Slate Mode may propose decks; FOUNDRY remains approval-gated creator. |
| #30 Universal Design Lesson Planner | Lesson-plan storage, canvas/AI, document context | Add UDL/accessibility validation to existing lesson-plan path. |
| #37 Student Choice Board | Choice-board storage, canvas workspace, educational apps | Reuse choice-board records and approved canvas layout tools. |

## Priority gaps

The highest-value missing work is stable cross-app identity/citations, teacher approval flow, and accessibility validation—not a new calendar, flashcard, RAG, workflow, or teacher product.
