import React, { useState } from "react";
import { Play, PanelRightClose, PanelRightOpen } from "lucide-react";
import { FloatingPanelFrame, useFloatingWindow } from "./FloatingPanelFrame";
import { YouTubeLearningStudioWorkspace } from "./youtube/YouTubeLearningStudioWorkspace";

export const YOUTUBE_STUDIO_WINDOW_ID = "youtube-learning-studio";

export function YouTubeLearningStudio() {
  const winState = useFloatingWindow({
    windowId: YOUTUBE_STUDIO_WINDOW_ID,
    appId: "youtube-learning-studio",
    title: "YouTube Learning Studio",
    defaultPosition: () => ({
      x: Math.max(24, Math.min(window.innerWidth - 880 - 24, Math.round(window.innerWidth * 0.32))),
      y: 66,
    }),
    defaultSize: () => ({ width: 880, height: 610 }),
    zOffset: 3,
  });

  const [compactMode, setCompactMode] = useState(false);
  const [headerMeta, setHeaderMeta] = useState<{
    activeCourseId: string;
    completedCount: number;
    totalCount: number;
  }>({ activeCourseId: "", completedCount: 0, totalCount: 0 });

  if (!winState || !winState.visible) {
    return null;
  }

  const isMinimized = winState.state === "minimized";

  return (
    <FloatingPanelFrame
      windowId={YOUTUBE_STUDIO_WINDOW_ID}
      winState={winState}
      title="YouTube Learning Studio"
      icon={
        <div className="w-6 h-6 rounded-md bg-[var(--su-error-soft)] border border-[var(--su-error)]/30 flex items-center justify-center text-[var(--su-error)] shrink-0">
          <Play size={12} className="fill-current ml-0.5" />
        </div>
      }
      titleExtra={
        <>
          {headerMeta.activeCourseId && (
            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/30 shrink-0">
              {headerMeta.activeCourseId}
            </span>
          )}
          {headerMeta.totalCount > 0 && (
            <span className="text-[11px] text-[var(--su-text-muted)] tabular-nums shrink-0">
              {headerMeta.completedCount}/{headerMeta.totalCount} done
            </span>
          )}
        </>
      }
      actions={
        <button
          type="button"
          onClick={() => setCompactMode((v) => !v)}
          className={`h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
            compactMode
              ? "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/30"
              : "text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]"
          }`}
          title={compactMode ? "Show Playlist & Generator Sidebar" : "Compact Player Mode"}
          aria-label="Toggle compact player mode"
        >
          {compactMode ? <PanelRightOpen size={13} /> : <PanelRightClose size={13} />}
          <span className="hidden sm:inline">{compactMode ? "Expand Sidebar" : "Compact"}</span>
        </button>
      }
      variant="large"
      minWidth={460}
      minHeight={380}
      maxWidth={compactMode ? 540 : undefined}
      expandedMaxWidth={100000}
    >
      {!isMinimized && (
        <YouTubeLearningStudioWorkspace
          visible={winState.visible}
          minimized={isMinimized}
          compactMode={compactMode}
          onCompactModeChange={setCompactMode}
          onHeaderMetaChange={setHeaderMeta}
        />
      )}
    </FloatingPanelFrame>
  );
}
