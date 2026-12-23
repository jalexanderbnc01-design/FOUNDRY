import { describe, expect, it } from "vitest";
import {
  resolveEducationalResource,
  validateEducationalResource,
  type EducationalResource,
} from "./resourceContract";
import {
  buildDelegationPlan,
  type EducationalPackage,
  type LessonDefinition,
} from "./lessonContract";
import { makeComponent } from "./componentContract";

function makeResource(overrides: Partial<EducationalResource> = {}): EducationalResource {
  return {
    id: "res-1",
    schemaVersion: "1.0.0",
    packageId: "pkg-1",
    packageRevision: 1,
    title: "Reading",
    description: "A reading resource",
    resourceType: "reading",
    format: "markdown",
    owningApplication: "foundry-notebook",
    courseRefs: [],
    moduleRefs: [],
    lessonRefs: [],
    learningObjectiveRefs: [],
    tags: [],
    citations: [],
    provenance: { source: "fixture", createdBy: "test", createdAt: "2026-01-01T00:00:00.000Z" },
    revision: 1,
    availability: "available",
    access: "public",
    validationStatus: "valid",
    content: "# Hello",
    ...overrides,
  };
}

describe("resolveEducationalResource", () => {
  it("returns missing-resource for an absent resource", () => {
    const d = resolveEducationalResource(undefined);
    expect(d.status).toBe("missing-resource");
    expect(d.destination).toBe("unavailable-card");
  });

  it("resolves a ready markdown resource to the resource renderer", () => {
    const d = resolveEducationalResource(makeResource({ storageRef: "store/abc" }));
    expect(d.status).toBe("ready");
    expect(d.destination).toBe("resource-renderer");
    expect(d.requiredRenderer).toBe("ResourceRenderer");
    expect(d.storageRef).toBe("store/abc");
  });

  it("omits storageRef entirely when the resource has none", () => {
    const d = resolveEducationalResource(makeResource());
    expect(d.status).toBe("ready");
    expect("storageRef" in d).toBe(false);
  });

  it("marks preview availability as preview-available", () => {
    const d = resolveEducationalResource(makeResource({ availability: "preview" }));
    expect(d.status).toBe("preview-available");
  });

  it("routes pdf/document formats to the document viewer", () => {
    const d = resolveEducationalResource(makeResource({ format: "pdf", resourceType: "document" }));
    expect(d.destination).toBe("document-viewer");
    expect(d.requiredRenderer).toBe("NotebookDocumentViewer");
  });

  it("routes external links to the external-link destination", () => {
    const resource = makeResource({ format: "external-link", resourceType: "external", sourceRef: "https://example.com/a" });
    delete resource.content;
    const d = resolveEducationalResource(resource);
    expect(d.destination).toBe("external-link");
    expect(d.status).toBe("requires-user-action");
  });

  it("requires user action for authorized resources", () => {
    const d = resolveEducationalResource(makeResource({ access: "authorized" }));
    expect(d.status).toBe("requires-user-action");
    expect(d.destination).toBe("unavailable-card");
  });

  it("maps missing and offline availability to honest statuses", () => {
    expect(resolveEducationalResource(makeResource({ availability: "missing" })).status).toBe("missing-resource");
    expect(resolveEducationalResource(makeResource({ availability: "offline" })).status).toBe("offline");
    expect(resolveEducationalResource(makeResource({ availability: "unavailable" })).status).toBe("offline");
  });

  it("rejects unsupported formats", () => {
    const resource = makeResource({ format: "unsupported" });
    delete resource.content;
    const d = resolveEducationalResource(resource);
    expect(d.status).toBe("unsupported-format");
  });

  it("flags invalid content instead of resolving", () => {
    const d = resolveEducationalResource(makeResource({ title: "" }));
    expect(d.status).toBe("invalid-content");
    expect(d.validation.length).toBeGreaterThan(0);
  });
});

describe("validateEducationalResource", () => {
  it("accepts a complete resource", () => {
    expect(validateEducationalResource(makeResource())).toEqual([]);
  });

  it("rejects non-objects and missing required fields", () => {
    expect(validateEducationalResource(null)).toEqual(["RESOURCE_OBJECT"]);
    expect(validateEducationalResource(makeResource({ id: "" }))).toContain("RESOURCE_ID_REQUIRED");
  });
});

function makeLesson(overrides: Partial<LessonDefinition> = {}): LessonDefinition {
  return {
    id: "lesson-1",
    schemaVersion: "1.0.0",
    courseId: "course-1",
    moduleId: "mod-1",
    chapterId: "ch-1",
    packageId: "pkg-1",
    packageRevision: 1,
    title: "Lesson",
    description: "desc",
    estimatedDurationMinutes: 30,
    learningObjectives: [],
    prerequisiteLessonRefs: [],
    componentRefs: [],
    resourceRefs: [],
    notebookRefs: [],
    assessmentRefs: [],
    progression: "independent",
    provenance: { source: "fixture", createdBy: "test", createdAt: "2026-01-01T00:00:00.000Z" },
    requiredEngineCapabilities: [],
    availability: "available",
    validationStatus: "valid",
    ...overrides,
  };
}

describe("buildDelegationPlan resource wiring", () => {
  const readingComponent = makeComponent({
    id: "comp-reading",
    type: "presentation",
    title: "Reading",
    content: { id: "act-1", title: "Reading", instructions: "Read", type: "presentation" },
    configuration: { renderer: "reading", resourceRef: "res-1" },
  });

  const questionComponent = makeComponent({
    id: "comp-question",
    type: "question",
    title: "Q1",
    content: {
      id: "q-1",
      prompt: "Pick one",
      type: "multiple-choice",
      answers: ["a"],
    },
  });

  const pkg: EducationalPackage = {
    packageId: "pkg-1",
    schemaVersion: "1.0.0",
    revision: 1,
    lessons: [],
    components: [readingComponent, questionComponent],
    resources: [makeResource()],
  };

  it("delegates a reading component to the resource renderer via configuration.resourceRef", () => {
    const lesson = makeLesson({ componentRefs: ["comp-reading"], resourceRefs: ["res-1"] });
    const plan = buildDelegationPlan(pkg, lesson);
    expect(plan).toHaveLength(1);
    expect(plan[0]!.targetInterface).toBe("resource-renderer");
    expect(plan[0]!.dependencies).toContain("res-1");
  });

  it("delegates a plain question component to the question panel", () => {
    const lesson = makeLesson({ componentRefs: ["comp-question"] });
    const plan = buildDelegationPlan(pkg, lesson);
    expect(plan[0]!.targetInterface).toBe("question-panel");
    expect(plan[0]!.requiredEngine).toBe("question-engine");
    expect(plan[0]!.dependencies).not.toContain("res-1");
  });
});
