/**
 * Foundry Stage 3 — Synchronization Manager
 * Coordinates real Google Workspace API synchronization with SQLite external-record deduplication.
 * Strictly isolates Fall 2026 synthetic demo data (isDemo / demo_*) from real Google Workspace accounts.
 */
import { googleOAuthManager } from "../google/GoogleOAuthManager";
import { googleWorkspaceService, AcademicEmailSummary, GoogleDriveFile } from "../google/GoogleWorkspaceService";
import { sharedDatabaseClient } from "../data/SharedDatabaseClient";
import { knowledgeBaseManager } from "../knowledge/KnowledgeBaseManager";
import { eventBus, FOUNDRY_EVENTS } from "../EventBus";

export type SyncStatus =
  | "not_connected"
  | "available"
  | "pending"
  | "processing"
  | "synchronized"
  | "outdated"
  | "conflict"
  | "auth_expired"
  | "denied"
  | "failed";

export interface SyncTarget {
  id: string;
  name: string;
  provider: "google" | "local" | "sqlite";
  type: "document" | "course" | "assignment" | "calendar" | "tasks" | "gmail";
  status: SyncStatus;
  lastSyncedAt?: number;
  revision: number;
  itemCount?: number;
  error?: string;
}

export interface SyncedWorkspaceCache {
  accountEmail: string | null;
  lastSyncedAt: number | null;
  calendarEvents: any[];
  tasks: any[];
  classroomCourses: any[];
  classroomCourseWork: any[];
  classroomMaterials: any[];
  classroomAnnouncements: any[];
  driveFiles: GoogleDriveFile[];
  academicEmails: AcademicEmailSummary[];
}

export class SynchronizationManager {
  private targets: Map<string, SyncTarget> = new Map([
    [
      "sync_academic_courses",
      {
        id: "sync_academic_courses",
        name: "Academic Courses & Context",
        provider: "sqlite",
        type: "course",
        status: "synchronized",
        lastSyncedAt: Date.now(),
        revision: 1,
      },
    ],
    [
      "sync_knowledge_base",
      {
        id: "sync_knowledge_base",
        name: "Knowledge Base Documents",
        provider: "local",
        type: "document",
        status: "synchronized",
        lastSyncedAt: Date.now(),
        revision: 1,
      },
    ],
    [
      "sync_google_drive",
      {
        id: "sync_google_drive",
        name: "Google Drive Course Files",
        provider: "google",
        type: "document",
        status: "available",
        revision: 1,
      },
    ],
    [
      "sync_google_calendar",
      {
        id: "sync_google_calendar",
        name: "Google Calendar Deadlines",
        provider: "google",
        type: "calendar",
        status: "available",
        revision: 1,
      },
    ],
    [
      "sync_google_tasks",
      {
        id: "sync_google_tasks",
        name: "Google Tasks Milestone Sync",
        provider: "google",
        type: "tasks",
        status: "available",
        revision: 1,
      },
    ],
    [
      "sync_google_classroom",
      {
        id: "sync_google_classroom",
        name: "Google Classroom Coursework (Read-Only)",
        provider: "google",
        type: "assignment",
        status: "available",
        revision: 1,
      },
    ],
    [
      "sync_google_gmail",
      {
        id: "sync_google_gmail",
        name: "Gmail Academic Reminders (Read-Only)",
        provider: "google",
        type: "gmail",
        status: "available",
        revision: 1,
      },
    ],
  ]);

  private cache: SyncedWorkspaceCache = {
    accountEmail: null,
    lastSyncedAt: null,
    calendarEvents: [],
    tasks: [],
    classroomCourses: [],
    classroomCourseWork: [],
    classroomMaterials: [],
    classroomAnnouncements: [],
    driveFiles: [],
    academicEmails: [],
  };

  constructor() {
    googleOAuthManager.subscribe((state) => {
      if (!state.connected || !state.verified) {
        this.cache = {
          accountEmail: null,
          lastSyncedAt: null,
          calendarEvents: [],
          tasks: [],
          classroomCourses: [],
          classroomCourseWork: [],
          classroomMaterials: [],
          classroomAnnouncements: [],
          driveFiles: [],
          academicEmails: [],
        };
      } else {
        this.cache.accountEmail = state.email;
      }
    });
  }

  public getWorkspaceCache(): SyncedWorkspaceCache {
    return { ...this.cache };
  }

  public getTargets(): SyncTarget[] {
    const gState = googleOAuthManager.getState();
    const isGoogleConnected = gState.connected && gState.verified;
    return Array.from(this.targets.values()).map((t) => {
      if (t.provider === "google" && !isGoogleConnected) {
        return { ...t, status: gState.tokenExpired ? "auth_expired" : "not_connected" };
      }
      return { ...t };
    });
  }

  private async upsertDeduplicatedRecord(params: {
    provider: string;
    accountEmail: string;
    externalId: string;
    localTable: string;
    localId: string;
    courseId?: string | null;
    kind: string;
    checksum?: string;
    metadata?: Record<string, any>;
  }): Promise<any> {
    try {
      const resp = await fetch("/api/sync/external-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(params),
      });
      if (resp.ok) {
        const data = await resp.json();
        return data.record;
      }
    } catch {}
    return null;
  }

  private async getExistingExternalMap(provider: string, accountEmail: string): Promise<Map<string, any>> {
    const map = new Map<string, any>();
    try {
      const resp = await fetch(
        `/api/sync/external-records?provider=${encodeURIComponent(provider)}&accountEmail=${encodeURIComponent(
          accountEmail
        )}`
      );
      if (resp.ok) {
        const data = await resp.json();
        for (const r of data.records || []) {
          map.set(r.externalId, r);
        }
      }
    } catch {}
    return map;
  }

  public async syncAllGoogleTargets(): Promise<{
    ok: boolean;
    results: Array<{ targetId: string; ok: boolean; status: SyncStatus; count?: number; error?: string }>;
    cache: SyncedWorkspaceCache;
  }> {
    const gState = googleOAuthManager.getState();
    if (!gState.connected || !gState.verified) {
      return {
        ok: false,
        results: [
          {
            targetId: "google",
            ok: false,
            status: gState.tokenExpired ? "auth_expired" : "not_connected",
            error: "Google account is not connected and verified.",
          },
        ],
        cache: this.getWorkspaceCache(),
      };
    }

    const ids = [
      "sync_google_calendar",
      "sync_google_tasks",
      "sync_google_classroom",
      "sync_google_drive",
      "sync_google_gmail",
    ];
    const results = [];
    for (const id of ids) {
      const res = await this.syncTarget(id);
      results.push({ targetId: id, ...res });
    }
    this.cache.lastSyncedAt = Date.now();
    return {
      ok: results.some((r) => r.ok),
      results,
      cache: this.getWorkspaceCache(),
    };
  }

  /**
   * Perform real Google Workspace synchronization with SQLite deduplication.
   */
  public async syncTarget(
    targetId: string
  ): Promise<{ ok: boolean; status: SyncStatus; count?: number; error?: string }> {
    const target = this.targets.get(targetId);
    if (!target) return { ok: false, status: "failed", error: "Target not found" };

    if (target.provider === "sqlite" || target.provider === "local") {
      await sharedDatabaseClient.fetchSimulationState(undefined, true);
      target.status = "synchronized";
      target.lastSyncedAt = Date.now();
      target.revision += 1;
      return { ok: true, status: "synchronized" };
    }

    const gState = googleOAuthManager.getState();
    if (!gState.connected || !gState.verified || !gState.email) {
      target.status = gState.tokenExpired ? "auth_expired" : "not_connected";
      target.error = "Google account is not connected and verified.";
      return { ok: false, status: target.status, error: target.error };
    }

    const accountEmail = gState.email;
    target.status = "processing";
    let syncedCount = 0;

    try {
      if (targetId === "sync_google_drive") {
        if (!googleOAuthManager.isServiceAuthorized("drive")) {
          target.status = "denied";
          target.error = "Google Drive permission not granted.";
          return { ok: false, status: "denied", error: target.error };
        }
        const res = await googleWorkspaceService.searchDriveFiles("");
        if (!res.ok) throw new Error(res.error || "Drive sync failed");
        this.cache.driveFiles = res.files;
        const existingMap = await this.getExistingExternalMap("google_drive", accountEmail);
        for (const f of res.files.slice(0, 15)) {
          const prev = existingMap.get(f.id);
          await this.upsertDeduplicatedRecord({
            provider: "google_drive",
            accountEmail,
            externalId: f.id,
            localTable: "documents",
            localId: prev?.localId || `gdoc_${f.id}`,
            kind: "drive_file",
            checksum: f.modifiedTime || "",
            metadata: { name: f.name, mimeType: f.mimeType, webViewLink: f.webViewLink },
          });
          syncedCount += 1;
        }
      } else if (targetId === "sync_google_calendar") {
        if (!googleOAuthManager.isServiceAuthorized("calendar")) {
          target.status = "denied";
          target.error = "Google Calendar permission not granted.";
          return { ok: false, status: "denied", error: target.error };
        }
        const res = await googleWorkspaceService.listCalendarEvents(25);
        if (!res.ok) throw new Error(res.error || "Calendar sync failed");
        this.cache.calendarEvents = res.events;
        const existingMap = await this.getExistingExternalMap("google_calendar", accountEmail);
        for (const ev of res.events) {
          const prev = existingMap.get(ev.id);
          await this.upsertDeduplicatedRecord({
            provider: "google_calendar",
            accountEmail,
            externalId: ev.id,
            localTable: "calendar_events",
            localId: prev?.localId || `gcal_${ev.id}`,
            kind: "calendar_event",
            checksum: ev.updated || ev.etag || "",
            metadata: {
              summary: ev.summary,
              start: ev.start?.dateTime || ev.start?.date,
              end: ev.end?.dateTime || ev.end?.date,
            },
          });
          syncedCount += 1;
        }
      } else if (targetId === "sync_google_tasks") {
        if (!googleOAuthManager.isServiceAuthorized("tasks")) {
          target.status = "denied";
          target.error = "Google Tasks permission not granted.";
          return { ok: false, status: "denied", error: target.error };
        }
        const res = await googleWorkspaceService.listTasks("@default", true);
        if (!res.ok) throw new Error(res.error || "Tasks sync failed");
        this.cache.tasks = res.tasks;
        const existingMap = await this.getExistingExternalMap("google_tasks", accountEmail);
        for (const t of res.tasks) {
          if (!t.id || !t.title) continue;
          const prev = existingMap.get(t.id);
          const localId = prev?.localId || `gtask_${accountEmail.replace(/[^a-z0-9]/gi, "_")}_${t.id}`;
          const mappedStatus = t.status === "completed" ? "completed" : "pending";
          const checksum = `${t.title}|${mappedStatus}|${t.due || ""}|${t.updated || ""}`;
          if (!prev || prev.checksum !== checksum) {
            await sharedDatabaseClient.upsertTask({
              id: localId,
              title: t.title,
              status: mappedStatus,
              priority: "medium",
              dueDate: t.due ? String(t.due).slice(0, 10) : undefined,
              isDemo: false,
            } as any);
          }
          await this.upsertDeduplicatedRecord({
            provider: "google_tasks",
            accountEmail,
            externalId: t.id,
            localTable: "tasks",
            localId,
            kind: "task",
            checksum,
            metadata: { title: t.title, status: mappedStatus, due: t.due },
          });
          syncedCount += 1;
        }
      } else if (targetId === "sync_google_classroom") {
        if (!googleOAuthManager.isServiceAuthorized("classroom")) {
          target.status = "denied";
          target.error = "Google Classroom permission not granted.";
          return { ok: false, status: "denied", error: target.error };
        }
        const res = await googleWorkspaceService.fetchAllStudentClassroomData();
        if (!res.ok) throw new Error(res.error || "Classroom sync failed");
        this.cache.classroomCourses = res.courses;
        this.cache.classroomCourseWork = res.courseWork;
        this.cache.classroomMaterials = res.materials;
        this.cache.classroomAnnouncements = res.announcements;
        const existingMap = await this.getExistingExternalMap("google_classroom", accountEmail);
        for (const cw of res.courseWork) {
          if (!cw.id) continue;
          const prev = existingMap.get(cw.id);
          const dueStr = cw.dueDate
            ? `${cw.dueDate.year}-${String(cw.dueDate.month).padStart(2, "0")}-${String(cw.dueDate.day).padStart(2, "0")}`
            : "";
          await this.upsertDeduplicatedRecord({
            provider: "google_classroom",
            accountEmail,
            externalId: cw.id,
            localTable: "classroom_coursework",
            localId: prev?.localId || `gcw_${cw.id}`,
            courseId: cw.courseId,
            kind: "coursework",
            checksum: cw.updateTime || cw.title,
            metadata: {
              title: cw.title,
              courseName: cw.courseName,
              dueDate: dueStr,
              alternateLink: cw.alternateLink,
              readOnly: true,
            },
          });
          syncedCount += 1;
        }
      } else if (targetId === "sync_google_gmail") {
        if (!googleOAuthManager.isServiceAuthorized("gmail")) {
          target.status = "denied";
          target.error = "Gmail read-only permission not granted.";
          return { ok: false, status: "denied", error: target.error };
        }
        const res = await googleWorkspaceService.listAcademicEmails();
        if (!res.ok) throw new Error(res.error || "Gmail sync failed");
        this.cache.academicEmails = res.messages;
        syncedCount = res.messages.length;
      }

      target.status = "synchronized";
      target.lastSyncedAt = Date.now();
      target.revision += 1;
      target.itemCount = syncedCount;
      target.error = undefined;

      await fetch("/api/sync/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: target.type,
          targetId: target.id,
          provider: target.provider,
          action: "sync",
          status: "synchronized",
          details: { revision: target.revision, count: syncedCount, accountEmail },
        }),
      }).catch(() => {});

      eventBus.emit(
        FOUNDRY_EVENTS.STORAGE_STATE_CHANGED,
        { targetId, revision: target.revision, count: syncedCount },
        "sync-manager"
      );
      return { ok: true, status: "synchronized", count: syncedCount };
    } catch (e: any) {
      target.status = "failed";
      target.error = e?.message || "Synchronization failed";
      return { ok: false, status: "failed", error: target.error };
    }
  }

  /**
   * Import an authorized Google Drive/Doc/Sheet/Slides file into Knowledge Base with deduplication.
   */
  public async importDriveFileToKnowledgeBase(
    fileId: string,
    courseId?: string | null
  ): Promise<{ ok: boolean; document?: any; text?: string; name?: string; error?: string }> {
    const gState = googleOAuthManager.getState();
    if (!gState.connected || !gState.verified || !gState.email) {
      return { ok: false, error: "AUTH_REQUIRED: Connect and verify Google account first." };
    }
    const exp = await googleWorkspaceService.exportDriveFileText(fileId);
    if (!exp.ok || !exp.text) {
      return { ok: false, error: exp.error || "Unable to extract text from Drive file." };
    }

    const sourceType =
      exp.mimeType === "application/vnd.google-apps.document"
        ? "google_docs"
        : exp.mimeType === "application/vnd.google-apps.presentation"
        ? "google_slides"
        : exp.mimeType === "application/vnd.google-apps.spreadsheet"
        ? "google_sheets"
        : "google_drive";

    const imported = await knowledgeBaseManager.importDocument({
      name: exp.name || "Google Workspace File",
      content: exp.text,
      sourceType,
      mimeType: exp.mimeType || "text/plain",
      courseId: courseId || null,
      tags: ["google_workspace", "imported"],
    });

    if (!imported.success || !imported.document) {
      return { ok: false, error: imported.error || "Knowledge Base import failed." };
    }

    await this.upsertDeduplicatedRecord({
      provider: "google_drive",
      accountEmail: gState.email,
      externalId: fileId,
      localTable: "documents",
      localId: imported.document.id,
      courseId: courseId || null,
      kind: sourceType,
      metadata: { name: exp.name, webViewLink: exp.webViewLink },
    });

    return { ok: true, document: imported.document, text: exp.text, name: exp.name };
  }

  public detectConflict(localRevision: number, remoteRevision: number): boolean {
    return remoteRevision > localRevision + 1;
  }
}

export const synchronizationManager = new SynchronizationManager();
