# FOUNDRY ADMIN PORTAL INTEGRATION GUIDE
## Target Application: `foundry-administration-portal`

### 1. Scope & Primary Architectural Boundaries

The **Foundry Administration Portal** is the dedicated administrative web application for campus registrars, institutional leaders, IT administrators, and academic department chairs.

This application is strictly segregated from instructional activities. It consumes the Foundry Education Server via `@foundry/education-sdk` or standard REST calls, requiring `admin` or `super_admin` role credentials.

---

### 2. Administrative Surfaces & Required Endpoints

| Functional Area | Primary API Endpoints | Core Operations |
| :--- | :--- | :--- |
| **Institution Profile** | `GET, PUT /api/v1/organizations/:id` | View/update school profile, logo, timezone, contact info. |
| **Campuses & Buildings** | `GET, POST /api/v1/campuses`<br>`GET, POST /api/v1/campuses/:id/buildings` | Physical site management, classroom directory, capacities. |
| **Academic Departments** | `GET, POST /api/v1/departments` | Manage academic divisions, assign department chairs. |
| **Academic Terms** | `GET, POST /api/v1/terms` | Configure academic years, semesters, registration windows. |
| **Academic Programs** | `GET, POST /api/v1/programs` | Degree requirements, major/minor definitions, credit rules. |
| **Course Catalog** | `GET, POST /api/v1/courses` | Master course catalog, prerequisite chains, course codes. |
| **Section Scheduling** | `GET, POST /api/v1/sections` | Provision course sections, assign room, set enrollment caps. |
| **User Provisioning** | `GET, POST /api/v1/users`<br>`PUT /api/v1/users/:id/status` | Provision educators, students, staff; activate/suspend accounts. |
| **Student Enrollment** | `GET, POST /api/v1/enrollments` | Institutional enrollment, status changes (enrolled, dropped, waitlisted). |
| **System Diagnostics** | `GET /api/v1/admin/diagnostics` | Monitor server memory, disk usage, DB size, active connections. |
| **Database Operations** | `POST /api/v1/admin/database/backup`<br>`GET /api/v1/admin/database/backups/:id/verify`<br>`POST /api/v1/admin/database/restore` | Trigger hot backups, inspect SHA-256 integrity, trigger restore. |
| **Security Audit Logs** | `GET /api/v1/audit` | Query immutable administrative audit trail by date/user/action. |

---

### 3. Tenant Boundary Enforcement

Administrators belong to a specific institution (`organizationId`). The server enforces tenant isolation at the middleware layer (`requireTenantAccess` and `enforceTenant`):
- Any attempt by an administrator to query, modify, or delete resources belonging to another institution results in an immediate **HTTP 404 Not Found** (to avoid entity existence leakage) or **HTTP 403 Forbidden**.
- All administrative requests must carry the `Authorization: Bearer <token>` header containing the admin's valid, unexpired JWT.

---

### 4. Integration Blueprint with `@foundry/education-sdk`

```typescript
import { FoundryClient } from '@foundry/education-sdk';

const client = new FoundryClient({
  baseUrl: process.env.VITE_FOUNDRY_SERVER_URL || 'https://education.foundry.local'
});

// Admin Login
export async function authenticateAdmin(email: string, pass: string) {
  const session = await client.auth.login({ email, password: pass });
  if (session.user.role !== 'admin' && session.user.role !== 'super_admin') {
    await client.auth.logout();
    throw new Error('Access denied: User does not possess administrative privileges.');
  }
  return session.user;
}

// Provision a new Academic Department
export async function createDepartment(name: string, code: string) {
  return await client.institutions.createDepartment({
    name,
    code,
    description: `Department of ${name}`
  });
}

// Initiate Hot Database Backup
export async function triggerSystemBackup() {
  const backup = await client.admin.createDatabaseBackup({
    notes: 'Pre-maintenance administrative snapshot'
  });
  console.log(`Backup created: ${backup.id}, SHA-256: ${backup.sha256}`);
  return backup;
}
```

---

### 5. Recommended Frontend View Hierarchy (Stage G Hand-off)

1. `/login`: Institutional admin credential input and tenant discovery.
2. `/dashboard`: Key metrics (active students, active educators, section occupancy, health summary).
3. `/institution`: Institution details, campus list, departments.
4. `/academics`: Terms, Programs, Courses, Sections.
5. `/users`: User directory with status toggles (`active`, `suspended`) and role assignments.
6. `/enrollments`: Bulk enrollment tools and section roster inspector.
7. `/maintenance`: System diagnostics, DB backups, integrity verification, and restore tools.
8. `/audit`: Filterable table of system security events.
