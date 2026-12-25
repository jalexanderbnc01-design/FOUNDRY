/**
 * SessionTimerWorkspace (UI-12A — Full Restoration)
 * Faithfully restores 100% of the original `bottomProfileTray` Session Timer & Projects
 * interface from Education Controller, reskinned in FOUNDRY Glass while keeping every
 * control, signature color badge, tab, inline project creation flow, Pomodoro pill,
 * Halcyon check-in bar, and live backend study session persistence.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, FolderPlus, Plus, ArrowLeftRight } from "lucide-react";

export interface TimerProjectItem {
  id: string;
  name: string;
  meta: string;
  badge: string;
  colorClass: string;
}

export interface TimelineBlock {
  id: string;
  range: string;
  project: string;
  accentClass: string;
  minutes: number;
}

export interface SessionTimerWorkspaceProps {
  courseId?: string;
  appState?: Record<string, any>;
  onUpdateAppState?: (next: Record<string, any>) => void;
}

const DEFAULT_PROJECTS: TimerProjectItem[] = [
  {
    id: "demo_proj_1",
    name: "RISC-V Cache Simulator",
    meta: "CS-304 · 72% ready",
    badge: "CS",
    colorClass: "text-[#60A5FA] bg-[#60A5FA]/15",
  },
  {
    id: "demo_proj_2",
    name: "Helmholtz Field Bench",
    meta: "PHYS-210 · 48% ready",
    badge: "PH",
    colorClass: "text-[#4ADE80] bg-[#4ADE80]/15",
  },
  {
    id: "demo_proj_3",
    name: "Local-First Student OS",
    meta: "ENG-205 / DES-310 · 80%",
    badge: "UD",
    colorClass: "text-[#2DD4BF] bg-[#2DD4BF]/15",
  },
  {
    id: "cs304_s",
    name: "CS-304 Study Block",
    meta: "6 sessions · 4.5h",
    badge: "304",
    colorClass: "text-[#EBE57B] bg-[#EBE57B]/15",
  },
  {
    id: "math240_s",
    name: "MATH-240 Problem Sets",
    meta: "6 sessions · 4.0h",
    badge: "240",
    colorClass: "text-[#F472B6] bg-[#F472B6]/15",
  },
  {
    id: "phys210_s",
    name: "PHYS-210 Lab Prep",
    meta: "6 sessions · 4.5h",
    badge: "210",
    colorClass: "text-[#A78BFA] bg-[#A78BFA]/15",
  },
];

const DEFAULT_TIMELINE: TimelineBlock[] = [
  { id: "tb_1", range: "02:15 PM – 03:50 PM", project: "Studio Sphere", accentClass: "text-[#EBE57B]", minutes: 95 },
  { id: "tb_2", range: "11:30 AM – 01:53 PM", project: "Boardly UI", accentClass: "text-[#60A5FA]", minutes: 143 },
  { id: "tb_3", range: "09:45 AM – 10:15 AM", project: "SystemOS", accentClass: "text-[#4ADE80]", minutes: 30 },
];

const BADGE_PALETTES = [
  "text-[#60A5FA] bg-[#60A5FA]/15",
  "text-[#4ADE80] bg-[#4ADE80]/15",
  "text-[#2DD4BF] bg-[#2DD4BF]/15",
  "text-[#EBE57B] bg-[#EBE57B]/15",
  "text-[#F472B6] bg-[#F472B6]/15",
  "text-[#A78BFA] bg-[#A78BFA]/15",
];

const STORAGE_KEY = "foundry_session_timer_ui12a_v1";

function formatSinceTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "05:16 PM";
  }
}

export const SessionTimerWorkspace: React.FC<SessionTimerWorkspaceProps> = ({
  courseId = "CS-304",
  appState,
  onUpdateAppState,
}) => {
  const loadInitial = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  };

  const initial = useMemo(() => appState && Object.keys(appState).length > 0 ? appState : loadInitial(), []);

  const [projects, setProjects] = useState<TimerProjectItem[]>(
    Array.isArray(initial?.projects) && initial.projects.length > 0 ? initial.projects : DEFAULT_PROJECTS
  );
  const [activeProjectName, setActiveProjectName] = useState<string>(
    initial?.activeProjectName || DEFAULT_PROJECTS[0].name
  );
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  const [totalSeconds, setTotalSeconds] = useState<number>(
    typeof initial?.totalSeconds === "number" ? initial.totalSeconds : 1 * 3600 + 35 * 60 + 32
  );
  const [pomodoroSeconds, setPomodoroSeconds] = useState<number>(
    typeof initial?.pomodoroSeconds === "number" ? initial.pomodoroSeconds : 25 * 60 + 32
  );
  const [isRunning, setIsRunning] = useState<boolean>(
    typeof initial?.isRunning === "boolean" ? initial.isRunning : true
  );
  const [startedAt, setStartedAt] = useState<number>(
    typeof initial?.startedAt === "number" ? initial.startedAt : Date.now()
  );

  const [activeTab, setActiveTab] = useState<"overview" | "timeline" | "projects">(
    initial?.activeTab || "projects"
  );
  const [showNewProjectRow, setShowNewProjectRow] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [manualMode, setManualMode] = useState(true);
  const [halcyonMinutes, setHalcyonMinutes] = useState<number>(
    typeof initial?.halcyonMinutes === "number" ? initial.halcyonMinutes : 45
  );
  const [showHalcyonSlider, setShowHalcyonSlider] = useState(false);
  const [timeline, setTimeline] = useState<TimelineBlock[]>(
    Array.isArray(initial?.timeline) && initial.timeline.length > 0 ? initial.timeline : DEFAULT_TIMELINE
  );
  const [syncHint, setSyncHint] = useState<string>("");
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Persist snapshot to localStorage & parent appState
  const persistState = (patch?: Partial<Record<string, any>>) => {
    const next = {
      projects,
      activeProjectName,
      totalSeconds,
      pomodoroSeconds,
      isRunning,
      startedAt,
      activeTab,
      halcyonMinutes,
      timeline,
      courseId,
      ...patch,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
    onUpdateAppState?.(next);
  };

  // Hydrate live study sessions from backend without deleting default/local projects
  useEffect(() => {
    let active = true;
    fetch(`/api/academic/study-sessions?courseId=${encodeURIComponent(courseId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const sessions = Array.isArray(data.sessions) ? data.sessions : [];
        if (sessions.length > 0) {
          const mapped: TimerProjectItem[] = sessions.slice(0, 4).map((s: any, idx: number) => ({
            id: `srv_${s.id || idx}`,
            name: String(s.topic || s.title || `${courseId} Session`),
            meta: `${s.durationMinutes || 45}m · ${s.courseId || courseId}`,
            badge: String(s.courseId || courseId).slice(0, 3).toUpperCase(),
            colorClass: BADGE_PALETTES[idx % BADGE_PALETTES.length],
          }));
          setProjects((prev) => {
            const seen = new Set(prev.map((p) => p.name.toLowerCase()));
            const additions = mapped.filter((m) => !seen.has(m.name.toLowerCase()));
            return additions.length ? [...prev, ...additions] : prev;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [courseId]);

  // Live ticking interval
  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setTotalSeconds((s) => s + 1);
      setPomodoroSeconds((p) => (p > 0 ? p - 1 : 25 * 60));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRunning]);

  // Close project dropdown on outside click
  useEffect(() => {
    if (!projectMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [projectMenuOpen]);

  const activeProject =
    projects.find((p) => p.name === activeProjectName) || projects[0] || DEFAULT_PROJECTS[0];

  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const pomMins = Math.floor(pomodoroSeconds / 60);
  const pomSecs = pomodoroSeconds % 60;

  const totalFocusedMinutes = useMemo(() => {
    const base = timeline.reduce((sum, b) => sum + b.minutes, 0);
    return base + Math.floor(totalSeconds / 60);
  }, [timeline, totalSeconds]);
  const focusedH = Math.floor(totalFocusedMinutes / 60);
  const focusedM = totalFocusedMinutes % 60;

  const halcyonTime = useMemo(() => {
    const dt = new Date(Date.now() + halcyonMinutes * 60 * 1000);
    return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }, [halcyonMinutes]);

  const handleAdjust = (delta: number) => {
    const next = Math.max(0, totalSeconds + delta);
    setTotalSeconds(next);
    persistState({ totalSeconds: next });
  };

  const handleToggleRun = async () => {
    const nextRunning = !isRunning;
    setIsRunning(nextRunning);
    if (!nextRunning && totalSeconds >= 60) {
      const minutes = Math.max(1, Math.round(totalSeconds / 60));
      const newBlock: TimelineBlock = {
        id: `tb_${Date.now()}`,
        range: `${formatSinceTime(startedAt)} – ${formatSinceTime(Date.now())}`,
        project: activeProjectName,
        accentClass: "text-[#4ADE80]",
        minutes,
      };
      const nextTimeline = [newBlock, ...timeline].slice(0, 12);
      setTimeline(nextTimeline);
      persistState({ isRunning: false, timeline: nextTimeline });
      try {
        const res = await fetch("/api/academic/study-sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            courseId,
            topic: activeProjectName,
            durationMinutes: minutes,
            notes: `Logged from Session Timer (${courseId})`,
          }),
        });
        if (res.ok) {
          setSyncHint("Session logged");
          window.setTimeout(() => setSyncHint(""), 2200);
        }
      } catch {}
    } else {
      if (nextRunning) setStartedAt(Date.now());
      persistState({ isRunning: nextRunning });
    }
  };

  const handleSelectProject = (name: string) => {
    setActiveProjectName(name);
    setProjectMenuOpen(false);
    persistState({ activeProjectName: name });
  };

  const handleAddProject = () => {
    const trimmed = newProjectName.trim();
    if (!trimmed) return;
    const badge = trimmed
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 3)
      .toUpperCase() || "PRJ";
    const nextItem: TimerProjectItem = {
      id: `proj_${Date.now()}`,
      name: trimmed,
      meta: `${courseId} · 0 sessions`,
      badge,
      colorClass: BADGE_PALETTES[projects.length % BADGE_PALETTES.length],
    };
    const nextList = [...projects, nextItem];
    setProjects(nextList);
    setActiveProjectName(trimmed);
    setNewProjectName("");
    setShowNewProjectRow(false);
    persistState({ projects: nextList, activeProjectName: trimmed });
  };

  const handleResetPomodoro = () => {
    const next = 25 * 60;
    setPomodoroSeconds(next);
    persistState({ pomodoroSeconds: next });
  };

  return (
    <div className="flex-1 w-full h-full min-h-0 flex flex-col justify-between bg-[#16181d]/95 text-zinc-100 p-4 overflow-y-auto space-y-3.5 select-none">
      {/* Top Project Selector & Timestamp Row */}
      <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setProjectMenuOpen((v) => !v)}
            className="flex items-center gap-2 font-semibold text-zinc-100 hover:text-white bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] px-2 py-1 rounded-lg transition cursor-pointer"
            aria-label="Select active project"
            aria-expanded={projectMenuOpen}
          >
            <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${activeProject.colorClass}`}>
              ❖
            </span>
            <span className="truncate max-w-[160px]">{activeProjectName}</span>
            <ChevronDown size={13} className="text-zinc-400 shrink-0" />
          </button>
          {projectMenuOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-60 rounded-xl bg-[#1b1e25]/98 backdrop-blur-xl border border-white/[0.14] shadow-2xl p-1.5 z-30 max-h-56 overflow-y-auto">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProject(p.name)}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition cursor-pointer ${
                    p.name === activeProjectName
                      ? "bg-white/[0.11] text-white font-semibold"
                      : "text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold shrink-0 ${p.colorClass}`}>
                    {p.badge}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{p.name}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{p.meta}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
          <button
            type="button"
            onClick={() => handleAdjust(-300)}
            className="px-1.5 py-0.5 rounded-md hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
            title="Subtract 5 minutes"
          >
            −5
          </button>
          <span>since {formatSinceTime(startedAt)}</span>
          <button
            type="button"
            onClick={() => handleAdjust(300)}
            className="px-1.5 py-0.5 rounded-md hover:bg-white/[0.08] hover:text-white transition cursor-pointer"
            title="Add 5 minutes"
          >
            +5
          </button>
        </div>
      </div>

      {/* Large Running Clock + Pomodoro Pill + Stop/Start Button */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-baseline tabular-nums">
          <span className="text-[38px] font-bold tracking-tight text-white leading-none">
            {hrs}:{String(mins).padStart(2, "0")}
          </span>
          <span className="text-sm font-semibold text-zinc-400 ml-1">
            {String(secs).padStart(2, "0")}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetPomodoro}
            title="Reset 25-minute Pomodoro sprint"
            className="px-3.5 py-1.5 rounded-full border border-white/20 bg-white/[0.07] hover:bg-white/[0.12] text-xs font-bold text-white tabular-nums transition cursor-pointer"
          >
            {String(pomMins).padStart(2, "0")}:{String(pomSecs).padStart(2, "0")}
          </button>
          <button
            type="button"
            onClick={handleToggleRun}
            className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              isRunning
                ? "bg-white/[0.12] hover:bg-white/[0.18] border-white/20 text-white"
                : "bg-[#5fa8d3]/20 hover:bg-[#5fa8d3]/30 border-[#5fa8d3]/45 text-[#d7eefc]"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full inline-block ${
                isRunning ? "bg-emerald-400" : "bg-zinc-300"
              }`}
            />
            <span>{isRunning ? "Stop" : "Start"}</span>
          </button>
        </div>
      </div>

      {/* Segmented Tabs: Overview | Timeline | Projects */}
      <div className="grid grid-cols-3 bg-black/30 border border-white/[0.07] p-1 rounded-xl text-xs font-medium shrink-0">
        {(["overview", "timeline", "projects"] as const).map((tab) => {
          const active = activeTab === tab;
          const label = tab[0].toUpperCase() + tab.slice(1);
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                persistState({ activeTab: tab });
              }}
              className={`py-1.5 rounded-lg transition cursor-pointer ${
                active
                  ? "bg-white/[0.14] text-white font-semibold shadow-sm"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Tab Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
        {activeTab === "projects" && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 px-0.5">
              <button
                type="button"
                onClick={() => setManualMode((m) => !m)}
                className="flex items-center gap-1 hover:text-white transition cursor-pointer"
                title="Toggle manual / auto project tracking"
              >
                <ArrowLeftRight size={11} />
                <span>{manualMode ? "Manual" : "Auto"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewProjectRow((v) => !v)}
                className="flex items-center gap-1 hover:text-white transition cursor-pointer"
              >
                <FolderPlus size={12} />
                <span>+ Folder</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {projects.map((p) => {
                const selected = p.name === activeProjectName;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProject(p.name)}
                    className={`p-2.5 rounded-2xl text-left border transition cursor-pointer ${
                      selected
                        ? "bg-white/[0.11] border-white/25 ring-1 ring-white/15"
                        : "bg-white/[0.045] border-white/[0.07] hover:bg-white/[0.08]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${p.colorClass}`}
                      >
                        {p.badge}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">{p.name}</span>
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1.5 pl-7 truncate">{p.meta}</div>
                  </button>
                );
              })}
            </div>

            {showNewProjectRow && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddProject();
                    if (e.key === "Escape") setShowNewProjectRow(false);
                  }}
                  placeholder="Project name..."
                  autoFocus
                  className="flex-1 bg-black/30 border border-white/[0.14] rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#5fa8d3]/60"
                />
                <button
                  type="button"
                  onClick={handleAddProject}
                  className="px-3 py-1.5 rounded-xl bg-[#C2E7FF] text-[#001D35] text-xs font-bold hover:brightness-105 cursor-pointer"
                >
                  Save
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowNewProjectRow((v) => !v)}
              className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 pt-0.5 cursor-pointer transition"
            >
              <Plus size={13} />
              <span>New project</span>
            </button>
          </div>
        )}

        {activeTab === "overview" && (
          <div className="p-3.5 rounded-2xl bg-white/[0.05] border border-white/[0.09] text-xs space-y-2">
            <div className="font-bold text-white flex items-center justify-between">
              <span>Today&apos;s Deep Work Summary</span>
              <span className="text-[10px] font-medium text-emerald-300">{syncHint || courseId}</span>
            </div>
            <div className="text-zinc-300">
              Total Focused:{" "}
              <strong className="text-[#4ADE80] tabular-nums">
                {focusedH}h {focusedM}m
              </strong>{" "}
              across {timeline.length + 1} study blocks.
            </div>
            <div className="text-zinc-400">
              Peak focus window: 09:30 AM – 11:45 AM ({courseId}).
            </div>
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-zinc-400">
              <span>Active project</span>
              <span className="text-white font-medium">{activeProjectName}</span>
            </div>
          </div>
        )}

        {activeTab === "timeline" && (
          <div className="p-3 rounded-2xl bg-white/[0.05] border border-white/[0.09] text-xs space-y-2">
            {timeline.map((block) => (
              <div
                key={block.id}
                className="flex items-center justify-between gap-2 py-1 border-b border-white/[0.05] last:border-b-0"
              >
                <span className="text-zinc-300 tabular-nums">{block.range}</span>
                <span className={`${block.accentClass} font-semibold truncate`}>{block.project}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Halcyon Check-in Bar */}
      <div className="pt-2.5 border-t border-white/[0.09] space-y-2 shrink-0">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <div className="flex items-center gap-1.5 min-w-0">
            <Calendar size={12} className="text-zinc-400 shrink-0" />
            <span className="truncate">
              Next <strong className="text-zinc-200 font-semibold">Halcyon</strong> check-in {halcyonTime}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowHalcyonSlider((v) => !v)}
            className="text-zinc-400 hover:text-white transition cursor-pointer shrink-0 ml-2"
          >
            Slider
          </button>
        </div>
        {showHalcyonSlider && (
          <div className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span>15m</span>
            <input
              type="range"
              min={15}
              max={120}
              step={5}
              value={halcyonMinutes}
              onChange={(e) => {
                const v = Number(e.target.value);
                setHalcyonMinutes(v);
                persistState({ halcyonMinutes: v });
              }}
              className="flex-1 accent-[#5fa8d3]"
              aria-label="Halcyon check-in interval minutes"
            />
            <span className="tabular-nums w-8 text-right">{halcyonMinutes}m</span>
          </div>
        )}
      </div>
    </div>
  );
};
