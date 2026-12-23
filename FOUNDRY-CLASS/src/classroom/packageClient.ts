/**
 * Phase 3 — typed read-only client for the FOUNDRY student package API.
 *
 * Transport: same-origin `/slate-api` proxy → Slate host academic read proxy →
 * FOUNDRY `/api/academic/student/*`. HTTP only — this module never opens
 * SQLite and never trusts client-supplied identity; the server derives the
 * student from deployment configuration.
 *
 * The client validates response *shape* (ok flag + expected collections) and
 * normalizes them into typed results. It deliberately does not re-implement
 * package-contract business validation — the server already applied the v2
 * contract at import time.
 */
import type { EducationalPackageV2 } from '@shared-engines/packageContractV2';

export const STUDENT_PACKAGE_API_BASE = '/slate-api/api/education/academic/student';

export interface StudentPackageSummary {
  packageId: string;
  currentRevision: number;
  schemaVersion: string;
  title: string | null;
  description: string | null;
  courses: Array<{ courseId: string; title: string | null }>;
}

export interface StudentCourseSummary {
  packageId: string;
  packageCourseId: string;
  courseId: string;
  revision: number;
  title: string | null;
  description: string | null;
}

export interface StudentPackageStructure {
  packageId: string;
  currentRevision: number;
  package: EducationalPackageV2;
}

export type PackageClientErrorKind =
  | 'network'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'invalid-response'
  | 'cancelled'
  | 'server';

export class PackageClientError extends Error {
  readonly kind: PackageClientErrorKind;
  readonly status?: number;
  readonly code?: string;
  constructor(kind: PackageClientErrorKind, message: string, status?: number, code?: string) {
    super(message);
    this.name = 'PackageClientError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export interface PackageClientOptions {
  apiBase?: string;
  fetchImpl?: typeof fetch;
  /** Per-request timeout in ms. Default 8000. */
  timeoutMs?: number;
}

export interface PackageClient {
  listPackages(signal?: AbortSignal): Promise<StudentPackageSummary[]>;
  listCourses(signal?: AbortSignal): Promise<StudentCourseSummary[]>;
  getStructure(packageId: string, courseId?: string, signal?: AbortSignal): Promise<StudentPackageStructure>;
}

const DEFAULT_TIMEOUT_MS = 8000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorKindForStatus(status: number): PackageClientErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 499) return 'cancelled';
  if (status >= 500) return 'server';
  return 'invalid-response';
}

export function createPackageClient(options: PackageClientOptions = {}): PackageClient {
  const apiBase = (options.apiBase ?? STUDENT_PACKAGE_API_BASE).replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function get(path: string, signal?: AbortSignal): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const onAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) { clearTimeout(timer); throw new PackageClientError('cancelled', 'Package request was cancelled.'); }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    let response: Response;
    try {
      response = await fetchImpl(`${apiBase}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof PackageClientError) throw error;
      if (timedOut) throw new PackageClientError('network', 'Package request timed out.');
      if (signal?.aborted || controller.signal.aborted) throw new PackageClientError('cancelled', 'Package request was cancelled.');
      throw new PackageClientError('network', `Package request failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    let body: unknown = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok) {
      const code = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
      const message = isRecord(body) && typeof body.error === 'string' ? body.error : `Package request failed (HTTP ${response.status}).`;
      throw new PackageClientError(errorKindForStatus(response.status), message, response.status, code);
    }
    if (!isRecord(body) || body.ok !== true) {
      throw new PackageClientError('invalid-response', 'Package API returned an invalid response envelope.', response.status);
    }
    return body;
  }

  return {
    async listPackages(signal) {
      const body = await get('/packages', signal);
      const packages = (body as Record<string, unknown>).packages;
      if (!Array.isArray(packages)) throw new PackageClientError('invalid-response', 'Package list response is missing the packages array.');
      return packages as StudentPackageSummary[];
    },
    async listCourses(signal) {
      const body = await get('/courses', signal);
      const courses = (body as Record<string, unknown>).courses;
      if (!Array.isArray(courses)) throw new PackageClientError('invalid-response', 'Course list response is missing the courses array.');
      return courses as StudentCourseSummary[];
    },
    async getStructure(packageId, courseId, signal) {
      const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
      const body = await get(`/packages/${encodeURIComponent(packageId)}/structure${qs}`, signal);
      const record = body as Record<string, unknown>;
      const pkg = record.package;
      if (typeof record.packageId !== 'string' || typeof record.currentRevision !== 'number' || !isRecord(pkg)) {
        throw new PackageClientError('invalid-response', 'Package structure response is missing required fields.');
      }
      return {
        packageId: record.packageId,
        currentRevision: record.currentRevision,
        package: pkg as unknown as EducationalPackageV2,
      };
    },
  };
}
