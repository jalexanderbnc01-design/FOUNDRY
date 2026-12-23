/**
 * Educational Package Contract v2 — strict, versioned, deterministic validation.
 *
 * Hierarchy: Course → Module → Chapter → Lesson → Objective → Component → Resource.
 * Extension points (assessments, notebookPages, whiteboards, presentations,
 * simulations, studySchedules) live ONLY under `extensions` and are validated
 * for shape, not interpreted.
 *
 * v1 packages (`schemaVersion: '1.0.0'`) are routed to the legacy validator in
 * lessonContract.ts and are never silently interpreted as v2.
 */
import type { EducationalComponent } from './componentContract.ts';
import { validateComponent } from './componentContract.ts';
import { resolveComponent } from './componentResolver.ts';
import type { EducationalResource, ArticleSection } from './resourceContract.ts';
import { validateEducationalResource } from './resourceContract.ts';
import { validateEducationalPackage } from './lessonContract.ts';
import {
  checkLocalPath,
  checkPlainText,
  checkResourceUrl,
  checkSanitizedHtml,
  hasUnsafeControlChars,
  isDangerousKey,
  isValidPackageId,
  jsonDepth,
  resolveLimits,
  type PackageValidationOptions,
} from './packageSecurity.ts';

export const PACKAGE_V2_SCHEMA_VERSION = '2.0.0';
export const PACKAGE_V1_SCHEMA_VERSION = '1.0.0';
export const PACKAGE_CONTRACT_VERSIONS = [PACKAGE_V1_SCHEMA_VERSION, PACKAGE_V2_SCHEMA_VERSION] as const;

export const V2_EXTENSION_KEYS = [
  'assessments',
  'notebookPages',
  'whiteboards',
  'presentations',
  'simulations',
  'studySchedules',
] as const;
export type V2ExtensionKey = (typeof V2_EXTENSION_KEYS)[number];

// ─── Report contract ──────────────────────────────────────────────────────────

export type PackageIssueSeverity = 'error' | 'warning';

export interface PackageIssue {
  /** Stable machine-readable code, e.g. PKG_SCHEMA_VERSION. */
  code: string;
  severity: PackageIssueSeverity;
  /** JSON path inside the package document, e.g. lessons[2].componentRefs[0]. */
  path: string;
  message: string;
  entityId?: string | undefined;
  expected?: string | undefined;
  /** Safe summary of the invalid value — never the full payload. */
  actual?: string | undefined;
  suggestion?: string | undefined;
}

export interface PackageValidationReport {
  ok: boolean;
  /** Which contract pipeline produced this report. */
  contract: 'v1-legacy' | 'v2' | 'unknown';
  schemaVersion: string | null;
  packageId?: string | undefined;
  revision?: number | undefined;
  issues: PackageIssue[];
  counts: {
    courses: number;
    modules: number;
    chapters: number;
    lessons: number;
    objectives: number;
    components: number;
    resources: number;
    extensions: number;
  };
  engines: Array<{ capability: string; available: boolean }>;
  limits: Record<string, number | boolean>;
}

// ─── V2 entity types ──────────────────────────────────────────────────────────

export interface V2Provenance {
  source: 'fixture' | 'authored' | 'imported';
  createdBy: string;
  createdAt: string;
}

export interface V2Chapter {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  title: string;
  description?: string;
  lessonIds: string[];
}

export interface V2Module {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  title: string;
  description?: string;
  chapters: V2Chapter[];
}

export interface V2Course {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  title: string;
  description?: string;
  modules: V2Module[];
}

export interface V2Objective {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  title: string;
  description?: string;
}

export interface V2Lesson {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  courseId: string;
  moduleId: string;
  chapterId: string;
  packageId: string;
  packageRevision: number;
  title: string;
  description: string;
  estimatedDurationMinutes: number;
  learningObjectives: string[];
  prerequisiteLessonRefs: string[];
  componentRefs: string[];
  resourceRefs: string[];
  notebookRefs: string[];
  assessmentRefs: string[];
  progression: 'independent' | 'sequential' | 'prerequisite';
  provenance: V2Provenance;
  requiredEngineCapabilities: string[];
  availability: 'available' | 'unavailable' | 'preview';
  validationStatus: 'valid' | 'invalid' | 'unchecked';
  presentation?: { showTools?: boolean; componentVisibility?: Record<string, boolean> };
}

export interface V2ExtensionEntry {
  id: string;
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  [key: string]: unknown;
}

export interface EducationalPackageV2 {
  schemaVersion: typeof PACKAGE_V2_SCHEMA_VERSION;
  packageId: string;
  revision: number;
  title?: string;
  description?: string;
  courses: V2Course[];
  objectives: V2Objective[];
  lessons: V2Lesson[];
  components: EducationalComponent[];
  resources?: EducationalResource[];
  extensions?: Partial<Record<V2ExtensionKey, V2ExtensionEntry[]>>;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

const ROOT_KEYS = new Set([
  'schemaVersion', 'packageId', 'revision', 'title', 'description',
  'courses', 'objectives', 'lessons', 'components', 'resources', 'extensions',
]);
const COURSE_KEYS = new Set(['id', 'schemaVersion', 'title', 'description', 'modules']);
const MODULE_KEYS = new Set(['id', 'schemaVersion', 'title', 'description', 'chapters']);
const CHAPTER_KEYS = new Set(['id', 'schemaVersion', 'title', 'description', 'lessonIds']);
const OBJECTIVE_KEYS = new Set(['id', 'schemaVersion', 'title', 'description']);
const LESSON_KEYS = new Set([
  'id', 'schemaVersion', 'courseId', 'moduleId', 'chapterId', 'packageId',
  'packageRevision', 'title', 'description', 'estimatedDurationMinutes',
  'learningObjectives', 'prerequisiteLessonRefs', 'componentRefs',
  'resourceRefs', 'notebookRefs', 'assessmentRefs', 'progression',
  'provenance', 'requiredEngineCapabilities', 'availability',
  'validationStatus', 'presentation',
]);
const COMPONENT_KEYS = new Set([
  'id', 'schemaVersion', 'type', 'title', 'description', 'configuration',
  'content', 'courseRef', 'lessonRef', 'objectiveRefs', 'resourceDependencies',
  'engineRequirements', 'provenance', 'revision', 'availability',
  'validationStatus', 'tags',
]);
const RESOURCE_KEYS = new Set([
  'id', 'schemaVersion', 'packageId', 'packageRevision', 'title', 'description',
  'resourceType', 'format', 'sourceRef', 'storageRef', 'owningApplication',
  'courseRefs', 'moduleRefs', 'lessonRefs', 'learningObjectiveRefs',
  'collectionRef', 'folderRef', 'tags', 'author', 'publisher', 'citations',
  'license', 'provenance', 'revision', 'fileSizeBytes', 'checksum',
  'availability', 'access', 'validationStatus', 'content',
  'relatedResourceRefs',
]);
const ENGINE_REQ_KEYS = new Set([
  'questionEngine', 'activityEngine', 'minQuestionEngineVersion', 'minActivityEngineVersion',
]);
const DEP_KEYS = new Set(['id', 'kind', 'uri', 'required']);
const DEP_KINDS = new Set(['image', 'audio', 'video', 'dataset', 'stylesheet']);
const PROVENANCE_KEYS = new Set(['source', 'createdBy', 'createdAt', 'sourceRef']);
const CITATION_KEYS = new Set(['label', 'source', 'locator', 'url']);
const ARTICLE_KEYS = new Set(['heading', 'paragraphs', 'list', 'table', 'imageRef']);
const TABLE_KEYS = new Set(['headers', 'rows']);

function summarize(value: unknown, max = 120): string {
  let s: string;
  try {
    s = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    s = String(value);
  }
  if (s === undefined) s = String(value);
  return s.length > max ? `${s.slice(0, max)}…[${s.length} chars]` : s;
}

class IssueSink {
  readonly issues: PackageIssue[] = [];
  add(issue: PackageIssue) {
    this.issues.push(issue);
  }
  error(code: string, path: string, message: string, extra: Partial<PackageIssue> = {}) {
    this.add({ code, severity: 'error', path, message, ...extra });
  }
  warn(code: string, path: string, message: string, extra: Partial<PackageIssue> = {}) {
    this.add({ code, severity: 'warning', path, message, ...extra });
  }
}

function unknownKeys(obj: Record<string, unknown>, allowed: Set<string>, path: string, sink: IssueSink, entityId?: string) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      sink.error('PKG_UNKNOWN_KEY', `${path}.${key}`, `Unknown key "${key}" is not part of the contract.`, {
        entityId,
        expected: `one of: ${[...allowed].sort().join(', ')}`,
        actual: key,
        suggestion: 'Remove the key or place extension data under "extensions".',
      });
    }
  }
}

function checkId(value: unknown, path: string, sink: IssueSink, entityId?: string): value is string {
  if (!isValidPackageId(value)) {
    sink.error('PKG_ID_INVALID', path, 'Identifier must be a stable, markup-free id (letters, digits, ., _, ~, -).', {
      entityId,
      expected: '^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$',
      actual: summarize(value, 60),
    });
    return false;
  }
  return true;
}

function checkText(value: unknown, path: string, sink: IssueSink, entityId?: string, required = true) {
  if (value === undefined && !required) return;
  const check = checkPlainText(value);
  if (!check.ok) {
    sink.error('PKG_TEXT_POLICY', path, `Text violates the markup policy (${check.reason}).`, {
      entityId,
      expected: 'plain text without control characters or active markup',
      actual: check.reason === 'NOT_A_STRING' ? typeof value : check.reason,
    });
  }
}

function checkSchemaVersion(value: unknown, path: string, sink: IssueSink, entityId?: string) {
  if (value !== PACKAGE_V2_SCHEMA_VERSION) {
    sink.error('PKG_SCHEMA_VERSION', path, `schemaVersion must be exactly "${PACKAGE_V2_SCHEMA_VERSION}".`, {
      entityId,
      expected: PACKAGE_V2_SCHEMA_VERSION,
      actual: summarize(value, 40),
    });
  }
}

function checkStringArray(value: unknown, path: string, sink: IssueSink, entityId?: string): value is string[] {
  if (!Array.isArray(value)) {
    sink.error('PKG_ARRAY_REQUIRED', path, 'Expected an array of string references.', { entityId, actual: typeof value });
    return false;
  }
  let ok = true;
  value.forEach((item, i) => {
    if (typeof item !== 'string' || !item) {
      sink.error('PKG_REF_INVALID', `${path}[${i}]`, 'Reference must be a non-empty string.', { entityId, actual: summarize(item, 60) });
      ok = false;
    }
  });
  return ok;
}

function checkProvenance(value: unknown, path: string, sink: IssueSink, entityId?: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    sink.error('PKG_PROVENANCE', path, 'provenance must be an object.', { entityId });
    return;
  }
  const p = value as any;
  unknownKeys(p, PROVENANCE_KEYS, path, sink, entityId);
  if (!['fixture', 'authored', 'imported', 'generated'].includes(String(p.source))) {
    sink.error('PKG_PROVENANCE_SOURCE', `${path}.source`, 'Unknown provenance source.', { entityId, actual: summarize(p.source, 40) });
  }
  checkText(p.createdBy, `${path}.createdBy`, sink, entityId);
  checkText(p.createdAt, `${path}.createdAt`, sink, entityId);
  if (p.sourceRef !== undefined) checkText(p.sourceRef, `${path}.sourceRef`, sink, entityId, false);
}

function checkUrlField(value: unknown, path: string, sink: IssueSink, entityId: string | undefined, allowPrivateUrls: boolean) {
  if (value === undefined || value === null) return;
  if (typeof value !== 'string' || !value) {
    sink.error('PKG_URL_INVALID', path, 'URL/path field must be a non-empty string.', { entityId, actual: summarize(value, 60) });
    return;
  }
  const result = checkResourceUrl(value, allowPrivateUrls);
  if (!result.ok) {
    sink.error('PKG_URL_POLICY', path, `URL/path rejected by policy (${result.reason}).`, {
      entityId,
      expected: allowPrivateUrls ? 'http(s) URL or safe local path' : 'public http(s) URL or safe local path',
      actual: result.reason,
      suggestion: result.kind === 'local-path' ? 'Remove path traversal or unsafe characters.' : 'Use a public https:// URL.',
    });
  }
}

function byteLength(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

// ─── Universal safety pass (all schema versions) ─────────────────────────────

function universalSafetyChecks(input: unknown, sink: IssueSink, options: Required<PackageValidationOptions>): boolean {
  let fatal = false;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    sink.error('PKG_NOT_OBJECT', '$', 'Package document must be a JSON object.', { actual: Array.isArray(input) ? 'array' : typeof input });
    return true;
  }
  // Dangerous keys and unsafe string values anywhere in the document.
  // Applies to every schema version and every nesting level (entities,
  // extensions, article content, table data, arbitrary payloads).
  const stack: Array<{ v: unknown; path: string }> = [{ v: input, path: '$' }];
  while (stack.length) {
    const { v, path } = stack.pop()!;
    if (typeof v === 'string') {
      if (hasUnsafeControlChars(v)) {
        sink.error('PKG_UNSAFE_STRING', path, 'String contains NUL or prohibited control characters.', {
          expected: 'no NUL/control characters (tab, LF, CR permitted)',
          actual: 'unsafe control characters',
        });
      }
      continue;
    }
    if (Array.isArray(v)) {
      v.forEach((item, i) => stack.push({ v: item, path: `${path}[${i}]` }));
    } else if (v && typeof v === 'object') {
      for (const key of Object.keys(v)) {
        if (isDangerousKey(key)) {
          sink.error('PKG_DANGEROUS_KEY', `${path}.${key}`, `Dangerous key "${key}" is rejected (prototype-pollution protection).`, {
            expected: 'no __proto__/prototype/constructor data keys',
            actual: key,
            suggestion: 'Rename the key; these names are reserved.',
          });
        }
        stack.push({ v: (v as any)[key], path: `${path}.${key}` });
      }
    }
  }
  const depth = jsonDepth(input, options.maxDepth);
  if (depth > options.maxDepth) {
    sink.error('PKG_JSON_TOO_DEEP', '$', `Document nesting depth ${depth} exceeds limit ${options.maxDepth}.`, {
      expected: `<= ${options.maxDepth}`,
      actual: String(depth),
    });
    fatal = true;
  }
  const size = byteLength(input);
  if (size > options.maxPackageFileBytes) {
    sink.error('PKG_PACKAGE_TOO_LARGE', '$', `Serialized package size ${size} bytes exceeds limit ${options.maxPackageFileBytes}.`, {
      expected: `<= ${options.maxPackageFileBytes} bytes`,
      actual: `${size} bytes`,
    });
  }
  return fatal;
}

// ─── v1 legacy routing ────────────────────────────────────────────────────────

function validateV1Legacy(input: unknown, sink: IssueSink) {
  const result = validateEducationalPackage(input);
  for (const code of result.errors) {
    sink.error(`V1_${code}`, '$', `Legacy package validation failed: ${code}`, { actual: code });
  }
  for (const [entityKey, codes] of Object.entries(result.lessonErrors)) {
    for (const raw of codes) {
      const [code, ref] = raw.split(':');
      sink.error(`V1_${code}`, 'lessons', `Legacy lesson/resource validation failed: ${raw}`, {
        entityId: entityKey === 'unknown' ? undefined : entityKey,
        actual: ref ? summarize(ref, 60) : undefined,
      });
    }
  }
}

// ─── v2 structural validation ─────────────────────────────────────────────────

interface V2Context {
  sink: IssueSink;
  limits: Required<PackageValidationOptions>;
  courseIds: Set<string>;
  moduleIds: Set<string>;
  chapterIds: Set<string>;
  lessonIds: Set<string>;
  objectiveIds: Set<string>;
  componentIds: Set<string>;
  resourceIds: Set<string>;
  extIds: Map<V2ExtensionKey, Set<string>>;
  allowPrivateUrls: boolean;
}

function expectArray(value: unknown, path: string, sink: IssueSink, entityId?: string): unknown[] {
  if (!Array.isArray(value)) {
    sink.error('PKG_ARRAY_REQUIRED', path, 'Expected an array.', { entityId, actual: typeof value });
    return [];
  }
  return value;
}

function validateV2Chapter(ch: unknown, path: string, ctx: V2Context) {
  const { sink } = ctx;
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) {
    sink.error('PKG_CHAPTER_OBJECT', path, 'Chapter must be an object.', { actual: typeof ch });
    return;
  }
  const c = ch as any;
  unknownKeys(c, CHAPTER_KEYS, path, sink);
  const id = c.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.chapterIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate chapter id "${id}".`, { entityId: id });
    ctx.chapterIds.add(id);
  }
  checkSchemaVersion(c.schemaVersion, `${path}.schemaVersion`, sink, typeof id === 'string' ? id : undefined);
  checkText(c.title, `${path}.title`, sink, typeof id === 'string' ? id : undefined);
  checkText(c.description, `${path}.description`, sink, typeof id === 'string' ? id : undefined, false);
  const lessonIds = expectArray(c.lessonIds, `${path}.lessonIds`, sink, typeof id === 'string' ? id : undefined);
  lessonIds.forEach((lid, i) => {
    if (typeof lid !== 'string' || !isValidPackageId(lid)) {
      sink.error('PKG_ID_INVALID', `${path}.lessonIds[${i}]`, 'lessonIds entries must be valid ids.', { entityId: typeof id === 'string' ? id : undefined, actual: summarize(lid, 60) });
    }
    // Existence and bidirectional placement are verified in the cross-reference pass.
  });
}

function validateV2Module(m: unknown, path: string, ctx: V2Context) {
  const { sink } = ctx;
  if (!m || typeof m !== 'object' || Array.isArray(m)) {
    sink.error('PKG_MODULE_OBJECT', path, 'Module must be an object.', { actual: typeof m });
    return;
  }
  const mod = m as any;
  unknownKeys(mod, MODULE_KEYS, path, sink);
  const id = mod.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.moduleIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate module id "${id}".`, { entityId: id });
    ctx.moduleIds.add(id);
  }
  checkSchemaVersion(mod.schemaVersion, `${path}.schemaVersion`, sink, typeof id === 'string' ? id : undefined);
  checkText(mod.title, `${path}.title`, sink, typeof id === 'string' ? id : undefined);
  checkText(mod.description, `${path}.description`, sink, typeof id === 'string' ? id : undefined, false);
  const chapters = expectArray(mod.chapters, `${path}.chapters`, sink, typeof id === 'string' ? id : undefined);
  if (chapters.length > ctx.limits.maxChapters) {
    sink.error('PKG_LIMIT_EXCEEDED', `${path}.chapters`, `Chapter count ${chapters.length} exceeds limit ${ctx.limits.maxChapters}.`, { entityId: typeof id === 'string' ? id : undefined });
  }
  chapters.forEach((ch, i) => validateV2Chapter(ch, `${path}.chapters[${i}]`, ctx));
}

function validateV2Course(course: unknown, path: string, ctx: V2Context) {
  const { sink } = ctx;
  if (!course || typeof course !== 'object' || Array.isArray(course)) {
    sink.error('PKG_COURSE_OBJECT', path, 'Course must be an object.', { actual: typeof course });
    return;
  }
  const c = course as any;
  unknownKeys(c, COURSE_KEYS, path, sink);
  const id = c.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.courseIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate course id "${id}".`, { entityId: id });
    ctx.courseIds.add(id);
  }
  checkSchemaVersion(c.schemaVersion, `${path}.schemaVersion`, sink, typeof id === 'string' ? id : undefined);
  checkText(c.title, `${path}.title`, sink, typeof id === 'string' ? id : undefined);
  checkText(c.description, `${path}.description`, sink, typeof id === 'string' ? id : undefined, false);
  const modules = expectArray(c.modules, `${path}.modules`, sink, typeof id === 'string' ? id : undefined);
  modules.forEach((m, i) => validateV2Module(m, `${path}.modules[${i}]`, ctx));
}

function validateV2Objective(o: unknown, path: string, ctx: V2Context) {
  const { sink } = ctx;
  if (!o || typeof o !== 'object' || Array.isArray(o)) {
    sink.error('PKG_OBJECTIVE_OBJECT', path, 'Objective must be an object.', { actual: typeof o });
    return;
  }
  const obj = o as any;
  unknownKeys(obj, OBJECTIVE_KEYS, path, sink);
  const id = obj.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.objectiveIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate objective id "${id}".`, { entityId: id });
    ctx.objectiveIds.add(id);
  }
  checkSchemaVersion(obj.schemaVersion, `${path}.schemaVersion`, sink, typeof id === 'string' ? id : undefined);
  checkText(obj.title, `${path}.title`, sink, typeof id === 'string' ? id : undefined);
  checkText(obj.description, `${path}.description`, sink, typeof id === 'string' ? id : undefined, false);
}

function validateV2Extensions(ext: unknown, ctx: V2Context) {
  const { sink, limits } = ctx;
  if (ext === undefined) return;
  if (!ext || typeof ext !== 'object' || Array.isArray(ext)) {
    sink.error('PKG_EXTENSIONS_OBJECT', 'extensions', 'extensions must be an object keyed by extension point.', { actual: typeof ext });
    return;
  }
  const extObj = ext as any;
  let total = 0;
  for (const key of Object.keys(extObj)) {
    if (!(V2_EXTENSION_KEYS as readonly string[]).includes(key)) {
      sink.error('PKG_UNKNOWN_EXTENSION', `extensions.${key}`, `Unknown extension point "${key}".`, {
        expected: V2_EXTENSION_KEYS.join(', '),
        actual: key,
        suggestion: 'Use one of the reserved extension keys.',
      });
      continue;
    }
    const entries = expectArray(extObj[key], `extensions.${key}`, sink);
    if (entries.length > limits.maxExtensions) {
      sink.error('PKG_LIMIT_EXCEEDED', `extensions.${key}`, `${key} entry count ${entries.length} exceeds limit ${limits.maxExtensions}.`, { expected: `<= ${limits.maxExtensions}`, actual: String(entries.length) });
    }
    total += entries.length;
    const ids = ctx.extIds.get(key as V2ExtensionKey) ?? new Set<string>();
    ctx.extIds.set(key as V2ExtensionKey, ids);
    entries.forEach((entry, i) => {
      const path = `extensions.${key}[${i}]`;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        sink.error('PKG_EXTENSION_ENTRY', path, 'Extension entry must be an object.', { actual: typeof entry });
        return;
      }
      const e = entry as any;
      const id = e.id;
      checkId(id, `${path}.id`, sink);
      if (typeof id === 'string' && id) {
        if (ids.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate ${key} id "${id}".`, { entityId: id });
        ids.add(id);
      }
      checkSchemaVersion(e.schemaVersion, `${path}.schemaVersion`, sink, typeof id === 'string' ? id : undefined);
      const size = byteLength(entry);
      if (size > limits.maxComponentBytes) {
        sink.error('PKG_LIMIT_EXCEEDED', path, `Extension entry size ${size} bytes exceeds limit ${limits.maxComponentBytes}.`, { entityId: typeof id === 'string' ? id : undefined });
      }
    });
  }
}

function validateV2Resource(r: unknown, path: string, ctx: V2Context, pkgId: string, pkgRev: number) {
  const { sink } = ctx;
  if (!r || typeof r !== 'object' || Array.isArray(r)) {
    sink.error('PKG_RESOURCE_OBJECT', path, 'Resource must be an object.', { actual: typeof r });
    return;
  }
  const res = r as any;
  unknownKeys(res, RESOURCE_KEYS, path, sink);
  const id = res.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.resourceIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate resource id "${id}".`, { entityId: id });
    ctx.resourceIds.add(id);
  }
  const entityId = typeof id === 'string' ? id : undefined;
  // Reuse the v1 resource contract for field-level rules.
  for (const code of validateEducationalResource(res)) {
    sink.error(`PKG_RESOURCE_${code}`, path, `Resource contract violation: ${code}`, { entityId, actual: code });
  }
  checkText(res.title, `${path}.title`, sink, entityId);
  checkText(res.description, `${path}.description`, sink, entityId);
  if (res.packageId !== pkgId) {
    sink.error('PKG_PACKAGE_ID_MISMATCH', `${path}.packageId`, 'Resource packageId does not match the containing package.', {
      entityId, expected: pkgId, actual: summarize(res.packageId, 60),
    });
  }
  if (res.packageRevision !== pkgRev) {
    sink.error('PKG_PACKAGE_REVISION_MISMATCH', `${path}.packageRevision`, 'Resource packageRevision does not match the containing package revision.', {
      entityId, expected: String(pkgRev), actual: summarize(res.packageRevision, 40),
    });
  }
  // URL / path policy on URL-bearing fields.
  checkUrlField(res.sourceRef, `${path}.sourceRef`, sink, entityId, ctx.allowPrivateUrls);
  checkUrlField(res.storageRef, `${path}.storageRef`, sink, entityId, ctx.allowPrivateUrls);
  const citations = Array.isArray(res.citations) ? res.citations : [];
  citations.forEach((cit: any, i: number) => {
    if (cit && typeof cit === 'object' && !Array.isArray(cit)) {
      const c = cit as any;
      unknownKeys(c, CITATION_KEYS, `${path}.citations[${i}]`, sink, entityId);
      checkUrlField(c.url, `${path}.citations[${i}].url`, sink, entityId, ctx.allowPrivateUrls);
      checkText(c.label, `${path}.citations[${i}].label`, sink, entityId, false);
      checkText(c.source, `${path}.citations[${i}].source`, sink, entityId, false);
      checkText(c.locator, `${path}.citations[${i}].locator`, sink, entityId, false);
    }
  });
  // Content size + markup policy.
  if (res.content !== undefined) {
    const size = byteLength(res.content);
    if (size > ctx.limits.maxResourceContentBytes) {
      sink.error('PKG_RESOURCE_TOO_LARGE', `${path}.content`, `Inline resource content ${size} bytes exceeds limit ${ctx.limits.maxResourceContentBytes}.`, {
        entityId,
        expected: `<= ${ctx.limits.maxResourceContentBytes} bytes`,
        actual: `${size} bytes`,
        suggestion: 'Use storageRef for large resources instead of inline content.',
      });
    }
    if (res.format === 'sanitized-html') {
      const check = checkSanitizedHtml(res.content);
      if (!check.ok) sink.error('PKG_MARKUP_POLICY', `${path}.content`, `sanitized-html content violates markup policy (${check.reason}).`, { entityId, expected: 'pre-sanitized HTML without active content', actual: check.reason });
    } else if (res.format === 'article' && Array.isArray(res.content)) {
      (res.content as ArticleSection[]).forEach((section, si) => {
        if (!section || typeof section !== 'object') return;
        for (const key of Object.keys(section)) {
          if (!ARTICLE_KEYS.has(key)) sink.error('PKG_UNKNOWN_KEY', `${path}.content[${si}].${key}`, `Unknown article section key "${key}".`, { entityId });
        }
        checkText(section.heading, `${path}.content[${si}].heading`, sink, entityId, false);
        (section.paragraphs ?? []).forEach((p, pi) => checkText(p, `${path}.content[${si}].paragraphs[${pi}]`, sink, entityId));
        (section.list ?? []).forEach((li, li2) => checkText(li, `${path}.content[${si}].list[${li2}]`, sink, entityId));
        const table = section.table;
        if (table !== undefined) {
          const tpath = `${path}.content[${si}].table`;
          if (!table || typeof table !== 'object' || Array.isArray(table)) {
            sink.error('PKG_TABLE_OBJECT', tpath, 'table must be an object with headers and rows.', { entityId, actual: typeof table });
          } else {
            const t = table as any;
            unknownKeys(t, TABLE_KEYS, tpath, sink, entityId);
            if (t.headers !== undefined && !Array.isArray(t.headers)) {
              sink.error('PKG_ARRAY_REQUIRED', `${tpath}.headers`, 'table.headers must be an array of strings.', { entityId, actual: typeof t.headers });
            } else {
              (t.headers ?? []).forEach((h: unknown, hi: number) => checkText(h, `${tpath}.headers[${hi}]`, sink, entityId));
            }
            if (t.rows !== undefined && !Array.isArray(t.rows)) {
              sink.error('PKG_ARRAY_REQUIRED', `${tpath}.rows`, 'table.rows must be an array of row arrays.', { entityId, actual: typeof t.rows });
            } else {
              (t.rows ?? []).forEach((row: unknown, ri: number) => {
                const rpath = `${tpath}.rows[${ri}]`;
                if (!Array.isArray(row)) {
                  sink.error('PKG_ARRAY_REQUIRED', rpath, 'Each table row must be an array of cells.', { entityId, actual: typeof row });
                  return;
                }
                row.forEach((cell: unknown, ci: number) => checkText(cell, `${rpath}[${ci}]`, sink, entityId));
              });
            }
          }
        }
        if (section.imageRef !== undefined) checkUrlField(section.imageRef, `${path}.content[${si}].imageRef`, sink, entityId, ctx.allowPrivateUrls);
      });
    } else if (typeof res.content === 'string' && ['plain-text', 'markdown'].includes(String(res.format))) {
      const check = checkPlainText(res.content);
      if (!check.ok) sink.error('PKG_MARKUP_POLICY', `${path}.content`, `${String(res.format)} content violates markup policy (${check.reason}).`, { entityId, expected: 'plain text without active markup', actual: check.reason });
    }
  }
  if (res.format === 'unsupported') {
    sink.warn('PKG_RESOURCE_UNSUPPORTED_FORMAT', `${path}.format`, 'Resource format "unsupported" cannot be rendered by any known renderer.', { entityId, actual: 'unsupported' });
  }
  // relatedResourceRefs resolve in the cross-reference pass.
}

function validateV2Component(c: unknown, path: string, ctx: V2Context) {
  const { sink } = ctx;
  if (!c || typeof c !== 'object' || Array.isArray(c)) {
    sink.error('PKG_COMPONENT_OBJECT', path, 'Component must be an object.', { actual: typeof c });
    return;
  }
  const comp = c as any;
  unknownKeys(comp, COMPONENT_KEYS, path, sink);
  const id = comp.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.componentIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate component id "${id}".`, { entityId: id });
    ctx.componentIds.add(id);
  }
  const entityId = typeof id === 'string' ? id : undefined;
  for (const code of validateComponent(comp)) {
    sink.error(`PKG_COMPONENT_${code}`, path, `Component contract violation: ${code}`, { entityId, actual: code });
  }
  checkText(comp.title, `${path}.title`, sink, entityId);
  checkText(comp.description, `${path}.description`, sink, entityId, false);
  // Serialized size policy (existing component-size policy).
  const size = byteLength(comp);
  if (size > ctx.limits.maxComponentBytes) {
    sink.error('PKG_COMPONENT_TOO_LARGE', path, `Component size ${size} bytes exceeds limit ${ctx.limits.maxComponentBytes}.`, {
      entityId, expected: `<= ${ctx.limits.maxComponentBytes} bytes`, actual: `${size} bytes`,
    });
  }
  // engineRequirements keys.
  const req = comp.engineRequirements;
  if (req && typeof req === 'object' && !Array.isArray(req)) {
    unknownKeys(req as any, ENGINE_REQ_KEYS, `${path}.engineRequirements`, sink, entityId);
  }
  // resourceDependencies shape + URL policy.
  const deps = comp.resourceDependencies;
  if (deps !== undefined) {
    if (!Array.isArray(deps)) {
      sink.error('PKG_ARRAY_REQUIRED', `${path}.resourceDependencies`, 'resourceDependencies must be an array.', { entityId });
    } else {
      deps.forEach((dep, i) => {
        const dpath = `${path}.resourceDependencies[${i}]`;
        if (!dep || typeof dep !== 'object' || Array.isArray(dep)) {
          sink.error('PKG_DEPENDENCY_OBJECT', dpath, 'Dependency must be an object.', { entityId });
          return;
        }
        const d = dep as any;
        unknownKeys(d, DEP_KEYS, dpath, sink, entityId);
        checkId(d.id, `${dpath}.id`, sink, entityId);
        if (d.kind !== undefined && !DEP_KINDS.has(String(d.kind))) {
          sink.error('PKG_DEPENDENCY_KIND', `${dpath}.kind`, 'Unknown dependency kind.', { entityId, expected: [...DEP_KINDS].join(', '), actual: summarize(d.kind, 40) });
        }
        checkUrlField(d.uri, `${dpath}.uri`, sink, entityId, ctx.allowPrivateUrls);
        if (d.required !== undefined && typeof d.required !== 'boolean') {
          sink.error('PKG_DEPENDENCY_REQUIRED', `${dpath}.required`, 'required must be a boolean.', { entityId });
        }
      });
    }
  }
  // objectiveRefs/courseRef/lessonRef resolved in cross-reference pass.
}

function validateV2Lesson(l: unknown, path: string, ctx: V2Context, pkg: { packageId: string; revision: number }) {
  const { sink } = ctx;
  if (!l || typeof l !== 'object' || Array.isArray(l)) {
    sink.error('PKG_LESSON_OBJECT', path, 'Lesson must be an object.', { actual: typeof l });
    return;
  }
  const les = l as any;
  unknownKeys(les, LESSON_KEYS, path, sink);
  const id = les.id;
  checkId(id, `${path}.id`, sink);
  if (typeof id === 'string' && id) {
    if (ctx.lessonIds.has(id)) sink.error('PKG_DUPLICATE_ID', `${path}.id`, `Duplicate lesson id "${id}".`, { entityId: id });
    ctx.lessonIds.add(id);
  }
  const entityId = typeof id === 'string' ? id : undefined;
  checkSchemaVersion(les.schemaVersion, `${path}.schemaVersion`, sink, entityId);
  for (const key of ['courseId', 'moduleId', 'chapterId', 'packageId', 'title', 'description'] as const) {
    if (typeof les[key] !== 'string' || !les[key]) sink.error('PKG_LESSON_FIELD', `${path}.${key}`, `Lesson ${key} is required.`, { entityId });
  }
  checkText(les.title, `${path}.title`, sink, entityId);
  checkText(les.description, `${path}.description`, sink, entityId);
  if (!Number.isFinite(les.estimatedDurationMinutes) || (les.estimatedDurationMinutes as number) < 0) {
    sink.error('PKG_LESSON_DURATION', `${path}.estimatedDurationMinutes`, 'estimatedDurationMinutes must be a non-negative number.', { entityId });
  }
  for (const key of ['learningObjectives', 'prerequisiteLessonRefs', 'componentRefs', 'resourceRefs', 'notebookRefs', 'assessmentRefs', 'requiredEngineCapabilities'] as const) {
    checkStringArray(les[key], `${path}.${key}`, sink, entityId);
  }
  if (!['independent', 'sequential', 'prerequisite'].includes(String(les.progression))) {
    sink.error('PKG_LESSON_PROGRESSION', `${path}.progression`, 'Unknown progression mode.', { entityId, actual: summarize(les.progression, 40) });
  }
  if (!['available', 'unavailable', 'preview'].includes(String(les.availability))) {
    sink.error('PKG_LESSON_AVAILABILITY', `${path}.availability`, 'Unknown availability.', { entityId, actual: summarize(les.availability, 40) });
  }
  if (!['valid', 'invalid', 'unchecked'].includes(String(les.validationStatus))) {
    sink.error('PKG_LESSON_VALIDATION_STATUS', `${path}.validationStatus`, 'Unknown validationStatus.', { entityId, actual: summarize(les.validationStatus, 40) });
  }
  checkProvenance(les.provenance, `${path}.provenance`, sink, entityId);
  if (les.presentation !== undefined) {
    if (typeof les.presentation !== 'object' || les.presentation === null || Array.isArray(les.presentation)) {
      sink.error('PKG_LESSON_PRESENTATION', `${path}.presentation`, 'presentation must be an object.', { entityId });
    } else {
      unknownKeys(les.presentation as any, new Set(['showTools', 'componentVisibility']), `${path}.presentation`, sink, entityId);
    }
  }
  // Package linkage.
  if (les.packageId !== pkg.packageId) {
    sink.error('PKG_PACKAGE_ID_MISMATCH', `${path}.packageId`, 'Lesson packageId does not match the containing package.', {
      entityId, expected: pkg.packageId, actual: summarize(les.packageId, 60),
    });
  }
  if (les.packageRevision !== pkg.revision) {
    sink.error('PKG_PACKAGE_REVISION_MISMATCH', `${path}.packageRevision`, 'Lesson packageRevision does not match the containing package revision.', {
      entityId, expected: String(pkg.revision), actual: summarize(les.packageRevision, 40),
    });
  }
}

// ─── Cross-reference + graph validation ───────────────────────────────────────

function validateV2CrossReferences(input: any, ctx: V2Context) {
  const { sink } = ctx;
  const lessons = Array.isArray(input.lessons) ? (input.lessons as any[]) : [];
  const lessonById = new Map<string, any>();
  lessons.forEach((l) => { if (l && typeof l.id === 'string') lessonById.set(l.id, l); });

  // Course/module/chapter placement: lesson.courseId/moduleId/chapterId must
  // resolve, and the chapter's lessonIds must include the lesson (bidirectional).
  // A lesson may be placed in exactly one chapter; every listing is tracked so
  // multi-placement is rejected regardless of array ordering.
  const placement = new Map<string, { courseId: string; moduleId: string; chapterId: string }>(); // chapterId -> owner (first occurrence)
  const chapterLessonIds = new Map<string, Set<string>>(); // chapterId -> lesson id set (first occurrence)
  const chapterEntries: Array<{ chapterId: string; path: string; lessonIds: unknown[] }> = [];
  const courses = Array.isArray(input.courses) ? (input.courses as any[]) : [];
  courses.forEach((course, ci) => {
    if (!course || typeof course !== 'object') return;
    const courseModules = Array.isArray(course.modules) ? (course.modules as any[]) : [];
    courseModules.forEach((mod, mi) => {
      if (!mod || typeof mod !== 'object') return;
      const chapters = Array.isArray(mod.chapters) ? (mod.chapters as any[]) : [];
      chapters.forEach((ch, ki) => {
        if (!ch || typeof ch !== 'object') return;
        const chId = ch.id as string;
        const lessonIds = Array.isArray(ch.lessonIds) ? (ch.lessonIds as unknown[]) : [];
        const chPath = `courses[${ci}].modules[${mi}].chapters[${ki}].lessonIds`;
        chapterEntries.push({ chapterId: chId, path: chPath, lessonIds });
        if (!placement.has(chId)) {
          placement.set(chId, { courseId: course.id as string, moduleId: mod.id as string, chapterId: chId });
          chapterLessonIds.set(chId, new Set(lessonIds.filter((x): x is string => typeof x === 'string')));
        }
      });
    });
  });

  // Within-chapter duplicate lesson references and chapter→lesson existence.
  const lessonPlacements = new Map<string, Array<{ chapterId: string; path: string }>>();
  for (const entry of chapterEntries) {
    const seen = new Map<string, number>();
    entry.lessonIds.forEach((lid, i) => {
      if (typeof lid !== 'string' || !isValidPackageId(lid)) return;
      seen.set(lid, (seen.get(lid) ?? 0) + 1);
      const placements = lessonPlacements.get(lid) ?? [];
      placements.push({ chapterId: entry.chapterId, path: entry.path });
      lessonPlacements.set(lid, placements);
      if (!ctx.lessonIds.has(lid)) {
        sink.error('PKG_REF_NOT_FOUND', `${entry.path}[${i}]`, `Chapter "${entry.chapterId}" lists unknown lesson "${lid}".`, { entityId: lid, expected: 'existing lesson id', actual: lid });
      }
    });
    for (const [lid, count] of seen) {
      if (count > 1) {
        sink.error('PKG_DUPLICATE_REF', entry.path, `Chapter "${entry.chapterId}" lists lesson "${lid}" ${count} times.`, { entityId: lid, expected: 'each lesson listed at most once per chapter', actual: String(count) });
      }
    }
  }

  // A lesson must be placed in exactly one chapter. Flag every listing of a
  // multiply-placed lesson so the result is independent of array ordering.
  for (const [lid, placements] of lessonPlacements) {
    const distinctChapters = [...new Set(placements.map((p) => p.chapterId))].sort();
    if (distinctChapters.length > 1) {
      const actual = distinctChapters.join(', ');
      for (const p of placements) {
        sink.error('PKG_LESSON_MULTI_PLACEMENT', p.path, `Lesson "${lid}" is listed by multiple chapters (${actual}); a lesson must have exactly one chapter placement.`, {
          entityId: lid, expected: 'exactly one chapter lists this lesson', actual,
        });
      }
    }
  }

  lessons.forEach((les, i) => {
    const path = `lessons[${i}]`;
    const entityId = typeof les.id === 'string' ? les.id : undefined;
    const courseId = les.courseId as string;
    const moduleId = les.moduleId as string;
    const chapterId = les.chapterId as string;
    const owner = placement.get(chapterId);
    if (!owner) {
      sink.error('PKG_REF_NOT_FOUND', `${path}.chapterId`, `Chapter "${chapterId}" does not exist in the course tree.`, { entityId, expected: 'existing chapter id', actual: chapterId });
    } else {
      if (owner.courseId !== courseId) sink.error('PKG_REF_MISMATCH', `${path}.courseId`, `Lesson courseId "${courseId}" does not match chapter owner course "${owner.courseId}".`, { entityId, expected: owner.courseId, actual: courseId });
      if (owner.moduleId !== moduleId) sink.error('PKG_REF_MISMATCH', `${path}.moduleId`, `Lesson moduleId "${moduleId}" does not match chapter owner module "${owner.moduleId}".`, { entityId, expected: owner.moduleId, actual: moduleId });
      if (!chapterLessonIds.get(chapterId)?.has(entityId ?? '')) {
        sink.error('PKG_REF_MISMATCH', `${path}.id`, `Lesson "${entityId}" is not listed in chapter "${chapterId}".lessonIds.`, { entityId, expected: `chapter ${chapterId} lessonIds to include ${entityId}`, actual: 'missing' });
      }
    }
    // learningObjectives → objectives
    (les.learningObjectives as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.objectiveIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.learningObjectives[${j}]`, `Objective "${ref}" does not exist.`, { entityId, expected: 'existing objective id', actual: ref });
    });
    // componentRefs → components
    (les.componentRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.componentIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.componentRefs[${j}]`, `Component "${ref}" does not exist.`, { entityId, expected: 'existing component id', actual: ref });
    });
    // resourceRefs → resources
    (les.resourceRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.resourceIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.resourceRefs[${j}]`, `Resource "${ref}" does not exist.`, { entityId, expected: 'existing resource id', actual: ref });
    });
    // notebookRefs → extensions.notebookPages
    (les.notebookRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.extIds.get('notebookPages')?.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.notebookRefs[${j}]`, `Notebook page "${ref}" does not exist in extensions.notebookPages.`, { entityId, expected: 'extensions.notebookPages[].id', actual: ref });
    });
    // assessmentRefs → extensions.assessments
    (les.assessmentRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.extIds.get('assessments')?.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.assessmentRefs[${j}]`, `Assessment "${ref}" does not exist in extensions.assessments.`, { entityId, expected: 'extensions.assessments[].id', actual: ref });
    });
    // prerequisite refs
    (les.prerequisiteLessonRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (ref === entityId) sink.error('PKG_PREREQUISITE_SELF', `${path}.prerequisiteLessonRefs[${j}]`, 'Lesson cannot be its own prerequisite.', { entityId, actual: ref });
      else if (!ctx.lessonIds.has(ref)) sink.error('PKG_PREREQUISITE_MISSING', `${path}.prerequisiteLessonRefs[${j}]`, `Prerequisite lesson "${ref}" does not exist.`, { entityId, expected: 'existing lesson id', actual: ref });
    });
  });

  // Prerequisite graph: acyclic (DFS three-color).
  const adj = new Map<string, string[]>();
  for (const les of lessons) {
    const id = les.id as string;
    adj.set(id, (les.prerequisiteLessonRefs as string[] | undefined ?? []).filter((r) => ctx.lessonIds.has(r)));
  }
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  let cycleReported = false;
  const visit = (id: string): boolean => {
    color.set(id, 1);
    stack.push(id);
    for (const next of adj.get(id) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        if (!cycleReported) {
          cycleReported = true;
          const cycleStart = stack.indexOf(next);
          const cycle = [...stack.slice(cycleStart), next];
          sink.error('PKG_PREREQUISITE_CYCLE', 'lessons', `Prerequisite graph contains a cycle: ${cycle.join(' → ')}.`, {
            entityId: id, expected: 'acyclic prerequisite graph', actual: cycle.join(' → '),
          });
        }
        return true;
      }
      if (c === 0 && visit(next)) return true;
    }
    stack.pop();
    color.set(id, 2);
    return false;
  };
  for (const id of adj.keys()) if ((color.get(id) ?? 0) === 0) visit(id);

  // Component-level cross references.
  const components = Array.isArray(input.components) ? (input.components as any[]) : [];
  const resources = Array.isArray(input.resources) ? (input.resources as any[]) : [];
  const resourceById = new Map(resources.filter((r) => r && typeof r === 'object').map((r) => [r.id as string, r]));
  components.forEach((comp, i) => {
    const path = `components[${i}]`;
    const entityId = typeof comp.id === 'string' ? comp.id : undefined;
    // objectiveRefs → objectives
    (comp.objectiveRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.objectiveIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.objectiveRefs[${j}]`, `Objective "${ref}" does not exist.`, { entityId, expected: 'existing objective id', actual: ref });
    });
    // courseRef/lessonRef
    if (comp.courseRef !== undefined && !ctx.courseIds.has(comp.courseRef as string)) {
      sink.error('PKG_REF_NOT_FOUND', `${path}.courseRef`, `Course "${comp.courseRef}" does not exist.`, { entityId, expected: 'existing course id', actual: String(comp.courseRef) });
    }
    if (comp.lessonRef !== undefined && !ctx.lessonIds.has(comp.lessonRef as string)) {
      sink.error('PKG_REF_NOT_FOUND', `${path}.lessonRef`, `Lesson "${comp.lessonRef}" does not exist.`, { entityId, expected: 'existing lesson id', actual: String(comp.lessonRef) });
    }
    // reading-renderer resourceRef must resolve.
    const cfg = comp.configuration as any | undefined;
    if (cfg && typeof cfg === 'object' && cfg.renderer === 'reading' && typeof cfg.resourceRef === 'string') {
      const res = resourceById.get(cfg.resourceRef);
      if (!res) sink.error('PKG_REF_NOT_FOUND', `${path}.configuration.resourceRef`, `Reading resource "${cfg.resourceRef}" does not exist.`, { entityId, expected: 'existing resource id', actual: cfg.resourceRef });
      else if (['missing', 'unavailable'].includes(String(res.availability))) {
        sink.error('PKG_COMPONENT_DEPENDENCY_UNAVAILABLE', `${path}.configuration.resourceRef`, `Reading resource "${cfg.resourceRef}" is ${String(res.availability)} but the component claims to be usable.`, { entityId, expected: 'available or preview resource', actual: String(res.availability) });
      }
    }
    // required resourceDependencies that match package resources must be usable.
    (comp.resourceDependencies as any[] | undefined ?? []).forEach((dep, j) => {
      if (!dep || typeof dep !== 'object') return;
      if (dep.required === true && typeof dep.id === 'string' && resourceById.has(dep.id)) {
        const res = resourceById.get(dep.id)!;
        if (['missing', 'unavailable'].includes(String(res.availability))) {
          sink.error('PKG_COMPONENT_DEPENDENCY_UNAVAILABLE', `${path}.resourceDependencies[${j}]`, `Required dependency "${dep.id}" resolves to a ${String(res.availability)} resource.`, { entityId, expected: 'available or preview resource', actual: String(res.availability) });
        }
      }
    });
    // Capability/dependency check: a component that claims availability 'available'
    // must actually resolve through the engine registry.
    if (comp.availability === 'available') {
      const resolution = resolveComponent(comp as unknown as EducationalComponent);
      const unsupportedPreview = resolution.warnings.some((w) => w.startsWith('ACTIVITY_TYPE_UNSUPPORTED_PREVIEW'));
      if (resolution.errors.length || resolution.renderer === 'unavailable' || unsupportedPreview) {
        sink.error('PKG_COMPONENT_DEPENDENCY_UNAVAILABLE', path, `Component "${entityId}" claims availability "available" but its renderer/dependencies are unavailable (${[...resolution.errors, ...resolution.warnings].join(', ') || 'unresolvable'}).`, {
          entityId,
          expected: 'available renderer and dependencies',
          actual: [...resolution.errors, ...resolution.warnings].join(', ') || 'unresolvable',
          suggestion: 'Set availability to "unavailable" or "preview", or supply the missing dependency.',
        });
      }
    }
  });

  // Resource-level cross references.
  resources.forEach((res, i) => {
    const path = `resources[${i}]`;
    const entityId = typeof res.id === 'string' ? res.id : undefined;
    (res.courseRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.courseIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.courseRefs[${j}]`, `Course "${ref}" does not exist.`, { entityId, expected: 'existing course id', actual: ref });
    });
    (res.moduleRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.moduleIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.moduleRefs[${j}]`, `Module "${ref}" does not exist.`, { entityId, expected: 'existing module id', actual: ref });
    });
    (res.lessonRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.lessonIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.lessonRefs[${j}]`, `Lesson "${ref}" does not exist.`, { entityId, expected: 'existing lesson id', actual: ref });
    });
    (res.learningObjectiveRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.objectiveIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.learningObjectiveRefs[${j}]`, `Objective "${ref}" does not exist.`, { entityId, expected: 'existing objective id', actual: ref });
    });
    (res.relatedResourceRefs as string[] | undefined ?? []).forEach((ref, j) => {
      if (!ctx.resourceIds.has(ref)) sink.error('PKG_REF_NOT_FOUND', `${path}.relatedResourceRefs[${j}]`, `Related resource "${ref}" does not exist.`, { entityId, expected: 'existing resource id', actual: ref });
    });
  });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function validatePackageDocument(input: unknown, options: PackageValidationOptions = {}): PackageValidationReport {
  const limits = resolveLimits(options) as Required<PackageValidationOptions>;
  const sink = new IssueSink();
  const ctx: V2Context = {
    sink,
    limits,
    courseIds: new Set(),
    moduleIds: new Set(),
    chapterIds: new Set(),
    lessonIds: new Set(),
    objectiveIds: new Set(),
    componentIds: new Set(),
    resourceIds: new Set(),
    extIds: new Map(),
    allowPrivateUrls: limits.allowPrivateUrls === true,
  };

  const fatal = universalSafetyChecks(input, sink, limits);
  const doc = input as any;
  const schemaVersion = typeof doc?.schemaVersion === 'string' ? doc.schemaVersion : null;

  if (fatal) {
    // Structural validation on an over-deep document is unsafe; report and stop.
    sink.issues.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
    return {
      ok: false, contract: 'unknown', schemaVersion,
      issues: sink.issues,
      counts: { courses: 0, modules: 0, chapters: 0, lessons: 0, objectives: 0, components: 0, resources: 0, extensions: 0 },
      engines: engineReport(input),
      limits: limits as unknown as Record<string, number | boolean>,
    };
  }

  if (schemaVersion === PACKAGE_V1_SCHEMA_VERSION) {
    validateV1Legacy(input, sink);
    sink.issues.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
    return {
      ok: !sink.issues.some((i) => i.severity === 'error'),
      contract: 'v1-legacy', schemaVersion,
      packageId: typeof doc.packageId === 'string' ? doc.packageId : undefined,
      revision: typeof doc.revision === 'number' ? doc.revision : undefined,
      issues: sink.issues,
      counts: countEntities(input),
      engines: engineReport(input),
      limits: limits as unknown as Record<string, number | boolean>,
    };
  }

  if (schemaVersion !== PACKAGE_V2_SCHEMA_VERSION) {
    sink.error('PKG_SCHEMA_VERSION_UNSUPPORTED', 'schemaVersion', `Unsupported schemaVersion ${summarize(schemaVersion, 40)}. Supported: ${PACKAGE_CONTRACT_VERSIONS.join(', ')}.`, {
      expected: PACKAGE_CONTRACT_VERSIONS.join(' | '),
      actual: summarize(schemaVersion, 40),
      suggestion: 'Migrate the package to schemaVersion "2.0.0" or keep it at legacy "1.0.0".',
    });
    sink.issues.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
    return {
      ok: false, contract: 'unknown', schemaVersion,
      issues: sink.issues,
      counts: countEntities(input),
      engines: engineReport(input),
      limits: limits as unknown as Record<string, number | boolean>,
    };
  }

  // ── v2 validation ──
  unknownKeys(doc, ROOT_KEYS, '$', sink);
  if (!isValidPackageId(doc.packageId)) {
    sink.error('PKG_PACKAGE_ID', 'packageId', 'packageId must be a stable, markup-free id.', { expected: '^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$', actual: summarize(doc.packageId, 60) });
  }
  if (!Number.isInteger(doc.revision) || (doc.revision as number) < 1) {
    sink.error('PKG_REVISION', 'revision', 'revision must be a positive integer.', { expected: 'integer >= 1', actual: summarize(doc.revision, 40) });
  }
  checkText(doc.title, 'title', sink, undefined, false);
  checkText(doc.description, 'description', sink, undefined, false);

  const pkgId = typeof doc.packageId === 'string' ? doc.packageId : '';
  const pkgRev = typeof doc.revision === 'number' ? doc.revision : -1;

  // Count limits.
  const courses = expectArray(doc.courses, 'courses', sink);
  const objectives = expectArray(doc.objectives, 'objectives', sink);
  const lessons = expectArray(doc.lessons, 'lessons', sink);
  const components = expectArray(doc.components, 'components', sink);
  const resources = doc.resources === undefined ? [] : expectArray(doc.resources, 'resources', sink);
  const countChecks: Array<[string, unknown[], number]> = [
    ['courses', courses, limits.maxCourses],
    ['objectives', objectives, limits.maxObjectives],
    ['lessons', lessons, limits.maxLessons],
    ['components', components, limits.maxComponents],
    ['resources', resources, limits.maxResources],
  ];
  for (const [name, arr, max] of countChecks) {
    if (arr.length > max) sink.error('PKG_LIMIT_EXCEEDED', name, `${name} count ${arr.length} exceeds limit ${max}.`, { expected: `<= ${max}`, actual: String(arr.length) });
  }
  // Global (package-wide) module and chapter ceilings — not per-course/per-module.
  const totalModules = countModules(courses);
  const totalChapters = countChapters(courses);
  if (totalModules > limits.maxModules) {
    sink.error('PKG_LIMIT_EXCEEDED', 'courses', `Total module count ${totalModules} exceeds package limit ${limits.maxModules}.`, { expected: `<= ${limits.maxModules}`, actual: String(totalModules) });
  }
  if (totalChapters > limits.maxChapters) {
    sink.error('PKG_LIMIT_EXCEEDED', 'courses', `Total chapter count ${totalChapters} exceeds package limit ${limits.maxChapters}.`, { expected: `<= ${limits.maxChapters}`, actual: String(totalChapters) });
  }
  if (!courses.length) sink.warn('PKG_NO_COURSES', 'courses', 'Package declares no courses; lesson placement cannot resolve.');
  if (!lessons.length) sink.warn('PKG_NO_LESSONS', 'lessons', 'Package declares no lessons.');

  courses.forEach((c, i) => validateV2Course(c, `courses[${i}]`, ctx));
  objectives.forEach((o, i) => validateV2Objective(o, `objectives[${i}]`, ctx));
  lessons.forEach((l, i) => validateV2Lesson(l, `lessons[${i}]`, ctx, { packageId: pkgId, revision: pkgRev }));
  components.forEach((c, i) => validateV2Component(c, `components[${i}]`, ctx));
  resources.forEach((r, i) => validateV2Resource(r, `resources[${i}]`, ctx, pkgId, pkgRev));
  validateV2Extensions(doc.extensions, ctx);

  validateV2CrossReferences(doc, ctx);

  // Engine/capability report.
  const engines = engineReport(input);

  sink.issues.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code) || (a.entityId ?? '').localeCompare(b.entityId ?? ''));

  return {
    ok: !sink.issues.some((i) => i.severity === 'error'),
    contract: 'v2',
    schemaVersion: PACKAGE_V2_SCHEMA_VERSION,
    packageId: pkgId || undefined,
    revision: Number.isInteger(pkgRev) && pkgRev > 0 ? pkgRev : undefined,
    issues: sink.issues,
    counts: {
      courses: courses.length,
      modules: countModules(courses),
      chapters: countChapters(courses),
      lessons: lessons.length,
      objectives: objectives.length,
      components: components.length,
      resources: resources.length,
      extensions: countExtensions(doc.extensions),
    },
    engines,
    limits: limits as unknown as Record<string, number | boolean>,
  };
}

// ─── Reporting helpers ────────────────────────────────────────────────────────

function engineReport(input: unknown): Array<{ capability: string; available: boolean }> {
  // Notebook implements the question and activity engines deterministically.
  // Presentation/simulation-style capabilities have no runtime and are reported
  // unavailable so consumers can render honest unavailable-cards.
  const capabilities = new Set<string>(['questionEngine', 'activityEngine']);
  const doc = input as any | undefined;
  const lessons = Array.isArray(doc?.lessons) ? (doc.lessons as any[]) : [];
  for (const l of lessons) {
    for (const cap of (l.requiredEngineCapabilities as string[] | undefined) ?? []) capabilities.add(cap);
  }
  const components = Array.isArray(doc?.components) ? (doc.components as any[]) : [];
  for (const c of components) {
    const req = c.engineRequirements as any | undefined;
    if (req) for (const [k, v] of Object.entries(req)) if (v === true) capabilities.add(k);
  }
  const knownAvailable = new Set(['questionEngine', 'activityEngine']);
  return [...capabilities].sort().map((capability) => ({ capability, available: knownAvailable.has(capability) }));
}

function countEntities(input: unknown) {
  const doc = input as any | undefined;
  const lessons = Array.isArray(doc?.lessons) ? doc.lessons.length : 0;
  const components = Array.isArray(doc?.components) ? doc.components.length : 0;
  const resources = Array.isArray(doc?.resources) ? doc.resources.length : 0;
  return { courses: 0, modules: 0, chapters: 0, lessons, objectives: 0, components, resources, extensions: 0 };
}

function countModules(courses: unknown[]): number {
  let n = 0;
  for (const c of courses) if (c && typeof c === 'object') n += ((c as any).modules as unknown[] | undefined)?.length ?? 0;
  return n;
}
function countChapters(courses: unknown[]): number {
  let n = 0;
  for (const c of courses) {
    if (!c || typeof c !== 'object') continue;
    for (const m of ((c as any).modules as any[] | undefined) ?? []) {
      if (m && typeof m === 'object') n += ((m as any).chapters as unknown[] | undefined)?.length ?? 0;
    }
  }
  return n;
}
function countExtensions(ext: unknown): number {
  if (!ext || typeof ext !== 'object' || Array.isArray(ext)) return 0;
  let n = 0;
  for (const v of Object.values(ext as any)) if (Array.isArray(v)) n += v.length;
  return n;
}
