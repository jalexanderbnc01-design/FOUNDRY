/**
 * KnowledgeBaseWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Knowledge Base application (32 KB, 16 static buttons:
 * Folders / Tags / Module tabs, embedded Class Assignment Module workspace-src,
 * live same-origin `/api/knowledge/documents` fetching, mini timer & quick controls).
 */
import React from "react";
import knowledgeBaseHtml from "../../embedded/originals/knowledge-base.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface KnowledgeBaseWorkspaceProps {
  courseId?: string;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

export const KnowledgeBaseWorkspace: React.FC<KnowledgeBaseWorkspaceProps> = ({
  courseId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  return (
    <OriginalEmbeddedAppHost
      appId="knowledge-base"
      html={knowledgeBaseHtml}
      title="Knowledge Base"
      courseId={courseId}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
