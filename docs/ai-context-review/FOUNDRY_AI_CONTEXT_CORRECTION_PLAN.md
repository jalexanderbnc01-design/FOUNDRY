# FOUNDRY AI Context — Correction Plan (PROPOSAL ONLY — nothing implemented)

Date: 2026-12-21 · Requires your approval before any change. All items extend existing services; no new AI engine, no replacement of the AI SDK, Education Controller, Application Registry, permission system or Window Manager.

## Priority 0 — correctness the user can see

| ID | Item | Files | Done when |
|---|---|---|---|
| C1 | Fix Inspector field mismatch (`totalInputTokens` → `totalEstimatedInputTokens`) and show: active model, advertised/configured/effective capacity, system/tool/history/RAG/memory/attachment tokens, output reserve, utilization %, `reductionsApplied`, selected tools, routing mode (deterministic vs AI). Have `inspectCurrentContext` include memories/RAG estimates or label them "added at send". | `educationController.ts` (AI frame `renderContextInspector`, header chip), `AIContextManager.ts`, `FoundryAIService.getStateSnapshot` | Live Inspector matches `prompt_eval_count` within a stated tolerance after an LLM turn |
| C2 | Intent-aware tool ranking: choose tools by matched intent first (e.g. "courses" → `academic.get_courses`), then fill by domain; make the budget `pop()` drop lowest-ranked, never required tools. | `AIIntentRouter.planPromptScope`, `AIContextManager` | "Show my courses" either runs deterministically or always receives `academic.get_courses` |

## Priority 1 — router safety

| ID | Item | Done when |
|---|---|---|
| C3 | Run deterministic intents through `AIPermissionPolicy` and respect mode/enabled; log to the same audit trail. | Chat/Review mode blocks app/playback commands with a clear message; test added |
| C4 | Verify outcomes: pause/resume must confirm a player exists/acknowledges; otherwise say "no video is open". Remove hard-coded `executed:true`. | Pause with no player returns an honest message |
| C5 | Clarification path: ambiguous target (multiple fuzzy matches, very short target, "the app"/"the editor") returns a question or option list; exact-match preferred over `includes`. Multi-intent ("then", "and then", ";") falls through to the model or confirms both parts. | "Open the editor", "Close the app", "Open flashcards then show my assignments" behave as specified |
| C6 | Add rules/synonyms for "show my courses" and "presentation editor" (registry-driven rather than hand-written where possible). | Both bypass the LLM with 0 tokens |

## Priority 2 — security

| ID | Item | Done when |
|---|---|---|
| C7 | `/api/ai/chat`: add the same guard used elsewhere, allow-list `baseUrl` to the configured Ollama host, clamp `num_ctx`/`num_predict`, consider binding to `127.0.0.1` unless LAN use is intended (decision needed, see below). | Request with foreign `baseUrl` or `num_ctx` 10⁹ rejected |
| C8 | Untrusted content: move retrieved/attached/workspace text out of the system role into clearly delimited user-side blocks with a per-request nonce delimiter; strip/escape delimiter look-alikes inside chunks; keep tool gating (not tags) as the real control. Memory `autoApprove` default → false; widen secret filter. | Injection test document cannot terminate the block or trigger a tool without approval |

## Priority 3 — budgeting robustness

| ID | Item | Done when |
|---|---|---|
| C9 | Clamp `num_predict` to the reserve actually budgeted (or budget the real value); handle small `num_ctx` (floor 256 should not exceed ctx). | Request never asks `input + predict > num_ctx` |
| C10 | Add a safety margin (e.g. 10 %) and a calibration factor from observed `prompt_eval_count`; include chat-template overhead per model family; estimate tool JSON with a denser ratio. | Estimate error stays ≤ ±10 % on the test set |
| C11 | Protect mandatory messages in the tool-round trim (never remove the system or latest user message; drop assistant/tool pairs together). | Unit test with oversized tool output |
| C12 | Raw payload viewer (debug-only) with redaction of keys/tokens. | Shows exact `/api/ai/chat` body for the last turn |

## Priority 4 — verification still owed (can run once approved)
Stress matrix at 4096/8192/16384/32768/131072 with long history, large attachment, heavy KB, many open apps, combined; concurrency (two conversations at once); prompt-injection corpus; Chat/Review-mode router test; Inspector after an LLM turn; viewport/overflow checks; baseline measurements captured **before** any change so future comparisons are real.

## Decisions needed from you
1. Approve implementing C1–C6 first (UI and routing, lowest risk), then C7–C12?
2. Should FOUNDRY ever be reachable from other machines? If not, C7 can bind to localhost only.
3. May I run the Priority 4 stress/injection tests against a scratch copy of the DB, since they need to write a hostile document and large attachments?

## Out of scope / not proposed
Rebuilding Foundry AI, replacing canonical services, removing functionality, or architectural change without approval.
