import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ClipboardList,
  FileText,
  Lightbulb,
  NotebookPen,
  Play,
  Timer,
  Unplug,
} from "lucide-react";
import { toast } from "sonner";
import { ActivityRenderer } from "@shared-engines/ActivityRenderer";
import {
  QuestionPanel,
  type QuestionWithOptions,
} from "@shared-engines/QuestionPanel";
import { computerArchitectureLessonPackage } from "@shared-engines/fixtures/computerArchitectureLessonPackage";
import {
  buildDelegationPlan,
  buildResourceDelegationPlan,
  validateEducationalPackage,
} from "@shared-engines/lessonContract";
import { ResourceRenderer } from "@shared-engines/ResourceRenderer";
import {
  applyDelegationAck,
  createDelegation,
  transitionDelegation,
  validateDelegationAck,
  type DelegationAck,
  type DelegationRequest,
} from "@shared-engines/delegationContract";
import { useClassroom } from "./ClassroomContext";
import { CourseCard } from "./ClassroomShared";
import { getSlateEduBridge } from "../lib/slateEduBridge";
import type { EducationalPackage, LessonDefinition } from "@shared-engines/lessonContract";
import type { EducationalPackageV2 } from "@shared-engines/packageContractV2";
import type { EvidenceContext } from "./evidenceProducer";

const SESSION_KEY = "foundry-lesson-workspace-sessions-v1";
type SessionStatus = "idle" | "active" | "paused" | "ended";
type StoredSession = {
  lessonId: string;
  status: SessionStatus;
  startedAt?: number;
  updatedAt: number;
};

function loadSession(lessonId: string): StoredSession {
  try {
    return (
      JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}")[lessonId] ?? {
        lessonId,
        status: "idle",
        updatedAt: Date.now(),
      }
    );
  } catch {
    return { lessonId, status: "idle", updatedAt: Date.now() };
  }
}
function saveSession(session: StoredSession) {
  try {
    const all = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}");
    all[session.lessonId] = session;
    localStorage.setItem(SESSION_KEY, JSON.stringify(all));
  } catch {
    /* session remains in memory */
  }
}

export function LessonWorkspace({ lessonId }: { lessonId: string }) {
  const { state, dispatch, packageCatalog, packageSync, evidenceProducer } = useClassroom();
  // Phase 3: classroom lessons carrying packageRef render the applied package
  // revision from the student API. Raw fixture ids keep the legacy fixture
  // path; classroom lessons without package content get a controlled state.
  const classroomLesson = state.lessons.find((item) => item.id === lessonId);
  const packageRef = classroomLesson?.packageRef;
  const storedDoc = packageRef?.packageId ? packageCatalog.get(packageRef.packageId) : undefined;
  const isPackageLesson = Boolean(packageRef?.lessonId);
  const pkg: EducationalPackage | undefined = isPackageLesson
    ? (storedDoc as unknown as EducationalPackage | undefined)
    : computerArchitectureLessonPackage;
  const lesson: LessonDefinition | undefined = pkg
    ? pkg.lessons.find((item) => item.id === (packageRef?.lessonId ?? lessonId))
    : undefined;
  const navigatorLessons = isPackageLesson && storedDoc && packageRef
    ? (storedDoc as unknown as EducationalPackageV2).lessons.filter((item) => item.courseId === packageRef.packageCourseId)
    : (pkg?.lessons ?? []);
  const lessonIndex = Math.max(0, navigatorLessons.findIndex((item) => item.id === lesson?.id));
  const workspaceLessonId = (itemId: string) =>
    isPackageLesson && packageRef ? `${packageRef.packageId}/${itemId}` : itemId;
  const objectiveTitles = new Map(
    ((pkg as unknown as EducationalPackageV2 | undefined)?.objectives ?? []).map((objective) => [objective.id, objective.title]),
  );
  const unavailableReason = classroomLesson && !packageRef?.lessonId
    ? "This lesson has no stored educational package content."
    : isPackageLesson && !storedDoc
      ? packageSync === "synced" || packageSync === "empty"
        ? "This lesson was removed in the current package revision."
        : "Package content is unavailable right now."
      : !lesson
        ? "This lesson was removed in the current package revision."
        : null;
  const [session, setSession] = useState<StoredSession>(() =>
    loadSession(lesson?.id ?? lessonId),
  );
  const [activeComponentId, setActiveComponentId] = useState<string | null>(
    null,
  );
  const [delegation, setDelegation] = useState<DelegationRequest | null>(null);
  const [delegationError, setDelegationError] = useState<string | null>(null);
  const packageValidation = useMemo(
    () => (pkg ? validateEducationalPackage(pkg) : { errors: [], lessonErrors: {}, componentIds: new Set<string>() }),
    [pkg],
  );
  const plan = useMemo(() => (pkg && lesson ? buildDelegationPlan(pkg, lesson) : []), [pkg, lesson]);
  const resourcePlan = useMemo(
    () => (pkg && lesson ? buildResourceDelegationPlan(pkg, lesson) : []),
    [pkg, lesson],
  );
  const components = new Map(
    (pkg?.components ?? []).map((component) => [component.id, component]),
  );
  const resources = new Map(
    (pkg?.resources ?? []).map((resource) => [resource.id, resource]),
  );
  const setStatus = (status: SessionStatus) => {
    const next = {
      ...session,
      status,
      startedAt:
        status === "active"
          ? (session.startedAt ?? Date.now())
          : session.startedAt,
      updatedAt: Date.now(),
    };
    setSession(next);
    saveSession(next);
    // Ending a session is the meaningful lesson-completion signal (engagement
    // class — never mastery by itself). Deterministic key dedupes repeats.
    if (status === "ended" && session.status !== "ended" && evidenceCtx && evidenceProducer) {
      evidenceProducer.record({
        ctx: evidenceCtx,
        activityType: "lesson_completed",
        result: "completed",
        durationMs: next.startedAt ? Math.max(0, next.updatedAt - next.startedAt) : undefined,
      });
    }
  };
  const active = activeComponentId
    ? components.get(activeComponentId)
    : undefined;
  const activePlan = activeComponentId
    ? plan.find((item) => item.componentId === activeComponentId)
    : undefined;
  const activeResource =
    active && typeof active.configuration.resourceRef === "string"
      ? resources.get(active.configuration.resourceRef)
      : undefined;
  const options = Array.isArray(active?.configuration.options)
    ? active.configuration.options.filter(
        (value): value is string => typeof value === "string",
      )
    : undefined;
  const componentQuestions =
    active?.type === "question"
      ? [
          {
            ...(active.content as QuestionWithOptions),
            ...(options ? { options } : {}),
          },
        ]
      : [];

  // Phase 5 — learning evidence. Only stored-package lessons produce evidence;
  // fixture lessons and unavailable content record nothing. All keys are
  // deterministic so rerenders, remounts and queue retries dedupe server-side.
  const evidenceCtx = useMemo<EvidenceContext | null>(() => {
    if (!isPackageLesson || !packageRef || !lesson) return null;
    return {
      packageId: packageRef.packageId,
      packageRevision: packageRef.revision,
      packageCourseId: packageRef.packageCourseId,
      moduleId: lesson.moduleId,
      chapterId: lesson.chapterId,
      lessonId: lesson.id,
      objectiveRefs: lesson.learningObjectives,
    };
  }, [isPackageLesson, packageRef, lesson]);
  const openedLessonRef = useRef<string | null>(null);
  const componentAttemptsRef = useRef(0);
  useEffect(() => {
    if (!evidenceCtx || !evidenceProducer || openedLessonRef.current === evidenceCtx.lessonId) return;
    openedLessonRef.current = evidenceCtx.lessonId;
    evidenceProducer.record({ ctx: evidenceCtx, activityType: "lesson_opened" });
  }, [evidenceCtx, evidenceProducer]);
  // resource_opened fires once per (lesson, resource) render of a resource component.
  const openedResourceRef = useRef<string | null>(null);
  useEffect(() => {
    if (!evidenceCtx || !evidenceProducer || !activeResource) return;
    const key = `${evidenceCtx.lessonId}:${activeResource.id}`;
    if (openedResourceRef.current === key) return;
    openedResourceRef.current = key;
    evidenceProducer.record({
      ctx: evidenceCtx,
      activityType: "resource_opened",
      idempotencyDiscriminator: activeResource.id,
      metadata: {
        ...(activeComponentId ? { componentId: activeComponentId } : {}),
        renderSurface: "lesson-workspace",
      },
    });
  }, [evidenceCtx, evidenceProducer, activeResource, activeComponentId]);

  useEffect(() => {
    if (!delegation || delegation.status !== "queued") return;

    const onPacket = (event: Event) => {
      const packet = (event as CustomEvent).detail as {
        type?: string;
        sourceAppId?: string;
        payload?: unknown;
      };
      if (
        packet.type !== "FOUNDRY_EDU_DELEGATION_ACK" ||
        packet.sourceAppId !== "foundry-notebook"
      ) {
        return;
      }

      const acknowledgement = packet.payload as Partial<DelegationAck>;
      if (validateDelegationAck(acknowledgement).length) {
        setDelegationError("Notebook sent an invalid delegation acknowledgement.");
        return;
      }
      if (
        acknowledgement.requestId !== delegation.delegationId ||
        acknowledgement.correlationId !== delegation.correlationId ||
        acknowledgement.respondingApplication !== "foundry-notebook" ||
        acknowledgement.executionStatus !== "received"
      ) {
        setDelegationError("Ignored a mismatched or non-receipt acknowledgement.");
        return;
      }

      const next = applyDelegationAck(delegation, acknowledgement as DelegationAck);
      setDelegation(next);
      setDelegationError(null);
      toast.success("Notebook received the delegation; execution and rendering remain separate.");
    };

    const timeout = window.setTimeout(() => {
      setDelegation((current) =>
          current?.delegationId === delegation.delegationId
          ? transitionDelegation(current, "expired")
          : current,
      );
      setDelegationError("Notebook did not acknowledge the lesson reference in time.");
    }, 12_000);

    window.addEventListener("slate-edu:packet", onPacket);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("slate-edu:packet", onPacket);
    };
  }, [delegation]);

  const openNotebook = async () => {
    if (!lesson) return;
    const bridge = getSlateEduBridge();
    const notebookId = lesson.notebookRefs[0];
    if (!bridge) {
      setDelegationError("Slate education bridge is not initialized.");
      toast.error("Notebook cannot be opened until the Slate bridge is ready.");
      return;
    }
    if (!notebookId || !lesson.courseId || !lesson.packageId) {
      setDelegationError("The selected lesson has no valid Notebook reference.");
      toast.error("This lesson cannot be delegated to Notebook.");
      return;
    }

    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let request = createDelegation({
      delegationId: `class-notebook-${id}`,
      idempotencyKey: `class-notebook-${id}`,
      correlationId: `class-notebook-${id}`,
      parentDelegationId: null,
      tenantId: "client-untrusted",
      actorId: "client-untrusted",
      requestingApplication: "foundry-class",
      sourceAgent: "foundry-class",
      targetAgent: "foundry-notebook",
      requestedCapability: "education.reference.read",
      permissionSnapshot: { capabilities: ["education.reference.read"], capturedAt: new Date().toISOString(), source: "server" },
      packageId: lesson.packageId,
      packageRevision: lesson.packageRevision,
      context: { courseId: lesson.courseId, moduleId: lesson.moduleId, chapterId: lesson.chapterId, lessonId: lesson.id },
      inputReferences: [`lesson:${lesson.id}`],
      expectedOutputType: "lesson-reference",
      timeoutMs: 12_000,
      cancellationPolicy: "propagate",
    });
    request = transitionDelegation(request, "authorized");
    request = transitionDelegation(request, "queued");
    if (request.status !== "queued") {
      setDelegation(request);
      setDelegationError("The lesson delegation did not pass lifecycle validation.");
      return;
    }

    setDelegation(request);
    setDelegationError(null);
    const contextResult = await bridge.updateContext({
      courseId: lesson.courseId,
      lessonId: lesson.id,
      notebookId,
      activeApp: "foundry-class",
    });
    if (!contextResult.ok) {
      setDelegation((current) =>
        current?.delegationId === request.delegationId
          ? transitionDelegation(current, "expired")
          : current,
      );
      setDelegationError(contextResult.error ?? "Slate could not update the lesson context.");
      toast.error("Notebook was not opened because the lesson context could not be updated.");
      return;
    }

    const dispatched = { ...request };
    setDelegation(dispatched);
    bridge.openApp("foundry-notebook", {
      courseId: lesson.courseId,
      lessonId: lesson.id,
      notebookId,
      delegationId: dispatched.delegationId,
      requestId: dispatched.delegationId,
      correlationId: dispatched.correlationId,
    });
    bridge.send(
      "FOUNDRY_EDU_DELEGATION",
      { request: dispatched },
      "foundry-notebook",
    );
    toast.info("Opening Notebook and waiting for its receipt acknowledgement.");
  };

  if (unavailableReason || !pkg || !lesson) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 pb-10">
        <button
          onClick={() => dispatch({ type: "SET_LESSON_WORKSPACE" })}
          className="flex items-center gap-2 text-sm font-semibold text-course"
        >
          <ArrowLeft className="h-4 w-4" /> Lessons
        </button>
        <CourseCard>
          <div className="flex items-start gap-3">
            <Unplug className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-base font-bold text-foreground">Lesson unavailable</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {unavailableReason ?? "This lesson is not available in the current package revision."}
              </p>
              {packageSync === "unavailable" || packageSync === "error" ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Package service status: {packageSync}. No substitute content was shown.
                </p>
              ) : null}
            </div>
          </div>
        </CourseCard>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => dispatch({ type: "SET_LESSON_WORKSPACE" })}
          className="flex items-center gap-2 text-sm font-semibold text-course"
        >
          <ArrowLeft className="h-4 w-4" /> Lessons
        </button>
        <span className="rounded-full bg-course-soft px-3 py-1 text-xs font-semibold text-course">
          {isPackageLesson
            ? `Stored package · revision ${storedDoc?.revision ?? packageRef?.revision ?? "?"}`
            : "Fixture package · not authoritative academic content"}
        </span>
      </div>
      <CourseCard>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-course">
              {lesson.moduleId}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-foreground">
              {lesson.title}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              {lesson.description}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg bg-accent px-2.5 py-1.5">
              <Timer className="mr-1 inline h-3.5 w-3.5" />
              {lesson.estimatedDurationMinutes} min
            </span>
            <span className="rounded-lg bg-accent px-2.5 py-1.5">
              Session: {session.status}
            </span>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {session.status !== "active" && (
            <button
              onClick={() => setStatus("active")}
              className="rounded-xl bg-course px-3 py-2 text-xs font-bold text-primary-foreground"
            >
              <Play className="mr-1 inline h-3.5 w-3.5" />
              {session.status === "paused" ? "Resume" : "Start"} session
            </button>
          )}
          {session.status === "active" && (
            <button
              onClick={() => setStatus("paused")}
              className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
            >
              Pause session
            </button>
          )}
          {session.status !== "ended" && (
            <button
              onClick={() => setStatus("ended")}
              className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
            >
              End session
            </button>
          )}
          <button
            onClick={openNotebook}
            className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
          >
            <NotebookPen className="mr-1 inline h-3.5 w-3.5" />
            Open Notebook
          </button>
          <button
            onClick={() => dispatch({ type: "SET_VIEW", view: "resources" })}
            className="rounded-xl border border-border px-3 py-2 text-xs font-bold"
          >
            <FileText className="mr-1 inline h-3.5 w-3.5" />
            Resources
          </button>
        </div>
        {delegation && (
          <p className="mt-3 text-xs text-muted-foreground" role="status">
            Notebook delegation: {delegation.status}
            {delegationError ? ` — ${delegationError}` : ""}
          </p>
        )}
      </CourseCard>
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)_280px]">
        <CourseCard className="h-fit">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Lesson navigator
          </p>
          <div className="mt-3 space-y-2">
            {navigatorLessons.map((item, index) => (
              <button
                key={item.id}
                onClick={() =>
                  dispatch({
                    type: "SET_LESSON_WORKSPACE",
                    lessonId: workspaceLessonId(item.id),
                  })
                }
                className={`w-full rounded-xl px-3 py-2 text-left text-sm ${item.id === lesson.id ? "bg-course-soft font-bold text-course" : "hover:bg-accent"}`}
              >
                <span className="mr-2 text-xs text-muted-foreground">
                  {index + 1}
                </span>
                {item.title}
              </button>
            ))}
          </div>
          <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            {lesson.prerequisiteLessonRefs.length
              ? `Prerequisite: ${lesson.prerequisiteLessonRefs.join(", ")}`
              : "No prerequisites"}
          </div>
        </CourseCard>
        <div className="space-y-3">
          <CourseCard>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Learning objectives
            </p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {lesson.learningObjectives.map((objective) => (
                <li key={objective} className="flex gap-2">
                  <BookOpen className="h-4 w-4 text-course" />
                  {objectiveTitles.get(objective) ?? objective}
                </li>
              ))}
            </ul>
          </CourseCard>
          {plan.map((item) => {
            const component = components.get(item.componentId);
            const selected = item.componentId === activeComponentId;
            return (
              <CourseCard
                key={item.componentId}
                className={selected ? "ring-2 ring-course/30" : ""}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase text-course">
                      {item.componentType}
                    </p>
                    <h3 className="mt-1 text-base font-bold">
                      {component?.title ?? item.componentId}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.status}
                      {item.validation.length
                        ? ` · ${item.validation.join(", ")}`
                        : ""}
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setActiveComponentId(item.componentId);
                      componentAttemptsRef.current = 0;
                      if (evidenceCtx && evidenceProducer && (item.componentType === "question" || item.componentType === "activity")) {
                        evidenceProducer.record({
                          ctx: evidenceCtx,
                          activityType: "practice_started",
                          idempotencyDiscriminator: item.componentId,
                          metadata: { componentId: item.componentId, componentType: item.componentType },
                        });
                      }
                    }}
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold"
                  >
                    {item.status === "ready" ? "Open" : "Inspect"}
                  </button>
                </div>
              </CourseCard>
            );
          })}
        </div>
        <CourseCard className="h-fit">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Lesson resources
          </p>
          <div className="mt-3 space-y-2">
            {resourcePlan.length ? (
              resourcePlan.map((item) => (
                <div
                  key={item.resourceId}
                  className="rounded-lg bg-accent/70 p-2 text-xs"
                >
                  <span className="font-semibold">
                    {resources.get(item.resourceId)?.title ?? item.resourceId}
                  </span>
                  <span className="mt-1 block text-muted-foreground">
                    {item.status} · {item.format}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">
                No referenced resources.
              </p>
            )}
          </div>
        </CourseCard>
        <CourseCard className="h-fit">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Lesson tools
          </p>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <ClipboardList className="mr-1 inline h-3.5 w-3.5" />
              Evidence: demonstration/fixture attempts excluded from
              authoritative performance.
            </div>
            <div>
              <Lightbulb className="mr-1 inline h-3.5 w-3.5" />
              Recommendations remain advisory and require authorized evidence.
            </div>
            <div>
              {isPackageLesson
                ? `Package validation: ${lesson.validationStatus}`
                : `Package validation: ${
                    packageValidation.errors.length ||
                    Object.keys(packageValidation.lessonErrors).length
                      ? "needs review"
                      : "valid fixture"
                  }`}
            </div>
          </div>
        </CourseCard>
      </div>
      {active && activePlan && (
        <CourseCard>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase text-course">
                Component workspace
              </p>
              <h3 className="text-lg font-bold">{active.title}</h3>
            </div>
            <button
              onClick={() => {
                if (evidenceCtx && evidenceProducer && componentAttemptsRef.current > 0 && activeComponentId) {
                  evidenceProducer.record({
                    ctx: evidenceCtx,
                    activityType: "component_completed",
                    result: "completed",
                    idempotencyDiscriminator: activeComponentId,
                    metadata: { componentId: activeComponentId, componentType: active?.type },
                  });
                }
                componentAttemptsRef.current = 0;
                setActiveComponentId(null);
              }}
              className="text-xs font-bold text-muted-foreground"
            >
              Close
            </button>
          </div>
          {activePlan.status !== "ready" ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              <Unplug className="mr-2 inline h-4 w-4" />
              Unavailable:{" "}
              {activePlan.validation.join(", ") || activePlan.status}. The
              component remains visible; no substitute content was used.
            </div>
          ) : activePlan.targetInterface === "resource-renderer" &&
            activeResource ? (
            <>
              <ResourceRenderer resource={activeResource} />
              <div className="mt-5 border-t border-border pt-3 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">
                  Sources & citations
                </p>
                {activeResource.citations.map((citation) => (
                  <p
                    key={`${citation.label}-${citation.source}`}
                    className="mt-1"
                  >
                    {citation.label} — {citation.source}
                    {citation.locator ? ` · ${citation.locator}` : ""}
                  </p>
                ))}
              </div>
            </>
          ) : activePlan.targetInterface === "question-panel" ? (
            <QuestionPanel
              questions={componentQuestions}
              courseRef={lesson.courseId}
              lessonRef={lesson.id}
              provenance={isPackageLesson ? "authoritative" : "fixture"}
              sourceLabel={
                isPackageLesson
                  ? "Stored educational package"
                  : "Computer Architecture package fixture · not authoritative performance evidence"
              }
              onAttempt={(attempt) => {
                componentAttemptsRef.current += 1;
                if (!evidenceCtx || !evidenceProducer) return;
                const result =
                  attempt.result === "manual-review"
                    ? undefined
                    : attempt.result;
                evidenceProducer.record({
                  ctx: evidenceCtx,
                  activityType: "question_answered",
                  result,
                  attemptNumber: componentAttemptsRef.current,
                  durationMs: typeof attempt.durationSeconds === "number" ? attempt.durationSeconds * 1000 : undefined,
                  occurredAt: new Date(attempt.attemptedAt).toISOString(),
                  idempotencyDiscriminator: attempt.id,
                  ...(attempt.objectiveIds?.length ? { objectiveRefs: attempt.objectiveIds } : {}),
                  metadata: {
                    componentId: activeComponentId ?? "",
                    hintUsed: attempt.hintUsed,
                    sessionRef: attempt.sessionId,
                  },
                });
              }}
            />
          ) : activePlan.targetInterface === "activity-renderer" ? (
            <ActivityRenderer
              activity={active.content as never}
              courseRef={lesson.courseId}
              lessonRef={lesson.id}
            />
          ) : (
            <div className="text-sm text-muted-foreground">
              No renderer is available for this component.
            </div>
          )}
        </CourseCard>
      )}
      <div className="flex justify-between">
        <button
          disabled={lessonIndex <= 0}
          onClick={() =>
            dispatch({
              type: "SET_LESSON_WORKSPACE",
              lessonId: workspaceLessonId(navigatorLessons[lessonIndex - 1]?.id ?? ""),
            })
          }
          className="rounded-xl border border-border px-3 py-2 text-xs font-bold disabled:opacity-40"
        >
          <ArrowLeft className="mr-1 inline h-3.5 w-3.5" />
          Previous
        </button>
        <button
          disabled={lessonIndex < 0 || lessonIndex >= navigatorLessons.length - 1}
          onClick={() =>
            dispatch({
              type: "SET_LESSON_WORKSPACE",
              lessonId: workspaceLessonId(navigatorLessons[lessonIndex + 1]?.id ?? ""),
            })
          }
          className="rounded-xl border border-border px-3 py-2 text-xs font-bold disabled:opacity-40"
        >
          Next
          <ArrowRight className="ml-1 inline h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
