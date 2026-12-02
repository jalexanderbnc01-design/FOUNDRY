# Authentication Specification — Foundry Education Server (Stage A)

## 1. Credential Verification
- Passwords are never stored in plaintext.
- Hashing uses **PBKDF2-HMAC-SHA512** (`100,000` iterations, `64`-byte derived key, `16`-byte per-user cryptographic random salt) stored as `<hex_salt>:<hex_key>`.
- Verification uses `crypto.timingSafeEqual` to prevent timing side-channel leaks.

## 2. Token Architecture
1. **Access Token (JWT, HS256)**:
   - Signed with `JWT_SECRET` using HMAC-SHA256.
   - Default TTL: `900` seconds (15 minutes).
   - Claims: `sub` (userId), `email`, `organizationId`, `role`, `sessionId`, `iat`, `exp`.
2. **Refresh Token (Opaque 48-byte Hex)**:
   - Default TTL: `604800` seconds (7 days).
   - Stored hashed (`SHA-256`) inside `sessions.refresh_token_hash`.
   - Implements **single-use rotation**: every `/api/v1/auth/refresh` call generates a new refresh token hash and invalidates the prior refresh token immediately.

## 3. Authentication Endpoints

### `POST /api/v1/auth/login`
- Rate limited (`10` attempts/minute per IP).
- Validates `email` and `password`, verifies active account status, creates a `sessions` record, updates `users.last_login_at`, logs `auth.login_success` or `auth.login_failed`, and returns `{ ok, accessToken, refreshToken, expiresIn, user }`.

### `POST /api/v1/auth/refresh`
- Accepts `{ refreshToken }`.
- Looks up active (`is_revoked = 0`) session matching SHA-256 hash of `refreshToken`.
- Rejects expired or previously rotated tokens with HTTP `401`.
- Rotates both `accessToken` and `refreshToken` in `sessions` and logs `auth.token_refreshed`.

### `POST /api/v1/auth/logout` (Bearer Auth)
- Marks `sessions.is_revoked = 1` for the active `sessionId`.
- Logs `auth.logout`. Any subsequent request carrying that session's access token is immediately rejected with HTTP `401`.

### `GET /api/v1/auth/me` (Bearer Auth)
- Returns authoritative authenticated user context from database + validated JWT.

## 4. `requireAuth` Middleware Validation Steps
Every protected route executes `requireAuth`:
1. Extracts `Authorization: Bearer <token>`.
2. Verifies HMAC-SHA256 signature and `exp` timestamp.
3. Queries `sessions` where `id = sessionId AND user_id = sub AND is_revoked = 0`.
4. Queries `users` to confirm `status === 'active'`.
5. Updates `sessions.last_used_at` and populates `req.user`.
