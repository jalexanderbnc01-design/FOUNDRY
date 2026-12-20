/**
 * Optional bridge to the Slate Intelligence Toolkit's shared server capabilities.
 *
 * The Toolkit runs as routes on the Slate host under /api/slate-ai-intelligence-toolkit. Two of
 * those routes are used here, and both are the same ones the Toolkit's own modules call:
 *
 *  - POST /evaluate        Evaluation Workbench (Promptfoo-compatible assertions run against
 *                          model answers). Loopback-only; FOUNDRY calls it from the same host.
 *  - POST /research/search Research and Context (Notion + Memory sources), and
 *    POST /research/inspect and GET /research/status.
 *
 * The Toolkit is optional. Every function here returns a typed "unavailable" result instead of
 * throwing into the caller, so the native FOUNDRY study workspaces keep working without it.
 */

export const TOOLKIT_BASE_URL =
  process.env.FOUNDRY_TOOLKIT_BASE_URL || "http://127.0.0.1:3002/api/slate-ai-intelligence-toolkit";

const STATUS_TIMEOUT_MS = 4000;

export interface ToolkitAssertion {
  type: "icontains" | "not-icontains" | "contains" | "equals" | "iequals" | "regex";
  value: string;
}

export interface ToolkitEvalCase {
  id: string;
  input: string;
  assertions: ToolkitAssertion[];
}

export interface ToolkitEvalResult {
  id: string;
  passed: boolean | null;
  blocked: boolean;
  response: string | null;
  error: string | null;
  score: number | null;
  model: string | null;
}

export type ToolkitStatus =
  | { available: true; sourcesConnected: string[] }
  | { available: false; reason: string };

export class ToolkitUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolkitUnavailableError";
  }
}

async function toolkitJson(path: string, init: RequestInit | undefined, timeoutMs: number): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${TOOLKIT_BASE_URL}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...(init?.headers || {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err: any) {
    throw new ToolkitUnavailableError(`Intelligence Toolkit did not respond (${err?.name || "network error"}).`);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.ok === false) {
    throw new ToolkitUnavailableError(
      body?.error || body?.reason || `Intelligence Toolkit returned HTTP ${res.status}.`,
    );
  }
  return body;
}

/** Checks whether the Toolkit's research adapter is reachable. Never throws. */
export async function toolkitStatus(): Promise<ToolkitStatus> {
  try {
    const body = await toolkitJson("/research/status", undefined, STATUS_TIMEOUT_MS);
    const allowed: string[] = Array.isArray(body.allowedSources) ? body.allowedSources : [];
    return { available: true, sourcesConnected: allowed };
  } catch (err: any) {
    return { available: false, reason: err?.message || "Intelligence Toolkit unavailable." };
  }
}

/**
 * Runs assertion-based evaluation through the Toolkit's Evaluation Workbench route.
 * Results come back one per test case, in request order, and carry `blocked` when the model
 * could not answer. Callers must account for every id they sent.
 */
export async function toolkitEvaluate(
  testCases: ToolkitEvalCase[],
  promptTemplate: string,
): Promise<ToolkitEvalResult[]> {
  const body = await toolkitJson(
    "/evaluate",
    {
      method: "POST",
      body: JSON.stringify({
        testCases,
        promptTemplate: promptTemplate.slice(0, 4000),
        sessionId: "foundry-study-workspace",
      }),
    },
    Math.max(60000, testCases.length * 60000),
  );
  const results: any[] = Array.isArray(body.results) ? body.results : [];
  return results.map((r) => ({
    id: String(r.id ?? ""),
    passed: typeof r.passed === "boolean" ? r.passed : null,
    blocked: Boolean(r.blocked),
    response: typeof r.response === "string" ? r.response : null,
    error: r.error ? String(r.error) : null,
    score: typeof r.score === "number" ? r.score : null,
    model: r.model ? String(r.model) : null,
  }));
}

/** Searches the Toolkit's research sources (Notion and Memory) for a question. */
export async function toolkitResearch(question: string): Promise<{ sources: Array<{ sourceId: string; origin: string; title: string; snippet: string; url: string | null }>; status: string }> {
  const body = await toolkitJson(
    "/research/search",
    {
      method: "POST",
      body: JSON.stringify({ question, depth: "standard", allowedSources: ["NOTION", "MEMORY"] }),
    },
    30000,
  );
  const project = body.project || {};
  const sources = Array.isArray(project.sources) ? project.sources : [];
  return {
    status: String(project.status || "UNKNOWN"),
    sources: sources.map((s: any) => ({
      sourceId: String(s.sourceId || ""),
      origin: String(s.origin || ""),
      title: String(s.title || "Untitled"),
      snippet: String(s.snippet || "").slice(0, 400),
      url: s.url ? String(s.url) : null,
    })),
  };
}

export type ExplanationKind = "explanation" | "study-guide" | "flashcards";

export interface ExplanationSource {
  id: string;
  title: string;
  text: string;
}

export interface ExplanationRequest {
  kind: ExplanationKind;
  topic?: string;
  sources?: ExplanationSource[];
  depth?: "overview" | "standard" | "detailed";
  difficulty?: "introductory" | "undergraduate" | "advanced";
  mode?: "technical" | "simplified";
  audience?: string;
  count?: number;
  existingFronts?: string[];
  requester?: string;
  executionId?: string;
}

export interface ExplanationStudyGuideOutput {
  title: string;
  overview: string;
  sections: Array<{
    heading: string;
    keyConcepts: string[];
    explanation: string;
    practiceQuestions: Array<{ question: string; answer: string }>;
  }>;
  keyTerms: Array<{ term: string; definition: string }>;
  format: "json";
}

export interface ExplanationFlashcardsOutput {
  deckTitle: string;
  cards: Array<{ front: string; back: string; hint?: string }>;
  requested: number;
  shortfall: number;
  surplusDropped: number;
  duplicatesDropped: number;
  modelRequests: number;
  format: "json";
}

export interface ExplanationOutput {
  title: string;
  script: string;
  keyPoints: string[];
  citations: Array<{ sourceId: string; use: string }>;
  format: "json" | "text";
}

export interface ExplanationResult<T> {
  executionId: string;
  kind: ExplanationKind;
  output: T;
  provenance: {
    generator: string;
    model: string | null;
    generatedAt: string;
    labelling: string;
    [key: string]: unknown;
  };
}

/**
 * Runs the Toolkit's shared explanation generation capability (the same one the standalone
 * Explanation Studio calls). Throws ToolkitUnavailableError when the Toolkit cannot run it; callers
 * fall back to FOUNDRY's native generation in that case.
 */
export async function toolkitExplain<T = unknown>(request: ExplanationRequest): Promise<ExplanationResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${TOOLKIT_BASE_URL}/explanation/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...request, requester: request.requester || "foundry" }),
      signal: AbortSignal.timeout(260000),
    });
  } catch (err: any) {
    throw new ToolkitUnavailableError(`Intelligence Toolkit did not respond (${err?.name || "network error"}).`);
  }
  const body: any = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) {
    if (res.status === 404 || res.status >= 500 || res.status === 403) {
      throw new ToolkitUnavailableError(body?.error || `Intelligence Toolkit explanation returned HTTP ${res.status}.`);
    }
    // 400/409/499 are request-level outcomes, not Toolkit outages.
    const err: any = new Error(body?.error || `Explanation request rejected (HTTP ${res.status}).`);
    err.status = res.status;
    err.code = body?.code || "EXPLANATION_REJECTED";
    throw err;
  }
  return body as ExplanationResult<T>;
}
