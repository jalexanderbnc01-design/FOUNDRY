# FOUNDRY AI Context — Test Results

Date: 2026-12-21 · Live app `http://127.0.0.1:3210` · model `qwen2.5-coder:3b` · mode Assist · `num_ctx` 4096 (8192 for one test) · conversation `conv_1797851959933_wpr52`.
All numbers below come from the saved conversation record (`metrics`) and the recorded outgoing request bodies. "Client ms" = `metrics.durationMs`.

## A. Deterministic command tests (live)

| # | Command | Routed | AI tokens | Client ms | Outcome | Result |
|---|---|---|---|---|---|---|
| 1 | Find a video about Revit | Deterministic (`youtube.search_videos`) | 0 | 21 | Search attempted; controlled error: YouTube Data API credentials not configured | **PARTIAL** — LLM bypass proven; success path BLOCKED by missing API key (honest error shown) |
| 2 | Open a YouTube video | Deterministic (`youtube.open_video`) | 0 | 1 | Opened YouTube Learning Studio (no video — "Choose a video…") | **PASS** (message is accurate; does not claim a video played) |
| 3 | Pause playback | Deterministic | 0 | 1 | Reported "Paused video playback". No player was open (Studio window appeared only after the later Resume/Open commands); tool record hard-codes `{"action":"pause","executed":true}` | **PARTIAL / FAIL on verification** — success assumed, not verified |
| 4 | Resume playback | Deterministic | 0 | 1 | Opened Studio and dispatched `play` immediately; no confirmation of playback | **PARTIAL** — race; unverified |
| 5 | Open Flashcards | Deterministic (`app.open`) | 0 | 10 | `{"success":true,"appId":"digital-flashcards","status":"running","windowId":…}`; window visible in screenshot | **PASS** (verified from result + screenshot) |
| 6 | Show my assignments | Deterministic (`academic.get_assignments`) | 0 | 18 | Listed 40 assignments (count 40) | **PASS** |
| 7 | Display my grades | Deterministic (`academic.get_courses`) | 0 | 9 | 5 courses, average 90.2 % | **PASS** |
| 8 | Open my calendar | Deterministic (`app.open`) | 0 | 7 | Opened **Student Command Center** (synonym `\bcalendar\b` → that app); message names the app it opened | **PARTIAL** — works, but maps "calendar" to a different app without saying why |
| 9 | Show my courses | **LLM** (no rule) | 816 in / 87 out (real) | 591 | Answer listed invented course names (see below); `toolCalls: []` | **FAIL** |
| 10 | Open the presentation editor | **LLM** (no synonym) | 724 in / 7 out | 429 | Message "Opened Presentation Editor"; the saved message record has `toolCalls: []`; I did not separately confirm the window | **PARTIAL / NOT VERIFIED** |

Test 9 detail. Real data (from test 7): CS-304 Computer Architecture, DES-310 Universal Design, ENG-205 Technical Writing, MATH-240 Linear Algebra, PHYS-210 Electromagnetism. The model said: DES-310 "Digital Signal Processing", ENG-205 "English Composition I", MATH-240 "Calculus III", PHYS-210 "General Physics II", and a made-up CS-304 description. Tools offered for that turn: `canvas.get_selection, canvas.create_note, app.open, academic.get_assignments` — `academic.get_courses` was not among them.

Criteria summary across the 10:
- Bypasses LLM: 8/10 (7 fully; #1 bypassed but hit the network). #9 and #10 did not.
- Consumes no AI tokens when deterministic: confirmed (0/0, model = `deterministic-router`).
- Permissions enforced on the deterministic path: **NOT enforced by design** (source: runs before the enabled check and `AIPermissionPolicy.evaluateTool`). Live test in Chat/Review mode NOT TESTED.
- Success verified rather than assumed: only #5–#7 (data/state returned). #3/#4 assumed.

## B. Ambiguous and complex requests (live)

| Input | Observed | Result |
|---|---|---|
| "Open the editor" | LLM turn (1068 in / 8 out, ~5.9 s incl. model load); opened **Education Studio Controller**; no clarification question | **FAIL** (ambiguity not clarified) |
| "Close the app" | LLM turn (781 in / 11 out); closed **Digital Flashcards Studio**; no clarification | **FAIL** (picked the focused app silently) |
| "Open flashcards then show my assignments" | Deterministic; opened Flashcards only; second intent silently dropped, reply doesn't mention it | **FAIL** (multi-intent truncation) |
| "Open flashcards and then summarize my grades" (note: my typed text was concatenated with a following "Close the app" because the previous send was still running — harness artifact) | Excluded from deterministic by the word "summarize"; LLM executed open, summary and close in one turn (1344 in / 93 out) | **PASS** for routing to AI; content correct vs grades data |
| "Briefly explain what a pipeline hazard is" at `num_ctx` 8192 | LLM; 0 tools; RAG + memory injected; 16 messages sent; reduction note "history 14 of 28"; real 1136 in / 128 out; 6164 ms | **PASS** (complex → AI, reduction visible in activity log) |

## C. `num_ctx` actually changes the outgoing request

| Step | Evidence |
|---|---|
| Baseline | Captured `/api/ai/chat` bodies: `options.num_ctx = 4096`, `num_predict = 1024` |
| Change | Settings → Ollama & AI Engine → Context Window 8192; localStorage `foundry-ai-ollama-settings-v1.numCtx = 8192` |
| Result | Next captured request: `options.num_ctx = 8192`; Ollama `/api/ps`: `qwen2.5-coder:3b context_length 8192` |
| Restore | Set back to 4096; localStorage verified `4096` | 

**PASS** — setting → outgoing request → Ollama runtime are consistent. (`num_predict` change not tested.)

## D. Token estimate vs real (qwen2.5-coder:3b)

My approximation = chars/4 over message text + 8/message + tools JSON/4.

| Call | Approx. | Ollama real | Error |
|---|---|---|---|
| Open the editor | 941 | 1068 | −12 % |
| Compound (summarize grades) | 1261 | 1344 | −6 % |
| Close the app | 740 | 781 | −5 % |
| Show my courses | 793 | 816 | −3 % |
| Presentation editor | 740 | 724 | +2 % |

Interpretation: adequate for English + JSON on this tokenizer, but the sample is five short prompts; no code/non-English/large-attachment cases. No safety margin exists in the app, so a −12 % bias would consume the whole slack near the limit.

## E. Context stress tests

| Budget / scenario | Status |
|---|---|
| 4096 baseline (history 6, tools ≤6, RAG ≤2, memory ≤3) | Observed on real traffic: input 724–1344 of 3072 available — no overflow |
| 8192 | Observed once (§B/§C) — fine |
| 16384 / 32768 / higher | **NOT TESTED** live |
| Long histories (>14 msgs) | Observed once at 8192 (28→14); other sizes NOT TESTED |
| Large attachments, heavy KB retrieval, many open apps, combined | **NOT TESTED** |
| Large tool definitions | Only 4–6 tools observed (1.1–1.5 k chars). The "154 tools ≈ 11.8 k tokens" comment is **unverified** |
| Impossible request → controlled error | Source: `failEarly("CONTEXT_OVERFLOW")`; **not triggered live** |
| Mandatory instructions never silently removed | Source: system prompt/current prompt never reduced (so overflow is flagged, not fixed). Tool-round trim at ~1055 can remove them — source-only concern |
| Current user request preserved | Same: first-pass yes; round>0 trim `splice(1,1)` can remove it eventually (source) |
| Required tool schemas remain | **FAIL (live)** — #9 lost `academic.get_courses` |
| Input + output within capacity | Reserve capped at 38 % of ctx but `num_predict` sent raw: with `numCtx 512` + `numPredict 1024` the request asks for more than the window (source) |

## F. Concurrency

NOT TESTED live. Source: `activeGenerations` and `lastBudgetMetaByConversation` are keyed by `conversationId`; a new turn cancels the existing generation of the same conversation only.

## G. Context Inspector (live)

- Popover observed twice: "Input tokens 0 / 3072; Output reserve 1024; Model numCtx 4096; System + Prompt 34 (later 4); Context items 0; History 0; Canvas scope auto → visible."
- "Input tokens 0" while System + Prompt is non-zero → inconsistent; root cause is the field name mismatch (source).
- Header button reads "Context", never "N / max tok" (same cause).
- Not shown: active model, advertised vs configured vs effective capacity, tool/memory/RAG/attachment tokens, utilization %, reductions, selected tools, routing mode.
- After deterministic turns the breakdown is the zeroed one (by design) with no "deterministic" label.
- Responsiveness, overflow, layout at other widths: the popover rendered inside a 401×375 px frame without clipping in the screenshots; other viewports NOT TESTED. Inspector after an LLM turn: NOT TESTED visually.

## H. Not run

Prompt-injection documents, Chat/Review-mode router behaviour, credential exposure in a raw payload, previous-vs-current comparisons (no baseline exists), and the scripted spoof of bridge messages (blocked by token + origin checks).
