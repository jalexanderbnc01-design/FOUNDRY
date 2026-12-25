/**
 * Foundry Design System Color Palette & Layering Constants
 */

export const THEME = {
  // Foundry Core Palette
  mainBar: "#17191C",
  menuPanel: "#222427",
  menuHover: "#292C30",
  selected: "#BCE5F8",
  borderMain: "#35383C",
  mainText: "#E8EAED",
  secondaryText: "#9CA3AF",
  success: "#39E58C",
  warmHighlight: "#C4934B",
  destructive: "#A55445",

  // Base shell
  canvas: "#0B0D0F",
  panels: "#222427",
  raisedPanels: "#292C30",
  borders: "#35383C",
  primaryText: "#E8EAED",

  // Board canvas paper
  paperCanvas: "#0B0D0F",
  gridDotDark: "#292C30",
  gridDotLight: "#C7AE82",

  // Accents
  primaryAccent: "#BCE5F8",
  secondaryAccent: "#8B929C",
  warmAccent: "#C4934B",
  secondaryWarm: "#C7AE82",
  highlight: "#BCE5F8",
  coolUtility: "#557C7B",
  error: "#A55445",

  // EDU-10C: Semantic status colors (shared across all surfaces)
  statusReady: "#39E58C",       // green — ready, operational
  statusLoading: "#BCE5F8",     // cyan — loading, working
  statusAiProcessing: "#C4934B", // warm — AI is thinking
  statusApproval: "#E5C84B",    // amber — approval required
  statusCompleted: "#39E58C",   // green — completed successfully
  statusError: "#A55445",       // red — error state
  statusUnavailable: "#8B929C", // gray — service unavailable
  statusDisconnected: "#557C7B", // teal-gray — disconnected
} as const;

// EDU-10C: Shared typography scale (minimum readable sizes per surface)
export const FOUNDRY_TYPE = {
  // Interface labels — minimum 11px for secondary, 12px for primary
  labelXs: "10px",    // metadata only (timestamps, counts)
  labelSm: "11px",    // secondary labels (badges, helper text)
  labelBase: "12px",  // primary interface text
  labelMd: "13px",    // section headers, card titles
  labelLg: "14px",    // panel headers, prominent labels
  // Mono / data
  monoBase: "12px",
  monoLg: "14px",
} as const;

// EDU-10C: Shared spacing scale
export const FOUNDRY_SPACE = {
  xs: "2px",
  sm: "4px",
  md: "8px",
  lg: "12px",
  xl: "16px",
  xxl: "24px",
} as const;

// EDU-10C: Shared border radius scale
export const FOUNDRY_RADIUS = {
  sm: "8px",
  md: "10px",
  lg: "14px",
  xl: "18px",
} as const;

// UI-STD-001 Phase 9: shared visual tokens for controls and floating surfaces.
// Canvas paper keeps its existing darker value; these tokens standardize the
// interface chrome without changing board geometry or interaction behavior.
export const FOUNDRY_UI = {
  background: "var(--su-bg-nav, #16181D)",
  panel: "var(--su-bg-panel, #1C1F24)",
  elevated: "var(--su-bg-surface, #24272D)",
  border: "var(--su-border, rgba(255,255,255,0.10))",
  primaryText: "var(--su-text-primary, #F1F3F6)",
  secondaryText: "var(--su-text-secondary, #B0B7C2)",
  accent: "var(--su-accent, #BCE5F8)",
  iconSize: 16,
  controlHeight: "32px",
  panelRadius: "14px",
  controlRadius: "8px",
  spacing: {
    xs: "4px",
    sm: "8px",
    md: "12px",
    lg: "16px",
    xl: "24px",
  },
  transition: "150ms",
} as const;

// EDU-10C: Status badge variants — maps state names to display properties
export type StatusState =
  | "ready" | "loading" | "ai-processing" | "approval-required"
  | "completed" | "error" | "unavailable" | "disconnected";

export const STATUS_DISPLAY: Record<StatusState, { color: string; bg: string; label: string }> = {
  "ready":             { color: "#39E58C", bg: "rgba(57,229,140,0.12)",   label: "Ready" },
  "loading":           { color: "#BCE5F8", bg: "rgba(188,229,248,0.12)",  label: "Loading" },
  "ai-processing":     { color: "#C4934B", bg: "rgba(196,147,75,0.15)",   label: "AI processing" },
  "approval-required": { color: "#E5C84B", bg: "rgba(229,200,75,0.15)",   label: "Approval required" },
  "completed":         { color: "#39E58C", bg: "rgba(57,229,140,0.10)",   label: "Completed" },
  "error":             { color: "#A55445", bg: "rgba(165,84,69,0.15)",    label: "Error" },
  "unavailable":       { color: "#8B929C", bg: "rgba(139,146,156,0.12)", label: "Unavailable" },
  "disconnected":      { color: "#557C7B", bg: "rgba(85,124,123,0.12)",  label: "Disconnected" },
} as const;

/**
 * Architectural Z-Index Layers (Phase 2.2 & 3.6)
 */
export const FOUNDRY_Z_LAYERS = {
  canvas: 0,
  canvasTools: 40,
  floatingWorkspaceMin: 100,
  floatingWorkspaceMax: 169,
  navigationChrome: 180,
  // UI-STD-001 Phase 6: contextual toolbars & dropdown menus — above chrome,
  // below dialogs (layer table: contextual controls < dialogs < notifications).
  contextualTools: 190,
  // UI-06: portaled left canvas tool flyouts — above adjacent navigation rails and
  // floating workspace panels, below top-level modal dialogs and notifications.
  toolbarFlyout: 195,
  dialog: 200,
  notification: 250,
} as const;

export const EARTH_STICKY_COLORS = [
  { color: "#E5D28E", label: "Sand", name: "sand" },
  { color: "#A7C5C2", label: "Mist", name: "mist" },
  { color: "#B2C9A5", label: "Sage", name: "sage" },
  { color: "#D3A08D", label: "Clay Rose", name: "clayRose" },
  { color: "#C3A47C", label: "Kraft", name: "kraft" },
] as const;

export const EARTH_BRUSH_COLORS = [
  "#F5F5F5",
  "#8B929C",
  "#BCE5F8",
  "#39E58C",
  "#C4934B",
  "#A55445",
  "#557C7B",
  "#0B0D0F",
] as const;

export const EARTH_VECTOR_COLORS = [
  "#F5F5F5",
  "#BCE5F8",
  "#39E58C",
  "#C4934B",
  "#A55445",
  "#557C7B",
  "#8B929C",
  "#0B0D0F",
] as const;
