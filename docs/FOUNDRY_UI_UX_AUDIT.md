# FOUNDRY UI/UX Audit — EDU-10A

Audit date: 2026-12-02. Scope: read-only review of the local FOUNDRY host running inside Slate. No interface or education feature changes were made.

## Evidence and method

- Live host: `http://127.0.0.1:3016` with isolated temporary directory, because the normal Windows esbuild temporary-file location previously denied removal access.
- Live normal and reduced (`768 × 600`) browser captures were made. The captures are retained in the interactive audit session, not committed as repository assets.
- Accessibility-tree inspection confirmed the Home canvas, sidebar, Education Controller iframe, controller chrome, and Teaching Session panel were all mounted.
- Source was reviewed for the application launcher and embedded controller: `src/services/educationController.ts`, `src/services/educationControllerAdapter.ts`, `src/services/ApplicationRegistry.ts`, and the relevant app services.

## Observed journey

1. FOUNDRY opens with the sidebar expanded and an account modal over a blurred board.
2. Closing the modal exposes the board and an embedded Education Controller.
3. The controller presents course context, tasks, feed, navigation, and a compact Teaching Session panel.
4. The student must discover App Library from a small unlabeled icon in the embedded controller before launching educational apps.

The path is structurally rich but visually combines three distinct product shells: FOUNDRY canvas, embedded classroom, and study-app sidecars. The current hierarchy does not make the next student action obvious.

## Interface status

| Interface | Live observation | Functional conclusion |
| --- | --- | --- |
| FOUNDRY Home / Whiteboard | Canvas, toolbar, minimap, board sidebar and controller mount rendered. | Present; high visual density. |
| Education Controller | Iframe rendered course, task, feed and navigation content. | Present; nested navigation has limited available width. |
| Teaching Session panel | Panel and six controls rendered. Its lifecycle API worked directly, but iframe clicks did not visibly update the panel. | **Partial / P1**. |
| App Library and companion apps | Source launcher mappings exist for Choice Board, Essay to Slides, Countdown, Finals, Flashcards, Command Center and UDL. | Source-backed; comprehensive browser launch pass remains outstanding. |
| AI Chat / approvals | FOUNDRY AI launch control is visible; no approval mutation was executed in audit mode. | Visual presence only. |
| YouTube, Sticky Notes, Graphing, Settings/Google | Registered/navigable source paths exist. | Not accepted as functionally reviewed; Google sign-in was intentionally not invoked. |

## Teaching Session failure finding

The lifecycle service is reachable directly (`/api/teacher-session` start, pause, resume, next, recovery and cancel were previously observed), but the panel is injected into an `about:srcdoc` iframe in `educationController.ts`.

The panel initially used a relative `fetch('/api/...')`, which resolves against the iframe document rather than the host origin. It was changed in EDU-10 to use `window.parent.location.origin`, but a live iframe click still did not update visible state. The remaining likely causes are iframe event/coordinate interception by the controller's drag/viewport layers, and an error path that is not surfaced persistently in the panel. This must be reproduced with network/event instrumentation before any fix.

## Accessibility and visual findings

See [FOUNDRY_UI_ISSUES.md](FOUNDRY_UI_ISSUES.md) for severity, source owner, screenshot reference, cause and proposed correction. The largest concerns are modal-first access, reduced-width starvation, nested shell navigation, icon-only discoverability, and insufficient explicit loading/error feedback.
