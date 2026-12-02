/**
 * Foundry Stage 5 — Interactive Application Card View (Phase 39)
 * Renders embedded Foundry educational apps directly on the canvas in either
 * lightweight Reference Card mode or live Interactive Expanded mode, reading/writing
 * shared backend & SharedDatabaseClient state with explicit Canvas/App interaction separation.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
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
} from "lucide-react";
import { BoardElement } from "../../types";
import { sharedDatabaseClient } from "../../services/data/SharedDatabaseClient";
import { applicationObjectManager } from "../../services/canvas/ApplicationObjectManager";
import { applicationRegistry } from "../../services/ApplicationRegistry";
import { canvasIntelligenceService } from "../../services/canvas/CanvasIntelligenceService";

interface ApplicationCardViewProps {
  element: BoardElement;
  onUpdate: (partial: Partial<BoardElement>, recordHistory?: boolean) => void;
  isDarkMode?: boolean;
}

export const ApplicationCardView: React.FC<ApplicationCardViewProps> = ({
  element,
  onUpdate,
  isDarkMode = true,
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
          const d = r.ok ? await r.json() : { guides: [] };
          if (active) setStudyGuides(Array.isArray(d.guides) ? d.guides : []);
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
    if (isAppMode) {
      e.stopPropagation();
    }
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
        <div className="flex-1 flex flex-col items-center justify-center p-4 text-center gap-2">
          <div className="text-xs text-slate-300 font-medium">
            Instance suspended to preserve memory
          </div>
          <p className="text-[11px] text-slate-400">
            Artifact data and timer timestamps are preserved cleanly.
          </p>
          <button
            onClick={(e) => {
              e.stopPropagation();
              applicationObjectManager.markExpandedActive(element.id);
              setSuspended(false);
            }}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 cursor-pointer"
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

      case "digital-flashcards": {
        const curCard = cards[cardIndex] || null;
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-hidden">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="font-medium truncate">
                {decks[0]?.title || `${courseId} Flashcards`}
              </span>
              <span className="font-mono text-slate-400">
                {cards.length > 0 ? `${cardIndex + 1}/${cards.length}` : "0 cards"}
              </span>
            </div>
            {curCard ? (
              <div
                onClick={() => setFlipped((f) => !f)}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900/90 p-3 flex flex-col justify-center items-center text-center cursor-pointer hover:border-sky-500/50 transition-colors overflow-y-auto"
              >
                <div className="text-[10px] uppercase tracking-wider text-sky-400 mb-1">
                  {flipped ? "Answer (Click to flip)" : "Prompt (Click to flip)"}
                </div>
                <div className="text-xs text-slate-100 leading-relaxed">
                  {flipped ? curCard.back : curCard.front}
                </div>
              </div>
            ) : (
              <div className="flex-1 rounded-lg border border-dashed border-slate-700 flex items-center justify-center text-xs text-slate-400 p-3 text-center">
                No cards saved in this deck yet. Create cards in Flashcards Studio or via AI.
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <button
                disabled={cards.length === 0}
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i - 1 + cards.length) % Math.max(1, cards.length));
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200 cursor-pointer"
              >
                Prev
              </button>
              <button
                disabled={cards.length === 0}
                onClick={() => {
                  setFlipped(false);
                  setCardIndex((i) => (i + 1) % Math.max(1, cards.length));
                }}
                className="px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 disabled:opacity-40 text-xs text-sky-200 cursor-pointer"
              >
                Next Card
              </button>
            </div>
          </div>
        );
      }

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

      case "finals-study-guide": {
        const guide = studyGuides[0];
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="text-[11px] font-medium text-violet-300">
              {guide?.title || `${courseId} Finals Study Guide`}
            </div>
            {guide ? (
              <div className="text-[11px] text-slate-200 whitespace-pre-wrap leading-relaxed bg-slate-900/80 p-2.5 rounded border border-slate-800">
                {guide.content?.slice(0, 650) || "Study guide ready."}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 bg-slate-900/60 p-3 rounded border border-dashed border-slate-700">
                No study guide saved yet for {courseId}. Generate one from Education Studio or ask Foundry AI.
              </div>
            )}
          </div>
        );
      }

      case "essay-to-slides": {
        const pres = presentations[0];
        const slides = Array.isArray(pres?.slides) ? pres.slides : [];
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="text-[11px] font-medium text-cyan-300">
              {pres?.title || `${courseId} Presentation Deck`} ({slides.length} slides)
            </div>
            {slides.length > 0 ? (
              <div className="space-y-1.5">
                {slides.slice(0, 5).map((s: any, i: number) => (
                  <div key={i} className="p-2 rounded bg-slate-900/85 border border-slate-800">
                    <div className="text-slate-100 font-medium">
                      {i + 1}. {s.title || "Slide"}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 bg-slate-900/60 p-3 rounded border border-dashed border-slate-700">
                No slide outlines saved yet for {courseId}. Open Essay to Slides to generate or edit slides.
              </div>
            )}
          </div>
        );
      }

      case "udl-lesson-planner": {
        const plan = lessonPlans[0];
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="text-[11px] font-medium text-indigo-300">
              {plan?.title || `${courseId} UDL Lesson Plan`}
            </div>
            {plan ? (
              <div className="space-y-1.5 text-[11px] text-slate-200">
                <div className="p-2 rounded bg-slate-900/80 border border-slate-800">
                  <b>Objectives:</b> {(plan.objectives || []).join("; ") || "—"}
                </div>
                <div className="p-2 rounded bg-slate-900/80 border border-slate-800">
                  <b>Materials:</b> {(plan.materials || []).join(", ") || "—"}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 bg-slate-900/60 p-3 rounded border border-dashed border-slate-700">
                No lesson plan saved yet for {courseId}.
              </div>
            )}
          </div>
        );
      }

      case "choice-board": {
        const board = choiceBoards[0];
        const grid = Array.isArray(board?.grid) ? board.grid : [];
        return (
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-y-auto text-xs">
            <div className="text-[11px] font-medium text-pink-300">
              {board?.title || `${courseId} Choice Board`}
            </div>
            {grid.length > 0 ? (
              <div className="grid grid-cols-3 gap-1.5">
                {grid.slice(0, 9).map((cell: any, i: number) => (
                  <div
                    key={i}
                    className="p-1.5 rounded bg-slate-900/85 border border-slate-800 text-[10px] text-slate-200 line-clamp-3"
                  >
                    {typeof cell === "string" ? cell : cell?.title || cell?.label || `Option ${i + 1}`}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 bg-slate-900/60 p-3 rounded border border-dashed border-slate-700">
                No choice board grid saved yet for {courseId}.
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

  return (
    <div
      className={`w-full h-full rounded-xl border flex flex-col overflow-hidden select-none shadow-xl ${
        isDarkMode ? "bg-[#12161c] text-slate-100 border-slate-700/80" : "bg-white text-slate-900 border-slate-300"
      }`}
      style={{
        borderTopWidth: "3px",
        borderTopColor: accent,
      }}
      onMouseDown={stopIfAppMode}
      onPointerDown={stopIfAppMode}
      onWheel={stopIfAppMode}
    >
      {/* Card Header (Always keeps quick Canvas/App toggle, Refresh, Expand, Pop-out) */}
      <div
        className={`h-9 px-2.5 border-b flex items-center justify-between gap-1.5 shrink-0 ${
          isDarkMode ? "bg-[#171c24] border-slate-800" : "bg-slate-100 border-slate-200"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers size={13} style={{ color: accent }} className="shrink-0" />
          <span className="text-xs font-semibold truncate">{element.title || desc?.name || appId}</span>
          {element.courseId && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-slate-800 text-sky-300 border border-slate-700 shrink-0">
              {element.courseId}
            </span>
          )}
          {element.locked && <Lock size={11} className="text-amber-400 shrink-0" />}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isExpanded && (
            <button
              onClick={toggleInteractionMode}
              onMouseDown={(e) => e.stopPropagation()}
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer flex items-center gap-1 ${
                isAppMode
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                  : "bg-slate-800 text-slate-300 border-slate-700"
              }`}
              title={isAppMode ? "App Mode (interactions stay inside app)" : "Canvas Mode (drag/select card)"}
            >
              <MousePointerClick size={10} />
              {isAppMode ? "App Mode" : "Canvas"}
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setRefreshTick((t) => t + 1);
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className="p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-slate-100 cursor-pointer"
            title="Refresh live data"
          >
            <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
          </button>
          <button
            onClick={toggleExpand}
            onMouseDown={(e) => e.stopPropagation()}
            className="p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-slate-100 cursor-pointer"
            title={isExpanded ? "Minimize to Reference Card" : "Expand Interactive App"}
          >
            {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
          </button>
          <button
            onClick={openFloating}
            onMouseDown={(e) => e.stopPropagation()}
            className="p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-slate-100 cursor-pointer"
            title="Open in Floating Window"
          >
            <ExternalLink size={11} />
          </button>
        </div>
      </div>

      {/* Body: Lightweight Reference Card OR Live Expanded Interactive App */}
      {!isExpanded ? (
        <div className="flex-1 p-2.5 flex flex-col justify-between gap-1.5">
          <div className="text-[11px] text-slate-400 line-clamp-2">
            {element.content || desc?.summary}
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
            <span className="text-[10px] text-sky-300 font-medium truncate">
              {referenceMeta}
            </span>
            <button
              onClick={toggleExpand}
              onMouseDown={(e) => e.stopPropagation()}
              className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-[10px] font-medium text-sky-200 cursor-pointer shrink-0 flex items-center gap-1"
            >
              <Sparkles size={10} /> Open Live
            </button>
          </div>
        </div>
      ) : (
        renderInteractiveBody()
      )}
    </div>
  );
};
