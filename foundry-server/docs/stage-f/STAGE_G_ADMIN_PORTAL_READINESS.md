# STAGE G ADMIN PORTAL READINESS & HAND-OFF SPECIFICATION
## Preparation for Independent Frontend Development

### 1. Objective & Scope

With the completion of Stage F, the Foundry Education Server backend (`foundry-server`) is fully stabilized, hardened, and verified at Release Candidate `1.0.0-rc.1`.

This hand-off document defines the operational contracts, user workflows, screen architecture, and SDK integration patterns required for the upcoming **Stage G** development: the independent **Foundry Administration Portal** (`foundry-administration-portal`).

---

### 2. Portal Architecture & Target Stack

- **Application Type**: Single Page Web Application (SPA).
- **Target Framework**: React 18+ with TypeScript.
- **Client Networking**: Direct consumption of `@foundry/education-sdk` (installed from `/foundry-server/sdk/`).
- **Target Persona**: Institution Super Admins, Campus Registrars, Academic Deans, IT Directors.
- **Authentication**: Email and password credentials exchanging for in-memory JWT access tokens and secure refresh tokens.

---

### 3. Required Screen Hierarchy & User Workflows

```text
Foundry Administration Portal
├── /login ────────────────────────── Institutional credential input & tenant discovery
├── / ─────────────────────────────── Main Admin Layout with Sidebar & Global Topbar
│   ├── /dashboard ────────────────── Real-time institutional KPI cards & health snapshot
│   ├── /institution ──────────────── Organization details, contact info, calendar configuration
│   │   ├── /campuses ─────────────── Multi-campus locations & physical buildings
│   │   └── /departments ──────────── Academic divisions, chair assignments, budget codes
│   ├── /academics
│   │   ├── /terms ────────────────── Academic years, active terms, add/drop registration windows
│   │   ├── /programs ─────────────── Degree & certificate programs, credit rules, curricula
│   │   ├── /courses ──────────────── Course catalog, syllabus repository, prerequisites
│   │   └── /sections ─────────────── Active course sections, room scheduling, instructor assignment
│   ├── /users
│   │   ├── /directory ────────────── Filterable table of all educators, students, staff, admins
│   │   ├── /provision ────────────── Single and batch user account creation
│   │   └── /users/:id ────────────── User profile inspector, status toggle (active/suspended), roles
│   ├── /enrollments ──────────────── Section roster inspector, student enrollment/drop actions
│   ├── /maintenance
│   │   ├── /diagnostics ──────────── Live server memory, uptime, database metrics, adapter states
│   │   └── /backups ──────────────── Hot backup creation, SHA-256 verification, restore trigger
│   └── /audit ────────────────────── Immutable audit log viewer with actor, IP, and date filters
```

---

### 4. SDK Integration Patterns for Stage G

#### A. Initial Application Bootstrap & Handshake
```typescript
import { FoundryClient } from '@foundry/education-sdk';

export const foundry = new FoundryClient({
  baseUrl: import.meta.env.VITE_FOUNDRY_SERVER_URL || 'https://education.foundry.local',
  onSessionExpired: () => {
    window.location.href = '/login?session_expired=true';
  }
});

// Top-level App Mount Guard
export async function initializeApplication() {
  const handshake = await foundry.system.handshake({
    clientApplication: 'foundry-administration-portal',
    clientVersion: '1.0.0'
  });

  if (handshake.maintenanceMode) {
    return { canMount: false, reason: handshake.maintenanceReason };
  }
  return { canMount: true, handshake };
}
```

#### B. User Lifecycle & Immediate Account Suspension Handling
```typescript
// Suspend a Compromised User
export async function toggleUserSuspension(userId: string, shouldSuspend: boolean) {
  const newStatus = shouldSuspend ? 'suspended' : 'active';
  const updatedUser = await foundry.admin.updateUserStatus(userId, { status: newStatus });
  
  // The server immediately invalidates active sessions and rejects current JWT tokens with HTTP 403
  return updatedUser;
}
```

#### C. System Maintenance & Hot Backup Trigger
```typescript
// Create Hot Backup and Inspect Status
export async function triggerScheduledBackup() {
  const backup = await foundry.admin.createDatabaseBackup({
    notes: 'Triggered from Administration Portal Maintenance Console'
  });

  // Verify backup integrity
  const verification = await foundry.admin.verifyDatabaseBackup(backup.id);
  if (!verification.databaseIntegrityValid) {
    throw new Error('Backup integrity verification failed!');
  }
  return { backup, verification };
}
```

---

### 5. Transition Readiness

All 251 endpoints and 14 permission grants required by the Administration Portal are implemented, documented in `OPENAPI.yaml` (v1.5.0), and validated by passing automated tests. Stage G frontend development may proceed immediately without backend modifications.
