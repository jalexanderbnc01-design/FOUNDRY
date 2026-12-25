/**
 * Unified FOUNDRY Glass Floating Host (UI-12)
 * Mounts all canonical educational & utility application windows inside
 * FloatingPanelFrame so App Library launches, pop-outs from Canvas Cards,
 * and command palette launches share the exact same React workspaces.
 */
import React, { useEffect, useState } from "react";
import {
  BookOpen,
  CalendarClock,
  ClipboardList,
  Layers,
  LayoutGrid,
  ListChecks,
  Presentation,
  Sparkles,
  Timer,
  GraduationCap,
} from "lucide-react";
import { FloatingPanelFrame, useFloatingWindow } from "../FloatingPanelFrame";
import {
  CANONICAL_APP_WINDOW_CONFIGS,
  CanonicalAppWindowConfig,
  CanonicalFloatingAppId,
  canonicalAppsCoordinator,
} from "../../services/apps/CanonicalAppsCoordinator";
import { windowManager } from "../../services/WindowManager";
import { sharedContextManager } from "../../services/SharedContextManager";
import { CountdownWorkspace } from "./CountdownWorkspace";
import { SessionTimerWorkspace } from "./SessionTimerWorkspace";
import { StudentCommandCenterWorkspace } from "./StudentCommandCenterWorkspace";
import { KnowledgeBaseWorkspace } from "./KnowledgeBaseWorkspace";
import { UdlLessonPlannerWorkspace } from "./UdlLessonPlannerWorkspace";
import { ChoiceBoardWorkspace } from "./ChoiceBoardWorkspace";
import { EssayToSlidesWorkspace } from "./EssayToSlidesWorkspace";
import { DigitalFlashcardsOriginalWorkspace } from "./DigitalFlashcardsOriginalWorkspace";
import { FinalsStudyGuideOriginalWorkspace } from "./FinalsStudyGuideOriginalWorkspace";
import { SurveyEngineWorkspace } from "./SurveyEngineWorkspace";

const FLOATING_STATE_PREFIX = "foundry_floating_app_state_";

function appIconFor(appId: CanonicalFloatingAppId) {
  switch (appId) {
    case "countdown":
      return <CalendarClock size={14} className="text-[var(--su-warning)]" />;
    case "session-timer":
      return <Timer size={14} className="text-[var(--su-accent)]" />;
    case "student-command-center":
      return <ListChecks size={14} className="text-[var(--su-success)]" />;
    case "knowledge-base":
      return <BookOpen size={14} className="text-[var(--su-warning)]" />;
    case "udl-lesson-planner":
      return <Sparkles size={14} className="text-[var(--su-accent)]" />;
    case "choice-board":
      return <LayoutGrid size={14} className="text-pink-400" />;
    case "essay-to-slides":
      return <Presentation size={14} className="text-cyan-400" />;
    case "digital-flashcards":
      return <Layers size={14} className="text-[var(--su-accent)]" />;
    case "finals-study-guide":
      return <GraduationCap size={14} className="text-violet-400" />;
    case "survey-engine":
      return <ClipboardList size={14} className="text-[var(--su-accent)]" />;
  }
}

function defaultOffsetFor(index: number): { x: number; y: number } {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  return {
    x: Math.max(88, Math.min(vw - 440, 140 + (index % 5) * 34)),
    y: Math.max(64, Math.min(vh - 340, 68 + (index % 4) * 28)),
  };
}

interface FloatingCanonicalAppWindowProps {
  cfg: CanonicalAppWindowConfig;
  index: number;
  courseId: string;
}

const FloatingCanonicalAppWindow: React.FC<FloatingCanonicalAppWindowProps> = ({
  cfg,
  index,
  courseId,
}) => {
  const winState = useFloatingWindow({
    windowId: cfg.windowId,
    appId: cfg.appId,
    title: cfg.title,
    defaultPosition: () => defaultOffsetFor(index),
    defaultSize: () => ({ ...cfg.defaultSize }),
    zOffset: 4 + (index % 3),
  });

  const [launchCtx, setLaunchCtx] = useState(() => canonicalAppsCoordinator.getLaunchContext(cfg.appId));
  const [persistedState, setPersistedState] = useState<Record<string, any>>(() => {
    try {
      const raw = localStorage.getItem(`${FLOATING_STATE_PREFIX}${cfg.appId}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    return canonicalAppsCoordinator.subscribe(() => {
      setLaunchCtx(canonicalAppsCoordinator.getLaunchContext(cfg.appId));
    });
  }, [cfg.appId]);

  const handleUpdateAppState = (next: Record<string, any>) => {
    setPersistedState(next);
    try {
      localStorage.setItem(`${FLOATING_STATE_PREFIX}${cfg.appId}`, JSON.stringify(next));
    } catch {}
  };

  if (!winState || !winState.visible) return null;
  const isMinimized = winState.state === "minimized";
  const effectiveCourseId = launchCtx.courseId || courseId;

  const renderWorkspace = () => {
    switch (cfg.appId) {
      case "countdown":
        return (
          <CountdownWorkspace
            courseId={effectiveCourseId}
            title={cfg.title}
            appState={persistedState}
            onUpdateAppState={handleUpdateAppState}
            pointerEventsEnabled
          />
        );
      case "session-timer":
        return (
          <SessionTimerWorkspace
            courseId={effectiveCourseId}
            appState={persistedState}
            onUpdateAppState={handleUpdateAppState}
          />
        );
      case "student-command-center":
        return <StudentCommandCenterWorkspace courseId={effectiveCourseId} pointerEventsEnabled />;
      case "knowledge-base":
        return <KnowledgeBaseWorkspace courseId={effectiveCourseId} pointerEventsEnabled />;
      case "udl-lesson-planner":
        return (
          <UdlLessonPlannerWorkspace
            courseId={effectiveCourseId}
            artifactId={launchCtx.artifactId}
            pointerEventsEnabled
          />
        );
      case "choice-board":
        return (
          <ChoiceBoardWorkspace
            courseId={effectiveCourseId}
            artifactId={launchCtx.artifactId}
            surveySummary={launchCtx.surveySummary}
            pointerEventsEnabled
          />
        );
      case "essay-to-slides":
        return (
          <EssayToSlidesWorkspace
            courseId={effectiveCourseId}
            artifactId={launchCtx.artifactId}
            pointerEventsEnabled
            onRequestExpandSize={(width, height) => {
              windowManager.resize(cfg.windowId, {
                width: Math.max(winState.size.width, width),
                height: Math.max(winState.size.height, height),
              });
            }}
          />
        );
      case "digital-flashcards":
        return (
          <DigitalFlashcardsOriginalWorkspace
            courseId={effectiveCourseId}
            artifactId={launchCtx.artifactId}
            pointerEventsEnabled
          />
        );
      case "finals-study-guide":
        return (
          <FinalsStudyGuideOriginalWorkspace
            courseId={effectiveCourseId}
            artifactId={launchCtx.artifactId}
            pointerEventsEnabled
          />
        );
      case "survey-engine":
        return <SurveyEngineWorkspace pointerEventsEnabled />;
    }
  };

  return (
    <FloatingPanelFrame
      id={cfg.windowId}
      windowId={cfg.windowId}
      winState={winState}
      title={cfg.title}
      icon={appIconFor(cfg.appId)}
      titleExtra={
        effectiveCourseId ? (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/30 shrink-0">
            {effectiveCourseId}
          </span>
        ) : undefined
      }
      variant="standard"
      minWidth={cfg.minWidth}
      minHeight={cfg.minHeight}
      expandedMaxWidth={cfg.expandedMaxWidth}
      bodyClassName="flex-1 flex flex-col min-h-0 overflow-hidden"
    >
      {!isMinimized && renderWorkspace()}
    </FloatingPanelFrame>
  );
};

export const FloatingAppsHost: React.FC = () => {
  const [courseId, setCourseId] = useState<string>(
    () => sharedContextManager.getContext().activeCourseId || "CS-304"
  );

  useEffect(() => {
    return sharedContextManager.subscribe(() => {
      const next = sharedContextManager.getContext().activeCourseId;
      if (next) setCourseId(next);
    });
  }, []);

  const configs = Object.values(CANONICAL_APP_WINDOW_CONFIGS);

  return (
    <>
      {configs.map((cfg, index) => (
        <FloatingCanonicalAppWindow
          key={cfg.appId}
          cfg={cfg}
          index={index}
          courseId={courseId}
        />
      ))}
    </>
  );
};
