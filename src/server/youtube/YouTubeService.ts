/**
 * Foundry YouTube Learning Studio — Server Service
 * Handles real YouTube Data API v3 queries, batch video metadata hydration,
 * policy-compliant SQLite TTL caching, playlist import/export, and optional
 * local Ollama outline/sequence planning (never falls back to Gemini or paid AI).
 */
import crypto from "node:crypto";
import {
  sharedDatabase,
  YouTubeOutlineSection,
  YouTubePlaylistItemRecord,
  YouTubePlaylistRecord,
} from "../database/SharedDatabase";
import { ollamaAdapter, validateOllamaBaseUrl } from "../ai/OllamaAdapter";
import { aiStore } from "../ai/AIConversationStore";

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

export interface YouTubeServiceError {
  ok: false;
  code:
    | "YOUTUBE_CREDENTIALS_REQUIRED"
    | "YOUTUBE_OAUTH_REQUIRED"
    | "INVALID_INPUT"
    | "NOT_FOUND"
    | "YOUTUBE_API_ERROR";
  status: number;
  error: string;
}

const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";
const CACHE_TTL_SEARCH_MS = 10 * 60 * 1000;
const CACHE_TTL_VIDEO_MS = 60 * 60 * 1000;
const CACHE_TTL_PLAYLIST_MS = 30 * 60 * 1000;

const inflightRequests = new Map<string, Promise<any>>();
const generationJobs = new Map<string, PlaylistGenerationStageProgress>();

const quotaStats = {
  apiRequests: 0,
  estimatedQuotaUnits: 0,
  cacheHits: 0,
  cacheMisses: 0,
  byEndpoint: {} as Record<string, { calls: number; units: number }>,
};

function getEndpointQuotaCost(endpointPath: string, method: "GET" | "POST" = "GET"): number {
  if (endpointPath === "search") return 100;
  if (endpointPath === "playlists" && method === "POST") return 50;
  if (endpointPath === "playlistItems" && method === "POST") return 50;
  return 1;
}

function sha256Key(prefix: string, input: string): string {
  return `${prefix}:${crypto.createHash("sha256").update(input).digest("hex").slice(0, 32)}`;
}

export function parseIsoDurationToSeconds(iso: string): number {
  if (!iso || typeof iso !== "string") return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export function extractYouTubeVideoId(input: string): string | null {
  const raw = (input || "").trim();
  if (!raw) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && ["embed", "shorts", "live"].includes(parts[0])) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractYouTubePlaylistId(input: string): string | null {
  const raw = (input || "").trim();
  if (!raw) return null;
  if (/^(PL|UU|LL|RD|OL|FL)[a-zA-Z0-9_-]{10,}$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    const listId = u.searchParams.get("list");
    if (listId && /^[a-zA-Z0-9_-]{10,}$/.test(listId)) return listId;
  } catch {
    return null;
  }
  return null;
}

function getBestThumbnail(thumbs: any): string {
  if (!thumbs || typeof thumbs !== "object") return "";
  return (
    thumbs.high?.url ||
    thumbs.medium?.url ||
    thumbs.default?.url ||
    thumbs.standard?.url ||
    ""
  );
}

function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader || typeof authHeader !== "string") return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return null;
  const token = trimmed.slice(7).trim();
  return token.length > 10 ? token : null;
}

function getServerApiKey(): string | null {
  const key = (process.env.YOUTUBE_API_KEY || "").trim();
  return key && key !== "MY_YOUTUBE_API_KEY" ? key : null;
}

async function callYouTubeApi(
  endpointPath: string,
  params: Record<string, string | number | undefined>,
  options: {
    bearerToken?: string | null;
    requireOAuth?: boolean;
    method?: "GET" | "POST";
    body?: any;
  } = {}
): Promise<any> {
  const apiKey = getServerApiKey();
  const token = options.bearerToken || null;

  if (options.requireOAuth && !token) {
    const err: YouTubeServiceError = {
      ok: false,
      code: "YOUTUBE_OAUTH_REQUIRED",
      status: 401,
      error: "Sign in with Google and grant YouTube access to import private or export account playlists.",
    };
    throw err;
  }

  if (!token && !apiKey) {
    const err: YouTubeServiceError = {
      ok: false,
      code: "YOUTUBE_CREDENTIALS_REQUIRED",
      status: 400,
      error:
        "YouTube Data API v3 credentials are not configured. Add YOUTUBE_API_KEY on the server or sign in with Google in Account Settings.",
    };
    throw err;
  }

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== "") {
      qs.set(k, String(v));
    }
  }
  // Prefer OAuth bearer token when caller provides one; otherwise attach server API key
  if (!token && apiKey) {
    qs.set("key", apiKey);
  }

  const url = `${YOUTUBE_API_BASE}/${endpointPath}?${qs.toString()}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const resp = await fetch(url, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!resp.ok) {
    const errPayload = await resp.json().catch(() => ({}));
    const apiMessage =
      errPayload?.error?.message ||
      `YouTube Data API returned HTTP ${resp.status}`;

    // If OAuth token failed with 401/403 on a public read and server API key exists, retry cleanly with server key
    if (!options.requireOAuth && token && apiKey && (resp.status === 401 || resp.status === 403)) {
      return callYouTubeApi(endpointPath, params, {
        bearerToken: null,
        requireOAuth: false,
        method: options.method,
        body: options.body,
      });
    }

    const err: YouTubeServiceError = {
      ok: false,
      code: "YOUTUBE_API_ERROR",
      status: resp.status === 404 ? 404 : resp.status === 401 || resp.status === 403 ? resp.status : 502,
      error: apiMessage,
    };
    throw err;
  }

  const cost = getEndpointQuotaCost(endpointPath, options.method || "GET");
  quotaStats.apiRequests += 1;
  quotaStats.estimatedQuotaUnits += cost;
  if (!quotaStats.byEndpoint[endpointPath + ":" + (options.method || "GET")]) {
    quotaStats.byEndpoint[endpointPath + ":" + (options.method || "GET")] = { calls: 0, units: 0 };
  }
  quotaStats.byEndpoint[endpointPath + ":" + (options.method || "GET")].calls += 1;
  quotaStats.byEndpoint[endpointPath + ":" + (options.method || "GET")].units += cost;

  if (resp.status === 204) return {};
  return await resp.json();
}

function dedupeInflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightRequests.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn().finally(() => {
    inflightRequests.delete(key);
  });
  inflightRequests.set(key, promise);
  return promise;
}

export class YouTubeService {
  public getStatus(authHeader?: string) {
    const hasServerKey = Boolean(getServerApiKey());
    const hasBearerToken = Boolean(extractBearerToken(authHeader));
    const ollama = aiStore.getOllamaSettings();
    return {
      ok: true,
      hasServerApiKey: hasServerKey,
      hasUserOAuthToken: hasBearerToken,
      canQueryYouTube: hasServerKey || hasBearerToken,
      ollamaConfigured: Boolean(ollama.enabled),
      ollamaBaseUrl: ollama.baseUrl,
      ollamaModel: ollama.selectedModel,
      quotaStats: {
        apiRequests: quotaStats.apiRequests,
        estimatedQuotaUnits: quotaStats.estimatedQuotaUnits,
        cacheHits: quotaStats.cacheHits,
        cacheMisses: quotaStats.cacheMisses,
        byEndpoint: { ...quotaStats.byEndpoint },
      },
    };
  }

  /**
   * Batch fetches video metadata (up to 50 IDs per Data API v3 request) using SQLite cache first.
   */
  public async getVideosByIds(
    rawIds: string[],
    authHeader?: string
  ): Promise<YouTubeVideoResult[]> {
    const bearerToken = extractBearerToken(authHeader);
    const uniqueIds = Array.from(
      new Set(rawIds.map((id) => extractYouTubeVideoId(id) || id.trim()).filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id)))
    );
    if (uniqueIds.length === 0) return [];

    const resultsById = new Map<string, YouTubeVideoResult>();
    const missingIds: string[] = [];

    for (const id of uniqueIds) {
      const cached = sharedDatabase.getYouTubeCache<YouTubeVideoResult>(`yt_video:${id}`);
      if (cached) {
        quotaStats.cacheHits += 1;
        resultsById.set(id, cached);
      } else {
        quotaStats.cacheMisses += 1;
        missingIds.push(id);
      }
    }

    // Batch in groups of 50 per YouTube API quota optimization
    // Including statistics,topicDetails costs 0 extra quota units on videos.list (still 1 unit)
    for (let i = 0; i < missingIds.length; i += 50) {
      const batch = missingIds.slice(i, i + 50);
      const batchKey = sha256Key("yt_videos_batch_v2", batch.join(","));
      const data = await dedupeInflight(batchKey, () =>
        callYouTubeApi(
          "videos",
          {
            part: "snippet,contentDetails,status,statistics,topicDetails",
            id: batch.join(","),
          },
          { bearerToken }
        )
      );

      for (const item of data?.items || []) {
        const videoId = String(item.id || "");
        if (!videoId) continue;
        const durationIso = String(item.contentDetails?.duration || "");
        const durationSeconds = parseIsoDurationToSeconds(durationIso);
        const viewCount = Number(item.statistics?.viewCount || 0);
        const likeCount = Number(item.statistics?.likeCount || 0);
        const commentCount = Number(item.statistics?.commentCount || 0);
        const hasCaptions = item.contentDetails?.caption === "true";
        const embeddable = item.status?.embeddable !== false && item.status?.privacyStatus !== "private";
        const title = String(item.snippet?.title || "Untitled Video");
        const description = String(item.snippet?.description || "").slice(0, 800);

        // Deterministic educational quality score (0-100) using zero AI tokens
        let qScore = 40;
        if (embeddable) qScore += 15;
        if (hasCaptions) qScore += 10;
        if (durationSeconds >= 180 && durationSeconds <= 3600) qScore += 15;
        else if (durationSeconds >= 60) qScore += 6;
        else if (durationSeconds > 0 && durationSeconds < 60) qScore -= 20;
        if (viewCount > 1000 && likeCount > 0) {
          const ratio = likeCount / Math.max(1, viewCount);
          if (ratio >= 0.025) qScore += 12;
          else if (ratio >= 0.01) qScore += 7;
        }
        if (/lecture|course|tutorial|explained|guide|fundamentals|architecture|introduction/i.test(title)) {
          qScore += 8;
        }
        if (/#shorts|tiktok|prank|reaction/i.test(title)) {
          qScore -= 25;
        }
        qScore = Math.max(5, Math.min(100, qScore));

        const topicCategories = Array.isArray(item.topicDetails?.topicCategories)
          ? item.topicDetails.topicCategories.map((u: string) => u.split("/").pop() || u).slice(0, 5)
          : [];

        const video: YouTubeVideoResult = {
          videoId,
          title,
          channelTitle: String(item.snippet?.channelTitle || "YouTube"),
          thumbnailUrl: getBestThumbnail(item.snippet?.thumbnails),
          durationSeconds,
          durationIso,
          publishedAt: item.snippet?.publishedAt,
          description,
          embeddable,
          defaultLanguage: item.snippet?.defaultAudioLanguage || item.snippet?.defaultLanguage,
          youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
          viewCount,
          likeCount,
          commentCount,
          hasCaptions,
          topicCategories,
          qualityScore: qScore,
        };
        resultsById.set(videoId, video);
        sharedDatabase.setYouTubeCache(`yt_video:${videoId}`, "videos.list", video, CACHE_TTL_VIDEO_MS);
      }
    }

    return uniqueIds.map((id) => resultsById.get(id)).filter((v): v is YouTubeVideoResult => Boolean(v));
  }

  /**
   * Authorized-only caption track inspection via official YouTube Data API v3 (`captions.list`).
   * Never scrapes watch pages or unauthorized transcript endpoints.
   */
  public async getAuthorizedCaptionTracks(
    videoId: string,
    authHeader?: string
  ): Promise<{ available: boolean; tracks: Array<{ id: string; language: string; name: string }> }> {
    const cleanId = extractYouTubeVideoId(videoId) || videoId;
    if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) {
      return { available: false, tracks: [] };
    }
    try {
      const bearerToken = extractBearerToken(authHeader);
      const data = await callYouTubeApi(
        "captions",
        { part: "snippet", videoId: cleanId },
        { bearerToken }
      );
      const tracks = (data?.items || []).map((t: any) => ({
        id: String(t.id || ""),
        language: String(t.snippet?.language || "en"),
        name: String(t.snippet?.name || t.snippet?.trackKind || "Captions"),
      }));
      return { available: tracks.length > 0, tracks };
    } catch {
      return { available: false, tracks: [] };
    }
  }

  /**
   * Deterministic zero-AI search via YouTube Data API v3 with SQLite TTL cache.
   */
  public async searchVideos(
    params: {
      query: string;
      maxResults?: number;
      language?: string;
      videoDuration?: "any" | "short" | "medium" | "long";
      order?: "relevance" | "viewCount" | "rating" | "date";
      embeddableOnly?: boolean;
    },
    authHeader?: string
  ): Promise<{ videos: YouTubeVideoResult[]; cached: boolean }> {
    const q = (params.query || "").trim();
    if (!q) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "INVALID_INPUT",
        status: 400,
        error: "Search query is required.",
      };
      throw err;
    }

    // If user pasted a direct YouTube watch URL / ID, resolve exact video deterministically
    const directId = extractYouTubeVideoId(q);
    if (directId) {
      const videos = await this.getVideosByIds([directId], authHeader);
      return { videos, cached: false };
    }

    const maxResults = Math.min(25, Math.max(1, Number(params.maxResults) || 10));
    const language = (params.language || "en").trim().toLowerCase();
    const videoDuration = params.videoDuration || "any";
    const order = params.order || "relevance";
    const bearerToken = extractBearerToken(authHeader);

    const cacheKey = sha256Key(
      "yt_search_v2",
      JSON.stringify({
        q: q.toLowerCase(),
        maxResults,
        language,
        videoDuration,
        order,
        embeddableOnly: Boolean(params.embeddableOnly),
      })
    );
    const cachedList = sharedDatabase.getYouTubeCache<YouTubeVideoResult[]>(cacheKey);
    if (cachedList) {
      quotaStats.cacheHits += 1;
      const filtered = params.embeddableOnly ? cachedList.filter((v) => v.embeddable) : cachedList;
      return { videos: filtered, cached: true };
    }
    quotaStats.cacheMisses += 1;

    const searchData = await dedupeInflight(cacheKey, () =>
      callYouTubeApi(
        "search",
        {
          part: "snippet",
          type: "video",
          q,
          maxResults,
          order,
          safeSearch: "strict",
          videoEmbeddable: params.embeddableOnly ? "true" : undefined,
          relevanceLanguage: language && language !== "any" ? language : undefined,
          videoDuration: videoDuration !== "any" ? videoDuration : undefined,
        },
        { bearerToken }
      )
    );

    const videoIds: string[] = (searchData?.items || [])
      .map((item: any) => item?.id?.videoId)
      .filter((id: any): id is string => typeof id === "string" && id.length === 11);

    const hydrated = await this.getVideosByIds(videoIds, authHeader);
    sharedDatabase.setYouTubeCache(cacheKey, "search.list", hydrated, CACHE_TTL_SEARCH_MS);

    const filtered = params.embeddableOnly ? hydrated.filter((v) => v.embeddable) : hydrated;
    return { videos: filtered, cached: false };
  }

  public getGenerationJobStatus(jobId: string): PlaylistGenerationStageProgress | null {
    return generationJobs.get(jobId) || null;
  }

  /**
   * Lists the authenticated user's own YouTube playlists (requires Google OAuth token).
   */
  public async listAccountPlaylists(authHeader?: string): Promise<YouTubeAccountPlaylistSummary[]> {
    const bearerToken = extractBearerToken(authHeader);
    const data = await callYouTubeApi(
      "playlists",
      {
        part: "snippet,contentDetails,status",
        mine: "true",
        maxResults: 25,
      },
      { bearerToken, requireOAuth: true }
    );

    return (data?.items || []).map((p: any) => ({
      playlistId: String(p.id),
      title: String(p.snippet?.title || "Untitled Playlist"),
      description: String(p.snippet?.description || ""),
      itemCount: Number(p.contentDetails?.itemCount) || 0,
      thumbnailUrl: getBestThumbnail(p.snippet?.thumbnails),
      privacyStatus: p.status?.privacyStatus,
      youtubeUrl: `https://www.youtube.com/playlist?list=${p.id}`,
    }));
  }

  /**
   * Imports a real YouTube playlist (by URL or ID) into local SQLite persistence.
   */
  public async importPlaylist(
    params: { playlistInput: string; courseId?: string | null },
    authHeader?: string
  ): Promise<YouTubePlaylistRecord> {
    const ytPlaylistId = extractYouTubePlaylistId(params.playlistInput);
    if (!ytPlaylistId) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "INVALID_INPUT",
        status: 400,
        error: "Provide a valid YouTube playlist URL (with ?list=...) or playlist ID.",
      };
      throw err;
    }

    const bearerToken = extractBearerToken(authHeader);
    const cacheKey = sha256Key("yt_import", ytPlaylistId);
    let importedMeta = sharedDatabase.getYouTubeCache<{
      title: string;
      description: string;
      videos: YouTubeVideoResult[];
    }>(cacheKey);

    if (!importedMeta) {
      const plInfo = await callYouTubeApi(
        "playlists",
        {
          part: "snippet,contentDetails",
          id: ytPlaylistId,
        },
        { bearerToken }
      );
      const plSnippet = plInfo?.items?.[0]?.snippet;
      if (!plSnippet) {
        const err: YouTubeServiceError = {
          ok: false,
          code: "NOT_FOUND",
          status: 404,
          error: `YouTube playlist "${ytPlaylistId}" was not found or is private.`,
        };
        throw err;
      }

      const itemsResp = await callYouTubeApi(
        "playlistItems",
        {
          part: "snippet,contentDetails",
          playlistId: ytPlaylistId,
          maxResults: 50,
        },
        { bearerToken }
      );

      const videoIds: string[] = (itemsResp?.items || [])
        .map((it: any) => it?.contentDetails?.videoId || it?.snippet?.resourceId?.videoId)
        .filter((id: any): id is string => typeof id === "string" && id.length === 11);

      const videos = await this.getVideosByIds(videoIds, authHeader);
      importedMeta = {
        title: String(plSnippet.title || "Imported YouTube Playlist"),
        description: String(plSnippet.description || ""),
        videos,
      };
      sharedDatabase.setYouTubeCache(cacheKey, "playlistItems.list", importedMeta, CACHE_TTL_PLAYLIST_MS);
    }

    const now = Date.now();
    const localPlaylistId = `ytpl_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const totalMinutes = Math.max(
      1,
      Math.round(importedMeta.videos.reduce((sum, v) => sum + v.durationSeconds, 0) / 60)
    );

    const items: YouTubePlaylistItemRecord[] = importedMeta.videos.map((v, idx) => ({
      id: `ytitem_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      playlistId: localPlaylistId,
      videoId: v.videoId,
      title: v.title,
      channelTitle: v.channelTitle,
      thumbnailUrl: v.thumbnailUrl,
      durationSeconds: v.durationSeconds,
      durationIso: v.durationIso,
      publishedAt: v.publishedAt,
      description: v.description,
      embeddable: v.embeddable,
      position: idx,
      completed: false,
      lastPositionSeconds: 0,
      studyNotes: "",
      sectionLabel: "Imported Playlist",
      addedAt: now,
      updatedAt: now,
    }));

    const record: YouTubePlaylistRecord = {
      id: localPlaylistId,
      title: importedMeta.title,
      description: importedMeta.description,
      courseId: params.courseId || null,
      topic: importedMeta.title,
      difficulty: "intermediate",
      language: "en",
      studyTimeMinutes: totalMinutes,
      examPrep: false,
      outline: [],
      sourceType: "imported",
      youtubePlaylistId: ytPlaylistId,
      youtubePlaylistUrl: `https://www.youtube.com/playlist?list=${ytPlaylistId}`,
      sourceDocIds: [],
      sourceAssignmentIds: [],
      activeVideoId: items[0]?.videoId || null,
      items,
      createdAt: now,
      updatedAt: now,
    };

    return sharedDatabase.upsertYouTubePlaylist(record);
  }

  /**
   * Exports a local study playlist to the user's authenticated YouTube account.
   * Requires user OAuth token (`youtube` scope) and explicit user confirmation on the client.
   */
  public async exportPlaylistToAccount(
    params: {
      playlistId: string;
      title?: string;
      description?: string;
      privacyStatus?: "private" | "unlisted" | "public";
    },
    authHeader?: string
  ): Promise<{
    playlist: YouTubePlaylistRecord;
    youtubePlaylistId: string;
    youtubePlaylistUrl: string;
    insertedCount: number;
  }> {
    const bearerToken = extractBearerToken(authHeader);
    const local = sharedDatabase.getYouTubePlaylist(params.playlistId);
    if (!local) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "NOT_FOUND",
        status: 404,
        error: "Playlist not found.",
      };
      throw err;
    }

    const privacyStatus =
      params.privacyStatus === "public" || params.privacyStatus === "unlisted"
        ? params.privacyStatus
        : "private";

    const created = await callYouTubeApi(
      "playlists",
      { part: "snippet,status" },
      {
        bearerToken,
        requireOAuth: true,
        method: "POST",
        body: {
          snippet: {
            title: (params.title || local.title).slice(0, 150),
            description: (
              params.description ||
              local.description ||
              `Generated in Foundry Education Studio${local.courseId ? ` (${local.courseId})` : ""}`
            ).slice(0, 4000),
          },
          status: { privacyStatus },
        },
      }
    );

    const youtubePlaylistId = String(created?.id || "");
    if (!youtubePlaylistId) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "YOUTUBE_API_ERROR",
        status: 502,
        error: "YouTube API did not return a created playlist ID.",
      };
      throw err;
    }

    let insertedCount = 0;
    for (const item of local.items || []) {
      await callYouTubeApi(
        "playlistItems",
        { part: "snippet" },
        {
          bearerToken,
          requireOAuth: true,
          method: "POST",
          body: {
            snippet: {
              playlistId: youtubePlaylistId,
              resourceId: {
                kind: "youtube#video",
                videoId: item.videoId,
              },
            },
          },
        }
      );
      insertedCount++;
    }

    const youtubePlaylistUrl = `https://www.youtube.com/playlist?list=${youtubePlaylistId}`;
    const updated = sharedDatabase.upsertYouTubePlaylist({
      ...local,
      youtubePlaylistId,
      youtubePlaylistUrl,
      updatedAt: Date.now(),
    });

    return {
      playlist: updated,
      youtubePlaylistId,
      youtubePlaylistUrl,
      insertedCount,
    };
  }

  private async callOllamaJsonStage<T>(
    origin: string,
    model: string,
    keepAlive: string | undefined,
    prompt: string,
    maxTokens = 420
  ): Promise<T | null> {
    try {
      const genRes = await ollamaAdapter.generate(
        origin,
        {
          model,
          prompt,
          options: { temperature: 0.2, num_predict: maxTokens },
          keep_alive: keepAlive,
        },
        15000
      );
      const match = genRes.response.match(/\{[\s\S]*\}/);
      if (!match) return null;
      return JSON.parse(match[0]) as T;
    } catch {
      return null;
    }
  }

  private buildDeterministicOutline(input: {
    topic: string;
    objectives: string;
    difficulty: "beginner" | "intermediate" | "advanced";
    studyTimeMinutes: number;
    examPrep: boolean;
    courseTitle: string;
    assignmentsSummary: string[];
    docsSummary: Array<{ name: string; excerpt: string }>;
  }): YouTubeOutlineSection[] {
    const sectionCount = input.studyTimeMinutes <= 30 ? 2 : input.studyTimeMinutes <= 90 ? 3 : 4;
    const perSectionMins = Math.max(10, Math.round(input.studyTimeMinutes / sectionCount));
    const levelKw =
      input.difficulty === "beginner"
        ? "introduction fundamentals tutorial"
        : input.difficulty === "advanced"
        ? "advanced deep dive lecture"
        : "explained examples";
    const examKw = input.examPrep ? "exam review practice problems" : "";
    const normalizedTopic = input.topic.trim();
    const courseSubject = input.courseTitle
      ? input.courseTitle.replace(/^[A-Z]{2,6}[-\s]?\d{2,4}[A-Z]?[:\-\s]*/i, "").trim()
      : "";
    const hasCourseSubject =
      courseSubject.length > 0 &&
      normalizedTopic.toLowerCase().includes(courseSubject.toLowerCase());
    const baseTopic = [
      normalizedTopic,
      !hasCourseSubject && courseSubject ? courseSubject : "",
    ]
      .filter(Boolean)
      .join(" ")
      .trim();

    const sections: YouTubeOutlineSection[] = [
      {
        sectionLabel: "01. Core Foundations",
        focus: `Build intuition and key definitions for ${input.topic}`,
        searchQuery: `${baseTopic} ${levelKw}`.trim(),
        targetMinutes: perSectionMins,
      },
      {
        sectionLabel: input.examPrep ? "02. Exam Walkthrough & Problem Solving" : "02. Worked Examples & Mechanisms",
        focus: input.objectives || `Apply ${input.topic} concepts step by step`,
        searchQuery: `${input.topic} ${input.examPrep ? examKw : "worked examples step by step"}`.trim(),
        targetMinutes: perSectionMins,
      },
    ];
    if (sectionCount >= 3) {
      const docHint = input.docsSummary[0]?.name
        ? input.docsSummary[0].name.replace(/\.[^.]+$/, "")
        : input.assignmentsSummary[0] || "";
      sections.push({
        sectionLabel: "03. Applied Concepts & Context",
        focus: docHint ? `Connect material with ${docHint}` : `Consolidate ${input.topic} mastery`,
        searchQuery: `${input.topic} ${docHint || "applications summary"} ${input.examPrep ? "review" : "lecture"}`.trim(),
        targetMinutes: perSectionMins,
      });
    }
    if (sectionCount >= 4) {
      sections.push({
        sectionLabel: "04. Synthesis & Rapid Review",
        focus: `Review common pitfalls and key takeaways in ${input.topic}`,
        searchQuery: `${input.topic} complete review summary`.trim(),
        targetMinutes: perSectionMins,
      });
    }
    return sections;
  }

  /**
   * Generates a real educational YouTube playlist using a configurable multi-stage
   * sequential local Ollama pipeline (Deterministic=0, Quick=3, Standard=5, Deep=8, Adaptive=5..N)
   * grounded in YouTube Data API v3 search, metadata quality scoring, and SQLite persistence.
   */
  public async generatePlaylist(
    params: {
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
      jobId?: string;
      adaptiveMaxAiCalls?: number;
    },
    authHeader?: string
  ): Promise<{
    playlist: YouTubePlaylistRecord;
    usedOllama: boolean;
    ollamaModel: string | null;
    plannerNote: string;
    mode: PlaylistGenerationMode;
    aiCallsUsed: number;
    stagesCompleted: string[];
  }> {
    const topic = (params.topic || "").trim();
    const courseId = params.courseId || null;
    const course = courseId ? sharedDatabase.getCourse(courseId) : null;
    const cleanCourseName = course
      ? course.name
          .replace(new RegExp(`^${course.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[:\\-\\s]*`, "i"), "")
          .trim()
      : "";
    const courseLabel = course
      ? cleanCourseName
        ? `${course.code} ${cleanCourseName}`
        : course.code
      : "";
    const effectiveTopic = topic || cleanCourseName || (course ? course.code : "");

    if (!effectiveTopic) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "INVALID_INPUT",
        status: 400,
        error: "Enter a study topic or select a course before generating a playlist.",
      };
      throw err;
    }

    const difficulty =
      params.difficulty === "beginner" || params.difficulty === "advanced"
        ? params.difficulty
        : "intermediate";
    const studyTimeMinutes = Math.min(300, Math.max(15, Number(params.studyTimeMinutes) || 60));
    const examPrep = Boolean(params.examPrep);
    const language = (params.language || "en").trim() || "en";
    const docIds = Array.isArray(params.docIds) ? params.docIds.map(String) : [];
    const assignmentIds = Array.isArray(params.assignmentIds) ? params.assignmentIds.map(String) : [];
    const useOllamaFlag = params.useOllama !== false;
    const requestedMode: PlaylistGenerationMode =
      !useOllamaFlag || params.mode === "deterministic"
        ? "deterministic"
        : params.mode === "quick" ||
          params.mode === "deep" ||
          params.mode === "adaptive" ||
          params.mode === "standard"
        ? params.mode
        : "standard";

    const maxAdaptiveCalls = Math.min(12, Math.max(5, Number(params.adaptiveMaxAiCalls) || 8));
    const modeMaxAiMap: Record<PlaylistGenerationMode, number> = {
      deterministic: 0,
      quick: 3,
      standard: 5,
      deep: 8,
      adaptive: maxAdaptiveCalls,
    };
    const maxAiCalls = modeMaxAiMap[requestedMode];
    const totalStages = requestedMode === "deterministic" ? 2 : requestedMode === "quick" ? 4 : requestedMode === "standard" ? 6 : 8;
    const jobId = params.jobId || `ytjob_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const stagesCompleted: string[] = [];
    let aiCallsUsed = 0;

    const reportStage = (stageIndex: number, stageName: string, detail: string, status: "running" | "completed" | "failed" = "running") => {
      stagesCompleted.push(stageName);
      const progress: PlaylistGenerationStageProgress = {
        jobId,
        mode: requestedMode,
        stageIndex,
        totalStages,
        aiCallsUsed,
        maxAiCalls,
        stageName,
        detail,
        status,
        updatedAt: Date.now(),
      };
      generationJobs.set(jobId, progress);
      // Trim old job snapshots cleanly
      if (generationJobs.size > 40) {
        const oldestKey = generationJobs.keys().next().value;
        if (oldestKey) generationJobs.delete(oldestKey);
      }
    };

    const allAssignments = sharedDatabase.getAssignments(courseId || undefined);
    const selectedAssignments = allAssignments.filter((a) => assignmentIds.includes(a.id));
    const assignmentsSummary = selectedAssignments.map(
      (a) => `${a.title}${a.dueLabel ? ` (due ${a.dueLabel})` : ""}`
    );
    const docsSummary: Array<{ name: string; excerpt: string }> = [];
    for (const docId of docIds.slice(0, 5)) {
      const doc = sharedDatabase.getDocument(docId);
      if (doc) {
        docsSummary.push({
          name: doc.name,
          excerpt: doc.summary || doc.extractedText || doc.name,
        });
      }
    }

    const baseOutline = this.buildDeterministicOutline({
      topic: effectiveTopic,
      objectives: (params.objectives || "").trim(),
      difficulty,
      studyTimeMinutes,
      examPrep,
      courseTitle: courseLabel,
      assignmentsSummary,
      docsSummary,
    });

    // Resolve local Ollama availability if non-deterministic mode requested
    let ollamaOrigin: string | null = null;
    let ollamaModel: string | null = null;
    let ollamaKeepAlive: string | undefined;

    if (requestedMode !== "deterministic") {
      const ollamaCfg = aiStore.getOllamaSettings();
      const validUrl = validateOllamaBaseUrl(ollamaCfg.baseUrl);
      if (ollamaCfg.enabled && validUrl.ok !== false) {
        try {
          let model = ollamaCfg.selectedModel;
          if (!model) {
            const discovered = await ollamaAdapter.discoverModels(validUrl.origin, 2000);
            model = discovered[0]?.name || null;
          }
          if (model) {
            ollamaOrigin = validUrl.origin;
            ollamaModel = model;
            ollamaKeepAlive = ollamaCfg.keepAlive;
          }
        } catch {}
      }
    }

    let outline: YouTubeOutlineSection[] = baseOutline;
    let objectiveContext = {
      coreGoal: (params.objectives || "").trim() || `Master ${effectiveTopic}`,
      keyConcepts: [effectiveTopic],
      targetAudience: difficulty,
    };

    const contextHeader = [
      `Topic: ${effectiveTopic}`,
      courseLabel ? `Course: ${courseLabel}` : "",
      params.objectives ? `Objectives: ${params.objectives}` : "",
      `Difficulty: ${difficulty}`,
      `Study Time: ${studyTimeMinutes} minutes`,
      `Exam Prep: ${examPrep ? "Yes" : "No"}`,
      assignmentsSummary.length > 0 ? `Assignments: ${assignmentsSummary.join("; ")}` : "",
      docsSummary.length > 0 ? `Docs: ${docsSummary.map((d) => `${d.name}: ${d.excerpt.slice(0, 180)}`).join(" | ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const canCallOllama = () => Boolean(ollamaOrigin && ollamaModel && aiCallsUsed < maxAiCalls);

    // STAGE 1: Understand Objective (Quick bundles Objective+Curriculum; Standard/Deep/Adaptive separate)
    if (canCallOllama()) {
      if (requestedMode === "quick") {
        reportStage(1, "Objective & Curriculum Planning", `Analyzing goal & designing modules via ${ollamaModel}...`);
        aiCallsUsed++;
        const res = await this.callOllamaJsonStage<{
          coreGoal?: string;
          keyConcepts?: string[];
          sections?: Array<{ sectionLabel: string; focus: string; targetMinutes: number }>;
        }>(
          ollamaOrigin!,
          ollamaModel!,
          ollamaKeepAlive,
          [
            "You are an educational curriculum designer. Do NOT invent video URLs or titles.",
            `Analyze the learning objective and create ${baseOutline.length} progressive curriculum sections totaling ~${studyTimeMinutes}m.`,
            `Return ONLY valid JSON: {"coreGoal":"...","keyConcepts":["c1","c2"],"sections":[{"sectionLabel":"01. Name","focus":"Goal","targetMinutes":15}]}`,
            "",
            contextHeader,
          ].join("\n")
        );
        if (res?.coreGoal) objectiveContext.coreGoal = String(res.coreGoal);
        if (Array.isArray(res?.keyConcepts) && res.keyConcepts.length > 0) {
          objectiveContext.keyConcepts = res.keyConcepts.map(String).slice(0, 6);
        }
        if (Array.isArray(res?.sections) && res.sections.length > 0) {
          outline = res.sections.slice(0, 5).map((s, idx) => ({
            sectionLabel: String(s.sectionLabel || `0${idx + 1}. Module`).slice(0, 80),
            focus: String(s.focus || effectiveTopic).slice(0, 180),
            searchQuery: `${effectiveTopic} ${s.sectionLabel || ""}`.trim(),
            targetMinutes: Math.max(5, Math.min(120, Number(s.targetMinutes) || 15)),
          }));
        }
      } else {
        // Call 1: Understand Learning Objective
        reportStage(1, "Understand Learning Objective", `Extracting learning goals & key concepts via ${ollamaModel}...`);
        aiCallsUsed++;
        const objRes = await this.callOllamaJsonStage<{
          coreGoal?: string;
          keyConcepts?: string[];
          targetAudience?: string;
        }>(
          ollamaOrigin!,
          ollamaModel!,
          ollamaKeepAlive,
          [
            "You are an academic curriculum advisor.",
            "Distill the student's request into a clear primary learning goal and 3-6 essential concepts to cover.",
            `Return ONLY valid JSON: {"coreGoal":"...","keyConcepts":["c1","c2","c3"],"targetAudience":"${difficulty}"}`,
            "",
            contextHeader,
          ].join("\n"),
          280
        );
        if (objRes?.coreGoal) objectiveContext.coreGoal = String(objRes.coreGoal);
        if (Array.isArray(objRes?.keyConcepts) && objRes.keyConcepts.length > 0) {
          objectiveContext.keyConcepts = objRes.keyConcepts.map(String).slice(0, 6);
        }

        // Call 2: Develop Structured Curriculum
        if (canCallOllama()) {
          reportStage(2, "Develop Structured Curriculum", "Sequencing progressive study modules...");
          aiCallsUsed++;
          const curRes = await this.callOllamaJsonStage<{
            sections?: Array<{ sectionLabel: string; focus: string; targetMinutes: number }>;
          }>(
            ollamaOrigin!,
            ollamaModel!,
            ollamaKeepAlive,
            [
              "Build a structured progressive curriculum from fundamentals to synthesis. Do NOT invent video URLs.",
              `Primary Goal: ${objectiveContext.coreGoal}`,
              `Essential Concepts: ${objectiveContext.keyConcepts.join(", ")}`,
              `Total Minutes: ${studyTimeMinutes}`,
              `Return ONLY valid JSON: {"sections":[{"sectionLabel":"01. Name","focus":"One-sentence learning goal","targetMinutes":15}]}`,
            ].join("\n"),
            380
          );
          if (Array.isArray(curRes?.sections) && curRes.sections.length > 0) {
            outline = curRes.sections.slice(0, 5).map((s, idx) => ({
              sectionLabel: String(s.sectionLabel || `0${idx + 1}. Study Module`).slice(0, 80),
              focus: String(s.focus || effectiveTopic).slice(0, 180),
              searchQuery: `${effectiveTopic} ${s.focus || ""}`.trim().slice(0, 80),
              targetMinutes: Math.max(5, Math.min(120, Number(s.targetMinutes) || 15)),
            }));
          }
        }
      }
    } else {
      reportStage(1, "Deterministic Curriculum Plan", "Building structured outline with 0 AI tokens...");
    }

    // STAGE 3 (or Call 2 in Quick): Generate Targeted YouTube Search Queries
    if (canCallOllama()) {
      reportStage(
        requestedMode === "quick" ? 2 : 3,
        "Generate Search Queries",
        "Crafting targeted educational YouTube search queries..."
      );
      aiCallsUsed++;
      const qRes = await this.callOllamaJsonStage<{ queries?: string[] }>(
        ollamaOrigin!,
        ollamaModel!,
        ollamaKeepAlive,
        [
          "Generate concise educational YouTube search queries (3 to 7 words each) for the curriculum modules below.",
          `Topic: ${effectiveTopic} (${difficulty}, language: ${language})`,
          `Modules: ${JSON.stringify(outline.map((s) => ({ label: s.sectionLabel, focus: s.focus })))}`,
          `Return ONLY valid JSON: {"queries":["concise query 1","concise query 2"]}`,
        ].join("\n"),
        280
      );
      if (Array.isArray(qRes?.queries) && qRes.queries.length > 0) {
        outline = outline.map((sec, idx) => ({
          ...sec,
          searchQuery: String(qRes.queries![idx] || sec.searchQuery).slice(0, 90),
        }));
      }
    }

    // REAL YOUTUBE API SEARCH (Pooled & Quota-Efficient)
    reportStage(
      requestedMode === "deterministic" ? 2 : requestedMode === "quick" ? 3 : 4,
      "Search YouTube API v3",
      `Querying real educational videos across ${outline.length} curriculum queries...`
    );

    const candidatePool: Array<{ video: YouTubeVideoResult; sectionLabel: string }> = [];
    const poolSeen = new Set<string>();
    const durationPref: "short" | "medium" | "long" | "any" =
      studyTimeMinutes <= 25 ? "short" : studyTimeMinutes >= 90 ? "any" : "medium";

    for (const section of outline) {
      const { videos } = await this.searchVideos(
        {
          query: section.searchQuery,
          maxResults: 6,
          language,
          videoDuration: durationPref,
          embeddableOnly: true,
        },
        authHeader
      );
      for (const vid of videos) {
        if (poolSeen.has(vid.videoId)) continue;
        if (vid.durationSeconds > 0 && vid.durationSeconds < 45) continue;
        poolSeen.add(vid.videoId);
        candidatePool.push({ video: vid, sectionLabel: section.sectionLabel });
      }
    }

    // Sort candidate pool deterministically by qualityScore first
    candidatePool.sort((a, b) => (b.video.qualityScore || 50) - (a.video.qualityScore || 50));

    let chosenItems: Array<{ video: YouTubeVideoResult; sectionLabel: string }> = [];
    const targetSeconds = studyTimeMinutes * 60;

    // STAGE: Candidate Evaluation & Video Selection via Ollama (Call 4 in Standard/Deep/Adaptive; Call 3 in Quick)
    if (canCallOllama() && candidatePool.length > 0) {
      const compactCandidates = candidatePool.slice(0, 18).map((c, idx) => ({
        idx,
        videoId: c.video.videoId,
        title: c.video.title.slice(0, 85),
        channel: c.video.channelTitle.slice(0, 35),
        mins: Math.round(c.video.durationSeconds / 60),
        quality: c.video.qualityScore || 50,
        section: c.sectionLabel,
      }));

      if (requestedMode === "quick") {
        reportStage(4, "Evaluate & Sequence Videos", "Selecting & ordering highest-value lectures...");
        aiCallsUsed++;
        const selRes = await this.callOllamaJsonStage<{
          selected?: Array<{ videoId: string; sectionLabel?: string }>;
        }>(
          ollamaOrigin!,
          ollamaModel!,
          ollamaKeepAlive,
          [
            "Select the best educational videos from the real candidates below and order them progressively.",
            `Goal: ${objectiveContext.coreGoal} (${studyTimeMinutes}m target)`,
            `Candidates: ${JSON.stringify(compactCandidates)}`,
            `Return ONLY valid JSON: {"selected":[{"videoId":"abc","sectionLabel":"01. Name"}]}`,
          ].join("\n"),
          360
        );
        if (Array.isArray(selRes?.selected)) {
          for (const pick of selRes.selected) {
            const match = candidatePool.find((c) => c.video.videoId === pick.videoId);
            if (match && !chosenItems.some((ci) => ci.video.videoId === match.video.videoId)) {
              chosenItems.push({
                video: match.video,
                sectionLabel: pick.sectionLabel || match.sectionLabel,
              });
            }
          }
        }
      } else {
        // Call 4: Evaluate Search Results
        reportStage(5, "Evaluate Search Candidates", "Scoring candidate relevance & educational depth...");
        aiCallsUsed++;
        const evalRes = await this.callOllamaJsonStage<{
          rankedIds?: string[];
        }>(
          ollamaOrigin!,
          ollamaModel!,
          ollamaKeepAlive,
          [
            "Evaluate these YouTube video candidates for educational depth and fit to the concepts.",
            `Concepts: ${objectiveContext.keyConcepts.join(", ")}`,
            `Candidates: ${JSON.stringify(compactCandidates)}`,
            `Return ONLY valid JSON listing the strongest videoIds in relevance order: {"rankedIds":["id1","id2"]}`,
          ].join("\n"),
          300
        );

        const rankedCandidates =
          Array.isArray(evalRes?.rankedIds) && evalRes.rankedIds.length > 0
            ? evalRes.rankedIds
                .map((id) => candidatePool.find((c) => c.video.videoId === id))
                .filter((x): x is { video: YouTubeVideoResult; sectionLabel: string } => Boolean(x))
            : candidatePool;
        const mergedCandidates = [
          ...rankedCandidates,
          ...candidatePool.filter((c) => !rankedCandidates.some((r) => r.video.videoId === c.video.videoId)),
        ];

        // Call 5: Select & Organize Progressive Learning Sequence
        if (canCallOllama()) {
          reportStage(6, "Select & Sequence Playlist", "Organizing videos into progressive study path...");
          aiCallsUsed++;
          const seqRes = await this.callOllamaJsonStage<{
            sequence?: Array<{ videoId: string; sectionLabel: string }>;
          }>(
            ollamaOrigin!,
            ollamaModel!,
            ollamaKeepAlive,
            [
              "Organize the best videos from these evaluated candidates into a progressive sequence matching the time budget.",
              `Target study time: ${studyTimeMinutes} minutes.`,
              `Modules: ${outline.map((o) => o.sectionLabel).join(", ")}`,
              `Evaluated Candidates: ${JSON.stringify(
                mergedCandidates.slice(0, 14).map((c) => ({
                  videoId: c.video.videoId,
                  title: c.video.title.slice(0, 80),
                  mins: Math.round(c.video.durationSeconds / 60),
                  section: c.sectionLabel,
                }))
              )}`,
              `Return ONLY valid JSON: {"sequence":[{"videoId":"...","sectionLabel":"01. Module"}]}`,
            ].join("\n"),
            360
          );
          if (Array.isArray(seqRes?.sequence)) {
            for (const pick of seqRes.sequence) {
              const match = candidatePool.find((c) => c.video.videoId === pick.videoId);
              if (match && !chosenItems.some((ci) => ci.video.videoId === match.video.videoId)) {
                chosenItems.push({
                  video: match.video,
                  sectionLabel: pick.sectionLabel || match.sectionLabel,
                });
              }
            }
          }
        }
      }
    }

    // Deterministic fill if AI didn't run or returned fewer items than time budget needs
    if (chosenItems.length === 0) {
      let acc = 0;
      const perSecSeen = new Set<string>();
      for (const candidate of candidatePool) {
        if (perSecSeen.has(candidate.video.videoId)) continue;
        if (acc > 0 && acc + candidate.video.durationSeconds > targetSeconds * 1.35 && chosenItems.length >= outline.length) {
          continue;
        }
        perSecSeen.add(candidate.video.videoId);
        chosenItems.push(candidate);
        acc += candidate.video.durationSeconds || 600;
        if (chosenItems.length >= 8 || acc >= targetSeconds) break;
      }
    }

    // STAGE 7 & 8 (Deep & Adaptive modes): Review quality/gaps -> additional search & refinement
    let gapNote = "";
    if ((requestedMode === "deep" || requestedMode === "adaptive") && canCallOllama() && chosenItems.length > 0) {
      reportStage(7, "Review Quality & Missing Topics", "Checking playlist coverage against curriculum objectives...");
      aiCallsUsed++;
      const reviewRes = await this.callOllamaJsonStage<{
        hasGaps?: boolean;
        missingTopics?: string[];
        refinementQuery?: string;
      }>(
        ollamaOrigin!,
        ollamaModel!,
        ollamaKeepAlive,
        [
          "Review the selected study playlist against the target concepts and identify any important missing topics.",
          `Target Concepts: ${objectiveContext.keyConcepts.join(", ")}`,
          `Selected Videos: ${JSON.stringify(chosenItems.map((c) => ({ title: c.video.title, section: c.sectionLabel })))}`,
          `Return ONLY valid JSON: {"hasGaps":true,"missingTopics":["topic"],"refinementQuery":"short youtube search query"}`,
        ].join("\n"),
        280
      );

      if (reviewRes?.hasGaps && reviewRes.refinementQuery && aiCallsUsed < maxAiCalls) {
        const missingTopic = (reviewRes.missingTopics && reviewRes.missingTopics[0]) || "Topic Synthesis";
        reportStage(8, "Refine & Fill Knowledge Gaps", `Searching additional videos for "${missingTopic}"...`);
        const extra = await this.searchVideos(
          {
            query: String(reviewRes.refinementQuery).slice(0, 80),
            maxResults: 4,
            language,
            videoDuration: durationPref,
            embeddableOnly: true,
          },
          authHeader
        );
        const fresh = extra.videos.filter((v) => !chosenItems.some((c) => c.video.videoId === v.videoId));
        if (fresh.length > 0) {
          fresh.sort((a, b) => (b.qualityScore || 50) - (a.qualityScore || 50));
          // Optional extra AI verification call in deep/adaptive when budget allows
          if (canCallOllama()) {
            aiCallsUsed++;
            const refPick = await this.callOllamaJsonStage<{ videoId?: string }>(
              ollamaOrigin!,
              ollamaModel!,
              ollamaKeepAlive,
              [
                `Pick the best videoId to cover missing topic "${missingTopic}":`,
                JSON.stringify(fresh.slice(0, 4).map((v) => ({ videoId: v.videoId, title: v.title, mins: Math.round(v.durationSeconds / 60) }))),
                `Return ONLY valid JSON: {"videoId":"..."}`,
              ].join("\n"),
              120
            );
            const chosenExtra = fresh.find((v) => v.videoId === refPick?.videoId) || fresh[0];
            chosenItems.push({ video: chosenExtra, sectionLabel: `Gap Fill: ${missingTopic}` });
            gapNote = ` Verified & refined with "${missingTopic}".`;
          } else {
            chosenItems.push({ video: fresh[0], sectionLabel: `Gap Fill: ${missingTopic}` });
            gapNote = ` Added "${missingTopic}".`;
          }
        }
      } else if (requestedMode === "deep" && canCallOllama()) {
        reportStage(8, "Final Sequence Verification", "Finalizing progressive video ordering...");
        aiCallsUsed++;
        await this.callOllamaJsonStage<{ verified?: boolean }>(
          ollamaOrigin!,
          ollamaModel!,
          ollamaKeepAlive,
          `Confirm this ${chosenItems.length}-video sequence for "${effectiveTopic}" has no missing prerequisites. Return ONLY JSON: {"verified":true}`,
          80
        );
      }
    }

    const usedOllama = aiCallsUsed > 0;
    const plannerNote = usedOllama
      ? `Generated via ${requestedMode.toUpperCase()} pipeline (${aiCallsUsed} local Ollama call${aiCallsUsed === 1 ? "" : "s"} on ${ollamaModel}).${gapNote}`
      : "Organized with deterministic quality-ranked academic planner (0 AI tokens used).";

    const now = Date.now();
    const playlistId = `ytpl_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const startsWithCode =
      course && effectiveTopic.toLowerCase().startsWith(course.code.toLowerCase());
    const titlePrefix = course && !startsWithCode ? `${course.code}: ` : "";
    const titleSuffix = examPrep ? " (Exam Prep)" : "";

    const items: YouTubePlaylistItemRecord[] = chosenItems.map(({ video, sectionLabel }, idx) => ({
      id: `ytitem_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      playlistId,
      videoId: video.videoId,
      title: video.title,
      channelTitle: video.channelTitle,
      thumbnailUrl: video.thumbnailUrl,
      durationSeconds: video.durationSeconds,
      durationIso: video.durationIso,
      publishedAt: video.publishedAt,
      description: video.description,
      embeddable: video.embeddable,
      position: idx,
      completed: false,
      lastPositionSeconds: 0,
      studyNotes: "",
      sectionLabel,
      addedAt: now,
      updatedAt: now,
    }));

    const playlistRecord: YouTubePlaylistRecord = {
      id: playlistId,
      title: `${titlePrefix}${effectiveTopic}${titleSuffix}`.slice(0, 140),
      description: plannerNote,
      courseId,
      topic: effectiveTopic,
      objectives: (params.objectives || "").trim(),
      difficulty,
      language,
      studyTimeMinutes,
      examPrep,
      outline,
      sourceType: "ai_generated",
      youtubePlaylistId: null,
      youtubePlaylistUrl: null,
      sourceDocIds: docIds,
      sourceAssignmentIds: assignmentIds,
      activeVideoId: items[0]?.videoId || null,
      items,
      createdAt: now,
      updatedAt: now,
    };

    const saved = sharedDatabase.upsertYouTubePlaylist(playlistRecord);
    reportStage(totalStages, "Completed", `${saved.items.length} videos saved (${aiCallsUsed} AI calls)`, "completed");

    return {
      playlist: saved,
      usedOllama,
      ollamaModel,
      plannerNote,
      mode: requestedMode,
      aiCallsUsed,
      stagesCompleted,
    };
  }

  /**
   * Generates actionable learning tasks from curriculum sections & playlist videos.
   */
  public async generateTasksFromCurriculum(params: {
    playlistId?: string;
    courseId?: string | null;
    topic?: string;
    sections?: any[];
    items?: any[];
  }): Promise<{ tasks: any[]; usedOllama: boolean; count: number }> {
    const courseId = params.courseId || null;
    const topic = params.topic || "Study Session";
    const sections = Array.isArray(params.sections) ? params.sections : [];
    const items = Array.isArray(params.items) ? params.items : [];

    const now = Date.now();
    const generatedTasks: any[] = [];

    const ollamaCfg = aiStore.getOllamaSettings();
    const validUrl = validateOllamaBaseUrl(ollamaCfg.baseUrl);
    let usedOllama = false;

    const existingPendingTitles = new Set(
      sharedDatabase
        .getTasks(courseId || undefined)
        .filter((t) => t.status !== "completed")
        .map((t) => t.title.trim().toLowerCase())
    );

    const pushUniqueTask = (candidate: {
      id: string;
      courseId?: string;
      playlistId?: string;
      sectionLabel?: string;
      title: string;
      status: "pending";
      priority: "low" | "medium" | "high";
      dueDate?: string;
    }) => {
      const norm = candidate.title.trim().toLowerCase();
      if (existingPendingTitles.has(norm)) return;
      existingPendingTitles.add(norm);
      const taskObj = {
        ...candidate,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      sharedDatabase.upsertTask(taskObj);
      generatedTasks.push(taskObj);
    };

    if (ollamaCfg.enabled && validUrl.ok !== false) {
      try {
        const discovered = ollamaCfg.selectedModel
          ? [{ name: ollamaCfg.selectedModel }]
          : await ollamaAdapter.discoverModels(validUrl.origin, 1800);
        const model = discovered[0]?.name;
        if (model) {
          const prompt = [
            "You are an academic learning coach.",
            `Break down this study module into 3 to 5 concrete, actionable learning tasks for student topic "${topic}".`,
            `Curriculum modules: ${sections.map((s) => s.sectionLabel || s.title || s.focus).join("; ")}`,
            `Videos: ${items.slice(0, 5).map((it) => it.title).join("; ")}`,
            "Return ONLY valid JSON matching this schema:",
            `{"tasks":[{"title":"Actionable task description","priority":"high"|"medium"|"low","dueDays":1,"sectionLabel":"01. Module"}]}`,
          ].join("\n");

          const genRes = await ollamaAdapter.generate(
            validUrl.origin,
            {
              model,
              prompt,
              options: { temperature: 0.2, num_predict: 400 },
              keep_alive: ollamaCfg.keepAlive,
            },
            12000
          );

          const match = genRes.response.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            if (Array.isArray(parsed?.tasks) && parsed.tasks.length > 0) {
              usedOllama = true;
              parsed.tasks.slice(0, 6).forEach((t: any, idx: number) => {
                const dueDays = Number(t.dueDays) || idx + 1;
                const dueDate = new Date(now + dueDays * 86400000).toISOString().slice(0, 10);
                pushUniqueTask({
                  id: `task_curric_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                  courseId: courseId || undefined,
                  playlistId: params.playlistId,
                  sectionLabel: t.sectionLabel ? String(t.sectionLabel).slice(0, 80) : undefined,
                  title: String(t.title || `Review ${topic} module ${idx + 1}`).slice(0, 120),
                  status: "pending",
                  priority: ["low", "medium", "high"].includes(t.priority) ? t.priority : "medium",
                  dueDate,
                });
              });
            }
          }
        }
      } catch {}
    }

    // Deterministic fallback if Ollama wasn't used or returned empty
    if (generatedTasks.length === 0) {
      if (sections.length > 0) {
        sections.forEach((sec, idx) => {
          const label = sec.sectionLabel || sec.title || `Module 0${idx + 1}`;
          const dueDate = new Date(now + (idx + 1) * 86400000).toISOString().slice(0, 10);
          pushUniqueTask({
            id: `task_curric_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            courseId: courseId || undefined,
            playlistId: params.playlistId,
            sectionLabel: String(label).slice(0, 80),
            title: `Master ${label}: ${sec.focus || topic}`.slice(0, 120),
            status: "pending",
            priority: idx === 0 ? "high" : "medium",
            dueDate,
          });
        });
      } else if (items.length > 0) {
        items.slice(0, 4).forEach((it, idx) => {
          const dueDate = new Date(now + (idx + 1) * 86400000).toISOString().slice(0, 10);
          pushUniqueTask({
            id: `task_curric_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            courseId: courseId || undefined,
            playlistId: params.playlistId,
            title: `Watch & complete notes for: ${it.title}`.slice(0, 120),
            status: "pending",
            priority: "medium",
            dueDate,
          });
        });
      } else {
        pushUniqueTask({
          id: `task_curric_${now}_0_${Math.random().toString(36).slice(2, 6)}`,
          courseId: courseId || undefined,
          playlistId: params.playlistId,
          title: `Study session for: ${topic}`,
          status: "pending",
          priority: "high",
          dueDate: new Date(now + 86400000).toISOString().slice(0, 10),
        });
      }
    }

    return { tasks: generatedTasks, usedOllama, count: generatedTasks.length };
  }

  /**
   * Organizes student notes by topic using local Ollama or deterministic clustering.
   */
  public async organizeNotesByTopic(params: {
    notes: Array<{ id: string; title: string; content: string; tags?: string[] }>;
    courseId?: string | null;
  }): Promise<{ clusters: Array<{ topic: string; noteIds: string[]; summary: string; suggestedTags: string[] }>; usedOllama: boolean }> {
    const notes = params.notes || [];
    if (notes.length === 0) return { clusters: [], usedOllama: false };

    const ollamaCfg = aiStore.getOllamaSettings();
    const validUrl = validateOllamaBaseUrl(ollamaCfg.baseUrl);
    let usedOllama = false;

    if (ollamaCfg.enabled && validUrl.ok !== false) {
      try {
        const model = ollamaCfg.selectedModel || "llama3";
        const prompt = [
          "You are an academic learning assistant.",
          "Organize the following study notes into 2 to 4 thematic clusters by subject concept.",
          JSON.stringify(notes.map((n) => ({ id: n.id, title: n.title, content: n.content.slice(0, 200) }))),
          "Return ONLY valid JSON matching this schema:",
          `{"clusters":[{"topic":"Topic Concept Name","noteIds":["id1"],"summary":"Key takeaway summary","suggestedTags":["concept","review"]}]}`,
        ].join("\n");

        const genRes = await ollamaAdapter.generate(
          validUrl.origin,
          {
            model,
            prompt,
            options: { temperature: 0.2, num_predict: 450 },
            keep_alive: ollamaCfg.keepAlive,
          },
          12000
        );

        const match = genRes.response.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (Array.isArray(parsed?.clusters) && parsed.clusters.length > 0) {
            usedOllama = true;
            return { clusters: parsed.clusters, usedOllama: true };
          }
        }
      } catch {}
    }

    // Deterministic clustering by tag or title words
    const map = new Map<string, string[]>();
    notes.forEach((n) => {
      const key = (n.tags && n.tags[0]) || n.title.split(" ")[0] || "General Review";
      const existing = map.get(key) || [];
      existing.push(n.id);
      map.set(key, existing);
    });

    const clusters = Array.from(map.entries()).map(([topic, noteIds]) => ({
      topic,
      noteIds,
      summary: `Synthesized group of ${noteIds.length} study note${noteIds.length === 1 ? "" : "s"} under ${topic}.`,
      suggestedTags: [topic.toLowerCase(), "study-group", "reviewed"],
    }));

    return { clusters, usedOllama: false };
  }

  /**
   * Identifies topics requiring further study based on notes and unfinished tasks.
   */
  public async identifyTopicsForFurtherStudy(params: {
    notes: any[];
    tasks: any[];
    playlist?: any;
  }): Promise<{ topics: string[]; suggestions: string[]; recommendedSearchQuery: string; usedOllama: boolean }> {
    const unfinishedTasks = (params.tasks || []).filter((t) => t.status === "pending").map((t) => t.title);
    const notesSummary = (params.notes || []).map((n) => n.title).slice(0, 8);
    const playlistTopic = params.playlist?.topic || "Study Focus";

    const ollamaCfg = aiStore.getOllamaSettings();
    const validUrl = validateOllamaBaseUrl(ollamaCfg.baseUrl);
    let usedOllama = false;

    if (ollamaCfg.enabled && validUrl.ok !== false) {
      try {
        const model = ollamaCfg.selectedModel || "llama3";
        const prompt = [
          "You are an educational tutor.",
          `Analyze these unfinished tasks and student notes for topic "${playlistTopic}".`,
          `Unfinished tasks: ${unfinishedTasks.join("; ") || "None"}`,
          `Notes captured: ${notesSummary.join("; ") || "None"}`,
          "Identify 2 to 4 difficult concepts that need further study and a targeted YouTube search query.",
          "Return ONLY valid JSON matching this schema:",
          `{"topics":["Concept 1","Concept 2"],"suggestions":["Recommendation 1","Recommendation 2"],"recommendedSearchQuery":"search query for further study"}`,
        ].join("\n");

        const genRes = await ollamaAdapter.generate(
          validUrl.origin,
          {
            model,
            prompt,
            options: { temperature: 0.2, num_predict: 350 },
            keep_alive: ollamaCfg.keepAlive,
          },
          12000
        );

        const match = genRes.response.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (Array.isArray(parsed?.topics) && parsed.topics.length > 0) {
            return {
              topics: parsed.topics,
              suggestions: parsed.suggestions || [],
              recommendedSearchQuery: parsed.recommendedSearchQuery || `${playlistTopic} practice problems deep dive`,
              usedOllama: true,
            };
          }
        }
      } catch {}
    }

    const fallbackTopics = unfinishedTasks.length > 0
      ? unfinishedTasks.slice(0, 3).map((t) => t.replace(/^(watch|complete|review)\s*(and|&)?\s*/i, ""))
      : [`${playlistTopic} Advanced Mechanisms`, `${playlistTopic} Problem Solving`];

    return {
      topics: fallbackTopics,
      suggestions: [
        `Review foundational steps for ${fallbackTopics[0] || playlistTopic}`,
        `Solve worked exercises to test active recall before moving forward`,
      ],
      recommendedSearchQuery: `${fallbackTopics[0] || playlistTopic} worked examples tutorial`,
      usedOllama: false,
    };
  }

  /**
   * Creates study checklist tasks from saved notes content.
   */
  public async createChecklistFromNotes(params: {
    notes: any[];
    courseId?: string | null;
    playlistId?: string;
  }): Promise<{ tasks: any[]; count: number }> {
    const courseId = params.courseId || null;
    const now = Date.now();
    const createdTasks: any[] = [];

    const existingTitles = new Set(
      sharedDatabase
        .getTasks(courseId || undefined)
        .filter((t) => t.status !== "completed")
        .map((t) => t.title.trim().toLowerCase())
    );

    const addDedupedTask = (taskObj: any) => {
      const key = String(taskObj.title || "").trim().toLowerCase();
      if (!key || existingTitles.has(key)) return;
      existingTitles.add(key);
      sharedDatabase.upsertTask(taskObj);
      createdTasks.push(taskObj);
    };

    for (const note of params.notes || []) {
      const lines = String(note.content || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith("- [ ]") || l.startsWith("* [ ]") || l.startsWith("TODO:") || l.startsWith("-") || l.startsWith("*"));

      if (lines.length > 0) {
        lines.slice(0, 5).forEach((line, idx) => {
          const cleanText = line.replace(/^([-*]\s*(\[[ x]\])?|TODO:)\s*/i, "").trim();
          if (cleanText.length > 3) {
            addDedupedTask({
              id: `task_note_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
              courseId: courseId || undefined,
              playlistId: params.playlistId,
              videoId: note.videoId || undefined,
              title: `${cleanText} (from: ${note.title.slice(0, 30)})`.slice(0, 120),
              status: "pending" as const,
              priority: "medium" as const,
              dueDate: new Date(now + 86400000 * (idx + 1)).toISOString().slice(0, 10),
              isDemo: false,
              createdAt: now,
              updatedAt: now,
            });
          }
        });
      } else {
        addDedupedTask({
          id: `task_note_${now}_${Math.random().toString(36).slice(2, 6)}`,
          courseId: courseId || undefined,
          playlistId: params.playlistId,
          videoId: note.videoId || undefined,
          title: `Review notes: ${note.title.slice(0, 60)}`.slice(0, 120),
          status: "pending" as const,
          priority: "medium" as const,
          dueDate: new Date(now + 86400000 * 2).toISOString().slice(0, 10),
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    return { tasks: createdTasks, count: createdTasks.length };
  }

  /**
   * Generates a follow-up playlist grounded in YouTube Data API v3 from unfinished tasks/topics.
   */
  public async generateFollowUpPlaylist(
    params: {
      unfinishedTasks: string[];
      topics: string[];
      courseId?: string | null;
      difficulty?: "beginner" | "intermediate" | "advanced";
    },
    authHeader?: string
  ): Promise<{ playlist: YouTubePlaylistRecord }> {
    const queryBase = (params.topics[0] || params.unfinishedTasks[0] || "Advanced Study").slice(0, 60);
    const searchRes = await this.searchVideos(
      {
        query: `${queryBase} tutorial review`,
        maxResults: 5,
        videoDuration: "medium",
        embeddableOnly: true,
      },
      authHeader
    );

    const now = Date.now();
    const playlistId = `ytpl_followup_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const items: YouTubePlaylistItemRecord[] = searchRes.videos.map((v, idx) => ({
      id: `ytitem_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      playlistId,
      videoId: v.videoId,
      title: v.title,
      channelTitle: v.channelTitle,
      thumbnailUrl: v.thumbnailUrl,
      durationSeconds: v.durationSeconds,
      durationIso: v.durationIso,
      publishedAt: v.publishedAt,
      description: v.description,
      embeddable: v.embeddable,
      position: idx,
      completed: false,
      lastPositionSeconds: 0,
      studyNotes: `Follow-up topic: ${queryBase}`,
      sectionLabel: "Unfinished Tasks Review",
      addedAt: now,
      updatedAt: now,
    }));

    const playlistRecord: YouTubePlaylistRecord = {
      id: playlistId,
      title: `Follow-up Study: ${queryBase}`.slice(0, 140),
      description: `Generated follow-up playlist addressing unfinished tasks: ${params.unfinishedTasks.slice(0, 3).join(", ")}`,
      courseId: params.courseId || null,
      topic: queryBase,
      difficulty: params.difficulty || "intermediate",
      language: "en",
      studyTimeMinutes: Math.max(15, Math.round(items.reduce((s, it) => s + it.durationSeconds, 0) / 60)),
      examPrep: true,
      outline: [
        {
          sectionLabel: "01. Follow-Up Reinforcement",
          focus: `Clarify pending questions in ${queryBase}`,
          searchQuery: `${queryBase} tutorial review`,
          targetMinutes: 30,
        },
      ],
      sourceType: "ai_generated",
      youtubePlaylistId: null,
      youtubePlaylistUrl: null,
      sourceDocIds: [],
      sourceAssignmentIds: [],
      activeVideoId: items[0]?.videoId || null,
      items,
      createdAt: now,
      updatedAt: now,
    };

    const saved = sharedDatabase.upsertYouTubePlaylist(playlistRecord);
    return { playlist: saved };
  }

  /**
   * Continuous Learning Extension (Phase 3):
   * Appends 2–4 deduplicated next-step videos informed by completed items,
   * difficulty feedback (helpful / too_easy / too_hard), student notes, and unfinished tasks.
   */
  public async extendPlaylistContinuous(
    params: {
      playlistId: string;
      maxNewVideos?: number;
      useOllama?: boolean;
    },
    authHeader?: string
  ): Promise<{
    playlist: YouTubePlaylistRecord;
    addedCount: number;
    usedOllama: boolean;
    nextFocus: string;
    adaptiveReason: string;
  }> {
    const playlist = sharedDatabase.getYouTubePlaylist(params.playlistId);
    if (!playlist) {
      const err: YouTubeServiceError = {
        ok: false,
        code: "NOT_FOUND",
        status: 404,
        error: "Playlist not found",
      };
      throw err;
    }

    const existingItems = playlist.items || [];
    const existingVideoIds = new Set(existingItems.map((it) => it.videoId));
    const maxNew = Math.min(5, Math.max(1, Number(params.maxNewVideos) || 3));

    const tooHardItems = existingItems.filter((it) => it.feedback === "too_hard");
    const tooEasyItems = existingItems.filter((it) => it.feedback === "too_easy");
    const completedTitles = existingItems.filter((it) => it.completed).map((it) => it.title);

    const courseTasks = sharedDatabase
      .getTasks(playlist.courseId || undefined)
      .filter((t) => t.status !== "completed" && (!t.playlistId || t.playlistId === playlist.id))
      .slice(0, 6);
    const courseNotes = sharedDatabase
      .getNotes(playlist.courseId || undefined)
      .filter((n) => !n.playlistId || n.playlistId === playlist.id)
      .slice(0, 6);

    let adaptiveReason = "Progressive continuation";
    let difficultyShift = playlist.difficulty;
    if (tooHardItems.length > tooEasyItems.length) {
      adaptiveReason = "Stepping back with clearer foundational explanations based on difficulty feedback";
      difficultyShift = "beginner";
    } else if (tooEasyItems.length > tooHardItems.length) {
      adaptiveReason = "Advancing to deeper technical examples based on mastery feedback";
      difficultyShift = "advanced";
    } else if (courseTasks.length > 0) {
      adaptiveReason = "Reinforcing unfinished study tasks and recent notes";
    }

    let nextFocus =
      tooHardItems[0]?.title ||
      courseTasks[0]?.title.replace(/^(watch\s*(&|and)?\s*complete notes for:|review notes:|master\s+)/i, "").slice(0, 60) ||
      `${playlist.topic || playlist.title} advanced applications`;
    let searchQueries = [
      `${playlist.topic || playlist.title} ${difficultyShift === "beginner" ? "step by step fundamentals" : difficultyShift === "advanced" ? "deep dive design case study" : "worked examples"}`,
    ];

    let usedOllama = false;
    const ollamaCfg = aiStore.getOllamaSettings();
    const validUrl = validateOllamaBaseUrl(ollamaCfg.baseUrl);
    if (params.useOllama !== false && ollamaCfg.enabled && validUrl.ok !== false) {
      try {
        const discovered = ollamaCfg.selectedModel
          ? [{ name: ollamaCfg.selectedModel }]
          : await ollamaAdapter.discoverModels(validUrl.origin, 1800);
        const model = discovered[0]?.name;
        if (model) {
          const prompt = [
            "You are a continuous-learning curriculum tutor.",
            `Playlist Topic: ${playlist.topic || playlist.title} (target level: ${difficultyShift})`,
            `Feedback Signal: ${adaptiveReason}`,
            completedTitles.length > 0 ? `Completed videos: ${completedTitles.slice(-5).join("; ")}` : "",
            tooHardItems.length > 0 ? `Marked too hard: ${tooHardItems.map((i) => i.title).join("; ")}` : "",
            courseTasks.length > 0 ? `Unfinished tasks: ${courseTasks.map((t) => t.title).join("; ")}` : "",
            courseNotes.length > 0 ? `Notes captured: ${courseNotes.map((n) => n.title).join("; ")}` : "",
            `Propose a concise next focus subtopic and 2 targeted YouTube search queries (not duplicating previous videos).`,
            `Return ONLY valid JSON: {"nextFocus":"...","queries":["query 1","query 2"]}`,
          ]
            .filter(Boolean)
            .join("\n");

          const res = await this.callOllamaJsonStage<{ nextFocus?: string; queries?: string[] }>(
            validUrl.origin,
            model,
            ollamaCfg.keepAlive,
            prompt,
            260
          );
          if (res?.queries && Array.isArray(res.queries) && res.queries.length > 0) {
            usedOllama = true;
            if (res.nextFocus) nextFocus = String(res.nextFocus).slice(0, 90);
            searchQueries = res.queries.map((q) => String(q).slice(0, 85)).slice(0, 2);
          }
        }
      } catch {}
    }

    const candidates: YouTubeVideoResult[] = [];
    for (const q of searchQueries.slice(0, 2)) {
      const sr = await this.searchVideos(
        {
          query: q,
          maxResults: 6,
          language: playlist.language || "en",
          videoDuration: "medium",
          embeddableOnly: true,
        },
        authHeader
      );
      for (const vid of sr.videos) {
        if (existingVideoIds.has(vid.videoId)) continue;
        if (candidates.some((c) => c.videoId === vid.videoId)) continue;
        if (vid.durationSeconds > 0 && vid.durationSeconds < 45) continue;
        candidates.push(vid);
      }
    }

    candidates.sort((a, b) => (b.qualityScore || 50) - (a.qualityScore || 50));
    const toAppend = candidates.slice(0, maxNew);
    const now = Date.now();
    let basePos = existingItems.length;

    for (const vid of toAppend) {
      sharedDatabase.upsertYouTubePlaylistItem({
        id: `ytitem_ext_${now}_${basePos}_${Math.random().toString(36).slice(2, 6)}`,
        playlistId: playlist.id,
        videoId: vid.videoId,
        title: vid.title,
        channelTitle: vid.channelTitle,
        thumbnailUrl: vid.thumbnailUrl,
        durationSeconds: vid.durationSeconds,
        durationIso: vid.durationIso,
        publishedAt: vid.publishedAt,
        description: vid.description,
        embeddable: vid.embeddable,
        position: basePos++,
        completed: false,
        lastPositionSeconds: 0,
        studyNotes: "",
        sectionLabel: `Next Batch: ${nextFocus.slice(0, 42)}`,
        addedAt: now,
        updatedAt: now,
      });
    }

    const updated = sharedDatabase.getYouTubePlaylist(playlist.id) || playlist;
    return {
      playlist: updated,
      addedCount: toAppend.length,
      usedOllama,
      nextFocus,
      adaptiveReason,
    };
  }
}

export const youtubeService = new YouTubeService();

