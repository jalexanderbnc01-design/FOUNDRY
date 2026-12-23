# Foundry UI quality browser suite

Run the complete suite against the managed runtime on port 3210:

```bash
cd E:/slate/FOUNDRY
npm run test:ui-quality
```

The complete command includes the 30-minute extended stability test. To run only the shorter functional and performance tests:

```bash
npx playwright test tests/ui-quality --grep-invert 'extended editing stability' --workers=1
```

Run only the extended stability test:

```bash
npx playwright test tests/ui-quality/stability.spec.ts --workers=1
```

For a short harness smoke run only (not Phase 11 acceptance), set `FOUNDRY_STABILITY_MINUTES=1`.

All browser tests create and delete disposable boards. Results use **PASS**, **FAIL**, **FIXED**, **BLOCKED**, or **DEFERRED**. A successful TypeScript or production build is not treated as proof of live UI behavior.
