/**
 * Foundry Education Server — Synthetic Performance Benchmark Suite (ES-F08)
 * Benchmarks real SQLite + Express API response latencies, memory footprint, and DB disk usage
 * across Small (100 students), Medium (1,000 students), and Large (10,000 students) datasets.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";

const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), "foundry-bench-"));
const benchDbPath = path.join(tempBase, "benchmark.sqlite");
process.env.SQLITE_DB_PATH = benchDbPath;
process.env.UPLOADS_DIR = path.join(tempBase, "uploads");
process.env.BACKUP_DIR = path.join(tempBase, "backups");
process.env.JWT_SECRET = "foundry_benchmark_jwt_secret_key_for_local_perf_eval_2026";
process.env.SERVER_MODE = "test";
process.env.NODE_ENV = "test";

interface OperationMetric {
  operation: string;
  samples: number;
  medianMs: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
  errors: number;
}

interface TierResult {
  tier: string;
  studentCount: number;
  enrollmentCount: number;
  gradeCount: number;
  dbSizeBytes: number;
  rssMb: number;
  heapUsedMb: number;
  operations: OperationMetric[];
  concurrentMixed25: {
    totalRequests: number;
    totalDurationMs: number;
    throughputReqPerSec: number;
    p95Ms: number;
    errors: number;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Number(sorted[idx].toFixed(2));
}

async function measureRequest(
  server: http.Server,
  method: string,
  reqPath: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<{ status: number; durationMs: number }> {
  const addr = server.address() as { port: number };
  const start = performance.now();
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path: reqPath,
        method,
        headers: {
          ...headers,
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          resolve({ status: res.statusCode || 500, durationMs: performance.now() - start });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function benchmarkOp(
  name: string,
  iterations: number,
  fn: () => Promise<{ status: number; durationMs: number }>
): Promise<OperationMetric> {
  const durations: number[] = [];
  let errors = 0;
  for (let i = 0; i < iterations; i++) {
    const res = await fn();
    durations.push(res.durationMs);
    if (res.status >= 400) errors++;
  }
  const sorted = [...durations].sort((a, b) => a - b);
  return {
    operation: name,
    samples: iterations,
    medianMs: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    errors,
  };
}

async function runBenchmark(): Promise<void> {
  const { db } = await import("../src/database/index.js");
  const { runMigrations } = await import("../src/database/migrations/migrator.js");
  const { seedDemoData } = await import("../src/database/seed/demo_seed.js");
  const { hashPassword } = await import("../src/security/passwords.js");
  const { createApp } = await import("../src/app.js");

  await db.initialize();
  await runMigrations();
  await seedDemoData();

  // Silence verbose HTTP console logs during tight benchmark loops
  const origLog = console.log;
  const silentLog = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith("[HTTP]")) return;
    origLog(...args);
  };
  console.log = silentLog;

  const app = createApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    const loginHelper = async (email: string, password: string) => {
      const addr = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json: any = await res.json();
      if (res.status !== 200 || !json.accessToken) {
        throw new Error(`Benchmark login failed for ${email}: HTTP ${res.status} ${JSON.stringify(json)}`);
      }
      return json.accessToken as string;
    };

    const studentToken = await loginHelper("student.alex@example.test", "StudentPassword123!");
    const educatorToken = await loginHelper("prof.chen@example.test", "EducatorPassword123!");
    const adminToken = await loginHelper("admin@example.test", "AdminPassword123!");

    const preHashedPassword = await hashPassword("SyntheticStudent!2026");
    const tiers = [
      { label: "Small", targetStudents: 100 },
      { label: "Medium", targetStudents: 1000 },
      { label: "Large", targetStudents: 10000 },
    ];

    const results: TierResult[] = [];
    let currentIndex = 0;

    for (const tier of tiers) {
      const existingRow = await db.queryOne<{ c: number }>(
        "SELECT COUNT(*) as c FROM student_profiles WHERE organization_id = 'org_sut_01';"
      );
      const existingCount = existingRow?.c || 0;
      const toAdd = Math.max(0, tier.targetStudents - existingCount);

      if (toAdd > 0) {
        const now = Date.now();
        await db.transaction(async () => {
          for (let i = 0; i < toAdd; i++) {
            currentIndex++;
            const userId = `usr_bench_${currentIndex}`;
            const stuId = `stu_bench_${currentIndex}`;
            const secId = currentIndex % 2 === 0 ? "sec_cs101_a" : "sec_cs201_a";
            await db.execute(
              `INSERT INTO users (id, organization_id, email, password_hash, first_name, last_name, display_name, status, created_at, updated_at)
               VALUES (?, 'org_sut_01', ?, ?, 'Bench', ?, ?, 'active', ?, ?);`,
              [userId, `bench.stu.${currentIndex}@example.test`, preHashedPassword, `Stu${currentIndex}`, `Bench Stu ${currentIndex}`, now, now]
            );
            await db.execute(
              `INSERT INTO user_roles (user_id, role_id, assigned_at) VALUES (?, 'role_student', ?);`,
              [userId, now]
            );
            await db.execute(
              `INSERT INTO student_profiles (id, user_id, organization_id, student_number, program, grade_level, enrollment_status, cohort_year, created_at, updated_at)
               VALUES (?, ?, 'org_sut_01', ?, 'B.S. Computer Science', 'Sophomore', 'active', 2026, ?, ?);`,
              [stuId, userId, `BENCH-${String(currentIndex).padStart(6, "0")}`, now, now]
            );
            await db.execute(
              `INSERT INTO enrollments (id, organization_id, student_id, section_id, term_id, status, enrolled_at, created_at, updated_at)
               VALUES (?, 'org_sut_01', ?, ?, 'term_fa26', 'enrolled', ?, ?, ?);`,
              [`enr_bench_${currentIndex}`, stuId, secId, now, now, now]
            );
            await db.execute(
              `INSERT INTO gradebook_entries (id, organization_id, student_id, section_id, points_earned, points_possible, percentage, letter_grade, status, educator_id, graded_at, published_at, created_at, updated_at)
               VALUES (?, 'org_sut_01', ?, ?, ?, 100.0, ?, 'A', 'published', 'usr_edu_01', ?, ?, ?, ?);`,
              [`grd_bench_${currentIndex}`, stuId, secId, 85 + (currentIndex % 15), 85 + (currentIndex % 15), now, now, now, now]
            );
          }
        });
      }

      const iterations = 15;
      const operations: OperationMetric[] = [];

      // Keep total logins per minute cleanly below the 15/min IP login rate limit while measuring real PBKDF2 timing
      operations.push(
        await benchmarkOp("POST /api/v1/auth/login", 3, () =>
          measureRequest(server, "POST", "/api/v1/auth/login", {}, { email: "student.alex@example.test", password: "StudentPassword123!" })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/students/me/progress", iterations, () =>
          measureRequest(server, "GET", "/api/v1/students/me/progress", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/students/me/courses", iterations, () =>
          measureRequest(server, "GET", "/api/v1/students/me/courses", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/sections/sec_cs101_a/roster", iterations, () =>
          measureRequest(server, "GET", "/api/v1/sections/sec_cs101_a/roster", { Authorization: `Bearer ${educatorToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/students/me/assignments", iterations, () =>
          measureRequest(server, "GET", "/api/v1/students/me/assignments", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/sections/sec_cs101_a/gradebook", iterations, () =>
          measureRequest(server, "GET", "/api/v1/sections/sec_cs101_a/gradebook", { Authorization: `Bearer ${educatorToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/students/me/grades/summary", iterations, () =>
          measureRequest(server, "GET", "/api/v1/students/me/grades/summary", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/notifications", iterations, () =>
          measureRequest(server, "GET", "/api/v1/notifications", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/sync?sinceCursor=0&limit=50", iterations, () =>
          measureRequest(server, "GET", "/api/v1/sync?deviceId=bench-dev&sinceCursor=0&limit=50", { Authorization: `Bearer ${studentToken}` })
        )
      );
      operations.push(
        await benchmarkOp("GET /api/v1/students?search=Stu50", iterations, () =>
          measureRequest(server, "GET", "/api/v1/students?search=Stu50", { Authorization: `Bearer ${adminToken}` })
        )
      );

      // Concurrent mixed read test (25 parallel requests)
      const concStart = performance.now();
      const concCalls = Array.from({ length: 25 }, (_, i) => {
        if (i % 3 === 0) return measureRequest(server, "GET", "/api/v1/students/me/courses", { Authorization: `Bearer ${studentToken}` });
        if (i % 3 === 1) return measureRequest(server, "GET", "/api/v1/students/me/grades/summary", { Authorization: `Bearer ${studentToken}` });
        return measureRequest(server, "GET", "/api/v1/sections/sec_cs101_a/gradebook", { Authorization: `Bearer ${educatorToken}` });
      });
      const concRes = await Promise.all(concCalls);
      const concTotalMs = performance.now() - concStart;
      const concSorted = concRes.map((r) => r.durationMs).sort((a, b) => a - b);

      await db.execute("PRAGMA wal_checkpoint(TRUNCATE);");
      const stuTotal = (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM student_profiles WHERE organization_id = 'org_sut_01';"))?.c || 0;
      const enrTotal = (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM enrollments WHERE organization_id = 'org_sut_01';"))?.c || 0;
      const grdTotal = (await db.queryOne<{ c: number }>("SELECT COUNT(*) as c FROM gradebook_entries WHERE organization_id = 'org_sut_01';"))?.c || 0;
      const dbSizeBytes =
        (fs.existsSync(benchDbPath) ? fs.statSync(benchDbPath).size : 0) +
        (fs.existsSync(`${benchDbPath}-wal`) ? fs.statSync(`${benchDbPath}-wal`).size : 0);
      const mem = process.memoryUsage();

      results.push({
        tier: tier.label,
        studentCount: stuTotal,
        enrollmentCount: enrTotal,
        gradeCount: grdTotal,
        dbSizeBytes,
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
        operations,
        concurrentMixed25: {
          totalRequests: 25,
          totalDurationMs: Number(concTotalMs.toFixed(2)),
          throughputReqPerSec: Number(((25 / concTotalMs) * 1000).toFixed(1)),
          p95Ms: percentile(concSorted, 0.95),
          errors: concRes.filter((r) => r.status >= 400).length,
        },
      });
    }

    console.log = origLog;
    console.log("FOUNDRY_BENCHMARK_JSON_START");
    console.log(JSON.stringify({ measuredAt: new Date().toISOString(), nodeVersion: process.version, results }, null, 2));
    console.log("FOUNDRY_BENCHMARK_JSON_END");
  } finally {
    console.log = origLog;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    fs.rmSync(tempBase, { recursive: true, force: true });
  }
}

runBenchmark().catch((err) => {
  console.error("Benchmark failed:", err);
  process.exit(1);
});
