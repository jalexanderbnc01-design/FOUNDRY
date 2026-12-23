import { describe, expect, it, vi } from "vitest";
import { confirmMountedNotebookOutput } from "./renderingConfirmationAdapter";

describe("Notebook rendering confirmation adapter", () => {
  it("does not confirm an unmounted or placeholder surface", async () => {
    const root = document.createElement("div");
    await expect(confirmMountedNotebookOutput("d-1", { root, outputReference: "out", outputHash: "a".repeat(64), packageId: "p", packageRevision: 1, context: { courseId: "c", moduleId: "m", chapterId: "h", lessonId: "l" } })).rejects.toThrow("NOT_MOUNTED");
    document.body.appendChild(root); root.dataset["renderedOutput"] = "true"; const placeholder = document.createElement("div"); placeholder.dataset["renderPlaceholder"] = "true"; root.appendChild(placeholder);
    await expect(confirmMountedNotebookOutput("d-1", { root, outputReference: "out", outputHash: "a".repeat(64), packageId: "p", packageRevision: 1, context: { courseId: "c", moduleId: "m", chapterId: "h", lessonId: "l" } })).rejects.toThrow("BLOCKED");
  });
  it("submits only after the mounted output contract passes", async () => {
    const root = document.createElement("div"); root.dataset["renderedOutput"] = "true"; document.body.appendChild(root); const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ confirmation: { renderingResult: "rendered" } }), { status: 201 })); vi.stubGlobal("fetch", fetchMock);
    await confirmMountedNotebookOutput("d-2", { root, outputReference: "out", outputHash: "b".repeat(64), packageId: "p", packageRevision: 1, context: { courseId: "c", moduleId: "m", chapterId: "h", lessonId: "l" } });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("render-confirmation/notebook"), expect.objectContaining({ method: "POST" })); vi.unstubAllGlobals(); root.remove();
  });
});
