/**
 * Single source of truth for deck export colours, per theme (hex without '#').
 * Dependency-free so both the browser export path (ExportServices) and FOUNDRY's
 * server-side PPTX route can import it without pulling in DOM or engine code.
 */
export type ExportDeckTheme = 'Dark Graphite' | 'Architectural Slate' | 'Amber Contrast' | 'Editorial Light';

export interface ExportPalette {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
}

/** Mirrors the engine's on-screen SLIDE_THEMES. */
export const EXPORT_PALETTES: Record<ExportDeckTheme, ExportPalette> = {
  'Dark Graphite': { bg: '121214', surface: '18181B', text: 'F4F4F5', muted: 'A1A1AA', accent: 'F59E0B', border: '27272A' },
  'Architectural Slate': { bg: '0F172A', surface: '1E293B', text: 'F1F5F9', muted: '94A3B8', accent: '38BDF8', border: '334155' },
  'Amber Contrast': { bg: '18181B', surface: '27272A', text: 'FFFBEB', muted: 'D6D3D1', accent: 'FBBF24', border: '3F3F46' },
  'Editorial Light': { bg: 'F8FAFC', surface: 'FFFFFF', text: '0F172A', muted: '475569', accent: 'D97706', border: 'CBD5E1' },
};

/** Resolve a stored theme name to a palette; unknown or missing values fall back to Dark Graphite. */
export function paletteForTheme(theme: string | null | undefined): ExportPalette {
  const key = (Object.keys(EXPORT_PALETTES) as ExportDeckTheme[]).find((k) => k === theme);
  return EXPORT_PALETTES[key ?? 'Dark Graphite'];
}
