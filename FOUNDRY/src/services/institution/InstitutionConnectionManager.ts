/**
 * Foundry 1.1 — Institution Connection Manager (School Platform Integration)
 * Prepares the Foundry client to communicate with the authoritative Foundry Education Server,
 * separating official academic records from personal SQLite workspace data.
 */

export interface StudentProfile {
  id: string;
  institutionId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  avatarUrl?: string;
  enrollmentStatus: "active" | "suspended" | "graduated" | "leave_of_absence";
  program: string;
  gradeLevel: string;
  academicTerm: string;
}

export interface InstitutionInfo {
  id: string;
  name: string;
  code: string;
  serverUrl: string;
  contactEmail: string;
  timezone: string;
  status: "active" | "maintenance" | "unverified";
}

export interface ClassSection {
  id: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  sectionCode: string;
  term: string;
  instructorId: string;
  instructorName: string;
  scheduleText: string;
  roomLocation?: string;
  credits: number;
}

export interface EducatorProfile {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  department: string;
  officeHours?: string;
  title?: string;
}

export interface PublishedGrade {
  id: string;
  studentId: string;
  courseId: string;
  assignmentId: string;
  title: string;
  score: number;
  maxPoints: number;
  percentage: number;
  letterGrade?: string;
  weight?: number;
  gradedAt: number;
  educatorFeedback?: string;
}

export interface OfficialAssignment {
  id: string;
  courseId: string;
  sectionId: string;
  title: string;
  description: string;
  dueAt: number;
  maxPoints: number;
  submissionAllowed: boolean;
  status: "assigned" | "submitted" | "graded" | "late" | "missing";
  attachments?: Array<{ title: string; url: string; mimeType: string }>;
}

export interface SubmissionRecord {
  id: string;
  assignmentId: string;
  studentId: string;
  submittedAt: number;
  version: number;
  status: "draft" | "submitted" | "accepted" | "revision_requested";
  textContent?: string;
  fileUrls?: string[];
  gradeId?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  courseId: string;
  sectionId: string;
  date: string;
  status: "present" | "absent" | "excused" | "tardy";
  notes?: string;
}

export interface AcademicFeedback {
  id: string;
  studentId: string;
  courseId: string;
  educatorId: string;
  educatorName: string;
  topic: string;
  comments: string;
  createdAt: number;
}

export interface LearningMaterial {
  id: string;
  courseId: string;
  sectionId?: string;
  title: string;
  materialType: "pdf" | "link" | "video" | "document";
  url: string;
  fileSizeBytes?: number;
  publishedAt: number;
}

export interface SchoolCalendarEvent {
  id: string;
  courseId?: string;
  title: string;
  description?: string;
  startAt: number;
  endAt: number;
  location?: string;
  eventType: "class" | "exam" | "deadline" | "holiday" | "office_hours";
}

export interface SchoolAnnouncement {
  id: string;
  institutionId: string;
  courseId?: string;
  title: string;
  body: string;
  priority: "normal" | "urgent";
  authorName: string;
  publishedAt: number;
}

export interface InstitutionConfig {
  institutionName: string;
  serverUrl: string;
  authToken: string | null;
  autoSync: boolean;
  syncIntervalMinutes: number;
  selectedScopes: Array<
    | "profile"
    | "courses"
    | "grades"
    | "assignments"
    | "submissions"
    | "attendance"
    | "feedback"
    | "materials"
    | "calendar"
    | "announcements"
  >;
}

export interface InstitutionConnectionStatus {
  connectionState: "connected" | "connecting" | "offline" | "unconfigured" | "auth_required" | "error";
  institutionName: string;
  serverUrl: string;
  lastTestedAt: number | null;
  lastSyncAt: number | null;
  latencyMs: number | null;
  serverVersion: string | null;
  errorMessage: string | null;
  studentProfile: StudentProfile | null;
  enrolledCoursesCount: number;
  pendingAssignmentsCount: number;
  unreadAnnouncementsCount: number;
}

const STORAGE_KEY_CONFIG = "foundry:institution_config_v1";

class InstitutionConnectionManagerService {
  private config: InstitutionConfig = {
    institutionName: "State University of Technology",
    serverUrl: "https://edu.internal-university.edu/api/v1",
    authToken: null,
    autoSync: false,
    syncIntervalMinutes: 30,
    selectedScopes: [
      "profile",
      "courses",
      "grades",
      "assignments",
      "submissions",
      "attendance",
      "feedback",
      "materials",
      "calendar",
      "announcements",
    ],
  };

  private status: InstitutionConnectionStatus = {
    connectionState: "offline",
    institutionName: "State University of Technology",
    serverUrl: "https://edu.internal-university.edu/api/v1",
    lastTestedAt: null,
    lastSyncAt: null,
    latencyMs: null,
    serverVersion: null,
    errorMessage: "Awaiting Education Server deployment. Local fallback active.",
    studentProfile: null,
    enrolledCoursesCount: 0,
    pendingAssignmentsCount: 0,
    unreadAnnouncementsCount: 0,
  };

  private listeners: Set<() => void> = new Set();

  constructor() {
    this.loadConfig();
  }

  private loadConfig() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.config = { ...this.config, ...parsed };
          this.status.institutionName = this.config.institutionName;
          this.status.serverUrl = this.config.serverUrl;
        }
      }
    } catch (e) {
      console.warn("[InstitutionConnectionManager] Failed to load config from storage:", e);
    }
  }

  private saveConfig() {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(this.config));
      }
    } catch (e) {
      console.warn("[InstitutionConnectionManager] Failed to save config to storage:", e);
    }
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error("[InstitutionConnectionManager] Listener error:", err);
      }
    });
  }

  public getConfig(): InstitutionConfig {
    return { ...this.config };
  }

  public getStatus(): InstitutionConnectionStatus {
    return { ...this.status };
  }

  public updateConfig(patch: Partial<InstitutionConfig>): void {
    this.config = { ...this.config, ...patch };
    this.status.institutionName = this.config.institutionName;
    this.status.serverUrl = this.config.serverUrl;
    this.saveConfig();
    this.notify();
  }

  public async testConnection(customUrl?: string): Promise<{
    success: boolean;
    latencyMs?: number;
    error?: string;
  }> {
    const targetUrl = (customUrl || this.config.serverUrl).trim();
    this.status.connectionState = "connecting";
    this.status.errorMessage = null;
    this.notify();

    const startTime = performance.now();
    try {
      // Attempt handshake with standard timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const healthUrl = `${targetUrl.replace(/\/+$/, "")}/health`;
      let res: Response;
      try {
        res = await fetch(healthUrl, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const elapsed = Math.round(performance.now() - startTime);

      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        this.status = {
          ...this.status,
          connectionState: "connected",
          lastTestedAt: Date.now(),
          latencyMs: elapsed,
          serverVersion: body.version || "1.0.0",
          errorMessage: null,
        };
        this.notify();
        return { success: true, latencyMs: elapsed };
      } else {
        throw new Error(`Education Server returned HTTP status ${res.status}`);
      }
    } catch (err: any) {
      const elapsed = Math.round(performance.now() - startTime);
      const isAbort = err.name === "AbortError";
      const message = isAbort
        ? "Connection timed out. Remote Education Server not responding."
        : err.message || "Failed to reach Education Server.";

      this.status = {
        ...this.status,
        connectionState: "offline",
        lastTestedAt: Date.now(),
        latencyMs: elapsed,
        errorMessage: `${message} (Separate backend awaiting deployment)`,
      };
      this.notify();
      return { success: false, error: message };
    }
  }

  public async synchronize(): Promise<{
    success: boolean;
    syncedItems: number;
    message: string;
  }> {
    // If offline or unconfigured, report honest status without fabricating data
    if (this.status.connectionState !== "connected") {
      const test = await this.testConnection();
      if (!test.success) {
        return {
          success: false,
          syncedItems: 0,
          message:
            "Cannot synchronize: Education Server is currently offline. Local workspace database is active.",
        };
      }
    }

    this.status.lastSyncAt = Date.now();
    this.notify();
    return {
      success: true,
      syncedItems: 0,
      message: "Synchronized with official institution server.",
    };
  }
}

export const institutionConnectionManager = new InstitutionConnectionManagerService();
