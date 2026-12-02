# FOUNDRY — STAGE 5 SPATIAL INTELLIGENCE
## Deterministic Geometry, Spatial Index & Object Resolution (Phase 37)

## 1. Spatial Index (`src/services/canvas/SpatialIndex.ts`)
- **Structure**: Cell-based spatial hash grid with configurable `cellSize` (`320` world units).
- **Signature Caching**: `computeSignature(elements)` avoids rebuilding grid buckets when positions, sizes, and revisions are unchanged.
- **Operations**:
  - `sync(elements, revision)` — Rebuilds cell buckets (`elementsById`, `rectsById`, `grid`).
  - `queryRegion(region, excludeIds)` — Intersects only grid cells overlapping `region`.
  - `queryNearby(centerX, centerY, radius, excludeIds)` — Bounded circular neighbor search via region prefilter.
  - `detectCollisions(rect, excludeIds)` — Excludes `frame` and `connector` objects so items can legally sit inside frames without false collisions.

## 2. Spatial Context Manager (`src/services/canvas/SpatialContextManager.ts`)
Performs all geometric computation in deterministic TypeScript rather than relying on the LLM:
- **Metrics**: Object bounding boxes (`getBounds`), selection bounding boxes (`getSelectionBounds`), center coordinates, edge-to-edge distance (`edgeDistance`), overlap area pairs (`detectOverlaps` with >4px² threshold), and connected neighbor lookup (`getConnectedObjectIds`).
- **12 Supported Spatial Relationships**:
  `above`, `below`, `left_of`, `right_of`, `inside`, `outside`, `connected_to`, `adjacent_to`, `overlapping`, `near`, `aligned_with`, `grouped_with`.
- **Empty Space Discovery**: `findAvailableSpace(elements, width, height, options)` performs directional (`below`, `above`, `right`, `left`) or spiral ring searches starting from an anchor or selection bounds and checks `sharedSpatialIndex.detectCollisions(paddedCandidate)`.

## 3. Object Resolver (`src/services/canvas/ObjectResolver.ts`)
Resolves natural-language and ID object references against live canvas elements:
- Signals evaluated: exact ID, selected objects, exact title match, partial title/content substring, object type, `courseId`, `sourceDocumentIds`.
- **Ambiguity Protection**:
  - Query `"Cache Coherence Study Guide"` → `status: "exact"` (1 match).
  - Partial query `"Coherence"` matching multiple cards → `status: "ambiguous"` returning `candidates` instead of mutating an arbitrary object.
  - Unknown query → `status: "none"`.

## 4. Context Scoping (`CanvasIntelligenceService.ts`)
Supports 7 scopes (`selection`, `visible`, `frame`, `group`, `course`, `workspace`, `all`) plus `auto` (defaults to `selection` when items are selected, otherwise `visible`).
- Prevents dumping large whiteboards into Ollama prompts (`maxInspectedObjects` enforced via `SettingsManager`).
