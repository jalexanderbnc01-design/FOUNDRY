/**
 * Student Hub — client loaders (Phase 6B).
 *
 * Reads ONLY the existing Phase 3–5 student routes. No new server routes, no
 * new data authority, no demo fallback. Every failure becomes an explicit
 * SourceResult state; nothing is substituted.
 */
import {
  classifyFailure,
  mapLessonStructure,
  type HubLessonStructure,
  mapFeedPosts,
  mapMastery,
  mapRecommendations,
  mapStudentCourses,
  type HubCourse,
  type HubFeedPost,
  type HubMastery,
  type HubRecommendation,
  type SourceResult,
} from "./studentHubModel";

export interface FetchOptions {
  signal?: AbortSignal;
  now?: () => number;
}

/**
 * Fetches one student source and maps it. Aborts are re-thrown so callers can
 * ignore them. Any other failure becomes an explicit state.
 */
export async function fetchStudentSource<T>(
  path: string,
  parse: (body: unknown) => T,
  isEmpty: (data: T) => boolean,
  opts: FetchOptions = {},
): Promise<SourceResult<T>> {
  const now = opts.now ?? Date.now;
  let res: Response;
  try {
    res = await fetch(path, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    return { state: "offline", data: null, fetchedAt: null, detail: "The FOUNDRY server did not respond." };
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const failure = classifyFailure(res.status, body);
    return { state: failure.state, data: null, fetchedAt: null, detail: failure.detail };
  }

  const data = parse(body);
  if (isEmpty(data)) {
    return { state: "empty", data, fetchedAt: now(), detail: "No real records are available for this source." };
  }
  return { state: "ok", data, fetchedAt: now(), detail: "Loaded from the Student Hub service. Fields marked not connected are not from the institution." };
}

export interface HubSnapshot {
  courses: SourceResult<HubCourse[]>;
  mastery: SourceResult<HubMastery[]>;
  recommendations: SourceResult<HubRecommendation[]>;
  feed: SourceResult<{ posts: HubFeedPost[]; dropped: number }>;
  loadedAt: number;
}

/** Loads the student-level sources in parallel. Each source fails on its own. */
export async function loadStudentSnapshot(opts: FetchOptions = {}): Promise<HubSnapshot> {
  const now = opts.now ?? Date.now;
  const [courses, mastery, recommendations, feed] = await Promise.all([
    fetchStudentSource("/api/academic/student/courses", mapStudentCourses, (d) => d.length === 0, opts),
    fetchStudentSource("/api/academic/student/mastery", mapMastery, (d) => d.length === 0, opts),
    fetchStudentSource("/api/academic/student/recommendations", mapRecommendations, (d) => d.length === 0, opts),
    fetchStudentSource(
      "/api/academic/student/feed?limit=10",
      mapFeedPosts,
      (d) => d.posts.length === 0,
      opts,
    ),
  ]);
  return { courses, mastery, recommendations, feed, loadedAt: now() };
}

/**
 * Loads the lesson structure of one enrolled course. The caller passes the
 * package and course identifiers taken from the real course list.
 */
export async function loadCourseStructure(
  packageId: string,
  courseId: string,
  opts: FetchOptions = {},
): Promise<SourceResult<HubLessonStructure>> {
  const path = `/api/academic/student/packages/${encodeURIComponent(packageId)}/structure?courseId=${encodeURIComponent(courseId)}`;
  return fetchStudentSource(path, mapLessonStructure, (d) => d.lessons.length === 0, opts);
}
