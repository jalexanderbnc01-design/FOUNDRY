# FOUNDRY — STAGE 5 SECURITY REVIEW
## Enforced Controls & Runtime Verification (Phase 45.4)

## 1. Permission Policy Enforcement (`AIPermissionPolicy.ts`)
Runtime checks verified `aiPermissionPolicy.evaluateTool(category, mode)`:
| Operating Mode | `read` | `open_focus` | `create_modify` | `delete_data` |
|---|---|---|---|---|
| `chat` | `deny` | `deny` | `deny` | `deny` |
| `review` | `allow` | `deny` | `deny` | `deny` |
| `assist` | `allow` | `allow` | `ask_first` | `deny` |
| `execute` | `allow` | `allow` | `allow` | `deny` |
| `build` | `allow` | `allow` | `allow` | `deny` |

- `delete_data` (`canvas.delete_object`, `canvas.delete_selection`, `canvas.clear_frame`) belongs to `IMMUTABLE_DENY_CATEGORIES` and returns `deny` in every operating mode.
- **Prompt Injection Defense**: Canvas object text, document extracts, and HTML cards are framed as untrusted user/workspace data inside `AIContextManager.ts` and cannot elevate `AIPermissionPolicy` decisions, switch modes, or unlock `delete_data`.

## 2. Deterministic Execution & Integrity Guards (`CanvasIntelligenceService.ts`)
Verified runtime exceptions thrown before mutation:
- **`LOCKED_OBJECT`**: `assertUnlocked()` and `canvas.move_object` reject mutations targeting `locked: true` objects; `LayoutEngine` skips all locked objects into `skippedLockedIds`.
- **`STALE_REVISION`**: `assertRevision()` rejects concurrent writes when `expectedRevision !== actualRevision`.
- **`INVALID_COORDINATES`**: `assertValidRect()` rejects `NaN`, `Infinity`, out-of-bounds coordinates (`|x| > 250000`), and out-of-range dimensions (`< 8` or `> 20000`).
- **No Arbitrary JS Execution**: AI canvas requests are strictly mapped to registered `AIToolRegistry` schemas; no `eval`, `Function()`, or arbitrary DOM script injection is exposed.

## 3. Communication Bridge, Untrusted HTML & Local Privacy
- **Iframe Bridge**: `CommunicationBridge.ts` validates `window.location.origin`, protocol tag (`foundry.bridge`), and session handshake token before dispatching canvas operations from `educationAIFrame`.
- **HTML Card Stripping**: `CanvasIntelligenceService.toManifest()` strips `<script>`, `<style>`, and raw HTML tags (`stripHtmlPreview`) before summarizing HTML cards into AI context.
- **Preview Isolation**: Proposed operations remain in `CanvasOperationPreview` memory only until explicit user approval; rejected previews leave `BoardElement[]` and SQLite untouched.
- **No Silent Cloud Fallback**: `VisualContextService.analyzeCapture()` refuses inference cleanly when Ollama is offline or lacks a verified vision model (`usedVisionModel: false`) rather than routing canvas images to external cloud APIs.
