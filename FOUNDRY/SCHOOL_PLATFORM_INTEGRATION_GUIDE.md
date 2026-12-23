# FOUNDRY SCHOOL PLATFORM — INTEGRATION & ENGINEERING GUIDE

## 1. Introduction & Ecosystem Architecture

This guide provides technical specifications for engineers developing the external **Foundry Education Server**, **Foundry Educator Portal**, and **Foundry Administration Portal** to integrate with **Foundry 1.1 (Student Client)**.

### 1.1 System Architecture Diagram

```text
+----------------------------------------------------------------------------------------------------+
|                                      FOUNDRY SCHOOL PLATFORM                                       |
+----------------------------------------------------------------------------------------------------+

   ADMINISTRATION PORTAL                      EDUCATOR PORTAL                    FOUNDRY 1.1 (STUDENT)
   (Registrars / IT Staff)                (Teachers / Instructors)                 (Student Client)
  +-----------------------+              +-----------------------+              +---------------------+
  | • Provision Schools   |              | • Course Curriculum   |              | • Education Studio  |
  | • User Accounts       |              | • Publish Assignments |              | • Research Studio   |
  | • Section Rosters     |              | • Rubric Grading      |              | • Infinite Canvas   |
  | • System Audit Logs   |              | • Take Attendance     |              | • Local Ollama AI   |
  +-----------------------+              +-----------------------+              +---------------------+
              |                                      |                                     |
              | HTTPS / REST                         | HTTPS / REST                        | HTTPS / REST
              v                                      v                                     v
+----------------------------------------------------------------------------------------------------+
|                                    FOUNDRY EDUCATION SERVER                                        |
|                                (Authoritative Academic Backend)                                    |
|                                                                                                    |
|  • OAuth2 / OIDC Auth Authority (JWT + PKCE)           • Multi-Tenant Row-Level Security           |
|  • Official Gradebook & Published Grades               • Versioned Submission Ingestion            |
|  • Class Section Schedules & Rosters                   • School Calendar & Announcements Broadcast |
|  • Encrypted S3/GCS Object Storage                     • Real-Time WebSocket / SSE Events          |
+----------------------------------------------------------------------------------------------------+
              |                                      |                                     |
              v                                      v                                     v
   [PostgreSQL Database]                     [S3 Object Store]                     [Redis Pub/Sub]
```

---

## 2. Step-by-Step Server Implementation

### Step 1: Health & Handshake Verification
Implement `GET /api/v1/health` without requiring authentication.
- **Request**: `GET /api/v1/health`
- **Response**:
  ```json
  {
    "ok": true,
    "version": "1.0.0",
    "institution": "State University of Technology",
    "timestamp": 1732684800000
  }
  ```
- **Verification**: In Foundry 1.1, open `Settings` -> `APIs & Integrations`, enter the server URL, and click **"Test Connection"**. The status indicator will transition to **Connected** with measured latency.

### Step 2: Configure CORS Headers for Student Clients
The Education Server must permit cross-origin requests from student client hosts:
```http
Access-Control-Allow-Origin: https://foundry.school.edu (or http://localhost:3000 in dev)
Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type, Accept, X-Requested-With
Access-Control-Allow-Credentials: true
```

### Step 3: Implement Authentication & Token Rotation
1. **Login**: `POST /api/v1/auth/login` accepts student email + password or SSO authorization code.
2. **Response**: Returns short-lived JWT `accessToken` (15-minute validity) and long-lived `refreshToken` (7-day validity).
3. **Payload Claims**:
   ```json
   {
     "sub": "std_9823481",
     "institution_id": "inst_sut_01",
     "email": "student@sut.edu",
     "role": "student",
     "scopes": ["profile:read", "courses:read", "grades:read", "assignments:read", "submissions:write"],
     "iat": 1732684800,
     "exp": 1732685700
   }
   ```
4. **Token Refresh**: `POST /api/v1/auth/refresh` accepts `refreshToken` and rotates both access and refresh tokens.

### Step 4: Implement Academic Endpoints
Implement the exact REST schemas specified in `STUDENT_API_CONTRACT.json`:
- `GET /api/v1/student/profile`: Returns authenticated student demographic and enrollment info.
- `GET /api/v1/courses`: Returns enrolled active courses.
- `GET /api/v1/courses/{id}/sections`: Returns meeting times, rooms, and instructor profiles.
- `GET /api/v1/assignments`: Returns published assignments with deadlines and rubric details.
- `POST /api/v1/assignments/{id}/submissions`: Receives student work, computes SHA-256 receipt hash, and logs submission timestamp.
- `GET /api/v1/grades`: Returns only **published** grades. Draft educator scoring must not be returned.
- `GET /api/v1/attendance`: Returns attendance history.
- `GET /api/v1/announcements`: Returns school and course announcements.

### Step 5: Delta Synchronization Feed
To enable high-performance, battery-efficient syncing on student laptops and mobile devices, implement `GET /api/v1/sync/delta?since={timestamp}`:
- Returns only records modified since the `since` timestamp.
- Enables Foundry 1.1 to update local caches in under 100ms.

---

## 3. End-to-End Integration Verification Workflow

Execute the following 5 verification phases to certify a new Education Server deployment:

```text
Phase 1: Handshake
  Foundry 1.1 Settings -> APIs & Integrations
  -> Click "Test Connection" -> Receive HTTP 200 from /health -> Verify green "Connected" badge.

Phase 2: Authentication
  Foundry 1.1 -> Authorize Student Account
  -> Transmit credentials to /auth/login -> Receive JWT -> Verify student profile in status bar.

Phase 3: Course & Section Ingestion
  Foundry 1.1 -> Click "Synchronize"
  -> Education Studio displays official course codes (e.g. CS 301, MATH 240) in course selector.

Phase 4: Assignment Drafting & Submission
  Student creates assignment draft in Foundry Whiteboard / Document Card
  -> Student clicks "Submit Assignment" -> Payload sent to /assignments/{id}/submissions
  -> Education Server generates SHA-256 receipt -> Educator Portal sees submission in grading queue.

Phase 5: Grade Publication & Notification
  Educator grades submission in Educator Portal -> Sets status to "Published"
  -> Student Client triggers sync / receives SSE event -> Grade appears in Education Studio.
```

---

## 4. Security & Production Checklist

- [ ] TLS 1.3 enforced on all Education Server public interfaces.
- [ ] Database credentials, S3 secrets, and JWT private keys managed via secure environment secrets (never committed).
- [ ] Anti-virus / malware scan on file submissions before writing to S3 buckets.
- [ ] Rate-limiting enabled on `/auth/login` (maximum 5 attempts per minute per IP to prevent brute forcing).
- [ ] FERPA audit logging active for all student record queries.
- [ ] Strict CORS origin whitelist restricting production API access.
- [ ] Personal workspace data strictly protected: Server API must never require or accept student private canvas objects or Ollama AI chat histories.
