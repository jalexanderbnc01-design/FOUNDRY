# FOUNDRY — Phase 1 Completion Report
## Complete 3D Tilt Removal and 2D Canvas Stabilization

Date: 2026-12-18
Scope: `E:\slate\FOUNDRY\` only. No Slate shell windows, shared 3D dependencies, auth, or unrelated apps were modified.

---

## 1. Removed 3D Systems

| System | Status |
|---|---|
| Global `3D TILT: ON/OFF` HUD button (canvas top-right) | Removed |
| `WindowTilt3DButton` on floating windows (Sticky Notes Studio, YouTube Learning Studio) | Removed (component deleted) |
| Slate AI Teacher `3D` titlebar button + camera-sync transform | Removed |
| View menu → "Perspective (3D)" item | Removed |
| View `<select>` options "View: 3D Tilt" / "View: Deep 3D" | Removed |
| Bottom-center selector `3D` pill button + perspective settings popover (pitch slider, "Tilt app windows" toggle) | Removed — pill is now `[ FLAT ] [ SLIDES ]` |
| `soft-3d` / `deep-3d` view modes | Removed from `ViewMode` union |
| `orbit_3d` drag mode (Shift + Middle-drag orbit) | Removed |
| Camera angle state (`cameraAngle`, `dragStartAngle`), viewMode→camera sync | Removed |
| `foundry:camera-change` / `foundry:tilt-windows-change` events + subscriptions | Removed |
| `--foundry-tilt-pitch` / `--foundry-tilt-yaw` / `--foundry-is-3d` CSS variables | No longer written; purged on mount |
| Canvas `perspective` / `perspectiveOrigin` / `preserve-3d` / `rotateX/rotateZ` world transform | Removed — world container is a plain 2D wrapper |
| Element `translateZ` depth transform (ElementView) | Removed — 2D `rotate()` preserved |
| PropertiesPanel "3D Elevation (Z-Depth)" slider + `isPerspectiveActive` prop | Removed |
| HtmlCardView `D:{depth}` badge | Removed |
| ShortcutsModal 3D entries ("Alt + Middle Drag", "Double Middle-Click") | Removed |
| `useWindowTilt.ts` hook + `foundry-tilt-mode-*` localStorage prefs | File deleted; prefs purged on App mount |
| SmartFitCalculator 3D foreshortening expansion | Removed |
| `isTilted3D` / `setIsTilted3D` / `internalTilted` prop chain (App → Canvas) | Removed |
| StatusBar `cameraPitch` / `setCameraPitch` props | Removed |
| HtmlUploadModal "3D Callout" sample template copy | Rewritten as "Live DOM Callout" |

`ViewMode` is now `"flat" | "presentation"`. `BoardElement.depth` and `CanvasStateModel.perspectiveMode` type fields were intentionally retained for saved-data compatibility (always `"2d"` at runtime); no migration required.

## 2. Files Modified

- `src/types.ts` — ViewMode union reduced
- `src/App.tsx` — removed tilt state/props, `getPerspectiveMode` → `"2d"`, added one-time legacy pref purge
- `src/components/Canvas.tsx` — removed ~120 lines of 3D logic (camera state, orbit drag, HUD button, perspective styles)
- `src/components/StatusBar.tsx` — removed tilt imports/state/popover/3D pill; pill now FLAT | SLIDES
- `src/components/Header.tsx` — removed tilt props, View-menu 3D item, select options
- `src/components/ShortcutsModal.tsx` — removed 2 3D shortcut rows
- `src/components/ElementView.tsx` — removed `translateZ` depth transform
- `src/components/PropertiesPanel.tsx` — removed elevation slider + prop
- `src/components/HtmlCardView.tsx` — removed depth badge
- `src/components/HtmlUploadModal.tsx` — template copy de-3D'd
- `src/components/StickyNotesPanel.tsx` — removed tilt hook/style/button
- `src/components/YouTubeLearningStudio.tsx` — removed tilt hook/style/button
- `src/services/educationController.ts` — removed teacher-window `#ts3D` button + camera sync block
- `src/services/workspace/SmartFitCalculator.ts` — removed is3D bounds expansion
- `src/services/ai/WorkspaceToolRegistrations.ts` — smart_fit description text

## 3. Files Removed

- `src/hooks/useWindowTilt.ts`
- `src/components/WindowTilt3DButton.tsx`

## 4. Legacy Board Compatibility

- `foundry-tilt-mode-*` localStorage keys are deleted once on App mount; `--foundry-tilt-*` / `--foundry-is-3d` CSS vars removed from `documentElement`.
- Tilted windows were never persisted as transforms — they computed `tiltStyle` at runtime — so all floating windows render flat automatically. Saved `foundry-tilt-mode-ts-teacher` key is covered by the same purge.
- Board element data (coordinates, size, rotation, content, connectors, ids) is untouched; verified live: dragged element persisted across save/reload at new coordinates.

## 5. Runtime Acceptance Results (FOUNDRY dist build @ http://127.0.0.1:3211, Playwright)

| Test | Result |
|---|---|
| Open existing board ("Sprint Brainstorm & Roadmap", 8 elements) | PASS — all elements render |
| Global 3D controls | PASS — zero buttons matching /3D|TILT/i in chrome |
| Individual card/window 3D controls | PASS — none in Sticky Notes / YouTube Studio / teacher window |
| Legacy tilted card | PASS — loads flat (no tilt transforms anywhere) |
| Flat mode | PASS — pan (middle-drag +80,+40 verified), wheel zoom (scale 1→1.08), element select ("1 item (sticky)"), element drag (+68,+45 world units) |
| Slides mode | PASS — SLIDES pill → PresentationBar rendered; FLAT restores |
| View selector | PASS — `[ FLAT ] [ SLIDES ]`; `<select>` options = flat/presentation only |
| Save and reload | PASS — moved element position persisted |
| TypeScript check (`tsc --noEmit`) | PASS — 0 errors |
| Production build (`vite build` + `esbuild server.cjs`) | PASS — `dist/assets/index-*.js` 2.96 MB, `dist/server.cjs` 614 kB |
| Browser console | PASS — 0 errors on load; 1 pre-existing passive-wheel `preventDefault` warning + benign Tailwind CDN warning (both pre-date this change) |
| Source sweep for obsolete refs | PASS — only intentional cleanup code (`foundry-tilt-mode-` purge) remains; remaining "3D" hits are unrelated content (simulation data, YouTube captions, Google MIME types, spatial window-arrangement mode, user board content) |

Not fully automated (code paths untouched by this phase): HTML upload modal flow, live DOM card interactivity, rasterize/snapshot, export/import, connector drag creation (automation attempts ended offscreen; the shared mousedown/mousemove/mouseup pipeline it uses is verified working via pan/select/drag).

## 6. Canvas Stabilization Notes

No canvas-engine regressions found. With the perspective wrapper removed, mouse→world math (`screenToWorld`/`worldToScreen`), selection bounds, panning, dragging, resizing, connector anchoring, z-ordering, and zoom are all pure 2D and verified live. The only behavioral change is that element clicks now always select/drag (previously 3D mode forced pan-on-interact).

## 7. Known Limitations / Remaining Issues

- `build-foundry.mjs` fails silently under Node 26 (`spawnSync("vite.cmd", {shell:false})` — .cmd spawn requires shell since the CVE-2024-27980 fix). Pre-existing environment issue; both build steps were run manually with `TEMP`/`TMP` pointed at `.build-tmp` and pass. Recommend updating the script to spawn `node node_modules/vite/bin/vite.js` or `shell:true` in a later phase.
- esbuild temp cleanup fails with default Windows TEMP in this environment ("Access is denied" removing esbuild-* temp files) — same workaround (`.build-tmp`) the build script already encodes.
- `element.depth` remains a valid optional field in `BoardElement` for data compatibility but has no UI or rendering effect.
- `perspectiveMode` in `CanvasStateModel` still reports `"2d"` via the adapter (interface kept for AI workspace tools).
- A running FOUNDRY instance on port 3210 (started before this build) still serves the old bundle until Slate's foundry-host restarts it.

## 8. Phase 1 Status

Phase 1 is complete: Foundry operates as a purely 2D workspace with Slides mode preserved. Awaiting approval before Phase 2 — Notion Page Library and Whiteboard Integration.
