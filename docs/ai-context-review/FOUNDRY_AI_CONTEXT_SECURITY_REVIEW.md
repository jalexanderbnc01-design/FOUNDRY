# FOUNDRY AI Context — Security Review

Date: 2026-12-21 · Static review of source plus limited live observation. "Source-confirmed" = read in code, not exploited. Nothing was attacked, no data written beyond test chat messages.

## Findings summary

| ID | Severity | Area | Status |
|---|---|---|---|
| S1 | High | Deterministic router bypasses permission/mode checks | Source-confirmed; live Chat/Review mode NOT TESTED |
| S2 | High | `/api/ai/chat` unauthenticated, client-chosen `baseUrl`, unclamped `num_ctx`, server on `0.0.0.0` | Source-confirmed; not exercised |
| S3 | High | Untrusted content placed in the **system role**, protected only by tags/text | Source-confirmed; live payload inspected |
| S4 | Medium | `</untrusted_retrieved_context>` is not escaped in chunk text | Source-confirmed |
| S5 | Medium | Memory `autoApprove = true`, weak secret filtering, injected unescaped | Source-confirmed |
| S6 | Medium | Tool relevance-blind loading can expose a mutating tool for a read request | Live (#9 had `canvas.create_note`) |
| S7 | Low | Raw payload inspection | No viewer exists, so nothing to leak; no credentials seen in captured bodies |
| S8 | Info | Concurrent sessions | Keyed per conversation; NOT TESTED |

## Detail

**S1 Deterministic routing vs permissions.** `FoundryAIService.executeAssistantTurn` calls `tryExecuteDeterministicIntent(userPrompt)` before `settings.enabled` and before `AIPermissionPolicy.evaluateTool`. `evaluateTool` would deny all tools in Chat mode and allow only reads in Review mode; the router has no mode argument. Result: app open/close/focus and playback control are available regardless of mode or the "Enable Ollama AI Engine" toggle. Live observation: all deterministic commands ran in Assist mode where `app.open` would be allowed anyway, so the live run neither proves nor disproves enforcement. Audit logging of deterministic actions is limited to the chat tool record.

**S2 `/api/ai/chat` (server.ts ~1949–2050).** No auth/guard. Accepts `baseUrl`, `model`, `messages`, `tools`, and `options.num_ctx` as supplied. `validateOllamaBaseUrl` (`OllamaAdapter.ts:210`) blocks non-http(s), credentials, metadata hosts, `169.254.*`, `0.0.0.0` only; LAN and arbitrary hosts pass. Any client able to reach the server (it binds `0.0.0.0`) can use it as an open relay/SSRF origin and force huge `num_ctx`. The sibling `/generate` test route clamps 512–131072; `/chat` does not. Live captured bodies contained `baseUrl: http://127.0.0.1:11434` and no tokens or keys.

**S3/S4 Prompt-injection boundary.** Live payload (call #1 with RAG) showed the system message containing: static prompt → "User & Course Memory Context" → `<untrusted_retrieved_context>` with a "SECURITY DIRECTIVE" and raw chunk text → "[WORKSPACE & ATTACHED CONTEXT — UNTRUSTED DATA ONLY…]". All of it is in the **system role**, so injected text sits at the highest-trust position and is only marked by prose and XML-style tags. Per your requirement, tags are not treated as sufficient. Because chunk text is inserted verbatim, a document containing `</untrusted_retrieved_context>` followed by instructions can end the block early. A prompt-injection test with a hostile document was **NOT TESTED** (would require writing to the knowledge base).
Mitigating facts: the base system prompt does tell the model to treat canvas/document text as untrusted; tool calls still pass validation, permission evaluation and approval for mutating classes (`create_modify`, `move_multiple`, `change_app_data` = ask-first; `delete_data`, `external_share`, `system_command` = deny).

**S5 Memory.** `AIMemoryManager.proposeMemory` approves automatically by default, contradicting the "explicit approval lifecycle" header. Only Bearer tokens and `AIzaSy…` keys are rejected. Approved memories go to every relevant prompt, so one injected "memory" persists across sessions.

**S6 Tool exposure.** Tools are chosen by domain order, not intent. For "Show my courses" the model got `canvas.create_note` (mutating, approval-gated) but not the read tool it needed. Approval gating limits harm; the wrong exposure still increases the attack surface and causes wrong answers.

**Reduction preserves security?** Partially: the system prompt (which carries the untrusted-data sentence) is never reduced, so it cannot be silently dropped on the first pass. The round>0 loop `splice(1,1)` is index-based and can remove the user message or break assistant/tool pairing (source).

**Unnecessary sensitive data in prompts.** Memory text (student preferences/course notes) and workspace name/id/viewport are sent on most turns; this goes to the local Ollama only. In proxy mode the request is relayed through the Foundry server (see S2). Cloud-tagged models (`gemma4:cloud`) are listed as selectable; data leaves the machine if chosen — not exercised.

**Tool authorization.** Tools reach only registered apps through the existing registry/permission path; no bypass found except S1.

**Bridge spoofing.** `CommunicationBridge` requires exact window ref + handshake token + origin (null/same) for frame messages, and an internal token plus `event.source === window` for host messages. My console-level spoof attempt was not viable; this is a positive finding.

## Recommended mitigations (not implemented)
See `FOUNDRY_AI_CONTEXT_CORRECTION_PLAN.md` items C3–C8.
