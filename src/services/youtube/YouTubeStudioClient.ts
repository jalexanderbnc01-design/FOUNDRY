/**
 * Foundry YouTube Learning Studio — Frontend API & Integration Client
 * Connects UI & AI tools to /api/youtube/*, Google OAuth Manager,
 * and Foundry study apps (AI Chat, Knowledge Base, Flashcards, Study Guide, Planner, Whiteboard).
 */
import { googleOAuthManager } from "../google/GoogleOAuthManager";
import {
  googleWorkspaceService,
  SlideExportInput,
  QuizQuestionInput,
} from "../google/GoogleWorkspaceService";
import { googleConfirmManager } from "../google/GoogleConfirmManager";
import { sharedDatabaseClient, AcademicTask, AcademicNote } from "../data/SharedDatabaseClient";
import { sharedContextManager } from "../SharedContextManager";
import { educationControllerAdapter } from "../educationControllerAdapter";
import { foundryAIService } from "../ai/FoundryAIService";
import { aiMemoryManager } from "../ai/AIMemoryManager";
import { eventBus, FOUNDRY_EVENTS } from "../EventBus";


export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
  durationIso: string;
  publishedAt?: string;
  description: string;
  embeddable: boolean;
  defaultLanguage?: string;
  youtubeUrl: string;
  viewCount?: number;
  likeCount?: number;
  commentCount?: number;
  hasCaptions?: boolean;
  topicCategories?: string[];
  qualityScore?: number;
}

export type PlaylistGenerationMode = "deterministic" | "quick" | "standard" | "deep" | "adaptive";

export interface PlaylistGenerationStageProgress {
  jobId: string;
  mode: PlaylistGenerationMode;
  stageIndex: number;
  totalStages: number;
  aiCallsUsed: number;
  maxAiCalls: number;
  stageName: string;
  detail: string;
  status: "running" | "completed" | "failed";
  updatedAt: number;
}

export interface YouTubeAccountPlaylistSummary {
  playlistId: string;
  title: string;
  description: string;
  itemCount: number;
  thumbnailUrl: string;
  privacyStatus?: string;
  youtubeUrl: string;
}

export interface YouTubeOutlineSection {
  sectionLabel: string;
  focus: string;
  searchQuery: string;
  targetMinutes: number;
}

export interface YouTubePlaylistItem {
  id: string;
  playlistId: string;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
  durationIso: string;
  publishedAt?: string;
  description?: string;
  embeddable: boolean;
  position: number;
  completed: boolean;
  lastPositionSeconds: number;
  studyNotes: string;
  sectionLabel?: string;
  feedback?: "helpful" | "too_easy" | "too_hard" | null;
  feedbackNote?: string;
  watchSeconds?: number;
  addedAt: number;
  updatedAt: number;
}

export interface YouTubeVideoBookmark {
  id: string;
  playlistId: string;
  videoId: string;
  timestampSeconds: number;
  label: string;
  note: string;
  createdAt: number;
}

export interface YouTubePlaylist {
  id: string;
  title: string;
  description: string;
  courseId: string | null;
  topic: string;
  objectives?: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  language: string;
  studyTimeMinutes: number;
  examPrep: boolean;
  outline: YouTubeOutlineSection[];
  sourceType: "ai_generated" | "imported" | "manual";
  youtubePlaylistId: string | null;
  youtubePlaylistUrl: string | null;
  sourceDocIds: string[];
  sourceAssignmentIds: string[];
  activeVideoId: string | null;
  items: YouTubePlaylistItem[];
  bookmarks?: YouTubeVideoBookmark[];
  createdAt: number;
  updatedAt: number;
}

export interface YouTubeStatusInfo {
  ok: boolean;
  hasServerApiKey: boolean;
  hasUserOAuthToken: boolean;
  canQueryYouTube: boolean;
  ollamaConfigured: boolean;
  ollamaBaseUrl: string;
  ollamaModel: string | null;
  quotaStats?: {
    apiRequests: number;
    estimatedQuotaUnits: number;
    cacheHits: number;
    cacheMisses: number;
    byEndpoint: Record<string, { calls: number; units: number }>;
  };
}

export interface GeneratePlaylistInput {
  topic: string;
  courseId?: string | null;
  objectives?: string;
  difficulty?: "beginner" | "intermediate" | "advanced";
  studyTimeMinutes?: number;
  examPrep?: boolean;
  language?: string;
  docIds?: string[];
  assignmentIds?: string[];
  useOllama?: boolean;
  mode?: PlaylistGenerationMode;
  adaptiveMaxAiCalls?: number;
}

export function formatSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function getSafeYouTubeWatchUrl(videoId: string): string {
  const cleanId = /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : "";
  return cleanId ? `https://www.youtube.com/watch?v=${cleanId}` : "https://www.youtube.com";
}

export function getSafeExternalHttpsUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

class YouTubeApiError extends Error {
  public code: string;
  public status: number;
  constructor(message: string, code = "YOUTUBE_API_ERROR", status = 500) {
    super(message);
    this.name = "YouTubeApiError";
    this.code = code;
    this.status = status;
  }
}

function getAuthHeaders(): Record<string, string> {
  const token = googleOAuthManager.getAccessToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...getAuthHeaders(),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const resp = await fetch(url, { ...init, headers });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok || payload?.ok === false) {
    throw new YouTubeApiError(
      payload?.error || `Request failed with HTTP ${resp.status}`,
      payload?.code || "YOUTUBE_API_ERROR",
      resp.status
    );
  }
  return payload as T;
}

class YouTubeStudioClientService {
  private activePlaylistSnapshot: YouTubePlaylist | null = null;
  private activeVideoSnapshot: YouTubePlaylistItem | null = null;
  private listeners: Set<() => void> = new Set();

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public setRuntimeContextSnapshot(playlist: YouTubePlaylist | null, activeItem: YouTubePlaylistItem | null) {
    this.activePlaylistSnapshot = playlist;
    this.activeVideoSnapshot = activeItem;
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {}
    });
  }

  public getRuntimeContextSnapshot() {
    return {
      playlist: this.activePlaylistSnapshot,
      activeItem: this.activeVideoSnapshot,
    };
  }

  public async getStatus(): Promise<YouTubeStatusInfo> {
    return apiRequest<YouTubeStatusInfo>("/api/youtube/status");
  }

  public async searchVideos(
    params: {
      query: string;
      maxResults?: number;
      language?: string;
      videoDuration?: "any" | "short" | "medium" | "long";
      order?: "relevance" | "viewCount" | "rating" | "date";
      embeddableOnly?: boolean;
    },
    signal?: AbortSignal
  ): Promise<{ videos: YouTubeVideoResult[]; cached: boolean }> {
    const qs = new URLSearchParams();
    qs.set("q", params.query);
    if (params.maxResults) qs.set("maxResults", String(params.maxResults));
    if (params.language) qs.set("language", params.language);
    if (params.videoDuration) qs.set("videoDuration", params.videoDuration);
    if (params.order) qs.set("order", params.order);
    if (params.embeddableOnly) qs.set("embeddableOnly", "true");

    const res = await apiRequest<{ ok: true; videos: YouTubeVideoResult[]; cached: boolean }>(
      `/api/youtube/search?${qs.toString()}`,
      { signal }
    );
    return { videos: res.videos || [], cached: Boolean(res.cached) };
  }

  public async listAccountPlaylists(): Promise<YouTubeAccountPlaylistSummary[]> {
    const res = await apiRequest<{ ok: true; playlists: YouTubeAccountPlaylistSummary[] }>(
      "/api/youtube/account/playlists"
    );
    return res.playlists || [];
  }

  public async listLocalPlaylists(courseId?: string): Promise<YouTubePlaylist[]> {
    const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
    const res = await apiRequest<{ ok: true; playlists: YouTubePlaylist[] }>(`/api/youtube/playlists${qs}`);
    return res.playlists || [];
  }

  public async getPlaylist(id: string): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(id)}`
    );
    return res.playlist;
  }

  public async createCustomPlaylist(payload: {
    title: string;
    courseId?: string | null;
    topic?: string;
    difficulty?: "beginner" | "intermediate" | "advanced";
    language?: string;
  }): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>("/api/youtube/playlists", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        sourceType: "manual",
        items: [],
      }),
    });
    return res.playlist;
  }

  public async savePlaylistMeta(
    playlistId: string,
    patch: Partial<Pick<YouTubePlaylist, "title" | "description" | "courseId" | "activeVideoId">>
  ): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>("/api/youtube/playlists", {
      method: "POST",
      body: JSON.stringify({ id: playlistId, ...patch }),
    });
    return res.playlist;
  }

  public async deletePlaylist(id: string): Promise<boolean> {
    const res = await apiRequest<{ ok: true; deleted: boolean }>(
      `/api/youtube/playlists/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    return Boolean(res.deleted);
  }

  public async generatePlaylist(
    input: GeneratePlaylistInput,
    onProgress?: (progress: PlaylistGenerationStageProgress) => void
  ): Promise<{
    playlist: YouTubePlaylist;
    usedOllama: boolean;
    ollamaModel: string | null;
    plannerNote: string;
    mode?: PlaylistGenerationMode;
    aiCallsUsed?: number;
    stagesCompleted?: string[];
  }> {
    const jobId = `ytjob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let polling = true;
    const pollLoop = async () => {
      while (polling) {
        try {
          const st = await apiRequest<{ ok: true; progress: PlaylistGenerationStageProgress | null }>(
            `/api/youtube/playlist/generate-status/${encodeURIComponent(jobId)}`
          );
          if (st.progress) {
            onProgress?.(st.progress);
            eventBus.emit("youtube:generation-progress", st.progress, "youtube-studio-client");
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 600));
      }
    };
    const pollPromise = pollLoop();
    try {
      return await apiRequest("/api/youtube/playlist/generate", {
        method: "POST",
        body: JSON.stringify({ ...input, jobId }),
      });
    } finally {
      polling = false;
      await Promise.race([pollPromise, new Promise((r) => setTimeout(r, 50))]);
    }
  }

  public async importPlaylist(playlistInput: string, courseId?: string | null): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>("/api/youtube/playlist/import", {
      method: "POST",
      body: JSON.stringify({ playlistInput, courseId: courseId || null }),
    });
    return res.playlist;
  }

  public async exportPlaylistToAccount(
    playlist: YouTubePlaylist,
    privacyStatus: "private" | "unlisted" | "public" = "private"
  ): Promise<{
    cancelled?: boolean;
    playlist?: YouTubePlaylist;
    youtubePlaylistId?: string;
    youtubePlaylistUrl?: string;
    insertedCount?: number;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to export playlists to your YouTube account.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const confirmed = await googleConfirmManager.requestConfirmation({
      service: "YouTube",
      actionLabel: `Export playlist (${privacyStatus}) to your YouTube account`,
      targetTitle: playlist.title,
      affectedCount: playlist.items.length,
      details: [
        `Creates a new ${privacyStatus} playlist on your Google YouTube channel`,
        `Adds ${playlist.items.length} study video${playlist.items.length === 1 ? "" : "s"} in current order`,
      ],
    });

    if (!confirmed) {
      return { cancelled: true };
    }

    return apiRequest("/api/youtube/playlist/export", {
      method: "POST",
      body: JSON.stringify({
        playlistId: playlist.id,
        title: playlist.title,
        description: playlist.description,
        privacyStatus,
      }),
    });
  }

  public async addItemToPlaylist(
    playlistId: string,
    payload: { video?: YouTubeVideoResult; videoId?: string; sectionLabel?: string }
  ): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/items`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return res.playlist;
  }

  public async removeItemFromPlaylist(playlistId: string, itemId: string): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    );
    return res.playlist;
  }

  public async reorderItems(playlistId: string, orderedItemIds: string[]): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/reorder`,
      {
        method: "PUT",
        body: JSON.stringify({ orderedItemIds }),
      }
    );
    return res.playlist;
  }

  public async updateItemProgress(
    playlistId: string,
    itemId: string,
    patch: {
      lastPositionSeconds?: number;
      completed?: boolean;
      studyNotes?: string;
      feedback?: "helpful" | "too_easy" | "too_hard" | null;
      feedbackNote?: string;
      watchSeconds?: number;
    }
  ): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}/progress`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    );

    if (patch.feedback || patch.completed === true) {
      const targetItem = res.playlist.items?.find((it) => it.id === itemId);
      if (targetItem) {
        const memoryContent = patch.feedback
          ? `Student marked YouTube lecture "${targetItem.title}" (${res.playlist.topic || res.playlist.title}) as ${patch.feedback.replace("_", " ")}.`
          : `Student completed YouTube lecture "${targetItem.title}" in playlist "${res.playlist.title}".`;
        void aiMemoryManager.proposeMemory({
          type: patch.feedback ? "preference" : "course",
          content: memoryContent,
          scope: res.playlist.courseId ? "course" : "user",
          courseId: res.playlist.courseId || null,
          autoApprove: true,
        });
      }
    }

    return res.playlist;
  }

  public async extendPlaylist(
    playlistId: string,
    options?: { maxNewVideos?: number; useOllama?: boolean }
  ): Promise<{
    playlist: YouTubePlaylist;
    addedCount: number;
    usedOllama: boolean;
    nextFocus: string;
    adaptiveReason: string;
  }> {
    return apiRequest(`/api/youtube/playlists/${encodeURIComponent(playlistId)}/extend`, {
      method: "POST",
      body: JSON.stringify({
        maxNewVideos: options?.maxNewVideos ?? 3,
        useOllama: options?.useOllama !== false,
      }),
    });
  }

  public async addBookmark(
    playlistId: string,
    payload: { videoId: string; timestampSeconds: number; label: string; note?: string }
  ): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/bookmarks`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return res.playlist;
  }

  public async deleteBookmark(playlistId: string, bookmarkId: string): Promise<YouTubePlaylist> {
    const res = await apiRequest<{ ok: true; playlist: YouTubePlaylist }>(
      `/api/youtube/playlists/${encodeURIComponent(playlistId)}/bookmarks/${encodeURIComponent(bookmarkId)}`,
      { method: "DELETE" }
    );
    return res.playlist;
  }

  // --- FOUNDRY INTEGRATIONS (Zero Fake Stubs) ---

  public async askPrimaryAIChat(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    bookmarks: YouTubeVideoBookmark[];
    promptText?: string;
  }) {
    educationControllerAdapter.openAI();
    const watchUrl = getSafeYouTubeWatchUrl(params.activeItem.videoId);
    const bookmarkLines =
      params.bookmarks.length > 0
        ? params.bookmarks
            .map((b) => `- [${formatSeconds(b.timestampSeconds)}] ${b.label}${b.note ? `: ${b.note}` : ""}`)
            .join("\n")
        : "None yet.";

    const attachmentContent = [
      `Playlist: ${params.playlist.title}${params.playlist.courseId ? ` (${params.playlist.courseId})` : ""}`,
      `Video: ${params.activeItem.title} — ${params.activeItem.channelTitle} (${formatSeconds(params.activeItem.durationSeconds)})`,
      `URL: ${watchUrl}`,
      `Current Position: ${formatSeconds(params.activeItem.lastPositionSeconds)}`,
      params.activeItem.studyNotes ? `Student Study Notes:\n${params.activeItem.studyNotes}` : "",
      `Timestamped Bookmarks:\n${bookmarkLines}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const prompt =
      params.promptText ||
      `Help me study "${params.activeItem.title}" from my playlist "${params.playlist.title}". Summarize the key concepts I should master based on my notes/bookmarks and give me 3 check-your-understanding questions.`;

    return foundryAIService.sendMessage({
      text: prompt,
      attachments: [
        {
          id: `ctx_yt_${params.activeItem.videoId}_${Date.now()}`,
          kind: "note",
          title: `YouTube Video: ${params.activeItem.title}`,
          subtitle: `${params.activeItem.channelTitle} · ${formatSeconds(params.activeItem.durationSeconds)}`,
          content: attachmentContent,
          removable: true,
        },
      ],
    });
  }

  public async saveToKnowledgeBase(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    bookmarks: YouTubeVideoBookmark[];
  }) {
    const courseId = params.playlist.courseId || sharedContextManager.getContext().activeCourseId || null;
    const watchUrl = getSafeYouTubeWatchUrl(params.activeItem.videoId);
    const markdown = [
      `# ${params.activeItem.title}`,
      ``,
      `- **Course:** ${courseId || "General"}`,
      `- **Playlist:** ${params.playlist.title}`,
      `- **Channel:** ${params.activeItem.channelTitle}`,
      `- **Duration:** ${formatSeconds(params.activeItem.durationSeconds)}`,
      `- **Source:** ${watchUrl}`,
      ``,
      `## Study Notes`,
      params.activeItem.studyNotes.trim() || "_No study notes recorded yet._",
      ``,
      `## Timestamped Bookmarks`,
      params.bookmarks.length > 0
        ? params.bookmarks
            .map((b) => `- **[${formatSeconds(b.timestampSeconds)}]** ${b.label}${b.note ? ` — ${b.note}` : ""}`)
            .join("\n")
        : "_No bookmarks saved._",
    ].join("\n");

    const doc = await sharedDatabaseClient.upsertDocument({
      name: `Video Notes - ${params.activeItem.title.slice(0, 70)}.md`,
      sourceType: "course_note",
      mimeType: "text/markdown",
      courseId,
      sourceUrl: watchUrl,
      extractedText: markdown,
      summary: `Study notes and ${params.bookmarks.length} bookmarks from "${params.activeItem.title}" (${params.activeItem.channelTitle}).`,
      tags: ["youtube-studio", params.playlist.topic || "video-notes"].filter(Boolean),
    });

    if (!doc) throw new Error("Failed to save study notes to Knowledge Base.");
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { documentId: doc.id }, "youtube-learning-studio");
    return doc;
  }

  public async createFlashcardsFromVideo(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    bookmarks: YouTubeVideoBookmark[];
  }): Promise<{ deckId: string; cardCount: number }> {
    const courseId = params.playlist.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    const deckRes = await apiRequest<{ ok: true; deck: { id: string } }>("/api/academic/flashcards/decks", {
      method: "POST",
      body: JSON.stringify({
        courseId,
        title: `${params.activeItem.title.slice(0, 75)} (Video Deck)`,
        description: `Flashcards created from YouTube Learning Studio playlist "${params.playlist.title}".`,
        tags: ["youtube-studio", courseId].filter(Boolean),
      }),
    });

    const cardsToCreate: Array<{ front: string; back: string; hint?: string }> = [];

    for (const bm of params.bookmarks) {
      cardsToCreate.push({
        front: `${bm.label} (${params.activeItem.title} @ ${formatSeconds(bm.timestampSeconds)})`,
        back: bm.note.trim() || `Review segment at ${formatSeconds(bm.timestampSeconds)} in "${params.activeItem.title}".`,
        hint: `Timestamp ${formatSeconds(bm.timestampSeconds)}`,
      });
    }

    const noteLines = params.activeItem.studyNotes
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 4);
    for (const line of noteLines.slice(0, 8)) {
      const colonIdx = line.indexOf(":");
      if (colonIdx > 2 && colonIdx < 60) {
        cardsToCreate.push({
          front: line.slice(0, colonIdx).replace(/^[-*]\s*/, "").trim(),
          back: line.slice(colonIdx + 1).trim(),
          hint: params.activeItem.title.slice(0, 50),
        });
      } else {
        cardsToCreate.push({
          front: `Key takeaway from ${params.activeItem.title.slice(0, 55)}`,
          back: line.replace(/^[-*]\s*/, ""),
          hint: params.activeItem.channelTitle,
        });
      }
    }

    if (cardsToCreate.length === 0) {
      cardsToCreate.push({
        front: `Core topic covered in "${params.activeItem.title}"`,
        back:
          params.activeItem.description?.slice(0, 260) ||
          `Video lecture by ${params.activeItem.channelTitle} (${formatSeconds(params.activeItem.durationSeconds)}).`,
        hint: params.playlist.topic || courseId,
      });
    }

    for (const card of cardsToCreate.slice(0, 15)) {
      await apiRequest("/api/academic/flashcards", {
        method: "POST",
        body: JSON.stringify({
          deckId: deckRes.deck.id,
          front: card.front,
          back: card.back,
          hint: card.hint,
          sourceRef: getSafeYouTubeWatchUrl(params.activeItem.videoId),
        }),
      });
    }

    return { deckId: deckRes.deck.id, cardCount: Math.min(15, cardsToCreate.length) };
  }

  public async addToFinalsStudyGuide(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    bookmarks: YouTubeVideoBookmark[];
  }) {
    const courseId = params.playlist.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    const watchUrl = getSafeYouTubeWatchUrl(params.activeItem.videoId);
    const sections = [
      {
        title: params.activeItem.sectionLabel || "Video Review Module",
        items: [
          `Watch: ${params.activeItem.title} (${formatSeconds(params.activeItem.durationSeconds)}) — ${watchUrl}`,
          ...params.bookmarks.map(
            (b) => `[${formatSeconds(b.timestampSeconds)}] ${b.label}${b.note ? ` — ${b.note}` : ""}`
          ),
        ],
        notes: params.activeItem.studyNotes || "",
      },
    ];

    const res = await apiRequest<{ ok: true; studyGuide: { id: string; title: string } }>(
      "/api/academic/study-guides",
      {
        method: "POST",
        body: JSON.stringify({
          courseId,
          title: `${params.playlist.title} — Study Guide`,
          content: [
            `Playlist Topic: ${params.playlist.topic || params.playlist.title}`,
            `Featured Video: ${params.activeItem.title} (${watchUrl})`,
            params.activeItem.studyNotes ? `Notes:\n${params.activeItem.studyNotes}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
          sections,
          sourceDocumentIds: params.playlist.sourceDocIds || [],
        }),
      }
    );
    return res.studyGuide;
  }

  public async scheduleInPlanner(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    dueDate?: string;
  }) {
    const courseId = params.playlist.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    const task = await sharedDatabaseClient.upsertTask({
      courseId,
      title: `Watch & review: ${params.activeItem.title.slice(0, 70)} (${formatSeconds(params.activeItem.durationSeconds)})`,
      status: params.activeItem.completed ? "completed" : "pending",
      priority: params.playlist.examPrep ? "high" : "medium",
      dueDate: params.dueDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    });
    if (!task) throw new Error("Failed to add study block to Student Planner.");
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { taskId: task.id }, "youtube-learning-studio");
    return task;
  }

  public async createTimestampedStickyNote(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    timestampSeconds: number;
    bookmarks: YouTubeVideoBookmark[];
  }) {
    const courseId = params.playlist.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    const ts = Math.max(0, Math.floor(params.timestampSeconds || 0));
    const tsLabel = formatSeconds(ts);
    const watchUrl = `${getSafeYouTubeWatchUrl(params.activeItem.videoId)}&t=${ts}s`;
    const title = `[${tsLabel}] ${params.activeItem.title.slice(0, 65)}`;
    const lines = [
      `Video: ${params.activeItem.title} (${params.activeItem.channelTitle})`,
      `Course: ${courseId} · Playlist: ${params.playlist.title}`,
      `Timestamp URL: ${watchUrl}`,
      "",
      params.activeItem.studyNotes.trim() || `Captured checkpoint at ${tsLabel}.`,
    ];
    if (params.bookmarks.length > 0) {
      lines.push(
        "",
        "Bookmarks:",
        ...params.bookmarks.slice(0, 6).map((b) => `- [${formatSeconds(b.timestampSeconds)}] ${b.label}`)
      );
    }
    const content = lines.join("\n");

    const noteRes = await apiRequest<{ ok: true; note: { id: string; title: string } }>("/api/academic/notes", {
      method: "POST",
      body: JSON.stringify({
        courseId,
        playlistId: params.playlist.id,
        videoId: params.activeItem.videoId,
        timestampSeconds: ts,
        color: "#b4e4f8",
        title,
        content,
        format: "markdown",
        tags: ["youtube-studio", "timestamped", params.activeItem.videoId],
      }),
    });

    window.dispatchEvent(
      new CustomEvent("foundry:youtube-create-sticky-note", {
        detail: {
          id: noteRes.note.id,
          title,
          content,
          category: courseId,
          color: "#b4e4f8",
          keycaps: [tsLabel, "YouTube"],
          openPanel: true,
        },
      })
    );
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { noteId: noteRes.note.id }, "youtube-learning-studio");
    return noteRes.note;
  }

  public sendToWhiteboard(params: {
    playlist: YouTubePlaylist;
    activeItem: YouTubePlaylistItem;
    bookmarks: YouTubeVideoBookmark[];
  }) {
    const watchUrl = getSafeYouTubeWatchUrl(params.activeItem.videoId);
    const lines = [
      `🎬 ${params.activeItem.title}`,
      `${params.activeItem.channelTitle} · ${formatSeconds(params.activeItem.durationSeconds)}`,
      watchUrl,
    ];
    if (params.activeItem.studyNotes.trim()) {
      lines.push("", params.activeItem.studyNotes.trim().slice(0, 320));
    }
    if (params.bookmarks.length > 0) {
      lines.push(
        "",
        "Bookmarks:",
        ...params.bookmarks.slice(0, 5).map((b) => `• [${formatSeconds(b.timestampSeconds)}] ${b.label}`)
      );
    }

    window.dispatchEvent(
      new CustomEvent("foundry:youtube-insert-whiteboard", {
        detail: {
          title: params.activeItem.title,
          content: lines.join("\n"),
          youtubeUrl: watchUrl,
          courseId: params.playlist.courseId,
        },
      })
    );
  }

  // =========================================================================
  // LEARNING TASKS & GOOGLE TASKS INTEGRATION
  // =========================================================================

  public async fetchTasks(courseId?: string): Promise<AcademicTask[]> {
    return sharedDatabaseClient.fetchTasks(courseId);
  }

  public async createTask(params: {
    title: string;
    courseId?: string;
    assignmentId?: string;
    priority?: "low" | "medium" | "high";
    dueDate?: string;
    status?: "pending" | "completed";
  }): Promise<AcademicTask> {
    const task = await sharedDatabaseClient.upsertTask({
      title: params.title,
      courseId: params.courseId || sharedContextManager.getContext().activeCourseId || undefined,
      assignmentId: params.assignmentId,
      priority: params.priority || "medium",
      status: params.status || "pending",
      dueDate: params.dueDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    });
    if (!task) throw new Error("Failed to create academic task");
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { taskId: task.id }, "youtube-learning-studio");
    return task;
  }

  public async updateTaskStatus(id: string, status: "pending" | "completed"): Promise<AcademicTask | null> {
    const res = await apiRequest<{ ok: true; task: AcademicTask }>(
      `/api/academic/tasks/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { taskId: id }, "youtube-learning-studio");
    return res.task;
  }

  public async deleteTask(id: string): Promise<boolean> {
    const res = await apiRequest<{ ok: true; deleted: boolean }>(
      `/api/academic/tasks/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { taskId: id }, "youtube-learning-studio");
    return Boolean(res.deleted);
  }

  public async syncTaskToGoogleTasks(task: {
    id?: string;
    title: string;
    notes?: string;
    dueDate?: string;
    externalGoogleTaskId?: string;
  }): Promise<{ ok: boolean; taskId?: string; error?: string }> {
    if (!googleOAuthManager.getState().connected) {
      throw new Error("Sign in with Google first to synchronize tasks with Google Tasks.");
    }
    if (task.externalGoogleTaskId) {
      return { ok: true, taskId: task.externalGoogleTaskId };
    }
    const res = await googleWorkspaceService.createTask(task.title, task.notes, task.dueDate);
    if (res.ok && res.taskId && task.id) {
      try {
        await apiRequest(`/api/academic/tasks/${encodeURIComponent(task.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ externalGoogleTaskId: res.taskId }),
        });
      } catch {}
    }
    return res;
  }

  public async importGoogleTasks(): Promise<{ ok: boolean; count: number; error?: string }> {
    if (!googleOAuthManager.getState().connected) {
      throw new Error("Sign in with Google first to access your Google Tasks.");
    }
    const res = await googleWorkspaceService.listTasks("@default", true);
    if (!res.ok) return { ok: false, count: 0, error: res.error };

    let importedCount = 0;
    const activeCourseId = sharedContextManager.getContext().activeCourseId || undefined;

    for (const gt of res.tasks || []) {
      if (gt.title) {
        await sharedDatabaseClient.upsertTask({
          title: gt.title,
          courseId: activeCourseId,
          externalGoogleTaskId: gt.id || undefined,
          status: gt.status === "completed" ? "completed" : "pending",
          dueDate: gt.due ? gt.due.slice(0, 10) : undefined,
          priority: "medium",
        });
        importedCount++;
      }
    }

    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { importedTasks: importedCount }, "youtube-learning-studio");
    return { ok: true, count: importedCount };
  }

  public async scheduleVideoSessionInCalendar(params: {
    summary: string;
    description?: string;
    startTime: string; // ISO string
    durationMinutes?: number;
    videoUrl?: string;
  }): Promise<{ ok: boolean; eventId?: string; htmlLink?: string; error?: string }> {
    if (!googleOAuthManager.getState().connected) {
      throw new Error("Sign in with Google first to schedule learning sessions in Google Calendar.");
    }
    const duration = params.durationMinutes || 45;
    const start = new Date(params.startTime);
    const end = new Date(start.getTime() + duration * 60000);

    const descParts = [
      params.description || "Foundry YouTube Learning Studio Study Session",
      params.videoUrl ? `Video Link: ${params.videoUrl}` : "",
      "Planned in Foundry Education Studio",
    ].filter(Boolean);

    return googleWorkspaceService.createCalendarEvent({
      summary: params.summary,
      description: descParts.join("\n\n"),
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    });
  }

  // =========================================================================
  // LEARNING NOTES & GOOGLE KEEP INTEGRATION
  // =========================================================================

  public async fetchNotes(courseId?: string): Promise<AcademicNote[]> {
    const res = await apiRequest<{ ok: true; notes: AcademicNote[] }>(
      courseId ? `/api/academic/notes?courseId=${encodeURIComponent(courseId)}` : "/api/academic/notes"
    );
    return res.notes || [];
  }

  public async createNote(params: {
    id?: string;
    title: string;
    content: string;
    courseId?: string;
    playlistId?: string;
    videoId?: string;
    timestampSeconds?: number;
    color?: string;
    format?: "plain" | "markdown" | "html";
    tags?: string[];
  }): Promise<AcademicNote> {
    const res = await apiRequest<{ ok: true; note: AcademicNote }>("/api/academic/notes", {
      method: "POST",
      body: JSON.stringify({
        id: params.id,
        title: params.title,
        content: params.content,
        courseId: params.courseId || sharedContextManager.getContext().activeCourseId || undefined,
        playlistId: params.playlistId,
        videoId: params.videoId,
        timestampSeconds: params.timestampSeconds,
        color: params.color,
        format: params.format || "markdown",
        tags: params.tags || [],
      }),
    });
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { noteId: res.note.id }, "youtube-learning-studio");
    return res.note;
  }

  public async deleteNote(id: string): Promise<boolean> {
    const res = await apiRequest<{ ok: true; deleted: boolean }>(
      `/api/academic/notes/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    eventBus.emit(FOUNDRY_EVENTS.STORAGE_STATE_CHANGED, { noteId: id }, "youtube-learning-studio");
    return Boolean(res.deleted);
  }

  public async convertNoteToTask(note: {
    title: string;
    content: string;
    courseId?: string;
    priority?: "low" | "medium" | "high";
    dueDate?: string;
  }): Promise<AcademicTask> {
    const task = await this.createTask({
      title: `Action: ${note.title.slice(0, 80)}`,
      courseId: note.courseId,
      priority: note.priority || "medium",
      dueDate: note.dueDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    });
    return task;
  }

  public async backupNotesToGoogleDrive(params: {
    notes: AcademicNote[];
    title?: string;
  }): Promise<{ ok: boolean; documentId?: string; url?: string; error?: string }> {
    if (!googleOAuthManager.getState().connected) {
      throw new Error("Sign in with Google first to backup your notes to Google Drive.");
    }
    const docTitle = params.title || `Foundry Study Notes Backup — ${new Date().toLocaleDateString()}`;
    const sections = params.notes.map((n) => ({
      heading: n.title,
      content: `${n.content}\nTags: ${(n.tags || []).join(", ") || "None"} · Created: ${new Date(n.createdAt).toLocaleString()}`,
    }));

    return googleWorkspaceService.createDoc(docTitle, undefined, sections);
  }

  public tearOutStickyNote(params: {
    title: string;
    content: string;
    color?: string;
    category?: string;
    keycaps?: string[];
  }): void {
    window.dispatchEvent(
      new CustomEvent("foundry:youtube-create-sticky-note", {
        detail: {
          title: params.title,
          content: params.content,
          category: params.category || "CS-304",
          color: params.color || "#b4e4f8",
          keycaps: params.keycaps || ["YouTube"],
          openPanel: true,
        },
      })
    );
  }

  // =========================================================================
  // AI LEARNING ASSISTANCE (LOCAL OLLAMA ENGINE)
  // =========================================================================

  public async aiGenerateTasksFromCurriculum(params: {
    playlistId?: string;
    courseId?: string | null;
    topic?: string;
    sections?: any[];
    items?: any[];
  }): Promise<{ tasks: any[]; usedOllama: boolean; count: number }> {
    return apiRequest("/api/youtube/ai/tasks-from-curriculum", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  public async aiOrganizeNotesByTopic(params: {
    notes: any[];
    courseId?: string | null;
  }): Promise<{ clusters: any[]; usedOllama: boolean }> {
    return apiRequest("/api/youtube/ai/organize-notes", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  public async aiIdentifyFurtherStudy(params: {
    notes: any[];
    tasks: any[];
    playlist?: any;
  }): Promise<{ topics: string[]; suggestions: string[]; recommendedSearchQuery: string; usedOllama: boolean }> {
    return apiRequest("/api/youtube/ai/identify-further-study", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  public async aiCreateChecklistFromNotes(params: {
    notes: any[];
    courseId?: string | null;
    playlistId?: string;
  }): Promise<{ tasks: any[]; count: number }> {
    return apiRequest("/api/youtube/ai/create-checklist-from-notes", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  public async aiGenerateFollowUpPlaylist(params: {
    unfinishedTasks: string[];
    topics: string[];
    courseId?: string | null;
    difficulty?: string;
  }): Promise<{ playlist: YouTubePlaylist }> {
    return apiRequest("/api/youtube/ai/follow-up-playlist", {
      method: "POST",
      body: JSON.stringify(params),
    });
  }

  // =========================================================================
  // PHASE 4 — GOOGLE WORKSPACE ECOSYSTEM & OPTIONAL KEEP PROBE
  // =========================================================================

  public async loadClassroomCoursesAndWork(): Promise<{
    courses: Array<{ id: string; name: string; section?: string }>;
    courseworkByCourse: Record<
      string,
      Array<{ id: string; title: string; description?: string; dueDate?: string }>
    >;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to load Google Classroom courses and coursework.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const coursesRes = await googleWorkspaceService.listClassroomCourses();
    if (!coursesRes.ok) {
      throw new Error(coursesRes.error || "Failed to load Google Classroom courses.");
    }

    const activeCourses = (coursesRes.courses || []).slice(0, 6).map((c: any) => ({
      id: String(c.id),
      name: String(c.name || "Untitled Course"),
      section: c.section ? String(c.section) : undefined,
    }));

    const courseworkByCourse: Record<
      string,
      Array<{ id: string; title: string; description?: string; dueDate?: string }>
    > = {};

    await Promise.all(
      activeCourses.map(async (c) => {
        const cwRes = await googleWorkspaceService.listClassroomCourseWork(c.id);
        if (cwRes.ok) {
          courseworkByCourse[c.id] = (cwRes.courseWork || []).slice(0, 12).map((item: any) => {
            const d = item.dueDate;
            const dueDate =
              d && d.year && d.month && d.day
                ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`
                : undefined;
            return {
              id: String(item.id),
              title: String(item.title || "Coursework"),
              description: item.description ? String(item.description) : undefined,
              dueDate,
            };
          });
        } else {
          courseworkByCourse[c.id] = [];
        }
      })
    );

    return { courses: activeCourses, courseworkByCourse };
  }

  public async findNextFreeCalendarSlot(
    dateStr: string,
    durationMinutes = 45,
    preferredTime = "16:00"
  ): Promise<{
    ok: boolean;
    hasConflict: boolean;
    conflicts: Array<{ summary: string; start: string; end: string }>;
    suggestedStartTime?: string;
    error?: string;
  }> {
    if (!googleOAuthManager.getState().connected) {
      return {
        ok: false,
        hasConflict: false,
        conflicts: [],
        error: "Sign in with Google first to inspect Calendar availability.",
      };
    }

    const dayStart = new Date(`${dateStr}T00:00:00`);
    const dayEnd = new Date(`${dateStr}T23:59:59`);
    if (Number.isNaN(dayStart.getTime()) || Number.isNaN(dayEnd.getTime())) {
      return { ok: false, hasConflict: false, conflicts: [], error: "Invalid schedule date." };
    }

    const evRes = await googleWorkspaceService.listCalendarEvents(
      30,
      "primary",
      dayStart.toISOString()
    );
    if (!evRes.ok) {
      return {
        ok: false,
        hasConflict: false,
        conflicts: [],
        error: evRes.error || "Failed to read Google Calendar events.",
      };
    }

    const busyIntervals: Array<{ summary: string; startMs: number; endMs: number; start: string; end: string }> = [];
    for (const ev of evRes.events || []) {
      const startRaw = ev.start?.dateTime || (ev.start?.date ? `${ev.start.date}T00:00:00` : null);
      const endRaw = ev.end?.dateTime || (ev.end?.date ? `${ev.end.date}T23:59:59` : null);
      if (!startRaw || !endRaw) continue;
      const startMs = new Date(startRaw).getTime();
      const endMs = new Date(endRaw).getTime();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
      if (endMs <= dayStart.getTime() || startMs >= dayEnd.getTime()) continue;
      busyIntervals.push({
        summary: String(ev.summary || "Busy"),
        startMs,
        endMs,
        start: startRaw,
        end: endRaw,
      });
    }

    const durationMs = Math.max(15, durationMinutes) * 60000;
    const candidateStartMs = new Date(`${dateStr}T${preferredTime}:00`).getTime();
    const candidateEndMs = candidateStartMs + durationMs;

    const overlapping = busyIntervals
      .filter((b) => b.startMs < candidateEndMs && b.endMs > candidateStartMs)
      .map((b) => ({ summary: b.summary, start: b.start, end: b.end }));

    if (overlapping.length === 0) {
      return {
        ok: true,
        hasConflict: false,
        conflicts: [],
        suggestedStartTime: preferredTime,
      };
    }

    // Scan 09:00..21:00 in 30-min increments for first free slot
    let suggestedStartTime: string | undefined;
    for (let minutes = 9 * 60; minutes <= 21 * 60 - durationMinutes; minutes += 30) {
      const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
      const mm = String(minutes % 60).padStart(2, "0");
      const slotStart = new Date(`${dateStr}T${hh}:${mm}:00`).getTime();
      const slotEnd = slotStart + durationMs;
      const clash = busyIntervals.some((b) => b.startMs < slotEnd && b.endMs > slotStart);
      if (!clash) {
        suggestedStartTime = `${hh}:${mm}`;
        break;
      }
    }

    return {
      ok: true,
      hasConflict: true,
      conflicts: overlapping,
      suggestedStartTime,
    };
  }

  public async exportPlaylistToGoogleDoc(playlist: YouTubePlaylist): Promise<{
    ok: boolean;
    cancelled?: boolean;
    documentId?: string;
    title?: string;
    url?: string;
    error?: string;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to export a study guide to Google Docs.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const confirmed = await googleConfirmManager.requestConfirmation({
      service: "Docs",
      actionLabel: "Create a Google Docs Study Guide from playlist",
      targetTitle: `${playlist.title} — Study Guide`,
      affectedCount: playlist.items.length,
      details: [
        `Includes ${playlist.items.length} study video modules, clickable YouTube URLs, and notes`,
        `Includes ${(playlist.bookmarks || []).length} timestamped bookmarks`,
      ],
    });
    if (!confirmed) return { ok: false, cancelled: true };

    const sections: Array<{ heading: string; content: string }> = [
      {
        heading: "Course & Learning Objectives",
        content: [
          `Course: ${playlist.courseId || "General"}`,
          `Topic: ${playlist.topic || playlist.title}`,
          `Difficulty: ${playlist.difficulty} · Target Study Time: ${playlist.studyTimeMinutes} min`,
          playlist.objectives ? `Objectives: ${playlist.objectives}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    ];

    if (playlist.outline && playlist.outline.length > 0) {
      sections.push({
        heading: "Curriculum Outline",
        content: playlist.outline
          .map(
            (sec, idx) =>
              `${idx + 1}. ${sec.sectionLabel} (${sec.targetMinutes} min): ${sec.focus}`
          )
          .join("\n"),
      });
    }

    playlist.items.forEach((item, idx) => {
      const watchUrl = getSafeYouTubeWatchUrl(item.videoId);
      const itemBookmarks = (playlist.bookmarks || [])
        .filter((b) => b.videoId === item.videoId)
        .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
      const lines = [
        `Channel: ${item.channelTitle} · Duration: ${formatSeconds(item.durationSeconds)} · Status: ${item.completed ? "Completed" : "Pending"}`,
        item.sectionLabel ? `Curriculum Section: ${item.sectionLabel}` : "",
        `Watch Video: ${watchUrl}`,
        item.studyNotes?.trim() ? `\nStudy Notes:\n${item.studyNotes.trim()}` : "",
        itemBookmarks.length > 0
          ? `\nTimestamped Bookmarks:\n${itemBookmarks
              .map(
                (bm) =>
                  `• [${formatSeconds(bm.timestampSeconds)}] ${bm.label} (${watchUrl}&t=${Math.floor(bm.timestampSeconds)}s)${bm.note ? ` — ${bm.note}` : ""}`
              )
              .join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      sections.push({
        heading: `Module ${idx + 1}: ${item.title}`,
        content: lines,
      });
    });

    return googleWorkspaceService.createDoc(`${playlist.title} — Study Guide`, undefined, sections);
  }

  public async exportPlaylistToGoogleSlides(playlist: YouTubePlaylist): Promise<{
    ok: boolean;
    cancelled?: boolean;
    presentationId?: string;
    title?: string;
    slideCount?: number;
    url?: string;
    error?: string;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to export a slide deck to Google Slides.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const confirmed = await googleConfirmManager.requestConfirmation({
      service: "Slides",
      actionLabel: "Create a Google Slides study deck from playlist",
      targetTitle: `${playlist.title} — Study Deck`,
      affectedCount: playlist.items.length + 1,
      details: [
        `Generates 1 overview slide + ${Math.min(20, playlist.items.length)} video module slides`,
        "Includes curriculum sections, watch links, and student speaker notes",
      ],
    });
    if (!confirmed) return { ok: false, cancelled: true };

    const slides: SlideExportInput[] = [
      {
        title: playlist.title,
        lead: `${playlist.courseId || "Foundry Study"} · ${playlist.difficulty.toUpperCase()} · ${playlist.items.length} Videos`,
        bullets: [
          playlist.objectives || playlist.description || `Topic focus: ${playlist.topic || playlist.title}`,
          ...(playlist.outline || []).slice(0, 4).map((o) => `${o.sectionLabel}: ${o.focus}`),
        ].filter(Boolean),
        notes: `Generated from Foundry YouTube Learning Studio on ${new Date().toLocaleDateString()}.`,
      },
    ];

    for (const item of playlist.items.slice(0, 20)) {
      const watchUrl = getSafeYouTubeWatchUrl(item.videoId);
      const itemBookmarks = (playlist.bookmarks || []).filter((b) => b.videoId === item.videoId);
      slides.push({
        title: item.title.slice(0, 85),
        lead: `${item.channelTitle} · ${formatSeconds(item.durationSeconds)}${item.sectionLabel ? ` · ${item.sectionLabel}` : ""}`,
        bullets: [
          `Watch: ${watchUrl}`,
          `Progress: ${item.completed ? "Completed" : `Last at ${formatSeconds(item.lastPositionSeconds)}`}`,
          ...itemBookmarks.slice(0, 3).map((b) => `[${formatSeconds(b.timestampSeconds)}] ${b.label}`),
        ],
        notes: item.studyNotes?.trim() || item.description?.slice(0, 400) || watchUrl,
      });
    }

    return googleWorkspaceService.createPopulatedPresentation(
      `${playlist.title} — Study Deck`,
      slides
    );
  }

  public async exportPlaylistToGoogleFormQuiz(
    playlist: YouTubePlaylist,
    notes: AcademicNote[] = []
  ): Promise<{
    ok: boolean;
    cancelled?: boolean;
    formId?: string;
    responderUri?: string;
    editUrl?: string;
    questionCount?: number;
    error?: string;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to create a practice quiz in Google Forms.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const questions: QuizQuestionInput[] = [];
    const outline = playlist.outline || [];
    const items = playlist.items || [];

    // Grounded curriculum/video comprehension questions (zero AI tokens)
    items.slice(0, 4).forEach((item, idx) => {
      const otherTitles = items
        .filter((other) => other.id !== item.id)
        .map((other) => other.title.slice(0, 65))
        .slice(0, 3);
      const distractors =
        otherTitles.length >= 2
          ? otherTitles.slice(0, 2)
          : ["Unrelated overview topic", "Skipped supplemental segment"];
      const sectionFocus = outline[idx]?.focus || item.sectionLabel || playlist.topic || playlist.title;
      questions.push({
        prompt: `In module ${idx + 1} focusing on "${sectionFocus.slice(0, 75)}", which lecture covers "${item.title.slice(0, 60)}"?`,
        options: [
          `${item.title.slice(0, 65)} (${item.channelTitle})`,
          ...distractors.map((d) => `${d} (Alternative module)`),
        ],
        correctIndex: 0,
        points: 1,
      });
    });

    // Ground question from student study notes ("Term: definition") if available
    const parsedPairs: Array<{ term: string; def: string }> = [];
    for (const n of notes.slice(0, 6)) {
      const lines = (n.content || "").split(/\r?\n/);
      for (const line of lines) {
        const idx = line.indexOf(":");
        if (idx > 2 && idx < 45 && line.length - idx > 8 && !/^https?$/i.test(line.slice(0, idx).trim())) {
          parsedPairs.push({
            term: line.slice(0, idx).replace(/^[-*]\s*/, "").trim(),
            def: line.slice(idx + 1).trim().slice(0, 90),
          });
        }
      }
    }

    if (parsedPairs.length > 0) {
      const pair = parsedPairs[0];
      questions.push({
        prompt: `Based on your study notes, what best defines "${pair.term}"?`,
        options: [
          pair.def,
          "A deprecated configuration unrelated to this lecture",
          "A standalone runtime warning without architectural impact",
        ],
        correctIndex: 0,
        points: 2,
      });
    }

    if (questions.length < 3) {
      questions.push({
        prompt: `Which learning focus best summarizes the "${playlist.title}" playlist?`,
        options: [
          playlist.topic || playlist.title,
          "Unlisted recreational media",
          "Empty scratch workspace",
        ],
        correctIndex: 0,
        points: 1,
      });
      questions.push({
        prompt: `What is the target difficulty level configured for "${playlist.title}"?`,
        options: [
          playlist.difficulty.charAt(0).toUpperCase() + playlist.difficulty.slice(1),
          playlist.difficulty === "beginner" ? "Advanced" : "Beginner",
          "Unassigned",
        ],
        correctIndex: 0,
        points: 1,
      });
    }

    const trimmedQuestions = questions.slice(0, 6);
    const confirmed = await googleConfirmManager.requestConfirmation({
      service: "Forms",
      actionLabel: "Create a graded practice quiz in Google Forms",
      targetTitle: `${playlist.title} — Practice Quiz`,
      affectedCount: trimmedQuestions.length,
      details: [
        `Creates a Google Forms Quiz with ${trimmedQuestions.length} multiple-choice check questions`,
        "Grounded in your playlist curriculum sections, videos, and saved study notes",
      ],
    });
    if (!confirmed) return { ok: false, cancelled: true };

    return googleWorkspaceService.createQuizForm(
      `${playlist.title} — Practice Quiz`,
      `Self-check practice quiz generated from Foundry YouTube Learning Studio (${playlist.courseId || "General"}).`,
      trimmedQuestions
    );
  }

  public async exportPlaylistToGoogleSheet(playlist: YouTubePlaylist): Promise<{
    ok: boolean;
    cancelled?: boolean;
    spreadsheetId?: string;
    title?: string;
    url?: string;
    error?: string;
  }> {
    if (!googleOAuthManager.getState().connected) {
      throw new YouTubeApiError(
        "Sign in with Google first to export progress tracking to Google Sheets.",
        "YOUTUBE_OAUTH_REQUIRED",
        401
      );
    }

    const confirmed = await googleConfirmManager.requestConfirmation({
      service: "Sheets",
      actionLabel: "Create a Google Sheets progress tracker from playlist",
      targetTitle: `${playlist.title} — Study Log`,
      affectedCount: playlist.items.length,
      details: [
        `Exports ${playlist.items.length} playlist items with duration, watch seconds, completion, and feedback`,
      ],
    });
    if (!confirmed) return { ok: false, cancelled: true };

    const rows: any[][] = [
      ["#", "Section", "Video Title", "Channel", "Duration", "Watched (s)", "Completed", "Feedback", "Watch URL"],
      ...playlist.items.map((item, idx) => [
        idx + 1,
        item.sectionLabel || `Module ${idx + 1}`,
        item.title,
        item.channelTitle,
        formatSeconds(item.durationSeconds),
        Math.floor(item.watchSeconds || item.lastPositionSeconds || 0),
        item.completed ? "Yes" : "No",
        item.feedback ? item.feedback.replace("_", " ") : "",
        getSafeYouTubeWatchUrl(item.videoId),
      ]),
    ];

    return googleWorkspaceService.createSpreadsheet(`${playlist.title} — Study Log`, rows);
  }

  public async probeGoogleKeepOptional(): Promise<{
    available: boolean;
    noteCount?: number;
    fallback: "sqlite_sticky_notes";
    message: string;
  }> {
    const token = googleOAuthManager.getAccessToken();
    const state = googleOAuthManager.getState();
    if (!token || !state.connected) {
      return {
        available: false,
        fallback: "sqlite_sticky_notes",
        message: "Google account not signed in. Using local SQLite Sticky Notes + Drive backup.",
      };
    }

    try {
      const resp = await fetch("https://keep.googleapis.com/v1/notes?pageSize=5", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const count = Array.isArray(data?.notes) ? data.notes.length : 0;
        return {
          available: true,
          noteCount: count,
          fallback: "sqlite_sticky_notes",
          message: `Google Keep API reachable (${count} recent notes found).`,
        };
      }
      return {
        available: false,
        fallback: "sqlite_sticky_notes",
        message: `Google Keep API returned HTTP ${resp.status} (requires Google Workspace Enterprise scope). Using local SQLite Sticky Notes + Google Docs backup.`,
      };
    } catch {
      return {
        available: false,
        fallback: "sqlite_sticky_notes",
        message: "Google Keep API unavailable; local SQLite Sticky Notes + Google Docs backup remain active.",
      };
    }
  }
}

export const youtubeStudioClient = new YouTubeStudioClientService();

