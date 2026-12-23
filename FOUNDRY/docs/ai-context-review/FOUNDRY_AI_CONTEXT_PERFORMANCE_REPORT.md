# FOUNDRY AI Context — Performance Report

Date: 2026-12-21 · single machine, single model (`qwen2.5-coder:3b`, Q4_K_M, 3.1B), `num_ctx` 4096 (one run at 8192). Small samples: every figure is one observation, not a benchmark.

## Previous vs current
**No historical baseline exists in the repository or the running app for the pre-upgrade behaviour, so no before/after comparison is made.** Nothing below is a reconstructed or estimated "previous" number. Previous-architecture claims in other documents (for example the source comment "154 tools ≈ 11.8k tokens") were not verified.

## Measured (current build)

| Metric | Observation | Source |
|---|---|---|
| Deterministic latency | 1–21 ms client-side (1, 1, 1, 10, 18, 9, 7, 5 ms; 21 ms for the YouTube search that failed on credentials) | `metrics.durationMs` |
| Deterministic token use | 0 in / 0 out, model label `deterministic-router` | `metrics` |
| LLM turn latency | 429 ms, 523 ms, 591 ms, 682 ms (warm); 5,908 ms (first turn, model load); 6,164 ms (128 out tokens at 173 tok/s, first token 5.4 s) | `metrics` |
| LLM input tokens (real) | 724, 781, 816, 1068, 1136, 1344 | Ollama `prompt_eval_count` via `metrics.inputTokens` (`estimated:false`) |
| Tools sent | 5, 6, 4, 5, 0 (and 0 at 8192 for a general prompt) | recorded bodies |
| Tool JSON size | 1,094–1,456 chars (≈ 270–365 tokens) | recorded bodies |
| System prompt size | 1,054–2,863 chars (RAG+memory variant 2,813–2,863) | recorded bodies |
| History sent | 8 messages (cap 6 user/assistant pairs at 4096); 16 at 8192 (28 stored) | recorded bodies |
| Utilization at 4096 | 724–1344 of 3072 available input (24–44 %) | derived |

Observations:
- Deterministic path is ~2–3 orders of magnitude cheaper than the model path for the same kind of command (e.g. "Open Flashcards" 10 ms/0 tokens vs "Open the editor" 5.9 s/1068 tokens including a cold load; warm LLM turns were 0.4–0.7 s/724–816 tokens).
- Two commands that could be deterministic ("Show my courses", "Open the presentation editor") cost 816 and 724 input tokens; "Show my courses" also produced a wrong answer.
- A trivial explanation prompt carried memory + 2 RAG chunks (≈ 2.8 k chars of system text) and cut history 28→14.

## Not measured
- Memory use (browser/server heap, Ollama VRAM beyond one `/api/ps` reading: 2.26 GB VRAM, `context_length 8192` after the test).
- Overflow frequency (no overflow occurred in the 17 recorded requests; `CONTEXT_OVERFLOW` never triggered).
- Task success rate over a meaningful sample: on the ten specified commands, clean successes were #2, #5, #6, #7 (4/10); partial #1, #3, #4, #8, #10; fail #9.
- Larger contexts (≥16k), large attachments, heavy KB, concurrency.

## Notes on accuracy of the app's own metrics
- When Ollama returns `prompt_eval_count` the app records it (`estimated:false`); otherwise it records its estimate. Good practice.
- The Inspector does not use these real figures; it shows its own estimate (and currently shows 0 for input tokens because of a field-name bug).
