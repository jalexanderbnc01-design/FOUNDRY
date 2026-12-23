/**
 * Foundry Stage 2 — Intelligent Intent Router & Context/Tool Scoper
 * 1. Deterministically handles simple direct commands (YouTube search/playback,
 *    app launch/close, assignments, grades) with 0 AI tokens and zero latency.
 * 2. For open-ended prompts routed to Ollama, selects ONLY relevant context domains
 *    and relevant tool definitions so small/medium context models never overflow.
 */
import { applicationRegistry } from "../ApplicationRegistry";
import { windowManager } from "../WindowManager";
import { sharedContextManager } from "../SharedContextManager";
import { sharedDatabaseClient } from "../data/SharedDatabaseClient";
import { youtubeStudioClient, formatSeconds, YouTubeVideoResult } from "../youtube/YouTubeStudioClient";
import { AIOperatingMode, AIToolCallRecord, ChatSourceRef } from "./types";

export interface PromptRoutingPlan {
  domains: Set<
    | "youtube"
    | "academic"
    | "knowledge"
    | "apps"
    | "canvas"
    | "layout"
    | "google"
    | "vision"
    | "general"
  >;
  includeWorkspace: boolean;
  includeCourse: boolean;
  includeCanvas: boolean;
  includeOpenApps: boolean;
  includeYouTube: boolean;
  shouldRetrieveRag: boolean;
  shouldLoadMemories: boolean;
  maxRagChunks: number;
  maxMemoryItems: number;
  maxToolCount: number;
  selectedToolNames: string[];
}

export interface DeterministicIntentResult {
  handled: boolean;
  intentName?: string;
  content?: string;
  toolCalls?: AIToolCallRecord[];
  sources?: ChatSourceRef[];
}

const APP_SYNONYMS: Array<{ patterns: RegExp[]; appId: string; displayName: string }> = [
  {
    patterns: [/\byoutube(?:\s+learning)?(?:\s+studio)?\b/i],
    appId: "youtube-learning-studio",
    displayName: "YouTube Learning Studio",
  },
  {
    patterns: [/\bsticky\s*notes?\b/i],
    appId: "sticky-notes",
    displayName: "Sticky Notes Studio",
  },
  {
    patterns: [/\bflashcards?\b/i, /\bdigital\s+flashcards?\b/i],
    appId: "digital-flashcards",
    displayName: "Digital Flashcards Studio",
  },
  {
    patterns: [/\b(?:finals?\s+)?study\s*guide\b/i],
    appId: "finals-study-guide",
    displayName: "Finals Study Guide",
  },
  {
    patterns: [/\bknowledge\s*base\b/i, /\bstudy\s+library\b/i],
    appId: "knowledge-base",
    displayName: "Knowledge Base",
  },
  {
    patterns: [/\b(?:student\s+)?planner\b/i, /\bcommand\s*center\b/i, /\bcalendar\b/i],
    appId: "student-command-center",
    displayName: "Student Command Center",
  },
  {
    patterns: [/\bcountdown\b/i, /\btimer\b/i],
    appId: "countdown",
    displayName: "Countdown",
  },
  {
    patterns: [/\bchoice\s*board\b/i],
    appId: "choice-board",
    displayName: "Choice Board Studio",
  },
  {
    patterns: [/\bessay\s*(?:to)?\s*slides?\b/i],
    appId: "essay-to-slides",
    displayName: "Essay to Slides",
  },
];

function genToolRec(
  toolName: string,
  args: Record<string, any>,
  result: any,
  durationMs: number
): AIToolCallRecord {
  return {
    id: `tc_det_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    toolName,
    arguments: args,
    status: "executed",
    result,
    durationMs,
  };
}

function dispatchYouTubeControl(detail: {
  action: "pause" | "play" | "toggle" | "open_video" | "search";
  videoId?: string;
  video?: YouTubeVideoResult;
  query?: string;
  videos?: YouTubeVideoResult[];
}) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("foundry:youtube-control", { detail }));
  }
}

function extractYouTubeIdFromText(text: string): string | null {
  const m1 = text.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (m1) return m1[1];
  const m2 = text.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (m2) return m2[1];
  return null;
}

/**
 * Deterministically execute high-confidence single-intent commands without
 * invoking an LLM or inflating prompt context.
 */
export async function tryExecuteDeterministicIntent(
  rawPrompt: string
): Promise<DeterministicIntentResult> {
  const prompt = (rawPrompt || "").trim();
  if (!prompt || prompt.length > 240) {
    return { handled: false };
  }

  // Skip complex multi-step analytical prompts so the model handles nuanced requests
  if (
    /\b(explain|analyze|summarize|compare|why|how does|write an essay|help me understand|quiz me)\b/i.test(
      prompt
    )
  ) {
    return { handled: false };
  }

  // 1. Pause / Resume YouTube playback
  if (
    /^(?:please\s+)?(?:pause|stop)\s+(?:the\s+)?(?:video|playback|youtube|player)\.?$/i.test(prompt) ||
    /^(?:please\s+)?pause\.?$/i.test(prompt)
  ) {
    const t0 = Date.now();
    dispatchYouTubeControl({ action: "pause" });
    return {
      handled: true,
      intentName: "youtube.pause_playback",
      content: "Paused video playback in **YouTube Learning Studio**.",
      toolCalls: [
        genToolRec(
          "youtube.control_playback",
          { action: "pause" },
          { action: "pause", executed: true },
          Date.now() - t0
        ),
      ],
    };
  }

  if (
    /^(?:please\s+)?(?:resume|unpause|continue|play)\s+(?:the\s+)?(?:video|playback|youtube|player)\.?$/i.test(
      prompt
    )
  ) {
    const t0 = Date.now();
    windowManager.open("youtube-learning-studio");
    dispatchYouTubeControl({ action: "play" });
    return {
      handled: true,
      intentName: "youtube.resume_playback",
      content: "Resumed video playback in **YouTube Learning Studio**.",
      toolCalls: [
        genToolRec(
          "youtube.control_playback",
          { action: "play" },
          { action: "play", executed: true },
          Date.now() - t0
        ),
      ],
    };
  }

  // 2. Find / search a YouTube video (e.g., "Find a video about Revit")
  const searchMatch = prompt.match(
    /^(?:please\s+)?(?:find|search(?:\s+for)?|look\s*up|show\s+me)\s+(?:a\s+|some\s+|me\s+)?(?:youtube\s+)?videos?\s+(?:about|on|for|regarding)?\s*(.+?)[.?!]*$/i
  );
  if (searchMatch && searchMatch[1]?.trim()) {
    const query = searchMatch[1].trim();
    const t0 = Date.now();
    try {
      const res = await youtubeStudioClient.searchVideos({ query, maxResults: 5 });
      windowManager.open("youtube-learning-studio");
      dispatchYouTubeControl({ action: "search", query, videos: res.videos });

      if (res.videos.length === 0) {
        return {
          handled: true,
          intentName: "youtube.search_videos",
          content: `No educational YouTube videos were found for **"${query}"**. Try broadening your search terms in **YouTube Learning Studio**.`,
          toolCalls: [
            genToolRec("youtube.search_videos", { query, maxResults: 5 }, { count: 0 }, Date.now() - t0),
          ],
        };
      }

      const lines = res.videos.map(
        (v, i) =>
          `${i + 1}. **[${v.title}](${v.youtubeUrl})** — ${v.channelTitle} (\`${formatSeconds(
            v.durationSeconds
          )}\`${v.embeddable ? "" : ", opens on YouTube"})`
      );
      return {
        handled: true,
        intentName: "youtube.search_videos",
        content: `Found **${res.videos.length}** real YouTube videos for **"${query}"**${
          res.cached ? " *(cached)*" : ""
        } and loaded them in **YouTube Learning Studio**:\n\n${lines.join("\n")}`,
        toolCalls: [
          genToolRec(
            "youtube.search_videos",
            { query, maxResults: 5 },
            { count: res.videos.length, cached: res.cached },
            Date.now() - t0
          ),
        ],
      };
    } catch (err: any) {
      return {
        handled: true,
        intentName: "youtube.search_videos",
        content: `Could not search YouTube for **"${query}"**: ${
          err?.message || "YouTube Data API request failed."
        }`,
      };
    }
  }

  // 3. Open / play a YouTube video ("Open a YouTube video [on X / URL]" or "Play a video about Revit")
  const openVideoMatch = prompt.match(
    /^(?:please\s+)?(?:open|play|watch|start)\s+(?:a\s+|the\s+)?(?:youtube\s+)?video(?:\s+(?:about|on|for)?\s*(.+))?[.?!]*$/i
  );
  if (openVideoMatch) {
    const topicOrUrl = (openVideoMatch[1] || "").trim();
    const explicitId = extractYouTubeIdFromText(topicOrUrl);
    const t0 = Date.now();
    windowManager.open("youtube-learning-studio");

    if (explicitId) {
      dispatchYouTubeControl({ action: "open_video", videoId: explicitId });
      return {
        handled: true,
        intentName: "youtube.open_video",
        content: `Opened YouTube video \`${explicitId}\` inside **YouTube Learning Studio**.`,
        toolCalls: [
          genToolRec(
            "youtube.open_video",
            { videoId: explicitId },
            { opened: true, videoId: explicitId },
            Date.now() - t0
          ),
        ],
      };
    }

    if (topicOrUrl) {
      try {
        const res = await youtubeStudioClient.searchVideos({
          query: topicOrUrl,
          maxResults: 5,
          embeddableOnly: true,
        });
        const picked = res.videos[0];
        if (picked) {
          dispatchYouTubeControl({ action: "open_video", video: picked, videos: res.videos });
          return {
            handled: true,
            intentName: "youtube.open_video",
            content: `Opened **[${picked.title}](${picked.youtubeUrl})** by ${
              picked.channelTitle
            } (\`${formatSeconds(picked.durationSeconds)}\`) in **YouTube Learning Studio**.`,
            toolCalls: [
              genToolRec(
                "youtube.open_video",
                { query: topicOrUrl, videoId: picked.videoId },
                { opened: true, title: picked.title, videoId: picked.videoId },
                Date.now() - t0
              ),
            ],
          };
        }
      } catch {}
    }

    // Fallback: open active video / playlist in YouTube Learning Studio
    const snap = youtubeStudioClient.getRuntimeContextSnapshot();
    if (snap.activeItem) {
      dispatchYouTubeControl({ action: "play" });
      return {
        handled: true,
        intentName: "youtube.open_video",
        content: `Opened **YouTube Learning Studio** and started **"${snap.activeItem.title}"**.`,
        toolCalls: [
          genToolRec(
            "youtube.open_video",
            { videoId: snap.activeItem.videoId },
            { opened: true, title: snap.activeItem.title },
            Date.now() - t0
          ),
        ],
      };
    }

    dispatchYouTubeControl({ action: "open_video" });
    return {
      handled: true,
      intentName: "youtube.open_video",
      content:
        "Opened **YouTube Learning Studio**. Choose a video from your playlists or enter a topic to start watching.",
      toolCalls: [
        genToolRec("youtube.open_studio", {}, { opened: true }, Date.now() - t0),
      ],
    };
  }

  // 4. Open or Close an application ("Open an application", "Open Flashcards", "Open Knowledge Base", etc.)
  const appCmdMatch = prompt.match(
    /^(?:please\s+)?(open|launch|show|focus|close|hide)\s+(?:the\s+)?(.+?)(?:\s+app(?:lication)?)?[.?!]*$/i
  );
  if (appCmdMatch) {
    const verb = appCmdMatch[1].toLowerCase();
    const targetPhrase = appCmdMatch[2].trim();

    if (/^(?:an\s+)?app(?:lication)?s?$/i.test(targetPhrase) && verb !== "close" && verb !== "hide") {
      const t0 = Date.now();
      const apps = applicationRegistry.list().filter((a) => a.enabled);
      const listMd = apps.map((a) => `- **${a.name}** (\`${a.id}\`)`).join("\n");
      return {
        handled: true,
        intentName: "app.list",
        content: `Here are the available Foundry applications you can open:\n\n${listMd}\n\nSay e.g. **"Open YouTube Learning Studio"** or **"Open Digital Flashcards"**.`,
        toolCalls: [genToolRec("app.list", {}, { count: apps.length }, Date.now() - t0)],
      };
    }

    let matchedAppId: string | null = null;
    let matchedName = targetPhrase;

    for (const entry of APP_SYNONYMS) {
      if (entry.patterns.some((rx) => rx.test(targetPhrase))) {
        matchedAppId = entry.appId;
        matchedName = entry.displayName;
        break;
      }
    }

    if (!matchedAppId) {
      const lowerTarget = targetPhrase.toLowerCase();
      const found = applicationRegistry
        .list()
        .find(
          (a) =>
            a.id.toLowerCase() === lowerTarget ||
            a.name.toLowerCase() === lowerTarget ||
            a.name.toLowerCase().includes(lowerTarget)
        );
      if (found) {
        matchedAppId = found.id;
        matchedName = found.name;
      }
    }

    if (matchedAppId) {
      const t0 = Date.now();
      if (verb === "close" || verb === "hide") {
        const closed = applicationRegistry.close(matchedAppId);
        return {
          handled: true,
          intentName: "app.close",
          content: closed
            ? `Closed **${matchedName}**.`
            : `**${matchedName}** is not currently open.`,
          toolCalls: [
            genToolRec("app.close", { appId: matchedAppId }, { closed }, Date.now() - t0),
          ],
        };
      } else {
        const launch = applicationRegistry.launch(matchedAppId);
        return {
          handled: true,
          intentName: "app.open",
          content: launch.success
            ? `Opened **${matchedName}**.`
            : `Could not open **${matchedName}**: ${launch.error || "application unavailable"}.`,
          toolCalls: [
            genToolRec("app.open", { appId: matchedAppId }, launch, Date.now() - t0),
          ],
        };
      }
    }
  }

  // 5. Show my assignments
  if (
    /^(?:please\s+)?(?:show|display|list|get|what\s+are|check)\s+(?:my\s+)?assignments(?:\s+(?:for\s+([A-Z]{2,6}[-\s]?\d{2,4})))?[.?!]*$/i.test(
      prompt
    )
  ) {
    const t0 = Date.now();
    const courseMatch = prompt.match(/\b([A-Z]{2,6}[-\s]?\d{2,4})\b/i);
    const courseFilter = courseMatch ? courseMatch[1].toUpperCase() : undefined;
    const assignments = await sharedDatabaseClient.fetchAssignments(courseFilter);
    const activeCourse = courseFilter || sharedContextManager.getContext().activeCourseId;

    if (assignments.length === 0) {
      return {
        handled: true,
        intentName: "academic.get_assignments",
        content: activeCourse
          ? `No assignments are recorded${courseFilter ? ` for **${courseFilter}**` : ""} right now.`
          : "No assignments are currently stored in Foundry.",
        toolCalls: [
          genToolRec("academic.get_assignments", { courseId: courseFilter }, { count: 0 }, Date.now() - t0),
        ],
      };
    }

    const lines = assignments.slice(0, 12).map((a: any) => {
      const courseTag = a.courseId ? `\`${a.courseId}\` ` : "";
      const due = a.dueLabel || a.dueDate || "No due date";
      const pct = typeof a.progress === "number" ? ` · ${a.progress}%` : "";
      return `- ${courseTag}**${a.title}** — ${due} (${a.status || "pending"}${pct})`;
    });

    return {
      handled: true,
      intentName: "academic.get_assignments",
      content: `**Your Assignments (${assignments.length}):**\n\n${lines.join("\n")}`,
      toolCalls: [
        genToolRec(
          "academic.get_assignments",
          { courseId: courseFilter },
          { count: assignments.length },
          Date.now() - t0
        ),
      ],
    };
  }

  // 6. Display my grades
  if (
    /^(?:please\s+)?(?:show|display|list|get|what\s+are|check)\s+(?:my\s+)?(?:current\s+)?grades(?:\s+and\s+gpa)?[.?!]*$/i.test(
      prompt
    )
  ) {
    const t0 = Date.now();
    const courses = await sharedDatabaseClient.fetchCourses();
    const simBundle = sharedDatabaseClient.getSimulationBundle();
    const simCourses = Array.isArray(simBundle?.courses) ? simBundle.courses : [];
    const merged = (courses.length > 0 ? courses : simCourses) as any[];

    if (merged.length === 0) {
      return {
        handled: true,
        intentName: "academic.get_courses",
        content: "No enrolled courses or grades are stored in Foundry yet.",
        toolCalls: [genToolRec("academic.get_courses", {}, { count: 0 }, Date.now() - t0)],
      };
    }

    const lines: string[] = [];
    let gradeSum = 0;
    let gradeCount = 0;
    for (const c of merged) {
      const simMatch = simCourses.find((sc: any) => sc.code === c.code || sc.id === c.id);
      const grade =
        typeof c.currentGrade === "number"
          ? c.currentGrade
          : typeof simMatch?.currentGrade === "number"
          ? simMatch.currentGrade
          : null;
      if (grade !== null) {
        gradeSum += grade;
        gradeCount += 1;
      }
      lines.push(
        `- **${c.code}** — ${c.name}: **${grade !== null ? `${grade}%` : "No grade recorded"}**`
      );
    }

    const avgLine =
      gradeCount > 0
        ? `\n\nAverage across ${gradeCount} graded course${gradeCount === 1 ? "" : "s"}: **${(
            gradeSum / gradeCount
          ).toFixed(1)}%**`
        : "";

    return {
      handled: true,
      intentName: "academic.get_courses",
      content: `**Your Current Course Grades:**\n\n${lines.join("\n")}${avgLine}`,
      toolCalls: [
        genToolRec("academic.get_courses", {}, { count: merged.length }, Date.now() - t0),
      ],
    };
  }

  return { handled: false };
}

/**
 * Compute selective context & tool routing plan for LLM-handled prompts
 * so irrelevant registries, canvas dumps, and KB chunks are excluded up front.
 */
export function planPromptScope(params: {
  prompt: string;
  mode: AIOperatingMode;
  hasAttachments: boolean;
  hasCanvasSelection: boolean;
  supportsVision: boolean;
  effectiveContextTokens: number;
}): PromptRoutingPlan {
  const q = (params.prompt || "").toLowerCase();
  const domains: PromptRoutingPlan["domains"] = new Set();

  const mentionsYouTube = /\b(youtube|video|videos|playlist|watch|playback|pause|timestamp|lecture video)\b/i.test(q);
  const mentionsAcademic = /\b(course|class|assignment|homework|due|grade|gpa|exam|final|quiz|midterm|flashcard|study guide|syllabus|planner|countdown|schedule)\b/i.test(q);
  const mentionsKnowledge = /\b(doc|document|pdf|markdown|note|notes|knowledge base|reading|file|paper|article|summary|summarize|analyze|excerpt|source|cite)\b/i.test(q);
  const mentionsApps = /\b(open|close|launch|focus|app|application|window|sticky note)\b/i.test(q);
  const mentionsLayout = /\b(arrange|layout|grid|timeline|tree|mind map|mindmap|flowchart|kanban|cluster|align|distribute|connect|build workspace|create workspace|diagram)\b/i.test(q);
  const mentionsCanvas =
    params.hasCanvasSelection ||
    mentionsLayout ||
    /\b(canvas|whiteboard|board|selection|selected|frame|shape|sticky|connector|object|objects)\b/i.test(q);
  const mentionsGoogle = /\b(google|drive|gmail|calendar|classroom|docs|slides|sheets|forms)\b/i.test(q);
  const mentionsVision =
    params.supportsVision && /\b(image|screenshot|picture|photo|look at|visual|diagram)\b/i.test(q);

  if (mentionsYouTube) domains.add("youtube");
  if (mentionsAcademic) domains.add("academic");
  if (mentionsKnowledge || params.hasAttachments) domains.add("knowledge");
  if (mentionsApps) domains.add("apps");
  if (mentionsCanvas) domains.add("canvas");
  if (mentionsLayout || params.mode === "build") domains.add("layout");
  if (mentionsGoogle) domains.add("google");
  if (mentionsVision) domains.add("vision");
  if (domains.size === 0) domains.add("general");

  const isSmallContext = params.effectiveContextTokens <= 4096;
  const asksMutatingAction =
    params.mode !== "chat" &&
    params.mode !== "review" &&
    /\b(open|close|launch|create|make|build|generate|add|move|connect|arrange|layout|align|save|export|search|find|list|show|play|pause|delete)\b/i.test(
      q
    );

  // Select focused subset of tools instead of injecting all 154 tools (~11.8k tokens)
  const selectedToolSet = new Set<string>();
  const addTools = (names: string[]) => names.forEach((n) => selectedToolSet.add(n));

  if (params.mode !== "chat") {
    if (domains.has("youtube")) {
      addTools([
        "youtube.open_studio",
        "youtube.search_videos",
        "youtube.list_playlists",
        "youtube.generate_playlist",
        "youtube.extend_playlist",
        "youtube.create_tasks_from_playlist",
        "youtube.open_video",
        "youtube.control_playback",
        "youtube.seek_timestamp",
        "youtube.add_bookmark",
        "youtube.add_note",
      ]);
    }
    if (domains.has("apps")) {
      addTools(["app.list", "app.open", "app.close", "app.focus", "window.focus"]);
    }
    if (domains.has("academic")) {
      addTools([
        "academic.get_courses",
        "academic.get_assignments",
        "academic.get_tasks",
        "academic.create_task",
        "studyguide.create_guide",
        "flashcards.create_deck",
      ]);
    }
    if (domains.has("knowledge")) {
      addTools(["knowledge.search", "knowledge.get_document", "rag.retrieve", "memory.search"]);
    }
    if (domains.has("google")) {
      addTools([
        "google.drive.search",
        "google.docs.read",
        "google.calendar.list_events",
        "google.tasks.list",
        "google.classroom.get_coursework",
        "google.gmail.search_academic",
      ]);
    }
    if (domains.has("canvas")) {
      addTools([
        "canvas.get_selection",
        "canvas.get_objects",
        "canvas.create_note",
        "canvas.create_text",
        "canvas.create_shape",
        "canvas.create_frame",
        "canvas.connect_objects",
        "canvas.move_object",
        "canvas.update_content",
      ]);
    }
    if (domains.has("layout")) {
      addTools([
        "layout.analyze_selection",
        "layout.generate_grid",
        "layout.generate_flowchart",
        "layout.generate_mind_map",
        "layout.generate_timeline",
        "connections.create",
        "workspace.generate_plan",
        "workspace.apply_plan",
      ]);
    }
    if (domains.has("vision")) {
      addTools(["vision.capture_selection", "vision.inspect_image", "vision.analyze_diagram"]);
    }

    // Pure Q&A or document analysis with zero action verbs doesn't need tool schemas cluttering small models
    if (!asksMutatingAction && !domains.has("layout") && !domains.has("canvas") && selectedToolSet.size === 0) {
      // keep 0 tools for clean Q&A
    } else if (selectedToolSet.size === 0 && asksMutatingAction) {
      addTools(["app.open", "canvas.get_selection", "canvas.create_note", "academic.get_assignments"]);
    }
  }

  // Cap tool count strictly by context size
  const maxToolCount = isSmallContext ? 6 : params.effectiveContextTokens <= 8192 ? 10 : 14;

  // Document/concept Q&A shouldn't drag unrelated canvas objects unless requested
  const shouldRetrieveRag =
    domains.has("knowledge") ||
    domains.has("academic") ||
    (domains.has("general") && q.split(/\s+/).length >= 3 && !domains.has("apps") && !domains.has("youtube"));

  return {
    domains,
    includeWorkspace: domains.has("canvas") || domains.has("layout") || domains.has("apps"),
    includeCourse: domains.has("academic") || domains.has("knowledge") || domains.has("youtube"),
    includeCanvas: domains.has("canvas") || domains.has("layout"),
    includeOpenApps: domains.has("apps") || domains.has("layout"),
    includeYouTube: domains.has("youtube"),
    shouldRetrieveRag,
    shouldLoadMemories: domains.has("academic") || domains.has("knowledge") || domains.has("general"),
    maxRagChunks: isSmallContext ? 2 : 4,
    maxMemoryItems: isSmallContext ? 3 : 6,
    maxToolCount,
    selectedToolNames: Array.from(selectedToolSet).slice(0, maxToolCount),
  };
}
