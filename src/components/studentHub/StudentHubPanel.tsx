/**
 * Student Hub panel (Phase 6B). Presentation only: all data comes from the
 * real-data adapters in src/services/studentHub. Missing or unauthorised
 * sources show an explicit state; nothing is filled with demo data.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SpatialModal } from "../spatial/SpatialGlass";
import {
  NOT_CONNECTED_COPY,
  resolveSelectedCourse,
  type HubCourse,
  type HubFeedPost,
  type HubLessonStructure,
  type HubMastery,
  type HubRecommendation,
  type SourceResult,
  type SourceState,
} from "../../services/studentHub/studentHubModel";
import { PracticeActivityDraft, ResourceCollectionDraft } from "./ContentEngineDrafts";
import {
  loadCourseStructure,
  loadStudentSnapshot,
  type HubSnapshot,
} from "../../services/studentHub/studentHubClient";

export const STUDENT_HUB_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "courses", label: "Courses" },
  { id: "assignments", label: "Assignments" },
  { id: "progress", label: "Progress" },
  { id: "study-plan", label: "Study Plan" },
  { id: "practice", label: "Practice" },
  { id: "resources", label: "Resources" },
  { id: "academic", label: "Academic Information" },
  { id: "actions", label: "Action Items" },
  { id: "financial", label: "Financial" },
  { id: "personal", label: "Personal" },
  { id: "documents", label: "Documents" },
] as const;

export type StudentHubSection = (typeof STUDENT_HUB_SECTIONS)[number]["id"];

/**
 * Reads a `#student-hub?section=…&course=…` deep link. Returns null when the
 * hash is not a Student Hub link, so the Hub stays closed. Unknown sections
 * fall back to the overview.
 */
export function readStudentHubHash(hash: string): { section: StudentHubSection; courseKey: string | null } | null {
  if (!hash.startsWith("#student-hub")) return null;
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const params = new URLSearchParams(query);
  const requested = params.get("section");
  const known = STUDENT_HUB_SECTIONS.find((s) => s.id === requested);
  return { section: known ? known.id : "overview", courseKey: params.get("course") };
}

const STATE_TEXT: Record<SourceState, string> = {
  loading: "Loading…",
  ok: "Loaded",
  empty: "No real records yet",
  partial: "Partly loaded",
  "not-connected": "Not connected",
  "identity-not-configured": "Identity not configured",
  unauthorized: "Not authorised",
  offline: "Server unavailable",
  error: "Could not load",
  stale: "Showing earlier data",
};

/** Status text is always shown next to any colour, so state is never colour-only. */
function StateNotice({ state, detail }: { state: SourceState; detail: string }) {
  return (
    <div role="status" className="student-hub-notice" data-state={state}>
      <span className="student-hub-state-label">{STATE_TEXT[state]}</span>
      <span>{detail}</span>
    </div>
  );
}

function SectionShell({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="student-hub-section">
      <h2 id={`${id}-heading`} className="student-hub-heading">{title}</h2>
      {children}
    </section>
  );
}

function Unavailable({ text }: { text: string }) {
  return <StateNotice state="not-connected" detail={text} />;
}

function sourceDetail<T>(res: SourceResult<T> | null | undefined, fallback: string): { state: SourceState; detail: string } {
  if (!res) return { state: "loading", detail: "Loading…" };
  return { state: res.state, detail: res.detail || fallback };
}

/** A source is loaded when it returned data, even if that data is an empty list. */
function isLoaded(res: { state: SourceState } | null | undefined): boolean {
  return res?.state === "ok" || res?.state === "empty";
}

function initialsFrom(name: string | null): string {
  if (!name) return "?";
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

function relativeTime(iso: string | null): string {
  if (!iso) return "Time not provided";
  const t = Date.parse(iso);
  return Number.isNaN(t) ? "Time not provided" : new Date(t).toLocaleString();
}

export interface StudentHubPanelProps {
  open: boolean;
  onClose: () => void;
  initialSection?: StudentHubSection;
  initialCourseKey?: string | null;
}

export function StudentHubPanel({ open, onClose, initialSection = "overview", initialCourseKey = null }: StudentHubPanelProps) {
  const [section, setSection] = useState<StudentHubSection>(initialSection);
  const [snapshot, setSnapshot] = useState<HubSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(initialCourseKey);
  const [structure, setStructure] = useState<SourceResult<HubLessonStructure> | null>(null);
  const [actionNote, setActionNote] = useState<string | null>(null);
  const loadToken = useRef(0);
  const structureToken = useRef(0);
  const structureAbort = useRef<AbortController | null>(null);

  const courses: HubCourse[] = useMemo(
    () => (isLoaded(snapshot?.courses) || snapshot?.courses.state === "empty" ? snapshot.courses.data ?? [] : []),
    [snapshot],
  );
  const selectedCourse = useMemo(() => resolveSelectedCourse(courses, selectedKey), [courses, selectedKey]);

  /**
   * A failed refresh keeps the last good data, flagged as stale. A stale
   * response that arrives after a newer request has started is discarded.
   */
  const refresh = useCallback(async () => {
    const token = ++loadToken.current;
    const controller = new AbortController();
    setRefreshing(true);
    try {
      const next = await loadStudentSnapshot({ signal: controller.signal });
      if (token !== loadToken.current) return;
      setSnapshot((prev) => mergeStale(prev, next));
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
    } finally {
      if (token === loadToken.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    return () => {
      loadToken.current += 1;
    };
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    setSection(initialSection);
  }, [open, initialSection]);

  // Loads the selected course's lesson structure. Switching courses aborts the
  // previous request and ignores any response that is no longer current.
  useEffect(() => {
    if (!open || !selectedCourse) {
      setStructure(null);
      return;
    }
    structureAbort.current?.abort();
    const controller = new AbortController();
    structureAbort.current = controller;
    const token = ++structureToken.current;
    setStructure({ state: "loading", data: null, fetchedAt: null, detail: "Loading course structure…" });
    loadCourseStructure(selectedCourse.packageId, selectedCourse.packageCourseId, { signal: controller.signal })
      .then((res) => {
        if (token === structureToken.current) setStructure(res);
      })
      .catch((err) => {
        if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
      });
    return () => controller.abort();
  }, [open, selectedCourse]);

  async function runRecommendationAction(rec: HubRecommendation, action: "complete" | "dismiss") {
    if (!rec.id) return;
    setActionNote(null);
    try {
      const res = await fetch(`/api/academic/student/recommendations/${encodeURIComponent(rec.id)}/${action}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || body?.ok === false) {
        setActionNote(body?.error ?? `The recommendation could not be ${action === "complete" ? "completed" : "dismissed"}.`);
        return;
      }
      setActionNote(`Recommendation ${action === "complete" ? "marked complete" : "dismissed"}.`);
      await refresh();
    } catch {
      setActionNote("The FOUNDRY server did not respond. Nothing was changed.");
    }
  }

  function openSection(id: StudentHubSection) {
    setSection(id);
    const course = selectedCourse ? `&course=${encodeURIComponent(selectedCourse.key)}` : "";
    if (typeof window !== "undefined") window.history.replaceState(null, "", `#student-hub?section=${id}${course}`);
  }

  function close() {
    if (typeof window !== "undefined" && window.location.hash.startsWith("#student-hub")) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    onClose();
  }

  const courseKey = selectedCourse?.key ?? null;
  const courseMastery = (snapshot?.mastery.data ?? []).filter((m) => selectedCourse && m.packageId === selectedCourse.packageId);
  const courseRecs = (snapshot?.recommendations.data ?? []).filter((r) => selectedCourse && r.packageId === selectedCourse.packageId);
  const courseFeed = (snapshot?.feed.data?.posts ?? []).filter((p) => selectedCourse && p.courseId === selectedCourse.courseId);

  return (
    <SpatialModal open={open} onClose={close} title="Student Hub" className="student-hub-modal">
      <div className="student-hub" data-section={section}>
        <nav aria-label="Student Hub sections" className="student-hub-nav">
          <ul>
            {STUDENT_HUB_SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="student-hub-nav-item"
                  aria-current={section === s.id ? "page" : undefined}
                  onClick={() => openSection(s.id)}
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="student-hub-main">
          <header className="student-hub-toolbar">
            <button type="button" className="student-hub-button" onClick={() => void refresh()} disabled={refreshing}>
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {actionNote ? <span role="status" className="student-hub-action-note">{actionNote}</span> : null}
          </header>

          {section === "overview" && (
            <SectionShell id="overview" title="Overview">
              <IdentityCard snapshot={snapshot} />
              <div className="student-hub-grid">
                <SourceCount title="Enrolled courses" res={snapshot?.courses} count={courses.length} />
                <SourceCount title="Objectives with estimates" res={snapshot?.mastery} count={snapshot?.mastery.data?.length ?? 0} />
                <SourceCount title="Study recommendations" res={snapshot?.recommendations} count={snapshot?.recommendations.data?.length ?? 0} />
              </div>
              <FeedList
                posts={snapshot?.feed.data?.posts ?? []}
                res={snapshot?.feed}
                dropped={snapshot?.feed.data?.dropped ?? 0}
              />
            </SectionShell>
          )}

          {section === "courses" && (
            <SectionShell id="courses" title="Courses">
              <CourseSelector
                courses={courses}
                res={snapshot?.courses}
                selectedKey={courseKey}
                onSelect={(key) => {
                  setSelectedKey(key);
                  openSection("courses");
                }}
              />
              {selectedCourse ? (
                <CourseHub
                  course={selectedCourse}
                  structure={structure}
                  mastery={courseMastery}
                  masteryRes={snapshot?.mastery}
                  recs={courseRecs}
                  feed={courseFeed}
                  feedRes={snapshot?.feed}
                />
              ) : (
                <Unavailable text={isLoaded(snapshot?.courses) ? NOT_CONNECTED_COPY.institution : (snapshot?.courses.detail ?? "Loading…")} />
              )}
            </SectionShell>
          )}

          {section === "assignments" && (
            <SectionShell id="assignments" title="Assignments">
              <Unavailable text="Official assignments are not connected to this institution. Submission and grade status are never inferred from lesson activity." />
              <p className="student-hub-note">Local study tasks are kept separate from official assignments and are not shown here.</p>
            </SectionShell>
          )}

          {section === "progress" && (
            <SectionShell id="progress" title="Progress">
              <p className="student-hub-note">Mastery is an estimate from your learning evidence. It is not an official grade.</p>
              <MasteryTable rows={snapshot?.mastery.data ?? []} res={snapshot?.mastery} />
            </SectionShell>
          )}

          {section === "study-plan" && (
            <SectionShell id="study-plan" title="Study Plan">
              <RecommendationList
                rows={snapshot?.recommendations.data ?? []}
                res={snapshot?.recommendations}
                courses={courses}
                onAction={runRecommendationAction}
              />
            </SectionShell>
          )}

          {section === "practice" && (
            <SectionShell id="practice" title="Practice">
              <p className="student-hub-note">Write practice questions as a private draft. Drafts are not assigned, scored or published.</p>
              <PracticeActivityDraft />
            </SectionShell>
          )}

          {section === "resources" && (
            <SectionShell id="resources" title="Resources">
              <p className="student-hub-note">Collect resource references as a private draft. Nothing is fetched, shared or published.</p>
              <ResourceCollectionDraft />
            </SectionShell>
          )}

          {section === "academic" && (
            <SectionShell id="academic" title="Academic Information">
              {/* Phase 8B: one connection notice for the section instead of one per row. */}
              <Unavailable text={NOT_CONNECTED_COPY.institution} />
              <dl className="student-hub-dl">
                <dt>Institution</dt><dd>Not provided</dd>
                <dt>Program of study</dt><dd>Not provided</dd>
                <dt>Educational objectives</dt><dd>Not provided</dd>
                <dt>Academic period</dt><dd>Not provided</dd>
                <dt>Academic history</dt><dd>Not provided</dd>
                <dt>Academic plan</dt><dd>Not provided</dd>
                <dt>Schedule and appointments</dt><dd>Not provided</dd>
                <dt>Institutional links</dt><dd>None configured. External links are always marked when shown.</dd>
              </dl>
            </SectionShell>
          )}

          {section === "actions" && (
            <SectionShell id="actions" title="Action Items">
              <Unavailable text={NOT_CONNECTED_COPY.actionItems} />
              <h3 className="student-hub-subheading">Active holds</h3>
              <Unavailable text={NOT_CONNECTED_COPY.holds} />
              <h3 className="student-hub-subheading">Resolved holds</h3>
              <Unavailable text={NOT_CONNECTED_COPY.holds} />
            </SectionShell>
          )}

          {section === "financial" && (
            <SectionShell id="financial" title="Financial">
              <Unavailable text={NOT_CONNECTED_COPY.financial} />
            </SectionShell>
          )}

          {section === "personal" && (
            <SectionShell id="personal" title="Personal">
              <p className="student-hub-note">Sensitive sections stay collapsed until you open them.</p>
              <SensitiveDisclosure title="Names and contact">
                <Unavailable text={NOT_CONNECTED_COPY.personal} />
              </SensitiveDisclosure>
              <SensitiveDisclosure title="Student identifiers">
                <Unavailable text={NOT_CONNECTED_COPY.personal} />
              </SensitiveDisclosure>
              <SensitiveDisclosure title="Residency and housing">
                <Unavailable text="Residency and housing are not connected to this institution." />
              </SensitiveDisclosure>
            </SectionShell>
          )}

          {section === "documents" && (
            <SectionShell id="documents" title="Documents">
              <Unavailable text={NOT_CONNECTED_COPY.documents} />
            </SectionShell>
          )}
        </div>
      </div>
    </SpatialModal>
  );
}

/** Keeps the last good data when a refresh fails, flagged as stale. */
function mergeStale(prev: HubSnapshot | null, next: HubSnapshot): HubSnapshot {
  if (!prev) return next;
  const keep = <T,>(p: SourceResult<T>, n: SourceResult<T>): SourceResult<T> => {
    const failed = n.state === "offline" || n.state === "error";
    if (failed && p.state === "ok") return { ...p, state: "stale", detail: "The latest refresh failed. Showing the last loaded data." };
    return n;
  };
  return {
    courses: keep(prev.courses, next.courses),
    mastery: keep(prev.mastery, next.mastery),
    recommendations: keep(prev.recommendations, next.recommendations),
    feed: keep(prev.feed, next.feed),
    loadedAt: next.loadedAt,
  };
}

function IdentityCard({ snapshot }: { snapshot: HubSnapshot | null }) {
  const identity = sourceDetail(snapshot?.courses, NOT_CONNECTED_COPY.identity);
  const courseCount = isLoaded(snapshot?.courses) ? snapshot.courses.data?.length ?? 0 : null;
  return (
    <article className="student-hub-card student-hub-identity" aria-label="Student identity">
      <div className="student-hub-avatar" aria-hidden="true">{initialsFrom(null)}</div>
      <dl className="student-hub-dl">
        <dt>Preferred name</dt><dd>{identity.state === "identity-not-configured" ? "Not available" : "Not provided"}</dd>
        <dt>Student ID</dt><dd>Not available</dd>
        <dt>Institution</dt><dd>Not connected</dd>
        <dt>Program of study</dt><dd>Not provided</dd>
        <dt>Academic period</dt><dd>Not provided</dd>
        <dt>Student status</dt><dd>Not provided</dd>
        <dt>Verified identity</dt><dd>Not verified</dd>
        <dt>Current course count</dt><dd>{courseCount === null ? "Not available" : String(courseCount)}</dd>
      </dl>
      <StateNotice state={identity.state} detail={identity.detail} />
    </article>
  );
}

/** Count card. Shows only the short state label; the full explanation lives in one place. */
function SourceCount({ title, res, count }: { title: string; res: SourceResult<unknown> | undefined; count: number }) {
  const state = res?.state ?? "loading";
  return (
    <div className="student-hub-card">
      <h3 className="student-hub-subheading">{title}</h3>
      {state === "ok" || state === "empty" ? (
        <p className="student-hub-count">{count}</p>
      ) : (
        <p className="student-hub-note" data-state={state}>{STATE_TEXT[state]}</p>
      )}
    </div>
  );
}

function CourseSelector({
  courses,
  res,
  selectedKey,
  onSelect,
}: {
  courses: HubCourse[];
  res: SourceResult<HubCourse[]> | undefined;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  if (courses.length === 0) {
    const d = sourceDetail(res, NOT_CONNECTED_COPY.institution);
    return <StateNotice state={d.state === "ok" ? "empty" : d.state} detail={d.detail} />;
  }
  return (
    <div className="student-hub-selector">
      <label htmlFor="student-hub-course">Course</label>
      <select
        id="student-hub-course"
        value={selectedKey ?? courses[0].key}
        onChange={(e) => onSelect(e.target.value)}
      >
        {courses.map((c) => (
          <option key={c.key} value={c.key}>{c.title}</option>
        ))}
      </select>
    </div>
  );
}

function CourseHub({
  course,
  structure,
  mastery,
  masteryRes,
  recs,
  feed,
  feedRes,
}: {
  course: HubCourse;
  structure: SourceResult<HubLessonStructure> | null;
  mastery: HubMastery[];
  masteryRes: SourceResult<HubMastery[]> | undefined;
  recs: HubRecommendation[];
  feed: HubFeedPost[];
  feedRes: SourceResult<{ posts: HubFeedPost[]; dropped: number }> | undefined;
}) {
  const notProvided = "Not provided by the course package";
  return (
    <article className="student-hub-card student-hub-course" aria-labelledby="course-hub-title">
      <h3 id="course-hub-title" className="student-hub-subheading">{course.title}</h3>
      <dl className="student-hub-dl">
        <dt>Course code</dt><dd>{course.courseId}</dd>
        <dt>Section</dt><dd>{notProvided}</dd>
        <dt>Instructor</dt><dd>{notProvided}</dd>
        <dt>Current package revision</dt><dd>{course.revision ?? "Not provided"}</dd>
        <dt>Schedule</dt><dd>{notProvided}</dd>
        <dt>Progress</dt><dd>{isLoaded(masteryRes) ? `${mastery.length} objective estimates` : sourceDetail(masteryRes, "").detail}</dd>
      </dl>
      {course.description ? <p className="student-hub-description">{course.description}</p> : null}

      <h4 className="student-hub-subheading">Current lesson</h4>
      <LessonStructure structure={structure} />

      <h4 className="student-hub-subheading">Upcoming assignments</h4>
      <Unavailable text="Official assignments are not connected." />

      <h4 className="student-hub-subheading">Recent feedback</h4>
      <Unavailable text="Teacher feedback is not connected." />

      <h4 className="student-hub-subheading">Study recommendations</h4>
      {recs.length === 0 ? <p className="student-hub-note">No recommendations for this course.</p> : (
        <ul className="student-hub-list">{recs.map((r, i) => <li key={r.id ?? `${r.type}-${i}`}>{r.typeLabel}: {r.reason}</li>)}</ul>
      )}

      <h4 className="student-hub-subheading">Related Mind Feed posts</h4>
      {feed.length === 0 ? <StateNotice state={isLoaded(feedRes) ? "empty" : sourceDetail(feedRes, "").state} detail={isLoaded(feedRes) ? "No published posts for this course." : sourceDetail(feedRes, "").detail} /> : (
        <ul className="student-hub-list">{feed.map((p) => <li key={p.postId}>{p.title}</li>)}</ul>
      )}

      <h4 className="student-hub-subheading">Course resources</h4>
      <Unavailable text="Course resources are not connected to this institution." />
    </article>
  );
}

function LessonStructure({ structure }: { structure: SourceResult<HubLessonStructure> | null }) {
  if (!structure) return <p className="student-hub-note">Select a course to see its lessons.</p>;
  if (structure.state !== "ok") return <StateNotice state={structure.state} detail={structure.detail} />;
  const lessons = structure.data?.lessons ?? [];
  if (lessons.length === 0) return <p className="student-hub-note">This package lists no lessons for this course.</p>;
  return <ol className="student-hub-list">{lessons.slice(0, 8).map((l) => <li key={l.id}>{l.title}</li>)}</ol>;
}

function MasteryTable({ rows, res }: { rows: HubMastery[]; res: SourceResult<HubMastery[]> | undefined }) {
  if (rows.length === 0) {
    const d = sourceDetail(res, "");
    return <StateNotice state={isLoaded(res) ? "empty" : d.state} detail={isLoaded(res) ? "No mastery estimates yet." : d.detail} />;
  }
  return (
    <table className="student-hub-table">
      <caption>Objective mastery estimates</caption>
      <thead>
        <tr><th scope="col">Objective</th><th scope="col">Estimate</th><th scope="col">Confidence</th><th scope="col">Evidence</th><th scope="col">Last activity</th></tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={`${m.packageId}/${m.objectiveId}`}>
            <th scope="row">{m.objectiveId}</th>
            <td>{m.stateLabel}</td>
            <td>{m.confidencePercent === null ? "Not estimated" : `${m.confidencePercent}%`}</td>
            <td>{m.evidenceCount}</td>
            <td>{relativeTime(m.lastActivityAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RecommendationList({
  rows,
  res,
  courses,
  onAction,
}: {
  rows: HubRecommendation[];
  res: SourceResult<HubRecommendation[]> | undefined;
  courses: HubCourse[];
  onAction: (rec: HubRecommendation, action: "complete" | "dismiss") => void;
}) {
  if (rows.length === 0) {
    const d = sourceDetail(res, "");
    return <StateNotice state={isLoaded(res) ? "empty" : d.state} detail={isLoaded(res) ? "No study recommendations right now." : d.detail} />;
  }
  return (
    <ol className="student-hub-list student-hub-recs">
      {rows.map((r, i) => {
        const course = courses.find((c) => c.packageId === r.packageId);
        return (
          <li key={r.id ?? `${r.type}-${i}`} className="student-hub-card">
            <p><strong>{r.typeLabel}</strong> · {course?.title ?? "Course not provided"}</p>
            <p>{r.reason}</p>
            <p className="student-hub-note">
              Priority: {r.priorityLabel} · Source: {r.supportingEvidenceCount} evidence item(s) · Updated: {relativeTime(r.updatedAt)}
            </p>
            {r.canAct ? (
              <div className="student-hub-actions">
                <button type="button" className="student-hub-button" onClick={() => onAction(r, "complete")}>Mark complete</button>
                <button type="button" className="student-hub-button" onClick={() => onAction(r, "dismiss")}>Dismiss</button>
              </div>
            ) : (
              <p className="student-hub-note">Actions are unavailable for this recommendation.</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function FeedList({ posts, res, dropped }: { posts: HubFeedPost[]; res: SourceResult<unknown> | undefined; dropped: number }) {
  if (posts.length === 0) {
    const d = sourceDetail(res, "");
    return (
      <div className="student-hub-feed">
        <h3 className="student-hub-subheading">Mind Feed</h3>
        <StateNotice state={isLoaded(res) ? "empty" : d.state} detail={isLoaded(res) ? "No published posts yet." : d.detail} />
      </div>
    );
  }
  return (
    <div className="student-hub-feed">
      <h3 className="student-hub-subheading">Mind Feed</h3>
      {dropped > 0 ? <p className="student-hub-note">{dropped} item(s) without a verifiable author or timestamp were not shown.</p> : null}
      <ul className="student-hub-list">
        {posts.slice(0, 10).map((p) => (
          <li key={p.postId} className="student-hub-card">
            <p><strong>{p.title}</strong></p>
            <p>{p.body}</p>
            <p className="student-hub-note">By {p.authorDisplayName} · {relativeTime(p.publishedAt)}</p>
            {p.disclosure ? <p className="student-hub-disclosure">{p.disclosure}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SensitiveDisclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="student-hub-disclosure-block">
      <summary>{title}</summary>
      <div className="student-hub-disclosure-body">{children}</div>
    </details>
  );
}
