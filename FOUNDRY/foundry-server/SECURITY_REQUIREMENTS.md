# Security Requirements — Foundry Education Server (Stage A)

1. **Password Protection**: PBKDF2-HMAC-SHA512 hashing with 100,000 iterations and per-user unique salt. Constant-time comparison (`crypto.timingSafeEqual`).
2. **Token Management**: Signed JWTs with short TTL (15 minutes) and single-use rotating refresh tokens stored hashed (`SHA-256`) in database sessions. Immediate revocation support via session flags.
3. **Role-Based Access Control**: Strict middleware role verification (`requireRole`) preventing unauthorized role escalation.
4. **Tenant Isolation**: Mandatory `organization_id` verification on all queries, preventing cross-institution data leaks.
5. **Rate Limiting**: IP sliding-window rate limiters on sensitive authentication endpoints (login).
6. **Audit Trail**: Immutable append-only audit logging (`audit_logs`) tracking security events, login attempts, token refreshes, logouts, and access denials.
