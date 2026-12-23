import { describe, expect, it, vi } from "vitest";
import {
  academicKey,
  assignmentsForCourse,
  contextToAcademicRef,
  courseDisplayName,
  describeAcademicRef,
  ensureAcademicPage,
  examsForCourse,
  fetchAcademicSnapshot,
  findAcademicPage,
  isExternalAcademicRef,
  lessonsForCourse,
  visibleAcademicCourses,
  type AcademicSnapshot,
} from "@/lib/academic";
import type { Page } from "@/lib/blocks";

const snapshot: AcademicSnapshot = {
  courses: [
    { id: "cs-304", code: "CS-304", name: "Computer Architecture", active: true },
    { id: "demo-1", code: "DEMO", name: "Demo Course", active: true, is_demo: true },
    { id: "old-1", code: "OLD", name: "Retired", active: false },
  ],
  lessonPlans: [
    { id: "plan-1", title: "Pipelining", courseId: "cs-304" },
    { id: "plan-2", title: "Caches", courseId: "cs-304" },
    { id: "plan-x", title: "Other", courseId: "other" },
  ],
  assignments: [{ id: "asg-1", title: "HW3", courseId: "cs-304", dueDate: "2025-01-01" }],
  exams: [{ id: "exam-1", title: "Midterm", courseId: "cs-304", isDemo: false }],
};

describe("fetchAcademicSnapshot", () => {
  it("aggregates allowlisted endpoints", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      const body: Record<string, unknown> = url.includes("/courses")
        ? { ok: true, courses: snapshot.courses }
        : url.includes("/lesson-plans")
          ? { ok: true, lessonPlans: snapshot.lessonPlans }
          : url.includes("/assignments")
            ? { ok: true, assignments: snapshot.assignments }
            : { ok: true, exams: snapshot.exams };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const snap = await fetchAcademicSnapshot(fetchImpl);
    expect(snap.courses).toHaveLength(3);
    expect(snap.lessonPlans).toHaveLength(3);
    expect(snap.assignments).toHaveLength(1);
    expect(snap.exams).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("degrades gracefully when exams endpoint is unavailable", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes("/exams")) return new Response("nope", { status: 404 });
      const key = url.includes("/courses") ? "courses" : url.includes("/lesson-plans") ? "lessonPlans" : "assignments";
      const val = key === "courses" ? snapshot.courses : key === "lessonPlans" ? snapshot.lessonPlans : snapshot.assignments;
      return new Response(JSON.stringify({ ok: true, [key]: val }), { status: 200 });
    }) as unknown as typeof fetch;
    const snap = await fetchAcademicSnapshot(fetchImpl);
    expect(snap.exams).toEqual([]);
    expect(snap.courses).toHaveLength(3);
  });

  it("throws when the academic proxy is unreachable", async () => {
    const fetchImpl = vi.fn(async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    await expect(fetchAcademicSnapshot(fetchImpl)).rejects.toThrow();
  });
});

describe("record filtering", () => {
  it("shows active courses; isDemo is provenance, not a filter (matches Class sync)", () => {
    // cs-304 and demo-1 are both active → both visible. old-1 is inactive → hidden.
    const ids = visibleAcademicCourses(snapshot).map((c) => c.id);
    expect(ids).toEqual(["cs-304", "demo-1"]);
  });

  it("scopes lessons/assignments/exams to a course", () => {
    expect(lessonsForCourse(snapshot, "cs-304")).toHaveLength(2);
    expect(assignmentsForCourse(snapshot, "cs-304")).toHaveLength(1);
    expect(examsForCourse(snapshot, "cs-304")).toHaveLength(1);
    expect(lessonsForCourse(snapshot, "missing")).toEqual([]);
  });

  it("rejects local:/class: refs as external", () => {
    expect(isExternalAcademicRef("local:course-1")).toBe(false);
    expect(isExternalAcademicRef("class:xyz")).toBe(false);
    expect(isExternalAcademicRef("cs-304")).toBe(true);
    expect(isExternalAcademicRef("")).toBe(false);
    expect(isExternalAcademicRef(null)).toBe(false);
  });
});

describe("association model", () => {
  it("assigns stable dedupe keys", () => {
    expect(academicKey({ courseId: "cs-304" })).toBe("course:cs-304");
    expect(academicKey({ courseId: "cs-304", lessonId: "plan-1" })).toBe("lesson:cs-304:plan-1");
    expect(academicKey({ courseId: "cs-304", assignmentId: "asg-1" })).toBe("assignment:asg-1");
    expect(academicKey({})).toBe("");
  });

  it("creates an associated page without mutating input", () => {
    const pages: Page[] = [];
    const { page, created } = ensureAcademicPage(pages, { courseId: "cs-304" }, {
      title: "Computer Architecture — Course Notebook",
      icon: "🎓",
      sessionId: "sess-1",
    });
    expect(created).toBe(true);
    expect(pages).toHaveLength(0);
    expect(page.academic?.courseId).toBe("cs-304");
    expect(page.academic?.notebookId).toBe(page.id);
    expect(page.academic?.sessionId).toBe("sess-1");
    expect(page.createdAt).toBeTypeOf("number");
    expect(page.workspaceMode).toBe("notebook");
  });

  it("reuses an existing association — no duplicates", () => {
    const first = ensureAcademicPage([], { courseId: "cs-304", lessonId: "plan-1" }, { title: "Pipelining" }).page;
    const pages = [first];
    const second = ensureAcademicPage(pages, { courseId: "cs-304", lessonId: "plan-1" }, { title: "Pipelining again" });
    expect(second.created).toBe(false);
    expect(second.page.id).toBe(first.id);
    expect(second.page.title).toBe(first.title);
  });

  it("distinguishes course notebook from lesson/assignment pages", () => {
    const coursePage = ensureAcademicPage([], { courseId: "cs-304" }, { title: "Course" }).page;
    const lessonPage = ensureAcademicPage([coursePage], { courseId: "cs-304", lessonId: "plan-1" }, { title: "Lesson" }).page;
    expect(findAcademicPage([coursePage, lessonPage], { courseId: "cs-304" })?.id).toBe(coursePage.id);
    expect(findAcademicPage([coursePage, lessonPage], { courseId: "cs-304", lessonId: "plan-1" })?.id).toBe(lessonPage.id);
    // A bare course ref must not match lesson/assignment pages.
    expect(findAcademicPage([lessonPage], { courseId: "cs-304" })).toBeUndefined();
  });

  it("ignores pages without academic refs", () => {
    const personal: Page = { id: "p1", title: "Notes", icon: "📝", updated: 1 };
    expect(findAcademicPage([personal], { courseId: "cs-304" })).toBeUndefined();
  });
});

describe("context mapping", () => {
  it("maps FOUNDRY course refs to academic refs", () => {
    const ref = contextToAcademicRef({
      courseId: "cs-304",
      lessonId: "plan-1",
      sessionId: "sess-9",
      classId: "class:room-1",
    });
    expect(ref).toEqual({
      courseId: "cs-304",
      classId: "class:room-1",
      lessonId: "plan-1",
      sessionId: "sess-9",
    });
  });

  it("returns null for local/class-owned contexts", () => {
    expect(contextToAcademicRef({ courseId: "local:course-1" })).toBeNull();
    expect(contextToAcademicRef({ courseId: "class:xyz" })).toBeNull();
    expect(contextToAcademicRef(null)).toBeNull();
    expect(contextToAcademicRef({})).toBeNull();
  });

  it("describes refs with resolved record titles", () => {
    const info = describeAcademicRef({ courseId: "cs-304", lessonId: "plan-1" }, snapshot);
    expect(info.title).toBe("Pipelining");
    expect(info.kind).toBe("lesson");
    expect(info.subtitle).toContain("Computer Architecture");
    expect(courseDisplayName(snapshot.courses[0], "x")).toBe("Computer Architecture — CS-304");
  });

  it("falls back to raw IDs when records are unavailable", () => {
    const info = describeAcademicRef({ courseId: "gone-1", assignmentId: "asg-9" }, snapshot);
    expect(info.title).toBe("asg-9");
    expect(info.subtitle).toContain("gone-1");
  });
});
