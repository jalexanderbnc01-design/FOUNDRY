/**
 * Foundry Stage 6 — Automation Manager (Phase 49 & 50)
 * Scheduled workflows, triggers, event intelligence, and permissions.
 */

export interface AutomationManifest {
  id: string;
  name: string;
  description: string;
  workflowId: string;
  trigger: {
    type: "manual" | "scheduled" | "event" | "deadline";
    cron?: string;
    eventTopic?: string;
  };
  enabled: boolean;
  lastExecution?: number;
  nextScheduled?: number;
  failurePolicy: "pause" | "notify";
}

class AutomationManagerService {
  private automations: Map<string, AutomationManifest> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerDefaultAutomations();
  }

  private registerDefaultAutomations() {
    const defaults: AutomationManifest[] = [
      {
        id: "auto-daily-review",
        name: "Daily Academic Review",
        description: "Summarize upcoming assignments and quizzes every morning",
        workflowId: "final-exam-prep",
        trigger: { type: "scheduled", cron: "0 8 * * *" },
        enabled: false,
        failurePolicy: "notify"
      },
      {
        id: "auto-kb-process",
        name: "Knowledge Base Processing",
        description: "Extract and index newly imported documents automatically",
        workflowId: "essay-to-presentation",
        trigger: { type: "event", eventTopic: "document.imported" },
        enabled: true,
        failurePolicy: "pause"
      }
    ];

    defaults.forEach((a) => this.automations.set(a.id, a));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listAutomations(): AutomationManifest[] {
    return Array.from(this.automations.values());
  }

  public toggleAutomation(id: string, enabled: boolean): void {
    const auto = this.automations.get(id);
    if (auto) {
      auto.enabled = enabled;
      this.notify();
    }
  }

  public createAutomation(manifest: AutomationManifest): void {
    this.automations.set(manifest.id, manifest);
    this.notify();
  }
}

export const automationManager = new AutomationManagerService();
