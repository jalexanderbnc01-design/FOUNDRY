# Stage A Test Results — Foundry Education Server

Execution Date: November 27–28, 2026
Test Script: `foundry-server/tests/stage_a_integration.test.ts`

## Test Summary
- **Total Tests**: 46
- **Passed**: 46
- **Failed**: 0
- **Pass Rate**: 100%

## Verified Test Categories
1. **Database & Migration Engine**: Successfully verified `schema_migrations` tracking and DDL execution.
2. **Demonstration Seed Data**: Verified correct insertion of organization SUT, terms, roles, permissions, admin, educators, and students.
3. **Health & System Endpoints**: Verified GET `/health` and GET `/api/v1/health` handshake compatibility with Foundry 1.1 `InstitutionConnectionManager`.
4. **Authentication Flow**: Verified login success, invalid password rejection (HTTP 401), role identification, token issuance, and profile retrieval.
5. **Identity & Permissions**: Verified Bearer token authentication and `/api/v1/permissions/me` grant checking.
6. **Institution Context**: Verified multi-tenant scoping and contract aliases (`/api/v1/institution/info`, `/api/v1/student/profile`).
7. **RBAC & Profile Protection**: Verified student access to student profile, educator access to educator profile, student/educator mutual endpoint blocking (HTTP 403), and admin elevation.
8. **Refresh Token Rotation**: Verified token refresh success and single-use invalidation of rotated refresh tokens.
9. **Session Invalidation & Logout**: Verified session revocation on logout and subsequent access rejection (HTTP 401).
10. **Audit Logging**: Verified append-only recording of authentication and access events.
