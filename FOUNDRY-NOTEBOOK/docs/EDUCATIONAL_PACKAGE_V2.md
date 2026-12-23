# Educational Package Contract v2

Status: Phase 1 contract — CLI validation only. No import, approval, export, or persistence is implemented.

## Scope

`foundry-code package validate <package-file>` is the single authoritative validation entry point. It runs file safety checks, JSON parsing guards, structural validation, version/revision checks, unknown-key rejection, unique-ID checks, the full Course → Module → Chapter → Lesson → Objective → Component → Resource hierarchy, cross-reference resolution, prerequisite-graph validation, engine/capability reporting, size/count limits, URL/path policy, and prototype-pollution protection — in one pass.

## Version routing

| `schemaVersion` | Pipeline | Contract label |
|---|---|---|
| `"2.0.0"` | `validatePackageDocument` v2 structural + cross-reference validation | `v2` |
| `"1.0.0"` | Legacy `validateEducationalPackage` (lessonContract.ts) | `v1-legacy` |
| anything else / missing | Rejected with `PKG_SCHEMA_VERSION_UNSUPPORTED` | `unknown` |

v1 is **not** silently interpreted as v2. The v1 validator remains isolated in `lessonContract.ts`; v2 rules are not weakened to accommodate it. `package test` retains its legacy component-resolution behavior for backward compatibility.

## Hierarchy

```
Course → Module → Chapter → Lesson ⇢ Objective
                              ⇢ Component
                              ⇢ Resource
```

- `courses[].modules[].chapters[].lessonIds` declares placement.
- Each lesson carries `courseId`, `moduleId`, `chapterId` which must match the chapter that lists it (bidirectional consistency is enforced).
- `objectives[]` is a flat package-level list; lessons and components reference objectives by id.
- `components[]` and `resources[]` are flat package-level lists referenced by id from lessons (`componentRefs`, `resourceRefs`).

## Extension points

Future entity kinds live **only** under `extensions`, keyed by a reserved set:

`assessments`, `notebookPages`, `whiteboards`, `presentations`, `simulations`, `studySchedules`

Each entry requires `id` + `schemaVersion: "2.0.0"`; entries are shape-checked and counted against limits but not interpreted. Unknown extension keys are rejected (`PKG_UNKNOWN_EXTENSION`). Extension ids are referenceable from lessons via `assessmentRefs` / `notebookRefs`.

## Strictness rules

- Unknown keys are rejected at every level (`PKG_UNKNOWN_KEY`) — root, course, module, chapter, objective, lesson, component, resource, citation, article section, engineRequirements, resourceDependencies, presentation.
- IDs must match `^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$` — no markup, whitespace, or control characters.
- `packageId` must be a valid stable id; `revision` a positive integer.
- Every lesson/resource `packageId`/`packageRevision` must equal the containing package's (`PKG_PACKAGE_ID_MISMATCH`, `PKG_PACKAGE_REVISION_MISMATCH`).
- All references (`learningObjectives`, `prerequisiteLessonRefs`, `componentRefs`, `resourceRefs`, `notebookRefs`, `assessmentRefs`, component `courseRef`/`lessonRef`/`objectiveRefs`, resource `courseRefs`/`moduleRefs`/`lessonRefs`/`learningObjectiveRefs`/`relatedResourceRefs`, chapter `lessonIds`) must resolve (`PKG_REF_NOT_FOUND`, `PKG_REF_MISMATCH`).
- Prerequisites must exist, not be self-references, and form an acyclic graph (`PKG_PREREQUISITE_SELF`, `PKG_PREREQUISITE_MISSING`, `PKG_PREREQUISITE_CYCLE`).
- Each lesson must be placed in exactly one chapter: listing by multiple chapters → `PKG_LESSON_MULTI_PLACEMENT`; a lesson id repeated inside one chapter's `lessonIds` → `PKG_DUPLICATE_REF`.
- Module and chapter counts are enforced package-wide against `maxModules`/`maxChapters` (`PKG_LIMIT_EXCEEDED`), not only per-course/per-module.
- Every string value — including extension payloads, article content, and table data — must be free of NUL and prohibited control characters (`PKG_UNSAFE_STRING`); tab/LF/CR remain permitted.
- IDs are unique within their entity scope (`PKG_DUPLICATE_ID`).
- `__proto__`, `prototype`, `constructor` are rejected as data keys anywhere in the document (`PKG_DANGEROUS_KEY`).

## Entity schemas (v2)

Per-entity allowed keys are enforced by the validator (`*_KEYS` sets in `packageContractV2.ts`). Notable fields:

- **Lesson**: `id, schemaVersion, courseId, moduleId, chapterId, packageId, packageRevision, title, description, estimatedDurationMinutes, learningObjectives[], prerequisiteLessonRefs[], componentRefs[], resourceRefs[], notebookRefs[], assessmentRefs[], progression (independent|sequential|prerequisite), provenance, requiredEngineCapabilities[], availability, validationStatus, presentation?`
- **Course/Module/Chapter/Objective**: `id, schemaVersion, title, description?` plus `modules`/`chapters`/`lessonIds` per level.
- **Component**: the existing v1 `EducationalComponent` contract (`componentContract.ts`) — fields are allow-listed; content is validated through `validateComponent`/`resolveComponent`.
- **Resource**: the existing `EducationalResource` contract (`resourceContract.ts`) plus `packageId`/`packageRevision` linkage and content/URL policy checks.

## Validation report

`validatePackageDocument(input, options?) → PackageValidationReport`:

```ts
{
  ok: boolean;
  contract: 'v1-legacy' | 'v2' | 'unknown';
  schemaVersion: string | null;
  packageId?: string;
  revision?: number;
  issues: PackageIssue[];        // sorted deterministically by path, code, entityId
  counts: { courses, modules, chapters, lessons, objectives, components, resources, extensions };
  engines: { capability, available }[];
  limits: Record<string, number | boolean>;
}
```

`PackageIssue` carries `code`, `severity` (`error`|`warning`), `path`, `message`, and optional `entityId`, `expected`, `actual` (safe summary, never the full payload), `suggestion`.

## CLI

```
foundry-code package validate <file.json> [--json] [--allow-private-urls]
foundry-code package test    <file.json> [--json] [--allow-private-urls]
```

Accepted options for `package` subcommands: `--json` and `--allow-private-urls` only. Unknown flags, extra positional arguments, or a missing file argument are rejected with a deterministic `USAGE` error and exit code 2 — validation never runs.

Exit codes: `0` valid · `1` validation failed · `2` usage error, unreadable/unsafe file (missing, directory, malformed JSON, raw NUL bytes), or internal failure. A raw NUL-containing file is classified as an unsafe precondition (`PKG_FILE_UNSAFE`, exit 2); NUL/control characters that arrive *inside* a parsed JSON document are contract violations (`PKG_UNSAFE_STRING`, exit 1). Output is deterministic JSON (no timestamps); `--json` is accepted for symmetry with other commands.

`--allow-private-urls` is the explicit trusted-development opt-in for loopback/private/link-local resource URLs (see `docs/PACKAGE_VALIDATION_SECURITY.md`).

## Consumers / compatibility boundary

- **foundry-code CLI**: `package validate` → v2 pipeline (this phase). `lesson`, `resource`, `component`, `activity`, `evidence`, `performance`, `feedback` subcommands unchanged.
- **Lesson Workspace / Class / Notebook UI**: unchanged; they consume v1 lesson/resource contracts. v2 packages are **not yet consumable by UI** — import/rendering is deferred to Phase 3.
- **Delegation planning** (`buildDelegationPlan`): unchanged, v1-only.
- **foundry-server**: untouched; no shared files modified.
