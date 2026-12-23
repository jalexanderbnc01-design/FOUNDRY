/**
 * Foundry Stage 6 — Task Execution Engine (Phase 48)
 * Central persistent task manager, queue, and execution controls.
 */

export type TaskState = "pending" | "active" | "paused" | "completed" | "failed" | "cancelled";

export interface TaskRecord {
  taskId: string;
  userId: string;
  workspaceId?: string | null;
  assignedAgent: string;
  objective: string;
  associatedWorkflowId?: string;
  inputData: Record<string, any>;
  priority: "low" | "normal" | "high" | "urgent";
  progress: number; // 0-100
  state: TaskState;
  createdAt: number;
  updatedAt: number;
  error?: string;
  artifactsCreated: string[];
}

class TaskManagerService {
  private tasks: Map<string, TaskRecord> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerSampleTasks();
  }

  private registerSampleTasks() {
    const sample: TaskRecord = {
      taskId: "task-001",
      userId: "user-default",
      assignedAgent: "research-agent",
      objective: "Gather recent course references for final exam",
      inputData: { topic: "Operating Systems" },
      priority: "normal",
      progress: 100,
      state: "completed",
      createdAt: Date.now() - 3600000,
      updatedAt: Date.now() - 1800000,
      artifactsCreated: ["doc-exam-notes.md"]
    };
    this.tasks.set(sample.taskId, sample);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listTasks(): TaskRecord[] {
    return Array.from(this.tasks.values());
  }

  public createTask(data: Omit<TaskRecord, "taskId" | "createdAt" | "updatedAt" | "progress" | "state" | "artifactsCreated">): TaskRecord {
    const taskId = `task-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const record: TaskRecord = {
      ...data,
      taskId,
      progress: 0,
      state: "pending",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      artifactsCreated: []
    };

    this.tasks.set(taskId, record);
    this.notify();
    this.startTaskSimulation(taskId);
    return record;
  }

  private startTaskSimulation(taskId: string) {
    const task = this.tasks.get(taskId);
    if (!task) return;

    task.state = "active";
    this.notify();

    let prog = 10;
    const interval = setInterval(() => {
      if (task.state !== "active") {
        clearInterval(interval);
        return;
      }
      prog += 25;
      if (prog >= 100) {
        prog = 100;
        task.state = "completed";
        task.progress = 100;
        task.updatedAt = Date.now();
        task.artifactsCreated.push(`artifact-${Date.now()}.json`);
        clearInterval(interval);
      } else {
        task.progress = prog;
        task.updatedAt = Date.now();
      }
      this.notify();
    }, 1000);
  }

  public pauseTask(taskId: string): boolean {
    const t = this.tasks.get(taskId);
    if (t && t.state === "active") {
      t.state = "paused";
      t.updatedAt = Date.now();
      this.notify();
      return true;
    }
    return false;
  }

  public resumeTask(taskId: string): boolean {
    const t = this.tasks.get(taskId);
    if (t && t.state === "paused") {
      t.state = "active";
      t.updatedAt = Date.now();
      this.notify();
      this.startTaskSimulation(taskId);
      return true;
    }
    return false;
  }

  public cancelTask(taskId: string): boolean {
    const t = this.tasks.get(taskId);
    if (t && (t.state === "active" || t.state === "paused" || t.state === "pending")) {
      t.state = "cancelled";
      t.updatedAt = Date.now();
      this.notify();
      return true;
    }
    return false;
  }
}

export const taskManager = new TaskManagerService();
