/**
 * Foundry Stage 5 — Intelligent Workspace Builder & Templates Manager (Phase 43)
 * Generates complete, spatially structured multi-object workspaces from templates
 * or live academic courses/documents, with preview, transactional apply, and SQLite persistence.
 */
import {
  BoardElement,
  CanvasOperationPreview,
  CanvasPreviewItem,
  LayoutType,
  WorkspacePlan,
  WorkspacePlanSection,
  WorkspaceTemplateRecord,
} from "../../types";
import { generateId } from "../../utils/canvasMath";
import { sharedContextManager } from "../SharedContextManager";
import { sharedDatabaseClient } from "../data/SharedDatabaseClient";
import { canvasIntelligenceService } from "../canvas/CanvasIntelligenceService";
import { spatialContextManager } from "../canvas/SpatialContextManager";
import { applicationObjectManager } from "../canvas/ApplicationObjectManager";
import { relationshipEngine } from "../canvas/RelationshipEngine";

export type BuiltinTemplateId =
  | "final_exam"
  | "essay"
  | "lesson_planning"
  | "student_command"
  | "research"
  | "product_design"
  | "engineering"
  | "project_management";

export const BUILTIN_WORKSPACE_TEMPLATES: Array<{
  id: BuiltinTemplateId;
  name: string;
  description: string;
  category: "educational" | "general";
  layoutType: LayoutType;
}> = [
  {
    id: "final_exam",
    name: "Final Exam Prep Workspace",
    description: "Course overview frame, source docs, key concept cards, flashcards & exam countdown.",
    category: "educational",
    layoutType: "study_board",
  },
  {
    id: "essay",
    name: "Essay & Presentation Workspace",
    description: "Thesis frame, evidence documents, structured outline cards & Essay to Slides app.",
    category: "educational",
    layoutType: "presentation_board",
  },
  {
    id: "lesson_planning",
    name: "Lesson Planning Workspace",
    description: "Objectives frame, materials, UDL Lesson Planner & Choice Board cards.",
    category: "educational",
    layoutType: "study_board",
  },
  {
    id: "student_command",
    name: "Student Command Center Board",
    description: "Courses overview, assignment checklist, Session Timer & Student Command Center.",
    category: "educational",
    layoutType: "kanban",
  },
  {
    id: "research",
    name: "Research Synthesis Board",
    description: "Literature sources, synthesis findings, open questions & Knowledge Base.",
    category: "general",
    layoutType: "research_board",
  },
  {
    id: "product_design",
    name: "Product Design Board",
    description: "Problem brief, user flows, wireframe placeholders & design critique notes.",
    category: "general",
    layoutType: "flowchart",
  },
  {
    id: "engineering",
    name: "Engineering Architecture Board",
    description: "System boundaries, service components, data flow specs & dependency map.",
    category: "general",
    layoutType: "flowchart",
  },
  {
    id: "project_management",
    name: "Project Execution Board",
    description: "Milestones timeline, Backlog / In Progress / Done lanes & risk tracker.",
    category: "general",
    layoutType: "kanban",
  },
];

class WorkspaceBuilderServiceImpl {
  private customTemplates: WorkspaceTemplateRecord[] = [];
  private activePlans: Map<string, WorkspacePlan> = new Map();
  private generationStatus: { state: "idle" | "planning" | "previewing" | "building" | "completed" | "error"; message: string; updatedAt: number } = {
    state: "idle",
    message: "Ready",
    updatedAt: Date.now(),
  };
  private listeners: Set<() => void> = new Set();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch {}
    });
  }

  getGenerationStatus() {
    return { ...this.generationStatus };
  }

  private setStatus(state: WorkspaceBuilderServiceImpl["generationStatus"]["state"], message: string) {
    this.generationStatus = { state, message, updatedAt: Date.now() };
    this.notify();
  }

  async syncTemplatesFromBackend(includeArchived = false): Promise<WorkspaceTemplateRecord[]> {
    try {
      const res = await fetch(`/api/workspaces/templates?includeArchived=${includeArchived ? "true" : "false"}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.templates)) {
          this.customTemplates = data.templates;
          this.notify();
        }
      }
    } catch {}
    return this.listTemplates(includeArchived);
  }

  listTemplates(includeArchived = false): WorkspaceTemplateRecord[] {
    const builtins: WorkspaceTemplateRecord[] = BUILTIN_WORKSPACE_TEMPLATES.map((b) => ({
      id: b.id,
      name: b.name,
      description: b.description,
      category: b.category,
      templateType: b.id,
      layoutType: b.layoutType,
      schema: { builtin: true },
      archived: false,
      source: "builtin",
      createdAt: 0,
      updatedAt: 0,
    }));
    const saved = includeArchived
      ? this.customTemplates
      : this.customTemplates.filter((t) => !t.archived);
    return [...saved, ...builtins];
  }

  generatePlan(params: {
    templateType: string;
    title?: string;
    courseId?: string;
    topic?: string;
  }): WorkspacePlan {
    this.setStatus("planning", `Planning ${params.templateType} workspace...`);
    const existingElements = canvasIntelligenceService.getAdapter()?.getElements() || [];
    const activeCourseId = params.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    const course = sharedDatabaseClient.getCourse(activeCourseId);
    const assignments = sharedDatabaseClient.getAssignments(activeCourseId);
    const docs = sharedDatabaseClient
      .getDocuments()
      .filter((d) => !d.courseId || d.courseId === activeCourseId);
    const courseLabel = course ? `${course.code} — ${course.name}` : activeCourseId;

    const templateMeta = BUILTIN_WORKSPACE_TEMPLATES.find((t) => t.id === params.templateType);
    const planTitle =
      params.title ||
      (params.topic
        ? `${params.topic} (${templateMeta?.name || params.templateType})`
        : templateMeta
        ? `${course?.code ? `${course.code} ` : ""}${templateMeta.name}`
        : `Workspace: ${params.templateType}`);

    const origin = spatialContextManager.findAvailableSpace(existingElements, 1180, 760, {
      anchorPoint: { x: 120, y: 100 },
    });

    const elements: BoardElement[] = [];
    const connections: WorkspacePlan["connections"] = [];
    const sections: WorkspacePlanSection[] = [];

    const addFrame = (id: string, title: string, x: number, y: number, w: number, h: number, color = "#3b82f6") => {
      elements.push({
        id,
        type: "frame",
        title,
        x,
        y,
        width: w,
        height: h,
        strokeColor: color,
        fillColor: "rgba(30, 41, 59, 0.28)",
        backgroundColor: "rgba(30, 41, 59, 0.28)",
        courseId: activeCourseId,
        createdByAI: true,
        aiToolOrigin: "workspace.apply_plan",
        zIndex: 1,
        revision: 1,
      });
    };

    const addSticky = (
      id: string,
      title: string,
      content: string,
      x: number,
      y: number,
      w = 240,
      h = 150,
      bg = "#fef08a",
      frameId?: string,
      docId?: string
    ) => {
      elements.push({
        id,
        type: "sticky",
        title,
        content,
        x,
        y,
        width: w,
        height: h,
        color: bg,
        backgroundColor: bg,
        textColor: "#111827",
        frameId,
        courseId: activeCourseId,
        sourceDocumentIds: docId ? [docId] : undefined,
        createdByAI: true,
        aiToolOrigin: "workspace.apply_plan",
        zIndex: 6,
        revision: 1,
      });
    };

    const addDocCard = (id: string, title: string, summary: string, docId: string, x: number, y: number, frameId?: string) => {
      elements.push({
        id,
        type: "document-card",
        title,
        content: summary,
        documentId: docId,
        sourceDocumentIds: [docId],
        courseId: activeCourseId,
        frameId,
        x,
        y,
        width: 260,
        height: 140,
        backgroundColor: "#171c24",
        strokeColor: "#60a5fa",
        createdByAI: true,
        aiToolOrigin: "workspace.apply_plan",
        zIndex: 7,
        revision: 1,
      });
    };

    const addAppCard = (id: string, appId: string, title: string, x: number, y: number, frameId?: string) => {
      const card = applicationObjectManager.createApplicationCardElement({
        appId,
        title,
        courseId: activeCourseId,
        x,
        y,
        expanded: false,
      });
      card.id = id;
      card.frameId = frameId;
      card.aiToolOrigin = "workspace.apply_plan";
      elements.push(card);
    };

    const ox = origin.x;
    const oy = origin.y;

    if (params.templateType === "final_exam") {
      const fOverview = generateId();
      const fConcepts = generateId();
      const fPractice = generateId();
      addFrame(fOverview, `Exam Overview · ${courseLabel}`, ox, oy, 340, 480, "#3b82f6");
      addFrame(fConcepts, "Core Concepts & Sources", ox + 370, oy, 420, 480, "#8b5cf6");
      addFrame(fPractice, "Active Recall & Countdown", ox + 820, oy, 340, 480, "#10b981");

      const firstDoc = docs[0];
      const docNoteId = generateId();
      if (firstDoc) {
        addDocCard(
          docNoteId,
          firstDoc.name,
          firstDoc.summary || "Indexed course document ready for review.",
          firstDoc.id,
          ox + 390,
          oy + 56,
          fConcepts
        );
      } else {
        addSticky(
          docNoteId,
          "Study Source Placeholder",
          `No course documents uploaded yet for ${activeCourseId}. Upload slides or lecture notes to anchor exam concepts.`,
          ox + 390,
          oy + 56,
          280,
          140,
          "#bae6fd",
          fConcepts
        );
      }

      const conceptId = generateId();
      addSticky(
        conceptId,
        "High-Weight Topics",
        assignments.length > 0
          ? assignments.slice(0, 3).map((a) => `• ${a.title} (Due: ${a.dueDate})`).join("\n")
          : `• Review lecture objectives for ${courseLabel}\n• Practice problem sets\n• Self-test weak concepts`,
        ox + 20,
        oy + 56,
        290,
        170,
        "#fef08a",
        fOverview
      );

      const guideAppId = generateId();
      const flashAppId = generateId();
      const countdownAppId = generateId();
      addAppCard(guideAppId, "finals-study-guide", `${activeCourseId} Study Guide`, ox + 20, oy + 250, fOverview);
      addAppCard(flashAppId, "digital-flashcards", `${activeCourseId} Flashcards`, ox + 840, oy + 56, fPractice);
      addAppCard(countdownAppId, "countdown", "Exam Countdown", ox + 840, oy + 230, fPractice);

      connections.push(
        { fromId: conceptId, toId: docNoteId, type: "references", label: "references" },
        { fromId: docNoteId, toId: flashAppId, type: "derived_from", label: "feeds deck" }
      );
      sections.push(
        { id: fOverview, title: "Exam Overview", x: ox, y: oy, width: 340, height: 480, objectIds: [conceptId, guideAppId] },
        { id: fConcepts, title: "Core Concepts & Sources", x: ox + 370, y: oy, width: 420, height: 480, objectIds: [docNoteId] },
        { id: fPractice, title: "Active Recall & Countdown", x: ox + 820, y: oy, width: 340, height: 480, objectIds: [flashAppId, countdownAppId] }
      );
    } else if (params.templateType === "essay") {
      const fThesis = generateId();
      const fOutline = generateId();
      addFrame(fThesis, `Thesis & Sources · ${params.topic || courseLabel}`, ox, oy, 360, 460, "#06b6d4");
      addFrame(fOutline, "Structured Argument & Slides", ox + 390, oy, 680, 460, "#3b82f6");

      const thesisId = generateId();
      addSticky(
        thesisId,
        "Working Thesis",
        `Topic: ${params.topic || courseLabel}\n\nClaim:\nEvidence:\nCounterargument:`,
        ox + 20,
        oy + 56,
        310,
        160,
        "#fef08a",
        fThesis
      );

      const srcId = generateId();
      if (docs[0]) {
        addDocCard(srcId, docs[0].name, docs[0].summary || "Primary source material", docs[0].id, ox + 20, oy + 240, fThesis);
      } else {
        addSticky(srcId, "Evidence Log", "Collect direct citations and page numbers here.", ox + 20, oy + 240, 310, 140, "#bae6fd", fThesis);
      }

      const p1 = generateId();
      const p2 = generateId();
      const slidesAppId = generateId();
      addSticky(p1, "1. Introduction & Context", "Hook, background context, and thesis statement.", ox + 410, oy + 56, 200, 150, "#bbf7d0", fOutline);
      addSticky(p2, "2. Body Analysis", "Key claims supported by indexed source excerpts.", ox + 630, oy + 56, 200, 150, "#bbf7d0", fOutline);
      addAppCard(slidesAppId, "essay-to-slides", "Essay to Slides", ox + 410, oy + 235, fOutline);

      connections.push(
        { fromId: srcId, toId: thesisId, type: "supports", label: "supports" },
        { fromId: thesisId, toId: p1, type: "expands", label: "expands" },
        { fromId: p1, toId: p2, type: "precedes", label: "next" }
      );
      sections.push(
        { id: fThesis, title: "Thesis & Sources", x: ox, y: oy, width: 360, height: 460, objectIds: [thesisId, srcId] },
        { id: fOutline, title: "Structured Argument & Slides", x: ox + 390, y: oy, width: 680, height: 460, objectIds: [p1, p2, slidesAppId] }
      );
    } else if (params.templateType === "lesson_planning") {
      const fPlan = generateId();
      const fTools = generateId();
      addFrame(fPlan, `Lesson Plan · ${params.topic || courseLabel}`, ox, oy, 420, 440, "#6366f1");
      addFrame(fTools, "Interactive Lesson Tools", ox + 450, oy, 360, 440, "#ec4899");
      const objId = generateId();
      const actId = generateId();
      const udlId = generateId();
      const choiceId = generateId();
      addSticky(objId, "Learning Objectives", "• Define core concepts\n• Demonstrate guided application\n• Assess comprehension", ox + 20, oy + 56, 360, 150, "#fef08a", fPlan);
      addSticky(actId, "UDL Modalities & Checkpoints", "Multiple means of engagement, representation, and action/expression.", ox + 20, oy + 230, 360, 150, "#e9d5ff", fPlan);
      addAppCard(udlId, "udl-lesson-planner", "UDL Lesson Planner", ox + 470, oy + 56, fTools);
      addAppCard(choiceId, "choice-board", "Choice Board Studio", ox + 470, oy + 226, fTools);
      connections.push({ fromId: objId, toId: actId, type: "precedes", label: "guides" });
      sections.push(
        { id: fPlan, title: "Lesson Plan", x: ox, y: oy, width: 420, height: 440, objectIds: [objId, actId] },
        { id: fTools, title: "Interactive Lesson Tools", x: ox + 450, y: oy, width: 360, height: 440, objectIds: [udlId, choiceId] }
      );
    } else if (params.templateType === "student_command") {
      const fCmd = generateId();
      addFrame(fCmd, `Student Command Workspace · ${courseLabel}`, ox, oy, 760, 440, "#10b981");
      const cmdAppId = generateId();
      const timerAppId = generateId();
      const tasksId = generateId();
      addAppCard(cmdAppId, "student-command-center", "Student Command Center", ox + 20, oy + 56, fCmd);
      addAppCard(timerAppId, "session-timer", "Session Timer", ox + 360, oy + 56, fCmd);
      addSticky(
        tasksId,
        "Active Deadlines",
        assignments.length > 0
          ? assignments.map((a) => `[${a.status}] ${a.title} (${a.dueDate})`).join("\n")
          : "No upcoming assignments logged.",
        ox + 360,
        oy + 230,
        360,
        160,
        "#bbf7d0",
        fCmd
      );
      sections.push({
        id: fCmd,
        title: "Student Command Workspace",
        x: ox,
        y: oy,
        width: 760,
        height: 440,
        objectIds: [cmdAppId, timerAppId, tasksId],
      });
    } else {
      // General templates: research, product_design, engineering, project_management
      const f1 = generateId();
      const f2 = generateId();
      const f3 = generateId();
      const colNames =
        params.templateType === "research"
          ? ["Sources & Literature", "Synthesis & Findings", "Open Questions"]
          : params.templateType === "product_design"
          ? ["Problem Brief", "User Flows & Architecture", "Open Decisions"]
          : params.templateType === "engineering"
          ? ["System Requirements", "Component Architecture", "Dependencies & Risks"]
          : ["Backlog", "In Progress", "Completed"];

      addFrame(f1, colNames[0], ox, oy, 330, 430, "#3b82f6");
      addFrame(f2, colNames[1], ox + 360, oy, 330, 430, "#8b5cf6");
      addFrame(f3, colNames[2], ox + 720, oy, 330, 430, "#10b981");

      const n1 = generateId();
      const n2 = generateId();
      const n3 = generateId();
      addSticky(
        n1,
        `${colNames[0]} Anchor`,
        `${params.topic || planTitle}\n\nKey inputs and scope constraints.`,
        ox + 20,
        oy + 56,
        280,
        150,
        "#bae6fd",
        f1
      );
      addSticky(
        n2,
        `${colNames[1]} Draft`,
        "Core structure, milestones, and technical breakdown.",
        ox + 380,
        oy + 56,
        280,
        150,
        "#fef08a",
        f2
      );
      addSticky(
        n3,
        `${colNames[2]} Tracker`,
        "Next validation checks and deliverables.",
        ox + 740,
        oy + 56,
        280,
        150,
        "#bbf7d0",
        f3
      );

      if (params.templateType === "research") {
        const kbId = generateId();
        addAppCard(kbId, "knowledge-base", "Knowledge Base", ox + 20, oy + 230, f1);
      }

      connections.push(
        { fromId: n1, toId: n2, type: "precedes", label: "feeds" },
        { fromId: n2, toId: n3, type: "related_to", label: "tracks" }
      );
      sections.push(
        { id: f1, title: colNames[0], x: ox, y: oy, width: 330, height: 430, objectIds: [n1] },
        { id: f2, title: colNames[1], x: ox + 360, y: oy, width: 330, height: 430, objectIds: [n2] },
        { id: f3, title: colNames[2], x: ox + 720, y: oy, width: 330, height: 430, objectIds: [n3] }
      );
    }

    const plan: WorkspacePlan = {
      id: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: planTitle,
      templateType: params.templateType,
      courseId: activeCourseId,
      layoutType: templateMeta?.layoutType || "study_board",
      sections,
      elements,
      connections,
      estimatedObjectCount: elements.length,
      createdAt: Date.now(),
    };

    this.activePlans.set(plan.id, plan);
    this.setStatus("idle", `Prepared plan "${plan.title}" (${elements.length} objects)`);
    return plan;
  }

  previewPlan(planId: string): CanvasOperationPreview {
    const plan = this.activePlans.get(planId);
    if (!plan) throw new Error(`Workspace plan "${planId}" not found.`);
    const items: CanvasPreviewItem[] = plan.elements.map((el) => ({
      id: `prev_${el.id}`,
      action: "create",
      type: el.type,
      title: el.title || el.type,
      x: el.x,
      y: el.y,
      width: el.width,
      height: el.height,
      element: el,
      color: el.type === "frame" ? "#8b5cf6" : "#34d399",
    }));

    const preview: CanvasOperationPreview = {
      id: generateId(),
      title: `Workspace Preview: ${plan.title}`,
      description: `${plan.elements.length} objects · ${plan.connections.length} connections`,
      sourceTool: "workspace.preview_plan",
      items,
      createdAt: Date.now(),
    };
    canvasIntelligenceService.setPreview(preview);
    this.setStatus("previewing", `Previewing "${plan.title}"`);
    return preview;
  }

  async applyPlan(planId: string): Promise<{
    applied: boolean;
    planId: string;
    createdIds: string[];
    connectionCount: number;
  }> {
    const plan = this.activePlans.get(planId);
    if (!plan) throw new Error(`Workspace plan "${planId}" not found.`);
    this.setStatus("building", `Building "${plan.title}"...`);

    const created = canvasIntelligenceService.createObjectsTransaction(
      plan.elements,
      `Build workspace: ${plan.title}`,
      "workspace.apply_plan"
    );

    const boardId = canvasIntelligenceService.getAdapter()?.getBoardId() || "default";
    for (const conn of plan.connections) {
      await relationshipEngine.createRelationship({
        boardId,
        fromId: conn.fromId,
        toId: conn.toId,
        type: conn.type,
        label: conn.label,
        status: "approved",
        createdBy: "ai",
        createVisualConnector: true,
      });
    }

    canvasIntelligenceService.setPreview(null);
    const createdIds = created.map((e) => e.id);
    if (createdIds.length > 0) {
      canvasIntelligenceService.focusElements(createdIds, 80);
    }

    this.setStatus("completed", `Built "${plan.title}" (${created.length} objects)`);
    return {
      applied: true,
      planId,
      createdIds,
      connectionCount: plan.connections.length,
    };
  }

  async saveSelectionAsTemplate(params: {
    name: string;
    description?: string;
    category?: "educational" | "general";
    includeContent?: boolean;
  }): Promise<WorkspaceTemplateRecord> {
    const adapter = canvasIntelligenceService.getAdapter();
    const all = adapter?.getElements() || [];
    const sel = adapter?.getSelectedIds() || [];
    const target = sel.length > 0 ? all.filter((e) => sel.includes(e.id)) : all.slice(0, 40);
    const bounds = spatialContextManager.getSelectionBounds(target);
    const ox = bounds?.x || 0;
    const oy = bounds?.y || 0;

    // Strip confidential text content unless includeContent === true
    const normalizedElements = target.map((el) => ({
      type: el.type,
      dx: Math.round(el.x - ox),
      dy: Math.round(el.y - oy),
      width: el.width,
      height: el.height,
      title: el.title || el.type,
      content: params.includeContent ? el.content : undefined,
      appId: el.appId,
      backgroundColor: el.backgroundColor,
      strokeColor: el.strokeColor,
    }));

    const tpl: WorkspaceTemplateRecord = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: params.name,
      description: params.description || `Saved from ${target.length} canvas objects`,
      category: params.category || "general",
      templateType: "custom",
      layoutType: "study_board",
      schema: { elements: normalizedElements },
      courseId: sharedContextManager.getContext().activeCourseId || undefined,
      archived: false,
      source: "user",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.customTemplates.unshift(tpl);
    this.notify();

    try {
      await fetch("/api/workspaces/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tpl),
      });
    } catch {}

    return tpl;
  }

  async instantiateTemplate(templateId: string, courseId?: string, topic?: string) {
    const custom = this.customTemplates.find((t) => t.id === templateId);
    if (!custom) {
      const plan = this.generatePlan({ templateType: templateId, courseId, topic });
      return this.applyPlan(plan.id);
    }

    const existing = canvasIntelligenceService.getAdapter()?.getElements() || [];
    const origin = spatialContextManager.findAvailableSpace(existing, 900, 600, {
      anchorPoint: { x: 120, y: 120 },
    });
    const rawItems = Array.isArray(custom.schema?.elements) ? custom.schema.elements : [];

    const els: BoardElement[] = rawItems.map((item: any) => ({
      id: generateId(),
      type: item.type || "sticky",
      x: origin.x + (item.dx || 0),
      y: origin.y + (item.dy || 0),
      width: item.width || 220,
      height: item.height || 140,
      title: item.title || "Template Item",
      content: item.content || "",
      appId: item.appId,
      courseId: courseId || custom.courseId,
      color: item.backgroundColor || "#fef08a",
      backgroundColor: item.backgroundColor || "#fef08a",
      strokeColor: item.strokeColor,
      createdByAI: true,
      aiToolOrigin: "workspace.create_from_template",
      zIndex: item.type === "frame" ? 1 : 6,
      revision: 1,
    }));

    const created = canvasIntelligenceService.createObjectsTransaction(
      els,
      `Instantiate template: ${custom.name}`,
      "workspace.create_from_template"
    );
    const createdIds = created.map((e) => e.id);
    if (createdIds.length > 0) canvasIntelligenceService.focusElements(createdIds, 80);
    return { applied: true, planId: templateId, createdIds, connectionCount: 0 };
  }

  exportTemplateJson(templateId: string): string {
    const tpl = this.listTemplates(true).find((t) => t.id === templateId);
    if (!tpl) throw new Error(`Template "${templateId}" not found.`);
    return JSON.stringify(tpl, null, 2);
  }
}

export const workspaceBuilderService = new WorkspaceBuilderServiceImpl();
