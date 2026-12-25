/**
 * UdlLessonPlannerWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Universal Design Studio (62 KB, 41 static buttons,
 * all 6 pages: home, overview, timeline, analysis, builder, preview, template fill,
 * save & review, PDF print, JSON export, calendar navigation).
 */
import React from "react";
import udlHtml from "../../embedded/originals/udl-lesson-planner.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface UdlLessonPlannerWorkspaceProps {
  courseId?: string;
  artifactId?: string;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

export const UdlLessonPlannerWorkspace: React.FC<UdlLessonPlannerWorkspaceProps> = ({
  courseId,
  artifactId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="udl-lesson-planner"
      html={udlHtml}
      title="UDL Lesson Planner"
      courseId={courseId}
      artifactId={artifactId}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
