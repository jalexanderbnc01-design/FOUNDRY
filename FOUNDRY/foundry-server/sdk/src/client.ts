/**
 * Foundry Shared SDK — Unified Education Server API Client (ES-F02)
 * Zero-dependency browser & Node.js client supporting:
 * - Administration Portal (`foundry-administration-portal`)
 * - Educator Portal (`foundry-educator-portal`)
 * - Foundry School Platform (`foundry-school-platform`)
 *
 * Security notes:
 * - Holds tokens purely in memory; host applications control persistence callbacks.
 * - Contains zero embedded API keys, client secrets, or demo credentials.
 */
import {
  FoundryApiError,
  FoundryCancelledError,
  FoundryNetworkError,
  FoundryTimeoutError,
} from "./errors.js";
import {
  validateAssignmentPayload,
  validateGradeEntryPayload,
  validateHandshakeResponse,
  validateInstitutionPayload,
  validateLoginResponse,
  validateSyncPullResponse,
  validateUserPayload,
} from "./schemas.js";
import type {
  AssignmentSummary,
  AuthTokens,
  CapabilityDescriptor,
  FoundryApplicationId,
  FoundryClientConfig,
  FoundryUser,
  GradeEntrySummary,
  HandshakeResponse,
  InstitutionSummary,
  LoginResponse,
  PaginationQuery,
  RequestOptions,
  SyncPullResponse,
} from "./types.js";

export interface DownloadResult {
  data: ArrayBuffer;
  contentType: string | null;
  contentDisposition: string | null;
}

export class FoundryEducationClient {
  private baseUrl: string;
  private appId?: FoundryApplicationId;
  private timeoutMs: number;
  private accessToken?: string;
  private refreshToken?: string;
  private defaultHeaders: Record<string, string>;
  private fetchImpl: typeof fetch;
  private onTokensUpdated?: (tokens: AuthTokens) => void;
  private onAuthExpired?: () => void;
  private refreshInFlight: Promise<boolean> | null = null;

  constructor(config: FoundryClientConfig) {
    if (!config.baseUrl) {
      throw new Error("FoundryEducationClient requires a valid baseUrl.");
    }
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.appId = config.appId;
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.accessToken = config.accessToken;
    this.refreshToken = config.refreshToken;
    this.defaultHeaders = { ...(config.defaultHeaders || {}) };
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.onTokensUpdated = config.onTokensUpdated;
    this.onAuthExpired = config.onAuthExpired;
  }

  public setBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  public setTokens(tokens: AuthTokens | null): void {
    if (!tokens) {
      this.accessToken = undefined;
      this.refreshToken = undefined;
      return;
    }
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
  }

  public getTokens(): Partial<AuthTokens> {
    return {
      accessToken: this.accessToken,
      refreshToken: this.refreshToken,
    };
  }

  private buildUrl(path: string, query?: PaginationQuery): string {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const prefix = cleanPath.startsWith("/api/v1") || cleanPath === "/health" || cleanPath === "/ready"
      ? ""
      : "/api/v1";
    const url = new URL(`${this.baseUrl}${prefix}${cleanPath}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }

  private mergeSignals(externalSignal?: AbortSignal, timeoutMs?: number): {
    signal: AbortSignal;
    cleanup: () => void;
    didTimeout: () => boolean;
  } {
    const controller = new AbortController();
    let timedOut = false;
    const effectiveTimeout = timeoutMs ?? this.timeoutMs;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    const timer = effectiveTimeout > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, effectiveTimeout)
      : null;

    return {
      signal: controller.signal,
      didTimeout: () => timedOut,
      cleanup: () => {
        if (timer) clearTimeout(timer);
        if (externalSignal) {
          externalSignal.removeEventListener("abort", onExternalAbort);
        }
      },
    };
  }

  private async tryRefreshSession(): Promise<boolean> {
    if (!this.refreshToken) return false;
    if (this.refreshInFlight) return this.refreshInFlight;

    this.refreshInFlight = (async () => {
      try {
        const res = await this.rawFetch<{
          ok: boolean;
          accessToken: string;
          refreshToken: string;
          expiresIn?: number;
        }>("POST", "/auth/refresh", { refreshToken: this.refreshToken }, { skipAuthRefresh: true });

        if (!res?.accessToken || !res?.refreshToken) {
          this.setTokens(null);
          this.onAuthExpired?.();
          return false;
        }
        const nextTokens: AuthTokens = {
          accessToken: res.accessToken,
          refreshToken: res.refreshToken,
          expiresIn: res.expiresIn,
        };
        this.setTokens(nextTokens);
        this.onTokensUpdated?.(nextTokens);
        return true;
      } catch {
        this.setTokens(null);
        this.onAuthExpired?.();
        return false;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  private async rawFetch<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
    isRetryAfterRefresh = false
  ): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...this.defaultHeaders,
      ...(options.headers || {}),
    };
    if (this.appId && !headers["X-Foundry-App"]) {
      headers["X-Foundry-App"] = this.appId;
    }
    if (this.accessToken && !headers.Authorization) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }
    let serializedBody: string | undefined;
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }

    const { signal, cleanup, didTimeout } = this.mergeSignals(options.signal, options.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body: serializedBody,
        signal,
      });

      if (
        response.status === 401 &&
        !isRetryAfterRefresh &&
        !options.skipAuthRefresh &&
        !path.startsWith("/auth/login") &&
        !path.startsWith("/auth/refresh") &&
        !path.startsWith("/auth/logout")
      ) {
        cleanup();
        const refreshed = await this.tryRefreshSession();
        if (refreshed) {
          return this.rawFetch<T>(method, path, body, options, true);
        }
      }

      const contentType = response.headers.get("content-type") || "";
      const parsed = contentType.includes("application/json")
        ? await response.json().catch(() => ({}))
        : await response.text().catch(() => "");

      if (!response.ok) {
        const message =
          typeof parsed === "object" && parsed !== null && "error" in parsed
            ? String((parsed as Record<string, unknown>).error)
            : response.statusText || "Request failed";
        throw new FoundryApiError(response.status, message, parsed);
      }

      return parsed as T;
    } catch (err: unknown) {
      if (err instanceof FoundryApiError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        if (didTimeout()) {
          throw new FoundryTimeoutError(options.timeoutMs ?? this.timeoutMs);
        }
        throw new FoundryCancelledError();
      }
      throw new FoundryNetworkError(
        err instanceof Error ? err.message : "Network request failed",
        err
      );
    } finally {
      cleanup();
    }
  }

  private async rawDownload(
    path: string,
    options: RequestOptions = {},
    isRetryAfterRefresh = false
  ): Promise<DownloadResult> {
    const url = this.buildUrl(path, options.query);
    const headers: Record<string, string> = {
      ...this.defaultHeaders,
      ...(options.headers || {}),
    };
    if (this.appId && !headers["X-Foundry-App"]) {
      headers["X-Foundry-App"] = this.appId;
    }
    if (this.accessToken && !headers.Authorization) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const { signal, cleanup, didTimeout } = this.mergeSignals(options.signal, options.timeoutMs);

    try {
      const response = await this.fetchImpl(url, {
        method: "GET",
        headers,
        signal,
      });

      if (response.status === 401 && !isRetryAfterRefresh && !options.skipAuthRefresh) {
        cleanup();
        const refreshed = await this.tryRefreshSession();
        if (refreshed) {
          return this.rawDownload(path, options, true);
        }
      }

      if (!response.ok) {
        const parsed = await response.json().catch(() => ({ error: response.statusText }));
        throw new FoundryApiError(
          response.status,
          String((parsed as Record<string, unknown>).error || response.statusText),
          parsed
        );
      }

      return {
        data: await response.arrayBuffer(),
        contentType: response.headers.get("content-type"),
        contentDisposition: response.headers.get("content-disposition"),
      };
    } catch (err: unknown) {
      if (err instanceof FoundryApiError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        if (didTimeout()) throw new FoundryTimeoutError(options.timeoutMs ?? this.timeoutMs);
        throw new FoundryCancelledError();
      }
      throw new FoundryNetworkError(err instanceof Error ? err.message : "Download failed", err);
    } finally {
      cleanup();
    }
  }

  // ===========================================================================
  // Resource Namespaces
  // ===========================================================================

  public readonly system = {
    health: (opts?: RequestOptions) => this.rawFetch<Record<string, unknown>>("GET", "/health", undefined, opts),
    ready: (opts?: RequestOptions) => this.rawFetch<Record<string, unknown>>("GET", "/ready", undefined, opts),
    version: (opts?: RequestOptions) => this.rawFetch<Record<string, unknown>>("GET", "/system/version", undefined, opts),
    capabilities: (opts?: RequestOptions) =>
      this.rawFetch<{
        ok: boolean;
        version: string;
        capabilities: Omit<import("./types.js").HandshakePayload["capabilities"], "syncAvailable">;
      }>("GET", "/system/capabilities", undefined, opts),
    handshake: async (appId?: FoundryApplicationId, opts?: RequestOptions): Promise<HandshakeResponse> => {
      const targetApp = appId ?? this.appId;
      const res = await this.rawFetch<unknown>(
        "GET",
        "/system/handshake",
        undefined,
        {
          ...opts,
          query: targetApp ? { ...(opts?.query || {}), appId: targetApp } : opts?.query,
        }
      );
      return validateHandshakeResponse(res);
    },
  };

  public readonly auth = {
    login: async (email: string, password: string, opts?: RequestOptions): Promise<LoginResponse> => {
      const res = await this.rawFetch<unknown>(
        "POST",
        "/auth/login",
        { email, password },
        { ...opts, skipAuthRefresh: true }
      );
      const validated = validateLoginResponse(res);
      this.setTokens({
        accessToken: validated.accessToken,
        refreshToken: validated.refreshToken,
        expiresIn: validated.expiresIn,
      });
      this.onTokensUpdated?.({
        accessToken: validated.accessToken,
        refreshToken: validated.refreshToken,
        expiresIn: validated.expiresIn,
      });
      return validated;
    },
    refresh: async (opts?: RequestOptions): Promise<AuthTokens> => {
      const ok = await this.tryRefreshSession();
      if (!ok || !this.accessToken || !this.refreshToken) {
        throw new FoundryApiError(401, "Session refresh failed");
      }
      void opts;
      return { accessToken: this.accessToken, refreshToken: this.refreshToken };
    },
    logout: async (opts?: RequestOptions): Promise<{ ok: boolean }> => {
      try {
        return await this.rawFetch<{ ok: boolean }>(
          "POST",
          "/auth/logout",
          { refreshToken: this.refreshToken },
          { ...opts, skipAuthRefresh: true }
        );
      } finally {
        this.setTokens(null);
      }
    },
    me: async (opts?: RequestOptions): Promise<{ ok: boolean; user: FoundryUser }> => {
      const res = await this.rawFetch<{ ok: boolean; user: unknown }>("GET", "/auth/me", undefined, opts);
      return { ok: true, user: validateUserPayload(res.user, "auth.me") };
    },
    changePassword: (currentPassword: string, newPassword: string, opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean }>("POST", "/auth/change-password", { currentPassword, newPassword }, opts),
  };

  public readonly institutions = {
    me: async (opts?: RequestOptions): Promise<{ ok: boolean; institution: InstitutionSummary }> => {
      const res = await this.rawFetch<{ ok: boolean; institution: unknown }>("GET", "/institutions/me", undefined, opts);
      return { ok: true, institution: validateInstitutionPayload(res.institution) };
    },
    info: async (opts?: RequestOptions): Promise<{ ok: boolean; institution: InstitutionSummary }> => {
      const res = await this.rawFetch<{ ok: boolean; institution: unknown }>("GET", "/institution/info", undefined, opts);
      return { ok: true, institution: validateInstitutionPayload(res.institution) };
    },
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean; institution: InstitutionSummary }>("GET", `/institutions/${id}`, undefined, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean; institution: InstitutionSummary }>("PATCH", `/institutions/${id}`, data, opts),
    settings: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/institutions/${id}/settings`, undefined, opts),
  };

  public readonly campuses = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/campuses", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/campuses/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/campuses", data, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/campuses/${id}`, data, opts),
    archive: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/campuses/${id}/archive`, undefined, opts),
  };

  public readonly departments = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/departments", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/departments/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/departments", data, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/departments/${id}`, data, opts),
    educators: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/departments/${id}/educators`, undefined, opts),
    assignHead: (id: string, educatorId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/departments/${id}/assign-head`, { educatorId }, opts),
  };

  public readonly students = {
    me: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me", undefined, opts),
    profile: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/student/profile", undefined, opts),
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/students/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/students", data, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/students/${id}`, data, opts),
    updatePreferences: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/students/me/preferences", data, opts),
    archive: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/students/${id}/archive`, undefined, opts),
    restore: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/students/${id}/restore`, undefined, opts),
  };

  public readonly educators = {
    me: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/educators/me", undefined, opts),
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/educators", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/educators/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/educators", data, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/educators/${id}`, data, opts),
    departments: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/educators/${id}/departments`, undefined, opts),
    assignDepartment: (id: string, departmentId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/educators/${id}/departments`, { departmentId }, opts),
  };

  public readonly administrators = {
    me: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/administrators/me", undefined, opts),
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/administrators", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/administrators/${id}`, undefined, opts),
    permissions: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/administrators/${id}/permissions`, undefined, opts),
  };

  public readonly policies = {
    me: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/policies/me", undefined, opts),
    getAcademic: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/policies/academic", undefined, opts),
    updateAcademic: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/policies/academic", data, opts),
    getAi: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/policies/ai", undefined, opts),
    updateAi: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/policies/ai", data, opts),
    getPrivacy: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/policies/privacy", undefined, opts),
    updatePrivacy: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/policies/privacy", data, opts),
  };

  public readonly academicYears = {
    list: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/academic-years", undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/academic-years", data, opts),
  };

  public readonly terms = {
    list: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/terms", undefined, opts),
    active: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/terms/active", undefined, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/terms/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/terms", data, opts),
    listGradingPeriods: (termId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/terms/${termId}/grading-periods`, undefined, opts),
    createGradingPeriod: (termId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/terms/${termId}/grading-periods`, data, opts),
  };

  public readonly programs = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/programs", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/programs/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/programs", data, opts),
    students: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/programs/${id}/students`, undefined, opts),
  };

  public readonly courses = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/courses", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/courses/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/courses", data, opts),
    prerequisites: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/courses/${id}/prerequisites`, undefined, opts),
    addPrerequisite: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/courses/${id}/prerequisites`, data, opts),
    sections: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/courses/${id}/sections`, undefined, opts),
    createSection: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/courses/${id}/sections`, data, opts),
  };

  public readonly sections = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/sections", undefined, { ...opts, query }),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/sections", data, opts),
    educatorClasses: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/educators/me/classes", undefined, opts),
    roster: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${id}/roster`, undefined, opts),
    educators: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${id}/educators`, undefined, opts),
    assignEducator: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${id}/educators`, data, opts),
    unassignEducator: (id: string, educatorId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("DELETE", `/sections/${id}/educators/${educatorId}`, undefined, opts),
  };

  public readonly enrollments = {
    list: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/enrollments", undefined, { ...opts, query }),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/enrollments", data, opts),
    updateStatus: (id: string, status: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/enrollments/${id}`, { status }, opts),
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/enrollments", undefined, opts),
    studentCourses: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/courses", undefined, opts),
  };

  public readonly schedules = {
    list: (sectionId?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/schedules", undefined, {
        ...opts,
        query: sectionId ? { ...(opts?.query || {}), sectionId } : opts?.query,
      }),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/schedules", data, opts),
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/schedule", undefined, opts),
    educatorMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/educators/me/schedule", undefined, opts),
    checkConflicts: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/schedules/check-conflicts", data, opts),
  };

  public readonly curriculum = {
    listCourseModules: (courseId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/courses/${courseId}/curriculum`, undefined, opts),
    createCourseModule: (courseId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/courses/${courseId}/curriculum`, data, opts),
  };

  public readonly assignments = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean; assignments: AssignmentSummary[] }>("GET", "/students/me/assignments", undefined, opts),
    studentDeadlines: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/deadlines", undefined, opts),
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean; assignments: AssignmentSummary[] }>("GET", `/sections/${sectionId}/assignments`, undefined, opts),
    create: async (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) => {
      const res = await this.rawFetch<{ ok: boolean; assignment: unknown }>(
        "POST",
        `/sections/${sectionId}/assignments`,
        data,
        opts
      );
      return { ok: true, assignment: validateAssignmentPayload(res.assignment) };
    },
    get: async (id: string, opts?: RequestOptions) => {
      const res = await this.rawFetch<{ ok: boolean; assignment: unknown }>("GET", `/assignments/${id}`, undefined, opts);
      return { ok: true, assignment: validateAssignmentPayload(res.assignment) };
    },
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/assignments/${id}`, data, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${id}/publish`, undefined, opts),
    close: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${id}/close`, undefined, opts),
    reopen: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${id}/reopen`, undefined, opts),
    archive: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${id}/archive`, undefined, opts),
    grantExtension: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${id}/extensions`, data, opts),
    statistics: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/assignments/${id}/statistics`, undefined, opts),
  };

  public readonly submissions = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/submissions", undefined, opts),
    submit: (assignmentId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assignments/${assignmentId}/submissions`, data, opts),
    listForAssignment: (assignmentId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/assignments/${assignmentId}/submissions`, undefined, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/submissions/${id}`, undefined, opts),
    updateDraft: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/submissions/${id}`, data, opts),
    returnSubmission: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/submissions/${id}/return`, undefined, opts),
    requestRevision: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/submissions/${id}/request-revision`, undefined, opts),
    attempts: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/submissions/${id}/attempts`, undefined, opts),
  };

  public readonly grades = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<{ ok: boolean; grades: GradeEntrySummary[] }>("GET", "/students/me/grades", undefined, opts),
    studentSummary: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/grades/summary", undefined, opts),
    project: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/students/me/grades/projection", data, opts),
    sectionGradebook: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/gradebook`, undefined, opts),
    recordGrade: async (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) => {
      const res = await this.rawFetch<{ ok: boolean; grade: unknown }>("POST", `/sections/${sectionId}/grades`, data, opts);
      return { ok: true, grade: validateGradeEntryPayload(res.grade) };
    },
    publishSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/grades/publish`, undefined, opts),
    get: async (id: string, opts?: RequestOptions) => {
      const res = await this.rawFetch<{ ok: boolean; grade: unknown }>("GET", `/grades/${id}`, undefined, opts);
      return { ok: true, grade: validateGradeEntryPayload(res.grade) };
    },
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/grades/${id}/publish`, undefined, opts),
    correct: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/grades/${id}/correct`, data, opts),
    history: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/grades/${id}/history`, undefined, opts),
    createCategory: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/grading-categories`, data, opts),
    listCategories: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/grading-categories`, undefined, opts),
  };

  public readonly rubrics = {
    list: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/rubrics", undefined, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/rubrics/${id}`, undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/rubrics", data, opts),
    duplicate: (id: string, name?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/rubrics/${id}/duplicate`, { name }, opts),
    evaluateSubmission: (submissionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/submissions/${submissionId}/rubric-evaluation`, data, opts),
    getSubmissionEvaluation: (submissionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/submissions/${submissionId}/rubric-evaluation`, undefined, opts),
  };

  public readonly feedback = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/feedback", undefined, opts),
    listForSubmission: (submissionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/submissions/${submissionId}/feedback`, undefined, opts),
    create: (submissionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/submissions/${submissionId}/feedback`, data, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/feedback/${id}`, data, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/feedback/${id}/publish`, undefined, opts),
  };

  public readonly assessments = {
    listQuestionBanks: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/question-banks", undefined, opts),
    createQuestionBank: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/question-banks", data, opts),
    listQuestions: (bankId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/question-banks/${bankId}/questions`, undefined, opts),
    createQuestion: (bankId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/question-banks/${bankId}/questions`, data, opts),
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/assessments`, undefined, opts),
    create: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/assessments`, data, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/assessments/${id}`, undefined, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessments/${id}/publish`, undefined, opts),
    createAccommodation: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessments/${id}/accommodations`, data, opts),
    startAttempt: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessments/${id}/attempts`, undefined, opts),
    getAttempt: (attemptId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/assessment-attempts/${attemptId}`, undefined, opts),
    submitAttempt: (attemptId: string, responses: unknown[], opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessment-attempts/${attemptId}/submit`, { responses }, opts),
    gradeSubjective: (attemptId: string, subjectiveScore: number, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessment-attempts/${attemptId}/grade-subjective`, { subjectiveScore }, opts),
    publishResults: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/assessments/${id}/publish-results`, undefined, opts),
  };

  public readonly progress = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/progress", undefined, opts),
    sectionProgress: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/progress`, undefined, opts),
    adminAcademicProgress: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/academic-progress", undefined, opts),
  };

  public readonly attendance = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/attendance", undefined, opts),
    studentSummary: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/attendance/summary", undefined, opts),
    listSection: (sectionId: string, date?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/attendance`, undefined, {
        ...opts,
        query: date ? { ...(opts?.query || {}), date } : opts?.query,
      }),
    record: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/attendance`, data, opts),
    bulkRecord: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/attendance/bulk`, data, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/attendance/${id}`, undefined, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/attendance/${id}`, data, opts),
    history: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/attendance/${id}/history`, undefined, opts),
    adminReport: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/attendance/report", undefined, opts),
  };

  public readonly materials = {
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/materials", undefined, opts),
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/materials`, undefined, opts),
    upload: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/materials`, data, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/materials/${id}`, undefined, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/materials/${id}`, data, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/materials/${id}/publish`, undefined, opts),
    unpublish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/materials/${id}/unpublish`, undefined, opts),
    archive: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/materials/${id}/archive`, undefined, opts),
    versions: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/materials/${id}/versions`, undefined, opts),
    download: (id: string, opts?: RequestOptions) =>
      this.rawDownload(`/materials/${id}/download`, opts),
  };

  public readonly media = {
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/media`, undefined, opts),
    register: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/media`, data, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/media/${id}`, undefined, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/media/${id}/publish`, undefined, opts),
    transcript: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/media/${id}/transcript`, undefined, opts),
    captions: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/media/${id}/captions`, undefined, opts),
  };

  public readonly announcements = {
    listInstitution: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/announcements", undefined, opts),
    create: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/announcements", data, opts),
    studentMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/announcements", undefined, opts),
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/announcements`, undefined, opts),
    get: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/announcements/${id}`, undefined, opts),
    update: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/announcements/${id}`, data, opts),
    publish: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/announcements/${id}/publish`, undefined, opts),
    markRead: (id: string, acknowledge = false, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/announcements/${id}/read`, { acknowledge }, opts),
  };

  public readonly calendar = {
    studentMe: (timezone?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/calendar", undefined, {
        ...opts,
        query: timezone ? { ...(opts?.query || {}), timezone } : opts?.query,
      }),
    educatorMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/educators/me/calendar", undefined, opts),
    listSection: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/calendar`, undefined, opts),
    institutionMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/institutions/me/calendar", undefined, opts),
    createEvent: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/calendar/events", data, opts),
    updateEvent: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/calendar/events/${id}`, data, opts),
  };

  public readonly messaging = {
    listConversations: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/conversations", undefined, opts),
    createConversation: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/conversations", data, opts),
    getConversation: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/conversations/${id}`, undefined, opts),
    listMessages: (conversationId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/conversations/${conversationId}/messages`, undefined, opts),
    sendMessage: (conversationId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/conversations/${conversationId}/messages`, data, opts),
    markRead: (conversationId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/conversations/${conversationId}/read`, undefined, opts),
    getAttachment: (attachmentId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/message-attachments/${attachmentId}`, undefined, opts),
    updateCommunicationPolicy: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/admin/communication-policy", data, opts),
  };

  public readonly discussions = {
    listSectionTopics: (sectionId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/sections/${sectionId}/discussions`, undefined, opts),
    createTopic: (sectionId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/sections/${sectionId}/discussions`, data, opts),
    getTopic: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/discussions/${id}`, undefined, opts),
    updateTopic: (id: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", `/discussions/${id}`, data, opts),
    listPosts: (topicId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/discussions/${topicId}/posts`, undefined, opts),
    createPost: (topicId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/discussions/${topicId}/posts`, data, opts),
    moderatePost: (postId: string, reason: string, redactedContent?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/discussion-posts/${postId}/moderate`, { reason, redactedContent }, opts),
  };

  public readonly notifications = {
    list: (unreadOnly = false, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/notifications", undefined, {
        ...opts,
        query: unreadOnly ? { ...(opts?.query || {}), unreadOnly: true } : opts?.query,
      }),
    getPreferences: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/notifications/preferences", undefined, opts),
    updatePreferences: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("PATCH", "/notifications/preferences", data, opts),
    markRead: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/notifications/${id}/read`, undefined, opts),
    getDelivery: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/notifications/${id}/delivery`, undefined, opts),
    dispatch: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/notifications/dispatch", data, opts),
  };

  public readonly studentSupport = {
    listServices: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/support/services", undefined, opts),
    createService: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/support/services", data, opts),
    listProviders: (serviceId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/support/services/${serviceId}/providers`, undefined, opts),
    addProvider: (serviceId: string, data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/support/services/${serviceId}/providers`, data, opts),
    studentAppointments: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/students/me/appointments", undefined, opts),
    requestAppointment: (data: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/support/appointments", data, opts),
    getAppointment: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/support/appointments/${id}`, undefined, opts),
    confirmAppointment: (id: string, providerNotesPrivate?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/support/appointments/${id}/confirm`, { providerNotesPrivate }, opts),
    cancelAppointment: (id: string, reason?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/support/appointments/${id}/cancel`, { reason }, opts),
    rescheduleAppointment: (id: string, scheduledStart: string, scheduledEnd: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/support/appointments/${id}/reschedule`, { scheduledStart, scheduledEnd }, opts),
  };

  public readonly synchronization = {
    pull: async (
      params: { deviceId: string; sinceCursor?: number; limit?: number; entityTypes?: string[] },
      opts?: RequestOptions
    ): Promise<SyncPullResponse> => {
      const res = await this.rawFetch<unknown>("GET", "/sync", undefined, {
        ...opts,
        query: {
          ...(opts?.query || {}),
          deviceId: params.deviceId,
          sinceCursor: params.sinceCursor,
          limit: params.limit,
          entityTypes: params.entityTypes?.join(","),
        },
      });
      return validateSyncPullResponse(res);
    },
    ack: (deviceId: string, cursor: number, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/sync/ack", { deviceId, cursor }, opts),
    pullAllIncremental: async (
      deviceId: string,
      startingCursor = 0,
      entityTypes?: string[],
      opts?: RequestOptions
    ): Promise<{ nextCursor: number; events: SyncPullResponse["sync"]["events"]; revokedSections: string[] }> => {
      let cursor = startingCursor;
      const allEvents: SyncPullResponse["sync"]["events"] = [];
      const revoked = new Set<string>();
      for (let page = 0; page < 25; page++) {
        const res = await this.synchronization.pull(
          { deviceId, sinceCursor: cursor, limit: 100, entityTypes },
          opts
        );
        allEvents.push(...res.sync.events);
        for (const sec of res.sync.revokedSections) revoked.add(sec);
        cursor = res.sync.nextCursor;
        if (!res.sync.hasMore || res.sync.events.length === 0) break;
      }
      if (cursor > startingCursor) {
        await this.synchronization.ack(deviceId, cursor, opts);
      }
      return { nextCursor: cursor, events: allEvents, revokedSections: Array.from(revoked) };
    },
    attemptWorkspacePush: (payload: Record<string, unknown>, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/sync/workspace-push", payload, opts),
    diagnostics: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/sync/diagnostics", undefined, opts),
  };

  public readonly audit = {
    listAdminLogs: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/audit-logs", undefined, { ...opts, query }),
    permissionsMe: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/permissions/me", undefined, opts),
  };

  public readonly admin = {
    dashboard: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/dashboard", undefined, opts),
    users: (query?: PaginationQuery, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/users", undefined, { ...opts, query }),
    user: (id: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", `/admin/users/${id}`, undefined, opts),
    statistics: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/statistics", undefined, opts),
    systemHealth: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/system-health", undefined, opts),
    diagnostics: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/diagnostics", undefined, opts),
    integrityCheck: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/admin/database/integrity-check", undefined, opts),
    optimizeDatabase: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/admin/database/optimize", undefined, opts),
    databaseCapacity: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/database/capacity", undefined, opts),
    listBackups: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("GET", "/admin/database/backups", undefined, opts),
    createBackup: (label?: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/admin/database/backups", { label }, opts),
    verifyBackup: (backupId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/admin/database/backups/${backupId}/verify`, undefined, opts),
    verifyBackupRestore: (backupId: string, opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", `/admin/database/backups/${backupId}/verify-restore`, undefined, opts),
    resetDemo: (opts?: RequestOptions) =>
      this.rawFetch<Record<string, unknown>>("POST", "/admin/demo/reset", undefined, opts),
  };
}
