import crypto from "node:crypto";

export const ARTIFACT_TYPES = ["survey_builder", "udl_lesson_planner", "essay_to_slides", "digital_flashcards", "finals_study_guide", "choice_board", "countdown", "teaching_deck", "practice_activity", "resource_collection"] as const;
export const ARTIFACT_VISIBILITIES = ["student_private", "course_shared", "institution_shared"] as const;
export type ArtifactType = typeof ARTIFACT_TYPES[number];
export type ArtifactVisibility = typeof ARTIFACT_VISIBILITIES[number];
export type ArtifactActor = { actorId: string; institutionId: string; role: "student" | "teacher" | "institution_admin"; studentId?: string; courseIds?: string[] };
export type RevisionBinding = { artifactId: string; expectedRevision: number; expectedHash: string };

const SAFE = /^[A-Za-z0-9_.:-]{1,160}$/;
const DANGEROUS = new Set(["__proto__", "prototype", "constructor"]);
export function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`;
}
export function hashContent(value: unknown): string { return crypto.createHash("sha256").update(stable(value), "utf8").digest("hex"); }
export function validateContent(value: unknown): void {
  const walk = (node: unknown): void => {
    if (typeof node === "string" && node.length > 200000) throw new Error("ARTIFACT_STRING_TOO_LARGE");
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (DANGEROUS.has(key)) throw new Error("ARTIFACT_UNSAFE_KEY");
      walk(child);
    }
  };
  walk(value);
  if (Buffer.byteLength(stable(value), "utf8") > 2 * 1024 * 1024) throw new Error("ARTIFACT_TOO_LARGE");
}
export function assertBinding(binding: RevisionBinding): void {
  if (!binding || !SAFE.test(binding.artifactId) || !Number.isInteger(binding.expectedRevision) || binding.expectedRevision < 1 || !/^[a-f0-9]{64}$/.test(binding.expectedHash)) throw new Error("ARTIFACT_REVISION_BINDING_INVALID");
}
