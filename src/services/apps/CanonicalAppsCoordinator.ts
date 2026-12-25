/**
 * Canonical Apps Coordinator (UI-12)
 * Unifies launching, focusing, closing, and artifact/state routing for all canonical
 * FOUNDRY applications hosted inside Unified FOUNDRY Glass floating windows.
 */
import { windowManager } from "../WindowManager";
import { sharedContextManager } from "../SharedContextManager";
import { eventBus, FOUNDRY_EVENTS } from "../EventBus";

export type CanonicalFloatingAppId =
  | "countdown"
  | "session-timer"
  | "student-command-center"
  | "knowledge-base"
  | "udl-lesson-planner"
  | "choice-board"
  | "essay-to-slides"
  | "digital-flashcards"
  | "finals-study-guide"
  | "survey-engine";

export interface CanonicalAppWindowConfig {
  appId: CanonicalFloatingAppId;
  windowId: string;
  title: string;
  accentColor: string;
  defaultSize: { width: number; height: number };
  minWidth: number;
  minHeight: number;
  expandedMaxWidth: number;
}

export const CANONICAL_APP_WINDOW_CONFIGS: Record<CanonicalFloatingAppId, CanonicalAppWindowConfig> = {
  "countdown": {
    appId: "countdown",
    windowId: "floating-app-countdown",
    title: "Countdown",
    accentColor: "#87e55b",
    defaultSize: { width: 540, height: 360 },
    minWidth: 320,
    minHeight: 240,
    expandedMaxWidth: 820,
  },
  "session-timer": {
    appId: "session-timer",
    windowId: "floating-app-session-timer",
    title: "Session Timer & Projects",
    accentColor: "#14b8a6",
    defaultSize: { width: 430, height: 545 },
    minWidth: 320,
    minHeight: 340,
    expandedMaxWidth: 720,
  },
  "student-command-center": {
    appId: "student-command-center",
    windowId: "floating-app-student-command-center",
    title: "Student Command Center",
    accentColor: "#10b981",
    defaultSize: { width: 840, height: 620 },
    minWidth: 360,
    minHeight: 360,
    expandedMaxWidth: 1180,
  },
  "knowledge-base": {
    appId: "knowledge-base",
    windowId: "floating-app-knowledge-base",
    title: "Knowledge Base",
    accentColor: "#f97316",
    defaultSize: { width: 780, height: 580 },
    minWidth: 340,
    minHeight: 340,
    expandedMaxWidth: 1120,
  },
  "udl-lesson-planner": {
    appId: "udl-lesson-planner",
    windowId: "floating-app-udl-lesson-planner",
    title: "UDL Lesson Planner",
    accentColor: "#8980ff",
    defaultSize: { width: 680, height: 620 },
    minWidth: 340,
    minHeight: 380,
    expandedMaxWidth: 1080,
  },
  "choice-board": {
    appId: "choice-board",
    windowId: "floating-app-choice-board",
    title: "Choice Board Studio",
    accentColor: "#7653c5",
    defaultSize: { width: 760, height: 620 },
    minWidth: 340,
    minHeight: 360,
    expandedMaxWidth: 1120,
  },
  "essay-to-slides": {
    appId: "essay-to-slides",
    windowId: "floating-app-essay-to-slides",
    title: "Essay to Slides",
    accentColor: "#f25a1a",
    defaultSize: { width: 920, height: 640 },
    minWidth: 380,
    minHeight: 380,
    expandedMaxWidth: 1240,
  },
  "digital-flashcards": {
    appId: "digital-flashcards",
    windowId: "floating-app-digital-flashcards",
    title: "Digital Flashcards Studio",
    accentColor: "#f28c28",
    defaultSize: { width: 820, height: 600 },
    minWidth: 360,
    minHeight: 380,
    expandedMaxWidth: 1160,
  },
  "finals-study-guide": {
    appId: "finals-study-guide",
    windowId: "floating-app-finals-study-guide",
    title: "Finals Study Guide",
    accentColor: "#f28c28",
    defaultSize: { width: 880, height: 620 },
    minWidth: 380,
    minHeight: 380,
    expandedMaxWidth: 1200,
  },
  "survey-engine": {
    appId: "survey-engine",
    windowId: "floating-app-survey-engine",
    title: "Survey Engine Panel",
    accentColor: "#7c8cff",
    defaultSize: { width: 640, height: 660 },
    minWidth: 360,
    minHeight: 420,
    expandedMaxWidth: 980,
  },
};

export interface CanonicalAppLaunchContext {
  courseId?: string;
  artifactId?: string;
  surveySummary?: Record<string, unknown> | null;
}

export function isCanonicalFloatingAppId(appId: string): appId is CanonicalFloatingAppId {
  return Object.prototype.hasOwnProperty.call(CANONICAL_APP_WINDOW_CONFIGS, appId);
}

class CanonicalAppsCoordinatorService {
  private contexts: Map<CanonicalFloatingAppId, CanonicalAppLaunchContext> = new Map();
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

  getLaunchContext(appId: CanonicalFloatingAppId): CanonicalAppLaunchContext {
    return this.contexts.get(appId) || {};
  }

  setLaunchContext(appId: CanonicalFloatingAppId, ctx: CanonicalAppLaunchContext) {
    const prev = this.contexts.get(appId) || {};
    this.contexts.set(appId, { ...prev, ...ctx });
    this.notify();
  }

  openApp(appId: string, ctx?: CanonicalAppLaunchContext): { ok: boolean; windowId?: string; error?: string } {
    if (!isCanonicalFloatingAppId(appId)) {
      return { ok: false, error: `App "${appId}" is not hosted in FloatingAppsHost` };
    }
    const cfg = CANONICAL_APP_WINDOW_CONFIGS[appId];
    if (ctx) {
      this.setLaunchContext(appId, ctx);
    }
    if (ctx?.courseId) {
      sharedContextManager.updateContext({ activeCourseId: ctx.courseId });
    }
    const win = windowManager.open(cfg.windowId);
    if (!win) {
      return { ok: false, error: `Floating window for "${appId}" is not mounted yet` };
    }
    windowManager.focus(cfg.windowId);
    sharedContextManager.updateContext({
      activeApplicationId: appId,
      focusedWindowId: cfg.windowId,
    });
    eventBus.emit(FOUNDRY_EVENTS.APP_OPENED, { appId, windowId: cfg.windowId }, "foundry-host");
    this.notify();
    return { ok: true, windowId: cfg.windowId };
  }

  closeApp(appId: string): { ok: boolean; error?: string } {
    if (!isCanonicalFloatingAppId(appId)) {
      return { ok: false, error: `App "${appId}" is not hosted in FloatingAppsHost` };
    }
    const cfg = CANONICAL_APP_WINDOW_CONFIGS[appId];
    windowManager.close(cfg.windowId);
    eventBus.emit(FOUNDRY_EVENTS.APP_CLOSED, { appId, windowId: cfg.windowId }, "foundry-host");
    this.notify();
    return { ok: true };
  }

  focusApp(appId: string): { ok: boolean; error?: string } {
    if (!isCanonicalFloatingAppId(appId)) {
      return { ok: false, error: `App "${appId}" is not hosted in FloatingAppsHost` };
    }
    const cfg = CANONICAL_APP_WINDOW_CONFIGS[appId];
    const w = windowManager.getWindow(cfg.windowId);
    if (!w || !w.visible) {
      return this.openApp(appId);
    }
    windowManager.restore(cfg.windowId);
    windowManager.focus(cfg.windowId);
    this.notify();
    return { ok: true };
  }

  getRuntimeStatus(appId: string): "running" | "hidden" | "installed" {
    if (!isCanonicalFloatingAppId(appId)) return "installed";
    const cfg = CANONICAL_APP_WINDOW_CONFIGS[appId];
    const w = windowManager.getWindow(cfg.windowId);
    if (!w) return "installed";
    if (!w.visible) return "installed";
    return w.state === "minimized" ? "hidden" : "running";
  }

  sendSurveySummary(summary: Record<string, unknown>): { ok: boolean; windowId?: string; error?: string } {
    return this.openApp("choice-board", { surveySummary: summary });
  }
}

export const canonicalAppsCoordinator = new CanonicalAppsCoordinatorService();
