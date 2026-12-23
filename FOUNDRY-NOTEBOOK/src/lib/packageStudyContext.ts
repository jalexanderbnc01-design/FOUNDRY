/**
 * Phase 5 — Notebook package study context.
 *
 * Captures the package/lesson scope of the most recent accepted Class→Notebook
 * delegation so meaningful Notebook actions (e.g. checking a study to-do on an
 * associated page) can be reported as objective-linked learning evidence.
 *
 * This is context only — it carries identifiers, never page content, prompts,
 * or student text. Session-scoped (memory + sessionStorage for reloads).
 */
export interface PackageStudyContext {
  packageId: string;
  packageRevision: number;
  /** Package course id (the `courseId` used inside the package document). */
  courseId?: string;
  moduleId?: string;
  chapterId?: string;
  lessonId?: string;
  receivedAt: string;
}

const STORAGE_KEY = "foundry-notebook:package-study-context";

let current: PackageStudyContext | null = null;
try {
  const raw = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(STORAGE_KEY) : null;
  if (raw) current = JSON.parse(raw) as PackageStudyContext;
} catch { /* ignore */ }

export function setPackageStudyContext(ctx: PackageStudyContext | null): void {
  current = ctx;
  try {
    if (ctx) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* storage unavailable — context stays in memory */ }
}

export function getPackageStudyContext(): PackageStudyContext | null {
  return current;
}
