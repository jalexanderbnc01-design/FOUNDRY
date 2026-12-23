# FOUNDRY — STAGE 5 PERFORMANCE REPORT
## Measured Spatial Index, Overlap, Space Discovery & Layout Benchmarks

## 1. Test Environment
- **Runtime**: Node.js `v22.23.5` (via `npx tsx`)
- **Platform**: `linux x64`
- **CPU**: 2 vCPUs
- **Memory**: 4 GB total RAM
- **Condition Note**: Server-side/headless Node execution against live Express/SQLite server on `http://127.0.0.1:3000`. Real browser GPU paint FPS and interactive WebGL/DOM pan-zoom latency could not be measured in this container because no Chromium/Playwright browser binary is installed.

---

## 2. Measured Scale Benchmarks (`100` → `5,000` Objects)
All metrics below were measured directly via `performance.now()` and `process.memoryUsage().heapUsed`:

| Object Count | `SpatialIndex.sync` (ms) | `queryRegion` Viewport (ms) | `detectOverlaps` (ms) | `findAvailableSpace` (ms) | `LayoutEngine.computeLayout` (ms) | Heap Used (MB) |
|---:|---:|---:|---:|---:|---:|---:|
| **100** | 0.434 | 0.066 | 1.290 *(100 objs)* | 0.109 | 0.318 *(100 items)* | 21.50 |
| **500** | 2.029 | 0.068 | 6.645 *(500 objs)* | 0.220 | 1.697 *(200 items)* | 18.28 |
| **1,000** | 3.211 | 0.050 | 5.076 *(500 sample)* | 3.952 | 0.508 *(200 items)* | 22.92 |
| **5,000** | 13.420 | 0.047 | 3.039 *(500 sample)* | 7.126 | 0.735 *(200 items)* | 27.83 |

---

## 3. Observations
- **Sub-Millisecond Viewport Queries**: Even at **5,000 objects**, `SpatialIndex.queryRegion()` completes in **0.047 ms** because spatial hash bucketing (`cellSize = 320`) inspects only cells intersecting the viewport rectangle rather than scanning all 5,000 elements.
- **Linear Index Sync**: Full index rebuild scales cleanly (`0.434 ms` at 100 → `13.420 ms` at 5,000) and is skipped automatically via `computeSignature()` when element positions and revisions have not changed.
- **Application Instance Capping**: `ApplicationObjectManager` enforces an LRU cap (`maxActiveInstances = 8`), suspending off-limit expanded apps so mounting cost stays bounded regardless of total workspace size.
- **Memory Footprint**: V8 heap usage remained compact (**27.83 MB** at 5,000 objects).
