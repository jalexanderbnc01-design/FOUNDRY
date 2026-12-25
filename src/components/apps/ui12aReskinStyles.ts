/**
 * FOUNDRY Glass Reskin Layer (UI-12A)
 * Restyles ONLY surfaces, backgrounds, borders, inputs, scrollbars, and responsive
 * container adaptation on the full original embedded applications.
 *
 * Strictly preserves:
 *  - Every original control, button, tab, menu, sidebar, editor, and workflow
 *  - Each application's signature accents & functional stage colors
 *    (Countdown green Dot-Matrix clock, Essay to Slides paper stage & orange,
 *     Digital Flashcards orange & study clarity, Knowledge Base green folders, etc.)
 */

const SHARED_GLASS_BASE = `
/* Shared FOUNDRY Glass tokens & scrollbars */
:root {
  --fg-surface-0: #111317;
  --fg-surface-1: #16181d;
  --fg-surface-2: rgba(255, 255, 255, 0.055);
  --fg-surface-3: rgba(255, 255, 255, 0.09);
  --fg-border: rgba(255, 255, 255, 0.12);
  --fg-border-strong: rgba(255, 255, 255, 0.22);
  --fg-text-1: #f4f5f7;
  --fg-text-2: #c6cbd3;
  --fg-text-3: #939aa8;
  --fg-accent: #5fa8d3;
  --fg-accent-soft: rgba(95, 168, 211, 0.16);
}
* {
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
}
::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 999px;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.34);
}
html, body {
  max-width: 100%;
  overflow-x: hidden;
}
`;

export const UI12A_RESKIN_CSS: Record<string, string> = {
  // ── 1. Countdown Timer — Preserves green Dot-Matrix circular clock (#87e55b / #75cf47) ──
  countdown: `${SHARED_GLASS_BASE}
html, body {
  background: transparent !important;
}
body {
  background: #0d100e !important;
  padding: 6px !important;
}
:root[data-timer-theme="matrix"] body {
  background: #0d100e !important;
}
:root[data-timer-theme="matrix"] .card {
  background: rgba(16, 20, 17, 0.94) !important;
  border: 1px solid rgba(135, 229, 91, 0.22) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 18px 40px rgba(0,0,0,0.45) !important;
}
:root[data-timer-theme="matrix"] .right {
  background-color: #0b0e0a !important;
  border-color: rgba(135, 229, 91, 0.28) !important;
}
:root[data-timer-theme="matrix"] .presets .preset {
  background: rgba(255, 255, 255, 0.06) !important;
  border-color: rgba(255, 255, 255, 0.13) !important;
}
:root[data-timer-theme="matrix"] .presets .preset.active {
  background: rgba(40, 64, 35, 0.9) !important;
  border-color: #5ea83f !important;
  color: #87e55b !important;
}
:root[data-timer-theme="matrix"] .stop {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.16) !important;
}
:root[data-timer-theme="classic"] .card {
  background: rgba(22, 24, 29, 0.94) !important;
  border: 1px solid var(--fg-border) !important;
  color: var(--fg-text-1) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 18px 40px rgba(0,0,0,0.4) !important;
}
:root[data-timer-theme="classic"] .presets .preset {
  background: var(--fg-surface-2) !important;
  border-color: var(--fg-border) !important;
  color: var(--fg-text-1) !important;
}
:root[data-timer-theme="classic"] .presets .preset.active {
  background: var(--fg-accent-soft) !important;
  border-color: var(--fg-accent) !important;
  color: #fff !important;
}
:root[data-timer-theme="classic"] .label,
:root[data-timer-theme="classic"] .custom {
  color: var(--fg-text-2) !important;
}
:root[data-timer-theme="classic"] .time,
:root[data-timer-theme="classic"] .menu-trigger {
  color: var(--fg-text-1) !important;
}
:root[data-timer-theme="classic"] .custom input {
  background: rgba(0,0,0,0.32) !important;
  color: var(--fg-text-1) !important;
  border-color: var(--fg-border) !important;
}
:root[data-timer-theme="classic"] .stop {
  background: var(--fg-surface-2) !important;
  color: var(--fg-text-1) !important;
  border-color: var(--fg-border) !important;
}
.timer-menu {
  backdrop-filter: blur(18px) !important;
  -webkit-backdrop-filter: blur(18px) !important;
  border-radius: 14px !important;
  max-height: min(250px, calc(100vh - 56px)) !important;
  overflow-y: auto !important;
}
.card {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
}
`,

  // ── 2. UDL Lesson Planner — Keeps dark studio palette & #8980ff violet accent ──
  "udl-lesson-planner": `${SHARED_GLASS_BASE}
body {
  background: #111317 !important;
  color: var(--fg-text-1) !important;
  display: block !important;
  padding: 0 !important;
  min-height: 100vh !important;
}
.phone {
  width: 100% !important;
  max-width: none !important;
  min-height: 100vh !important;
  border-radius: 0 !important;
  background: #16181d !important;
  padding: 14px 18px 80px !important;
}
.status {
  display: none !important;
}
.header {
  border-bottom: 1px solid var(--fg-border) !important;
  padding: 4px 0 12px !important;
  flex-wrap: wrap !important;
}
select, input, textarea {
  background: rgba(255, 255, 255, 0.06) !important;
  border: 1px solid var(--fg-border) !important;
  color: var(--fg-text-1) !important;
}
select:focus, input:focus, textarea:focus {
  border-color: rgba(137, 128, 255, 0.7) !important;
  outline: none !important;
}
.card, .panel, .sheet, .lesson-card, .metric-card, .block {
  background: rgba(255, 255, 255, 0.045) !important;
  border-color: var(--fg-border) !important;
}
.nav, .bottom-nav, footer.tabs {
  background: rgba(17, 19, 23, 0.94) !important;
  border-top: 1px solid var(--fg-border) !important;
  backdrop-filter: blur(16px) !important;
}
@media (min-width: 680px) {
  .grid, .cards, .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px;
  }
}
`,

  // ── 3. Choice Board Studio — Glass surfaces, keeps violet #7653c5 accent ──
  "choice-board": `${SHARED_GLASS_BASE}
body {
  background: #121419 !important;
  color: var(--fg-text-1) !important;
}
header {
  background: rgba(22, 24, 29, 0.92) !important;
  border-bottom: 1px solid var(--fg-border) !important;
  backdrop-filter: blur(18px) !important;
  -webkit-backdrop-filter: blur(18px) !important;
}
h1, h2, h3, h4, strong, label {
  color: var(--fg-text-1) !important;
}
p, small, .muted, .sub {
  color: var(--fg-text-2) !important;
}
main, section, .wrap, .container {
  max-width: 100% !important;
}
.card, .panel, .box, .tile, .option, .board-item, .diff-box, .modal-card, .sheet {
  background: rgba(255, 255, 255, 0.05) !important;
  border: 1px solid var(--fg-border) !important;
  color: var(--fg-text-1) !important;
}
input, textarea, select {
  background: rgba(0, 0, 0, 0.28) !important;
  border: 1px solid var(--fg-border) !important;
  color: var(--fg-text-1) !important;
  border-radius: 9px !important;
}
button, a.link {
  background: rgba(255, 255, 255, 0.06) !important;
  border: 1px solid var(--fg-border) !important;
  color: var(--fg-text-1) !important;
  transition: background 140ms ease, border-color 140ms ease;
}
button:hover:not(:disabled), a.link:hover {
  background: rgba(255, 255, 255, 0.11) !important;
  border-color: var(--fg-border-strong) !important;
}
button.active, button.primary {
  background: #7653c5 !important;
  border-color: #8f6ee0 !important;
  color: #ffffff !important;
}
button.active:hover, button.primary:hover {
  background: #8462d4 !important;
}
table, th, td {
  border-color: var(--fg-border) !important;
  color: var(--fg-text-1) !important;
}
`,

  // ── 4. Essay to Slides — Dark Glass outer chrome, KEEPS paper slide stage & #f25a1a orange ──
  "essay-to-slides": `${SHARED_GLASS_BASE}
:root {
  --bg-app: #121419 !important;
  --bg-workspace: #15181e !important;
  --bg-surface: #1b1e25 !important;
  --bg-paper: #171a20 !important;
  --bg-rail: #14171c !important;
  --text-primary: #eef0f4 !important;
  --text-secondary: #c0c6d0 !important;
  --text-muted: #8b92a0 !important;
  --border-hairline: rgba(255, 255, 255, 0.11) !important;
  --border-strong: rgba(255, 255, 255, 0.20) !important;
}
body {
  background: var(--bg-app) !important;
  color: var(--text-primary) !important;
}
/* Top workspace switcher + Google controls */
#abModes {
  background: #13161b !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
  padding: 6px 12px !important;
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex-wrap: wrap !important;
}
#abModes button {
  background: rgba(255, 255, 255, 0.06) !important;
  border: 1px solid rgba(255, 255, 255, 0.13) !important;
  color: #eef0f4 !important;
  border-radius: 8px !important;
  padding: 5px 11px !important;
  font-size: 12px !important;
  cursor: pointer;
}
#abModes button:hover {
  background: rgba(255, 255, 255, 0.12) !important;
}
#abModes button[aria-pressed="true"] {
  background: var(--slide-orange) !important;
  border-color: var(--slide-orange) !important;
  color: #ffffff !important;
  font-weight: 600 !important;
}
#gwEssayBadge {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.14) !important;
  color: #c6cbd3 !important;
}
/* Chrome controls inside Slide Studio */
.doc-title-input {
  color: #eef0f4 !important;
}
.doc-title-input:focus {
  background: rgba(0, 0, 0, 0.35) !important;
}
.menu-item-btn {
  color: #c6cbd3 !important;
}
.menu-item-btn:hover, .menu-item-btn.is-open {
  background: rgba(255, 255, 255, 0.08) !important;
  color: #ffffff !important;
}
.menu-dropdown, .dropdown-menu, [role="menu"] {
  background: rgba(20, 23, 29, 0.97) !important;
  border: 1px solid rgba(255, 255, 255, 0.15) !important;
  backdrop-filter: blur(18px) !important;
  color: #eef0f4 !important;
}
.menu-dropdown-item {
  color: #e4e7ed !important;
}
.header-utility-btn {
  color: #c0c6d0 !important;
}
.header-utility-btn:hover {
  background: rgba(255, 255, 255, 0.09) !important;
  color: #ffffff !important;
}
.slideshow-launch-group {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.14) !important;
}
.slideshow-btn, .slideshow-caret-btn {
  color: #eef0f4 !important;
}
.slideshow-btn:hover {
  background: rgba(255, 255, 255, 0.12) !important;
}
.upgrade-pill-btn {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.15) !important;
  color: #eef0f4 !important;
}
.add-slide-mini-btn, .mini-step-btn {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.15) !important;
  color: #eef0f4 !important;
}
.mini-step-btn:hover:not(:disabled) {
  background: rgba(242, 90, 26, 0.2) !important;
  border-color: var(--slide-orange) !important;
}
.zoom-select {
  color: #c6cbd3 !important;
  background: rgba(0, 0, 0, 0.28) !important;
  border-color: rgba(255, 255, 255, 0.12) !important;
}
.ruler-strip-top {
  background: #14171c !important;
  border-bottom-color: rgba(255, 255, 255, 0.09) !important;
  color: #8b92a0 !important;
}
.speaker-notes-input {
  color: #eef0f4 !important;
}
.speaker-notes-input:focus {
  background: rgba(0, 0, 0, 0.35) !important;
}
.floating-record-card {
  background: rgba(22, 24, 30, 0.96) !important;
  border-color: rgba(255, 255, 255, 0.15) !important;
  color: #eef0f4 !important;
}
.callout-pill-bar {
  background: rgba(26, 29, 36, 0.95) !important;
  border-color: rgba(255, 255, 255, 0.14) !important;
  color: #eef0f4 !important;
}
/* SIGNATURE PAPER STAGE PRESERVED: keep pinned note card crisp warm-white with dark ink */
.pinned-note-card {
  background: #ffffff !important;
  color: #27272a !important;
}
.pinned-note-card .card-slide-heading {
  color: #3f3f46 !important;
}
.pinned-note-card .card-lead-copy,
.pinned-note-card .card-lead-copy strong {
  color: #18181b !important;
}
.pinned-note-card .bullet-title,
.pinned-note-card .bullet-desc {
  color: #27272a !important;
}
@media (max-width: 720px) {
  .topbar, .header, .toolbar, .menu-bar {
    flex-wrap: wrap !important;
    overflow-x: auto !important;
  }
}
`,

  // ── 5. Digital Flashcards Studio — Glass surfaces, keeps #f28c28 amber accent ──
  "digital-flashcards": `${SHARED_GLASS_BASE}
:root {
  --bg-backdrop: #121419 !important;
  --card-surface: #181b21 !important;
  --card-elevated: #20242c !important;
  --profile-card-bg: rgba(242, 140, 40, 0.12) !important;
  --text-primary: #f2f4f7 !important;
  --text-secondary: #c4cad3 !important;
  --text-muted: #8e95a3 !important;
  --strip-track-bg: rgba(255, 255, 255, 0.08) !important;
  --thumb-inactive-bg: rgba(255, 255, 255, 0.16) !important;
  --thumb-active-bg: #2a2f39 !important;
  --border-subtle: rgba(255, 255, 255, 0.11) !important;
  --border-strong: rgba(255, 255, 255, 0.2) !important;
}
body {
  background: #121419 !important;
  color: var(--text-primary) !important;
}
.studio-card, .slide-block, .secondary-card {
  background: rgba(255, 255, 255, 0.05) !important;
  border: 1px solid rgba(255, 255, 255, 0.12) !important;
  color: #f2f4f7 !important;
}
#studio h1, #studio h2, #studio h3, #studio p, #studio label, #studio strong, .studio-card * {
  color: inherit;
}
#studio small, .studio-card small {
  color: #9ba3b2 !important;
}
#studio input:not([type=radio]), #studio textarea, #deckSelect, .notes-textarea, input, textarea, select {
  background: rgba(0, 0, 0, 0.34) !important;
  border: 1px solid rgba(255, 255, 255, 0.16) !important;
  color: #f2f4f7 !important;
}
#studio input::placeholder, #studio textarea::placeholder {
  color: #8b93a2 !important;
}
#studio .option {
  background: rgba(255, 255, 255, 0.06) !important;
  border: 1px solid rgba(255, 255, 255, 0.1) !important;
  color: #eef0f4 !important;
}
#status {
  color: #fdb366 !important;
}
#gwFlashBadge {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.14) !important;
  color: #c6cbd3 !important;
}
.circle-back-btn, .step-btn {
  background: rgba(255, 255, 255, 0.08) !important;
  border: 1px solid rgba(255, 255, 255, 0.14) !important;
  color: #eef0f4 !important;
}
button.is-active, .pill-action-btn.primary {
  background: #f28c28 !important;
  color: #16120c !important;
  border-color: #f28c28 !important;
  font-weight: 600 !important;
}
.pill-action-btn {
  background: rgba(255, 255, 255, 0.07) !important;
  border: 1px solid rgba(255, 255, 255, 0.15) !important;
  color: #f2f4f7 !important;
}
.pill-action-btn:hover {
  background: rgba(255, 255, 255, 0.14) !important;
}
.studio-shell, .studio-card, .app-shell, main, header, nav {
  max-width: 100% !important;
}
.view-nav, .tab-bar, nav {
  flex-wrap: wrap !important;
}
`,

  // ── 6. Finals Study Guide — Glass frame & chrome, keeps #f28c28 editorial accents ──
  "finals-study-guide": `${SHARED_GLASS_BASE}
:root {
  --bg-backdrop: #121419 !important;
  --card-surface: #181b21 !important;
  --card-warm-tint: #1f222a !important;
  --profile-card-bg: rgba(242, 140, 40, 0.12) !important;
  --text-primary: #f1f3f6 !important;
  --text-secondary: #c5cbd4 !important;
  --text-muted: #8f96a4 !important;
  --strip-track-bg: rgba(255, 255, 255, 0.08) !important;
  --thumb-inactive-bg: rgba(255, 255, 255, 0.16) !important;
  --thumb-active-bg: #2a2f3a !important;
  --border-subtle: rgba(255, 255, 255, 0.11) !important;
}
body {
  background: #121419 !important;
  color: var(--text-primary) !important;
}
input, textarea, select {
  background: rgba(0, 0, 0, 0.28) !important;
  border: 1px solid rgba(255, 255, 255, 0.14) !important;
  color: #f1f3f6 !important;
}
.app-container, .spread, .reader-shell, .layout {
  max-width: 100% !important;
}
@media (max-width: 780px) {
  .spread, .book-spread, .reader-grid, .two-col {
    grid-template-columns: 1fr !important;
    flex-direction: column !important;
  }
}
`,

  // ── 7. Student Command Center — Restyled from Notion light -> sleek dark Glass workspace ──
  "student-command-center": `${SHARED_GLASS_BASE}
body {
  background-color: #13151a !important;
  color: #eef0f4 !important;
}
/* Override Tailwind CDN white, light gradients & notion light surfaces */
[class*="bg-gradient-"] {
  background-image: none !important;
  background-color: rgba(28, 32, 41, 0.94) !important;
}
[class*="bg-white"],
[class*="bg-\\[\\#FFFFFF\\]"],
[class*="bg-\\[\\#FBFBFA\\]"],
[class*="bg-\\[\\#F7F6F3\\]"],
[class*="bg-notion-bg"],
[class*="bg-notion-sidebar"],
[class*="bg-stone-50"],
[class*="bg-gray-50"] {
  background-color: rgba(24, 27, 34, 0.92) !important;
}
[class*="bg-notion-grayBg"],
[class*="bg-notion-hover"],
[class*="bg-gray-100"],
[class*="bg-stone-100"],
[class*="bg-\\[\\#F1F1EF\\]"] {
  background-color: rgba(255, 255, 255, 0.075) !important;
}
[class*="bg-notion-blueBg"] {
  background-color: rgba(35, 131, 226, 0.2) !important;
}
[class*="bg-notion-greenBg"] {
  background-color: rgba(15, 123, 108, 0.22) !important;
}
[class*="bg-notion-yellowBg"] {
  background-color: rgba(223, 171, 1, 0.18) !important;
}
[class*="bg-notion-purpleBg"] {
  background-color: rgba(105, 64, 165, 0.22) !important;
}
[class*="bg-blue-50"] {
  background-color: rgba(59, 130, 246, 0.18) !important;
}
[class*="bg-emerald-50"] {
  background-color: rgba(16, 185, 129, 0.18) !important;
}
[class*="bg-amber-50"] {
  background-color: rgba(245, 158, 11, 0.18) !important;
}
[class*="bg-purple-50"] {
  background-color: rgba(168, 85, 247, 0.18) !important;
}
[class*="text-notion-text"],
[class*="text-\\[\\#37352F\\]"],
[class*="text-gray-900"],
[class*="text-gray-800"],
[class*="text-stone-900"],
[class*="text-stone-800"],
[class*="text-black"] {
  color: #f1f3f6 !important;
}
[class*="text-notion-muted"],
[class*="text-gray-700"],
[class*="text-gray-600"],
[class*="text-gray-500"],
[class*="text-stone-700"],
[class*="text-stone-600"],
[class*="text-stone-500"] {
  color: #b9c0cc !important;
}
[class*="text-notion-blue"] {
  color: #7cc0ff !important;
}
[class*="text-notion-green"] {
  color: #5eead4 !important;
}
[class*="text-notion-purple"] {
  color: #c4b5fd !important;
}
[class*="text-notion-yellow"] {
  color: #fcd34d !important;
}
[class*="text-blue-700"] {
  color: #93c5fd !important;
}
[class*="text-emerald-700"] {
  color: #6ee7b7 !important;
}
[class*="text-amber-800"] {
  color: #fcd34d !important;
}
[class*="text-purple-700"] {
  color: #d8b4fe !important;
}
[class*="border-notion-border"],
[class*="border-gray-200"],
[class*="border-stone-200"] {
  border-color: rgba(255, 255, 255, 0.13) !important;
}
.notion-shadow {
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 0 0 1px rgba(255,255,255,0.1) !important;
}
.notion-modal-shadow {
  background: rgba(20, 22, 28, 0.97) !important;
  backdrop-filter: blur(20px) !important;
  box-shadow: 0 20px 44px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.14) !important;
}
input, textarea, select {
  background: rgba(0, 0, 0, 0.34) !important;
  border-color: rgba(255, 255, 255, 0.16) !important;
  color: #f1f3f6 !important;
}
header, aside, nav {
  backdrop-filter: blur(14px) !important;
}
`,

  // ── 8. Knowledge Base — Glass sidebar + document stage, keeping green folder widgets ──
  "knowledge-base": `${SHARED_GLASS_BASE}
body {
  background: #121419 !important;
  color: var(--fg-text-1) !important;
  padding: 12px !important;
  gap: 12px !important;
  height: 100% !important;
  min-height: 100vh !important;
  overflow: auto !important;
}
.panel, .content {
  background: rgba(22, 24, 29, 0.94) !important;
  border: 1px solid var(--fg-border) !important;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 12px 30px rgba(0,0,0,0.3) !important;
  color: var(--fg-text-1) !important;
}
header, .search, .crumb {
  border-bottom: 1px solid var(--fg-border) !important;
  background: rgba(255, 255, 255, 0.025) !important;
  color: var(--fg-text-1) !important;
}
.crumb .caret {
  color: var(--fg-text-3) !important;
}
.search-box {
  color: var(--fg-text-3) !important;
}
.search-box input {
  background: transparent !important;
  border: 0 !important;
  color: var(--fg-text-1) !important;
}
.seg {
  background: rgba(0, 0, 0, 0.34) !important;
  border: 1px solid var(--fg-border) !important;
}
.seg button {
  background: transparent !important;
  color: var(--fg-text-2) !important;
  border: 0 !important;
}
.seg button.active {
  background: rgba(249, 115, 22, 0.2) !important;
  color: #fdba74 !important;
  box-shadow: inset 0 0 0 1px rgba(249, 115, 22, 0.45) !important;
}
.row {
  color: var(--fg-text-1) !important;
}
.row:hover {
  background: rgba(255, 255, 255, 0.07) !important;
}
.row.selected {
  background: rgba(255, 255, 255, 0.12) !important;
}
.row svg {
  color: #9ca3af !important;
}
.badge {
  background: rgba(255, 255, 255, 0.1) !important;
  color: var(--fg-text-2) !important;
}
.children {
  border-left-color: rgba(255, 255, 255, 0.12) !important;
}
.icon-btn:hover {
  background: rgba(255, 255, 255, 0.1) !important;
}
.back-btn {
  background: rgba(255, 255, 255, 0.08) !important;
  color: var(--fg-text-1) !important;
  border: 1px solid var(--fg-border) !important;
}
.back-btn:hover {
  background: rgba(255, 255, 255, 0.14) !important;
}
.section-title {
  color: var(--fg-text-1) !important;
}
table, th, td {
  border-color: rgba(255, 255, 255, 0.09) !important;
}
th {
  color: var(--fg-text-3) !important;
}
td {
  color: var(--fg-text-1) !important;
}
td .sub, td small, .files small, .files .sub {
  color: var(--fg-text-2) !important;
}
tr:hover td {
  background: rgba(255, 255, 255, 0.045) !important;
}
.file-name svg {
  color: #9ca3af !important;
}
.avatar {
  background: rgba(255, 255, 255, 0.14) !important;
  color: #f4f5f7 !important;
}
@media (max-width: 720px) {
  body {
    flex-direction: column !important;
  }
  .panel {
    width: 100% !important;
  }
}
`,
};
