import { validateRenderingConfirmation, type DelegationContext, type RenderingConfirmation } from "./delegationContract";

export type MountedOutput = { root: HTMLElement; outputReference: string; outputHash: string; packageId: string; packageRevision: number; context: DelegationContext; renderSurface?: "notebook-workspace" | "lesson-component" };

/** Trusted Notebook adapter boundary: it confirms only after a real mounted root exists. */
async function confirmMountedOutput(delegationId: string, mounted: MountedOutput, renderer: "notebook" | "class"): Promise<RenderingConfirmation> {
  if (!mounted.root.isConnected || mounted.root.dataset["renderedOutput"] !== "true") throw new Error("RENDERING_SURFACE_NOT_MOUNTED");
  if (mounted.root.querySelector("[data-render-placeholder='true'], [data-render-error='true']")) throw new Error("RENDERING_OUTPUT_BLOCKED");
  const body = { confirmationId: `client-${delegationId}`, schemaVersion: "2.0.0" as const, delegationId, outputReference: mounted.outputReference, outputHash: mounted.outputHash, packageId: mounted.packageId, packageRevision: mounted.packageRevision, context: mounted.context, rendererIdentity: renderer === "notebook" ? "foundry-notebook" : "foundry-class", renderSurface: mounted.renderSurface || "notebook-workspace", renderedAt: new Date().toISOString(), renderingResult: "rendered" as const };
  const errors = validateRenderingConfirmation(body); if (errors.length) throw new Error(errors.join(","));
  const response = await fetch(`/slate-api/api/education/academic/delegations/${encodeURIComponent(delegationId)}/render-confirmation/${renderer}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})); if (!response.ok || !data.confirmation) throw new Error(data.error || data.code || "RENDERING_CONFIRMATION_FAILED"); return data.confirmation as RenderingConfirmation;
}

export function confirmMountedNotebookOutput(delegationId: string, mounted: MountedOutput): Promise<RenderingConfirmation> { return confirmMountedOutput(delegationId, mounted, "notebook"); }
export function confirmMountedClassOutput(delegationId: string, mounted: MountedOutput): Promise<RenderingConfirmation> { return confirmMountedOutput(delegationId, { ...mounted, renderSurface: mounted.renderSurface || "lesson-component" }, "class"); }
