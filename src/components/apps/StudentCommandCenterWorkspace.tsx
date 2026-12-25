/**
 * StudentCommandCenterWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Student Command Center (184 KB, 24 static buttons:
 * Sync All Google, Attach Drive File, Export Progress to Sheets, Calendar Agenda,
 * Google Tasks, Classroom read-only, Academic Gmail read-only, quick + Calendar /
 * + Task actions, full Notion Build Guide & Live Preview).
 */
import React from "react";
import commandCenterHtml from "../../embedded/originals/student-command-center.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface StudentCommandCenterWorkspaceProps {
  courseId?: string;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

export const StudentCommandCenterWorkspace: React.FC<StudentCommandCenterWorkspaceProps> = ({
  courseId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="student-command-center"
      html={commandCenterHtml}
      title="Student Command Center"
      courseId={courseId}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
