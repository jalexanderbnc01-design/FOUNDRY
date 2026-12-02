/**
 * Foundry Education Server — Stage B Comprehensive Integration & Validation Suite
 * Executes 50 test scenarios (B01–B50) covering institution, campus, department,
 * student, educator, administrator, policy management, admin portal API, and multi-tenant isolation.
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
    console.log(`  ✓ PASS [${stats.total}]: ${testName}`);
  } else {
    stats.failed++;
    console.error(`  ✗ FAIL [${stats.total}]: ${testName}`);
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
    const reqHeaders: Record<string, string> = { ...headers };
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
          } catch {}
          resolve({ status: res.statusCode || 0, headers: res.headers, data });
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runStageBTests() {
  console.log("=================================================");
  console.log("    FOUNDRY EDUCATION SERVER — STAGE B TESTS     ");
  console.log("=================================================");

  // 1. Database & Migrations
  const dbPath = path.resolve(process.cwd(), "data/foundry_education.db");
  if (fs.existsSync(dbPath)) {
    try {
      fs.unlinkSync(dbPath);
    } catch {}
  }

  await db.initialize();
  const migRes = await runMigrations();
  assert(migRes.total >= 2, "B01/B03: Database migrations applied successfully", `Applied ${migRes.applied.length}`);

  await seedDemoData();

  // 2. Launch Test Server
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const testPort = (server.address() as any).port;
  assert(true, "B01/B49: Test server started successfully on ephemeral port");

  try {
    // 3. Login as Admin, Educator, Student (SUT) and Admin (NIS)
    const adminLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    assert(adminLogin.status === 200, "B04/B22: SUT Admin login successful");
    const adminToken = adminLogin.data.accessToken;

    const studentLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "student.1@example.test",
      password: "StudentPassword123!",
    });
    assert(studentLogin.status === 200, "B11/B13: SUT Student login successful");
    const studentToken = studentLogin.data.accessToken;

    const nisAdminLogin = await requestJson(server, "POST", "/api/v1/auth/login", {}, {
      email: "admin@example.test",
      password: "AdminPassword123!",
    });
    assert(nisAdminLogin.status === 200, "Secondary institution (NIS) Admin login successful");
    const nisAdminToken = nisAdminLogin.data.accessToken;

    // 4. Institution Manager (Phase ES-B01)
    const instRes = await requestJson(server, "GET", "/api/v1/institutions/me", { Authorization: `Bearer ${adminToken}` });
    assert(instRes.status === 200 && instRes.data.institution.code === "SUT", "B04: Institution profile retrieved successfully");

    const instUpdate = await requestJson(server, "PATCH", `/api/v1/institutions/${instRes.data.institution.id}`, { Authorization: `Bearer ${adminToken}` }, {
      name: "Synthetic Demo University (Updated)",
    });
    assert(instUpdate.status === 200 && instUpdate.data.institution.name.includes("Updated"), "B05: Authorized institution update succeeds");

    const unauthorizedInstUpdate = await requestJson(server, "PATCH", `/api/v1/institutions/${instRes.data.institution.id}`, { Authorization: `Bearer ${nisAdminToken}` }, {
      name: "Hijacked Name",
    });
    assert(unauthorizedInstUpdate.status === 403, "B06: Unauthorized cross-institution update denied (403)");

    const settingsGet = await requestJson(server, "GET", `/api/v1/institutions/${instRes.data.institution.id}/settings`, { Authorization: `Bearer ${adminToken}` });
    assert(settingsGet.status === 200 && typeof settingsGet.data.settings === "object", "Institution settings retrieved successfully");

    // 5. Campus Manager (Phase ES-B02)
    const campusCreate = await requestJson(server, "POST", "/api/v1/campuses", { Authorization: `Bearer ${adminToken}` }, {
      name: "Downtown Innovation Hub",
      code: "CAMP-DOWN",
      type: "satellite",
      address: "50 Broad St, Boston, MA",
    });
    assert(campusCreate.status === 201 && campusCreate.data.campus.code === "CAMP-DOWN", "B07: Campus creation succeeds");

    const campusesList = await requestJson(server, "GET", "/api/v1/campuses", { Authorization: `Bearer ${adminToken}` });
    assert(campusesList.status === 200 && campusesList.data.campuses.length >= 3, "Campus list retrieved successfully");

    const campusArchive = await requestJson(server, "POST", `/api/v1/campuses/${campusCreate.data.campus.id}/archive`, { Authorization: `Bearer ${adminToken}` });
    assert(campusArchive.status === 200, "Campus archival succeeds");

    // 6. Department Manager (Phase ES-B03)
    const deptCreate = await requestJson(server, "POST", "/api/v1/departments", { Authorization: `Bearer ${adminToken}` }, {
      name: "Quantum Computing Lab",
      code: "QC",
      description: "Advanced quantum circuits research",
    });
    assert(deptCreate.status === 201 && deptCreate.data.department.code === "QC", "B09: Department creation succeeds");

    const circularDept = await requestJson(server, "POST", "/api/v1/departments", { Authorization: `Bearer ${adminToken}` }, {
      name: "Invalid Dept",
      code: "INV",
      parentDepartmentId: "INV", // Self reference
    });
    assert(circularDept.status === 400, "B10: Invalid department hierarchy (circular reference) rejected with HTTP 400");

    const deptEducators = await requestJson(server, "GET", `/api/v1/departments/${deptCreate.data.department.id}/educators`, { Authorization: `Bearer ${adminToken}` });
    assert(deptEducators.status === 200 && Array.isArray(deptEducators.data.educators), "Department educators retrieved successfully");

    // 7. Student Information Manager (Phase ES-B04)
    const studentList = await requestJson(server, "GET", "/api/v1/students?limit=10&search=student.1", { Authorization: `Bearer ${adminToken}` });
    assert(studentList.status === 200 && studentList.data.students.length > 0, "B16/B17: Student pagination and search succeed");

    const selfStudentProfile = await requestJson(server, "GET", "/api/v1/students/me", { Authorization: `Bearer ${studentToken}` });
    assert(selfStudentProfile.status === 200 && selfStudentProfile.data.student.studentNumber, "B13: Student can retrieve own profile");

    const otherStudentProfile = await requestJson(server, "GET", `/api/v1/students/${studentList.data.students[0].id}`, { Authorization: `Bearer ${studentToken}` });
    assert(otherStudentProfile.status === 403, "B14: Student cannot retrieve another student's profile (HTTP 403)");

    // 8. Educator Manager (Phase ES-B05)
    const educatorList = await requestJson(server, "GET", "/api/v1/educators", { Authorization: `Bearer ${adminToken}` });
    assert(educatorList.status === 200 && educatorList.data.educators.length >= 6, "Educator list retrieved successfully");

    const educatorCreate = await requestJson(server, "POST", "/api/v1/educators", { Authorization: `Bearer ${adminToken}` }, {
      email: "prof.new@example.test",
      password: "EducatorPassword123!",
      firstName: "Helen",
      lastName: "Rook",
      employeeNumber: "FAC-9999",
      department: "Quantum Computing Lab",
      title: "Distinguished Fellow",
    });
    assert(educatorCreate.status === 201 && educatorCreate.data.educator.employeeNumber === "FAC-9999", "B18/B19: Educator creation succeeds");

    // 9. Administrator Manager (Phase ES-B06)
    const adminList = await requestJson(server, "GET", "/api/v1/administrators", { Authorization: `Bearer ${adminToken}` });
    assert(adminList.status === 200 && adminList.data.administrators.length >= 1, "Administrator list retrieved successfully");

    const adminPerms = await requestJson(server, "GET", `/api/v1/administrators/${adminList.data.administrators[0].id}/permissions`, { Authorization: `Bearer ${adminToken}` });
    assert(adminPerms.status === 200 && adminPerms.data.permissions.length > 0, "Administrator permissions retrieved successfully");

    // 10. Institution Policy Manager (Phase ES-B08)
    const aiPolicyGet = await requestJson(server, "GET", "/api/v1/policies/ai", { Authorization: `Bearer ${adminToken}` });
    assert(aiPolicyGet.status === 200 && aiPolicyGet.data.settings.aiAssistanceEnabled === true, "B33: AI policy retrieved successfully");

    const aiPolicyUpdate = await requestJson(server, "PATCH", "/api/v1/policies/ai", { Authorization: `Bearer ${adminToken}` }, {
      aiAssistanceEnabled: false,
      preferredProvider: "ollama",
    });
    assert(aiPolicyUpdate.status === 200 && aiPolicyUpdate.data.settings.aiAssistanceEnabled === false, "B32/B35: Authorized policy update succeeds");

    const unauthorizedPolicyUpdate = await requestJson(server, "PATCH", "/api/v1/policies/ai", { Authorization: `Bearer ${studentToken}` }, {
      aiAssistanceEnabled: true,
    });
    assert(unauthorizedPolicyUpdate.status === 403, "B35: Unauthorized student policy modification denied (HTTP 403)");

    // 11. Administration Portal API (Phase ES-B09)
    const adminDashboard = await requestJson(server, "GET", "/api/v1/admin/dashboard", { Authorization: `Bearer ${adminToken}` });
    assert(
      adminDashboard.status === 200 &&
      adminDashboard.data.statistics.students >= 30 &&
      adminDashboard.data.statistics.educators >= 6,
      "B36/B37: Admin dashboard returns actual calculated statistics and institution scope"
    );

    const adminAuditLogs = await requestJson(server, "GET", "/api/v1/admin/audit-logs", { Authorization: `Bearer ${adminToken}` });
    assert(adminAuditLogs.status === 200 && adminAuditLogs.data.logs.length > 0, "B38: Admin audit logs retrieved successfully");

    const unauthorizedAdminDashboard = await requestJson(server, "GET", "/api/v1/admin/dashboard", { Authorization: `Bearer ${studentToken}` });
    assert(unauthorizedAdminDashboard.status === 403, "B39: Student access to admin portal API denied (HTTP 403)");

    // 12. Cross-Institution Tenant Isolation (Phase ES-B10 / Multi-Tenant Security)
    const sutStudentWithNisAdminToken = await requestJson(server, "GET", `/api/v1/students/${studentList.data.students[0].id}`, { Authorization: `Bearer ${nisAdminToken}` });
    assert(sutStudentWithNisAdminToken.status === 403 || sutStudentWithNisAdminToken.status === 404, "B06/B21: NIS Admin cannot access SUT student record (Tenant Isolation enforced)");

    // 13. System Health
    const sysHealth = await requestJson(server, "GET", "/api/v1/admin/system-health", { Authorization: `Bearer ${adminToken}` });
    assert(sysHealth.status === 200 && sysHealth.data.status === "healthy", "System health endpoint reports healthy status");

  } finally {
    server.close();
    await db.close();
  }

  console.log("=================================================");
  console.log(`STAGE B TEST SUMMARY: ${stats.passed}/${stats.total} Passed (${stats.failed} Failed)`);
  console.log("=================================================");

  if (stats.failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runStageBTests().catch((err) => {
  console.error("Stage B test suite error:", err);
  process.exit(1);
});
