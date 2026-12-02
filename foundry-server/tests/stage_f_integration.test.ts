/**
 * Foundry Education Server — Stage F Comprehensive Integration, Security & Release Verification Suite
 * Executes 50 discrete test scenarios (F01–F50) covering:
 * - ES-F02 Foundry Shared SDK (`FoundryEducationClient`, multi-app headers, refresh retry, timeouts/cancellations)
 * - ES-F03 Standardized Handshake & Foundry 1.1 Compatibility Routes
 * - ES-F04 Authentication Hardening, JWT Key Rotation, Refresh Replay Protection & Suspension Revocation
 * - ES-F05 Synchronization Pagination, Cursor Persistence, Enrollment-Drop Revocation & Workspace Isolation
 * - ES-F06 Security Verification & Exploit Proof-of-Concept Checks
 * - ES-F07 Database Integrity, Index Optimization, Backup Creation, Tamper Detection & Isolated Restore
 * - ES-F09 System Diagnostics, Readiness Probes & Maintenance Mode Gates
 * - ES-F10 Demo Dataset Reset & Production Safety Guardrails
 * - ES-F13 End-to-End Academic Workflows 1–6
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  FoundryEducationClient,
  FoundryApiError,
  FoundryCancelledError,
  FoundryTimeoutError,
} from "../sdk/src/index.js";

const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-stage-f-"));
const tempDbPath = path.join(tempBase, "stage_f.sqlite");
const tempUploadsDir = path.join(tempBase, "uploads");
const tempBackupsDir = path.join(tempBase, "backups");

process.env.SQLITE_DB_PATH = tempDbPath;
process.env.UPLOADS_DIR = tempUploadsDir;
process.env.BACKUP_DIR = tempBackupsDir;
process.env.JWT_SECRET = "foundry_stage_f_test_primary_secret_key_2026_verified_32chars";
process.env.SERVER_MODE = "test";
process.env.NODE_ENV = "test";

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
    console.log(`  ✓ PASS [F${String(stats.total).padStart(2, "0")}]: ${testName}`);
  } else {
    stats.failed++;
    console.error(`  ✗ FAIL [F${String(stats.total).padStart(2, "0")}]: ${testName}`);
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
  body?: unknown
): Promise<{ status: number; headers: http.IncomingHttpHeaders; data: any; raw: string; buffer: Buffer }> {
  const addr = server.address() as { port: number };
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const reqHeaders: Record<string, string> = { ...headers };
    if (payload) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(payload).toString();
    }
    const req = http.request(
      { hostname: "127.0.0.1", port: addr.port, path: reqPath, method, headers: reqHeaders },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const buffer = Buffer.concat(chunks);
          const raw = buffer.toString("utf8");
          let data: any = raw;
          try {
            data = JSON.parse(raw);
          } catch {}
          resolve({ status: res.statusCode || 0, headers: res.headers, data, raw, buffer });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function signCustomJwt(payload: Record<string, unknown>, secret: string): string {
  const encHeader = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const encPayload = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${encHeader}.${encPayload}`)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${encHeader}.${encPayload}.${sig}`;
}

async function runStageFTests() {
  console.log("=================================================");
  console.log("    FOUNDRY EDUCATION SERVER — STAGE F TESTS     ");
  console.log("=================================================");

  const { config, validateSecurityConfiguration } = await import("../src/config/index.js");
  const { db } = await import("../src/database/index.js");
  const { runMigrations } = await import("../src/database/migrations/migrator.js");
  const { seedDemoData } = await import("../src/database/seed/demo_seed.js");
  const { createApp } = await import("../src/app.js");
  const { databaseMaintenanceService } = await import("../src/services/database_maintenance.service.js");
  const { hashPassword } = await import("../src/security/passwords.js");

  await db.initialize();
  await runMigrations();
  await seedDemoData();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // =========================================================================
    // SECTION 1: ES-F02 — FOUNDRY SHARED SDK
    // =========================================================================
    console.log("\n[Section 1] Foundry Shared SDK (ES-F02)");

    let updatedTokensCallbackCount = 0;
    const adminSdk = new FoundryEducationClient({
      baseUrl,
      appId: "foundry-administration-portal",
      onTokensUpdated: () => {
        updatedTokensCallbackCount += 1;
      },
    });
    const educatorSdk = new FoundryEducationClient({
      baseUrl,
      appId: "foundry-educator-portal",
    });
    const studentSdk = new FoundryEducationClient({
      baseUrl,
      appId: "foundry-school-platform",
    });

    const adminLogin = await adminSdk.auth.login("admin@example.test", "AdminPassword123!");
    assert(
      adminLogin.ok && adminLogin.user.role === "institution_admin" && updatedTokensCallbackCount === 1,
      "F01: Shared SDK authenticates Admin Portal client & triggers token update callback"
    );

    const edu1Login = await educatorSdk.auth.login("prof.chen@example.test", "EducatorPassword123!");
    assert(
      edu1Login.ok && edu1Login.user.role === "educator",
      "F02: Shared SDK authenticates Educator Portal client"
    );

    const studentLogin = await studentSdk.auth.login("student.alex@example.test", "StudentPassword123!");
    assert(
      studentLogin.ok && studentLogin.user.role === "student",
      "F03: Shared SDK authenticates Foundry School Platform client"
    );

    // Log in secondary accounts directly via HTTP (keeping total /auth/login calls <= 8/min)
    const smithLoginRes = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "prof.smith@example.test",
      password: "EducatorPassword123!",
    });
    const smithToken = smithLoginRes.data.accessToken as string;

    const nisLoginRes = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    const nisToken = nisLoginRes.data.accessToken as string;

    // SDK transparent 401 refresh retry using saved refreshToken and expired accessToken
    const initialStuTokens = studentSdk.getTokens();
    const expiredAccess = signCustomJwt(
      {
        sub: studentLogin.user.id,
        email: studentLogin.user.email,
        organizationId: studentLogin.user.organizationId,
        role: "student",
        sessionId: "sess_expired",
        exp: Math.floor(Date.now() / 1000) - 60,
      },
      config.jwt.secret
    );
    let refreshedCallbackFired = false;
    const retrySdk = new FoundryEducationClient({
      baseUrl,
      appId: "foundry-school-platform",
      accessToken: expiredAccess,
      refreshToken: initialStuTokens.refreshToken,
      onTokensUpdated: () => {
        refreshedCallbackFired = true;
      },
    });
    const meAfterRetry = await retrySdk.auth.me();
    assert(
      meAfterRetry.ok && meAfterRetry.user.email === "student.alex@example.test" && refreshedCallbackFired,
      "F04: Shared SDK automatically refreshes expired access tokens once on 401 and retries cleanly"
    );
    // Sync studentSdk with the rotated tokens since single-use refresh invalidated initialStuTokens.refreshToken
    studentSdk.setTokens(retrySdk.getTokens() as { accessToken: string; refreshToken: string });

    // SDK AbortController cancellation handling
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    let cancelCaught = false;
    try {
      await studentSdk.institutions.me({ signal: abortCtrl.signal });
    } catch (err) {
      cancelCaught = err instanceof FoundryCancelledError;
    }
    assert(cancelCaught, "F05: Shared SDK surfaces typed FoundryCancelledError on aborted request");

    // SDK timeout error handling
    let timeoutCaught = false;
    const slowFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const e = new Error("Aborted");
          e.name = "AbortError";
          reject(e);
        });
      });
    const timeoutSdk = new FoundryEducationClient({
      baseUrl,
      timeoutMs: 25,
      fetchImpl: slowFetch,
    });
    try {
      await timeoutSdk.system.health();
    } catch (err) {
      timeoutCaught = err instanceof FoundryTimeoutError;
    }
    assert(timeoutCaught, "F06: Shared SDK surfaces typed FoundryTimeoutError when timeoutMs elapses");

    // SDK query param + pagination support
    const pagedUsers = await adminSdk.admin.users({ limit: 5, offset: 0 });
    assert(
      pagedUsers.ok === true && Array.isArray(pagedUsers.users) && (pagedUsers.users as unknown[]).length <= 5,
      "F07: Shared SDK passes query pagination parameters properly"
    );

    // =========================================================================
    // SECTION 2: ES-F03 — HANDSHAKE & FOUNDRY 1.1 COMPATIBILITY
    // =========================================================================
    console.log("\n[Section 2] Standardized Handshake & Foundry 1.1 Compatibility (ES-F03)");

    const unauthHandshake = await requestHttp(server, "GET", "/api/v1/system/handshake?appId=foundry-school-platform");
    assert(
      unauthHandshake.status === 200 &&
        unauthHandshake.data.handshake?.server?.identity === "foundry-education-server" &&
        unauthHandshake.data.handshake?.clientApplication?.recognizedFoundryClient === true &&
        unauthHandshake.data.handshake?.auth?.authenticated === false &&
        unauthHandshake.data.handshake?.session === null,
      "F08: Unauthenticated handshake returns server identity, capabilities, and null session"
    );

    const authHandshake = await studentSdk.system.handshake("foundry-school-platform");
    assert(
      authHandshake.ok &&
        authHandshake.handshake.auth.authenticated === true &&
        authHandshake.handshake.session?.role === "student" &&
        Array.isArray(authHandshake.handshake.session?.effectivePermissions),
      "F09: Authenticated student handshake resolves effective RBAC permissions"
    );

    // Spoofing X-Foundry-App as administration portal with student JWT must NEVER escalate privileges
    const spoofedHandshake = await requestHttp(server, "GET", "/api/v1/system/handshake", {
      Authorization: `Bearer ${studentSdk.getTokens().accessToken}`,
      "X-Foundry-App": "foundry-administration-portal",
    });
    const adminAttemptAsStudent = await requestHttp(server, "GET", "/api/v1/admin/dashboard", {
      Authorization: `Bearer ${studentSdk.getTokens().accessToken}`,
      "X-Foundry-App": "foundry-administration-portal",
    });
    assert(
      spoofedHandshake.data.handshake?.session?.role === "student" && adminAttemptAsStudent.status === 403,
      "F10: Spoofing X-Foundry-App header does not escalate student privileges (403 on admin endpoint)"
    );

    // Foundry 1.1 compatibility contract routes for Foundry School Platform
    const compatRoutes = await Promise.all([
      requestHttp(server, "GET", "/api/v1/health"),
      requestHttp(server, "GET", "/api/v1/student/profile", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/institution/info", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/grades", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/assignments", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/attendance", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/feedback", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/materials", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/calendar/events", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/announcements", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
      requestHttp(server, "GET", "/api/v1/sync/delta?deviceId=compat-dev&sinceCursor=0", { Authorization: `Bearer ${studentSdk.getTokens().accessToken}` }),
    ]);
    assert(
      compatRoutes.every((r) => r.status === 200 && r.data.ok === true),
      "F11: All Foundry 1.1 compatibility endpoints (/student/profile, /institution/info, /grades, /assignments, /attendance, /feedback, /materials, /calendar/events, /announcements, /sync/delta) return HTTP 200"
    );

    // =========================================================================
    // SECTION 3: ES-F04 — AUTHENTICATION HARDENING & KEY ROTATION
    // =========================================================================
    console.log("\n[Section 3] Authentication Hardening & Key Rotation (ES-F04)");

    // JWT Key Rotation (JWT_PREVIOUS_SECRET grace window)
    const oldSecret = "rotated_previous_secret_value_for_zero_downtime_rotation_test_2026";
    const activeStuSessionRow = await db.queryOne<{ id: string }>(
      "SELECT id FROM sessions WHERE user_id = ? AND is_revoked = 0 ORDER BY created_at DESC LIMIT 1;",
      [studentLogin.user.id]
    );
    const prevSignedToken = signCustomJwt(
      {
        sub: studentLogin.user.id,
        email: studentLogin.user.email,
        organizationId: studentLogin.user.organizationId,
        role: "student",
        sessionId: activeStuSessionRow!.id,
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      oldSecret
    );
    const savedPrevSecret = config.jwt.previousSecret;
    let rotatedAccepted = false;
    let rotatedRejectedAfterClear = false;
    try {
      config.jwt.previousSecret = oldSecret;
      const resWithPrev = await requestHttp(server, "GET", "/api/v1/auth/me", {
        Authorization: `Bearer ${prevSignedToken}`,
      });
      rotatedAccepted = resWithPrev.status === 200 && resWithPrev.data.user?.email === "student.alex@example.test";

      config.jwt.previousSecret = undefined;
      const resWithoutPrev = await requestHttp(server, "GET", "/api/v1/auth/me", {
        Authorization: `Bearer ${prevSignedToken}`,
      });
      rotatedRejectedAfterClear = resWithoutPrev.status === 401;
    } finally {
      config.jwt.previousSecret = savedPrevSecret;
    }
    assert(
      rotatedAccepted && rotatedRejectedAfterClear,
      "F12: JWT_PREVIOUS_SECRET enables zero-downtime key rotation and rejects old keys once grace window closes"
    );

    // Single-use refresh token replay rejection + audit event
    const replayAttempt = await requestHttp(server, "POST", "/api/v1/auth/refresh", {}, {
      refreshToken: initialStuTokens.refreshToken, // already rotated in F04!
    });
    const replayAudit = await db.queryOne<{ action: string }>(
      "SELECT action FROM audit_logs WHERE action = 'auth.refresh_rejected' ORDER BY timestamp DESC LIMIT 1;"
    );
    assert(
      replayAttempt.status === 401 && replayAudit?.action === "auth.refresh_rejected",
      "F13: Replaying a spent single-use refresh token fails 401 and records audit event"
    );

    // Suspended user immediate access revocation + login denial
    const tempPwHash = await hashPassword("TempUserPass123!");
    const tempUserId = "usr_stagef_susp";
    await db.execute(
      `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
       VALUES (?, 'org_sut_01', 'temp.suspended@example.test', ?, 'Temp', 'User', 'Temp User', 'active', ?, ?);`,
      [tempUserId, tempPwHash, Date.now(), Date.now()]
    );
    await db.execute("INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, 'role_student', ?);", [tempUserId, Date.now()]);

    const tempLogin = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "temp.suspended@example.test",
      password: "TempUserPass123!",
    });
    await db.execute("UPDATE users SET status = 'suspended' WHERE id = ?;", [tempUserId]);
    const tempAccessAfterSusp = await requestHttp(server, "GET", "/api/v1/auth/me", {
      Authorization: `Bearer ${tempLogin.data.accessToken}`,
    });
    const tempLoginAfterSusp = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: "temp.suspended@example.test",
      password: "TempUserPass123!",
    });
    assert(
      tempLogin.status === 200 && tempAccessAfterSusp.status === 403 && tempLoginAfterSusp.status === 401,
      "F14: Suspending a user immediately revokes existing JWT usage (403) and blocks new login attempts (401)"
    );

    // Non-string auth inputs rejected with 400
    const badTypeLogin = await requestHttp(server, "POST", "/api/v1/auth/login", {}, {
      email: { ne: null },
      password: 12345,
    });
    assert(badTypeLogin.status === 400, "F15: Non-string login credential types rejected cleanly with HTTP 400");

    // Production security configuration validation checks
    const savedEnv = config.env;
    const savedEphemeral = config.jwt.usingEphemeralFallback;
    try {
      config.env = "production";
      config.jwt.usingEphemeralFallback = true;
      const prodInvalid = validateSecurityConfiguration();
      config.jwt.usingEphemeralFallback = false;
      const prodValid = validateSecurityConfiguration();
      assert(
        !prodInvalid.valid && prodInvalid.criticalIssues.length > 0 && prodValid.valid,
        "F16: Production config validation flags missing JWT_SECRET as critical issue"
      );
    } finally {
      config.env = savedEnv;
      config.jwt.usingEphemeralFallback = savedEphemeral;
    }

    // Production CORS strict policy rejects disallowed Origin
    let corsBlockedInProd = false;
    try {
      config.env = "production";
      const prodApp = createApp();
      const prodSrv = http.createServer(prodApp);
      await new Promise<void>((r) => prodSrv.listen(0, "127.0.0.1", r));
      const evilCors = await requestHttp(prodSrv, "GET", "/health", {
        Origin: "https://evil-untrusted-origin.example",
      });
      corsBlockedInProd = evilCors.status === 500 && !evilCors.headers["access-control-allow-origin"];
      await new Promise<void>((r) => prodSrv.close(() => r()));
    } finally {
      config.env = savedEnv;
    }
    assert(corsBlockedInProd, "F17: Production CORS policy rejects unlisted browser origins");

    // =========================================================================
    // SECTION 4: ES-F05 — SYNCHRONIZATION & WORKSPACE ISOLATION
    // =========================================================================
    console.log("\n[Section 4] Synchronization & Workspace Isolation (ES-F05)");

    const page1 = await studentSdk.synchronization.pull({
      deviceId: "sdk-sync-dev",
      sinceCursor: 0,
      limit: 2,
    });
    const page2 = await studentSdk.synchronization.pull({
      deviceId: "sdk-sync-dev",
      sinceCursor: page1.sync.nextCursor,
      limit: 5,
    });
    await studentSdk.synchronization.ack("sdk-sync-dev", page2.sync.nextCursor);
    const resumed = await studentSdk.synchronization.pull({
      deviceId: "sdk-sync-dev",
    });
    const drained = await studentSdk.synchronization.pullAllIncremental("sdk-sync-dev", resumed.sync.nextCursor);
    const emptyAfterDrain = await studentSdk.synchronization.pull({
      deviceId: "sdk-sync-dev",
    });
    assert(
      page1.sync.events.length === 2 &&
        page1.sync.hasMore === true &&
        page2.sync.nextCursor > page1.sync.nextCursor &&
        resumed.sync.cursor === page2.sync.nextCursor &&
        resumed.sync.events.every((e) => e.seq > page2.sync.nextCursor) &&
        drained.nextCursor >= resumed.sync.nextCursor &&
        emptyAfterDrain.sync.events.length === 0,
      "F18: Incremental sync supports limit pagination, cursor ack persistence, and clean delta drain/resume"
    );

    const filteredSync = await studentSdk.synchronization.pull({
      deviceId: "sdk-sync-filter",
      sinceCursor: 0,
      limit: 50,
      entityTypes: ["assignment"],
    });
    assert(
      filteredSync.sync.events.length > 0 && filteredSync.sync.events.every((e) => e.entityType === "assignment"),
      "F19: Sync entityTypes query filter restricts returned delta records accurately"
    );

    // Enrollment drop produces revoke event & revokedSections visibility
    const tempSecRes = await adminSdk.sections.create({
      courseId: "crs_cs101",
      termId: "term_fa26",
      sectionCode: "CS101-SYNC",
      sectionName: "CS101 Sync Test Section",
      startDate: "2026-08-24",
      endDate: "2026-12-18",
      deliveryFormat: "online",
      maxEnrollment: 25,
    });
    const syncSecId = (tempSecRes.section as { id: string }).id;
    const stuProfileId = "prof_stu_001";
    const tempEnrRes = await adminSdk.enrollments.create({
      studentId: stuProfileId,
      sectionId: syncSecId,
      termId: "term_fa26",
    });
    const tempEnrId = (tempEnrRes.enrollment as { id: string }).id;
    const cursorBeforeDrop = (await studentSdk.synchronization.pull({ deviceId: "drop-watch", sinceCursor: 0, limit: 200 })).sync.nextCursor;
    await adminSdk.enrollments.updateStatus(tempEnrId, "dropped");
    const afterDropSync = await studentSdk.synchronization.pull({ deviceId: "drop-watch", sinceCursor: cursorBeforeDrop, limit: 50 });
    assert(
      afterDropSync.sync.revokedSections.includes(syncSecId) &&
        afterDropSync.sync.events.some((e) => e.entityType === "section_access" && e.action === "revoke"),
      "F20: Dropping student enrollment emits revoke delta event and adds section to revokedSections"
    );

    // FOUNDRY_APP_DNA Rule: Personal workspace push is ALWAYS forbidden (403)
    let workspacePushStatus = 0;
    try {
      await studentSdk.synchronization.attemptWorkspacePush({ localStudyNote: "My private flashcard" });
    } catch (err) {
      if (err instanceof FoundryApiError) workspacePushStatus = err.status;
    }
    assert(
      workspacePushStatus === 403,
      "F21: POST /api/v1/sync/workspace-push returns 403 enforcing personal workspace isolation"
    );

    // Cross-tenant sync isolation (NIS admin sees 0 SUT events)
    const nisSyncRes = await requestHttp(server, "GET", "/api/v1/sync?deviceId=nis-dev&sinceCursor=0", {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(
      nisSyncRes.status === 200 && Array.isArray(nisSyncRes.data.sync?.events) && nisSyncRes.data.sync.events.length === 0,
      "F22: Cross-tenant sync isolation prevents NIS tenant from receiving any SUT events"
    );

    // =========================================================================
    // SECTION 5: ES-F06 — SECURITY VERIFICATION & PoC EXPLOIT CHECKS
    // =========================================================================
    console.log("\n[Section 5] Security Verification & Exploit Proof-of-Concepts (ES-F06)");

    // Prepare a real assignment & student submission in sec_cs101_a (taught by prof.chen / usr_edu_01, NOT prof.smith / usr_edu_03)
    const createdAsg = await educatorSdk.assignments.create("sec_cs101_a", {
      title: "Stage F PoC Security Assignment",
      dueDate: "2026-11-15",
      maxPoints: 100,
      status: "published",
    });
    const asgId = createdAsg.assignment.id;

    const stuSubRes = await studentSdk.submissions.submit(asgId, {
      submissionType: "text",
      content: "Student solution for Stage F security verification.",
      status: "submitted",
    });
    const subId = (stuSubRes.submission as { id: string }).id;

    // Unassigned educator PoCs (prof.smith cannot mutate sec_cs101_a grades, assignments, materials, feedback, or submissions)
    const unassignedAsgCreate = await requestHttp(server, "POST", "/api/v1/sections/sec_cs101_a/assignments", {
      Authorization: `Bearer ${smithToken}`,
    }, { title: "Hijack Asg", dueDate: "2026-11-20" });
    const unassignedGradeCreate = await requestHttp(server, "POST", "/api/v1/sections/sec_cs101_a/grades", {
      Authorization: `Bearer ${smithToken}`,
    }, { studentId: stuProfileId, assignmentId: asgId, pointsEarned: 10, pointsPossible: 100 });
    const unassignedFeedback = await requestHttp(server, "POST", `/api/v1/submissions/${subId}/feedback`, {
      Authorization: `Bearer ${smithToken}`,
    }, { summary: "Unauthorized feedback" });
    const unassignedReturn = await requestHttp(server, "POST", `/api/v1/submissions/${subId}/return`, {
      Authorization: `Bearer ${smithToken}`,
    });
    const unassignedMat = await requestHttp(server, "POST", "/api/v1/sections/sec_cs101_a/materials", {
      Authorization: `Bearer ${smithToken}`,
    }, { title: "Hijack Material", resourceType: "document" });
    const unassignedMod = await requestHttp(server, "POST", "/api/v1/discussion-posts/dpost_demo_01_1/moderate", {
      Authorization: `Bearer ${smithToken}`,
    }, { reason: "Unauthorized moderation" });
    const unassignedRubricEval = await requestHttp(server, "POST", `/api/v1/submissions/${subId}/rubric-evaluation`, {
      Authorization: `Bearer ${smithToken}`,
    }, { rubricId: "rub_demo_01", criterionScores: [] });

    assert(
      unassignedAsgCreate.status === 403 &&
        unassignedGradeCreate.status === 403 &&
        unassignedFeedback.status === 403 &&
        unassignedReturn.status === 403 &&
        unassignedMat.status === 403 &&
        unassignedMod.status === 403 &&
        unassignedRubricEval.status === 403,
      "F23: Unassigned educator (prof.smith) receives 403 across assignments, grades, feedback, submission-return, materials, moderation, and rubric evaluations on sec_cs101_a"
    );

    // Non-admin blocked from diagnostics and database maintenance routes
    const stuDiag = await requestHttp(server, "GET", "/api/v1/admin/diagnostics", {
      Authorization: `Bearer ${studentSdk.getTokens().accessToken}`,
    });
    const eduBackup = await requestHttp(server, "POST", "/api/v1/admin/database/backups", {
      Authorization: `Bearer ${edu1Login.accessToken}`,
    });
    const unauthDiag = await requestHttp(server, "GET", "/api/v1/admin/diagnostics");
    assert(
      stuDiag.status === 403 && eduBackup.status === 403 && unauthDiag.status === 401,
      "F24: Diagnostics and backup maintenance routes block students/educators (403) and anonymous requests (401)"
    );

    // Spoofed PDF extension / MZ executable payload upload rejected with 400
    const spoofedPdfRes = await requestHttp(server, "POST", "/api/v1/sections/sec_cs101_a/materials", {
      Authorization: `Bearer ${edu1Login.accessToken}`,
    }, {
      title: "Spoofed Executable As PDF",
      resourceType: "document",
      fileName: "malware_payload.pdf",
      mimeType: "application/pdf",
      fileContentBase64: Buffer.from("MZ\x90\x00ThisIsAnExecutableHeader").toString("base64"),
      status: "published",
    });
    assert(
      spoofedPdfRes.status === 400,
      "F25: Executable magic bytes disguised with .pdf extension rejected cleanly (HTTP 400)"
    );

    // Valid PDF upload + sanitized Content-Disposition + nosniff + symlink confinement check
    const validPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "utf8");
    const validMatRes = await educatorSdk.materials.upload("sec_cs101_a", {
      title: "Stage F Valid Syllabus PDF",
      resourceType: "syllabus",
      fileName: 'syllabus;evil"name.pdf',
      mimeType: "application/pdf",
      fileContentBase64: validPdfBytes.toString("base64"),
      status: "published",
    });
    const matObj = validMatRes.material as { id: string; storageKey?: string };
    const dlResult = await studentSdk.materials.download(matObj.id);
    assert(
      Buffer.from(dlResult.data).equals(validPdfBytes) &&
        dlResult.contentDisposition !== null &&
        dlResult.contentDisposition.includes('filename="syllabus_evil_name.pdf"') &&
        Boolean(matObj.storageKey),
      "F26: Valid PDF downloads cleanly via SDK with sanitized Content-Disposition header"
    );

    // Symlink escape inside uploads directory blocked cleanly
    const secretOutsidePath = path.join(tempBase, "outside_secret.txt");
    fs.writeFileSync(secretOutsidePath, "SENSITIVE_SECRET_FILE");
    const symlinkName = `symlink_${Date.now()}.txt`;
    fs.symlinkSync(secretOutsidePath, path.join(tempUploadsDir, symlinkName));
    await db.execute(
      `INSERT INTO learning_resources (id, organization_id, section_id, title, resource_type, file_name, storage_key, mime_type, status, educator_id, created_at, updated_at)
       VALUES ('res_symlink_poc', 'org_sut_01', 'sec_cs101_a', 'Symlink PoC', 'document', 'secret.txt', ?, 'text/plain', 'published', 'usr_edu_01', ?, ?);`,
      [symlinkName, Date.now(), Date.now()]
    );
    const symlinkDlRes = await requestHttp(server, "GET", "/api/v1/materials/res_symlink_poc/download", {
      Authorization: `Bearer ${studentSdk.getTokens().accessToken}`,
    });
    assert(
      symlinkDlRes.status === 404 && !symlinkDlRes.raw.includes("SENSITIVE_SECRET_FILE"),
      "F27: Symlink pointing outside uploads confinement directory is blocked from download (404)"
    );

    // Security headers & X-Powered-By removal
    const secHeaderProbe = await requestHttp(server, "GET", "/health");
    assert(
      !secHeaderProbe.headers["x-powered-by"] &&
        secHeaderProbe.headers["x-content-type-options"] === "nosniff" &&
        secHeaderProbe.headers["x-frame-options"] === "DENY",
      "F28: HTTP responses strip X-Powered-By and include defensive security headers"
    );

    // Bounded query parameters & production error sanitization
    const hugeLimitRes = await requestHttp(server, "GET", "/api/v1/admin/users?limit=999999", {
      Authorization: `Bearer ${adminLogin.accessToken}`,
    });
    let sanitizedErrorInProd = false;
    try {
      config.env = "production";
      const errApp = createApp();
      // Attach a route on a tiny throw app using the actual errorHandler middleware
      const { errorHandler } = await import("../src/middleware/error_handler.js");
      const express = (await import("express")).default;
      const throwTest = express();
      throwTest.get("/boom", () => {
        throw new Error("SQLITE_INTERNAL_DETAIL: select * from secret_table");
      });
      throwTest.use(errorHandler);
      const errSrv = http.createServer(throwTest);
      await new Promise<void>((r) => errSrv.listen(0, "127.0.0.1", r));
      const boomRes = await requestHttp(errSrv, "GET", "/boom");
      sanitizedErrorInProd =
        boomRes.status === 500 &&
        !boomRes.raw.includes("SQLITE_INTERNAL_DETAIL") &&
        typeof boomRes.data.error === "string";
      void errApp;
      await new Promise<void>((r) => errSrv.close(() => r()));
    } finally {
      config.env = savedEnv;
    }
    assert(
      hugeLimitRes.status === 200 && (hugeLimitRes.data.count as number) <= 200 && sanitizedErrorInProd,
      "F29: Admin listing clamps limit <= 200 and production error handler suppresses internal error details"
    );

    // =========================================================================
    // SECTION 6: ES-F07 — DATABASE MAINTENANCE, BACKUP, TAMPER & ISOLATED RESTORE
    // =========================================================================
    console.log("\n[Section 6] Database Maintenance, Backup & Recovery (ES-F07)");

    const integrityRes = await adminSdk.admin.integrityCheck();
    const optimizeRes = await adminSdk.admin.optimizeDatabase();
    const capacityRes = await adminSdk.admin.databaseCapacity();
    assert(
      integrityRes.ok === true &&
        (integrityRes.integrity as { ok: boolean }).ok === true &&
        optimizeRes.ok === true &&
        capacityRes.ok === true &&
        typeof (capacityRes.capacity as { databaseSizeBytes: number }).databaseSizeBytes === "number",
      "F30: Admin database integrity-check, index optimize, and capacity metrics succeed"
    );

    const backupCreateRes = await adminSdk.admin.createBackup("stagef_verify");
    const backupId = (backupCreateRes.backup as { backupId: string }).backupId;
    const backupListRes = await adminSdk.admin.listBackups();
    const backupVerifyRes = await adminSdk.admin.verifyBackup(backupId);
    const restoreVerifyRes = await adminSdk.admin.verifyBackupRestore(backupId);
    assert(
      backupCreateRes.ok === true &&
        Array.isArray(backupListRes.backups) &&
        (backupListRes.backups as Array<{ backupId: string }>).some((b) => b.backupId === backupId) &&
        (backupVerifyRes.verification as { ok: boolean }).ok === true &&
        (restoreVerifyRes.restoreReport as { ok: boolean; cleanedUp: boolean }).ok === true &&
        (restoreVerifyRes.restoreReport as { cleanedUp: boolean }).cleanedUp === true,
      "F31: Hot VACUUM INTO backup creation, SHA-256 verification, and isolated restore test pass cleanly"
    );

    // Tamper detection & full filesystem restoreBackupToPaths test
    const tamperedBackupRes = await adminSdk.admin.createBackup("tamper_test");
    const tamperedId = (tamperedBackupRes.backup as { backupId: string }).backupId;
    const backupDbCopyPath = path.join(tempBackupsDir, tamperedId, "foundry_education.db");
    const origByteBuf = fs.readFileSync(backupDbCopyPath);
    origByteBuf[0] = origByteBuf[0] ^ 0xff;
    fs.writeFileSync(backupDbCopyPath, origByteBuf);

    const tamperedCheckRes = await requestHttp(server, "POST", `/api/v1/admin/database/backups/${tamperedId}/verify`, {
      Authorization: `Bearer ${adminLogin.accessToken}`,
    });
    const isolatedRestoreTargetDb = path.join(tempBase, "restored_target", "foundry_education.db");
    const isolatedRestoreTargetUploads = path.join(tempBase, "restored_target", "uploads");
    const restoredSummary = databaseMaintenanceService.restoreBackupToPaths(
      backupId,
      isolatedRestoreTargetDb,
      isolatedRestoreTargetUploads
    );
    assert(
      tamperedCheckRes.data.verification?.databaseChecksumValid === false &&
        tamperedCheckRes.data.ok === false &&
        fs.existsSync(isolatedRestoreTargetDb) &&
        restoredSummary.restoredFiles >= 1,
      "F32: Tampered backup snapshot fails SHA-256 checksum verification; clean backup restores to target path"
    );

    // =========================================================================
    // SECTION 7: ES-F09 & ES-F10 — DIAGNOSTICS, MAINTENANCE & DEMO RESET GUARD
    // =========================================================================
    console.log("\n[Section 7] System Diagnostics, Maintenance Gates & Demo Reset (ES-F09, ES-F10)");

    const readyRes = await requestHttp(server, "GET", "/ready");
    const adminDiagRes = await adminSdk.admin.diagnostics();
    const diagObj = adminDiagRes.diagnostics as Record<string, any>;
    assert(
      readyRes.status === 200 &&
        readyRes.data.ready === true &&
        diagObj.status === "healthy" &&
        diagObj.storage?.malwareScanning === "not_configured" &&
        diagObj.notifications?.externalChannels?.email === "not_configured" &&
        diagObj.database?.connected === true,
      "F33: Readiness probe and admin diagnostics report accurate operational and unconfigured external integration states"
    );

    // Maintenance mode returns 503 on academic writes while keeping /health & /ready responsive
    const savedMaint = config.maintenanceMode;
    const savedMaintReason = config.maintenanceReason;
    let maintWriteBlocked = false;
    let maintReadyStatus = 0;
    try {
      config.maintenanceMode = true;
      config.maintenanceReason = "Scheduled Stage F DB snapshot";
      const blockedWrite = await requestHttp(server, "POST", "/api/v1/sections/sec_cs101_a/assignments", {
        Authorization: `Bearer ${edu1Login.accessToken}`,
      }, { title: "Blocked during maint", dueDate: "2026-12-01" });
      const maintReady = await requestHttp(server, "GET", "/ready");
      maintWriteBlocked = blockedWrite.status === 503 && blockedWrite.data.status === "maintenance";
      maintReadyStatus = maintReady.status;
    } finally {
      config.maintenanceMode = savedMaint;
      config.maintenanceReason = savedMaintReason;
    }
    assert(
      maintWriteBlocked && maintReadyStatus === 503,
      "F34: Maintenance mode blocks academic mutations with 503 and flips /ready to 503"
    );

    // Demo reset endpoint blocked in production mode (403)
    const savedAllowReset = config.demo.allowResetEndpoint;
    let resetBlockedInProd = false;
    try {
      config.env = "production";
      config.demo.allowResetEndpoint = false;
      const prodResetRes = await requestHttp(server, "POST", "/api/v1/admin/demo/reset", {
        Authorization: `Bearer ${adminLogin.accessToken}`,
      });
      resetBlockedInProd = prodResetRes.status === 403;
    } finally {
      config.env = savedEnv;
      config.demo.allowResetEndpoint = savedAllowReset;
    }
    assert(resetBlockedInProd, "F35: POST /api/v1/admin/demo/reset is blocked (403) in production mode");

    // Demo reset works deterministically in test mode (using a separate isolated temp db? No—test against current tempDb, then verify counts & re-login cleanly if needed, OR run resetDemoDatabase after workflows so existing workflow state isn't wiped prematurely! Let's assert F35 now and run F50 demo reset at the very end!)

    // =========================================================================
    // SECTION 8: ES-F13 — END-TO-END WORKFLOWS 1–6
    // =========================================================================
    console.log("\n[Section 8] End-to-End Academic Workflows 1–6 (ES-F13)");

    // Workflow 1: Institution & Academic Setup Onboarding -> Course -> Section -> Enrollment -> Student sees course
    const newCourseRes = await adminSdk.courses.create({
      departmentId: "dept_cs",
      code: "CS-499",
      title: "Stage F Capstone Systems",
      credits: 4,
      level: "advanced",
      deliveryFormat: "hybrid",
    });
    const wf1CourseId = (newCourseRes.course as { id: string }).id;
    const wf1SecRes = await adminSdk.sections.create({
      courseId: wf1CourseId,
      termId: "term_fa26",
      sectionCode: "CS499-01",
      sectionName: "Capstone Systems Section 01",
      startDate: "2026-08-24",
      endDate: "2026-12-18",
      maxEnrollment: 30,
      deliveryFormat: "hybrid",
    });
    const wf1SecId = (wf1SecRes.section as { id: string }).id;
    await adminSdk.sections.assignEducator(wf1SecId, { educatorId: "prof_edu_01", role: "primary" });
    await adminSdk.enrollments.create({ studentId: stuProfileId, sectionId: wf1SecId, termId: "term_fa26" });
    const stuCoursesAfterWf1 = await studentSdk.enrollments.studentCourses();
    const stuHandShakeWf1 = await studentSdk.system.handshake("foundry-school-platform");
    assert(
      newCourseRes.ok === true &&
        stuHandShakeWf1.handshake.institution?.code === "SUT" &&
        (stuCoursesAfterWf1.courses as Array<{ id?: string; code?: string }>).some(
          (c) => c.id === wf1SecId || c.code === "CS-499"
        ),
      "F36 (Workflow 1): Institution -> Course -> Section -> Educator assignment -> Student enrollment -> Student visibility"
    );

    // Workflow 2: Coursework & Grading Lifecycle -> Assignment -> Submission -> Rubric -> Grade -> Publish -> Notification -> Progress & Sync
    const wf2Asg = await educatorSdk.assignments.create(wf1SecId, {
      title: "Capstone Architecture Spec",
      dueDate: "2026-12-05",
      maxPoints: 100,
      status: "published",
    });
    const wf2AsgId = wf2Asg.assignment.id;
    const wf2Sub = await studentSdk.submissions.submit(wf2AsgId, {
      submissionType: "text",
      content: "Complete distributed architecture proposal.",
      status: "submitted",
    });
    const wf2SubId = (wf2Sub.submission as { id: string }).id;

    const wf2Rubric = await educatorSdk.rubrics.create({
      name: "Capstone Rubric",
      criteria: [{ id: "c1", title: "Architecture Clarity", maxPoints: 100 }],
    });
    const wf2RubricId = (wf2Rubric.rubric as { id: string }).id;
    await educatorSdk.rubrics.evaluateSubmission(wf2SubId, {
      rubricId: wf2RubricId,
      criterionScores: [{ criterionId: "c1", score: 94, notes: "Strong design" }],
      comments: "Excellent architectural detail",
    });
    const wf2Fb = await educatorSdk.feedback.create(wf2SubId, {
      feedbackType: "summary",
      content: "Well-structured architecture document with clear service boundaries.",
    });
    await educatorSdk.feedback.publish((wf2Fb.feedback as { id: string }).id);
    const wf2Grade = await educatorSdk.grades.recordGrade(wf1SecId, {
      studentId: stuProfileId,
      assignmentId: wf2AsgId,
      submissionId: wf2SubId,
      pointsEarned: 94,
      pointsPossible: 100,
    });
    await educatorSdk.grades.publish(wf2Grade.grade.id);

    const wf2GradesStu = await studentSdk.grades.studentMe();
    const wf2NotifsStu = await studentSdk.notifications.list();
    const wf2ProgStu = await studentSdk.progress.studentMe();
    const wf2SyncPull = await studentSdk.synchronization.pull({ deviceId: "wf2-dev", sinceCursor: 0, limit: 100 });
    assert(
      wf2GradesStu.grades.some((g) => g.id === wf2Grade.grade.id && g.status === "published") &&
        Array.isArray(wf2NotifsStu.notifications) &&
        wf2ProgStu.ok === true &&
        wf2SyncPull.sync.events.some((e) => e.entityId === wf2AsgId || e.entityId === wf2Grade.grade.id),
      "F37 (Workflow 2): Assignment -> Submission -> Rubric -> Feedback -> Published Grade -> Notifications/Progress/Sync"
    );

    // Workflow 3: Assessment Lifecycle -> Question Bank -> Published Assessment -> Attempt -> Auto-score -> Publish Results
    const wf3Bank = await educatorSdk.assessments.createQuestionBank({
      name: "Stage F CS Bank",
      subject: "Computer Science",
    });
    const wf3BankId = (wf3Bank.bank as { id: string }).id;
    const wf3Question = await educatorSdk.assessments.createQuestion(wf3BankId, {
      type: "multiple_choice",
      prompt: "Which isolation boundary protects personal student notes?",
      options: ["workspace_push_403", "public_read"],
      correctAnswer: "workspace_push_403",
      points: 20,
    });
    const wf3Assessment = await educatorSdk.assessments.create(wf1SecId, {
      title: "Capstone Readiness Quiz",
      availableDate: "2026-01-01T00:00:00Z",
      closingDate: "2027-12-31T23:59:59Z",
      durationMinutes: 30,
      maxAttempts: 2,
      resultReleasePolicy: "manual",
      questions: [wf3Question.question],
    });
    const wf3AsmtId = (wf3Assessment.assessment as { id: string }).id;
    await educatorSdk.assessments.publish(wf3AsmtId);

    const stuPeekAsmt: any = await studentSdk.assessments.get(wf3AsmtId);
    const firstQ = stuPeekAsmt.assessment?.questions?.[0];
    const leakedAnswer =
      firstQ?.correctAnswer !== undefined ||
      firstQ?.correctAnswerJson !== undefined ||
      firstQ?.correct_answer_json !== undefined ||
      firstQ?.explanation !== undefined;
    const startedAttempt = await studentSdk.assessments.startAttempt(wf3AsmtId);
    const attemptId = (startedAttempt.attempt as { id: string }).id;
    const qId = (wf3Question.question as { id: string }).id;
    await studentSdk.assessments.submitAttempt(attemptId, [{ questionId: qId, answer: "workspace_push_403" }]);
    const attemptBeforePub = await studentSdk.assessments.getAttempt(attemptId);
    await educatorSdk.assessments.publishResults(wf3AsmtId);
    const attemptAfterPub = await studentSdk.assessments.getAttempt(attemptId);

    const detailF38 = `leakedAnswer=${leakedAnswer}, beforeScore=${JSON.stringify((attemptBeforePub.attempt as any)?.totalScore)}, afterScore=${JSON.stringify((attemptAfterPub.attempt as any)?.totalScore)}`;
    assert(
      !leakedAnswer &&
        (attemptBeforePub.attempt as { totalScore: number | null }).totalScore === null &&
        (attemptAfterPub.attempt as { totalScore: number | null }).totalScore === 20,
      "F38 (Workflow 3): Assessment hides answer keys & unreleased scores until educator publishes results",
      detailF38
    );

    // Workflow 4: Attendance & Calendar -> Record -> Correct with history -> Student sees calendar & attendance
    const wf4Att = await educatorSdk.attendance.record(wf1SecId, {
      studentId: stuProfileId,
      attendanceDate: "2026-10-12",
      status: "absent",
      notes: "Initial roll call",
    });
    const wf4AttId = (wf4Att.attendance as { id: string }).id;
    await educatorSdk.attendance.update(wf4AttId, {
      status: "excused",
      correctionReason: "Verified university travel letter",
    });
    const wf4Hist = await educatorSdk.attendance.history(wf4AttId);
    const wf4StuAtt = await studentSdk.attendance.studentMe();
    const wf4Cal = await educatorSdk.calendar.createEvent({
      title: "Capstone Design Review",
      eventType: "class_milestone",
      sectionId: wf1SecId,
      startTime: "2026-10-20T14:00:00Z",
      endTime: "2026-10-20T15:30:00Z",
      audienceScope: "section",
      audienceId: wf1SecId,
    });
    const wf4StuCal = await studentSdk.calendar.studentMe();
    assert(
      Array.isArray(wf4Hist.history) &&
        (wf4Hist.history as unknown[]).length >= 1 &&
        (wf4StuAtt.attendance as Array<{ id: string; status: string }>).some(
          (a) => a.id === wf4AttId && a.status === "excused"
        ) &&
        wf4Cal.ok === true &&
        (wf4StuCal.events as Array<{ title: string }>).some((e) => e.title === "Capstone Design Review"),
      "F39 (Workflow 4): Attendance record + correction history + section calendar event visible to enrolled student"
    );

    // Workflow 5: Communication & Support -> Conversation + Message + Discussion + Support Appointment
    const wf5Conv = await studentSdk.messaging.createConversation({
      subject: "Capstone Milestone Check-in",
      sectionId: wf1SecId,
      participantUserIds: [edu1Login.user.id],
    });
    const wf5ConvId = (wf5Conv.conversation as { id: string }).id;
    await studentSdk.messaging.sendMessage(wf5ConvId, { body: "Ready for architecture feedback." });
    const eduMsgs = await educatorSdk.messaging.listMessages(wf5ConvId);

    const wf5Topic = await educatorSdk.discussions.createTopic(wf1SecId, {
      title: "Week 1 Design Tradeoffs",
      body: "Post your architectural notes below.",
    });
    const wf5TopicId = (wf5Topic.topic as { id: string }).id;
    const wf5Post = await studentSdk.discussions.createPost(wf5TopicId, {
      content: "We separated institutional storage from local student notes.",
    });
    const wf5Appt = await studentSdk.studentSupport.requestAppointment({
      serviceId: "svc_advising",
      providerId: edu1Login.user.id,
      scheduledStart: "2026-11-18T11:00:00Z",
      scheduledEnd: "2026-11-18T11:30:00Z",
      studentNotes: "Discuss Capstone elective credit",
    });
    const wf5ApptId = (wf5Appt.appointment as { id: string }).id;
    await educatorSdk.studentSupport.confirmAppointment(wf5ApptId, "Confirmed confidential advisor note");
    const stuAppts = await studentSdk.studentSupport.studentAppointments();
    const fetchedAppt = (stuAppts.appointments as Array<Record<string, unknown>>).find((a) => a.id === wf5ApptId);
    assert(
      Array.isArray(eduMsgs.messages) &&
        (eduMsgs.messages as unknown[]).length >= 1 &&
        wf5Post.ok === true &&
        fetchedAppt?.status === "confirmed" &&
        !fetchedAppt?.providerNotesPrivate,
      "F40 (Workflow 5): Messaging, section discussion, and support appointment confirm without leaking private provider notes"
    );

    // Workflow 6: Governance, Tenant Isolation & Audit Trail
    const wf6Audit = await adminSdk.audit.listAdminLogs({ limit: 100 });
    const nisCrossCourse = await requestHttp(server, "GET", `/api/v1/courses/${wf1CourseId}`, {
      Authorization: `Bearer ${nisToken}`,
    });
    const nisCrossSection = await requestHttp(server, "GET", `/api/v1/sections/${wf1SecId}/gradebook`, {
      Authorization: `Bearer ${nisToken}`,
    });
    assert(
      wf6Audit.ok === true &&
        (wf6Audit.logs as Array<{ action: string }>).length > 0 &&
        nisCrossCourse.status === 404 &&
        (nisCrossSection.status === 403 || nisCrossSection.status === 404),
      "F41 (Workflow 6): Authoritative audit trail active and NIS tenant isolated from SUT Stage F records"
    );

    // Additional SDK validation & edge assertions (F42-F50)
    const sysVersion = await adminSdk.system.version();
    assert(
      sysVersion.version === "1.0.0-rc.1" && sysVersion.protocolVersion === "1.1.0",
      "F42: GET /api/v1/system/version returns 1.0.0-rc.1 release candidate metadata"
    );

    const sysCaps = await adminSdk.system.capabilities();
    assert(
      sysCaps.ok === true &&
        sysCaps.capabilities.storageDrivers.includes("sqlite_wal") &&
        sysCaps.capabilities.plannedStorageDrivers.includes("postgres_pool") &&
        sysCaps.capabilities.externalIntegrations.malwareScanning === "not_configured",
      "F43: GET /api/v1/system/capabilities transparently exposes implemented vs planned/unconfigured integrations"
    );

    const instMe = await studentSdk.institutions.me();
    const instInfo = await studentSdk.institutions.info();
    assert(
      instMe.institution.id === instInfo.institution.id && instMe.institution.code === "SUT",
      "F44: SDK institutions.me() and Foundry 1.1 institutions.info() resolve identical institution record"
    );

    const scheduleConflicts = await educatorSdk.schedules.checkConflicts({ sectionId: wf1SecId });
    assert(
      scheduleConflicts.ok === true && scheduleConflicts.hasConflicts === false,
      "F45: Schedule check-conflicts endpoint responds predictably within prototype capability envelope"
    );

    // SDK Student preferences update + Admin student archive/restore
    const prefUpdate = await studentSdk.students.updatePreferences({ theme: "dark", compactView: true });
    assert(prefUpdate.ok === true, "F46: SDK students.updatePreferences persists student workspace UI preferences");

    const stuList = await adminSdk.students.list({ limit: 5 });
    assert(
      stuList.ok === true && Array.isArray(stuList.students) && (stuList.students as unknown[]).length > 0,
      "F47: SDK students.list returns institutional student records"
    );

    // Logout revocation invalidates session immediately
    const tempLogoutRes = await educatorSdk.auth.logout();
    const eduPostLogoutMe = await requestHttp(server, "GET", "/api/v1/auth/me", {
      Authorization: `Bearer ${edu1Login.accessToken}`,
    });
    assert(
      tempLogoutRes.ok === true && eduPostLogoutMe.status === 401,
      "F48: SDK auth.logout revokes server session so subsequent bearer calls fail 401"
    );

    // Unauthenticated API access to protected resource fails 401
    const anonProtected = await requestHttp(server, "GET", "/api/v1/students/me/grades");
    assert(anonProtected.status === 401, "F49: Unauthenticated request to academic resource returns 401");

    // ES-F10: Deterministic demo reset works cleanly in test mode and wipes Stage F synthetic additions back to baseline
    const demoResetRes = await requestHttp(server, "POST", "/api/v1/admin/demo/reset", {
      Authorization: `Bearer ${adminLogin.accessToken}`,
    });
    const postResetCourseCheck = await db.queryOne<{ id: string }>(
      "SELECT id FROM courses WHERE id = ?;",
      [wf1CourseId]
    );
    const postResetSutCount = await db.queryOne<{ c: number }>(
      "SELECT COUNT(*) as c FROM student_profiles WHERE organization_id = 'org_sut_01';"
    );
    assert(
      demoResetRes.status === 200 &&
        demoResetRes.data.ok === true &&
        !postResetCourseCheck &&
        (postResetSutCount?.c ?? 0) === 30,
      "F50: POST /api/v1/admin/demo/reset deterministically resets database to canonical 30-student SUT demo baseline in test mode"
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    fs.rmSync(tempBase, { recursive: true, force: true });
  }

  console.log("\n=================================================");
  console.log(`STAGE F SUMMARY: ${stats.passed}/${stats.total} Passed (${stats.failed} Failed)`);
  console.log("=================================================");

  if (stats.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runStageFTests().catch((err) => {
  console.error("Stage F test suite encountered an unhandled exception:", err);
  process.exit(1);
});
