/**
 * Foundry Stage 5 — Interactive Application Card View (Phase 39)
 * Renders embedded Foundry educational apps directly on the canvas in either
 * lightweight Reference Card mode or live Interactive Expanded mode, reading/writing
 * shared backend & SharedDatabaseClient state with explicit Canvas/App interaction separation.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  Upload,
} from "lucide-react";
import { BoardElement } from "../../types";
import { sharedDatabaseClient } from "../../services/data/SharedDatabaseClient";
import { applicationObjectManager } from "../../services/canvas/ApplicationObjectManager";
import { applicationRegistry } from "../../services/ApplicationRegistry";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";
import { STATUS_DISPLAY, type StatusState } from "../../theme";
import surveyEnginePanelHtml from "../../embedded/survey-engine-panel.html?raw";
import studentUiCssRaw from "../../styles/student-ui.css?raw";
import spatialGlassCssRaw from "../../styles/spatial-glass.css?raw";
const surveyPanelSrcDoc = surveyEnginePanelHtml.replace("</head>", "<style id='sg-spatial'>" + studentUiCssRaw + spatialGlassCssRaw + "</style></head>");
import { EmbeddedPresentationEditor } from "../presentation/EmbeddedPresentationEditor";
import { DigitalFlashcardsWorkspace } from "../education/DigitalFlashcardsWorkspace";
import { FinalsStudyGuideWorkspace } from "../education/FinalsStudyGuideWorkspace";

// EDU-10C: Shared status badge — consistent visual grammar across all app surfaces
const StatusBadge: React.FC<{ state: StatusState; label?: string; className?: string }> = ({
  state, label, className = "",
}) => {
  const d = STATUS_DISPLAY[state];
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${className}`}
      style={{ color: d.color, background: d.bg, border: `1px solid ${d.color}30` }}
    >
      <span style={{ width: 5, height: 5, borderRadius: "50%", background: d.color, flexShrink: 0, display: "inline-block" }} />
      {label ?? d.label}
    </span>
  );
};

// External FOUNDRY apps run as their own dev servers. Probe them first so a stopped
// server shows an explanation instead of a blank white frame.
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
      .then(() => { if (!cancelled) setStatus("up"); })
      .catch(() => { if (!cancelled) setStatus("down"); })
      .finally(() => window.clearTimeout(timer));
    return () => { cancelled = true; ctrl.abort(); window.clearTimeout(timer); };
  }, [url, attempt, refreshTick]);

  // While the server is down, keep checking so the card recovers on its own.
  useEffect(() => {
    if (status !== "down") return;
    const id = window.setInterval(() => setAttempt((n) => n + 1), 5000);
    return () => window.clearInterval(id);
  }, [status]);

  if (status === "up") {
    return (
      <div className="flex-1 flex flex-col min-h-0">
        <iframe key={refreshTick} title={appName} src={url} className="flex-1 w-full min-h-0 rounded-b-lg border-0 bg-white" />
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
            Nothing is answering at <span className="font-mono text-[var(--su-text-primary)]">{url}</span>. Start it with
            {" "}<span className="font-mono text-[var(--su-text-primary)]">{startCommand}</span> in the {folderName} folder.
            This card checks again every few seconds.
          </p>
          <button
            type="button"
            onClick={() => { setStatus("checking"); setAttempt((n) => n + 1); }}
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
  isDarkMode?: boolean;
  isSelected?: boolean;
}

export const ApplicationCardView: React.FC<ApplicationCardViewProps> = ({
  element,
  onUpdate,
  isDarkMode = true,
  isSelected = false,
}) => {
  const appId = element.appId || "student-command-center";
  const desc = applicationObjectManager.getDescriptor(appId);
  const isExpanded = Boolean(element.expanded);
  const isAppMode = element.interactionMode === "app";
  const courseId = element.courseId || "CS-304";
  const surveyFrameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (appId !== "survey-engine") return;
    const forwardConnectedData = (event: MessageEvent) => {
      if (event.data?.type !== "foundry:connected-data") return;
      surveyFrameRef.current?.contentWindow?.postMessage(event.data, "*");
    };
    window.addEventListener("message", forwardConnectedData);
    return () => window.removeEventListener("message", forwardConnectedData);
  }, [appId]);

  const [suspended, setSuspended] = useState(() =>
    applicationObjectManager.isSuspended(element.id)
  );
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(false);

  // Live shared state containers
  const [decks, setDecks] = useState<any[]>([]);
  const [cards, setCards] = useState<any[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [studyGuides, setStudyGuides] = useState<any[]>([]);
  const [presentations, setPresentations] = useState<any[]>([]);
  const [lessonPlans, setLessonPlans] = useState<any[]>([]);
  const [choiceBoards, setChoiceBoards] = useState<any[]>([]);
  const [kbQuery, setKbQuery] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  // EDU-05D: Slate-sourced productivity data for Student Command Center
  const [slateTimers, setSlateTimers] = useState<any[]>([]);
  const [slateNotes, setSlateNotes] = useState<any[]>([]);
  // EDU-06: Essay to Slides / Teaching Deck generation state
  const [essayText, setEssayText] = useState("");
  const [essayMode, setEssayMode] = useState<"essay-to-slides" | "teaching-deck">("essay-to-slides");
  const [essaySubject, setEssaySubject] = useState("");
  const [essayLevel, setEssayLevel] = useState("undergraduate");
  const [essayDocId, setEssayDocId] = useState("");
  const [essayDocStatus, setEssayDocStatus] = useState<string | null>(null);
  const [composingDeck, setComposingDeck] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [localPresentation, setLocalPresentation] = useState<any | null>(null);
  const [exporting, setExporting] = useState(false);
  const [editingPresId, setEditingPresId] = useState<string | null>(null);
  // EDU-07: Study guide state
  const [sgGenerating, setSgGenerating] = useState(false);
  const [sgError, setSgError] = useState<string | null>(null);
  const [sgTopic, setSgTopic] = useState("");
  const [sgDifficulty, setSgDifficulty] = useState("undergraduate");
  const [localStudyGuide, setLocalStudyGuide] = useState<any | null>(null);
  const [sgSection, setSgSection] = useState(0);
  // EDU-07: Flashcard generation/review state
  const [fcGenerating, setFcGenerating] = useState(false);
  const [fcError, setFcError] = useState<string | null>(null);
  const [fcMode, setFcMode] = useState<"review" | "generate">("review");
  const [fcReviewResult, setFcReviewResult] = useState<Record<string, number>>({});
  const [localDeckId, setLocalDeckId] = useState<string | null>(null);
  // EDU-08: Lesson planner state
  const [lpGenerating, setLpGenerating] = useState(false);
  const [lpError, setLpError] = useState<string | null>(null);
  const [lpSubject, setLpSubject] = useState("");
  const [lpLevel, setLpLevel] = useState("undergraduate");
  const [localLessonPlan, setLocalLessonPlan] = useState<any | null>(null);
  const [lpTab, setLpTab] = useState<"objectives" | "activities" | "udl" | "questions">("objectives");
  // EDU-08: Choice board state
  const [cbGenerating, setCbGenerating] = useState(false);
  const [cbError, setCbError] = useState<string | null>(null);
  const [cbSubject, setCbSubject] = useState("");
  const [localChoiceBoard, setLocalChoiceBoard] = useState<any | null>(null);
  const [cbMode, setCbMode] = useState<"view" | "generate">("view");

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

  // Timer tick when countdown or session-timer is active
  useEffect(() => {
    const needsTick =
      appId === "countdown" ||
      (appId === "session-timer" && element.appState?.running);
    if (!needsTick) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [appId, element.appState?.running]);

  // Fetch live artifact data from shared backend
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (appId === "student-command-center") {
          await Promise.all([
            sharedDatabaseClient.fetchAssignments(courseId),
            sharedDatabaseClient.fetchTasks(courseId),
          ]);
          // EDU-05D: also fetch Slate productivity data via FOUNDRY's proxy
          try {
            const sp = await fetch("/api/education/slate-panel-data");
            if (sp.ok) {
              const sd = await sp.json();
              if (active) {
                setSlateTimers(Array.isArray(sd.timers) ? sd.timers : []);
                setSlateNotes(Array.isArray(sd.notes) ? sd.notes : []);
              }
            }
          } catch { /* Slate panel data is optional */ }
        } else if (appId === "digital-flashcards") {
          const r = await fetch(`/api/academic/flashcards/decks?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { decks: [] };
          const list = Array.isArray(d.decks) ? d.decks : [];
          if (!active) return;
          setDecks(list);
          const targetDeckId = element.artifactId || list[0]?.id;
          if (targetDeckId) {
            const cr = await fetch(`/api/academic/flashcards?deckId=${encodeURIComponent(targetDeckId)}`);
            const cd = cr.ok ? await cr.json() : { cards: [] };
            if (active) setCards(Array.isArray(cd.cards) ? cd.cards : []);
          }
        } else if (appId === "finals-study-guide") {
          const r = await fetch(`/api/academic/study-guides?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : {};
          if (active) setStudyGuides(Array.isArray(d.studyGuides) ? d.studyGuides : (Array.isArray(d.guides) ? d.guides : []));
        } else if (appId === "essay-to-slides") {
          const r = await fetch(`/api/academic/presentations?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { presentations: [] };
          if (active) setPresentations(Array.isArray(d.presentations) ? d.presentations : []);
        } else if (appId === "udl-lesson-planner") {
          const r = await fetch(`/api/academic/lesson-plans?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { lessonPlans: [] };
          if (active) setLessonPlans(Array.isArray(d.lessonPlans) ? d.lessonPlans : []);
        } else if (appId === "choice-board") {
          const r = await fetch(`/api/academic/choice-boards?courseId=${encodeURIComponent(courseId)}`);
          const d = r.ok ? await r.json() : { choiceBoards: [] };
          if (active) setChoiceBoards(Array.isArray(d.choiceBoards) ? d.choiceBoards : []);
        } else if (appId === "knowledge-base") {
          await sharedDatabaseClient.fetchDocuments({ courseId });
        }
      } catch {
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [appId, courseId, element.artifactId, refreshTick]);

  const assignments = sharedDatabaseClient.getAssignments(courseId);
  const tasks = sharedDatabaseClient.getTasks(courseId);
  const documents = sharedDatabaseClient
    .getDocuments()
    .filter((d) => !d.courseId || d.courseId === courseId);

  const stopIfAppMode = (e: React.SyntheticEvent) => {
    if (!isAppMode) return;
    // In App Mode the app body owns the pointer, but the header strip is the card's drag handle and
    // must always reach the canvas so the card can be moved (header buttons stop propagation
    // themselves).
    if ((e.target as HTMLElement).closest?.("[data-card-drag-handle]")) return;
    e.stopPropagation();
  };

  const toggleExpand = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextExpanded = !isExpanded;
    const nextW = nextExpanded ? Math.max(element.width, desc?.defaultWidth || 420) : 300;
    const nextH = nextExpanded ? Math.max(element.height, desc?.defaultHeight || 320) : 148;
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
    // The Phase 2 study workspaces live inside the card. The shared floating shell has no copy of
    // them and would show a different, older UI on top of the board, so expand the card instead.
    if (appId === "finals-study-guide" || appId === "digital-flashcards") {
      if (!isExpanded) toggleExpand(e);
      return;
    }
    const adapter = canvasIntelligenceService.getAdapter();
    if (adapter?.openAppCard) {
      adapter.openAppCard(appId, element.artifactId, courseId);
    } else {
      applicationRegistry.launch(appId);
    }
  };

  // Live artifact summary line for minimized reference card
  const referenceMeta = useMemo(() => {
    if (appId === "digital-flashcards") {
      return `${decks.length} deck(s) · ${cards.length} card(s)`;
    }
    if (appId === "student-command-center") {
      const openTasks = tasks.filter((t) => t.status !== "completed").length;
      return `${assignments.length} assignments · ${openTasks} open tasks`;
    }
    if (appId === "knowledge-base") {
      return `${documents.length} indexed source(s)`;
    }
    if (appId === "finals-study-guide") {
      return `${studyGuides.length} study guide(s)`;
    }
    if (appId === "essay-to-slides") {
      return `${presentations.length} presentation(s)`;
    }
    if (appId === "udl-lesson-planner") {
      return `${lessonPlans.length} lesson plan(s)`;
    }
    if (appId === "choice-board") {
      return `${choiceBoards.length} choice board(s)`;
    }
    return desc?.summary || "Live Educational App";
  }, [appId, decks.length, cards.length, tasks, assignments.length, documents.length, studyGuides.length, presentations.length, lessonPlans.length, choiceBoards.length, desc?.summary]);

  // Countdown remaining calculation
  const targetMs = useMemo(() => {
    if (element.appState?.targetTimestamp) return Number(element.appState.targetTimestamp);
    return Date.now() + 3 * 24 * 3600 * 1000 + 4 * 3600 * 1000;
  }, [element.appState?.targetTimestamp]);

  const countdownRemaining = Math.max(0, targetMs - nowMs);
  const cDays = Math.floor(countdownRemaining / 86400000);
  const cHours = Math.floor((countdownRemaining % 86400000) / 3600000);
  const cMins = Math.floor((countdownRemaining % 3600000) / 60000);
  const cSecs = Math.floor((countdownRemaining % 60000) / 1000);

  // Session timer seconds calculation (persisted via startedAt timestamp so suspension never loses elapsed time)
  const sessionElapsedSec = useMemo(() => {
    const base = Number(element.appState?.accumulatedSec || 0);
    if (element.appState?.running && element.appState?.startedAt) {
      return base + Math.max(0, Math.floor((nowMs - Number(element.appState.startedAt)) / 1000));
    }
    return base;
  }, [element.appState?.accumulatedSec, element.appState?.running, element.appState?.startedAt, nowMs]);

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
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--su-accent-soft)] text-[var(--su-accent)] border border-[var(--su-accent)]/40 hover:opacity-90 cursor-pointer"
          >
            Resume Live App
          </button>
        </div>
      );
    }

    switch (appId) {
      case "countdown":
        return (
          <div className="flex-1 flex flex-col justify-between p-3 gap-2">
            <div className="text-[11px] text-amber-300 font-medium flex items-center gap-1.5">
              <Clock size={12} /> {courseId} Exam / Deadline Countdown
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {[
                { label: "DAYS", val: cDays },
                { label: "HRS", val: cHours },
                { label: "MIN", val: cMins },
                { label: "SEC", val: cSecs },
              ].map((cell) => (
                <div key={cell.label} className="rounded-lg bg-slate-900/90 border border-slate-700/80 py-2">
                  <div className="text-lg font-bold font-mono text-white tabular-nums">
                    {String(cell.val).padStart(2, "0")}
                  </div>
                  <div className="text-[9px] text-slate-400 tracking-wider">{cell.label}</div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                onClick={() =>
                  onUpdate({
                    appState: { ...(element.appState || {}), targetTimestamp: Date.now() + 24 * 3600 * 1000 },
                  })
                }
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              >
                +24h Preset
              </button>
              <button
                onClick={() =>
                  onUpdate({
                    appState: { ...(element.appState || {}), targetTimestamp: Date.now() + 7 * 24 * 3600 * 1000 },
                  })
                }
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              >
                7 Days
              </button>
            </div>
          </div>
        );

      case "session-timer": {
        const mins = Math.floor(sessionElapsedSec / 60);
        const secs = sessionElapsedSec % 60;
        const isRunning = Boolean(element.appState?.running);
        return (
          <div className="flex-1 flex flex-col justify-between p-3 gap-2">
            <div className="text-[11px] text-teal-300 font-medium flex items-center gap-1.5">
              <Timer size={12} /> Focus Session ({courseId})
            </div>
            <div className="flex items-center justify-center py-2">
              <span className="text-3xl font-mono font-bold text-white tabular-nums">
                {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
              </span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => {
                  if (isRunning) {
                    onUpdate({
                      appState: {
                        ...(element.appState || {}),
                        running: false,
                        accumulatedSec: sessionElapsedSec,
                        startedAt: null,
                      },
                    });
                  } else {
                    onUpdate({
                      appState: {
                        ...(element.appState || {}),
                        running: true,
                        startedAt: Date.now(),
                      },
                    });
                  }
                }}
                className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-teal-500/20 text-teal-200 border border-teal-500/40 hover:bg-teal-500/30 cursor-pointer"
              >
                {isRunning ? <Pause size={12} /> : <Play size={12} />}
                {isRunning ? "Pause" : "Start"}
              </button>
              <button
                onClick={async () => {
                  if (sessionElapsedSec >= 5) {
                    await fetch("/api/academic/study-sessions", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        courseId,
                        durationSeconds: sessionElapsedSec,
                        notes: `Logged from canvas session timer`,
                      }),
                    }).catch(() => {});
                  }
                  onUpdate({
                    appState: {
                      ...(element.appState || {}),
                      running: false,
                      accumulatedSec: 0,
                      startedAt: null,
                    },
                  });
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
              >
                <RotateCcw size={12} /> Save &amp; Reset
              </button>
            </div>
          </div>
        );
      }

      case "digital-flashcards":
        // Phase 2: full Digital Flashcards workspace (generation from guides, review, check, Anki export).
        return <DigitalFlashcardsWorkspace courseId={courseId} />;

      case "student-command-center":
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="flex items-center justify-between text-[11px] text-emerald-300 font-medium">
              <span>{courseId} Assignments &amp; Queue</span>
              <span>{assignments.length} active</span>
            </div>
            <div className="space-y-1.5">
              {assignments.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="p-2 rounded bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-slate-100 font-medium truncate">{a.title}</div>
                    <div className="text-[10px] text-slate-400">Due: {a.dueDate}</div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 shrink-0">
                    {a.status}
                  </span>
                </div>
              ))}
              {tasks.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  onClick={async () => {
                    await sharedDatabaseClient.upsertTask({
                      ...t,
                      status: t.status === "completed" ? "pending" : "completed",
                    });
                  }}
                  className="w-full p-1.5 rounded bg-slate-900/60 border border-slate-800 flex items-center gap-2 text-left hover:border-slate-700 cursor-pointer"
                >
                  <CheckCircle2
                    size={13}
                    className={t.status === "completed" ? "text-emerald-400" : "text-slate-500"}
                  />
                  <span
                    className={`text-[11px] truncate ${
                      t.status === "completed" ? "line-through text-slate-500" : "text-slate-200"
                    }`}
                  >
                    {t.title}
                  </span>
                </button>
              ))}
            </div>
            {/* EDU-05D: Slate Chrono Timers */}
            {slateTimers.length > 0 && (
              <div className="mt-1 space-y-1">
                <div className="text-[10px] text-sky-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                  <Timer size={10} /> Slate Timers
                </div>
                {slateTimers.slice(0, 3).map((tmr: any) => {
                  const remMin = Math.floor((tmr.remainingMs || 0) / 60000);
                  const remSec = Math.floor(((tmr.remainingMs || 0) % 60000) / 1000);
                  return (
                    <div key={tmr.id} className="flex items-center justify-between p-1.5 rounded bg-sky-900/20 border border-sky-800/40 gap-2">
                      <span className="truncate text-[11px] text-sky-200">{tmr.label}</span>
                      <span className="font-mono text-[10px] text-sky-300 shrink-0">
                        {String(remMin).padStart(2,"0")}:{String(remSec).padStart(2,"0")}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {/* EDU-05D: Slate Sticky Notes */}
            {slateNotes.length > 0 && (
              <div className="mt-1 space-y-1">
                <div className="text-[10px] text-amber-400 font-semibold uppercase tracking-wider">
                  Slate Notes
                </div>
                {slateNotes.slice(0, 2).map((note: any) => (
                  <div key={note.id} className="p-1.5 rounded bg-amber-900/20 border border-amber-800/40 text-[11px] text-amber-100 line-clamp-2">
                    {note.content || "(empty note)"}
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case "knowledge-base": {
        const filtered = documents.filter(
          (d) =>
            !kbQuery.trim() ||
            d.name.toLowerCase().includes(kbQuery.toLowerCase()) ||
            (d.summary || "").toLowerCase().includes(kbQuery.toLowerCase())
        );
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-hidden text-xs">
            <input
              type="text"
              value={kbQuery}
              onChange={(e) => setKbQuery(e.target.value)}
              placeholder="Filter course documents..."
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 outline-none focus:border-orange-400"
            />
            <div className="flex-1 overflow-y-auto space-y-1.5">
              {filtered.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-4 text-center">
                  No documents match "{kbQuery}".
                </div>
              ) : (
                filtered.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-2 rounded bg-slate-900/90 border border-slate-800 space-y-0.5"
                  >
                    <div className="text-slate-100 font-medium truncate flex items-center gap-1.5">
                      <BookOpen size={11} className="text-orange-400 shrink-0" />
                      <span className="truncate">{doc.name}</span>
                    </div>
                    {doc.summary && (
                      <div className="text-[10px] text-slate-400 line-clamp-2">{doc.summary}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      }

      case "finals-study-guide":
        // Phase 2: full Finals Study Guide workspace (sources, generation, editing, review, AI assistant).
        return <FinalsStudyGuideWorkspace courseId={courseId} />;

      case "essay-to-slides": {
        // EDU-06: Full AI presentation generation engine
        const activePres = localPresentation || presentations[0];
        const slides: any[] = Array.isArray(activePres?.slides) ? activePres.slides : [];
        const currentSlide = slides[previewSlideIdx];
        const isTeachingDeck = essayMode === "teaching-deck";

        const handleGenerate = async () => {
          if (!essayText.trim() || essayText.trim().length < 50) {
            setGenerationError("Please enter at least 50 characters of content.");
            return;
          }
          setGenerating(true);
          setGenerationError(null);
          try {
            const r = await fetch("/api/education/presentations/generate", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                text: essayText,
                format: essayMode,
                subject: essaySubject || undefined,
                level: essayLevel,
                courseId,
                slideCount: 8,
                template: "academic",
              }),
            });
            const d = await r.json();
            if (d.ok && d.presentation) {
              setLocalPresentation(d.presentation);
              setComposingDeck(false);
              setPreviewSlideIdx(0);
              setPresentations((prev: any[]) => [d.presentation, ...prev.filter((p: any) => p.id !== d.presentation.id)]);
            } else {
              setGenerationError(d.error || "Generation failed");
            }
          } catch (e: any) {
            setGenerationError(e?.message || "Network error");
          } finally {
            setGenerating(false);
          }
        };

        const handleExportPptx = async (presId: string) => {
          setExporting(true);
          try {
            const r = await fetch("/api/education/presentations/export/pptx", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ presentationId: presId }),
            });
            if (r.ok) {
              const blob = await r.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `${activePres?.title || "presentation"}.pptx`;
              a.click();
              URL.revokeObjectURL(url);
            } else {
              const d = await r.json();
              setGenerationError(d.error || "Export failed");
            }
          } catch (e: any) {
            setGenerationError(e?.message || "Export error");
          } finally {
            setExporting(false);
          }
        };

        if (editingPresId) {
          return (
            <div className="flex-1 min-h-0 flex flex-col p-2" style={{ minHeight: 560 }}>
              <EmbeddedPresentationEditor
                key={editingPresId}
                presentationId={editingPresId}
                onClose={() => setEditingPresId(null)}
              />
            </div>
          );
        }

        return (
          <div className="flex-1 flex flex-col p-2 gap-2 overflow-y-auto text-xs">
            {/* Mode switcher */}
            <div className="flex gap-1">
              <button
                onClick={() => setEssayMode("essay-to-slides")}
                className={`flex-1 py-1 px-2 rounded text-[10px] font-medium transition-colors ${!isTeachingDeck ? "bg-cyan-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}
              >Essay → Slides</button>
              <button
                onClick={() => setEssayMode("teaching-deck")}
                className={`flex-1 py-1 px-2 rounded text-[10px] font-medium transition-colors ${isTeachingDeck ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}
              >Teaching Deck</button>
            </div>

            {/* Input section */}
            {composingDeck || slides.length === 0 || !activePres ? (
              <div className="flex flex-col gap-1.5">
                {activePres && (
                  <button
                    type="button"
                    onClick={() => { setComposingDeck(false); setGenerationError(null); }}
                    className="self-end text-[9px] py-0.5 px-1.5 rounded bg-slate-800 text-slate-400 hover:bg-slate-700"
                  >
                    Back to “{activePres.title}”
                  </button>
                )}
                {isTeachingDeck && (
                  <div className="flex gap-1">
                    <input
                      value={essaySubject}
                      onChange={(e) => setEssaySubject(e.target.value)}
                      placeholder="Subject (e.g. Computer Architecture)"
                      className="flex-1 text-[10px] p-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200 placeholder-slate-500"
                    />
                    <select
                      value={essayLevel}
                      onChange={(e) => setEssayLevel(e.target.value)}
                      className="text-[10px] p-1 rounded bg-slate-900 border border-slate-700 text-slate-300"
                    >
                      <option value="high school">High School</option>
                      <option value="undergraduate">Undergrad</option>
                      <option value="graduate">Graduate</option>
                    </select>
                  </div>
                )}
                <div className="flex gap-1">
                  <select
                    value={essayDocId}
                    onChange={(e) => { setEssayDocId(e.target.value); setEssayDocStatus(null); }}
                    className="flex-1 min-w-0 text-[10px] p-1 rounded bg-slate-900 border border-slate-700 text-slate-300"
                  >
                    <option value="">Course document…</option>
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>{doc.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!essayDocId}
                    onClick={async () => {
                      setEssayDocStatus("Loading document…");
                      try {
                        const r = await fetch(`/api/knowledge/documents/${encodeURIComponent(essayDocId)}`);
                        const d = await r.json();
                        const text = typeof d?.document?.extractedText === "string" ? d.document.extractedText : "";
                        if (r.ok && d.ok && text.trim().length >= 50) {
                          setEssayText(text);
                          setEssayDocStatus(`Loaded "${d.document.name}" (${text.length} chars)`);
                        } else {
                          setEssayDocStatus("This document has no extracted text yet.");
                        }
                      } catch (e: any) {
                        setEssayDocStatus(e?.message || "Could not load document");
                      }
                    }}
                    className="text-[10px] py-1 px-2 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-40"
                  >
                    Load
                  </button>
                </div>
                {essayDocStatus && <div className="text-[9px] text-slate-400">{essayDocStatus}</div>}
                <textarea
                  value={essayText}
                  onChange={(e) => setEssayText(e.target.value)}
                  placeholder={isTeachingDeck ? "Paste course content, notes, or textbook excerpt..." : "Paste essay or document text here..."}
                  rows={5}
                  className="w-full text-[10px] p-2 rounded bg-slate-900 border border-slate-700 text-slate-200 placeholder-slate-500 resize-none"
                />
                <div className="flex gap-1">
                  <label className="flex items-center gap-1 cursor-pointer py-1 px-2 rounded bg-slate-800 text-slate-400 hover:bg-slate-700 text-[10px] transition-colors">
                    <Upload size={10} />
                    Import File
                    <input
                      type="file"
                      accept=".txt,.md,.doc,.docx"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        setEssayText(text);
                        if (isTeachingDeck && !essaySubject) setEssaySubject(file.name.replace(/\.[^.]+$/, ""));
                      }}
                    />
                  </label>
                  <button
                    onClick={handleGenerate}
                    disabled={generating || essayText.trim().length < 50}
                    className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-[10px] font-medium transition-colors"
                  >
                    <Sparkles size={10} />
                    {generating ? "Generating..." : isTeachingDeck ? "Create Teaching Deck" : "Generate Slides"}
                  </button>
                </div>
                {(analyzing || generating) && (
                  <StatusBadge state="ai-processing" label={analyzing ? "Analyzing essay…" : "Generating slides…"} className="w-full justify-start" />
                )}
                {generationError && (
                  <StatusBadge state="error" label={generationError} className="w-full justify-start" />
                )}
              </div>
            ) : (
              /* Presentation preview */
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-medium text-cyan-300 truncate max-w-[65%]">{activePres.title}</div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => { setLocalPresentation(null); setComposingDeck(true); setEssayText(""); setGenerationError(null); }}
                      className="text-[9px] py-0.5 px-1.5 rounded bg-slate-800 text-slate-400 hover:bg-slate-700"
                    >New</button>
                    <button
                      onClick={() => {
                        onUpdate({
                          expanded: true,
                          interactionMode: "app",
                          width: Math.max(element.width, 980),
                          height: Math.max(element.height, 680),
                        }, true);
                        setEditingPresId(activePres.id);
                      }}
                      className="flex items-center gap-0.5 text-[9px] py-0.5 px-1.5 rounded bg-cyan-700 text-cyan-100 hover:bg-cyan-600"
                      title="Open the embedded presentation editor"
                    >
                      Edit slides
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        const outline = slides.map((s, i) => `${i + 1}. ${s.title || "Untitled"}`).join("\n");
                        canvasIntelligenceService.getAdapter()?.askAIForSelection?.(
                          `Review the presentation "${activePres.title}" and suggest improvements to its structure, clarity and speaker notes.\nCurrent outline:\n${outline}`,
                          "selection"
                        );
                      }}
                      className="flex items-center gap-0.5 text-[9px] py-0.5 px-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
                      title="Ask the FOUNDRY AI chat about this presentation"
                    >
                      <Sparkles size={9} /> Ask AI
                    </button>
                    <button
                      onClick={() => handleExportPptx(activePres.id)}
                      disabled={exporting}
                      className="flex items-center gap-0.5 text-[9px] py-0.5 px-1.5 rounded bg-slate-700 text-slate-300 hover:bg-slate-600 disabled:opacity-40"
                      title="Export as PowerPoint"
                    >
                      <Download size={9} /> PPTX
                    </button>
                  </div>
                </div>

                {/* Slide preview */}
                {currentSlide && (
                  <div className="rounded bg-slate-900 border border-slate-700 p-2.5 min-h-[100px]">
                    <div className="text-[10px] text-slate-500 mb-1">
                      Slide {previewSlideIdx + 1}/{slides.length} · {currentSlide.type}
                    </div>
                    <div className="text-[12px] font-semibold text-slate-100 mb-1.5">{currentSlide.title}</div>
                    <ul className="space-y-0.5">
                      {(currentSlide.bullets || []).slice(0, 4).map((b: string, i: number) => (
                        <li key={i} className="text-[10px] text-slate-300 flex gap-1">
                          <span className="text-cyan-500 shrink-0">•</span>
                          <span className="line-clamp-2">{b}</span>
                        </li>
                      ))}
                    </ul>
                    {showNotes && currentSlide.speakerNotes && (
                      <div className="mt-2 pt-1.5 border-t border-slate-700 text-[9px] text-amber-300/80 italic">
                        {currentSlide.speakerNotes}
                      </div>
                    )}
                  </div>
                )}

                {/* Navigation + controls */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPreviewSlideIdx((i) => Math.max(0, i - 1))}
                    disabled={previewSlideIdx === 0}
                    className="p-1 rounded bg-slate-800 text-slate-400 hover:bg-slate-700 disabled:opacity-30"
                  ><ChevronLeft size={12} /></button>
                  <div className="flex-1 flex justify-center gap-0.5 overflow-hidden">
                    {slides.slice(0, 8).map((_: any, i: number) => (
                      <button
                        key={i}
                        onClick={() => setPreviewSlideIdx(i)}
                        className={`w-1.5 h-1.5 rounded-full transition-colors ${i === previewSlideIdx ? "bg-cyan-400" : "bg-slate-600 hover:bg-slate-500"}`}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => setPreviewSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    disabled={previewSlideIdx >= slides.length - 1}
                    className="p-1 rounded bg-slate-800 text-slate-400 hover:bg-slate-700 disabled:opacity-30"
                  ><ChevronRight size={12} /></button>
                  <button
                    onClick={() => setShowNotes((n) => !n)}
                    className={`p-1 rounded text-[9px] transition-colors ${showNotes ? "bg-amber-700/50 text-amber-300" : "bg-slate-800 text-slate-400 hover:bg-slate-700"}`}
                    title="Toggle speaker notes"
                  ><FileText size={10} /></button>
                </div>

                {/* Outline list */}
                <div className="space-y-0.5 max-h-[80px] overflow-y-auto">
                  {slides.map((s: any, i: number) => (
                    <button
                      key={i}
                      onClick={() => setPreviewSlideIdx(i)}
                      className={`w-full text-left text-[10px] px-1.5 py-0.5 rounded truncate transition-colors ${i === previewSlideIdx ? "bg-cyan-900/40 text-cyan-300" : "text-slate-400 hover:bg-slate-800"}`}
                    >
                      {i + 1}. {s.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      }

      case "foundry-class": {
        const foundryClassUrl =
          (import.meta as any).env?.VITE_FOUNDRY_CLASS_URL || "http://127.0.0.1:8080/";
        return (
          <FoundryExternalAppFrame
            url={foundryClassUrl}
            appName="FOUNDRY Class"
            folderName="FOUNDRY-CLASS"
            refreshTick={refreshTick}
          />
        );
      }

      case "foundry-notebook": {
        const foundryNotebookUrl =
          (import.meta as any).env?.VITE_FOUNDRY_NOTEBOOK_URL || "http://127.0.0.1:3003/";
        return (
          <FoundryExternalAppFrame
            url={foundryNotebookUrl}
            appName="FOUNDRY Notebook"
            folderName="FOUNDRY-NOTEBOOK"
            startCommand="npm run dev -- --port 3003"
            refreshTick={refreshTick}
          />
        );
      }

      case "udl-lesson-planner": {
        const plan = localLessonPlan || lessonPlans[0];
        const baseUrl = "http://127.0.0.1:3210";
        const generateLessonPlan = async () => {
          if (!lpSubject.trim()) return;
          setLpGenerating(true); setLpError(null);
          try {
            const r = await fetch(`${baseUrl}/api/education/lesson-plan/generate`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ courseId, subject: lpSubject, academicLevel: lpLevel }),
            });
            const d = await r.json();
            if (d.ok) { setLocalLessonPlan(d.lessonPlan); setLpTab("objectives"); }
            else setLpError(d.error || "Generation failed");
          } catch (e: any) { setLpError(e.message || "Network error"); }
          setLpGenerating(false);
        };
        const exportPlan = async () => {
          if (!plan) return;
          try {
            const r = await fetch(`${baseUrl}/api/education/lesson-plan/export`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ lessonPlanId: plan.id }),
            });
            const d = await r.json();
            if (d.ok) {
              const blob = new Blob([d.markdown], { type: "text/markdown" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url; a.download = `${plan.title || "lesson-plan"}.md`; a.click();
              URL.revokeObjectURL(url);
            }
          } catch {}
        };
        const LP_TABS = [
          { key: "objectives", label: "Objectives" },
          { key: "activities", label: "Activities" },
          { key: "udl", label: "UDL" },
          { key: "questions", label: "Questions" },
        ] as const;
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="flex items-center justify-between gap-1">
              <div className="text-[11px] font-medium text-indigo-300 truncate">
                {plan?.title || `${courseId} UDL Lesson Plan`}
              </div>
              {plan && (
                <button onClick={exportPlan} onMouseDown={(e) => e.stopPropagation()}
                  className="px-1.5 py-0.5 rounded text-[9px] bg-indigo-700/40 border border-indigo-600/40 text-indigo-200 hover:bg-indigo-600/50 cursor-pointer shrink-0">
                  Export MD
                </button>
              )}
            </div>
            {!plan ? (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-400 bg-slate-900/60 p-2 rounded border border-dashed border-slate-700">
                  No lesson plan yet. Generate one with AI.
                </div>
                <input
                  value={lpSubject} onChange={(e) => setLpSubject(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  placeholder="Subject or topic (e.g. Computer Architecture)"
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex gap-1">
                  <select value={lpLevel} onChange={(e) => setLpLevel(e.target.value)}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100 cursor-pointer">
                    <option value="introductory">Introductory</option>
                    <option value="undergraduate">Undergraduate</option>
                    <option value="graduate">Graduate</option>
                    <option value="professional">Professional</option>
                  </select>
                  <button onClick={generateLessonPlan} disabled={lpGenerating || !lpSubject.trim()}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="px-2 py-1 rounded text-[11px] font-medium bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 cursor-pointer shrink-0">
                    {lpGenerating ? "Generating…" : "Generate"}
                  </button>
                </div>
                {lpGenerating && <StatusBadge state="ai-processing" className="w-full justify-start" />}
                {lpError && <StatusBadge state="error" label={lpError} className="w-full justify-start" />}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="text-[10px] text-slate-400">{plan.academicLevel || "undergraduate"} · {courseId}</div>
                <div className="flex gap-1 flex-wrap">
                  {LP_TABS.map((t) => (
                    <button key={t.key} onClick={() => setLpTab(t.key)}
                      onMouseDown={(e) => e.stopPropagation()}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-medium border cursor-pointer ${lpTab === t.key ? "bg-indigo-600/40 border-indigo-500/60 text-indigo-200" : "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200"}`}>
                      {t.label}
                    </button>
                  ))}
                  <button onClick={() => setLocalLessonPlan(null)} onMouseDown={(e) => e.stopPropagation()}
                    className="ml-auto px-1.5 py-0.5 rounded text-[9px] bg-slate-800 border border-slate-700 text-slate-400 hover:text-slate-200 cursor-pointer">
                    New
                  </button>
                </div>
                {lpTab === "objectives" && (
                  <div className="space-y-1">
                    {(plan.objectives || []).map((o: string, i: number) => (
                      <div key={i} className="p-1.5 rounded bg-slate-900/80 border border-slate-800 text-[10px] text-slate-200">
                        <span className="text-indigo-400 font-medium mr-1">{i + 1}.</span>{o}
                      </div>
                    ))}
                    {plan.materials?.length > 0 && (
                      <div className="p-1.5 rounded bg-slate-900/60 border border-slate-800 text-[10px] text-slate-300">
                        <span className="text-slate-400 font-medium">Materials: </span>{plan.materials.join(", ")}
                      </div>
                    )}
                    {plan.accessibilityNotes && (
                      <div className="p-1.5 rounded bg-amber-900/20 border border-amber-700/30 text-[10px] text-amber-200">
                        <span className="font-medium">Accessibility: </span>{plan.accessibilityNotes}
                      </div>
                    )}
                  </div>
                )}
                {lpTab === "activities" && (
                  <div className="space-y-1">
                    {(plan.activities || []).map((a: any, i: number) => {
                      const title = typeof a === "string" ? a : a.title || `Activity ${i + 1}`;
                      const desc = typeof a === "object" ? a.description : null;
                      const dur = typeof a === "object" ? a.duration : null;
                      const type = typeof a === "object" ? a.type : null;
                      const typeColor = type === "engagement" ? "text-emerald-400" : type === "representation" ? "text-sky-400" : "text-purple-400";
                      return (
                        <div key={i} className="p-1.5 rounded bg-slate-900/80 border border-slate-800 text-[10px]">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-slate-200 font-medium">{title}</span>
                            {dur && <span className="text-slate-500 shrink-0">{dur}</span>}
                          </div>
                          {type && <div className={`text-[9px] ${typeColor} capitalize`}>{type}</div>}
                          {desc && <div className="text-slate-400 mt-0.5">{desc}</div>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {lpTab === "udl" && (
                  <div className="space-y-1.5">
                    {(["engagement", "representation", "actionExpression"] as const).map((key) => {
                      const items: string[] = plan.udl?.[key] || [];
                      const labels: Record<string, string> = { engagement: "Engagement", representation: "Representation", actionExpression: "Action & Expression" };
                      const colors: Record<string, string> = { engagement: "text-emerald-400", representation: "text-sky-400", actionExpression: "text-purple-400" };
                      if (!items.length) return null;
                      return (
                        <div key={key} className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                          <div className={`text-[9px] font-medium ${colors[key]} mb-1`}>{labels[key]}</div>
                          {items.map((s: string, i: number) => (
                            <div key={i} className="text-[10px] text-slate-300 flex gap-1"><span className="text-slate-600">·</span>{s}</div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
                {lpTab === "questions" && (
                  <div className="space-y-1">
                    {(plan.practiceQuestions || []).map((q: any, i: number) => {
                      const text = typeof q === "string" ? q : q.question || `Question ${i + 1}`;
                      const qtype = typeof q === "object" ? q.type : null;
                      return (
                        <div key={i} className="p-1.5 rounded bg-slate-900/80 border border-slate-800 text-[10px]">
                          <span className="text-indigo-400 font-medium mr-1">{i + 1}.</span>
                          <span className="text-slate-200">{text}</span>
                          {qtype && <span className="text-slate-500 ml-1">({qtype})</span>}
                        </div>
                      );
                    })}
                    {(!plan.practiceQuestions || plan.practiceQuestions.length === 0) && (
                      <div className="text-[11px] text-slate-500 p-2">No practice questions generated.</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }

      case "choice-board": {
        const board = localChoiceBoard || choiceBoards[0];
        const grid = Array.isArray(board?.grid) ? board.grid : [];
        const baseUrl = "http://127.0.0.1:3210";
        const generateBoard = async () => {
          if (!cbSubject.trim()) return;
          setCbGenerating(true); setCbError(null);
          try {
            const r = await fetch(`${baseUrl}/api/education/choice-board/generate`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ courseId, subject: cbSubject }),
            });
            const d = await r.json();
            if (d.ok) { setLocalChoiceBoard(d.choiceBoard); setCbMode("view"); }
            else setCbError(d.error || "Generation failed");
          } catch (e: any) { setCbError(e.message || "Network error"); }
          setCbGenerating(false);
        };
        const toggleComplete = async (activityId: string, completed: boolean) => {
          if (!board) return;
          try {
            const r = await fetch(`${baseUrl}/api/academic/choice-boards/${board.id}/activities/${activityId}/complete`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ completed }),
            });
            const d = await r.json();
            if (d.ok) {
              const updated = { ...board, grid: board.grid.map((a: any) => a.id === activityId ? d.activity : a) };
              setLocalChoiceBoard(updated);
            }
          } catch {}
        };
        const DIFF_COLORS: Record<string, string> = {
          beginner: "text-emerald-400 bg-emerald-900/20 border-emerald-700/30",
          intermediate: "text-amber-400 bg-amber-900/20 border-amber-700/30",
          advanced: "text-red-400 bg-red-900/20 border-red-700/30",
        };
        const completedCount = grid.filter((a: any) => a.completed).length;
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="flex items-center justify-between gap-1">
              <div className="text-[11px] font-medium text-pink-300 truncate">
                {board?.title || `${courseId} Choice Board`}
              </div>
              <div className="flex gap-1 shrink-0">
                {board && <span className="text-[9px] text-slate-500">{completedCount}/{grid.length}</span>}
                <button onClick={() => setCbMode(cbMode === "view" ? "generate" : "view")}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="px-1.5 py-0.5 rounded text-[9px] bg-pink-800/40 border border-pink-700/40 text-pink-200 hover:bg-pink-700/50 cursor-pointer">
                  {cbMode === "view" ? "New" : "Back"}
                </button>
              </div>
            </div>
            {cbMode === "generate" || !board ? (
              <div className="space-y-2">
                {!board && (
                  <div className="text-[11px] text-slate-400 bg-slate-900/60 p-2 rounded border border-dashed border-slate-700">
                    No choice board yet. Generate one with AI.
                  </div>
                )}
                <input
                  value={cbSubject} onChange={(e) => setCbSubject(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  placeholder="Subject or topic (e.g. Computer Architecture)"
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-pink-500"
                />
                <button onClick={generateBoard} disabled={cbGenerating || !cbSubject.trim()}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="w-full py-1 rounded text-[11px] font-medium bg-pink-700 hover:bg-pink-600 text-white disabled:opacity-50 cursor-pointer">
                  {cbGenerating ? "Generating 9 Activities…" : "Generate Choice Board"}
                </button>
                {cbGenerating && <StatusBadge state="ai-processing" className="w-full justify-start" />}
                {cbError && <StatusBadge state="error" label={cbError} className="w-full justify-start" />}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {grid.slice(0, 9).map((cell: any, i: number) => {
                  const title = typeof cell === "string" ? cell : cell?.title || cell?.label || `Option ${i + 1}`;
                  const diff = typeof cell === "object" ? (cell.difficulty || "") : "";
                  const app = typeof cell === "object" ? cell.launchApp : null;
                  const done = typeof cell === "object" && cell.completed;
                  const actId = typeof cell === "object" ? cell.id : null;
                  return (
                    <div key={i}
                      className={`p-1.5 rounded border text-[10px] text-slate-200 flex flex-col gap-0.5 cursor-pointer transition-all ${done ? "bg-emerald-900/30 border-emerald-700/50 opacity-70" : "bg-slate-900/85 border-slate-800 hover:border-slate-600"}`}
                      onClick={() => actId && toggleComplete(actId, !done)}
                      onMouseDown={(e) => e.stopPropagation()}>
                      <div className="font-medium leading-tight line-clamp-2">{done ? "✓ " : ""}{title}</div>
                      {diff && (
                        <span className={`text-[8px] px-1 py-0 rounded border self-start ${DIFF_COLORS[diff] || "text-slate-400 bg-slate-800 border-slate-700"}`}>
                          {diff}
                        </span>
                      )}
                      {app && <div className="text-[8px] text-pink-400 truncate">↗ {app}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      default:
        return (
          <div className="flex-1 p-3 text-xs text-slate-300">
            {element.content || desc?.summary}
          </div>
        );
    }
  };

  // Survey Engine Panel renders chromeless: only the panel from its HTML, no card header/border.
  // Pointer events reach the panel once the node is selected; until then clicks select/drag the node.
  if (appId === "survey-engine") {
    return (
      <iframe
        ref={surveyFrameRef}
        title="Survey Engine Panel"
        srcDoc={surveyPanelSrcDoc}
        sandbox="allow-scripts allow-forms allow-modals allow-downloads"
        className="w-full h-full border-0 bg-transparent"
        style={{ background: "transparent", colorScheme: "normal", pointerEvents: isSelected ? "auto" : "none" }}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      />
    );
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
        <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            onClick={toggleExpand}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control bg-[var(--su-bg-nav)]/80 backdrop-blur-md border border-[var(--su-border)]"
            title={isExpanded ? "Minimize to Compact View" : "Expand Interactive Countdown"}
            aria-label={isExpanded ? "Minimize countdown" : "Expand countdown"}
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          <button
            onClick={openFloating}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control bg-[var(--su-bg-nav)]/80 backdrop-blur-md border border-[var(--su-border)]"
            title="Open in Floating Window"
            aria-label="Open countdown in floating window"
          >
            <ExternalLink size={11} aria-hidden="true" />
          </button>
        </div>
        <div className="w-full h-full flex flex-col justify-between p-3 gap-2 rounded-xl bg-[var(--su-bg-panel)]/92 text-[var(--su-text-primary)]">
          <div className="text-[11px] text-amber-300 font-medium flex items-center gap-1.5 pr-16 truncate">
            <Clock size={12} className="shrink-0" /> {element.title || `${courseId} Countdown`}
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-center">
            {[
              { label: "DAYS", val: cDays },
              { label: "HRS", val: cHours },
              { label: "MIN", val: cMins },
              { label: "SEC", val: cSecs },
            ].map((cell) => (
              <div key={cell.label} className="rounded-lg bg-[var(--su-bg-surface)] border border-[var(--su-border)] py-2">
                <div className="text-lg font-bold font-mono text-[var(--su-text-primary)] tabular-nums">
                  {String(cell.val).padStart(2, "0")}
                </div>
                <div className="text-[9px] text-[var(--su-text-muted)] tracking-wider">{cell.label}</div>
              </div>
            ))}
          </div>
          {isExpanded && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                onClick={() =>
                  onUpdate({
                    appState: { ...(element.appState || {}), targetTimestamp: Date.now() + 24 * 3600 * 1000 },
                  })
                }
                className="px-2 py-1 rounded bg-[var(--su-bg-surface)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] border border-[var(--su-border)] cursor-pointer"
              >
                +24h Preset
              </button>
              <button
                onClick={() =>
                  onUpdate({
                    appState: { ...(element.appState || {}), targetTimestamp: Date.now() + 7 * 24 * 3600 * 1000 },
                  })
                }
                className="px-2 py-1 rounded bg-[var(--su-bg-surface)] hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)] border border-[var(--su-border)] cursor-pointer"
              >
                7 Days
              </button>
            </div>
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
      {/* Unified Card Header (Glass title bar; keeps Canvas/App toggle, Refresh, Expand, Pop-out) */}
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
              onClick={toggleInteractionMode}
              onMouseDown={(e) => e.stopPropagation()}
              className="cursor-pointer mr-0.5"
              title={isAppMode ? "App Mode active — interactions stay inside app. Click to switch to Canvas mode." : "Canvas Mode — drag/select card. Click to switch to App Mode."}
              aria-label={isAppMode ? "Switch to Canvas mode" : "Switch to App mode"}
            >
              <StatusBadge state={isAppMode ? "ready" : "unavailable"} label={isAppMode ? "App Mode" : "Canvas"} />
            </button>
          )}
          <button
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
            onClick={toggleExpand}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control"
            title={isExpanded ? "Minimize to Reference Card" : "Expand Interactive App"}
            aria-label={isExpanded ? "Minimize to Reference Card" : "Expand Interactive App"}
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          <button
            onClick={openFloating}
            onMouseDown={(e) => e.stopPropagation()}
            className="foundry-frame__control"
            title="Open in Floating Window"
            aria-label={`Open ${element.title || desc?.name || appId} in floating window`}
          >
            <ExternalLink size={11} aria-hidden="true" />
          </button>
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
          renderInteractiveBody()
        )}
      </div>

    </div>
  );
};
