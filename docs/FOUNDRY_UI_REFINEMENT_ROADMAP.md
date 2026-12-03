# FOUNDRY UI Refinement Roadmap — EDU-10A

This is a review plan, not implementation authorization.

## P1 — restore the lesson path

1. Reproduce and trace the Teaching Session iframe control failure, including pointer targeting, request URL, response payload and UI render update.
2. Add explicit success, loading, blocked-approval and retry feedback to that existing panel.
3. Define the compact sidebar breakpoint and verify FOUNDRY Home at 768px and controller minimum size.
4. Make guest dismissal / local exploration clear without weakening Google sign-in security.

## P2 — unify navigation and feedback

1. Give the App Library and AI entry points visible text affordances in compact/expanded states.
2. Introduce a shared semantic state treatment for loading, approval required, unavailable and failure conditions.
3. Reduce duplicate canvas commands only after validating current keyboard and power-user workflows.
4. Run axe-core, keyboard navigation and focus-order acceptance across the controller, sidecars and modal.

## P3 — application-by-application acceptance

1. Perform read-only browser launch, normal/reduced capture, loading/error/empty-state review for each App Library application.
2. Run the same owner-safe review for YouTube, QuantumLab, settings and Google-connected surfaces; do not sign in or mutate external data without a dedicated approval.
3. Publish a screenshot artifact set only after the UI acceptance environment can retain deterministic images.

## Exit criteria

- Teaching Session controls visibly reflect their verified lifecycle responses.
- Normal and reduced layout captures pass agreed hierarchy and contrast checks.
- Every application has a launch, empty, error and recovery result.
- No existing Student Edition, Slate Teacher Mode, Google integration, AXISTRATUM deferral, or educational app ownership boundary changes.
