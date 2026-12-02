/**
 * Foundry Education Server — Stage E Comprehensive Integration & Validation Suite
 * Executes 88 discrete test scenarios (E01–E88) covering:
 * - ES-E01 Attendance Manager
 * - ES-E02 Learning Resource Manager
 * - ES-E03 Educational Media Manager
 * - ES-E04 Announcement Manager
 * - ES-E05 Academic Calendar
 * - ES-E06 Academic Messaging System
 * - ES-E07 Class Discussion Manager
 * - ES-E08 Notification Engine
 * - ES-E09 Student Support Services
 * - ES-E10 Academic Synchronization Service
 * - ES-E11/E12 Cross-Tenant Isolation, Security Guardrails & Ecosystem Verification
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { db } from "../src/database/index.js";
import { runMigrations } from "../src/database/migrations/migrator.js";
import { seedDemoData } from "../src/database/seed/demo_seed.js";
import { createApp } from "../src/app.js";

interface TestStats {
  passed: number;
  failed: number;
  total: number;
}

const stats: TestStats = { passed: 0, failed: 0, total: 0 };

function assert(condition: boolean, testName: string, failureDetail?: string) {
  stats.total++;
  if (condition) {
    stats.passed++;
    console.log(`  ✓ PASS [E${String(stats.total).padStart(2, "0")}]: ${testName}`);
  } else {
    stats.failed++;
    console.error(`  ✗ FAIL [E${String(stats.total).padStart(2, "0")}]: ${testName}`);
    if (failureDetail) {
      console.error(`    Detail: ${failureDetail}`);
    }
  }
}

async function requestHttp(
  server: http.Server,
  method: string,
  reqPath: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; headers: http.IncomingHttpHeaders; data: any; raw: string }> {
  const addr = server.address() as any;
  const port = addr.port;

  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const reqHeaders: Record<string, string> = { ...headers };
    if (payload) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(payload).toString();
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers: reqHeaders,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          let data: any = raw;
          try {
            data = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode || 0, headers: res.headers, data, raw });
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runStageETests() {
  console.log("=================================================");
  console.log("    FOUNDRY EDUCATION SERVER — STAGE E TESTS     ");
  console.log("=================================================");

  // Reset database for clean test fixture
  const dbPath = path.resolve(process.cwd(), "data/foundry_education.db");
  if (fs.existsSync(dbPath)) {
    try {
      fs.unlinkSync(dbPath);
    } catch {}
  }

  await db.initialize();
  await runMigrations();
  await seedDemoData();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    // Login test actors
    const adminLogin = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    const adminToken = adminLogin.data.accessToken;

    const edu1Login = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "prof.chen@example.test",
      password: "EducatorPassword123!",
    });
    const edu1Token = edu1Login.data.accessToken;

    const edu3Login = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "prof.smith@example.test",
      password: "EducatorPassword123!",
    });
    const edu3Token = edu3Login.data.accessToken;

    const stu1Login = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "student.alex@example.test",
      password: "StudentPassword123!",
    });
    const stu1Token = stu1Login.data.accessToken;

    const stu2Login = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "student.2@example.test",
      password: "StudentPassword123!",
    });
    const stu2Token = stu2Login.data.accessToken;

    const nisAdminLogin = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    const nisToken = nisAdminLogin.data.accessToken;

    // =========================================================================
    // 1. ATTENDANCE MANAGER (E01–E08)
    // =========================================================================
    console.log("\n[1] Testing Attendance Manager (ES-E01)...");

    const seedAttCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM attendance_records;");
    const listSecAtt = await requestHttp(server, "GET", "/api/v1/sections/sec_cs101_a/attendance", {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      (seedAttCount?.c || 0) >= 200 && listSecAtt.status === 200 && listSecAtt.data.attendance.length >= 100,
      "E01: Seeded >=200 attendance records and assigned educator retrieves section attendance"
    );

    const recIndiv = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${edu1Token}` },
      {
        studentId: "prof_stu_001",
        attendanceDate: "2026-10-01",
        status: "present",
        notes: "Participated in whiteboard walkthrough",
      }
    );
    assert(
      recIndiv.status === 201 && recIndiv.data.attendance?.status === "present",
      "E02: Educator records individual student attendance"
    );
    const createdAttId = recIndiv.data.attendance?.id;

    const recBulk = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance/bulk",
      { Authorization: `Bearer ${edu1Token}` },
      {
        attendanceDate: "2026-10-02",
        entries: [
          { studentId: "prof_stu_001", status: "late", notes: "Arrived 10 mins late" },
          { studentId: "prof_stu_003", status: "remote", notes: "Joined approved remote stream" },
        ],
      }
    );
    assert(
      recBulk.status === 201 && recBulk.data.count === 2,
      "E03: Educator records bulk classroom attendance"
    );

    const corrAtt = await requestHttp(
      server,
      "PATCH",
      `/api/v1/attendance/${createdAttId}`,
      { Authorization: `Bearer ${edu1Token}` },
      { status: "excused", reason: "Official athletics travel waiver" }
    );
    const histAtt = await requestHttp(server, "GET", `/api/v1/attendance/${createdAttId}/history`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      corrAtt.status === 200 &&
        corrAtt.data.attendance.status === "excused" &&
        histAtt.status === 200 &&
        histAtt.data.history.length >= 1 &&
        histAtt.data.history[0].previousStatus === "present",
      "E04: Attendance correction persists revision history"
    );

    // Unpublished attendance must be hidden from student
    const unpubAtt = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${edu1Token}` },
      {
        studentId: "prof_stu_001",
        attendanceDate: "2026-10-03",
        status: "absent",
        isPublished: false,
      }
    );
    const stuAttList = await requestHttp(server, "GET", "/api/v1/students/me/attendance", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuAttSummary = await requestHttp(server, "GET", "/api/v1/students/me/attendance/summary", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuUnpubGet = await requestHttp(server, "GET", `/api/v1/attendance/${unpubAtt.data.attendance.id}`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuAttList.status === 200 &&
        stuAttSummary.status === 200 &&
        typeof stuAttSummary.data.summary.attendanceRate === "number" &&
        stuUnpubGet.status === 403,
      "E05: Student views own published attendance & summary while unpublished record is blocked"
    );

    const unassignedAtt = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${edu3Token}` },
      { studentId: "prof_stu_001", attendanceDate: "2026-10-04", status: "present" }
    );
    const stuPostAtt = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${stu1Token}` },
      { studentId: "prof_stu_001", attendanceDate: "2026-10-04", status: "present" }
    );
    assert(
      unassignedAtt.status === 403 && stuPostAtt.status === 403,
      "E06: Unassigned educator and student blocked from recording attendance"
    );

    const unenrolledAtt = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${edu1Token}` },
      { studentId: "prof_stu_002", attendanceDate: "2026-10-04", status: "present" }
    );
    const invalidStatusAtt = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/attendance",
      { Authorization: `Bearer ${edu1Token}` },
      { studentId: "prof_stu_001", attendanceDate: "2026-10-04", status: "bogus_status" }
    );
    assert(
      unenrolledAtt.status === 400 && invalidStatusAtt.status === 400,
      "E07: Unenrolled student and invalid attendance status rejected"
    );

    const adminAttReport = await requestHttp(server, "GET", "/api/v1/admin/attendance/report", {
      Authorization: `Bearer ${adminToken}`,
    });
    const stuAttReport = await requestHttp(server, "GET", "/api/v1/admin/attendance/report", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      adminAttReport.status === 200 && adminAttReport.data.report.totalRecords >= 200 && stuAttReport.status === 403,
      "E08: Institution attendance report accessible to admin and blocked for student"
    );

    // =========================================================================
    // 2. LEARNING RESOURCE MANAGER (E09–E18)
    // =========================================================================
    console.log("\n[2] Testing Learning Resource Manager (ES-E02)...");

    const seedResCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM learning_resources;");
    const seedVerCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM resource_versions;");
    assert(
      (seedResCount?.c || 0) >= 30 && (seedVerCount?.c || 0) >= 30,
      "E09: Seeded >=30 learning resources and >=30 version entries"
    );

    const payloadText = "Foundry Lecture Notes Week 3: Graph Search & BFS.";
    const uploadMat = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/materials",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Week 3 Graph Search Notes",
        description: "Covers BFS and DFS invariants.",
        resourceType: "document",
        fileName: "week3_graphs.txt",
        mimeType: "text/plain",
        fileContentBase64: Buffer.from(payloadText).toString("base64"),
        status: "published",
      }
    );
    assert(
      uploadMat.status === 201 && uploadMat.data.material?.status === "published",
      "E10: Educator uploads and publishes learning resource"
    );
    const matId = uploadMat.data.material.id;

    const dlMat = await requestHttp(server, "GET", `/api/v1/materials/${matId}/download`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      dlMat.status === 200 && dlMat.raw === payloadText,
      "E11: Enrolled student downloads authorized material payload"
    );

    const draftMat = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/materials",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Draft Exam Review Sheet",
        resourceType: "worksheet",
        fileName: "exam_draft.pdf",
        fileSizeBytes: 1024,
        status: "draft",
      }
    );
    const draftMatId = draftMat.data.material.id;
    const stuDraftGet = await requestHttp(server, "GET", `/api/v1/materials/${draftMatId}`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuDraftDl = await requestHttp(server, "GET", `/api/v1/materials/${draftMatId}/download`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuDraftGet.status === 403 && stuDraftDl.status === 403,
      "E12: Draft learning resource blocked from student view and download"
    );

    const travMat = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/materials",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Bad Path",
        fileName: "../../etc/passwd",
        fileSizeBytes: 100,
      }
    );
    assert(travMat.status === 400, "E13: Path traversal filename rejected on resource upload");

    const exeMat = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/materials",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Executable Payload",
        fileName: "installer.exe",
        fileSizeBytes: 2048,
      }
    );
    assert(exeMat.status === 400, "E14: Disallowed executable extension rejected");

    const unauthSecMat = await requestHttp(server, "GET", "/api/v1/sections/sec_eng101_a/materials", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(unauthSecMat.status === 403, "E15: Unenrolled student blocked from section materials");

    const updMat = await requestHttp(
      server,
      "PATCH",
      `/api/v1/materials/${matId}`,
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Week 3 Graph Search Notes (v2)",
        changeSummary: "Added Dijkstra shortest path appendix",
      }
    );
    const versMat = await requestHttp(server, "GET", `/api/v1/materials/${matId}/versions`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      updMat.status === 200 &&
        updMat.data.material.version === 2 &&
        versMat.status === 200 &&
        versMat.data.versions.length === 2,
      "E16: Material update increments version and preserves version history"
    );

    const pubDraft = await requestHttp(server, "POST", `/api/v1/materials/${draftMatId}/publish`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    const unpubDraft = await requestHttp(server, "POST", `/api/v1/materials/${draftMatId}/unpublish`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    const archDraft = await requestHttp(server, "POST", `/api/v1/materials/${draftMatId}/archive`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      pubDraft.data.material.status === "published" &&
        unpubDraft.data.material.status === "draft" &&
        archDraft.data.material.status === "archived",
      "E17: Resource publish/unpublish/archive lifecycle works"
    );

    const extMat = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/materials",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "MIT OpenCourseWare Algorithms Video",
        resourceType: "external_link",
        externalUrl: "https://ocw.mit.edu/courses/6-006",
        sourceAttribution: "MIT OCW",
        licenseInfo: "CC-BY-NC-SA",
        status: "published",
      }
    );
    assert(
      extMat.status === 201 && extMat.data.material.licenseInfo === "CC-BY-NC-SA",
      "E18: External link / OER material preserves attribution and license metadata"
    );

    // =========================================================================
    // 3. EDUCATIONAL MEDIA RESOURCE MANAGER (E19–E23)
    // =========================================================================
    console.log("\n[3] Testing Educational Media Manager (ES-E03)...");

    const seedMedCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM media_resources;");
    assert((seedMedCount?.c || 0) >= 10, "E19: Seeded >=10 educational media resources");

    const regMed = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/media",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Lecture 12: Dynamic Programming",
        durationSeconds: 2700,
        mediaType: "lecture_recording",
        externalProvider: "kaltura",
        externalUrl: "https://cdnapisec.kaltura.com/p/1001/embed/dp12",
        status: "draft",
        transcript: {
          language: "en",
          format: "text",
          content: "Dynamic programming breaks problems into overlapping subproblems.",
          chapters: [
            { title: "Memoization", startSeconds: 0 },
            { title: "Bottom-Up Tabulation", startSeconds: 900 },
          ],
        },
        captions: {
          language: "en",
          format: "vtt",
          content: "WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nDynamic programming.\n",
        },
      }
    );
    assert(
      regMed.status === 201 && regMed.data.media?.externalProvider === "kaltura",
      "E20: Educator registers educational media with provider metadata, transcript, and captions"
    );
    const medId = regMed.data.media.id;

    const draftMedGet = await requestHttp(server, "GET", `/api/v1/media/${medId}`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const draftTransGet = await requestHttp(server, "GET", `/api/v1/media/${medId}/transcript`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const pubMed = await requestHttp(server, "POST", `/api/v1/media/${medId}/publish`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      draftMedGet.status === 403 &&
        draftTransGet.status === 403 &&
        pubMed.status === 200 &&
        pubMed.data.media.status === "published",
      "E21: Draft media & transcript blocked from students until published"
    );

    const stuMedGet = await requestHttp(server, "GET", `/api/v1/media/${medId}`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuTransGet = await requestHttp(server, "GET", `/api/v1/media/${medId}/transcript`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuCapGet = await requestHttp(server, "GET", `/api/v1/media/${medId}/captions`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuMedGet.status === 200 &&
        stuTransGet.status === 200 &&
        stuTransGet.data.transcript.chapters.length === 2 &&
        stuCapGet.status === 200 &&
        stuCapGet.data.captions.length === 1,
      "E22: Enrolled student retrieves published media, chapters transcript, and WebVTT captions"
    );

    const unauthMed = await requestHttp(server, "GET", "/api/v1/sections/sec_eng101_a/media", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(unauthMed.status === 403, "E23: Unenrolled student blocked from section media");

    // =========================================================================
    // 4. ANNOUNCEMENT MANAGER (E24–E30)
    // =========================================================================
    console.log("\n[4] Testing Announcement Manager (ES-E04)...");

    const seedAnnCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM announcements;");
    assert((seedAnnCount?.c || 0) >= 20, "E24: Seeded >=20 announcements");

    const createInstAnn = await requestHttp(
      server,
      "POST",
      "/api/v1/announcements",
      { Authorization: `Bearer ${adminToken}` },
      {
        scopeType: "institution",
        title: "Winter Weather Campus Policy",
        message: "All students must acknowledge the winter schedule notice.",
        priority: "urgent",
        status: "published",
        requiresAcknowledgment: true,
      }
    );
    assert(
      createInstAnn.status === 201 && createInstAnn.data.announcement.scopeType === "institution",
      "E25: Admin publishes institution-wide announcement requiring acknowledgment"
    );
    const instAnnId = createInstAnn.data.announcement.id;

    const eduInstAnn = await requestHttp(
      server,
      "POST",
      "/api/v1/announcements",
      { Authorization: `Bearer ${edu1Token}` },
      { scopeType: "institution", title: "Illegal Inst Notice", message: "Should fail" }
    );
    const eduOtherSecAnn = await requestHttp(
      server,
      "POST",
      "/api/v1/announcements",
      { Authorization: `Bearer ${edu1Token}` },
      { scopeType: "section", scopeId: "sec_eng101_a", title: "Unassigned Sec", message: "Should fail" }
    );
    assert(
      eduInstAnn.status === 403 && eduOtherSecAnn.status === 403,
      "E26: Educator blocked from institution-wide and unassigned-section announcements"
    );

    const createSecAnn = await requestHttp(
      server,
      "POST",
      "/api/v1/announcements",
      { Authorization: `Bearer ${edu1Token}` },
      {
        scopeType: "section",
        scopeId: "sec_cs101_a",
        title: "Midterm Review Session",
        message: "Review slides posted in Room CS-101.",
        status: "draft",
      }
    );
    const secAnnId = createSecAnn.data.announcement.id;
    const pubSecAnn = await requestHttp(server, "POST", `/api/v1/announcements/${secAnnId}/publish`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      pubSecAnn.status === 200 && pubSecAnn.data.announcement.status === "published",
      "E27: Educator creates and publishes section announcement"
    );

    const stuAnns = await requestHttp(server, "GET", "/api/v1/students/me/announcements", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const unauthSecAnn = await requestHttp(server, "GET", "/api/v1/sections/sec_eng101_a/announcements", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuAnns.status === 200 &&
        stuAnns.data.announcements.some((a: any) => a.id === instAnnId) &&
        stuAnns.data.announcements.some((a: any) => a.id === secAnnId) &&
        !stuAnns.data.announcements.some((a: any) => a.status === "draft") &&
        unauthSecAnn.status === 403,
      "E28: Student sees eligible published announcements only and is blocked from unenrolled section"
    );

    const ackAnn = await requestHttp(
      server,
      "POST",
      `/api/v1/announcements/${instAnnId}/read`,
      { Authorization: `Bearer ${stu1Token}` },
      { acknowledge: true }
    );
    assert(
      ackAnn.status === 200 && Boolean(ackAnn.data.readAt) && Boolean(ackAnn.data.acknowledgedAt),
      "E29: Student records read and acknowledgment timestamps on announcement"
    );

    const editAnn = await requestHttp(
      server,
      "PATCH",
      `/api/v1/announcements/${secAnnId}`,
      { Authorization: `Bearer ${edu1Token}` },
      { title: "Midterm Review Session (Updated Room)" }
    );
    const revs = JSON.parse(editAnn.data.announcement.revisionHistoryJson || "[]");
    assert(
      editAnn.status === 200 && revs.length >= 1,
      "E30: Announcement update preserves revision history"
    );

    // =========================================================================
    // 5. ACADEMIC CALENDAR (E31–E38)
    // =========================================================================
    console.log("\n[5] Testing Academic Calendar (ES-E05)...");

    const seedCalCount = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM calendar_events;");
    assert((seedCalCount?.c || 0) >= 40, "E31: Seeded >=40 academic calendar events");

    const asgCalCreate = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/assignments",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Calendar Synced Project",
        assignmentType: "design_project",
        maxPoints: 100,
        dueDate: "2026-11-12",
        status: "published",
      }
    );
    const syncedAsgId = asgCalCreate.data.assignment.id;
    const calRowsAsg = await db.query<any>(
      `SELECT * FROM calendar_events WHERE source_record_type = 'assignment' AND source_record_id = ?;`,
      [syncedAsgId]
    );
    assert(
      asgCalCreate.status === 201 && calRowsAsg.length === 1,
      "E32: Published assignment auto-syncs single deduplicated calendar event"
    );

    const cancelAsg = await requestHttp(
      server,
      "PATCH",
      `/api/v1/assignments/${syncedAsgId}`,
      { Authorization: `Bearer ${edu1Token}` },
      { status: "cancelled" }
    );
    const calRowAfterCancel = await db.queryOne<any>(
      `SELECT status FROM calendar_events WHERE source_record_type = 'assignment' AND source_record_id = ?;`,
      [syncedAsgId]
    );
    assert(
      cancelAsg.status === 200 && calRowAfterCancel?.status === "cancelled",
      "E33: Cancelling assignment cancels corresponding calendar event"
    );

    const newSch = await requestHttp(
      server,
      "POST",
      "/api/v1/schedules",
      { Authorization: `Bearer ${adminToken}` },
      {
        sectionId: "sec_cs101_a",
        meetingType: "lab",
        startTime: "15:00",
        endTime: "16:30",
        daysOfWeek: "Friday",
        location: "Robotics Lab 2",
      }
    );
    const schId = newSch.data.schedule?.id || "__missing__";
    const schCalRow = await db.queryOne<any>(
      `SELECT id FROM calendar_events WHERE source_record_type = 'class_schedule' AND source_record_id = ?;`,
      [schId]
    );
    assert(
      newSch.status === 201 && Boolean(schCalRow),
      "E34: Creating class schedule syncs to calendar_events"
    );

    const newAsm = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/assessments",
      { Authorization: `Bearer ${edu1Token}` },
      {
        title: "Calendar Synced Quiz",
        assessmentType: "quiz",
        availableDate: "2026-11-18T10:00:00Z",
        closingDate: "2026-11-18T11:00:00Z",
        durationMinutes: 45,
        questions: [
          { type: "true_false", prompt: "Is BFS O(V+E)?", correctAnswer: "True", points: 10 },
        ],
      }
    );
    const pubAsm = await requestHttp(server, "POST", `/api/v1/assessments/${newAsm.data.assessment.id}/publish`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    const asmCalRow = await db.queryOne<any>(
      `SELECT id FROM calendar_events WHERE source_record_type = 'assessment' AND source_record_id = ?;`,
      [newAsm.data.assessment.id]
    );
    assert(
      pubAsm.status === 200 && Boolean(asmCalRow),
      "E35: Publishing assessment syncs assessment window to calendar_events"
    );

    const manualEv = await requestHttp(
      server,
      "POST",
      "/api/v1/calendar/events",
      { Authorization: `Bearer ${adminToken}` },
      {
        title: "Annual Research Symposium",
        eventType: "symposium",
        startTime: "2026-11-25T09:00:00",
        endTime: "2026-11-25T16:00:00",
        timezone: "America/New_York",
        audienceScope: "institution",
      }
    );
    const updEv = await requestHttp(
      server,
      "PATCH",
      `/api/v1/calendar/events/${manualEv.data.event.id}`,
      { Authorization: `Bearer ${adminToken}` },
      { location: "Grand Auditorium" }
    );
    assert(
      manualEv.status === 201 && updEv.status === 200 && updEv.data.event.location === "Grand Auditorium",
      "E36: Manual institutional calendar event creation and update"
    );

    const stuCal = await requestHttp(server, "GET", "/api/v1/students/me/calendar?timezone=America/Los_Angeles", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuCal.status === 200 &&
        stuCal.data.events.length > 0 &&
        stuCal.data.events.every((e: any) => e.requestedTimezone === "America/Los_Angeles" && e.sectionId !== "sec_eng101_a"),
      "E37: Student calendar respects timezone parameter and filters out unenrolled sections"
    );

    const unauthSecCal = await requestHttp(server, "GET", "/api/v1/sections/sec_eng101_a/calendar", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const eduCal = await requestHttp(server, "GET", "/api/v1/educators/me/calendar", {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      unauthSecCal.status === 403 && eduCal.status === 200 && eduCal.data.events.length > 0,
      "E38: Unenrolled student blocked from section calendar while educator views assigned calendar"
    );

    // =========================================================================
    // 6. ACADEMIC MESSAGING SYSTEM (E39–E45)
    // =========================================================================
    console.log("\n[6] Testing Academic Messaging System (ES-E06)...");

    const seedConv = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM conversations;");
    const seedMsgs = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM messages;");
    assert(
      (seedConv?.c || 0) >= 15 && (seedMsgs?.c || 0) >= 60,
      "E39: Seeded >=15 conversations and >=60 messages"
    );

    const stuToStuDenied = await requestHttp(
      server,
      "POST",
      "/api/v1/conversations",
      { Authorization: `Bearer ${stu1Token}` },
      {
        subject: "Peer Study Group",
        participantUserIds: ["usr_stu_002"],
        initialMessage: "Hey want to study?",
      }
    );
    assert(
      stuToStuDenied.status === 403,
      "E40: Student-to-student messaging blocked when disabled by policy"
    );

    const togglePolicy = await requestHttp(
      server,
      "PATCH",
      "/api/v1/admin/communication-policy",
      { Authorization: `Bearer ${adminToken}` },
      { studentToStudentMessaging: true, messageRetentionDays: 180 }
    );
    const stuToStuAllowed = await requestHttp(
      server,
      "POST",
      "/api/v1/conversations",
      { Authorization: `Bearer ${stu1Token}` },
      {
        subject: "Peer Study Group Allowed",
        participantUserIds: ["usr_stu_002"],
        initialMessage: "Policy enabled now!",
      }
    );
    assert(
      togglePolicy.status === 200 && stuToStuAllowed.status === 201,
      "E41: Admin policy update enables student-to-student messaging"
    );

    const crossInstMsg = await requestHttp(
      server,
      "POST",
      "/api/v1/conversations",
      { Authorization: `Bearer ${stu1Token}` },
      {
        subject: "Cross Tenant Attempt",
        participantUserIds: ["usr_nis_admin"],
        initialMessage: "Should be blocked",
      }
    );
    assert(crossInstMsg.status === 403, "E42: Cross-institution messaging strictly blocked");

    // conv_demo_02 is between usr_edu_02 and usr_stu_002 (stu1 is NOT a participant)
    const nonPartGet = await requestHttp(server, "GET", "/api/v1/conversations/conv_demo_02/messages", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(nonPartGet.status === 403, "E43: Non-participant blocked from reading conversation messages");

    const stuConvId = stuToStuAllowed.data.conversation.id;
    const sendReply = await requestHttp(
      server,
      "POST",
      `/api/v1/conversations/${stuConvId}/messages`,
      { Authorization: `Bearer ${stu2Token}` },
      {
        body: "Sounds good, attaching study guide.",
        attachments: [{ fileName: "study_notes.pdf", mimeType: "application/pdf", sizeBytes: 4096 }],
      }
    );
    const markConvRead = await requestHttp(server, "POST", `/api/v1/conversations/${stuConvId}/read`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const listMsgs = await requestHttp(server, "GET", `/api/v1/conversations/${stuConvId}/messages`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      sendReply.status === 201 &&
        markConvRead.status === 200 &&
        listMsgs.status === 200 &&
        listMsgs.data.messages.some((m: any) => m.attachments?.length === 1),
      "E44: Reply with attachment and read tracking succeeded"
    );

    const travAttach = await requestHttp(
      server,
      "POST",
      `/api/v1/conversations/${stuConvId}/messages`,
      { Authorization: `Bearer ${stu1Token}` },
      {
        body: "Malicious attachment",
        attachments: [{ fileName: "../secret.txt", mimeType: "text/plain", sizeBytes: 100 }],
      }
    );
    assert(travAttach.status === 400, "E45: Message attachment path traversal rejected");

    // =========================================================================
    // 7. CLASS DISCUSSION MANAGER (E46–E51)
    // =========================================================================
    console.log("\n[7] Testing Class Discussion Manager (ES-E07)...");

    const seedTopics = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM discussion_topics;");
    assert((seedTopics?.c || 0) >= 12, "E46: Seeded >=12 discussion topics");

    const createTopic = await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/discussions",
      { Authorization: `Bearer ${edu1Token}` },
      {
        boardId: "dbrd_cs101_a",
        title: "Concurrency & Race Conditions",
        body: "Explain mutex vs semaphore tradeoffs.",
        isPinned: true,
        status: "open",
        gradingEnabled: true,
        maxPoints: 15,
      }
    );
    const topicId = createTopic.data.topic.id;
    const rootPost = await requestHttp(
      server,
      "POST",
      `/api/v1/discussions/${topicId}/posts`,
      { Authorization: `Bearer ${stu1Token}` },
      { content: "Mutex enforces ownership by a single thread." }
    );
    const replyPost = await requestHttp(
      server,
      "POST",
      `/api/v1/discussions/${topicId}/posts`,
      { Authorization: `Bearer ${edu1Token}` },
      {
        parentPostId: rootPost.data.post.id,
        content: "Exactly — and binary semaphores lack thread ownership.",
      }
    );
    assert(
      createTopic.status === 201 &&
        rootPost.status === 201 &&
        replyPost.status === 201 &&
        replyPost.data.post.parentPostId === rootPost.data.post.id,
      "E47: Discussion topic creation and nested threaded replies work"
    );

    const lockTopic = await requestHttp(
      server,
      "PATCH",
      `/api/v1/discussions/${topicId}`,
      { Authorization: `Bearer ${edu1Token}` },
      { status: "locked" }
    );
    const postToLocked = await requestHttp(
      server,
      "POST",
      `/api/v1/discussions/${topicId}/posts`,
      { Authorization: `Bearer ${stu1Token}` },
      { content: "Late post attempt" }
    );
    assert(
      lockTopic.status === 200 && postToLocked.status === 400,
      "E48: Locking discussion topic rejects new posts"
    );

    const listSecTopics = await requestHttp(server, "GET", "/api/v1/sections/sec_cs101_a/discussions", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      listSecTopics.status === 200 &&
        listSecTopics.data.topics[0]?.isPinned === 1 &&
        !listSecTopics.data.topics.some((t: any) => t.status === "draft"),
      "E49: Pinned topics appear first and draft topics are excluded for students"
    );

    const unauthDisc = await requestHttp(server, "GET", "/api/v1/sections/sec_eng101_a/discussions", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const draftDiscGet = await requestHttp(server, "GET", "/api/v1/discussions/dtop_demo_12", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      unauthDisc.status === 403 && draftDiscGet.status === 403,
      "E50: Unenrolled student and draft discussion access blocked"
    );

    const modPost = await requestHttp(
      server,
      "POST",
      `/api/v1/discussion-posts/${rootPost.data.post.id}/moderate`,
      { Authorization: `Bearer ${edu1Token}` },
      { reason: "Removed off-topic link", redactedContent: "[Content edited by educator]" }
    );
    assert(
      modPost.status === 200 && modPost.data.post.isModerated === 1,
      "E51: Educator moderates discussion post with explicit reason"
    );

    // =========================================================================
    // 8. NOTIFICATION ENGINE (E52–E60)
    // =========================================================================
    console.log("\n[8] Testing Notification Engine (ES-E08)...");

    const seedNtf = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM notifications;");
    assert((seedNtf?.c || 0) >= 100, "E52: Seeded >=100 notifications");

    const stuNtfs = await requestHttp(server, "GET", "/api/v1/notifications", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const stuUnread = await requestHttp(server, "GET", "/api/v1/notifications?unreadOnly=true", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuNtfs.status === 200 &&
        stuUnread.status === 200 &&
        stuUnread.data.notifications.every((n: any) => n.readAt === null),
      "E53: User notification feed and unreadOnly filter work"
    );

    const updPrefs = await requestHttp(
      server,
      "PATCH",
      "/api/v1/notifications/preferences",
      { Authorization: `Bearer ${stu1Token}` },
      {
        categorySettings: { material: false, grade: true, announcement: true },
        channelSettings: { in_app: true, email: true, push: false },
        quietHoursStart: "22:00",
        quietHoursEnd: "07:00",
        reminderLeadMinutes: 720,
      }
    );
    assert(
      updPrefs.status === 200 &&
        updPrefs.data.preferences.categorySettings.material === false &&
        updPrefs.data.preferences.quietHoursStart === "22:00",
      "E54: Notification preferences updated cleanly"
    );

    const suppressedDispatch = await requestHttp(
      server,
      "POST",
      "/api/v1/notifications/dispatch",
      { Authorization: `Bearer ${edu1Token}` },
      {
        recipientId: "usr_stu_001",
        category: "material",
        eventType: "material.published",
        title: "Suppressed Material",
        description: "Should respect disabled material preference",
      }
    );
    assert(
      suppressedDispatch.status === 200 && suppressedDispatch.data.suppressed === true && suppressedDispatch.data.created === false,
      "E55: Notification dispatch respects category opt-out preference"
    );

    const dedupe1 = await requestHttp(
      server,
      "POST",
      "/api/v1/notifications/dispatch",
      { Authorization: `Bearer ${edu1Token}` },
      {
        recipientId: "usr_stu_001",
        category: "announcement",
        eventType: "announcement.published",
        title: "Dedupe Check",
        description: "First dispatch",
        dedupeKey: "unique_key_e56",
      }
    );
    const dedupe2 = await requestHttp(
      server,
      "POST",
      "/api/v1/notifications/dispatch",
      { Authorization: `Bearer ${edu1Token}` },
      {
        recipientId: "usr_stu_001",
        category: "announcement",
        eventType: "announcement.published",
        title: "Dedupe Check",
        description: "Duplicate dispatch",
        dedupeKey: "unique_key_e56",
      }
    );
    assert(
      dedupe1.status === 201 && dedupe1.data.created === true && dedupe2.status === 200 && dedupe2.data.duplicate === true,
      "E56: Deduplication prevents duplicate notifications"
    );

    const blockedDraftDispatch = await requestHttp(
      server,
      "POST",
      "/api/v1/notifications/dispatch",
      { Authorization: `Bearer ${edu1Token}` },
      {
        recipientId: "usr_stu_001",
        category: "draft_grade",
        eventType: "grade.draft",
        title: "Draft Grade",
        description: "Must be blocked",
      }
    );
    const ntfsBeforeDraftGrade = await db.queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM notifications WHERE recipient_id = 'usr_stu_001';"
    );
    await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/grades",
      { Authorization: `Bearer ${edu1Token}` },
      {
        studentId: "prof_stu_001",
        assignmentId: "asg_demo_001",
        pointsEarned: 88,
        pointsPossible: 100,
        status: "draft",
      }
    );
    const ntfsAfterDraftGrade = await db.queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM notifications WHERE recipient_id = 'usr_stu_001';"
    );
    assert(
      blockedDraftDispatch.status === 403 && ntfsAfterDraftGrade?.c === ntfsBeforeDraftGrade?.c,
      "E57: Draft grades and private notes strictly blocked from notification generation"
    );

    const ntfsBeforePubGrade = await db.queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM notifications WHERE recipient_id = 'usr_stu_001' AND category = 'grade';"
    );
    await requestHttp(
      server,
      "POST",
      "/api/v1/sections/sec_cs101_a/grades",
      { Authorization: `Bearer ${edu1Token}` },
      {
        studentId: "prof_stu_001",
        assignmentId: "asg_demo_002",
        pointsEarned: 95,
        pointsPossible: 100,
        status: "published",
      }
    );
    const ntfsAfterPubGrade = await db.queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM notifications WHERE recipient_id = 'usr_stu_001' AND category = 'grade';"
    );
    assert(
      (ntfsAfterPubGrade?.c || 0) > (ntfsBeforePubGrade?.c || 0),
      "E58: Publishing official grade generates student notification"
    );

    const ntfId = dedupe1.data.notification.id;
    const deliveryRes = await requestHttp(server, "GET", `/api/v1/notifications/${ntfId}/delivery`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    const inAppAttempt = deliveryRes.data.attempts?.find((a: any) => a.channel === "in_app");
    const emailAttempt = deliveryRes.data.attempts?.find((a: any) => a.channel === "email");
    assert(
      deliveryRes.status === 200 &&
        inAppAttempt?.status === "delivered" &&
        emailAttempt?.status === "not_configured",
      "E59: External channels truthfully report not_configured while in_app is delivered"
    );

    const otherMarkRead = await requestHttp(server, "POST", `/api/v1/notifications/${ntfId}/read`, {
      Authorization: `Bearer ${stu2Token}`,
    });
    const ownerMarkRead = await requestHttp(server, "POST", `/api/v1/notifications/${ntfId}/read`, {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      otherMarkRead.status === 403 && ownerMarkRead.status === 200 && Boolean(ownerMarkRead.data.notification.readAt),
      "E60: Other user blocked from marking notification read; recipient marks read"
    );

    // =========================================================================
    // 9. STUDENT SUPPORT SERVICES (E61–E67)
    // =========================================================================
    console.log("\n[9] Testing Student Support Services (ES-E09)...");

    const seedSvcs = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM student_services;");
    const seedProvs = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM service_providers;");
    const seedAppts = await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM appointments;");
    assert(
      (seedSvcs?.c || 0) >= 6 && (seedProvs?.c || 0) >= 6 && (seedAppts?.c || 0) >= 15,
      "E61: Seeded >=6 services, >=6 providers, and >=15 appointments"
    );

    const svcList = await requestHttp(server, "GET", "/api/v1/support/services", {
      Authorization: `Bearer ${stu1Token}`,
    });
    const provList = await requestHttp(server, "GET", "/api/v1/support/services/svc_advising/providers", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      svcList.status === 200 && svcList.data.services.length >= 6 && provList.status === 200 && provList.data.providers.length >= 1,
      "E62: Student retrieves support service directory and providers"
    );

    const reqAppt = await requestHttp(
      server,
      "POST",
      "/api/v1/support/appointments",
      { Authorization: `Bearer ${stu1Token}` },
      {
        serviceId: "svc_advising",
        providerId: "usr_edu_01",
        scheduledStart: "2026-10-20T14:00:00Z",
        scheduledEnd: "2026-10-20T14:30:00Z",
        location: "Hall A-204",
        studentNotes: "Course selection advising",
        isSensitive: true,
      }
    );
    const apptId = reqAppt.data.appointment.id;
    assert(
      reqAppt.status === 201 && reqAppt.data.appointment.providerNotesPrivate === undefined,
      "E63: Student schedules confidential support appointment with private notes stripped"
    );

    const conflictAppt = await requestHttp(
      server,
      "POST",
      "/api/v1/support/appointments",
      { Authorization: `Bearer ${stu2Token}` },
      {
        serviceId: "svc_advising",
        providerId: "usr_edu_01",
        scheduledStart: "2026-10-20T14:15:00Z",
        scheduledEnd: "2026-10-20T14:45:00Z",
      }
    );
    assert(
      conflictAppt.status === 409,
      "E64: Overlapping appointment for same provider rejected with HTTP 409"
    );

    const unauthEduAppt = await requestHttp(server, "GET", `/api/v1/support/appointments/${apptId}`, {
      Authorization: `Bearer ${edu3Token}`,
    });
    const assignedEduAppt = await requestHttp(server, "GET", `/api/v1/support/appointments/${apptId}`, {
      Authorization: `Bearer ${edu1Token}`,
    });
    assert(
      unauthEduAppt.status === 403 && assignedEduAppt.status === 200,
      "E65: Unassigned educator blocked from sensitive appointment while assigned provider allowed"
    );

    const otherStuAppt = await requestHttp(server, "GET", `/api/v1/support/appointments/${apptId}`, {
      Authorization: `Bearer ${stu2Token}`,
    });
    const otherStuCancel = await requestHttp(server, "POST", `/api/v1/support/appointments/${apptId}/cancel`, {
      Authorization: `Bearer ${stu2Token}`,
    });
    assert(
      otherStuAppt.status === 403 && otherStuCancel.status === 403,
      "E66: Other student blocked from reading or cancelling another student's appointment"
    );

    const confirmAppt = await requestHttp(
      server,
      "POST",
      `/api/v1/support/appointments/${apptId}/confirm`,
      { Authorization: `Bearer ${edu1Token}` },
      { providerNotesPrivate: "Prepare degree audit sheet." }
    );
    const reschedAppt = await requestHttp(
      server,
      "POST",
      `/api/v1/support/appointments/${apptId}/reschedule`,
      { Authorization: `Bearer ${stu1Token}` },
      { scheduledStart: "2026-10-21T15:00:00Z", scheduledEnd: "2026-10-21T15:30:00Z" }
    );
    const cancelAppt = await requestHttp(
      server,
      "POST",
      `/api/v1/support/appointments/${apptId}/cancel`,
      { Authorization: `Bearer ${stu1Token}` },
      { reason: "Schedule conflict resolved" }
    );
    assert(
      confirmAppt.status === 200 &&
        confirmAppt.data.appointment.status === "confirmed" &&
        reschedAppt.status === 200 &&
        reschedAppt.data.appointment.status === "rescheduled" &&
        cancelAppt.status === 200 &&
        cancelAppt.data.appointment.status === "cancelled",
      "E67: Appointment confirm, reschedule, and cancel lifecycle completes cleanly"
    );

    // =========================================================================
    // 10. ACADEMIC SYNCHRONIZATION SERVICE (E68–E76)
    // =========================================================================
    console.log("\n[10] Testing Academic Synchronization Service (ES-E10)...");

    const initialSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=foundry-mac-01&sinceCursor=0&limit=100", {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(
      initialSync.status === 200 && initialSync.data.sync.events.length >= 25,
      "E68: Initial admin sync pull returns >=25 seeded events"
    );
    const cursorBeforeNew = initialSync.data.sync.nextCursor;

    // Trigger a new sync event via announcement
    await requestHttp(
      server,
      "POST",
      "/api/v1/announcements",
      { Authorization: `Bearer ${adminToken}` },
      { scopeType: "institution", title: "Incremental Sync Trigger", message: "Delta check", status: "published" }
    );
    const deltaSync = await requestHttp(
      server,
      "GET",
      `/api/v1/sync?deviceId=foundry-mac-01&sinceCursor=${cursorBeforeNew}`,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(
      deltaSync.status === 200 &&
        deltaSync.data.sync.events.length >= 1 &&
        deltaSync.data.sync.events.every((e: any) => e.seq > cursorBeforeNew),
      "E69: Incremental sync returns only events after sinceCursor"
    );

    const pageSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=pager-01&sinceCursor=0&limit=5", {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(
      pageSync.status === 200 && pageSync.data.sync.hasMore === true && pageSync.data.sync.events.length <= 5,
      "E70: Pagination honors limit and reports hasMore=true"
    );

    const ackRes = await requestHttp(
      server,
      "POST",
      "/api/v1/sync/ack",
      { Authorization: `Bearer ${adminToken}` },
      { deviceId: "foundry-mac-01", cursor: deltaSync.data.sync.nextCursor }
    );
    const resumeSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=foundry-mac-01", {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(
      ackRes.status === 200 && resumeSync.status === 200 && resumeSync.data.sync.cursor === deltaSync.data.sync.nextCursor,
      "E71: Sync cursor acknowledgment persists device resume cursor"
    );

    const stuSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=stu-ios-01&sinceCursor=0&limit=200", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      stuSync.status === 200 &&
        stuSync.data.sync.events.every((e: any) => !(e.accessScope === "section" && e.scopeId === "sec_eng101_a")),
      "E72: Student sync feed excludes events from unenrolled sections"
    );

    // Drop prof_stu_001 from sec_arts101_a and verify revocation sync event
    const enrRow = await db.queryOne<{ id: string }>(
      `SELECT id FROM enrollments WHERE student_id = 'prof_stu_001' AND section_id = 'sec_arts101_a' AND status = 'enrolled';`
    );
    if (enrRow) {
      await requestHttp(
        server,
        "PATCH",
        `/api/v1/enrollments/${enrRow.id}`,
        { Authorization: `Bearer ${adminToken}` },
        { status: "dropped" }
      );
    }
    const postDropSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=stu-ios-02&sinceCursor=0&limit=200", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      postDropSync.status === 200 &&
        postDropSync.data.sync.revokedSections.includes("sec_arts101_a") &&
        postDropSync.data.sync.events.some((e: any) => e.entityType === "section_access" && e.action === "revoke"),
      "E73: Dropping enrollment emits section_access revoke event and lists revokedSections"
    );

    const filteredSync = await requestHttp(
      server,
      "GET",
      "/api/v1/sync?deviceId=filter-dev&sinceCursor=0&limit=100&entityTypes=calendar_event",
      { Authorization: `Bearer ${adminToken}` }
    );
    assert(
      filteredSync.status === 200 &&
        filteredSync.data.sync.events.length > 0 &&
        filteredSync.data.sync.events.every((e: any) => e.entityType === "calendar_event"),
      "E74: Entity type filter narrows sync delta payload"
    );

    const workspacePush = await requestHttp(
      server,
      "POST",
      "/api/v1/sync/workspace-push",
      { Authorization: `Bearer ${stu1Token}` },
      { notes: [{ id: "local_1", content: "Personal workspace note" }] }
    );
    assert(
      workspacePush.status === 403,
      "E75: Personal workspace auto-push to institutional records is strictly blocked"
    );

    const adminDiag = await requestHttp(server, "GET", "/api/v1/sync/diagnostics", {
      Authorization: `Bearer ${adminToken}`,
    });
    const stuDiag = await requestHttp(server, "GET", "/api/v1/sync/diagnostics", {
      Authorization: `Bearer ${stu1Token}`,
    });
    assert(
      adminDiag.status === 200 && adminDiag.data.diagnostics.totalSyncEvents >= 25 && stuDiag.status === 403,
      "E76: Sync diagnostics available to admin and forbidden for students"
    );

    // =========================================================================
    // 11. ECOSYSTEM CAPABILITIES & MULTI-TENANT ISOLATION (E77–E88)
    // =========================================================================
    console.log("\n[11] Testing Ecosystem Capabilities & Cross-Tenant Isolation (ES-E11/E12)...");

    const capRes = await requestHttp(server, "GET", "/api/v1/system/capabilities");
    const scopes: string[] = capRes.data.capabilities?.academicScopes || [];
    assert(
      capRes.status === 200 &&
        ["attendance", "materials", "media", "calendar", "announcements", "messaging", "discussions", "notifications", "support", "sync"].every(
          (s) => scopes.includes(s)
        ),
      "E77: System capabilities lists all Stage E communication & sync scopes"
    );

    const nisAtt = await requestHttp(server, "GET", `/api/v1/attendance/${createdAttId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisAtt.status === 404, "E78: Cross-tenant isolation on attendance records (NIS -> SUT 404)");

    const nisMat = await requestHttp(server, "GET", `/api/v1/materials/${matId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisMat.status === 404, "E79: Cross-tenant isolation on learning resources (NIS -> SUT 404)");

    const nisMed = await requestHttp(server, "GET", `/api/v1/media/${medId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisMed.status === 404, "E80: Cross-tenant isolation on educational media (NIS -> SUT 404)");

    const nisAnn = await requestHttp(server, "GET", `/api/v1/announcements/${instAnnId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisAnn.status === 404, "E81: Cross-tenant isolation on announcements (NIS -> SUT 404)");

    const nisCal = await requestHttp(server, "GET", "/api/v1/institutions/me/calendar", {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(
      nisCal.status === 200 && nisCal.data.events.length === 0,
      "E82: Cross-tenant isolation on calendar events (NIS sees 0 SUT events)"
    );

    const nisConv = await requestHttp(server, "GET", `/api/v1/conversations/${stuConvId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisConv.status === 404, "E83: Cross-tenant isolation on conversations (NIS -> SUT 404)");

    const nisDisc = await requestHttp(server, "GET", `/api/v1/discussions/${topicId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisDisc.status === 404, "E84: Cross-tenant isolation on discussion topics (NIS -> SUT 404)");

    const nisNtf = await requestHttp(server, "GET", `/api/v1/notifications/${ntfId}/delivery`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisNtf.status === 404, "E85: Cross-tenant isolation on notifications (NIS -> SUT 404)");

    const nisAppt = await requestHttp(server, "GET", `/api/v1/support/appointments/${apptId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(nisAppt.status === 404, "E86: Cross-tenant isolation on student support appointments (NIS -> SUT 404)");

    const nisSync = await requestHttp(server, "GET", "/api/v1/sync?deviceId=nis-dev&sinceCursor=0", {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(
      nisSync.status === 200 && nisSync.data.sync.events.length === 0,
      "E87: Cross-tenant isolation on synchronization feed (NIS receives 0 SUT events)"
    );

    const auditStageE = await db.query<any>(
      `SELECT action FROM audit_logs WHERE action IN ('attendance.record', 'attendance.correct', 'material.create', 'communication_policy.update');`
    );
    assert(
      auditStageE.some((a) => a.action === "attendance.record") &&
        auditStageE.some((a) => a.action === "attendance.correct") &&
        auditStageE.some((a) => a.action === "material.create") &&
        auditStageE.some((a) => a.action === "communication_policy.update"),
      "E88: Audit logs capture Stage E attendance, material, and communication policy actions"
    );
  } finally {
    server.close();
    await db.close();
  }

  console.log("\n=================================================");
  console.log(`STAGE E SUMMARY: ${stats.passed}/${stats.total} Passed (${stats.failed} Failed)`);
  console.log("=================================================");

  if (stats.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runStageETests().catch((err) => {
  console.error("Stage E test suite encountered an unhandled exception:", err);
  process.exit(1);
});
