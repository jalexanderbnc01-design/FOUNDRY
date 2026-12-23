# Slate HTML Design Engine

Independently mountable visual design, synchronized HTML/CSS/JS development, and presentation engine supporting **Handshake Challenge #06 (Working Prototype)** and **Challenge #39 (Ten-Slide Pitch)**.

## Decoupled Subsystems

- `model/DocumentModel.ts` — Shared editable AST (`DesignDocument`, `DesignNode`, `SlideDocument`), grouping, duplication, layer ordering, and 10-slide pitch preset.
- `tokens/DesignTokenManager.ts` — Centralized token store (colors, typography, spacing, dimensions, borders, shadows, breakpoints, animations, component variants) and `:root` CSS custom properties emitter.
- `registry/ComponentRegistry.ts` — Built-in primitives, forms, charts, tables, SVGs, navigation bars, and user-published custom components.
- `layout/LayoutEngine.ts` — Viewport geometry, grid snapping, and magnetic alignment guide calculator.
- `canvas/CanvasEngine.tsx` — Interactive visual canvas with drag, 8-handle resize, multi-select, inline text editing, zoom/pan, and keyboard shortcuts.
- `code/SourceCodeEngine.ts` & `code/SourceCodeWorkspace.tsx` — Synchronized HTML/CSS/JS compiler & AST parser, project file explorer, sandboxed iframe runtime, and console telemetry capture.
- `presentation/PresentationEngine.tsx` — Multi-slide thumbnails, reusable slide masters, deck themes, speaker notes, and Reveal-style fullscreen playback.
- `ai/DesignAIAdapter.ts` — Pluggable Ollama provider adapter (`http://127.0.0.1:11434`) with explicit Demonstration Mode fallback.
- `export/ExportServices.ts` — Exports standalone `.html`, multi-file `.zip` (JSZip), HTML presentations, editable `.pptx` (PptxGenJS), and `.slate.json` AST.
- `persistence/PersistenceAdapter.ts` — Pluggable persistence interface (`localStorage` auto-save + snapshots, ready to swap to Electron IPC / SQLite).

## Target Slate Integration

```tsx
import { SlateDesignEngine } from './design-engine/SlateDesignEngine';

<SlateDesignEngine
  initialWorkspace="application"
  persistence={SlateIpcPersistenceAdapter}
  onDocumentChange={(doc) => slateBridge.sync(doc)}
/>
```

Target Slate directories:
- `E:/slate/Slate/apps/slate-design-studio/`
- `E:/slate/Slate/ui/shell/ai.html`
- `E:/slate/Slate/ui/shell/src/ui/windows/SlateAIWindow.js`
- `E:/slate/Slate/ui/shell/src/ui/windows/ai/`
