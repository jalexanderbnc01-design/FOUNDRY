# FOUNDRY AI Context Management — Independent Secondary Review

Date: 2026-12-21 · Reviewer: Claude (independent; previous implementation report NOT relied on)
Scope: Foundry AI context-management upgrade (`E:\slate\FOUNDRY`), live app `http://127.0.0.1:3210`, Ollama 0.40.24, active model `qwen2.5-coder:3b`.
Companion reports in this folder: `..._TEST_RESULTS.md`, `..._SECURITY_REVIEW.md`, `..._PERFORMANCE_REPORT.md`, `..._CORRECTION_PLAN.md`.

## 0. Verdict

**Context overflow: PARTIALLY RESOLVED.**

A controlled pre-flight budget exists, `num_ctx` really reaches Ollama, and history/RAG/memory/tools are scoped. But the Context Inspector shows wrong numbers, deterministic routing skips the permission layer and reports success it never verified, tool selection is relevance-blind (a live request lost the one tool it needed and the model invented an answer), and several overflow paths are only flagged, not reduced. Stress testing at 8k/16k/32k+, large attachments and concurrency was **not executed live** (see Test Results); those rows are NOT TESTED, not assumed.

No application file was modified. Temporary live-state changes are listed in §8.

## 1. Method and limits (honest disclosure)

- The project rule says to use the Codebase Memory MCP graph tools first. They were **never available in this session**; I used Grep/Read/Bash/curl on source and the live app instead.
- Source read: `AIContextManager.ts` (full), `AIIntentRouter.ts` (full), `FoundryAIService.ts` (most), `AIMemoryManager.ts`, `AIPermissionPolicy.ts`, `AIProviderManager.ts`, `AIProviderAdapter.ts`, `OllamaAdapter.ts` (model info/URL validation), `server.ts` (`/api/ai/chat`), `educationController.ts` (Inspector UI inside the sandboxed AI iframe), `CommunicationBridge.ts`.
- Live evidence came from: (a) typing commands into the AI Chat window by keyboard (coordinate clicks fail on the CSS-transformed iframe; Tab/Enter worked), (b) a page-level `window.fetch` recorder capturing the real outgoing `/api/ai/chat` bodies, (c) reading the saved conversation through `GET /api/ai/conversations/<id>`, (d) `curl` to Ollama `/api/show` and `/api/ps`.
- Token comparisons use my own `chars/4` approximation against Ollama's real `prompt_eval_count`, not the app's internal formula.

## 2. Capability classification

| # | Capability | Result | Key evidence |
|---|---|---|---|
| 1 | Ollama `/api/show` context detection | **PASS** | `OllamaAdapter.getModelInfo` (~459–542). Live `/api/show` for 12 models all returned `*.context_length` (e.g. qwen2.5-coder:3b 32768, llama3.1:8b 131072, qwen3:latest 40960). Settings UI shows "Model Max Ctx 32768" for the active model. Minor: first key ending `.context_length` is taken; `nomic-embed-text` advertises 2048 but its Modelfile sets `num_ctx 8192`. |
| 2a | Configurable `num_ctx` | **PASS** | Live: changed setting 4096→8192; next captured request had `options.num_ctx: 8192` and Ollama `/api/ps` then reported `context_length: 8192`. Restored to 4096 and verified in localStorage. |
| 2b | Configurable `numPredict` | **PARTIAL** | Sent raw as `num_predict` (1024 captured). Budget reserve is `min(requested, floor(0.38·ctx))` but the request still sends the unclamped value (source, `AIProviderAdapter.ts` ~396–441). Not changed live. |
| 3 | Raw prompt payload inspection | **FAIL** | No raw-payload viewer found in source or UI; Inspector shows aggregates and item titles only. Payloads were only obtainable by my external fetch recorder. |
| 4 | Pre-flight token budgeting | **PARTIAL** | Exists and runs (`preparePromptWithBudget`). On 5 captured payloads my estimate was −12 %…+2 % vs real `prompt_eval_count` (acceptable for this tokenizer). No chat-template overhead, no safety margin, JSON schemas estimated at /4, `availableInput` floor of 256. System and current prompt are never reduced. |
| 5 | Automatic truncation / reduction | **PARTIAL** | Live: at 8192 the turn logged "Limited conversation history to 14 of 28 messages". Source: round>0 trim loop `splice(1,1)` (FoundryAIService ~1055–1063) can drop the user request or split assistant/tool pairs. Overflow raises controlled `CONTEXT_OVERFLOW` (source; not triggered live). |
| 6 | Deterministic intent routing | **PARTIAL** | 7 of 10 spec commands bypassed the LLM (0 tokens, 1–21 ms). Bypasses permission/mode/enabled checks, does not verify outcomes, silently drops second intents, no clarification path. Details in Test Results. |
| 7 | Selective tool loading | **PARTIAL / FAIL on relevance** | Domain lists truncated by insertion order (`slice(0,maxToolCount)`); `pop()` budget cut removes the last tools. Live "Show my courses": tools = `canvas.get_selection, canvas.create_note, app.open, academic.get_assignments` — no `academic.get_courses`; model answered with invented course names. |
| 8 | Selective workspace/KB retrieval | **PARTIAL** | Live: RAG+memory injected for a general explain prompt (appropriate); none for app commands. Source: RAG fires for any "general" prompt ≥3 words; RAG header costs a flat 55 tokens regardless of content. |
| 9 | Persistent memory selection | **PARTIAL** | `getRelevantMemories` filters by course/scope only, not prompt relevance; cap 220/420 tokens. `proposeMemory` defaults `autoApprove = true`. |
| 10 | Context Inspector UI | **FAIL (accuracy)** | Reads `totalInputTokens`, which does not exist (real field `totalEstimatedInputTokens`, `AIContextManager.ts:680`). Live: "Input tokens 0 / 3072" next to "System + Prompt 34". Missing: model, advertised vs configured vs effective capacity, tool/memory/RAG/attachment tokens, utilization %, reductions, selected tools, routing mode. |

## 3. Request-lifecycle review

User request → `executeAssistantTurn` → (1) `tryExecuteDeterministicIntent` → (2) enabled check → (3) Ollama probe → (4) `/api/show` (cached `modelCapsCache`) → (5) `planPromptScope` → (6) `buildScopedTools` → (7) conditional RAG + memory → (8) `preparePromptWithBudget` → (9) overflow ⇒ `failEarly` → (10) bounded tool loop (max 5) → (11) per-tool validate → permission → approval → execute → response.

Findings by category:
- **Ordering defect:** step (1) precedes (2) and every permission check.
- **Duplicate/overlapping systems:** two tool-limit mechanisms (`maxToolCount` slice and the 35 % `pop()` cap) with different ordering semantics; two history limits (planner and budgeter). Not duplicate AI engines, but they can disagree.
- **Hardcoded limits:** 4096/8192 tiers, history 6/14, RAG 2/4, memory 3/6 and 220/420, attachments 12000 chars, tool result 1400/2800 chars, `MAX_TOOL_ROUNDS` 5, deterministic prompt ≤240 chars.
- **Inaccurate token math:** `/4` everywhere; fixed +12/+8 overheads; flat 55 RAG header.
- **Broken data relationship:** Inspector reads a nonexistent field; `inspectCurrentContext` passes no RAG chunks and no memories, so pre-send numbers exclude them.
- **Unnecessary model calls:** ambiguous/short commands that a router could resolve ("Open the presentation editor", "Show my courses") went to the model (724–816 input tokens each).
- **Unnecessary injection:** memory and RAG blocks injected for a trivial explanation prompt while the history was being cut.
- **Missing error handling:** deterministic path swallows verification (hard-coded `executed:true`); no clarification; `/api/ai/chat` unclamped.
- **Frontend/backend inconsistency:** UI label "Model numCtx" shows effective capacity; the header chip never shows "N / max tok" (field mismatch) so the overflow class never toggles.

## 4. Preserved infrastructure

No finding requires replacing the AI SDK, Education Controller, Application Registry, permission system or Window Manager. All corrective items are local to the existing services (see Correction Plan).

## 5. Selected evidence (screenshots / records)

- AI Chat + Inspector popover ("Input tokens 0 / 3072"): `C:\Users\jaime hernandez\.claude\projects\E--slate\78b1f3bd-9c28-4f6d-a24c-1948e6ec2a52\tool-results\mcp-Claude_Browser-blob-1797856087312-mwo75t.jpg`
- After 4 commands (Studio, Command Center, Flashcards windows): `...\mcp-Claude_Browser-blob-1797856152672-76xatt.jpg`
- Conversation record: `GET http://127.0.0.1:3210/api/ai/conversations/conv_1797851959933_wpr52`

## 6. Reproduction (short)

1. Open `http://127.0.0.1:3210`, open "Open Foundry AI Chat".
2. Focus the AI frame (it is sandboxed; click is blocked in the browser pane): from the page console get `iframe#edu` inside the shadow root → `contentDocument.getElementById('educationAIFrame').contentWindow.focus()`; Tab to the input; type; Enter.
3. Install a `window.fetch` wrapper that records bodies for `/api/ai/chat` to see `options`, message roles/lengths and `tools`.
4. Read results with the conversation endpoint above.

## 7. Open items not reviewed

Large-attachment, heavy-KB, multi-app and ≥16k stress; concurrent sessions; prompt-injection documents; Chat/Review-mode permission behaviour of the router; Inspector appearance after an LLM turn.

## 8. Live-state side effects (disclosed)

- Added ~30 test messages to the existing conversation `conv_1797851959933_wpr52`.
- Apps opened/closed on the live board: YouTube Learning Studio, Student Command Center, Digital Flashcards Studio, Presentation Editor, Education Studio Controller; Flashcards closed by the model.
- Canvas zoom reset to 100 %; `num_ctx` changed 4096→8192→4096 (verified restored).
- Fetch recorder is in-memory only and disappears on reload. Nothing committed.
