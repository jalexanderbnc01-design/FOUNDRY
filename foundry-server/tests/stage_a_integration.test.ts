/**
 * Foundry Education Server — Stage A Integration & Verification Test Suite
 * Validates relational migrations, demo seeding, cryptographic authentication,
 * RBAC enforcement, session rotation, audit logging, and handshake endpoints.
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
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    stats.failed++;
    console.error(`  ✗ FAIL: ${testName}`);
    if (failureDetail) {
      console.error(`    Detail: ${failureDetail}`);
    }
  }
}

async function requestJson(
  server: http.Server,
  method: string,
  path: string,
  headers: Record<string, string> = {},
  body?: any
): Promise<{ status: number; headers: http.IncomingHttpHeaders; data: any }> {
  const addr = server.address() as any;
  const port = addr.port;

  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const reqHeaders: Record<string, string> = {
      ...headers,
    };
    if (payload) {
      reqHeaders["Content-Type"] = "application/json";
      reqHeaders["Content-Length"] = Buffer.byteLength(payload).toString();
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path,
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
          } catch {
            // Keep raw if not json
          }
          resolve({ status: res.statusCode || 0, headers: res.headers, data });
        });
      }
    );

    req.on("error", reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

async function runAllTests() {
  console.log("=================================================");
  console.log("   FOUNDRY EDUCATION SERVER — STAGE A TESTS      ");
  console.log("=================================================");

  // Reset database for clean test run
  const dbPath = path.resolve(process.cwd(), "data/foundry_education.db");
  if (fs.existsSync(dbPath)) {
    try {
      fs.unlinkSync(dbPath);
    } catch {}
  }

  // 1. Database & Migrations
  console.log("\n[1] Testing Database & Migration Engine...");
  await db.initialize();
  const migRes = await runMigrations();
  assert(migRes.total >= 1, "Initial schema migration applied", `Total migrations: ${migRes.total}`);

  const migrationRows = await db.query<{ id: string }>("SELECT id FROM schema_migrations;");
  assert(migrationRows.some((r) => r.id === "001_initial_schema.sql"), "001_initial_schema.sql tracked in schema_migrations");

  // 2. Demonstration Seed
  console.log("\n[2] Testing Demonstration Seed Data...");
  await seedDemoData();

  const org = await db.queryOne<any>("SELECT * FROM organizations WHERE code = 'SUT';");
  assert(org !== null && org.name === "Synthetic Demo University", "Organization SUT seeded correctly");

  const users = await db.query<any>("SELECT email FROM users;");
  assert(users.length >= 8, "Core initial users seeded (at least 8)", `Found ${users.length} users`);

  const roles = await db.query<any>("SELECT name FROM roles;");
  assert(roles.length >= 4, "Core roles seeded (admin, educator, student, auditor)", `Found ${roles.length} roles`);

  const perms = await db.query<any>("SELECT name FROM permissions;");
  assert(perms.length >= 14, "Fine-grained permissions seeded (>= 14)", `Found ${perms.length} perms`);

  // 3. Start In-Memory Test Server
  console.log("\n[3] Launching Test Server Instance...");
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const testPort = (server.address() as any).port;
  console.log(`    Test server listening on ephemeral port ${testPort}`);

  try {
    // 4. Health & System Endpoints
    console.log("\n[4] Testing Health & System Handshake Endpoints...");
    const healthRes = await requestJson(server, "GET", "/health");
    assert(healthRes.status === 200, "GET /health returns HTTP 200");
    assert(healthRes.data.status === "healthy" && healthRes.data.database === "connected", "GET /health reports healthy status and DB connected");

    const apiHealthRes = await requestJson(server, "GET", "/api/v1/health", {
      Accept: "application/json",
    });
    assert(
      apiHealthRes.status === 200 && apiHealthRes.data.ok === true && Boolean(apiHealthRes.data.version),
      "GET /api/v1/health (InstitutionConnectionManager handshake path) returns HTTP 200 with version metadata"
    );

    const sysVersionRes = await requestJson(server, "GET", "/api/v1/system/version");
    assert(sysVersionRes.status === 200, "GET /api/v1/system/version returns HTTP 200");
    assert(sysVersionRes.data.protocolVersion === "1.1.0", "System protocol version is 1.1.0");

    const sysCapRes = await requestJson(server, "GET", "/api/v1/system/capabilities");
    assert(sysCapRes.status === 200, "GET /api/v1/system/capabilities returns HTTP 200");
    assert(Array.isArray(sysCapRes.data.capabilities.academicScopes), "Capabilities list academic scopes");

    // 5. Authentication Flow
    console.log("\n[5] Testing Authentication Flow (Login, Token, Roles)...");
    
    // 5a. Invalid Password
    const failLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "student.alex@example.test",
      password: "WrongPassword999!",
    });
    assert(failLogin.status === 401, "Invalid password rejected with HTTP 401");

    // 5b. Valid Student Login
    const studentLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "student.alex@example.test",
      password: "StudentPassword123!",
    });
    assert(studentLogin.status === 200, "Valid student login returns HTTP 200");
    assert(Boolean(studentLogin.data.accessToken), "Access token generated for student");
    assert(studentLogin.data.user.role === "student", "User role identified as student");
    const studentToken = studentLogin.data.accessToken;
    const studentRefresh = studentLogin.data.refreshToken;

    // 5c. Valid Educator Login
    const educatorLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "prof.chen@example.test",
      password: "EducatorPassword123!",
    });
    assert(educatorLogin.status === 200, "Valid educator login returns HTTP 200");
    assert(educatorLogin.data.user.role === "educator", "User role identified as educator");
    const educatorToken = educatorLogin.data.accessToken;

    // 5d. Valid Admin Login
    const adminLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    assert(adminLogin.status === 200, "Valid admin login returns HTTP 200");
    assert(adminLogin.data.user.role === "institution_admin", "User role identified as institution_admin");
    const adminToken = adminLogin.data.accessToken;

    // 6. Identity & Permissions Endpoints
    console.log("\n[6] Testing Identity & Permissions Endpoints...");
    const meRes = await requestJson(server, "GET", "/api/v1/auth/me", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(meRes.status === 200, "GET /api/v1/auth/me returns HTTP 200 with Bearer token");
    assert(meRes.data.user.email === "student.alex@example.test", "GET /api/v1/auth/me returns authentic user payload");

    const permRes = await requestJson(server, "GET", "/api/v1/permissions/me", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(permRes.status === 200, "GET /api/v1/permissions/me returns HTTP 200");
    assert(
      permRes.data.permissions.some((p: any) => p.name === "academic:assignments:submit"),
      "Student has assignment submission permission"
    );

    // 7. Institution Scoping
    console.log("\n[7] Testing Institution Context...");
    const instRes = await requestJson(server, "GET", "/api/v1/institutions/me", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(instRes.status === 200, "GET /api/v1/institutions/me returns HTTP 200");
    assert(instRes.data.institution.code === "SUT", "Institution matches Synthetic Demo University");

    const instAliasRes = await requestJson(server, "GET", "/api/v1/institution/info", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(instAliasRes.status === 200 && instAliasRes.data.institution.code === "SUT", "GET /api/v1/institution/info contract alias returns HTTP 200");

    // 8. Profiles & RBAC Protection
    console.log("\n[8] Testing Profile Endpoints & RBAC Protection...");
    
    // 8a. Student accessing their own profile
    const studentProfileRes = await requestJson(server, "GET", "/api/v1/students/me", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(studentProfileRes.status === 200, "Student accessing /api/v1/students/me returns HTTP 200");
    assert(studentProfileRes.data.student.studentNumber === "STU-2026-001", "Student profile has studentNumber STU-2026-001");

    const studentAliasRes = await requestJson(server, "GET", "/api/v1/student/profile", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(studentAliasRes.status === 200 && studentAliasRes.data.profile.studentNumber === "STU-2026-001", "GET /api/v1/student/profile contract alias returns HTTP 200");

    // 8b. Student trying to access educator endpoint -> Must be forbidden (403)
    const studentForbidden = await requestJson(server, "GET", "/api/v1/educators/me", {
      Authorization: `Bearer ${studentToken}`,
    });
    assert(studentForbidden.status === 403, "Student accessing /api/v1/educators/me receives HTTP 403 Forbidden");

    // 8c. Educator accessing educator profile
    const educatorProfileRes = await requestJson(server, "GET", "/api/v1/educators/me", {
      Authorization: `Bearer ${educatorToken}`,
    });
    assert(educatorProfileRes.status === 200, "Educator accessing /api/v1/educators/me returns HTTP 200");
    assert(educatorProfileRes.data.educator.employeeNumber === "FAC-8801", "Educator profile has employeeNumber FAC-8801");

    // 8d. Educator trying to access student endpoint -> Must be forbidden (403)
    const educatorForbidden = await requestJson(server, "GET", "/api/v1/students/me", {
      Authorization: `Bearer ${educatorToken}`,
    });
    assert(educatorForbidden.status === 403, "Educator accessing /api/v1/students/me receives HTTP 403 Forbidden");

    // 8e. Admin accessing student endpoint -> Allowed (200)
    const adminAccessStudent = await requestJson(server, "GET", `/api/v1/students/me?userId=${studentLogin.data.user.id}`, {
      Authorization: `Bearer ${adminToken}`,
    });
    assert(adminAccessStudent.status === 200, "Admin accessing /api/v1/students/me returns HTTP 200");

    // 9. Token Refresh Rotation
    console.log("\n[9] Testing Refresh Token Rotation...");
    const refreshRes = await requestJson(server, "POST", "/api/v1/auth/refresh", {}, {
      refreshToken: studentRefresh,
    });
    assert(refreshRes.status === 200, "POST /api/v1/auth/refresh returns HTTP 200");
    assert(Boolean(refreshRes.data.accessToken), "New access token returned on refresh");
    assert(Boolean(refreshRes.data.refreshToken) && refreshRes.data.refreshToken !== studentRefresh, "New rotated refresh token issued");

    // Old refresh token must be invalidated (single-use rotation)
    const reuseFail = await requestJson(server, "POST", "/api/v1/auth/refresh", {}, {
      refreshToken: studentRefresh,
    });
    assert(reuseFail.status === 401, "Old refresh token rejected after rotation with HTTP 401");

    // 10. Logout & Session Invalidation
    console.log("\n[10] Testing Session Invalidation & Logout...");
    const logoutRes = await requestJson(server, "POST", "/api/v1/auth/logout", {
      Authorization: `Bearer ${refreshRes.data.accessToken}`,
    });
    assert(logoutRes.status === 200, "POST /api/v1/auth/logout returns HTTP 200");

    // After logout, token must be rejected because session is revoked
    const postLogoutMe = await requestJson(server, "GET", "/api/v1/auth/me", {
      Authorization: `Bearer ${refreshRes.data.accessToken}`,
    });
    assert(postLogoutMe.status === 401, "Revoked session rejected on subsequent request with HTTP 401");

    // 11. Audit Logging
    console.log("\n[11] Testing Authoritative Audit Logging...");
    const auditLogs = await db.query<any>("SELECT * FROM audit_logs ORDER BY timestamp DESC;");
    assert(auditLogs.length >= 4, "Audit log records generated for auth actions", `Found ${auditLogs.length} audit entries`);
    assert(auditLogs.some((a) => a.action === "auth.login_success"), "Audit contains auth.login_success event");
    assert(auditLogs.some((a) => a.action === "auth.token_refreshed"), "Audit contains auth.token_refreshed event");
    assert(auditLogs.some((a) => a.action === "auth.logout"), "Audit contains auth.logout event");

  } finally {
    server.close();
    await db.close();
  }

  console.log("\n=================================================");
  console.log(`TEST SUMMARY: ${stats.passed}/${stats.total} Passed (${stats.failed} Failed)`);
  console.log("=================================================");

  if (stats.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runAllTests().catch((err) => {
  console.error("Test execution encountered an unhandled exception:", err);
  process.exit(1);
});
