/**
 * FinalsStudyGuideOriginalWorkspace (UI-12A — Full Restoration)
 * Hosts the complete original Finals Study Guide embedded UI (92 KB, 20 static buttons,
 * all 6 views: home, board, collections, saved, profile, logout, editorial spread reader,
 * thumbnail strip, Google Drive/Classroom/Docs/Forms integration) wired non-destructively
 * to real backend SQLite study guides via `/api/academic/study-guides`.
 */
import React, { useMemo } from "react";
import finalsHtml from "../../embedded/originals/finals-study-guide.html?raw";
import { OriginalEmbeddedAppHost } from "./OriginalEmbeddedAppHost";

export interface FinalsStudyGuideOriginalWorkspaceProps {
  courseId?: string;
  artifactId?: string;
  pointerEventsEnabled?: boolean;
  enableGlassReskin?: boolean;
}

function buildFinalsHydrationScript(courseId: string): string {
  const safeCourse = JSON.stringify(courseId || "CS-304");
  return `
(function () {
  var COURSE_ID = ${safeCourse};
  async function loadBackendGuides() {
    try {
      var res = await fetch('/api/academic/study-guides?courseId=' + encodeURIComponent(COURSE_ID));
      if (!res.ok) return;
      var payload = await res.json();
      var list = Array.isArray(payload.studyGuides)
        ? payload.studyGuides
        : (Array.isArray(payload.guides) ? payload.guides : []);
      window.__foundryBackendStudyGuides = list;
      window.dispatchEvent(new CustomEvent('foundry:study-guides-loaded', { detail: { courseId: COURSE_ID, guides: list } }));
    } catch (err) {
      // Non-fatal offline fallback
    }
  }
  setTimeout(loadBackendGuides, 160);
})();
`;
}

export const FinalsStudyGuideOriginalWorkspace: React.FC<FinalsStudyGuideOriginalWorkspaceProps> = ({
  courseId = "CS-304",
  artifactId,
  pointerEventsEnabled = true,
  enableGlassReskin = true,
}) => {
  const hydrationScript = useMemo(() => buildFinalsHydrationScript(courseId), [courseId]);

  return (
    <OriginalEmbeddedAppHost
      appId="finals-study-guide"
      html={finalsHtml}
      title="Finals Study Guide"
      courseId={courseId}
      artifactId={artifactId}
      extraBodyScript={hydrationScript}
      pointerEventsEnabled={pointerEventsEnabled}
      enableGlassReskin={enableGlassReskin}
    />
  );
};
