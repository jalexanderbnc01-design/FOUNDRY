/**
 * Foundry Stage 6 — Studio Management (Phase 56)
 * Configurable studio environments (Education, Design, Engineering, Research, Business, Custom).
 */

export interface StudioConfig {
  id: string;
  name: string;
  description: string;
  applications: string[];
  agents: string[];
  workflows: string[];
  theme: string;
  enabled: boolean;
}

class StudioManagerService {
  private studios: Map<string, StudioConfig> = new Map();
  private currentStudioId: string = "education-studio";
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerStudios();
  }

  private registerStudios() {
    const list: StudioConfig[] = [
      {
        id: "education-studio",
        name: "Education Studio",
        description: "Learning, flashcards, study guides, and academic course management",
        applications: ["flashcards", "study-guide", "quiz", "countdown", "planner"],
        agents: ["academic-agent", "research-agent"],
        workflows: ["final-exam-prep"],
        theme: "foundry-default",
        enabled: true
      },
      {
        id: "design-studio",
        name: "Design Studio",
        description: "Product design, wireframing, mood boards, and creative specifications",
        applications: ["whiteboard", "html-card", "image-viewer"],
        agents: ["design-agent", "research-agent"],
        workflows: ["essay-to-presentation"],
        theme: "foundry-design",
        enabled: true
      },
      {
        id: "engineering-studio",
        name: "Engineering Studio",
        description: "System architecture, technical requirements, and diagrams",
        applications: ["whiteboard", "code-editor"],
        agents: ["system-agent", "research-agent"],
        workflows: [],
        theme: "foundry-engineering",
        enabled: true
      },
      {
        id: "research-studio",
        name: "Research Studio",
        description: "Source analysis, literature reviews, and evidence mapping",
        applications: ["knowledge-base", "document-viewer"],
        agents: ["research-agent"],
        workflows: [],
        theme: "foundry-research",
        enabled: true
      }
    ];

    list.forEach((s) => this.studios.set(s.id, s));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listStudios(): StudioConfig[] {
    return Array.from(this.studios.values());
  }

  public getCurrentStudio(): StudioConfig {
    return this.studios.get(this.currentStudioId) || this.studios.get("education-studio")!;
  }

  public setCurrentStudio(id: string): void {
    if (this.studios.has(id)) {
      this.currentStudioId = id;
      this.notify();
    }
  }

  public saveStudio(config: StudioConfig): void {
    this.studios.set(config.id, config);
    this.notify();
  }
}

export const studioManager = new StudioManagerService();
