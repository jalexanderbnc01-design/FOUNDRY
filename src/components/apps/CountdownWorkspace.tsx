/**
 * CountdownWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original 175 KB Countdown Timer application verbatim,
 * defaulting to the signature green Dot-Matrix circular countdown clock
 * (`data-timer-theme="matrix"`) when no theme preference has been saved yet,
 * while preserving the Classic/Matrix theme toggle, hamburger menu, villagers
 * canvas overlay, sound toggle, custom duration, presets, Google Deadlines &
 * Sync drawer, and embedded base64 Sprint Planner.
 */
import React from "react";
import countdownHtml from "../../embedded/originals/countdown.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface CountdownWorkspaceProps {
  courseId?: string;
  title?: string;
  appState?: Record<string, any>;
  onUpdateAppState?: (next: Record<string, any>) => void;
  compactControls?: boolean;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

// Default to the green Dot-Matrix circular countdown clock when no theme is saved yet
const COUNTDOWN_DEFAULT_MATRIX_SCRIPT = `
(function () {
  try {
    if (!localStorage.getItem('slate-countdown-theme')) {
      localStorage.setItem('slate-countdown-theme', 'matrix');
    }
    if (typeof window.setTimerTheme === 'function') {
      var saved = localStorage.getItem('slate-countdown-theme') || 'matrix';
      window.setTimerTheme(saved);
    }
  } catch (e) {}
})();
`;

const COUNTDOWN_PRE_THEME_HEAD = `
<script>
try {
  if (!localStorage.getItem('slate-countdown-theme')) {
    localStorage.setItem('slate-countdown-theme', 'matrix');
  }
} catch (e) {}
</script>
`;

export const CountdownWorkspace: React.FC<CountdownWorkspaceProps> = ({
  courseId,
  title = "Countdown Timer",
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="countdown"
      html={countdownHtml}
      title={title}
      courseId={courseId}
      extraHeadHtml={COUNTDOWN_PRE_THEME_HEAD}
      extraBodyScript={COUNTDOWN_DEFAULT_MATRIX_SCRIPT}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
