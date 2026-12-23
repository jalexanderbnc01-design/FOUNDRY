import { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  GraduationCap,
  Link2,
  Plus,
} from "lucide-react";
import type { Page, PageAcademicRef } from "@/lib/blocks";
import {
  assignmentsForCourse,
  courseDisplayName,
  describeAcademicRef,
  examsForCourse,
  findAcademicPage,
  lessonsForCourse,
  visibleAcademicCourses,
  type AcademicSnapshot,
  type EducationContextLike,
} from "@/lib/academic";

type EduBridgeLike = {
  openApp?: (appId: string, context?: Record<string, unknown>) => void;
  focusApp?: (appId: string, context?: Record<string, unknown>) => void;
};

function eduBridge(): EduBridgeLike | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { __slateEduBridge?: EduBridgeLike }).__slateEduBridge ?? null;
}

/* --------------------------- nav section ------------------------------ */

export function AcademicNavSection({
  snapshot,
  status,
  pages,
  onOpenAcademicPage,
}: {
  snapshot: AcademicSnapshot | null;
  status: "idle" | "loading" | "ready" | "unavailable";
  pages: Page[];
  onOpenAcademicPage: (ref: PageAcademicRef, meta: { title: string; icon?: string }) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const courses = useMemo(() => visibleAcademicCourses(snapshot), [snapshot]);

  const toggle = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="mt-3" data-academic-nav>
      <p className="flex items-center gap-1.5 px-2 pb-1 text-xs font-medium text-muted-foreground">
        <GraduationCap className="h-3.5 w-3.5" />
        Academics
        {status === "loading" && <span className="ml-auto text-[10px]">syncing…</span>}
        {status === "unavailable" && <span className="ml-auto text-[10px]">offline</span>}
      </p>

      {status === "ready" && courses.length === 0 && (
        <p className="px-2 text-[11px] text-muted-foreground">No synced courses.</p>
      )}

      {courses.map((course) => {
        const cid = course.id;
        const open = !!expanded[cid];
        const lessons = lessonsForCourse(snapshot, cid);
        const assignments = assignmentsForCourse(snapshot, cid);
        const exams = examsForCourse(snapshot, cid);
        const courseRef: PageAcademicRef = { courseId: cid };
        const coursePage = findAcademicPage(pages, courseRef);
        const name = courseDisplayName(course, cid);

        return (
          <div key={cid} className="mb-0.5">
            <button
              type="button"
              onClick={() => toggle(cid)}
              className="flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-sm hover:bg-sidebar-accent"
              data-academic-course={cid}
            >
              {open ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="flex-1 truncate font-medium">{name}</span>
              {coursePage && <Link2 className="h-3 w-3 shrink-0 text-primary" aria-label="Notebook linked" />}
            </button>

            {open && (
              <div className="ml-4 space-y-0.5 border-l border-sidebar-border pl-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenAcademicPage(courseRef, { title: `${name} — Course Notebook`, icon: "🎓" })
                  }
                  className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left text-[13px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                  data-academic-action="course-notebook"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="flex-1 truncate">Course Notebook</span>
                  {coursePage ? null : <Plus className="h-3 w-3 shrink-0" />}
                </button>

                {lessons.length > 0 && (
                  <>
                    <p className="px-2 pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Lessons
                    </p>
                    {lessons.map((lesson) => {
                      const ref: PageAcademicRef = { courseId: cid, lessonId: lesson.id };
                      const linked = !!findAcademicPage(pages, ref);
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={() =>
                            onOpenAcademicPage(ref, {
                              title: `${name} — ${lesson.title || "Lesson"}`,
                              icon: "📖",
                            })
                          }
                          className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left text-[13px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                          data-academic-lesson={lesson.id}
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          <span className="flex-1 truncate">{lesson.title || "Lesson"}</span>
                          {linked ? <Link2 className="h-3 w-3 shrink-0 text-primary" /> : <Plus className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </>
                )}

                {assignments.length > 0 && (
                  <>
                    <p className="px-2 pt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Assignments
                    </p>
                    {assignments.map((a) => {
                      const ref: PageAcademicRef = { courseId: cid, assignmentId: a.id };
                      const linked = !!findAcademicPage(pages, ref);
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() =>
                            onOpenAcademicPage(ref, {
                              title: `${name} — ${a.title || "Assignment"}`,
                              icon: "📝",
                            })
                          }
                          className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left text-[13px] text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                          data-academic-assignment={a.id}
                        >
                          <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                          <span className="flex-1 truncate">{a.title || "Assignment"}</span>
                          {linked ? <Link2 className="h-3 w-3 shrink-0 text-primary" /> : <Plus className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </>
                )}

                {exams.length > 0 && (
                  <p className="px-2 pt-1 text-[10px] text-muted-foreground">
                    {exams.length} exam{exams.length === 1 ? "" : "s"} scheduled (read-only)
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------- context bar ------------------------------ */

export function AcademicContextBar({
  context,
  snapshot,
  pages,
  onOpenAcademicPage,
}: {
  context: EducationContextLike | null;
  snapshot: AcademicSnapshot | null;
  pages: Page[];
  onOpenAcademicPage: (ref: PageAcademicRef, meta: { title: string; icon?: string }) => void;
}) {
  const ref = useMemo(() => {
    if (!context?.courseId || context.courseId.startsWith("local:") || context.courseId.startsWith("class:")) {
      return null;
    }
    return {
      courseId: context.courseId,
      ...(context.classId ? { classId: context.classId } : {}),
      ...(context.lessonId ? { lessonId: context.lessonId } : {}),
      ...(context.assignmentId ? { assignmentId: context.assignmentId } : {}),
      ...(context.sessionId ? { sessionId: context.sessionId } : {}),
    } as PageAcademicRef;
  }, [context]);

  if (!ref) return null;

  const info = describeAcademicRef(ref, snapshot);
  const associated = findAcademicPage(pages, ref);
  const courseKnown = !!snapshot?.courses.some((c) => c.id === ref.courseId);

  const openExternal = (appId: string, patch?: Record<string, unknown>) => {
    const bridge = eduBridge();
    if (!bridge) return;
    if (patch) void bridge.openApp?.(appId, { courseId: ref.courseId, ...patch });
    else bridge.openApp?.(appId, { courseId: ref.courseId });
    bridge.focusApp?.(appId);
  };

  // CONNECT-04: "Open associated lesson" — surface the lesson selection in
  // FOUNDRY (lesson plans are FOUNDRY-owned records) via shared context.
  const openLesson = () => {
    const bridge = eduBridge() as
      | (EduBridgeLike & { updateContext?: (p: Record<string, unknown>) => Promise<unknown> })
      | null;
    if (!bridge) return;
    if (ref.lessonId) void bridge.updateContext?.({ lessonId: ref.lessonId, courseId: ref.courseId });
    bridge.openApp?.("foundry-studio", { courseId: ref.courseId, lessonId: ref.lessonId });
    bridge.focusApp?.("foundry-studio");
  };

  return (
    <div
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border/40 bg-primary/5 px-3 py-1.5 text-xs"
      data-academic-context-bar
    >
      <GraduationCap className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="font-medium">{info.title}</span>
      <span className="text-muted-foreground">{info.subtitle}</span>
      {!courseKnown && (
        <span className="text-muted-foreground">· academic record unavailable</span>
      )}
      {associated && <span className="text-primary">· notebook linked</span>}
      <span className="flex-1" />
      <button
        type="button"
        onClick={() => onOpenAcademicPage(ref, { title: info.title, icon: "🎓" })}
        className="flex items-center gap-1 rounded bg-primary/15 px-2 py-0.5 font-medium text-primary hover:bg-primary/25"
        data-academic-action="open-notebook"
      >
        {associated ? <BookOpen className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
        {associated ? "Open notebook" : "Create notebook"}
      </button>
      {ref.lessonId && (
        <button
          type="button"
          onClick={openLesson}
          className="flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          data-academic-action="open-lesson"
        >
          <ExternalLink className="h-3 w-3" /> Lesson
        </button>
      )}
      {ref.assignmentId && (
        <button
          type="button"
          onClick={() =>
            onOpenAcademicPage(
              { courseId: ref.courseId, assignmentId: ref.assignmentId },
              { title: info.title, icon: "📝" },
            )
          }
          className="flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          data-academic-action="view-assignment"
        >
          <ClipboardList className="h-3 w-3" /> Assignment
        </button>
      )}
      <button
        type="button"
        onClick={() => openExternal("foundry-class")}
        className="flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        data-academic-action="open-class"
      >
        <ExternalLink className="h-3 w-3" /> Class
      </button>
      <button
        type="button"
        onClick={() => openExternal("foundry-studio")}
        className="flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        data-academic-action="open-foundry"
      >
        <ExternalLink className="h-3 w-3" /> FOUNDRY
      </button>
    </div>
  );
}
