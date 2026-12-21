# FOUNDRY Final Review Verdict

Date: 2026-12-21

## Verdict: **REQUIRES ADDITIONAL DEVELOPMENT**

Not APPROVED and not "APPROVED WITH CORRECTIONS": a challenge is not implemented (#28), the primary target (#07) has confirmed defects, server-side permissions are inconsistent and bypassable, and no challenge has end-to-end runtime or automated test evidence. Not BLOCKED: nothing prevents the work, and all dependencies I needed were reachable.

## Why this classification

| Finding | Effect on verdict |
|---|---|
| #28 Teaching Deck Assistant is `not_installed` in the registry and `not_implemented` in diagnostics | A required challenge is not delivered as an application |
| #07: empty deck stored as success (U3); POST overwrites a deck and bypasses revisions (U4); PPTX omits visual content (U6) | Data-loss and incorrect-output defects in the primary target |
| Caller identity relies on a forgeable header; server listens on all interfaces; most `/api/academic/*` routes have no guard (U1, U2) | Security gap affects all eight challenges |
| No presentation, study guide, flashcard, lesson plan or choice board test exists (U16) | Completion cannot be confirmed independently |
| Interactive #07 behaviours (generate, save, conflict, export, Ask AI, docking, resize) were not run here | Cannot call anything PASS |

## What the previous implementer got right
Single SQLite authority; revision-checked saves with a clear 409 contract; embedded Toolkit editor instead of a new one; delete and external-export denied by policy; Ask AI wired to the existing AI service; no OpenClaw added. The corrections are focused, not a rewrite.

## Readiness summary
PASS 0 · PARTIAL 6 (#01 #08 #11 #14 #30 #37) · FAIL 1 (#07) · BLOCKED 0 · NOT IMPLEMENTED 1 (#28). See `FOUNDRY_CHALLENGE_READINESS_MATRIX.md`.

## Confidence and limits
- High confidence: the confirmed defects (each tied to a code line and, for U1/U3, to a live response).
- Medium confidence: source-only findings (U7–U12) — read in code, not observed running.
- Not assessed: PowerPoint compatibility of the exported file, behaviour at other screen sizes, the Notion tracker's claims about countdown lock-screen output, firewall exposure of port 3210.
- The verdict could move toward APPROVED WITH CORRECTIONS if the runtime checks V1–V12 show the unverified behaviours work and #28 is formally folded into #07, but it would still depend on the security corrections.

## Next step
Awaiting your approval of `FOUNDRY_CORRECTIVE_ACTION_PLAN.md` (one phase, C1) and your answers to its three decisions. No application code has been changed by this review.
