# FOUNDRY — STAGE 5 INTERACTIVE APPLICATION OBJECTS
## Live Educational Canvas Surfaces (`ApplicationObjectManager.ts` & `ApplicationCardView.tsx`)

## 1. Tri-Mode Hosting Architecture
`ApplicationObjectManager.ensureCanvasModesRegistered()` extends `ApplicationRegistry` to add `"canvas_object"` alongside existing `"floating_window"` and `"companion_panel"` display modes without replacing Education Controller panels or creating duplicate runtimes.

## 2. Supported Interactive Canvas Applications (9 Live Apps)
| App ID | Name | Category | Default Expanded Size |
|---|---|---|---|
| `countdown` | Countdown | `timer` | 320×220 |
| `digital-flashcards` | Digital Flashcards Studio | `study` | 420×340 |
| `finals-study-guide` | Finals Study Guide | `study` | 460×380 |
| `essay-to-slides` | Essay to Slides | `presentation` | 460×360 |
| `student-command-center` | Student Command Center | `planning` | 480×390 |
| `choice-board` | Choice Board Studio | `planning` | 460×360 |
| `udl-lesson-planner` | UDL Lesson Planner | `planning` | 460×380 |
| `session-timer` | Session Timer & Projects | `timer` | 340×250 |
| `knowledge-base` | Knowledge Base | `knowledge` | 440×350 |

*(Note: Teaching Deck is not registered as a separate 10th canvas app; presentation outlines share `essay-to-slides` or existing companion panel controls, as documented in Known Limitations.)*

## 3. Card vs. Expanded Surface & Shared Data Authority
- **Collapsed Reference Card**: Displays application icon, title, course association, artifact summary, source references, and action buttons (Expand, Open in Floating Window, Focus).
- **Expanded Interactive Surface** (`ApplicationCardView.tsx`): Renders live interactive React UI bound to `SharedDatabaseClient` (`courses`, `assignments`, `flashcards`, `study_guides`, `presentations`, `lesson_plans`, `choice_boards`, `documents`, `study_sessions`). Switching between canvas object, floating window, and companion panel reads/writes the same underlying SQLite records.

## 4. Interaction Modes & Resource Management
- **Canvas Mode vs. App Mode**: Explicit toggle (`interactionMode: "canvas" | "app"`). In `app` mode, pointer/wheel/key events inside the card call `stopPropagation()` so typing, scrolling, and clicking app controls do not pan, zoom, or drag the canvas.
- **LRU Instance Cap**: `ApplicationObjectManager` enforces `settings.interactiveApps.maxActiveInstances` (default `8`). Expanding 9 concurrent apps verified `activeCount === 8` and `suspendedCount === 1`, suspending the oldest expanded card cleanly to a lightweight resume view while preserving timer/artifact state.
