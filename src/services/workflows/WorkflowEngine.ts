/**
 * Foundry Stage 6 — Workflow Engine (Phase 46 & 51)
 * Central workflow execution, validation, registry, and state management.
 */

export interface WorkflowStep {
  id: string;
  name: string;
  operationId: string;
  inputs: Record<string, any>;
  expectedOutputSchema?: Record<string, any>;
  dependencies?: string[];
  conditions?: Record<string, any>;
  permissions?: string[];
  timeoutMs?: number;
  retryLimit?: number;
  failurePolicy?: "pause" | "skip" | "fail";
  requiresApproval?: boolean;
}

export interface WorkflowManifest {
  id: string;
  name: string;
  description: string;
  version: number;
  workspaceId?: string | null;
  courseId?: string | null;
  trigger: {
    type: "manual" | "scheduled" | "event" | "deadline";
    config?: Record<string, any>;
  };
  inputs: Array<{ name: string; type: string; required: boolean; defaultValue?: any }>;
  steps: WorkflowStep[];
  permissions: string[];
  errorPolicy: "pause" | "fail";
  enabled: boolean;
}

export type WorkflowState =
  | "draft"
  | "validating"
  | "ready"
  | "queued"
  | "running"
  | "awaiting_approval"
  | "awaiting_input"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface WorkflowExecutionInstance {
  executionId: string;
  workflowId: string;
  state: WorkflowState;
  currentStepId?: string;
  stepResults: Record<string, { status: "success" | "failed" | "skipped"; output?: any; error?: string }>;
  startTime: number;
  endTime?: number;
  error?: string;
}

class WorkflowEngineService {
  private workflows: Map<string, WorkflowManifest> = new Map();
  private executions: Map<string, WorkflowExecutionInstance> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.registerDefaultWorkflows();
  }

  private registerDefaultWorkflows() {
    const defaultWorkflows: WorkflowManifest[] = [
      {
        id: "final-exam-prep",
        name: "Final Exam Preparation",
        description: "Prepare course materials, review schedule, and flashcards",
        version: 1,
        trigger: { type: "manual" },
        inputs: [{ name: "courseId", type: "string", required: true }],
        steps: [
          {
            id: "step-1",
            name: "Gather Course Documents",
            operationId: "knowledge.search",
            inputs: { query: "exam syllabus notes" },
            failurePolicy: "pause"
          },
          {
            id: "step-2",
            name: "Generate Study Guide",
            operationId: "ai.generate_study_guide",
            inputs: { topic: "Final Exam Review" },
            dependencies: ["step-1"],
            failurePolicy: "pause"
          },
          {
            id: "step-3",
            name: "Create Flashcards",
            operationId: "education.create_flashcards",
            inputs: { count: 20 },
            dependencies: ["step-2"],
            failurePolicy: "skip"
          }
        ],
        permissions: ["knowledge:read", "ai:execute", "education:write"],
        errorPolicy: "pause",
        enabled: true
      },
      {
        id: "essay-to-presentation",
        name: "Essay to Presentation",
        description: "Transform an essay document into a slide presentation outline",
        version: 1,
        trigger: { type: "manual" },
        inputs: [{ name: "documentId", type: "string", required: true }],
        steps: [
          {
            id: "step-1",
            name: "Read Document",
            operationId: "knowledge.get_document",
            inputs: {},
            failurePolicy: "fail"
          },
          {
            id: "step-2",
            name: "Generate Slide Outline",
            operationId: "ai.generate_presentation",
            inputs: { slidesCount: 8 },
            dependencies: ["step-1"],
            failurePolicy: "pause"
          }
        ],
        permissions: ["knowledge:read", "ai:execute"],
        errorPolicy: "pause",
        enabled: true
      }
    ];

    defaultWorkflows.forEach((wf) => this.workflows.set(wf.id, wf));
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public listWorkflows(): WorkflowManifest[] {
    return Array.from(this.workflows.values());
  }

  public getWorkflow(id: string): WorkflowManifest | undefined {
    return this.workflows.get(id);
  }

  public registerWorkflow(manifest: WorkflowManifest): { valid: boolean; errors: string[] } {
    const validation = this.validateWorkflow(manifest);
    if (!validation.valid) {
      return validation;
    }
    this.workflows.set(manifest.id, manifest);
    this.notify();
    return { valid: true, errors: [] };
  }

  public validateWorkflow(manifest: WorkflowManifest): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!manifest.id) errors.push("Workflow ID is required");
    if (!manifest.name) errors.push("Workflow name is required");
    if (!manifest.steps || manifest.steps.length === 0) errors.push("Workflow must contain at least one step");

    const stepIds = new Set(manifest.steps.map((s) => s.id));
    for (const step of manifest.steps) {
      if (step.dependencies) {
        for (const dep of step.dependencies) {
          if (!stepIds.has(dep)) {
            errors.push(`Step ${step.id} references non-existent dependency ${dep}`);
          }
          if (dep === step.id) {
            errors.push(`Step ${step.id} cannot depend on itself`);
          }
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  public async runWorkflow(workflowId: string, inputValues: Record<string, any> = {}): Promise<WorkflowExecutionInstance> {
    const workflow = this.workflows.get(workflowId);
    if (!workflow) {
      throw new Error(`Workflow ${workflowId} not found`);
    }

    const validation = this.validateWorkflow(workflow);
    if (!validation.valid) {
      throw new Error(`Cannot run invalid workflow: ${validation.errors.join(", ")}`);
    }

    const executionId = `exec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const instance: WorkflowExecutionInstance = {
      executionId,
      workflowId,
      state: "running",
      stepResults: {},
      startTime: Date.now()
    };

    this.executions.set(executionId, instance);
    this.notify();

    setTimeout(async () => {
      try {
        for (const step of workflow.steps) {
          instance.currentStepId = step.id;
          this.notify();

          if (step.dependencies) {
            for (const dep of step.dependencies) {
              const depRes = instance.stepResults[dep];
              if (!depRes || depRes.status !== "success") {
                if (step.failurePolicy === "skip") {
                  instance.stepResults[step.id] = { status: "skipped" };
                  break;
                } else {
                  throw new Error(`Dependency ${dep} failed or did not succeed for step ${step.id}`);
                }
              }
            }
          }

          if (instance.stepResults[step.id]?.status === "skipped") continue;

          await new Promise((r) => setTimeout(r, 600));
          instance.stepResults[step.id] = {
            status: "success",
            output: { result: `Successfully executed operation ${step.operationId}` }
          };
        }

        instance.state = "completed";
        instance.endTime = Date.now();
      } catch (err: any) {
        instance.state = "failed";
        instance.error = err.message;
        instance.endTime = Date.now();
      }
      this.notify();
    }, 100);

    return instance;
  }

  public getExecution(executionId: string): WorkflowExecutionInstance | undefined {
    return this.executions.get(executionId);
  }

  public listExecutions(): WorkflowExecutionInstance[] {
    return Array.from(this.executions.values());
  }

  public cancelExecution(executionId: string): boolean {
    const exec = this.executions.get(executionId);
    if (exec && (exec.state === "running" || exec.state === "paused")) {
      exec.state = "cancelled";
      exec.endTime = Date.now();
      this.notify();
      return true;
    }
    return false;
  }
}

export const workflowEngine = new WorkflowEngineService();
