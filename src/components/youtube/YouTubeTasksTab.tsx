import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  CheckSquare,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  CalendarPlus,
  UploadCloud,
  DownloadCloud,
  Sparkles,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { AcademicTask } from "../../services/data/SharedDatabaseClient";
import {
  youtubeStudioClient,
  YouTubePlaylist,
  YouTubePlaylistItem,
  getSafeYouTubeWatchUrl,
} from "../../services/youtube/YouTubeStudioClient";
import { applicationRegistry } from "../../services/ApplicationRegistry";
import { eventBus, FOUNDRY_EVENTS } from "../../services/EventBus";

interface YouTubeTasksTabProps {
  activePlaylist: YouTubePlaylist | null;
  activeItem: YouTubePlaylistItem | null;
  activeCourseId: string;
  googleSignedIn: boolean;
  onBanner: (text: string, kind?: "info" | "error" | "success") => void;
}

export const YouTubeTasksTab: React.FC<YouTubeTasksTabProps> = ({
  activePlaylist,
  activeItem,
  activeCourseId,
  googleSignedIn,
  onBanner,
}) => {
  const [tasks, setTasks] = useState<AcademicTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "pending" | "completed">("all");
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState<"low" | "medium" | "high">("medium");
  const [newDueDate, setNewDueDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [isGeneratingChecklist, setIsGeneratingChecklist] = useState(false);
  const [isImportingGTasks, setIsImportingGTasks] = useState(false);

  // Calendar scheduler inline drawer
  const [showScheduler, setShowScheduler] = useState(false);
  const [schedDate, setSchedDate] = useState(() =>
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [schedTime, setSchedTime] = useState("16:00");
  const [schedDuration, setSchedDuration] = useState(45);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isCheckingSlots, setIsCheckingSlots] = useState(false);
  const [slotStatusMsg, setSlotStatusMsg] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const courseFilter = activePlaylist?.courseId || activeCourseId || undefined;
      const list = await youtubeStudioClient.fetchTasks(courseFilter);
      setTasks(list);
    } catch {
    } finally {
      setLoading(false);
    }
  }, [activePlaylist?.courseId, activeCourseId]);

  useEffect(() => {
    void loadTasks();
    const unsub = eventBus.on(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, () => {
      void loadTasks();
    });
    return () => unsub();
  }, [loadTasks]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    try {
      const contextPrefix =
        activeItem && title.toLowerCase().indexOf(activeItem.title.slice(0, 12).toLowerCase()) < 0
          ? ""
          : "";
      await youtubeStudioClient.createTask({
        title: `${contextPrefix}${title}`,
        courseId: activePlaylist?.courseId || activeCourseId || undefined,
        priority: newPriority,
        dueDate: newDueDate || undefined,
      });
      setNewTitle("");
      await loadTasks();
      onBanner("Added learning task.", "success");
    } catch (err: any) {
      onBanner(err?.message || "Failed to create task", "error");
    }
  };

  const handleToggleTask = async (task: AcademicTask) => {
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    try {
      await youtubeStudioClient.updateTaskStatus(task.id, nextStatus);
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t))
      );
    } catch (err: any) {
      onBanner(err?.message || "Failed to update task status", "error");
    }
  };

  const handleDeleteTask = async (id: string) => {
    try {
      await youtubeStudioClient.deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err: any) {
      onBanner(err?.message || "Failed to delete task", "error");
    }
  };

  const handleSyncToGoogleTasks = async (task: AcademicTask) => {
    if (!googleSignedIn) {
      onBanner("Sign in with Google first to sync tasks to Google Tasks.", "error");
      return;
    }
    setSyncingId(task.id);
    try {
      const notes = [
        activePlaylist ? `Playlist: ${activePlaylist.title}` : "",
        activeItem ? `Video: ${activeItem.title} (${getSafeYouTubeWatchUrl(activeItem.videoId)})` : "",
      ]
        .filter(Boolean)
        .join("\n");
      const res = await youtubeStudioClient.syncTaskToGoogleTasks({
        title: task.title,
        notes,
        dueDate: task.dueDate,
      });
      if (res.ok) {
        onBanner(`Synced "${task.title.slice(0, 40)}" to Google Tasks.`, "success");
      } else {
        onBanner(res.error || "Google Tasks sync failed", "error");
      }
    } catch (err: any) {
      onBanner(err?.message || "Google Tasks sync failed", "error");
    } finally {
      setSyncingId(null);
    }
  };

  const handleImportGoogleTasks = async () => {
    if (!googleSignedIn) {
      onBanner("Sign in with Google first to import Google Tasks.", "error");
      return;
    }
    setIsImportingGTasks(true);
    try {
      const res = await youtubeStudioClient.importGoogleTasks();
      if (res.ok) {
        await loadTasks();
        onBanner(`Imported ${res.count} task${res.count === 1 ? "" : "s"} from Google Tasks.`, "success");
      } else {
        onBanner(res.error || "Failed to import Google Tasks", "error");
      }
    } catch (err: any) {
      onBanner(err?.message || "Failed to import Google Tasks", "error");
    } finally {
      setIsImportingGTasks(false);
    }
  };

  const handleConvertCurriculum = async () => {
    if (!activePlaylist) {
      onBanner("Select or generate a playlist first to build checklist tasks.", "error");
      return;
    }
    setIsGeneratingChecklist(true);
    try {
      const res = await youtubeStudioClient.aiGenerateTasksFromCurriculum({
        playlistId: activePlaylist.id,
        courseId: activePlaylist.courseId || activeCourseId || null,
        topic: activePlaylist.topic || activePlaylist.title,
        sections: activePlaylist.outline,
        items: activePlaylist.items.slice(0, 8),
      });
      await loadTasks();
      onBanner(
        `Created ${res.count} curriculum checklist tasks${res.usedOllama ? " via Ollama" : ""}.`,
        "success"
      );
    } catch (err: any) {
      onBanner(err?.message || "Failed to generate curriculum tasks", "error");
    } finally {
      setIsGeneratingChecklist(false);
    }
  };

  const handleCheckCalendarSlots = async () => {
    if (!googleSignedIn) {
      onBanner("Sign in with Google first to check Google Calendar availability.", "error");
      return;
    }
    setIsCheckingSlots(true);
    setSlotStatusMsg(null);
    try {
      const check = await youtubeStudioClient.findNextFreeCalendarSlot(
        schedDate,
        schedDuration,
        schedTime
      );
      if (!check.ok) {
        setSlotStatusMsg(check.error || "Unable to inspect calendar events.");
      } else if (check.hasConflict) {
        const conflictNames = check.conflicts.map((c) => c.summary).slice(0, 2).join(", ");
        if (check.suggestedStartTime) {
          setSchedTime(check.suggestedStartTime);
          setSlotStatusMsg(
            `Conflict (${conflictNames}). Suggested free slot ${check.suggestedStartTime} selected.`
          );
        } else {
          setSlotStatusMsg(`Conflict detected (${conflictNames}) with no open slot found today.`);
        }
      } else {
        setSlotStatusMsg(`No conflicts at ${schedTime} on ${schedDate}.`);
      }
    } catch (err: any) {
      setSlotStatusMsg(err?.message || "Failed to check calendar availability.");
    } finally {
      setIsCheckingSlots(false);
    }
  };

  const handleScheduleCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleSignedIn) {
      onBanner("Sign in with Google first to schedule sessions in Google Calendar.", "error");
      return;
    }
    setIsScheduling(true);
    try {
      const isoStart = new Date(`${schedDate}T${schedTime}:00`).toISOString();
      const targetTitle = activeItem?.title || activePlaylist?.title || "YouTube Study Session";
      const res = await youtubeStudioClient.scheduleVideoSessionInCalendar({
        summary: `Study: ${targetTitle.slice(0, 75)}`,
        description: activePlaylist
          ? `Course: ${activePlaylist.courseId || "General"}\nPlaylist: ${activePlaylist.title}`
          : undefined,
        startTime: isoStart,
        durationMinutes: schedDuration,
        videoUrl: activeItem ? getSafeYouTubeWatchUrl(activeItem.videoId) : undefined,
      });
      if (res.ok) {
        setShowScheduler(false);
        setSlotStatusMsg(null);
        onBanner("Scheduled video study session in Google Calendar.", "success");
      } else {
        onBanner(res.error || "Calendar scheduling failed", "error");
      }
    } catch (err: any) {
      onBanner(err?.message || "Calendar scheduling failed", "error");
    } finally {
      setIsScheduling(false);
    }
  };

  const filteredTasks = useMemo(() => {
    if (filterMode === "pending") return tasks.filter((t) => t.status !== "completed");
    if (filterMode === "completed") return tasks.filter((t) => t.status === "completed");
    return tasks;
  }, [tasks, filterMode]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Header Controls */}
      <div className="p-2.5 border-b border-[#292C30] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <CheckSquare size={13} className="text-[#BCE5F8]" />
            <span>Learning Tasks</span>
          </div>
          <button
            type="button"
            onClick={() => applicationRegistry.launch("student-command-center")}
            className="px-2 py-1 rounded bg-[#202327] hover:bg-[#292C30] border border-[#292C30] text-[10px] text-[#BCE5F8] flex items-center gap-1"
            title="Open Student Command Center / Planner"
          >
            <ExternalLink size={10} />
            <span>Open Planner</span>
          </button>
        </div>

        {/* Action Strip */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleConvertCurriculum}
            disabled={isGeneratingChecklist || !activePlaylist}
            className="px-2 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center justify-center gap-1 disabled:opacity-40"
          >
            <Sparkles size={10} className="text-[#BCE5F8]" />
            <span>{isGeneratingChecklist ? "Building..." : "Curriculum → Tasks"}</span>
          </button>
          <button
            type="button"
            onClick={handleImportGoogleTasks}
            disabled={isImportingGTasks}
            className="px-2 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-slate-200 flex items-center justify-center gap-1 disabled:opacity-40"
          >
            <DownloadCloud size={10} className="text-emerald-300" />
            <span>{isImportingGTasks ? "Importing..." : "Import GTasks"}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowScheduler((v) => !v)}
          className="w-full px-2 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-amber-200 flex items-center justify-center gap-1.5"
        >
          <CalendarPlus size={11} />
          <span>{showScheduler ? "Hide Calendar Scheduler" : "Schedule Study Session in Google Calendar"}</span>
        </button>

        {showScheduler && (
          <form
            onSubmit={handleScheduleCalendar}
            className="p-2 rounded-md bg-[#111316] border border-[#292C30] space-y-1.5"
          >
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="bg-[#17191C] text-[10px] text-slate-200 rounded px-1.5 py-1 border border-[#292C30]"
              />
              <input
                type="time"
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="bg-[#17191C] text-[10px] text-slate-200 rounded px-1.5 py-1 border border-[#292C30]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={schedDuration}
                onChange={(e) => setSchedDuration(Number(e.target.value))}
                className="bg-[#17191C] text-[10px] text-slate-200 rounded px-1.5 py-1 border border-[#292C30]"
              >
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
              </select>
              <button
                type="button"
                onClick={handleCheckCalendarSlots}
                disabled={isCheckingSlots}
                className="px-2 py-1 rounded bg-[#17191C] hover:bg-[#202327] border border-[#292C30] text-[10px] text-[#BCE5F8] disabled:opacity-50"
                title="Inspect primary Google Calendar for conflicts and find next open slot"
              >
                {isCheckingSlots ? "Checking..." : "Check Free Slots"}
              </button>
              <button
                type="submit"
                disabled={isScheduling}
                className="flex-1 py-1 rounded bg-[#BCE5F8] text-[#111316] text-[10px] font-semibold disabled:opacity-50"
              >
                {isScheduling ? "Scheduling..." : "Add to Calendar"}
              </button>
            </div>
            {slotStatusMsg && (
              <div className="text-[10px] text-amber-200/90 leading-snug pt-0.5">
                {slotStatusMsg}
              </div>
            )}
          </form>
        )}

        {/* New Task Form */}
        <form onSubmit={handleCreateTask} className="space-y-1.5 pt-1">
          <div className="flex gap-1">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={
                activeItem
                  ? `Task for "${activeItem.title.slice(0, 28)}..."`
                  : "Add study task or deadline..."
              }
              className="flex-1 bg-[#111316] text-[11px] text-slate-100 rounded px-2 py-1 border border-[#292C30] focus:outline-none focus:border-[#7DD3FC]"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded bg-[#BCE5F8] text-[#111316] text-[11px] font-semibold flex items-center gap-0.5 shrink-0"
              title="Add learning task"
            >
              <Plus size={12} />
            </button>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <select
              aria-label="Task priority"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as any)}
              className="bg-[#111316] text-[10px] text-slate-300 rounded px-1.5 py-0.5 border border-[#292C30]"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium</option>
              <option value="high">High Priority</option>
            </select>
            <input
              type="date"
              aria-label="Task due date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="bg-[#111316] text-[10px] text-slate-300 rounded px-1.5 py-0.5 border border-[#292C30]"
            />
          </div>
        </form>

        {/* Filter Bar */}
        <div className="flex items-center gap-1 pt-0.5">
          {(["all", "pending", "completed"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`px-2 py-0.5 rounded text-[10px] capitalize transition-colors ${
                filterMode === mode
                  ? "bg-[#202327] text-[#BCE5F8] border border-[#292C30]"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {mode} ({mode === "all" ? tasks.length : tasks.filter((t) => (mode === "completed" ? t.status === "completed" : t.status !== "completed")).length})
            </button>
          ))}
        </div>
      </div>

      {/* Tasks List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {loading && tasks.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-400 gap-1.5">
            <RefreshCw size={12} className="animate-spin" />
            <span>Loading tasks...</span>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs text-slate-400">
            No {filterMode === "all" ? "" : `${filterMode} `}tasks yet. Add a task above or generate a checklist from your playlist curriculum.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const done = task.status === "completed";
            return (
              <div
                key={task.id}
                className={`rounded-lg border p-2 transition-colors ${
                  done
                    ? "bg-[#14171A] border-[#292C30]/60 opacity-75"
                    : "bg-[#17191C] border-[#292C30]"
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleTask(task)}
                    className={`mt-0.5 shrink-0 ${done ? "text-emerald-300" : "text-slate-400 hover:text-[#BCE5F8]"}`}
                    aria-label={done ? "Mark task pending" : "Mark task completed"}
                  >
                    {done ? <CheckCircle2 size={14} /> : <Circle size={14} />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-[11px] font-medium leading-snug ${
                        done ? "line-through text-slate-400" : "text-slate-100"
                      }`}
                    >
                      {task.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-slate-400">
                      {task.courseId && (
                        <span className="px-1 py-0.2 rounded bg-[#202327] text-[#BCE5F8]">
                          {task.courseId}
                        </span>
                      )}
                      <span
                        className={
                          task.priority === "high"
                            ? "text-rose-300"
                            : task.priority === "low"
                            ? "text-slate-400"
                            : "text-amber-200"
                        }
                      >
                        {task.priority}
                      </span>
                      {task.dueDate && <span className="tabular-nums">Due {task.dueDate}</span>}
                    </div>
                  </div>
                </div>

                <div className="mt-1.5 pt-1 border-t border-[#292C30]/50 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={syncingId === task.id}
                    onClick={() => void handleSyncToGoogleTasks(task)}
                    className="px-1.5 py-0.5 rounded bg-[#202327] hover:bg-[#292C30] text-[10px] text-slate-300 hover:text-[#BCE5F8] flex items-center gap-1 disabled:opacity-40"
                    title="Sync task to Google Tasks"
                  >
                    <UploadCloud size={10} />
                    <span>{syncingId === task.id ? "Syncing..." : "GTasks"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTask(task.id)}
                    className="p-1 rounded text-slate-500 hover:text-rose-300"
                    title="Delete task"
                    aria-label="Delete task"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
