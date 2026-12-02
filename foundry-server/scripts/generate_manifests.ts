/**
 * Foundry Education Server — Manifest Generator (ES-F14)
 * Generates machine-readable JSON manifests directly from live codebase artifacts:
 * - manifests/schema-manifest.json
 * - manifests/endpoint-inventory.json
 * - manifests/permission-inventory.json
 * - manifests/capabilities-manifest.json
 * - manifests/release-manifest.json
 */
import fs from "node:fs";
import path from "node:path";

const SERVER_ROOT = path.resolve(import.meta.dirname, "..");
const MANIFESTS_DIR = path.join(SERVER_ROOT, "manifests");
const MIGRATIONS_DIR = path.join(SERVER_ROOT, "src", "database", "migrations");
const ROUTES_DIR = path.join(SERVER_ROOT, "src", "routes");

fs.mkdirSync(MANIFESTS_DIR, { recursive: true });

// 1. Schema Manifest from SQL migrations
const migrationFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
const migrations: Array<{ file: string; tables: string[]; indexes: number }> = [];
const allTables: Array<{ name: string; migration: string }> = [];

for (const file of migrationFiles) {
  const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
  const tableMatches = Array.from(sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([a-zA-Z0-9_]+)/g)).map((m) => m[1]);
  const indexMatches = Array.from(sql.matchAll(/CREATE INDEX IF NOT EXISTS\s+/g)).length;
  migrations.push({ file, tables: tableMatches, indexes: indexMatches });
  for (const t of tableMatches) {
    allTables.push({ name: t, migration: file });
  }
}

const schemaManifest = {
  manifestVersion: "1.0.0",
  generatedAt: "2026-11-28T00:00:00.000Z",
  serverVersion: "1.0.0-rc.1",
  databaseEngine: "sqlite_wal",
  plannedDatabaseEngine: "postgres_pool",
  migrationCount: migrationFiles.length,
  tableCount: allTables.length,
  migrations,
  tables: allTables,
};

// 2. Endpoint Inventory from live Express route files
const routeFiles = fs.readdirSync(ROUTES_DIR).filter((f) => f.endsWith(".ts")).sort();
const endpoints: Array<{ module: string; method: string; path: string; mountedPrefix: string }> = [];

for (const file of routeFiles) {
  const src = fs.readFileSync(path.join(ROUTES_DIR, file), "utf8");
  const re = /router\.(get|post|patch|put|delete)\(\s*"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const p = m[2];
    endpoints.push({
      module: file.replace(/\.ts$/, ""),
      method: m[1].toUpperCase(),
      path: p,
      mountedPrefix: file === "health.ts" ? "/ and /api/v1" : "/api/v1",
    });
  }
}

const endpointInventory = {
  manifestVersion: "1.0.0",
  generatedAt: "2026-11-28T00:00:00.000Z",
  openApiVersion: "1.5.0",
  routeModuleCount: routeFiles.length,
  endpointCount: endpoints.length,
  endpoints,
};

// 3. Permission Inventory matching seeded RBAC roles + fine-grained route guards
const permissionInventory = {
  manifestVersion: "1.0.0",
  generatedAt: "2026-11-28T00:00:00.000Z",
  roles: [
    {
      id: "role_admin",
      name: "institution_admin",
      description: "Institution Administrator with full governance within tenant boundary",
      permissions: [
        "institution:manage", "institution:read", "users:manage", "users:read",
        "academic:grades:manage", "academic:grades:read",
        "academic:assignments:manage", "academic:assignments:read",
        "academic:attendance:manage", "academic:attendance:read",
        "academic:courses:manage", "academic:courses:read", "audit:read",
      ],
    },
    {
      id: "role_educator",
      name: "educator",
      description: "Faculty educator scoped to assigned class sections for grading, attendance, and coursework mutations",
      permissions: [
        "institution:read", "users:read",
        "academic:grades:manage", "academic:grades:read",
        "academic:assignments:manage", "academic:assignments:read",
        "academic:attendance:manage", "academic:attendance:read",
        "academic:courses:manage", "academic:courses:read",
      ],
    },
    {
      id: "role_student",
      name: "student",
      description: "Enrolled student scoped strictly to own records, enrolled sections, and published academic outputs",
      permissions: [
        "institution:read", "academic:grades:read",
        "academic:assignments:read", "academic:assignments:submit",
        "academic:attendance:read", "academic:courses:read",
      ],
    },
    {
      id: "role_auditor",
      name: "system_auditor",
      description: "Read-only compliance auditor for audit logs, diagnostics, and institutional reports",
      permissions: ["institution:read", "audit:read"],
    },
  ],
  enforcementLayers: [
    "JWT signature + key-rotation window + live database session revocation check",
    "Live user status, organization status, and live role lookup from user_roles",
    "Tenant boundary filtering (organization_id = req.user.organizationId)",
    "Classroom educator assignment check (sectionService.isEducatorAssigned)",
    "Student self-ownership + enrollment + publication status filters",
  ],
};

// 4. Truthful Capabilities Manifest
const capabilitiesManifest = {
  manifestVersion: "1.0.0",
  generatedAt: "2026-11-28T00:00:00.000Z",
  serverVersion: "1.0.0-rc.1",
  classifications: {
    operational: [
      "authentication_pbkdf2_hs256_jwt",
      "jwt_key_rotation_window",
      "single_use_refresh_replay_protection",
      "rbac_and_tenant_isolation",
      "sqlite_wal_persistence_and_migrations",
      "institution_campus_department_governance",
      "academic_terms_programs_courses_sections_enrollments",
      "assignments_submissions_gradebook_rubrics_assessments",
      "attendance_materials_media_announcements_calendar_messaging_discussions",
      "in_app_notifications_and_student_support_appointments",
      "incremental_cursor_sync_and_workspace_isolation",
      "standardized_multi_app_handshake",
      "diagnostics_and_telemetry",
      "database_integrity_backup_and_isolated_restore",
      "foundry_shared_sdk",
    ],
    partially_implemented: [
      "schedule_conflict_detection (routes/schedules.ts check-conflicts returns non-blocking stub)",
      "upload_file_security (enforces extension blocklist, magic-byte inspection, path/symlink confinement; no AV engine)",
      "foundry_1_1_response_shape_parity (aliases present; field casing differs slightly on legacy schemas)",
    ],
    configuration_dependent: [
      "production_startup (requires explicit JWT_SECRET >= 32 chars and ALLOWED_ORIGINS)",
      "demo_seeding (enabled in dev/demo; blocked in production)",
    ],
    not_configured_or_adapter_ready: [
      "postgres_pool (planned; pg dependency not installed)",
      "email_delivery (not_configured — recorded truthfully in notification_delivery_attempts)",
      "push_and_desktop_notifications (not_configured)",
      "malware_antivirus_scanner (not_configured)",
      "sso_oidc_saml_provider (architecture ready; local password/JWT active)",
    ],
  },
};

// 5. Release Candidate Manifest
const pkg = JSON.parse(fs.readFileSync(path.join(SERVER_ROOT, "package.json"), "utf8"));
const releaseManifest = {
  name: pkg.name,
  version: pkg.version,
  releaseStage: "Stage F — Release Candidate (ES-F01 through ES-F14)",
  openApiVersion: "1.5.0",
  sdkPackage: "@foundry/education-sdk",
  sdkVersion: "1.0.0-rc.1",
  generatedAt: "2026-11-28T00:00:00.000Z",
  database: {
    engine: "sqlite_wal",
    migrations: migrationFiles.length,
    tables: allTables.length,
  },
  apiSurface: {
    routeModules: routeFiles.length,
    endpoints: endpoints.length,
  },
  supportedClientApplications: [
    "foundry-school-platform",
    "foundry-administration-portal",
    "foundry-educator-portal",
  ],
  manifests: [
    "schema-manifest.json",
    "endpoint-inventory.json",
    "permission-inventory.json",
    "capabilities-manifest.json",
    "release-manifest.json",
  ],
};

fs.writeFileSync(path.join(MANIFESTS_DIR, "schema-manifest.json"), JSON.stringify(schemaManifest, null, 2));
fs.writeFileSync(path.join(MANIFESTS_DIR, "endpoint-inventory.json"), JSON.stringify(endpointInventory, null, 2));
fs.writeFileSync(path.join(MANIFESTS_DIR, "permission-inventory.json"), JSON.stringify(permissionInventory, null, 2));
fs.writeFileSync(path.join(MANIFESTS_DIR, "capabilities-manifest.json"), JSON.stringify(capabilitiesManifest, null, 2));
fs.writeFileSync(path.join(MANIFESTS_DIR, "release-manifest.json"), JSON.stringify(releaseManifest, null, 2));

console.log(`Generated manifests: ${migrationFiles.length} migrations, ${allTables.length} tables, ${routeFiles.length} route modules, ${endpoints.length} endpoints.`);
