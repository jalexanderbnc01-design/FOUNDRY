# EDU-02 — Shared Education Bridge Results

## Implemented

`/api/education/capabilities`, `/health`, `/bridge/request`, `/bridge/cancel` and `/trace` provide a read-only capability registry and server boundary. Operational capabilities are limited to FOUNDRY-owned courses, tasks, materials, board context and workflow templates. Stable identifiers are passed through as `courseId`, `boardId`, material/document IDs and template/project references; no filesystem paths, document bodies, credentials or unrelated records are returned.

Slate Mode requires `FOUNDRY_EDUCATION_BRIDGE_TOKEN`; Standalone Mode only invokes FOUNDRY-owned read paths. Unknown callers, malformed requests, duplicate IDs, cancelled requests, missing boards and unavailable capabilities produce structured errors. Responses mark retrieved educational content as untrusted data and retain bounded trace records.

## Runtime verification — 2026-12-02

| Check | Result |
| --- | --- |
| capability discovery | PASS — 11 declared; 5 operational FOUNDRY-owned reads |
| Standalone courses read | PASS — 5 courses returned |
| token-authenticated Slate Mode task read | PASS |
| invalid request | PASS — 400 `VALIDATION_ERROR` |
| unverified Chrono capability | PASS — 503 `UNAVAILABLE_CAPABILITY` |
| duplicate request | PASS — 409 `DUPLICATE_REQUEST` |
| cancellation before execution | PASS — 499 `CANCELLED` |
| execution trace | PASS — successful calls recorded |
| timeout | BLOCKED — current operational reads are synchronous and no test-only artificial operational capability was added |

## Deliberately unavailable

AXISTRATUM, Slate Regimen, File Browser, Sticky Notes, Chrono Precision Timer and Data Manager are discoverable with their owner and schema but unavailable until a verified receiving API, caller identity contract and storage boundary exist. This avoids registering unimplemented functionality as operational.

## Outstanding

1. Extend the Slate Native Tool Registry only after its active runtime extension point and per-service receiver contracts are verified.
2. Add real asynchronous receiving-service adapters and verify timeout/cancellation propagation against each one.
3. Review user/role authorization and token provisioning before enabling non-local Slate callers.
