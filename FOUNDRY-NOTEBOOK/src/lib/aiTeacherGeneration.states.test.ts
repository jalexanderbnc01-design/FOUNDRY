import { describe, expect, it } from "vitest";
import { describeGeneration, type TeacherGenerationView } from "./aiTeacherGeneration";

// Deterministic state matrix for Slate AI Teacher generation (Phase 8A Group 3).
// No provider is called: every view is a fixture, so no model runs and no record changes.
const view = (over: Partial<TeacherGenerationView> & Record<string, unknown>): TeacherGenerationView =>
  ({
    requestId: "fixture-req",
    state: "draft_ready",
    requestedOutput: "lesson",
    provider: { mode: "deterministic", model: null, fallbackFrom: null, label: "Deterministic (no AI)" },
    ...over,
  }) as unknown as TeacherGenerationView;

const ollama = { mode: "ollama", model: null, fallbackFrom: null, label: "Local Ollama model on this computer" };

describe("generation state matrix (fixtures, no provider call)", () => {
  it("generating: label, can cancel, cannot approve or regenerate", () => {
    const d = describeGeneration(view({ state: "generating" }));
    expect(d.stateLabel).toBe("Generating…");
    expect(d.actions).toMatchObject({ canApprove: false, canCancel: true, canRegenerate: false });
  });

  it("draft ready: can approve, cancel and regenerate; no reason text", () => {
    const d = describeGeneration(view({ state: "draft_ready" }));
    expect(d.stateLabel).toBe("Draft ready for review");
    expect(d.reason).toBeNull();
    expect(d.actions).toMatchObject({ canApprove: true, canCancel: true, canRegenerate: true });
  });

  it("review required uses the same reviewable label and actions as draft ready", () => {
    const d = describeGeneration(view({ state: "review_required" }));
    expect(d.stateLabel).toBe("Draft ready for review");
    expect(d.actions.canApprove).toBe(true);
  });

  it("approved (not published): label says it is not published", () => {
    const d = describeGeneration(view({ state: "approved" }));
    expect(d.stateLabel).toBe("Approved (not published)");
    expect(d.actions.canApprove).toBe(false);
  });

  it("stale by state: explains sources or package changed and blocks approval", () => {
    const d = describeGeneration(view({ state: "stale" }));
    expect(d.stateLabel).toBe("Stale — sources or package changed");
    expect(d.reason).toMatch(/Regenerate it from current sources before approving/);
    expect(d.actions).toMatchObject({ canApprove: false, canRegenerate: true });
  });

  it("stale by flag on a ready draft: treated as stale, not reviewable", () => {
    const d = describeGeneration(view({ state: "draft_ready", stale: { isStale: true, reasons: ["package_revision_changed"] } }));
    expect(d.stateLabel).toBe("Stale — sources or package changed");
    expect(d.actions.canApprove).toBe(false);
  });

  it("failed with a model error code: shows the reason and offers the fallback choice on Ollama", () => {
    const d = describeGeneration(view({ state: "failed", provider: ollama, validation: { code: "PROVIDER_TIMEOUT" } }));
    expect(d.stateLabel).toBe("Failed — no draft was kept");
    expect(d.reason).toBe("The local model did not answer in time.");
    expect(d.actions.fallbackNeedsChoice).toBe(true);
  });

  it("failed with an unknown code: generic reason, not a fabricated one", () => {
    const d = describeGeneration(view({ state: "failed", validation: { code: "SOMETHING_NEW" } }));
    expect(d.reason).toBe("Generation did not produce a valid draft.");
  });

  it("provider unavailable (Ollama not reachable): label and reason, fallback choice shown", () => {
    const d = describeGeneration(view({ state: "provider_unavailable", provider: ollama, validation: { code: "OLLAMA_UNREACHABLE" } }));
    expect(d.stateLabel).toBe("Provider unavailable — no draft was made");
    expect(d.reason).toBe("The local Ollama service is not reachable.");
    expect(d.actions.fallbackNeedsChoice).toBe(true);
  });

  it("provider unavailable on the deterministic path: no Ollama fallback choice", () => {
    const d = describeGeneration(view({ state: "provider_unavailable" }));
    expect(d.actions.fallbackNeedsChoice).toBe(false);
  });

  it("cancelled: states nothing was kept, cannot cancel again, can regenerate", () => {
    const d = describeGeneration(view({ state: "cancelled" }));
    expect(d.stateLabel).toBe("Cancelled");
    expect(d.reason).toBe("Generation was cancelled. Nothing was kept.");
    expect(d.actions).toMatchObject({ canCancel: false, canRegenerate: true, canApprove: false });
  });

  it("rejected: label shown, not approvable", () => {
    const d = describeGeneration(view({ state: "rejected", validation: { code: "UNSAFE_MARKUP" } }));
    expect(d.stateLabel).toBe("Rejected");
    expect(d.reason).toBe("The model's output contained markup, so it was rejected.");
    expect(d.actions.canApprove).toBe(false);
  });

  it("every state keeps the same disclosure, so the student always sees that AI may be involved", () => {
    const states = ["generating", "draft_ready", "approved", "stale", "failed", "provider_unavailable", "cancelled", "rejected"];
    const texts = states.map((s) => describeGeneration(view({ state: s })).disclosure);
    expect(new Set(texts).size).toBe(1);
    expect(texts[0]).toBeTruthy();
  });
});
