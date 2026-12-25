/**
 * Foundry Stage 5 — Interactive Application Object Manager (Phase 39)
 * Registers canvas_object display support in ApplicationRegistry, manages active
 * expanded interactive app instances with resource caps, and synchronizes live
 * educational artifact data across Canvas, Floating Window, and Companion panels.
 */
import { BoardElement } from "../../types";
import { generateId } from "../../utils/canvasMath";
import { applicationRegistry } from "../ApplicationRegistry";
import { sharedContextManager } from "../SharedContextManager";
import { settingsManager } from "../SettingsManager";

export interface CanvasAppDescriptor {
  appId: string;
  name: string;
  category: "study" | "planning" | "presentation" | "timer" | "knowledge";
  defaultWidth: number;
  defaultHeight: number;
  accentColor: string;
  summary: string;
}

export const CANVAS_SUPPORTED_APPS: CanvasAppDescriptor[] = [
  {
    appId: "countdown",
    name: "Countdown",
    category: "timer",
    defaultWidth: 520,
    defaultHeight: 340,
    accentColor: "#87e55b",
    summary: "Live deadline & exam countdown timer",
  },
  {
    appId: "digital-flashcards",
    name: "Digital Flashcards Studio",
    category: "study",
    defaultWidth: 680,
    defaultHeight: 500,
    accentColor: "#f28c28",
    summary: "Interactive flashcard decks & spaced study",
  },
  {
    appId: "finals-study-guide",
    name: "Finals Study Guide",
    category: "study",
    defaultWidth: 740,
    defaultHeight: 520,
    accentColor: "#f28c28",
    summary: "Exam readiness checklist & review synthesizer",
  },
  {
    appId: "essay-to-slides",
    name: "Essay to Slides",
    category: "presentation",
    defaultWidth: 760,
    defaultHeight: 540,
    accentColor: "#f25a1a",
    summary: "Structured presentation slide outline & deck viewer",
  },
  {
    appId: "student-command-center",
    name: "Student Command Center",
    category: "planning",
    defaultWidth: 680,
    defaultHeight: 520,
    accentColor: "#10b981",
    summary: "Courses, assignments & live task queue",
  },
  {
    appId: "choice-board",
    name: "Choice Board Studio",
    category: "planning",
    defaultWidth: 640,
    defaultHeight: 520,
    accentColor: "#7653c5",
    summary: "Interactive 3x3 learning choice matrix",
  },
  {
    appId: "udl-lesson-planner",
    name: "UDL Lesson Planner",
    category: "planning",
    defaultWidth: 580,
    defaultHeight: 520,
    accentColor: "#8980ff",
    summary: "Objectives, materials & accessible learning steps",
  },
  {
    appId: "foundry-class",
    name: "FOUNDRY Class",
    category: "planning",
    defaultWidth: 920,
    defaultHeight: 620,
    accentColor: "#0f766e",
    summary: "Embedded FOUNDRY Class classroom (Biology 101)",
  },
  {
    appId: "foundry-notebook",
    name: "FOUNDRY Notebook",
    category: "knowledge",
    defaultWidth: 920,
    defaultHeight: 620,
    accentColor: "#4f46e5",
    summary: "Embedded FOUNDRY Notebook workspace",
  },
  {
    appId: "survey-engine",
    name: "Survey Engine Panel",
    category: "planning",
    defaultWidth: 640,
    defaultHeight: 700,
    accentColor: "#7c8cff",
    summary: "Survey flow builder: questions, branching logic & start screen",
  },
  {
    appId: "session-timer",
    name: "Session Timer & Projects",
    category: "timer",
    defaultWidth: 410,
    defaultHeight: 530,
    accentColor: "#14b8a6",
    summary: "Focus Pomodoro session & study log tracker",
  },
  {
    appId: "knowledge-base",
    name: "Knowledge Base",
    category: "knowledge",
    defaultWidth: 640,
    defaultHeight: 480,
    accentColor: "#f97316",
    summary: "Course notes, extracted documents & source citations",
  },
  {
    appId: "youtube-learning-studio",
    name: "YouTube Learning Studio",
    category: "study",
    defaultWidth: 720,
    defaultHeight: 540,
    accentColor: "#f43f5e",
    summary: "Curated study playlists, timestamps & interactive notes",
  },
];

const SUPPORTED_APP_IDS = new Set(CANVAS_SUPPORTED_APPS.map((a) => a.appId));

class ApplicationObjectManagerService {
  private activeExpandedIds: string[] = []; // LRU order (oldest first)
  private suspendedIds: Set<string> = new Set();
  private listeners: Set<() => void> = new Set();
  private registeredModes = false;

  ensureCanvasModesRegistered() {
    if (this.registeredModes) return;
    this.registeredModes = true;

    for (const desc of CANVAS_SUPPORTED_APPS) {
      const existing = applicationRegistry.get(desc.appId);
      if (existing && !existing.displayModes.includes("canvas_object")) {
        applicationRegistry.register({
          ...existing,
          displayModes: [...existing.displayModes, "canvas_object"],
          capabilities: Array.from(new Set([...existing.capabilities, "embed_on_canvas", "live_interaction"])),
        });
      }
    }
  }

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

  isAppSupportedOnCanvas(appId: string): boolean {
    return SUPPORTED_APP_IDS.has(appId);
  }

  getDescriptor(appId: string): CanvasAppDescriptor | undefined {
    return CANVAS_SUPPORTED_APPS.find((a) => a.appId === appId);
  }

  getMaxActiveInstances(): number {
    const s = settingsManager.getSettings() as any;
    const configured = Number(s?.interactiveApps?.maxActiveInstances);
    return Number.isFinite(configured) && configured >= 1 ? configured : 4;
  }

  markExpandedActive(elementId: string) {
    this.suspendedIds.delete(elementId);
    this.activeExpandedIds = [
      ...this.activeExpandedIds.filter((id) => id !== elementId),
      elementId,
    ];

    const cap = this.getMaxActiveInstances();
    while (this.activeExpandedIds.length > cap) {
      const evicted = this.activeExpandedIds.shift();
      if (evicted) this.suspendedIds.add(evicted);
    }
    this.notify();
  }

  markCollapsed(elementId: string) {
    this.activeExpandedIds = this.activeExpandedIds.filter((id) => id !== elementId);
    this.suspendedIds.delete(elementId);
    this.notify();
  }

  isSuspended(elementId: string): boolean {
    return this.suspendedIds.has(elementId);
  }

  getActiveCount(): number {
    return this.activeExpandedIds.length;
  }

  getSuspendedCount(): number {
    return this.suspendedIds.size;
  }

  createApplicationCardElement(params: {
    appId: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    title?: string;
    artifactId?: string;
    courseId?: string;
    expanded?: boolean;
    sourceDocumentIds?: string[];
    appState?: Record<string, any>;
  }): BoardElement {
    this.ensureCanvasModesRegistered();
    const manifest = applicationRegistry.get(params.appId);
    if (manifest && manifest.status === "not_installed") {
      throw new Error(`Application "${manifest.name}" (${params.appId}) is not installed.`);
    }
    if (!this.isAppSupportedOnCanvas(params.appId)) {
      throw new Error(`Application "${params.appId}" does not support canvas_object embedding.`);
    }

    const desc = this.getDescriptor(params.appId)!;
    const courseId = params.courseId || sharedContextManager.getContext().activeCourseId || "CS-304";
    // Survey Engine Panel always shows its live UI (no reference-card state).
    const isSurvey = params.appId === "survey-engine";
    const expanded = isSurvey ? true : (params.expanded ?? false);

    return {
      id: generateId(),
      type: "application-card",
      x: Math.round(params.x),
      y: Math.round(params.y),
      width: params.width || (expanded ? desc.defaultWidth : 300),
      height: params.height || (expanded ? desc.defaultHeight : 148),
      title: params.title || desc.name,
      content: desc.summary,
      appId: params.appId,
      artifactId: params.artifactId,
      courseId,
      sourceDocumentIds: params.sourceDocumentIds || [],
      expanded,
      interactionMode: expanded ? "app" : "canvas",
      appState: params.appState || {},
      backgroundColor: isSurvey ? "transparent" : "#14181e",
      strokeColor: desc.accentColor,
      createdByAI: true,
      aiToolOrigin: "canvas.create_application_card",
      zIndex: 10,
      revision: 1,
    };
  }
}

export const applicationObjectManager = new ApplicationObjectManagerService();
