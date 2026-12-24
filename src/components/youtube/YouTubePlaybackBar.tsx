import React, { useEffect, useMemo, useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  ExternalLink,
  CheckCircle2,
  Circle,
  Bookmark,
  Gauge,
} from "lucide-react";
import {
  YouTubePlaylistItem,
  YouTubeVideoBookmark,
  formatSeconds,
  getSafeYouTubeWatchUrl,
} from "../../services/youtube/YouTubeStudioClient";

export interface ParsedVideoChapter {
  seconds: number;
  label: string;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function parseVideoChapters(description?: string): ParsedVideoChapter[] {
  if (!description) return [];
  const chapters: ParsedVideoChapter[] = [];
  const seen = new Set<number>();
  const lines = description.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 160) continue;
    // Matches "0:00 Intro", "[12:34] Overview", "(1:05:10) Conclusion", "04:20 - Step 1"
    const m = line.match(/^(?:\[|\()?(\d{1,2}:)?(\d{1,2}):(\d{2})(?:\]|\))?[\s\-–:|]+(.+)$/);
    if (!m) continue;
    const hrs = m[1] ? parseInt(m[1].replace(":", ""), 10) : 0;
    const mins = parseInt(m[2], 10);
    const secs = parseInt(m[3], 10);
    if (!Number.isFinite(hrs) || !Number.isFinite(mins) || !Number.isFinite(secs) || secs >= 60) {
      continue;
    }
    const totalSeconds = hrs * 3600 + mins * 60 + secs;
    const label = m[4].trim().slice(0, 72);
    if (!label || seen.has(totalSeconds)) continue;
    seen.add(totalSeconds);
    chapters.push({ seconds: totalSeconds, label });
    if (chapters.length >= 24) break;
  }

  return chapters.sort((a, b) => a.seconds - b.seconds);
}

interface YouTubePlaybackBarProps {
  activeItem: YouTubePlaylistItem;
  bookmarks: YouTubeVideoBookmark[];
  playerRef: React.MutableRefObject<any>;
  isPlaying: boolean;
  embedBlocked: boolean;
  playbackRate: number;
  onPlaybackRateChange: (rate: number) => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleCompleted: () => void;
  onFullscreen: () => void;
  onFlushProgress: () => Promise<void> | void;
  seekHandlerRef: React.MutableRefObject<((sec: number) => void) | null>;
}

export const YouTubePlaybackBar: React.FC<YouTubePlaybackBarProps> = React.memo(
  ({
    activeItem,
    bookmarks,
    playerRef,
    isPlaying,
    embedBlocked,
    playbackRate,
    onPlaybackRateChange,
    onTogglePlayPause,
    onPrev,
    onNext,
    onToggleCompleted,
    onFullscreen,
    onFlushProgress,
    seekHandlerRef,
  }) => {
    const [currentTime, setCurrentTime] = useState<number>(activeItem.lastPositionSeconds || 0);
    const [duration, setDuration] = useState<number>(activeItem.durationSeconds || 0);
    const [volume, setVolume] = useState<number>(80);
    const [isMuted, setIsMuted] = useState<boolean>(false);

    useEffect(() => {
      setCurrentTime(activeItem.lastPositionSeconds || 0);
      setDuration(activeItem.durationSeconds || 0);
    }, [activeItem.id, activeItem.lastPositionSeconds, activeItem.durationSeconds]);

    const handleSeek = (nextSec: number) => {
      const clamped = Math.max(0, Math.floor(nextSec));
      setCurrentTime(clamped);
      try {
        playerRef.current?.seekTo?.(clamped, true);
      } catch {}
    };

    useEffect(() => {
      seekHandlerRef.current = handleSeek;
      return () => {
        if (seekHandlerRef.current === handleSeek) {
          seekHandlerRef.current = null;
        }
      };
    });

    // Isolated 500ms timer prevents re-rendering the outer YouTubeLearningStudio tree
    useEffect(() => {
      if (!isPlaying || embedBlocked) return;
      let tickCount = 0;
      const timer = window.setInterval(() => {
        const player = playerRef.current;
        if (!player) return;
        try {
          const cur = Number(player.getCurrentTime?.() || 0);
          const dur = Number(player.getDuration?.() || 0);
          if (Number.isFinite(cur)) setCurrentTime(cur);
          if (dur > 0) setDuration(dur);
          tickCount++;
          if (tickCount % 10 === 0) {
            void onFlushProgress();
          }
        } catch {}
      }, 500);
      return () => window.clearInterval(timer);
    }, [isPlaying, embedBlocked, playerRef, onFlushProgress]);

    const effectiveDuration = Math.max(1, Math.floor(duration || activeItem.durationSeconds || 1));
    const chapters = useMemo(() => parseVideoChapters(activeItem.description), [activeItem.description]);

    const activeChapter = useMemo(() => {
      if (chapters.length === 0) return null;
      let current = chapters[0];
      for (const ch of chapters) {
        if (currentTime >= ch.seconds) current = ch;
      }
      return current;
    }, [chapters, currentTime]);

    const handleVolumeChange = (nextVol: number) => {
      setVolume(nextVol);
      try {
        if (nextVol === 0) {
          playerRef.current?.mute?.();
          setIsMuted(true);
        } else {
          playerRef.current?.unMute?.();
          playerRef.current?.setVolume?.(nextVol);
          setIsMuted(false);
        }
      } catch {}
    };

    const toggleMute = () => {
      try {
        if (isMuted) {
          playerRef.current?.unMute?.();
          playerRef.current?.setVolume?.(volume || 80);
          setIsMuted(false);
        } else {
          playerRef.current?.mute?.();
          setIsMuted(true);
        }
      } catch {}
    };

    const handleRateChange = (rate: number) => {
      onPlaybackRateChange(rate);
      try {
        playerRef.current?.setPlaybackRate?.(rate);
      } catch {}
    };

    return (
      <div className="foundry-glass-raised border border-[var(--su-border)] rounded-xl p-2.5 flex flex-col gap-2 shrink-0">
        {/* Seek Slider with Chapter & Bookmark Tick Marks */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[var(--su-text-muted)] tabular-nums w-11 text-right shrink-0">
            {formatSeconds(currentTime)}
          </span>
          <div className="relative flex-1 flex items-center">
            <input
              type="range"
              aria-label="Seek video playback"
              min={0}
              max={effectiveDuration}
              value={Math.min(Math.floor(currentTime), effectiveDuration)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="w-full h-1.5 accent-[var(--su-accent)] cursor-pointer relative z-10"
            />
            {effectiveDuration > 1 && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-3 z-20">
                {chapters.map((ch) => {
                  const pct = Math.min(99, Math.max(1, (ch.seconds / effectiveDuration) * 100));
                  return (
                    <button
                      key={`ch_tick_${ch.seconds}`}
                      type="button"
                      onClick={() => handleSeek(ch.seconds)}
                      style={{ left: `${pct}%` }}
                      className="pointer-events-auto absolute top-0 w-1.5 h-3 -ml-0.5 rounded-sm bg-[var(--su-text-secondary)]/70 hover:bg-[var(--su-text-primary)] transition-colors cursor-pointer"
                      title={`Chapter ${formatSeconds(ch.seconds)}: ${ch.label}`}
                      aria-label={`Jump to chapter ${ch.label}`}
                    />
                  );
                })}
                {bookmarks.map((bm) => {
                  const pct = Math.min(99, Math.max(1, (bm.timestampSeconds / effectiveDuration) * 100));
                  return (
                    <button
                      key={`bm_tick_${bm.id}`}
                      type="button"
                      onClick={() => handleSeek(bm.timestampSeconds)}
                      style={{ left: `${pct}%` }}
                      className="pointer-events-auto absolute -top-0.5 w-2 h-3.5 -ml-1 rounded-sm bg-[var(--su-accent)] hover:bg-[var(--su-warning)] shadow cursor-pointer"
                      title={`Bookmark ${formatSeconds(bm.timestampSeconds)}: ${bm.label}`}
                      aria-label={`Jump to bookmark ${bm.label}`}
                    />
                  );
                })}
              </div>
            )}
          </div>
          <span className="text-[11px] text-[var(--su-text-muted)] tabular-nums w-11 shrink-0">
            {formatSeconds(duration || activeItem.durationSeconds)}
          </span>
        </div>

        {/* Transport, Volume, Playback Rate & External Link */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrev}
              className="su-btn p-1.5 cursor-pointer"
              title="Previous video"
              aria-label="Previous video"
            >
              <SkipBack size={13} />
            </button>
            <button
              type="button"
              onClick={onTogglePlayPause}
              disabled={embedBlocked}
              className="su-btn su-btn-primary px-2.5 py-1.5 font-medium text-xs flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{isPlaying ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              onClick={onNext}
              className="su-btn p-1.5 cursor-pointer"
              title="Next video"
              aria-label="Next video"
            >
              <SkipForward size={13} />
            </button>

            <div className="flex items-center gap-1.5 ml-2">
              <button
                type="button"
                onClick={toggleMute}
                className="p-1.5 rounded text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] cursor-pointer"
                title={isMuted ? "Unmute" : "Mute"}
                aria-label={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted || volume === 0 ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-16 h-1 accent-[var(--su-accent)] cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1 bg-[var(--su-glass-bg-control)] border border-[var(--su-border)] rounded px-1.5 py-0.5">
              <Gauge size={11} className="text-[var(--su-accent)]" />
              <select
                aria-label="Playback speed"
                value={playbackRate}
                onChange={(e) => handleRateChange(Number(e.target.value))}
                className="bg-transparent text-[11px] text-[var(--su-text-primary)] outline-none cursor-pointer tabular-nums"
              >
                {SPEED_OPTIONS.map((spd) => (
                  <option key={spd} value={spd} className="bg-[var(--su-bg-panel)] text-[var(--su-text-primary)]">
                    {spd}x
                  </option>
                ))}
              </select>
            </div>

            <a
              href={getSafeYouTubeWatchUrl(activeItem.videoId)}
              target="_blank"
              rel="noopener noreferrer"
              className="su-btn px-2 py-1 text-[11px] inline-flex items-center gap-1"
              title="Open in YouTube"
            >
              <span>YouTube</span>
              <ExternalLink size={11} />
            </a>
            <button
              type="button"
              onClick={onFullscreen}
              className="su-btn p-1.5 cursor-pointer"
              title="Fullscreen player"
              aria-label="Toggle fullscreen"
            >
              <Maximize2 size={12} />
            </button>
          </div>
        </div>

        {/* Chapters Strip (when parsed from description) */}
        {chapters.length > 0 && (
          <div className="foundry-scroll-area flex items-center gap-1 overflow-x-auto pb-0.5 pt-1 border-t border-[var(--su-border)]">
            <span className="text-[10px] font-medium text-[var(--su-text-muted)] shrink-0 mr-1 flex items-center gap-1">
              <Bookmark size={10} className="text-[var(--su-accent)]" />
              Chapters:
            </span>
            {chapters.map((ch) => {
              const isCurrent = activeChapter?.seconds === ch.seconds;
              return (
                <button
                  key={`ch_pill_${ch.seconds}`}
                  type="button"
                  onClick={() => handleSeek(ch.seconds)}
                  className={`px-2 py-0.5 rounded text-[10px] whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    isCurrent
                      ? "bg-[var(--su-accent-soft)] border-[var(--su-accent)]/50 text-[var(--su-accent)] font-medium"
                      : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
                  }`}
                >
                  <span className="tabular-nums mr-1 opacity-80">{formatSeconds(ch.seconds)}</span>
                  <span>{ch.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Video Meta & Completion */}
        <div className="flex items-start justify-between gap-2 pt-1 border-t border-[var(--su-border)]">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--su-text-primary)] truncate">{activeItem.title}</div>
            <div className="text-[11px] text-[var(--su-text-muted)] truncate">
              {activeItem.channelTitle}
              {activeItem.sectionLabel ? ` · ${activeItem.sectionLabel}` : ""}
              {activeChapter ? ` · Chapter: ${activeChapter.label}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleCompleted}
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 shrink-0 border cursor-pointer transition-colors ${
              activeItem.completed
                ? "bg-[var(--su-success-soft)] border-[var(--su-success)]/35 text-[var(--su-success)]"
                : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)]"
            }`}
          >
            {activeItem.completed ? <CheckCircle2 size={12} /> : <Circle size={12} />}
            <span>{activeItem.completed ? "Completed" : "Mark Done"}</span>
          </button>
        </div>
      </div>
    );
  }
);

YouTubePlaybackBar.displayName = "YouTubePlaybackBar";
