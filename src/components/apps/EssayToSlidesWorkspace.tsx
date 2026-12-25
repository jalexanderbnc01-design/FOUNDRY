/**
 * EssayToSlidesWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Presentation Studio (133 KB, 64 static buttons:
 * Essay, Argument Builder, Slide Studio, full 10-item menu bar, Import Google Doc,
 * Export to Google Slides, Generate outline, Present mode, HTML/JSON export,
 * Undo, New, Add slide), preserving the signature paper slide stage & #f25a1a accent.
 */
import React from "react";
import essayToSlidesHtml from "../../embedded/originals/essay-to-slides.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface EssayToSlidesWorkspaceProps {
  courseId?: string;
  artifactId?: string;
  onRequestExpandSize?: (width: number, height: number) => void;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

export const EssayToSlidesWorkspace: React.FC<EssayToSlidesWorkspaceProps> = ({
  courseId,
  artifactId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="essay-to-slides"
      html={essayToSlidesHtml}
      title="Essay to Slides — Presentation Studio"
      courseId={courseId}
      artifactId={artifactId}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
