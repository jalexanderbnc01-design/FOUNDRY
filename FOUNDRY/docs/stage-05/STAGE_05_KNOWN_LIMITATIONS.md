# FOUNDRY — STAGE 5 KNOWN LIMITATIONS

1. **No Live Local Ollama Daemon in Container**:
   - The verification environment does not run an Ollama server on `127.0.0.1:11434` (`GET /api/ai/providers/ollama/status` reports `CONNECTION_REFUSED`). Live end-to-end LLM tool calling (W39, W64) and multimodal image analysis require running Foundry locally alongside an active Ollama instance (`ollama serve`) with a compatible tool/vision model (e.g., `qwen2.5vl`, `llama3.2-vision`, `llava`).
2. **No Headless Browser Binary for Automated UI E2E**:
   - Chromium/Chrome/Playwright are not installed in the container, so interactive DOM pointer events (dragging `AISelectionToolbar`, clicking inside `ApplicationCardView` in App Mode, controller split drag) could not be executed in a real browser DOM and remain marked **Partially Passed** or **Not Tested** in `STAGE_05_TEST_RESULTS.md`.
3. **Teaching Deck Canvas Card Representation**:
   - `ApplicationObjectManager` enables live `canvas_object` surfaces for 9 distinct applications (`countdown`, `digital-flashcards`, `finals-study-guide`, `essay-to-slides`, `student-command-center`, `choice-board`, `udl-lesson-planner`, `session-timer`, `knowledge-base`). A standalone `teaching-deck` canvas card adapter is not separate from `essay-to-slides` / companion deck tools.
4. **Canvas Visual Capture in Node Headless Tests**:
   - `VisualContextService.renderElementsToPngDataUrl()` relies on browser `document`/`canvas` APIs for PNG rasterization; in headless Node verification without a DOM, image elements use `imageUrl` or SVG fallback, while full PNG capture runs in the browser runtime.
5. **No Vector / Long-Term Semantic Embedding Search Yet**:
   - Relationship suggestions in `RelationshipEngine` are deterministic (shared course, shared `sourceDocumentIds`, frame containment, and keyword overlap) rather than embedding-vector similarity, preserving Stage 2/3 constraints against fabricated links.
