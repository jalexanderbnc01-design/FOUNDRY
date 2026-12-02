# FOUNDRY SHARED SDK
## `@foundry/education-sdk` (v1.0.0-rc.1)

### 1. Overview

The Foundry Shared SDK (`@foundry/education-sdk`) is the official, typed TypeScript/JavaScript client library for interacting with the Foundry Education Server. It provides uniform networking, authentication management, error normalization, and domain service wrappers for all frontend and client applications:

- **Foundry Administration Portal** (`foundry-administration-portal`)
- **Foundry Educator Portal** (`foundry-educator-portal`)
- **Foundry School Platform** (`foundry-school-platform`)

The SDK is located within the monorepo at `/foundry-server/sdk/` and compiles to ESM and CommonJS bundles with full TypeScript declaration files (`.d.ts`).

---

### 2. Architecture & Design Principles

1. **Zero External Dependencies**: The SDK relies strictly on standard web platform APIs (`fetch`, `Headers`, `Response`, `URLSearchParams`), ensuring identical runtime behavior in modern browsers, Electron, and Node.js (v18+).
2. **In-Memory Access Token Storage**: To protect against cross-site scripting (XSS) and token theft, access tokens are held exclusively in memory. The SDK provides an optional `tokenStorage` adapter interface for persisting refresh tokens securely (e.g., in Secure HttpOnly cookies or system keychains).
3. **Transparent Token Refresh Pipeline**: When an authenticated request fails with an HTTP 401 Unauthorized status, the SDK's internal client interceptor pauses outgoing calls, triggers a token refresh using the stored refresh token, updates the in-memory access token, and retries the original request seamlessly.
4. **Normalized Error Taxonomy**: All HTTP response codes and error payloads are mapped to strongly typed error classes inheriting from `FoundryError`.

---

### 3. Error Hierarchy

```text
FoundryError (base class)
├── ApiError (HTTP errors with statusCode, error code, and server message)
│   ├── AuthenticationError (401 Unauthorized / Token Expired)
│   ├── ForbiddenError (403 Forbidden / Tenant / Section Access Denied)
│   ├── NotFoundError (404 Resource Not Found)
│   ├── ConflictError (409 Conflict / Unique Constraint Violation)
│   └── ValidationError (400 Bad Request / Invalid Input Parameters)
└── NetworkError (Connection failure / timeout / unreachable server)
```

---

### 4. Client Submodules & Domain Services

The root `FoundryClient` coordinates domain sub-clients:

| Sub-Client | Property | Domain Responsibilities |
| :--- | :--- | :--- |
| `AuthClient` | `client.auth` | Login, token refresh, logout, session queries, password change. |
| `InstitutionsClient` | `client.institutions` | Organizations, campuses, departments, buildings, rooms, policies. |
| `AcademicClient` | `client.academic` | Academic terms, programs, courses, sections, enrollments, schedules. |
| `LmsClient` | `client.lms` | Assignments, submissions, gradebook, rubrics, feedback, assessments. |
| `CollaborationClient`| `client.collaboration`| Attendance, learning materials, media assets, announcements, calendar, messaging, discussions, notifications, appointments. |
| `SyncClient` | `client.sync` | Incremental delta polling, cursor tracking, cursor acknowledgment, workspace push prevention. |
| `AdminClient` | `client.admin` | System diagnostics, database integrity checks, hot backups, verification, restores, audit logs. |

---

### 5. Installation & Basic Usage

#### Installation (Local Monorepo Link)
```bash
npm install /path/to/foundry-server/sdk
# or in package.json:
# "@foundry/education-sdk": "file:../foundry-server/sdk"
```

#### Initialization & Authentication Example
```typescript
import { FoundryClient, AuthenticationError, ForbiddenError } from '@foundry/education-sdk';

const client = new FoundryClient({
  baseUrl: 'https://education.foundry.local',
  onTokenRefresh: (newTokens) => {
    // Persist new refresh token securely
    console.log('Session refreshed for user:', newTokens.user.email);
  },
  onSessionExpired: () => {
    // Redirect to login UI
    window.location.href = '/login?expired=true';
  }
});

// Perform Handshake to verify server readiness
const handshake = await client.system.handshake({
  clientApplication: 'foundry-administration-portal',
  clientVersion: '1.0.0'
});

console.log('Connected to server:', handshake.serverName, 'v' + handshake.serverVersion);

// Log in as an Administrator
const session = await client.auth.login({
  email: 'admin@example.test',
  password: 'AdminPassword123!'
});

console.log('Logged in as:', session.user.displayName, 'Role:', session.user.role);

// Fetch Organization Details
const institution = await client.institutions.getOrganization(session.user.organizationId);
console.log('Institution Name:', institution.name);
```

#### Educator Workflow Example (Section & Gradebook)
```typescript
// Query sections assigned to the logged-in educator
const sections = await client.academic.listSections();
const activeSection = sections[0];

// Fetch authoritative gradebook for assigned section
const gradebook = await client.lms.getGradebook(activeSection.id);
console.log(`Gradebook loaded: ${gradebook.students.length} students enrolled`);

// Grade a student submission with rubric criteria
try {
  await client.lms.createRubricEvaluation({
    submissionId: 'sub_12345',
    rubricId: 'rub_cs101_project1',
    criteriaScores: [
      { criterionId: 'crit_correctness', score: 20, comment: 'All tests pass.' },
      { criterionId: 'crit_style', score: 10, comment: 'Clean code.' }
    ]
  });
} catch (err) {
  if (err instanceof ForbiddenError) {
    console.error('Permission denied: Educator is not assigned to this section.');
  }
}
```

---

### 6. TypeScript Compilation & Verification

The SDK includes its own `tsconfig.json` targeting ES2022 with DOM and Node libraries. Build verification is confirmed via:
```bash
npm --prefix foundry-server run build:sdk
```
Output artifacts are emitted directly to `/foundry-server/sdk/dist/`.
