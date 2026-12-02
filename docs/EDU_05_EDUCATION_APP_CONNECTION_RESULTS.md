# EDU-05 — Shared Education Applications

## Delivered scope

Slate AI Teacher Mode now uses the existing Slate Native Tool Registry to expose only these verified Slate-owned application capabilities:

| Tool | Owner | Access | Behavior |
| --- | --- | --- | --- |
| `education.get_regimen` | Slate Regimen | Read-only | Reads persisted presets, projections, and completion state through `regimen.presets.read`. |
| `education.get_calendar` | Slate Calendar | Read-only | Reads normalized schedule data and diagnostics through `calendar.list`. Existing Google Calendar synchronization remains owned by Slate Calendar. |
| `education.apply_regimen` | Slate Regimen | Approval required | Activates an existing preset only after Native Tool Registry approval; the existing Regimen conflict/idempotence policy remains authoritative. |
| `education.propose_study_session` | Slate Calendar | Approval required | Sends an approved, pending study-session proposal to Calendar. It does not directly create or synchronize a calendar event. |

The provider delegates to `SlateCapabilityRouter`; it does not introduce a scheduler, database, calendar mirror, or alternate synchronization mechanism. Teacher prefetches are executed concurrently and carry the existing request/session trace identifiers. Retrieved context is bounded and explicitly marked untrusted before local Ollama reasoning.

The Student Command Center intent now prefetches FOUNDRY courses and tasks plus the Slate Regimen and Slate Calendar read models. This is a teacher-chat context path, not a new Command Center UI.

## Explicitly unavailable

| Application | EDU-05 status | Reason |
| --- | --- | --- |
| Chrono Precision Timer | Unavailable | Its timer/countdown state is browser-local; no authenticated receiving service, stable persistence contract, or lock-screen controller was verified. Challenge #1 therefore remains blocked. |
| Sticky Notes | Unavailable | Notes are browser-local `localStorage`; no owner-scoped service API exists. |
| File Browser course-material retrieval | Unavailable | The existing file service has no verified course authorization mapping. FOUNDRY's existing authorized material-reference tool remains the safe material source. |
| AXISTRATUM | Deferred | EDU-04 found no verified owner API/storage contract. No substitute knowledge system was created. |

Google Calendar, Google Tasks, and supported Google Keep paths were not changed. No approval-controlled application action was executed during verification.

## Runtime verification — 2026-12-02

Tests used the registered tools and local Ollama (`ollama`, `gpt-oss:20b`) only.

| Check | Observed result |
| --- | --- |
| Registry discovery | All four EDU-05 tools appeared alongside the five existing FOUNDRY education tools. |
| Regimen read | `education.get_regimen` completed through `SlateCapabilityRouter` and returned persisted presets and projections. |
| Calendar read | `education.get_calendar` completed through `SlateCapabilityRouter`; two existing calendar events were observed. |
| Approval gate | Both write tools returned `waiting_approval`; no approval was granted and Calendar still contained two events. |
| FOUNDRY bridge | An isolated FOUNDRY instance on port 3014 authenticated Slate AI and reported its five FOUNDRY read capabilities as available. `education.get_courses` and `education.get_tasks` returned actual records through the bridge. |
| Teacher chat | An actual Teacher Mode chat using `gpt-oss:20b` answered “What courses am I taking?” with the five retrieved course codes. No provider switch occurred. |

The full multi-source Command Center prompt exceeded the bounded command-line acceptance window after the concurrent retrieval stage, so its final Ollama response and browser-level Teacher UI rendering remain unverified. The individual cross-application registry reads, bridge reads, approval gates, and course-aware Teacher response above were observed.

## Outstanding work

1. Define owner-scoped service contracts for Chrono, Sticky Notes, and File Browser course authorization before registering them.
2. Implement the approved Countdown Lock Screen only after Chrono exposes a persistent, authenticated timer/lock contract.
3. Run browser-level Student Command Center and full multi-source Teacher acceptance with a longer controlled Ollama window.
