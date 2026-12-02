# AUTHENTICATION INTEGRATION GUIDE
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Overview & Architecture

The Foundry Education Server provides an enterprise-grade, cryptographically hardened authentication pipeline designed for zero-trust environments. The architecture combines:
- **PBKDF2-SHA512** password hashing with per-user salt and 100,000 iterations.
- **Short-Lived JWT Access Tokens** (15-minute lifetime, HS256 signature).
- **Dual-Secret Key Rotation Window** enabling zero-downtime secret replacement.
- **Single-Use Refresh Tokens** with automated replay attack detection and session revocation.
- **Immediate User Suspension Enforcement** checked on every authenticated request.
- **Strict In-Memory Token Recommendations** for frontend clients to mitigate token theft.

---

### 2. Password Hashing Specification

All user passwords are encrypted using Node.js's native `crypto.pbkdf2` implementation:
- **Algorithm**: PBKDF2 with SHA-512 (`sha512`).
- **Iterations**: `100,000` rounds.
- **Salt**: 32 cryptographically random bytes generated via `crypto.randomBytes(32)` per user.
- **Key Length**: 64 bytes (512 bits).
- **Encoding**: Stored as `iterations:saltHex:hashHex` in the database.

Timing-safe comparison (`crypto.timingSafeEqual`) is utilized during password verification to eliminate timing side-channel attacks.

---

### 3. JWT Access Tokens & Key Rotation Window

JWT access tokens encapsulate the user's session claims:
```json
{
  "userId": "usr_stu_001",
  "organizationId": "org_sut_01",
  "role": "student",
  "email": "student.alex@example.test",
  "displayName": "Alex Rivera",
  "iat": 1732800000,
  "exp": 1732800900
}
```

#### Dual-Secret Rotation (`JWT_SECRET` and `JWT_PREVIOUS_SECRET`)
To rotate signing keys in production without invalidating all active user sessions:
1. When generating new tokens, the server always signs with `process.env.JWT_SECRET`.
2. When validating incoming tokens, the authentication middleware executes dual-verification:
   ```typescript
   try {
     decoded = verifyJwt(token, config.jwtSecret);
   } catch (err) {
     if (config.jwtPreviousSecret) {
       // Attempt verification with the previous secret
       decoded = verifyJwt(token, config.jwtPreviousSecret);
     } else {
       throw err;
     }
   }
   ```
3. During maintenance, administrators update `JWT_PREVIOUS_SECRET` to the old secret and `JWT_SECRET` to the new secret. Over the next 15 minutes, all active clients refresh their tokens and smoothly migrate to the new key. Once 15 minutes elapse, `JWT_PREVIOUS_SECRET` is safely unset.

---

### 4. Single-Use Refresh Token Replay Protection

Refresh tokens are opaque, high-entropy tokens (64 random hex characters) with a 7-day lifetime.

#### Replay Protection Mechanism
1. Each refresh token is hashed (SHA-256) before storage in the `refresh_tokens` table.
2. When a client invokes `POST /api/v1/auth/refresh`, the submitted token is marked as `consumed: true` and replaced with an entirely new refresh token.
3. If an attacker or compromised client attempts to reuse an already-consumed refresh token:
   - The server immediately flags a **Replay Attack**.
   - **All active refresh tokens and active sessions** belonging to that user are instantly revoked.
   - A critical security event is recorded in the `audit_logs` table.
   - The request is rejected with **HTTP 401 Unauthorized**.

---

### 5. Immediate User Suspension Revocation

Unlike standard JWT systems where a suspended user remains authenticated until their token expires, the Foundry server verifies user account standing on **every authenticated request**:

```typescript
const user = await db.queryOne<{ status: string }>(
  'SELECT status FROM users WHERE id = ? AND organization_id = ?',
  [tokenData.userId, tokenData.organizationId]
);

if (!user || user.status !== 'active') {
  return res.status(403).json({
    error: 'forbidden',
    message: 'User account has been suspended or deactivated.'
  });
}
```

As validated in Test `F14`, an administrator suspending a compromised student or educator terminates all active access immediately.

---

### 6. Client Token Storage Recommendations

| Client Environment | Access Token Storage | Refresh Token Storage | Security Rationale |
| :--- | :--- | :--- | :--- |
| **Web Browser SPA** | In-Memory (JS variable) | In-Memory / Secure HttpOnly Cookie | Prevents XSS scripts from exfiltrating access tokens from `localStorage`. |
| **Electron Desktop** | In-Memory (Renderer) | OS Secure Credential Store (Keytar/Keychain) | Protects offline session credentials using OS-level DPAPI / Keychain encryption. |
| **Automated Services**| In-Memory (Process Env)| Encrypted Config Vault | Standard 12-factor application secrets management. |
