/**
 * EDU-10 teaching-session state controller.
 *
 * This is deliberately not an AI or workflow engine.  It persists a bounded
 * lesson checkpoint in the existing FOUNDRY database metadata store and uses
 * the existing ApplicationRegistry when a lesson recommends an App Library
 * application.  Slate AI remains responsible for Ollama reasoning and the
 * Native Tool Registry remains responsible for tools and approval.
 */
import { sharedDatabase } from "../server/database/SharedDatabase";
import { applicationRegistry } from "./ApplicationRegistry";

export const TEACHING_STAGES = [
  "understand_objective", "retrieve_materials", "assess_knowledge", "plan_lesson",
  "select_application", "present", "assign_activity", "evaluate_understanding",
  "identify_gaps", "adapt_lesson",
] as const;

export type TeachingStage = typeof TEACHING_STAGES[number];
export type TeachingSessionStatus = "active" | "paused" | "cancelled" | "completed";

export interface TeacherSession {
  id: string;
  status: TeachingSessionStatus;
  subject: string;
  courseId: string | null;
  objective: string;
  learningObjectives: string[];
  stage: TeachingStage;
  stageIndex: number;
  activeApplicationId: string | null;
  teacherInstructions: string;
  studentFeedback: string | null;
  knowledgeGaps: string[];
  recommendedActivity: string;
  createdAt: number;
  updatedAt: number;
  events: Array<{ at: number; type: string; detail?: string }>;
}

const META_KEY = "edu10.teacher_session.v1";
const MAX_EVENTS = 80;

const APPLICATION_BY_STAGE: Partial<Record<TeachingStage, string>> = {
  select_application: "student-command-center",
  present: "essay-to-slides",
  assign_activity: "choice-board",
  evaluate_understanding: "digital-flashcards",
  adapt_lesson: "udl-lesson-planner",
};

function id() { return `teacher-session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`; }
function uniqueStrings(values: unknown): string[] {
  return [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || "").trim()).filter(Boolean))].slice(0, 12);
}

function stageInstruction(stage: TeachingStage, objective: string): string {
  const prompts: Record<TeachingStage, string> = {
    understand_objective: "Confirm the learning objective and course context before teaching.",
    retrieve_materials: "Retrieve only authorized course materials and distinguish them from suggestions.",
    assess_knowledge: "Ask a short diagnostic question; activity completion is not evidence of understanding.",
    plan_lesson: "Create a concise, adaptable lesson sequence with checks for understanding.",
    select_application: "Select the smallest existing application that supports the next learning activity.",
    present: "Present the concept and demonstration; name assumptions and source limitations.",
    assign_activity: "Offer a bounded activity or choice, with success criteria.",
    evaluate_understanding: "Use a response, retrieval practice, or worked example to evaluate understanding.",
    identify_gaps: "Record demonstrated gaps separately from incomplete activity status.",
    adapt_lesson: "Recommend the next differentiated activity from observed feedback and gaps.",
  };
  return `${prompts[stage]} Objective: ${objective}`;
}

class TeacherSessionController {
  private load(): TeacherSession | null {
    const raw = sharedDatabase.getMeta(META_KEY);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as TeacherSession;
      return value && TEACHING_STAGES.includes(value.stage) ? value : null;
    } catch { return null; }
  }

  private save(session: TeacherSession): TeacherSession {
    session.updatedAt = Date.now();
    session.events = session.events.slice(-MAX_EVENTS);
    sharedDatabase.setMeta(META_KEY, JSON.stringify(session));
    return session;
  }

  get(): TeacherSession | null { return this.load(); }

  start(input: { subject?: string; courseId?: string; objective: string; learningObjectives?: string[] }): TeacherSession {
    const objective = String(input.objective || "").trim();
    if (!objective) throw new Error("A learning objective is required to start a teaching session.");
    const existing = this.load();
    if (existing?.status === "active" || existing?.status === "paused") return existing;
    const now = Date.now();
    const session: TeacherSession = {
      id: id(), status: "active", subject: String(input.subject || "General study").trim() || "General study",
      courseId: input.courseId ? String(input.courseId) : null, objective,
      learningObjectives: uniqueStrings(input.learningObjectives?.length ? input.learningObjectives : [objective]),
      stage: "understand_objective", stageIndex: 0, activeApplicationId: null,
      teacherInstructions: stageInstruction("understand_objective", objective), studentFeedback: null,
      knowledgeGaps: [], recommendedActivity: "Confirm the objective, then answer one diagnostic question.",
      createdAt: now, updatedAt: now, events: [{ at: now, type: "started" }],
    };
    return this.save(session);
  }

  pause(): TeacherSession { return this.transitionStatus("paused", "paused"); }
  resume(): TeacherSession { return this.transitionStatus("active", "resumed"); }
  cancel(): TeacherSession { return this.transitionStatus("cancelled", "cancelled"); }
  end(): TeacherSession { return this.transitionStatus("completed", "completed"); }

  private transitionStatus(status: TeachingSessionStatus, event: string): TeacherSession {
    const session = this.load();
    if (!session) throw new Error("No recoverable teaching session exists.");
    if ((status === "paused" || status === "active") && (session.status === "cancelled" || session.status === "completed")) {
      throw new Error("A completed or cancelled session cannot be resumed; start a new lesson.");
    }
    session.status = status;
    session.events.push({ at: Date.now(), type: event });
    return this.save(session);
  }

  next(feedback?: { studentFeedback?: string; knowledgeGaps?: string[] }): TeacherSession {
    const session = this.load();
    if (!session) throw new Error("No recoverable teaching session exists.");
    if (session.status !== "active") throw new Error("Only an active teaching session may advance.");
    if (feedback?.studentFeedback) session.studentFeedback = String(feedback.studentFeedback).slice(0, 4000);
    session.knowledgeGaps = uniqueStrings([...(session.knowledgeGaps || []), ...(feedback?.knowledgeGaps || [])]);
    session.stageIndex = Math.min(session.stageIndex + 1, TEACHING_STAGES.length - 1);
    session.stage = TEACHING_STAGES[session.stageIndex];
    session.activeApplicationId = APPLICATION_BY_STAGE[session.stage] || null;
    session.teacherInstructions = stageInstruction(session.stage, session.objective);
    session.recommendedActivity = session.stage === "evaluate_understanding"
      ? "Ask the student to explain or apply the idea; do not infer mastery from completion."
      : `Continue with ${session.stage.replace(/_/g, " ")}.`;
    session.events.push({ at: Date.now(), type: "advanced", detail: session.stage });
    return this.save(session);
  }

  async launchRecommendedApp(): Promise<TeacherSession> {
    const session = this.load();
    if (!session) throw new Error("No recoverable teaching session exists.");
    if (session.status !== "active") throw new Error("Only an active teaching session may launch an application.");
    const appId = session.activeApplicationId || APPLICATION_BY_STAGE[session.stage];
    if (!appId) throw new Error("The current stage has no recommended application.");
    const result = await applicationRegistry.launch(appId, { source: "teacher-session" });
    if (!result.success) throw new Error(result.error || `Unable to launch ${appId}.`);
    session.activeApplicationId = appId;
    session.events.push({ at: Date.now(), type: "application_launched", detail: appId });
    return this.save(session);
  }
}

export const teacherSessionController = new TeacherSessionController();
