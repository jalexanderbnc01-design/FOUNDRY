import React, { useState, useEffect, useCallback } from "react";
import {
  StickyNote,
  Clock,
  Plus,
  Trash2,
  CheckSquare,
  ExternalLink,
  HardDriveUpload,
  LayoutTemplate,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { AcademicNote } from "../../services/data/SharedDatabaseClient";
import {
  youtubeStudioClient,
  YouTubePlaylist,
  YouTubePlaylistItem,
  formatSeconds,
} from "../../services/youtube/YouTubeStudioClient";
import { applicationRegistry } from "../../services/ApplicationRegistry";
import { windowManager } from "../../services/WindowManager";
import { eventBus, FOUNDRY_EVENTS } from "../../services/EventBus";

const NOTE_COLORS = ["#fef08a", "#b4e4f8", "#b1f2cf", "#e9d5ff", "#fca5a5"];

function extractColorFromTags(tags?: string[]): string {
  const found = (tags || []).find((t) => /^color:#[0-9a-fA-F]{6}$/.test(t));
  return found ? found.slice("color:".length) : "#b4e4f8";
}

function parseTimestampSeconds(token: string): number | null {
  const parts = token.split(":").map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

interface YouTubeNotesTabProps {
  activePlaylist: YouTubePlaylist | null;
  activeItem: YouTubePlaylistItem | null;
  activeCourseId: string;
  googleSignedIn: boolean;
  getCurrentSeconds: () => number;
  onSeek: (sec: number) => void;
  onBanner: (text: string, kind?: "info" | "error" | "success") => void;
}

export const YouTubeNotesTab: React.FC<YouTubeNotesTabProps> = ({
  activePlaylist,
  activeItem,
  activeCourseId,
  googleSignedIn,
  getCurrentSeconds,
  onSeek,
  onBanner,
}) => {
  const [notes, setNotes] = useState<AcademicNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [selectedColor, setSelectedColor] = useState<string>("#fef08a");
  const [isSaving, setIsSaving] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isExtractingTasks, setIsExtractingTasks] = useState(false);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const courseFilter = activePlaylist?.courseId || activeCourseId || undefined;
      const list = await youtubeStudioClient.fetchNotes(courseFilter);
      setNotes(list);
    } catch {
    } finally {
      setLoading(false);
    }
  }, [activePlaylist?.courseId, activeCourseId]);

  useEffect(() => {
    void loadNotes();
    const unsub = eventBus.on(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, () => {
      void loadNotes();
    });
    return () => unsub();
  }, [loadNotes]);

  const handleCaptureTimestamp = () => {
    const sec = Math.max(0, Math.floor(getCurrentSeconds()));
    const tsTag = `[${formatSeconds(sec)}]`;
    setContent((prev) => (prev.trim() ? `${prev}\n${tsTag} ` : `${tsTag} `));
    if (!title.trim() && activeItem) {
      setTitle(`${activeItem.title.slice(0, 48)} (${tsTag})`);
    }
  };

  const handleInsertChecklistLine = () => {
    setContent((prev) => (prev.trim() ? `${prev}\n- [ ] ` : "- [ ] "));
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanContent = content.trim();
    const cleanTitle =
      title.trim() ||
      (activeItem ? `Note: ${activeItem.title.slice(0, 46)}` : "YouTube Study Note");
    if (!cleanContent) {
      onBanner("Write note content before saving.", "error");
      return;
    }

    setIsSaving(true);
    try {
      const customTags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const tags = Array.from(
        new Set([
          "youtube-studio",
          `color:${selectedColor}`,
          ...(activeItem ? [`vid:${activeItem.videoId}`] : []),
          ...(activePlaylist ? [`pl:${activePlaylist.id}`] : []),
          ...customTags,
        ])
      );

      const tsFirstMatch = cleanContent.match(/\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?/);
      const parsedTs = tsFirstMatch ? parseTimestampSeconds(tsFirstMatch[1]) : null;
      await youtubeStudioClient.createNote({
        title: cleanTitle,
        content: cleanContent,
        courseId: activePlaylist?.courseId || activeCourseId || undefined,
        playlistId: activePlaylist?.id,
        videoId: activeItem?.videoId,
        timestampSeconds: parsedTs !== null ? parsedTs : undefined,
        color: selectedColor,
        format: "markdown",
        tags,
      });

      setTitle("");
      setContent("");
      setTagsInput("");
      await loadNotes();
      onBanner("Saved video sticky note.", "success");
    } catch (err: any) {
      onBanner(err?.message || "Failed to save note", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConvertNoteToTask = async (note: AcademicNote) => {
    try {
      await youtubeStudioClient.convertNoteToTask({
        title: note.title,
        content: note.content,
        courseId: note.courseId || activeCourseId || undefined,
      });
      onBanner(`Converted "${note.title.slice(0, 32)}" into a task.`, "success");
    } catch (err: any) {
      onBanner(err?.message || "Failed to convert note to task", "error");
    }
  };

  const handleTearOut = (note: AcademicNote) => {
    const color = note.color || extractColorFromTags(note.tags);
    const displayTags = (note.tags || []).filter(
      (t) => !t.startsWith("color:") && !t.startsWith("vid:") && !t.startsWith("pl:")
    );
    window.dispatchEvent(
      new CustomEvent("foundry:youtube-create-sticky-note", {
        detail: {
          id: note.id,
          title: note.title,
          content: note.content,
          category: note.courseId || activeCourseId || "CS-304",
          color,
          keycaps: displayTags.length > 0 ? displayTags.slice(0, 3) : ["YouTube"],
          openPanel: true,
          tearOut: true,
        },
      })
    );
    onBanner("Torn out note onto Foundry workspace.", "success");
  };

  const handlePinToWhiteboard = (note: AcademicNote) => {
    window.dispatchEvent(
      new CustomEvent("foundry:youtube-insert-whiteboard", {
        detail: {
          title: note.title,
          content: note.content,
          courseId: note.courseId || activePlaylist?.courseId,
        },
      })
    );
    onBanner("Pinned note onto Whiteboard.", "success");
  };

  const handleBackupToDrive = async () => {
    if (!googleSignedIn) {
      onBanner("Sign in with Google first to back up notes to Google Drive.", "error");
      return;
    }
    if (notes.length === 0) {
      onBanner("Create at least one note before backing up to Drive.", "error");
      return;
    }
    setIsBackingUp(true);
    try {
      const res = await youtubeStudioClient.backupNotesToGoogleDrive({
        notes,
        title: activePlaylist
          ? `${activePlaylist.title} — YouTube Study Notes`
          : undefined,
      });
      if (res.ok) {
        onBanner("Backed up study notes to Google Docs / Drive.", "success");
      } else {
        onBanner(res.error || "Google Drive backup failed", "error");
      }
    } catch (err: any) {
      onBanner(err?.message || "Google Drive backup failed", "error");
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleExtractChecklist = async () => {
    if (notes.length === 0) {
      onBanner("Save some study notes first to extract a checklist.", "error");
      return;
    }
    setIsExtractingTasks(true);
    try {
      const res = await youtubeStudioClient.aiCreateChecklistFromNotes({
        notes: notes.slice(0, 12),
        courseId: activePlaylist?.courseId || activeCourseId || null,
        playlistId: activePlaylist?.id,
      });
      onBanner(`Created ${res.count} action tasks from your notes.`, "success");
    } catch (err: any) {
      onBanner(err?.message || "Failed to extract tasks from notes", "error");
    } finally {
      setIsExtractingTasks(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      await youtubeStudioClient.deleteNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err: any) {
      onBanner(err?.message || "Failed to delete note", "error");
    }
  };

  const renderNoteBody = (note: AcademicNote) => {
    const lines = (note.content || "").split(/\r?\n/);
    return (
      <div className="space-y-1 text-[11px] text-[var(--su-text-secondary)] leading-relaxed">
        {lines.map((line, i) => {
          const checkMatch = line.match(/^[-*]\s*\[( |x|X)\]\s*(.+)$/);
          const tsMatches = Array.from(line.matchAll(/\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?/g));
          return (
            <div key={i} className="flex flex-wrap items-center gap-1">
              {checkMatch ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className={`inline-block w-3 h-3 rounded-sm border text-[9px] text-center leading-3 ${
                      checkMatch[1].toLowerCase() === "x"
                        ? "bg-[var(--su-success-soft)] border-[var(--su-success)] text-[var(--su-success)]"
                        : "border-[var(--su-border-strong)]"
                    }`}
                  >
                    {checkMatch[1].toLowerCase() === "x" ? "✓" : ""}
                  </span>
                  <span className={checkMatch[1].toLowerCase() === "x" ? "line-through text-[var(--su-text-muted)]" : ""}>
                    {checkMatch[2]}
                  </span>
                </span>
              ) : (
                <span className="break-words">{line}</span>
              )}
              {tsMatches.map((m, idx) => {
                const sec = parseTimestampSeconds(m[1]);
                if (sec === null) return null;
                return (
                  <button
                    key={`${i}_${idx}`}
                    type="button"
                    onClick={() => onSeek(sec)}
                    className="px-1.5 py-0.2 rounded bg-[var(--su-accent-soft)] border border-[var(--su-accent)]/30 text-[var(--su-accent)] text-[10px] font-medium hover:opacity-85 tabular-nums cursor-pointer"
                    title={`Seek player to ${m[1]}`}
                  >
                    ▶ {m[1]}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Header & Composer */}
      <div className="p-2.5 border-b border-[var(--su-border)] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--su-text-primary)]">
            <StickyNote size={13} className="text-[var(--su-accent)]" />
            <span>Timestamped Notes</span>
          </div>
          <button
            type="button"
            onClick={() => {
              applicationRegistry.launch("sticky-notes");
              windowManager.open("sticky-notes");
            }}
            className="su-btn px-2 py-1 text-[10px] text-[var(--su-accent)] flex items-center gap-1 cursor-pointer"
            title="Open Sticky Notes Studio"
          >
            <ExternalLink size={10} />
            <span>Sticky Notes App</span>
          </button>
        </div>

        {/* Sticky Note Composer */}
        <form onSubmit={handleSaveNote} className="space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              {NOTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                    selectedColor === c ? "border-[var(--su-text-primary)] scale-110" : "border-black/35 opacity-80"
                  }`}
                  aria-label={`Select sticky color ${c}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCaptureTimestamp}
                className="su-btn px-1.5 py-0.5 text-[10px] text-[var(--su-accent)] flex items-center gap-1 tabular-nums cursor-pointer"
                title="Insert active playback timestamp"
              >
                <Clock size={10} />
                <span>+ Timestamp</span>
              </button>
              <button
                type="button"
                onClick={handleInsertChecklistLine}
                className="su-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                title="Insert checklist item"
              >
                - [ ]
              </button>
            </div>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title..."
            className="foundry-glass-input w-full text-[11px] px-2 py-1"
          />

          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write key takeaways, [MM:SS] timestamps, or - [ ] checklist items..."
            className="foundry-glass-input w-full text-[11px] p-2 resize-y"
          />

          <div className="flex gap-1.5">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags (comma separated)"
              className="foundry-glass-input flex-1 text-[10px] px-2 py-1"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="su-btn su-btn-primary px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Plus size={11} />
              <span>{isSaving ? "Saving..." : "Save Note"}</span>
            </button>
          </div>
        </form>

        {/* Drive Backup & AI Checklist */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleExtractChecklist}
            disabled={isExtractingTasks || notes.length === 0}
            className="su-btn px-2 py-1 text-[10px] flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Sparkles size={10} className="text-[var(--su-accent)]" />
            <span>{isExtractingTasks ? "Extracting..." : "Notes → Tasks"}</span>
          </button>
          <button
            type="button"
            onClick={handleBackupToDrive}
            disabled={isBackingUp || notes.length === 0}
            className="su-btn px-2 py-1 text-[10px] flex items-center justify-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <HardDriveUpload size={10} className="text-[var(--su-success)]" />
            <span>{isBackingUp ? "Backing up..." : "Drive Backup"}</span>
          </button>
        </div>
      </div>

      {/* Saved Notes List */}
      <div className="foundry-scroll-area flex-1 overflow-y-auto p-2 space-y-2">
        {loading && notes.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-xs text-[var(--su-text-muted)] gap-1.5">
            <RefreshCw size={12} className="animate-spin" />
            <span>Loading notes...</span>
          </div>
        ) : notes.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs text-[var(--su-text-muted)]">
            No study notes saved yet. Capture a timestamped sticky note above to link concepts to exact video moments.
          </div>
        ) : (
          notes.map((note) => {
            const color = note.color || extractColorFromTags(note.tags);
            const displayTags = (note.tags || []).filter(
              (t) => !t.startsWith("color:") && !t.startsWith("vid:") && !t.startsWith("pl:")
            );
            return (
              <div
                key={note.id}
                className="foundry-glass-raised rounded-lg border border-[var(--su-border)] overflow-hidden"
                style={{ borderLeftWidth: "4px", borderLeftColor: color }}
              >
                <div className="p-2 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[11px] font-semibold text-[var(--su-text-primary)] leading-snug">
                      {note.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(note.id)}
                      className="text-[var(--su-text-muted)] hover:text-[var(--su-error)] shrink-0 cursor-pointer"
                      title="Delete note"
                      aria-label="Delete note"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>

                  {renderNoteBody(note)}

                  {displayTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {displayTags.slice(0, 5).map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.2 rounded bg-[var(--su-glass-bg-control)] text-[9px] text-[var(--su-text-secondary)]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-[var(--su-border)] flex flex-wrap items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => void handleConvertNoteToTask(note)}
                      className="su-btn px-1.5 py-0.5 text-[10px] flex items-center gap-1 cursor-pointer"
                    >
                      <CheckSquare size={10} className="text-[var(--su-accent)]" />
                      <span>Task</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTearOut(note)}
                      className="su-btn px-1.5 py-0.5 text-[10px] text-[var(--su-warning)] flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink size={10} />
                      <span>Tear Out</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePinToWhiteboard(note)}
                      className="su-btn px-1.5 py-0.5 text-[10px] text-[var(--su-accent)] flex items-center gap-1 cursor-pointer"
                    >
                      <LayoutTemplate size={10} />
                      <span>Board</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
