# FOUNDRY Unresolved Issues

Date: 2026-12-21

Severity: **High** (data loss, security, or a challenge not delivered) · **Medium** (wrong output or poor recovery) · **Low** (polish).
Confidence: **Confirmed** = reproduced live or provable from the exact code path · **Source** = read in code, not observed running · **Inferred** = reasoned, not proven.

| # | Sev | Conf | Challenge | Issue | Evidence |
|---|---|---|---|---|---|
| U1 | High | Confirmed | All | Caller identity rests on a client-supplied `Sec-Fetch-Site` header. `curl` with that header was accepted as `foundry-ui` and returned presentation data. Server binds `0.0.0.0`. Same check guards course delete and the Downloads-folder file writer. | `presentationAuthorization.ts:49–55`; `server.ts:6624`; live curl (403 without header, 200 with) |
| U2 | High | Confirmed (reads) / Source (writes) | #11 #30 #37 | Most `/api/academic/*` routes have no permission middleware: courses, assignments, tasks, notes, lesson-plans (POST/PATCH/DELETE/generate), choice-boards (POST/PATCH/DELETE/generate/complete), `study-guides` GET. Live GET on courses, tasks and study-guides returned 200 with no header. Write behaviour not tested. | 32 uses of `requirePresentationPermission(` in `server.ts`; routes at 4325–4600 lack it |
| U3 | High | Source + live data | #07 | Generate can persist and return success for a deck with 0 slides. | `server.ts:3523`; live row `pres_1796249960383_ounu` |
| U4 | High | Source | #07 | `POST /api/academic/presentations` with an existing id overwrites the deck, resets revision to 1, nulls the slide tree, and skips `expectedRevision`. | `server.ts:3388`; `SharedDatabase.ts:1986` |
| U5 | High | NOT IMPLEMENTED | #28 | Teaching Deck Assistant has no registered, installed app. Registry says `not_installed`; diagnostics hard-codes `not_implemented`. | `ApplicationRegistry.ts:310`; `server.ts:3366` |
| U6 | High | Source | #07 | PPTX export omits visual-editor content and the slide subtitle; HTML and PPTX exports differ. | `server.ts:3610–3640`; `presentationDocumentAdapter.ts:112–124` |
| U7 | Medium | Source | #07 | Reordering/inserting/deleting slides re-attaches `id`, `type`, `teacherTip` to the wrong slide. | `presentationDocumentAdapter.ts:109` |
| U8 | Medium | Source | #07 | A 409 conflict offers only "Reload latest", which discards the user's edits. No save-as-copy or export of the local version. | `EmbeddedPresentationEditor.tsx:151–154,218–223` |
| U9 | Medium | Source | #07 | Essay text silently truncated to 3000 characters (4000 for analyze). No warning in the UI. | `server.ts:3521,3489` |
| U10 | Medium | Source | #07 | Slate AI tools that patch flat fields get `FLAT_EDIT_BLOCKED` once a deck has a visual tree; the AI path and the editor path cannot both edit the same deck. Intended protection, but no AI-side handling found. | `server.ts:3441–3447` |
| U11 | Medium | Source | #07 | "Edit slides" enlarges the card (≥980×680, expanded, app mode) but closing the editor does not restore the size. | `ApplicationCardView.tsx:888–896,750` |
| U12 | Medium | Source | #07 | Ask AI exists only on the card preview, not inside the editor; it sends scope `"selection"` even when nothing is selected. | `ApplicationCardView.tsx:902–915`; `App.tsx:865` |
| U13 | Medium | Source | #30 | Two lesson stores: `localStorage` key `uds-lessons-v1` in the embedded planner vs `lesson_plans` table. | `educationController.ts` line 14 (2 occurrences); `server.ts:4316` |
| U14 | Medium | Source | #07 | `save-export` writes arbitrary content (any base64 as `.pptx`, any text as `.html`) to the server's Downloads folder with no content validation. Gated only by U1. | `server.ts:3570–3585` |
| U15 | Medium | Source | #07 | Generation is hard-wired to the local Ollama adapter inside `server.ts`; if it is down the user sees a raw 500. No fallback to FOUNDRY AI service or Slate. | `server.ts:3467–3473` |
| U16 | Medium | Confirmed (absence) | All | No automated test touches presentations, study guides, flashcards, lesson plans or choice boards. | repo-wide search of `*.test.*`/`*.spec.*`; `tests/ui-quality` has 13 UI specs |
| U17 | Low | Source | #07 | Editor package is imported via relative cross-repo paths into `<SIBLING_SLATE>\apps\...`; builds break without that sibling checkout. | `EmbeddedPresentationEditor.tsx:2–10` |
| U18 | Low | Confirmed | Platform | First `PUT /api/education/context` from the board to the embedded Class server returned 409 on load, then succeeded on retry. Self-healing, but it logs a console error. | Browser network log, 2026-12-21 |
| U19 | Low | Confirmed | Docs | Tracker and docs disagree with the code on #28 and with each other on what is "complete". Earlier `EDU_0x` reports state "All integration targets PASS" without test artefacts in the repo. | `docs/EDU_07_VERIFICATION_RESULTS.md` vs registry |
| U20 | Low | Confirmed | #07 | Legacy presentation rows have `revision = 0`; first PATCH moves them to 1. Works by type check (`0` is a number) but untested. | live rows; `server.ts:3434` |

## Not found (checked)
- No OpenClaw code added by this work. A pre-existing placeholder exists (compliance file §4).
- No second presentations database.
- Google Slides export correctly denied for all callers.
