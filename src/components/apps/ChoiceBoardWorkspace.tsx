/**
 * ChoiceBoardWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Choice Board Studio (108 KB, 43 static buttons:
 * Home, Teacher, Student preview, Google Form Survey creation & responses,
 * Import Options from Google Sheet/Doc, 6 draft option generator, diff/fix
 * controls, Export JSON/HTML/Google Sheets).
 */
import React from "react";
import choiceBoardHtml from "../../embedded/originals/choice-board.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface ChoiceBoardWorkspaceProps {
  courseId?: string;
  artifactId?: string;
  surveySummary?: Record<string, unknown> | null;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

export const ChoiceBoardWorkspace: React.FC<ChoiceBoardWorkspaceProps> = ({
  courseId,
  artifactId,
  surveySummary = null,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="choice-board"
      html={choiceBoardHtml}
      title="Choice Board Studio"
      courseId={courseId}
      artifactId={artifactId}
      connectedPayload={surveySummary}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
