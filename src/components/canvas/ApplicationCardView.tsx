/**
 * Foundry Stage 5 — Interactive Application Card View (UI-12 Unified Canonical Workspaces)
 * Renders embedded Foundry educational apps directly on the canvas in either
 * lightweight Reference Card mode or live Interactive Expanded mode, delegating
 * every application to its canonical FOUNDRY Glass workspace component so Canvas Cards
 * and Unified Floating Windows share identical features, styling, and live data.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  ExternalLink,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { BoardElement } from "../../types";
import { sharedDatabaseClient } from "../../services/data/SharedDatabaseClient";
import { applicationObjectManager } from "../../services/canvas/ApplicationObjectManager";
import { applicationRegistry } from "../../services/ApplicationRegistry";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { canonicalAppsCoordinator, isCanonicalFloatingAppId } from "../../services/apps/CanonicalAppsCoordinator";
import { windowManager } from "../../services/WindowManager";
import { STATUS_DISPLAY, type StatusState } from "../../theme";
import type { ConnectedDataEnvelope, PortType } from "../../services/canvas/ConnectedDataflow";
import { CountdownWorkspace } from "../apps/CountdownWorkspace";
import { SessionTimerWorkspace } from "../apps/SessionTimerWorkspace";
import { StudentCommandCenterWorkspace } from "../apps/StudentCommandCenterWorkspace";
import { KnowledgeBaseWorkspace } from "../apps/KnowledgeBaseWorkspace";
import { UdlLessonPlannerWorkspace } from "../apps/UdlLessonPlannerWorkspace";
import { ChoiceBoardWorkspace } from "../apps/ChoiceBoardWorkspace";
import { EssayToSlidesWorkspace } from "../apps/EssayToSlidesWorkspace";
import { SurveyEngineWorkspace } from "../apps/SurveyEngineWorkspace";
import { DigitalFlashcardsOriginalWorkspace } from "../apps/DigitalFlashcardsOriginalWorkspace";
import { FinalsStudyGuideOriginalWorkspace } from "../apps/FinalsStudyGuideOriginalWorkspace";
import { YouTubeLearningStudioWorkspace } from "../youtube/YouTubeLearningStudioWorkspace";
import { ConnectedDataflowBar } from "../apps/ConnectedDataflowBar";
import type { YouTubePlaylist, YouTubePlaylistItem } from "../../services/youtube/YouTubeStudioClient";

// Shared status badge — consistent visual grammar across all app surfaces
const StatusBadge: React.FC<{ state: StatusState; label?: string; className?: string }> = ({
  state,
  label,
  className = "",
}) => {
  const d = STATUS_DISPLAY[state];
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${className}`}
      style={{ color: d.color, background: d.bg, border: `1px solid ${d.color}30` }}
    >
      <span
        style={{
          width: 5,
          height: 5,
          borderRadius: "50%",
          background: d.color,
          flexShrink: 0,
          display: "inline-block",
        }}
      />
      {label ?? d.label}
    </span>
  );
};

// External FOUNDRY apps run as their own dev servers. Probe them first so a stopped
// server shows a FOUNDRY Glass explanation instead of a blank white frame.
const FoundryExternalAppFrame: React.FC<{
  url: string;
  appName: string;
  folderName: string;
  startCommand?: string;
  refreshTick?: number;
}> = ({ url, appName, folderName, startCommand = "npm run dev", refreshTick = 0 }) => {
  const [status, setStatus] = useState<"checking" | "up" | "down">("checking");
  const [attempt, setAttempt] = useState(0);
  const prevRefreshRef = useRef(refreshTick);

  useEffect(() => {
    if (refreshTick !== prevRefreshRef.current) {
      prevRefreshRef.current = refreshTick;
      setStatus("checking");
    }
  }, [refreshTick]);

  useEffect(() => {
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 4000);
    fetch(url, { mode: "no-cors", cache: "no-store", signal: ctrl.signal })
      .then(() => {
        if (!cancelled) setStatus("up");
      })
      .catch(() => {
        if (!cancelled) setStatus("down");
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [url, attempt, refreshTick]);

  useEffect(() => {
    if (status !== "down") return;
    const id = window.setInterval(() => setAttempt((n) => n + 1), 5000);
    return () => window.clearInterval(id);
  }, [status]);

  if (status === "up") {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <iframe
          key={refreshTick}
          title={appName}
          src={url}
          className="flex-1 w-full min-h-0 rounded-b-lg border-0 bg-white"
        />
      </div>
    );
  }

  return (
    <div className="foundry-frame__state" role={status === "checking" ? "status" : "alert"}>
      {status === "checking" ? (
        <div className="text-xs text-[var(--su-text-muted)]">Connecting to {appName}…</div>
      ) : (
        <>
          <div className="text-sm font-semibold text-[var(--su-warning)]">{appName} is not running</div>
          <p className="text-xs text-[var(--su-text-muted)] max-w-xs">
            Nothing is answering at{" "}
            <span className="font-mono text-[var(--su-text-primary)]">{url}</span>. Start it with{" "}
            <span className="font-mono text-[var(--su-text-primary)]">{startCommand}</span> in the{" "}
            {folderName} folder. This card checks again every few seconds.
          </p>
          <button
            type="button"
            onClick={() => {
              setStatus("checking");
              setAttempt((n) => n + 1);
            }}
            className="su-btn mt-1 px-3 py-1 text-xs font-semibold cursor-pointer"
          >
            Retry now
          </button>
        </>
      )}
    </div>
  );
};

interface ApplicationCardViewProps {
  element: BoardElement;
  onUpdate: (partial: Partial<BoardElement>, recordHistory?: boolean) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  isDarkMode?: boolean;
  isSelected?: boolean;
}

export const ApplicationCardView: React.FC<ApplicationCardViewProps> = ({
  element,
  onUpdate,
  onDelete,
  onDuplicate,
  isSelected = false,
}) => {
  const appId = element.appId || "student-command-center";
  const desc = applicationObjectManager.getDescriptor(appId);
  const isExpanded = Boolean(element.expanded);
  const isAppMode = element.interactionMode === "app";
  const courseId = element.courseId || "CS-304";

  const [suspended, setSuspended] = useState(() =>
    applicationObjectManager.isSuspended(element.id)
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(false);

  // Reference summary counts & Connected Dataflow snapshots
  const [deckCount, setDeckCount] = useState(0);
  const [cardCount, setCardCount] = useState(0);
  const [studyGuideCount, setStudyGuideCount] = useState(0);
  const [presCount, setPresCount] = useState(0);
  const [lessonPlanCount, setLessonPlanCount] = useState(0);
  const [choiceBoardCount, setChoiceBoardCount] = useState(0);
  const [ytPlaylistCount, setYtPlaylistCount] = useState(0);
  const [receivedSurveySummary, setReceivedSurveySummary] = useState<Record<string, unknown> | null>(null);

  const ytSnapshotRef = useRef<{
    playlist: YouTubePlaylist | null;
    activeItem: YouTubePlaylistItem | null;
  }>({ playlist: null, activeItem: null });

  const artifactDataRef = useRef<{
    decks: any[];
    cards: any[];
    studyGuides: any[];
    presentations: any[];
    lessonPlans: any[];
    choiceBoards: any[];
  }>({
    decks: [],
    cards: [],
    studyGuides: [],
    presentations: [],
    lessonPlans: [],
    choiceBoards: [],
  });

  // Subscribe to manager suspension & SharedDatabase updates
  useEffect(() => {
    const u1 = applicationObjectManager.subscribe(() => {
      setSuspended(applicationObjectManager.isSuspended(element.id));
    });
    const u2 = sharedDatabaseClient.subscribe(() => {
      setRefreshTick((t) => t + 1);
    });
    return () => {
      u1();
      u2();
    };
  }, [element.id]);

  // Register active expanded instance with resource manager
  useEffect(() => {
    if (isExpanded && !suspended) {
      applicationObjectManager.markExpandedActive(element.id);
    } else if (!isExpanded) {
      applicationObjectManager.markCollapsed(element.id);
    }
  }, [isExpanded, suspended, element.id]);

  // Fetch lightweight summary counts for reference card badge + dataflow snapshots
  useEffect(() => {
    let active = true;
    const loadSummary = async () => {
      setLoading(true);
      try {
        if (appId === "student-command-center") {
          await Promise.all([
            sharedDatabaseClient.fetchAssignments(courseId),
            sharedDatabaseClient.fetchTasks(courseId),
          ]);
        } else if (appId === "digital-flashcards") {
          const r = await fetch(`/api/academic/flashcards/decks?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { decks: [] };
          const list = Array.isArray(d.decks) ? d.decks : [];
          if (!active) return;
          setDeckCount(list.length);
          artifactDataRef.current.decks = list;
          const targetDeckId = element.artifactId || list[0]?.id;
          if (targetDeckId) {
            const cr = await fetch(`/api/academic/flashcards?deckId=${encodeURIComponent(targetDeckId)}`);
            const cd = cr.ok ? await cr.json() : { cards: [] };
            if (active) {
              const clist = Array.isArray(cd.cards) ? cd.cards : [];
              setCardCount(clist.length);
              artifactDataRef.current.cards = clist;
            }
          }
        } else if (appId === "finals-study-guide") {
          const r = await fetch(`/api/academic/study-guides?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : {};
          const list = Array.isArray(d.studyGuides) ? d.studyGuides : Array.isArray(d.guides) ? d.guides : [];
          if (active) {
            setStudyGuideCount(list.length);
            artifactDataRef.current.studyGuides = list;
          }
        } else if (appId === "essay-to-slides") {
          const r = await fetch(`/api/academic/presentations?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { presentations: [] };
          const list = Array.isArray(d.presentations) ? d.presentations : [];
          if (active) {
            setPresCount(list.length);
            artifactDataRef.current.presentations = list;
          }
        } else if (appId === "udl-lesson-planner") {
          const r = await fetch(`/api/academic/lesson-plans?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { lessonPlans: [] };
          const list = Array.isArray(d.lessonPlans) ? d.lessonPlans : [];
          if (active) {
            setLessonPlanCount(list.length);
            artifactDataRef.current.lessonPlans = list;
          }
        } else if (appId === "choice-board") {
          const r = await fetch(`/api/academic/choice-boards?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { choiceBoards: [] };
          const list = Array.isArray(d.choiceBoards) ? d.choiceBoards : [];
          if (active) {
            setChoiceBoardCount(list.length);
            artifactDataRef.current.choiceBoards = list;
          }
        } else if (appId === "knowledge-base") {
          await sharedDatabaseClient.fetchDocuments({ courseId });
        } else if (appId === "youtube-learning-studio") {
          const r = await fetch("/api/youtube/playlists");
          if (r.ok) {
            const d = await r.json();
            const list = Array.isArray(d.playlists) ? d.playlists : [];
            if (active) setYtPlaylistCount(list.length);
          }
        }
      } catch {
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSummary();
    return () => {
      active = false;
    };
  }, [appId, courseId, element.artifactId, refreshTick]);

  const assignments = sharedDatabaseClient.getAssignments(courseId);
  const tasks = sharedDatabaseClient.getTasks(courseId);
  const documents = sharedDatabaseClient
    .getDocuments()
    .filter((d) => !d.courseId || d.courseId === courseId);

  const buildDataflowSnapshot = useCallback((): {
    portType: PortType;
    sourceRecordRefs: string[];
    inlinePayload: Record<string, unknown>;
  } => {
    const refs = [`app:${appId}`, `course:${courseId}`];
    if (element.artifactId) refs.push(`artifact:${element.artifactId}`);

    switch (appId) {
      case "student-command-center":
        return {
          portType: "course_context",
          sourceRecordRefs: refs,
          inlinePayload: {
            appId,
            courseId,
            topic: `${courseId} Course Command Center`,
            objectives: tasks.slice(0, 6).map((t) => String(t.title || "")),
            assignmentCount: assignments.length,
            openTaskCount: tasks.filter((t) => t.status !== "completed").length,
          },
        };
      case "knowledge-base":
        return {
          portType: "resource_reference",
          sourceRecordRefs: [...refs, ...documents.slice(0, 6).map((d) => `doc:${d.id}`)],
          inlinePayload: {
            appId,
            courseId,
            topic: `${courseId} Knowledge Base`,
            documents: documents.slice(0, 8).map((d) => ({ id: d.id, name: d.name, summary: d.summary })),
          },
        };
      case "udl-lesson-planner": {
        const plan =
          artifactDataRef.current.lessonPlans.find((p) => p.id === element.artifactId) ||
          artifactDataRef.current.lessonPlans[0];
        return {
          portType: "lesson_context",
          sourceRecordRefs: refs,
          inlinePayload: {
            appId,
            courseId,
            lessonTitle: plan?.title || `${courseId} Lesson Plan`,
            topic: plan?.subject || plan?.title || `${courseId} Lesson`,
            objectives: Array.isArray(plan?.objectives) ? plan.objectives.slice(0, 10) : [],
          },
        };
      }
      case "finals-study-guide": {
        const guide =
          artifactDataRef.current.studyGuides.find((g) => g.id === element.artifactId) ||
          artifactDataRef.current.studyGuides[0];
        return {
          portType: "evidence_summary",
          sourceRecordRefs: refs,
          inlinePayload: {
            appId,
            courseId,
            topic: guide?.title || `${courseId} Study Guide`,
            sections: Array.isArray(guide?.sections)
              ? guide.sections.slice(0, 6).map((s: any) => s.title || s.heading)
              : [],
          },
        };
      }
      case "youtube-learning-studio": {
        const pl = ytSnapshotRef.current.playlist;
        const item = ytSnapshotRef.current.activeItem;
        return {
          portType: "media_reference",
          sourceRecordRefs: pl ? [...refs, `playlist:${pl.id}`] : refs,
          inlinePayload: {
            appId,
            courseId,
            topic: pl?.topic || pl?.title || "YouTube Study Playlist",
            videoTitle: item?.title,
            videoId: item?.videoId,
            objectives: pl?.items?.slice(0, 6).map((it) => it.title) || [],
          },
        };
      }
      default:
        return {
          portType: "structured_data",
          sourceRecordRefs: refs,
          inlinePayload: {
            appId,
            courseId,
            title: element.title || desc?.name || appId,
            appState: element.appState || {},
          },
        };
    }
  }, [appId, courseId, element.artifactId, element.title, element.appState, desc?.name, tasks, assignments.length, documents]);

  const handleReceiveDataflow = useCallback((env: ConnectedDataEnvelope) => {
    if (env.inlinePayload && typeof env.inlinePayload === "object") {
      setReceivedSurveySummary(env.inlinePayload as Record<string, unknown>);
    }
  }, []);

  const stopIfAppMode = (e: React.SyntheticEvent) => {
    if (!isAppMode) return;
    if ((e.target as HTMLElement).closest?.("[data-card-drag-handle]")) return;
    e.stopPropagation();
  };

  const toggleExpand = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextExpanded = !isExpanded;
    const nextW = nextExpanded ? Math.max(element.width, desc?.defaultWidth || 440) : 300;
    const nextH = nextExpanded ? Math.max(element.height, desc?.defaultHeight || 340) : 148;
    onUpdate(
      {
        expanded: nextExpanded,
        interactionMode: nextExpanded ? "app" : "canvas",
        width: nextW,
        height: nextH,
      },
      true
    );
    if (nextExpanded) {
      applicationObjectManager.markExpandedActive(element.id);
    } else {
      applicationObjectManager.markCollapsed(element.id);
    }
  };

  const toggleInteractionMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    onUpdate({ interactionMode: isAppMode ? "canvas" : "app" }, false);
  };

  const openFloating = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (appId === "youtube-learning-studio") {
      windowManager.open("youtube-learning-studio");
      windowManager.focus("youtube-learning-studio");
      return;
    }
    if (isCanonicalFloatingAppId(appId)) {
      const res = canonicalAppsCoordinator.openApp(appId, {
        courseId,
        artifactId: element.artifactId,
        surveySummary: receivedSurveySummary,
      });
      if (res.ok) return;
    }
    const adapter = canvasIntelligenceService.getAdapter();
    if (adapter?.openAppCard) {
      adapter.openAppCard(appId, element.artifactId, courseId);
    } else {
      applicationRegistry.launch(appId);
    }
  };

  const referenceMeta = useMemo(() => {
    if (appId === "digital-flashcards") return `${deckCount} deck(s) · ${cardCount} card(s)`;
    if (appId === "student-command-center") {
      const openTasks = tasks.filter((t) => t.status !== "completed").length;
      return `${assignments.length} assignments · ${openTasks} open tasks`;
    }
    if (appId === "knowledge-base") return `${documents.length} indexed source(s)`;
    if (appId === "finals-study-guide") return `${studyGuideCount} study guide(s)`;
    if (appId === "essay-to-slides") return `${presCount} presentation(s)`;
    if (appId === "udl-lesson-planner") return `${lessonPlanCount} lesson plan(s)`;
    if (appId === "choice-board") return `${choiceBoardCount} choice board(s)`;
    if (appId === "youtube-learning-studio") return `${ytPlaylistCount} study playlist(s)`;
    return desc?.summary || "Live Educational App";
  }, [
    appId,
    deckCount,
    cardCount,
    tasks,
    assignments.length,
    documents.length,
    studyGuideCount,
    presCount,
    lessonPlanCount,
    choiceBoardCount,
    ytPlaylistCount,
    desc?.summary,
  ]);

  const accent = desc?.accentColor || element.strokeColor || "#3b82f6";

  const renderInteractiveBody = () => {
    if (suspended) {
      return (
        <div className="foundry-frame__state" role="status">
          <div className="text-xs text-[var(--su-text-primary)] font-medium">
            Instance suspended to preserve memory
          </div>
          <p className="text-[11px] text-[var(--su-text-muted)]">
            Artifact data and timer timestamps are preserved cleanly.
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              applicationObjectManager.markExpandedActive(element.id);
              setSuspended(false);
            }}
            className="su-btn su-btn--primary px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            Resume Live App
          </button>
        </div>
      );
    }

    switch (appId) {
      case "session-timer":
        return (
          <SessionTimerWorkspace
            courseId={courseId}
            appState={element.appState}
            onUpdateAppState={(next) => onUpdate({ appState: next }, true)}
          />
        );
      case "student-command-center":
        return <StudentCommandCenterWorkspace courseId={courseId} pointerEventsEnabled={isAppMode} />;
      case "knowledge-base":
        return <KnowledgeBaseWorkspace courseId={courseId} pointerEventsEnabled={isAppMode} />;
      case "udl-lesson-planner":
        return (
          <UdlLessonPlannerWorkspace
            courseId={courseId}
            artifactId={element.artifactId}
            pointerEventsEnabled={isAppMode}
          />
        );
      case "choice-board":
        return (
          <ChoiceBoardWorkspace
            courseId={courseId}
            artifactId={element.artifactId}
            surveySummary={receivedSurveySummary}
            pointerEventsEnabled={isAppMode}
          />
        );
      case "essay-to-slides":
        return (
          <EssayToSlidesWorkspace
            courseId={courseId}
            artifactId={element.artifactId}
            pointerEventsEnabled={isAppMode}
            onRequestExpandSize={(width, height) =>
              onUpdate(
                {
                  expanded: true,
                  interactionMode: "app",
                  width: Math.max(element.width, width),
                  height: Math.max(element.height, height),
                },
                true
              )
            }
          />
        );
      case "digital-flashcards":
        return (
          <DigitalFlashcardsOriginalWorkspace
            courseId={courseId}
            artifactId={element.artifactId}
            pointerEventsEnabled={isAppMode}
          />
        );
      case "finals-study-guide":
        return (
          <FinalsStudyGuideOriginalWorkspace
            courseId={courseId}
            artifactId={element.artifactId}
            pointerEventsEnabled={isAppMode}
          />
        );
      case "youtube-learning-studio":
        return (
          <YouTubeLearningStudioWorkspace
            visible={!suspended && isExpanded}
            embedded
            initialCourseId={courseId}
            onActivePlaylistSnapshot={(snap) => {
              ytSnapshotRef.current = snap;
            }}
          />
        );
      case "foundry-class":
        return (
          <FoundryExternalAppFrame
            url="http://127.0.0.1:8080"
            appName="FOUNDRY Class"
            folderName="FOUNDRY_Class"
            refreshTick={refreshTick}
          />
        );
      case "foundry-notebook":
        return (
          <FoundryExternalAppFrame
            url="http://127.0.0.1:3003"
            appName="FOUNDRY Notebook"
            folderName="FOUNDRY_Notebook"
            refreshTick={refreshTick}
          />
        );
      default:
        return (
          <div className="flex-1 p-3 text-xs text-[var(--su-text-secondary)]">
            {element.content || desc?.summary}
          </div>
        );
    }
  };

  // Survey Engine Panel renders chromeless: only the panel from its HTML, no card header/border.
  if (appId === "survey-engine") {
    return <SurveyEngineWorkspace pointerEventsEnabled={isSelected || isAppMode} />;
  }

  // Countdown renders intentionally frameless: clean floating clock with hover-reveal utility actions.
  if (appId === "countdown") {
    return (
      <div
        data-fp-variant="frameless"
        data-fp-focused={isSelected ? "true" : "false"}
        className="foundry-frame group relative w-full h-full flex flex-col overflow-hidden select-none"
        onMouseDown={stopIfAppMode}
        onPointerDown={stopIfAppMode}
        onWheel={stopIfAppMode}
      >
        <div
          data-card-drag-handle
          className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity"
        >
          <button
            type="button"
            onClick={toggleExpand}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control bg-[var(--su-bg-nav)]/80 backdrop-blur-md border border-[var(--su-border)]"
            title={isExpanded ? "Minimize to Compact View" : "Expand Interactive Countdown"}
            aria-label={isExpanded ? "Minimize countdown" : "Expand countdown"}
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          <button
            type="button"
            onClick={openFloating}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control bg-[var(--su-bg-nav)]/80 backdrop-blur-md border border-[var(--su-border)]"
            title="Open in Floating Window"
            aria-label="Open countdown in floating window"
          >
            <ExternalLink size={11} aria-hidden="true" />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="foundry-frame__control foundry-frame__control--close bg-[var(--su-bg-nav)]/80 backdrop-blur-md border border-[var(--su-border)]"
              title="Close / Remove card"
              aria-label="Close countdown card"
            >
              <X size={11} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="w-full h-full flex flex-col overflow-hidden rounded-xl bg-[var(--su-bg-panel)]/92">
          <CountdownWorkspace
            courseId={courseId}
            title={element.title}
            appState={element.appState}
            onUpdateAppState={(next) => onUpdate({ appState: next }, true)}
            compactControls={!isExpanded}
            pointerEventsEnabled={isSelected || isAppMode || isExpanded}
          />
          {isExpanded && (
            <ConnectedDataflowBar
              element={element}
              buildSnapshot={buildDataflowSnapshot}
              onReceivePayload={handleReceiveDataflow}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-fp-variant={isExpanded ? "standard" : "compact"}
      data-fp-focused={isSelected ? "true" : "false"}
      className="foundry-frame w-full h-full flex flex-col overflow-hidden select-none"
      style={{
        borderTopWidth: "2px",
        borderTopColor: isSelected ? "var(--fp-border-focus)" : accent,
      }}
      onMouseDown={stopIfAppMode}
      onPointerDown={stopIfAppMode}
      onWheel={stopIfAppMode}
    >
      {/* Unified Card Header */}
      <div
        data-card-drag-handle
        className="foundry-frame__header px-2.5 flex items-center justify-between gap-1.5 shrink-0 cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers size={13} style={{ color: accent }} className="shrink-0" aria-hidden="true" />
          <span
            className="text-[12px] font-semibold truncate"
            title={desc?.summary || element.title || desc?.name || appId}
          >
            {element.title || desc?.name || appId}
          </span>
          {element.courseId && (
            <span
              className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/30 shrink-0"
              title={`Course: ${element.courseId}`}
            >
              {element.courseId}
            </span>
          )}
          {element.locked && (
            <span title="Locked — read only" className="inline-flex items-center">
              <Lock size={11} className="text-[var(--su-warning)] shrink-0" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {isExpanded && (
            <button
              type="button"
              onClick={toggleInteractionMode}
              onMouseDown={(e) => e.stopPropagation()}
              className="cursor-pointer mr-0.5"
              title={
                isAppMode
                  ? "App Mode active — interactions stay inside app. Click to switch to Canvas mode."
                  : "Canvas Mode — drag/select card. Click to switch to App Mode."
              }
              aria-label={isAppMode ? "Switch to Canvas mode" : "Switch to App mode"}
            >
              <StatusBadge state={isAppMode ? "ready" : "unavailable"} label={isAppMode ? "App Mode" : "Canvas"} />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRefreshTick((t) => t + 1);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control"
            title="Refresh live data"
            aria-label="Refresh live data"
          >
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={toggleExpand}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control"
            title={isExpanded ? "Minimize to Reference Card" : "Expand Interactive App"}
            aria-label={isExpanded ? "Minimize to Reference Card" : "Expand Interactive App"}
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          {onDuplicate && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDuplicate();
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="foundry-frame__control"
              title="Duplicate Card"
              aria-label={`Duplicate ${element.title || desc?.name || appId} card`}
            >
              <Copy size={11} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={openFloating}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control"
            title="Open in Floating Window"
            aria-label={`Open ${element.title || desc?.name || appId} in floating window`}
          >
            <ExternalLink size={11} aria-hidden="true" />
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              onMouseDown={(e) => e.stopPropagation()}
              className="foundry-frame__control foundry-frame__control--close"
              title="Close / Remove Card"
              aria-label={`Close ${element.title || desc?.name || appId} card`}
            >
              <X size={11} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Body: Lightweight Reference Card OR Live Expanded Interactive App */}
      <div className="foundry-frame__body flex-1 min-h-0 flex flex-col overflow-hidden">
        {!isExpanded ? (
          <div className="flex-1 p-2.5 flex flex-col justify-between gap-1.5">
            <div className="text-[11px] text-[var(--su-text-muted)] line-clamp-2">
              {element.content || desc?.summary}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--su-border)]">
              <StatusBadge state="ready" label={referenceMeta} />
              <button
                type="button"
                onClick={toggleExpand}
                onMouseDown={(e) => e.stopPropagation()}
                className="su-btn px-2 py-0.5 bg-[var(--su-accent-soft)] border-[var(--su-accent)]/35 text-[11px] font-medium text-[var(--su-accent)] cursor-pointer shrink-0 flex items-center gap-1 transition-colors"
                title="Expand to full interactive app"
                aria-label={`Open ${element.title || desc?.name || appId} as live interactive app`}
              >
                <Sparkles size={10} /> Open Live
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{renderInteractiveBody()}</div>
            <ConnectedDataflowBar
              element={element}
              buildSnapshot={buildDataflowSnapshot}
              onReceivePayload={handleReceiveDataflow}
            />
          </>
        )}
      </div>
    </div>
  );
};
