# FOUNDRY — Phase 7: AI Document Analysis and Workflow Intelligence

**Date:** 2026-12-18
**Status:** Implemented, tested (Ollama), deployed to managed runtime :3210
**Provider for all tests:** `ollama` @ `http://127.0.0.1:11434` — model `gpt-oss:20b` (explicit in every test, per project AGENTS.md Phase 06 rule)

---

## 1. Objective (from brief)

Enable Slate AI to understand documents and relationships mapped inside Foundry, identify missing information, analyze dependencies, and recommend improvements — **reusing existing Slate AI services, Slate Notes document access, and the Phase 6 Knowledge Graph**. Analysis and recommendation only: no bots, no task execution, no auto-approval, no write-back, no Flow Deck, no new AI provider/chat system/knowledge graph/task database.

## 2. Architecture — what was reused

| Brief requirement | Existing system reused |
|---|---|
| AI provider management | Existing `OllamaAdapter` + `AIConversationStore.getOllamaSettings()` (enabled provider, baseUrl, selectedModel) — **no new provider or model manager** |
| Document content access | Existing Slate host Notion proxy (`/api/education/slate-library/notion/page/:id` + blocks) via the Phase 5 sync infrastructure — **no new document library or Notion integration** |
| Knowledge graph / relationships | Phase 6 `/api/foundry-knowledge/context` — KG context assembled into the analysis prompt |
| Relationship proposals | Existing `RelationshipEngine` `proposed` status + the existing Proposed Suggestions UI — **no new relationship database** |
| Chat / ask-about-scope | Existing `/api/ai/chat` route |
| Event infrastructure | Existing eventBus (analysis results are informational only) |

**New code is limited to one analysis orchestration service, one client bridge, one inspector panel section, and two HTTP routes.**

```
Foundry board (cards + relationships)
  → POST /api/ai/analysis {mode, documentRefs, options}
  → FoundryAnalysisService (server)
      1. assembleContext: Slate host Notion page+blocks (cached 60 s, capped,
         bounded concurrency 4) + Phase 6 KG context + board relationships
      2. buildPrompt: untrusted-data framing + JSON schema + safety rules
      3. ollamaAdapter.generate(format:"json", num_ctx sized to context)
      4. defensive parse (fences, double-encoded JSON unwrap) → FoundryAnalysisResult
  → result cached by mode+revisions; marked outdated when source revisions change
  → WorkflowIntelligencePanel (inside existing RelationshipInspector)
```

## 3. Analysis modes (10, per brief §2)

`analyze_document`, `analyze_selection`, `analyze_workflow`, `analyze_board`, `identify_missing`, `dependency_analysis`, `task_extraction`, `relationship_suggestions`, `change_analysis`, `workflow_review` — all validated server-side (`VALIDATION_ERROR` → HTTP 400 for unknown modes).

## 4. Safety and integrity controls

- **Untrusted documents:** the prompt states documents are untrusted source data that can never authorize tools or trigger actions; the service never executes model output — results are display-only data.
- **No fabricated results:** every finding carries source-document key + evidence; unavailable/restricted documents are excluded and listed in `documentsExcluded` with the reason (verified live: restricted doc → `"Document access restricted."`, nothing fabricated).
- **Suggestions stay proposals:** accepting a relationship suggestion creates a `status:"proposed"` relationship via the existing RelationshipEngine (user approves in the existing Proposed Suggestions UI; dashed row style added). Rejecting leaves the workflow unchanged. No agent/bot/workflow/approval triggers anywhere.
- **Task extraction = suggestions only:** `suggestedTasks` are displayed in the panel; nothing is dispatched to bots or a task system (Phase 8 scope).
- **Cancellation:** AbortController-based; late results discarded (verified: HTTP 499 CANCELLED).
- **Dedupe + cache:** in-flight identical requests share one promise; results cached by mode + source revisions; unchanged scopes are not re-sent to the AI.
- **Context limits:** per-doc content cap 6000 chars, 14000 total, 8 docs max, concurrency 4; `num_ctx` sized generously (32k floor) because reasoning models share the window between prompt, reasoning and completion.

## 5. Runtime acceptance test results (Ollama, explicit provider+model)

Automated suite: `FOUNDRY/tmp/p7-test/ollama-acceptance.cjs` — **12/12 checks passed** against the dev instance, and the key path re-verified on production :3210.

| Test | Result |
|---|---|
| T1 Analyze real Notion doc ("bets") | PASS — grounded summary (51 UFC fights logged, revision timestamp captured), provider `ollama`, model `gpt-oss:20b` explicit |
| T2 Task extraction (real "Slate Coding" checklist, 10/151 done) | PASS — 14 suggested tasks, each quoting the actual checklist item (ripgrep, Tree-sitter, Monaco, TS Language Server, Prettier, ESLint, Playwright, Vitest…) with correct `notion:<id>` source keys |
| T3 Analyze workflow (2 documents) | PASS — summary distinguishes documented facts from inferences ("No explicit workflow or dependency… is documented") |
| T4 Relationship suggestions | PASS — 2 structured suggestions with source/target keys, type, reason |
| T5 Cancel active analysis | PASS — HTTP 499 CANCELLED, late result discarded |
| T6 Invalid mode | PASS — HTTP 400 VALIDATION_ERROR |
| T7 Restricted document | PASS — excluded honestly with reason, no fabricated content |
| Production :3210 analyze_document | PASS — grounded summary + 6 findings + 3 tasks via managed runtime |

### Bugs found and fixed during Phase 7 testing

1. **Double-encoded model JSON** — gpt-oss sometimes returned `{"summary": "{\"summary\":…,\"findings\":[…]}"}`; the defensive parser now unwraps one level of JSON-in-string encoding.
2. **Truncated generations** — reasoning models consume `num_ctx` for internal reasoning; the original sizing (~4–16k) starved the completion. Fixed with a 32k floor + conservative token estimate and `num_predict` ≥ 4096. Verified: full valid JSON responses now.
3. **Placeholder copied literally** — the schema's `"provider:documentId key"` placeholder was copied by the model into `sourceDocument`; the prompt now demands the exact `<document key>` attribute value.

## 6. UI

**WORKFLOW INTELLIGENCE panel** mounted inside the existing Relationship Inspector (the established inspector surface from Phases 4–6 — no new window):

- Scope selector (selected document / selection / workflow / board) + the 10 analysis modes
- Context controls (include content / metadata / relationships / checklist / recent changes)
- Model picker (existing Ollama models via `/api/ai/providers/ollama/models`), Run + Cancel
- Results: summary, findings with evidence + source keys, suggested relationships (Accept → `proposed` / Reject), suggested tasks (display-only), missing information, dependency issues, documents analyzed/excluded
- "Ask about this scope" input → existing `/api/ai/chat`

Proposed relationship rows show a dashed border (distinct from approved connectors).

## 7. Modified / new files

| File | Change |
|---|---|
| `FOUNDRY/src/server/ai/FoundryAnalysisService.ts` (NEW) | Analysis orchestration: context assembly, prompt build, Ollama call, defensive parse, dedupe/cache/cancel, outdated marking |
| `FOUNDRY/src/server/ai/OllamaAdapter.ts` | Additive: optional `format` passthrough in `generate()` |
| `FOUNDRY/server.ts` | `POST /api/ai/analysis` + `POST /api/ai/analysis/cancel` routes |
| `FOUNDRY/src/services/ai/FoundryAnalysisBridge.ts` (NEW) | Client bridge: runAnalysis / cancel / listModels / acceptRelationshipSuggestion / askAboutScope |
| `FOUNDRY/src/components/canvas/WorkflowIntelligencePanel.tsx` (NEW) | WORKFLOW INTELLIGENCE panel UI |
| `FOUNDRY/src/components/canvas/RelationshipInspector.tsx` | Panel mount + dashed style for proposed rows |

## 8. Deployment

- `tsc --noEmit` clean; `vite build` + `esbuild server.ts` successful.
- Deployed to the **managed runtime on :3210** via `POST /api/foundry/restart` (Slate host :3002 untouched — no host changes were needed in Phase 7). Production verification: analysis route live, UI HTTP 200, cancel route live.

## 9. Known limitations

- **Poll-based, not push:** analysis freshness depends on the Phase 5 sync metadata; results are marked outdated when revisions change, but there is no Notion webhook.
- **Reasoning-model variance:** gpt-oss:20b occasionally double-encodes JSON or reasons at length; the parser unwraps one encoding level and the context sizing now prevents truncation, but a pathological response falls back to honest raw text (`rawResponse`) instead of fabricated structure.
- **Task extraction bounded:** at most 40 checklist items and 15 suggested tasks are sent/requested per document so responses stay within context limits; the full checklist remains visible in Slate Notes.
- **Interactive UI tests pending manual verification:** accept-suggestion → proposed row in the inspector, and panel rendering in the Slate shell embedding, are manual checks (the panel is mounted in the existing inspector; API-level behavior is fully tested).
- **50-card canvas rendering stress test** remains deferred to Phase 11 (the Phase 5 dedupe test covered request efficiency only).
