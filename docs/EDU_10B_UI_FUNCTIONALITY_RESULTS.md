# EDU-10B UI Functionality Results

Date: 2026-12-02

## Scope and test environment

FOUNDRY was run locally on `http://127.0.0.1:3017` with an isolated esbuild temporary directory and HMR port. The observed browser was the in-app browser. This report distinguishes live evidence from source inspection; no Google sign-in, external video playback, or third-party write was performed.

## UI-01 — Teaching Session panel

**Resolved and browser-verified.** The original problem was not a lifecycle API failure: the account modal (`z-[205]`) covered the controller and intercepted normal pointer input. The previously injected panel also bypassed the authenticated bridge with a direct fetch.

Changes:

- Panel pointer receipt is traced to host diagnostics.
- Panel actions dispatch through the existing host-owned `CommunicationBridge`.
- Bridge actions have validation, duplicate-request protection, permission evaluation, an 8-second abort timeout, execution traces, and structured error propagation.
- User-initiated lifecycle mutations are required; application launch requires the existing approved Native Tool Registry approval header.
- The panel visibly reports `Working…`, `<state> · Saved`, `Action blocked`, or `Unavailable` and disables buttons while an operation is running.

Live pointer test results:

| Control | Observed result |
| --- | --- |
| Start Lesson | A new active session was created; status became `active · Saved`. |
| Pause | Native pointer action changed the panel to `paused · Saved`. |
| Resume | Native pointer action changed the panel to `active · Saved`. |
| Next Activity | Stage advanced from `understand objective` to `retrieve materials`. |
| Open App | Explicitly blocked with `Launching an App Library application requires an approved Native Tool Registry action.` No unapproved launch occurred. |
| End Lesson | Native pointer action changed the panel to `completed · Saved`. |

The state survived a browser reload. Screenshot evidence was captured live at normal desktop size and `768 × 600` during the review session.

## UI-02 — Responsive workspace

**Resolved and browser-verified.** Desktop keeps the existing drawer. At `max-width: 1024px`, the drawer closes automatically and is still available from the existing FOUNDRY header button; it does not consume the canvas while closed. The Education Controller remains separately mounted and resizable.

| Viewport | Drawer state observed | Controller observed |
| --- | --- | --- |
| 1920 × 1080 | Existing drawer opened from FOUNDRY control. | Present. |
| 1440 × 900 | Existing drawer remained available. | Present. |
| 1024 × 768 | Drawer auto-collapsed. | Present. |
| 768 × 600 | Drawer auto-collapsed; canvas was no longer blurred/blocked by drawer. | Present; its independent resize control remains exposed. |

The compact screenshot also shows the embedded controller can still cover much of a small canvas when left open. That is an existing floating-window sizing concern, not a new layout redesign; it remains tracked as UI-10.

## UI-03 — Guest access

**Resolved and browser-verified.** The account surface now shows a visible **Continue as Guest** control. It dismisses the local sign-in overlay, leaves the local workspace available, and persists `foundry.guest-access.v1` locally across reload. Google services remain disconnected; this does not authenticate a guest or grant Google permissions.

## Application launcher results

The App Library opened through the live Apps launcher and rendered seven tiles. The following applications each opened their real registered sidecar from that launcher:

| Application | Live launcher result | Functional result |
| --- | --- | --- |
| Choice Board | Opened `#choiceSidecar`. | Launch verified; generation/selection/completion requires a separate owner-data test. |
| Essay to Slides | Opened `#essaySidecar`. | Launch verified; generation/edit/preview not accepted in this run. |
| Countdown | Opened `#countdownSidecar`. | Launch verified; configuration/start not accepted in this run. |
| Finals Study Guide | Opened `#finalsSidecar`. | Launch verified; generation/section navigation not accepted in this run. |
| Digital Flashcards | Opened `#flashSidecar`. | Launch verified; generation/review not accepted in this run. |
| Student Command Center | Opened `#commandSidecar`. | Launch verified; visible connected-data correctness requires an owner-scoped data fixture. |
| YouTube Learning Studio | Launcher action reached the registered Studio text/UI. | Full studio root was not detectable by the expected selector; search, playlist creation, and playback remain unverified. |

Not accepted in this limited live session: UDL Lesson Planner generation/edit, Sticky Notes persistence, Scientific Graphing browser round-trip, AI Chat tool/approval flow, Google-connected behavior, external video playback, and all app-level AI generation. They are recorded as outstanding rather than claimed as working.

## Runtime and build checks

- `npx tsc --noEmit` — passed.
- `npm run build` — passed.
- No new browser console errors were observed. The controller still emits the pre-existing Tailwind CDN production warning from its embedded prototype dependency.

## Security and compatibility

- No direct iframe-to-server lifecycle fetch remains in the Teaching Session panel.
- Bridge launch requests cannot include an approval header unless an approval ID is supplied by an approved caller.
- Guest access is local-only; Google Calendar, Tasks, Keep, and other connected services continue to require their existing Google authentication.
- No MORPH, LangGraph, AXISTRATUM, or Student Edition data model changes were made.

