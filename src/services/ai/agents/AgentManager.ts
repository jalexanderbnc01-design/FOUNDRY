/**
 * Foundry Stage 6 — Agent Manager (Phase 47)
 * Controlled agent architecture, agent registry, profiles, and delegated tasks.
 */

export interface AgentProfile {
  id: string;
  name: string;
  role: string;
  provider: string;
  model: string | null;
  systemInstructions: string;
  allowedTools: string[];
  knowledgeScopes: string[];
  memoryScopes: string[];
  executionMode: "conversation" | "research" | "review" | "planning" | "supervised" | "automated";
  maximumIterations: number;
  enabled: boolean;
}

class AgentManagerService {
  private agents: Map<string, AgentProfile> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerDefaultAgents();
  }

  private registerDefaultAgents() {
    const defaultAgents: AgentProfile[] = [
      {
        id: "foundry-orchestrator",
        name: "Foundry Orchestrator",
        role: "Coordinate system-level objectives and delegate tasks",
        provider: "ollama",
        model: null,
        systemInstructions: "You are the central Foundry Orchestrator. Coordinate objectives and delegate safely.",
        allowedTools: ["*"],
        knowledgeScopes: ["all"],
        memoryScopes: ["all"],
        executionMode: "supervised",
        maximumIterations: 8,
        enabled: true
      },
      {
        id: "research-agent",
        name: "Research Agent",
        role: "Retrieve and analyze information",
        provider: "ollama",
        model: null,
        systemInstructions: "You are the Research Agent. Retrieve accurate sources and analyze data.",
        allowedTools: ["knowledge.search", "rag.query"],
        knowledgeScopes: ["courses", "documents"],
        memoryScopes: ["research"],
        executionMode: "research",
        maximumIterations: 5,
        enabled: true
      },
      {
        id: "academic-agent",
        name: "Academic Agent",
        role: "Courses, assignments, and study planning",
        provider: "ollama",
        model: null,
        systemInstructions: "You are the Academic Agent. Help manage courses, homework, and study schedules.",
        allowedTools: ["education.*"],
        knowledgeScopes: ["courses"],
        memoryScopes: ["academic"],
        executionMode: "supervised",
        maximumIterations: 5,
        enabled: true
      },
      {
        id: "design-agent",
        name: "Design Agent",
        role: "Creative and product design workspaces",
        provider: "ollama",
        model: null,
        systemInstructions: "You are the Design Agent. Assist with product design, specs, and layout organization.",
        allowedTools: ["canvas.*"],
        knowledgeScopes: ["design"],
        memoryScopes: ["design"],
        executionMode: "conversation",
        maximumIterations: 5,
        enabled: true
      },
      {
        id: "system-agent",
        name: "System Agent",
        role: "Read-only system diagnostics",
        provider: "ollama",
        model: null,
        systemInstructions: "You are the System Agent. Read diagnostics and propose corrective maintenance.",
        allowedTools: ["diagnostics.*"],
        knowledgeScopes: [],
        memoryScopes: [],
        executionMode: "supervised",
        maximumIterations: 3,
        enabled: true
      }
    ];

    defaultAgents.forEach((agent) => this.agents.set(agent.id, agent));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listAgents(): AgentProfile[] {
    return Array.from(this.agents.values());
  }

  public getAgent(id: string): AgentProfile | undefined {
    return this.agents.get(id);
  }

  public saveAgent(profile: AgentProfile): void {
    this.agents.set(profile.id, profile);
    this.notify();
  }

  public toggleAgent(id: string, enabled: boolean): void {
    const agent = this.agents.get(id);
    if (agent) {
      agent.enabled = enabled;
      this.notify();
    }
  }

  public async delegateTask(agentId: string, objective: string): Promise<{ success: boolean; result: string }> {
    const agent = this.agents.get(agentId);
    if (!agent || !agent.enabled) {
      throw new Error(`Agent ${agentId} is not available or disabled`);
    }

    // Simulate delegated execution
    await new Promise((r) => setTimeout(r, 800));
    return {
      success: true,
      result: `Agent [${agent.name}] successfully completed objective: "${objective}"`
    };
  }
}

export const agentManager = new AgentManagerService();
