# FILE SECURITY REQUIREMENTS & SPECIFICATION
## Foundry Education Server — Release Candidate 1.0.0-rc.1 (Stage F)

### 1. Storage Architecture Overview

All user-submitted files—including coursework submissions, course materials, syllabi, assignment attachments, and multimedia resources—are handled through an isolated storage pipeline designed to prevent server-side execution, path traversal, and malicious file injection.

Key storage specifications:
- **Storage Root**: Designated directory defined by `UPLOADS_DIR` (default: `data/uploads/`), located strictly outside the application source tree and public web root.
- **Opaque Storage Keys**: Uploaded files are immediately renamed using cryptographically random UUIDv4 identifiers. Original filenames are preserved strictly as metadata in the database and sanitized before inclusion in `Content-Disposition` download headers.
- **Direct Execution Block**: Web servers and reverse proxies must be configured never to execute files from the uploads directory. All file retrieval operations pass through authenticated application stream endpoints.

---

### 2. Multi-Layer File Validation

Every incoming upload undergoes three validation checks prior to being committed to disk:

#### Layer 1: Extension Blocklist
The server strictly prohibits files bearing executable, script, or batch extensions:
```typescript
const FORBIDDEN_EXTENSIONS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bat', '.cmd', '.sh', '.bash',
  '.ps1', '.vbs', '.js', '.mjs', '.ts', '.php', '.phtml', '.py',
  '.rb', '.pl', '.cgi', '.com', '.scr', '.msi', '.hta', '.jar'
]);
```
Any upload matching a forbidden extension is rejected with **HTTP 400 Bad Request**.

#### Layer 2: Magic Byte (Header) Inspection
Relying solely on client-provided `Content-Type` headers or file extensions is insufficient, as malicious files can be trivially renamed (e.g., `payload.exe` renamed to `photo.jpg`).

The server inspects the initial bytes of uploaded binary streams to verify authenticity:
- **JPEG**: Initial bytes must match `FF D8 FF`.
- **PNG**: Initial bytes must match `89 50 4E 47 0D 0A 1A 0A`.
- **PDF**: Initial bytes must match `%PDF-` (`25 50 44 46`).
- **ZIP / Office Open XML (DOCX, XLSX, PPTX)**: Initial bytes must match `PK\x03\x04` (`50 4B 03 04`).

Uploads failing magic byte verification are rejected immediately with **HTTP 400 Bad Request** (`invalid_file_header`).

#### Layer 3: File Size Enforcement
- Maximum upload size for coursework attachments and documents: **50 MB**.
- Maximum upload size for educational media assets: **500 MB**.
- Files exceeding configured limits are aborted early during stream ingestion to protect server memory and storage capacity.

---

### 3. Path Confinement & Symbolic Link Defense

When clients request to download materials (`GET /api/v1/materials/:id/download` or `/api/v1/submissions/:id/attachments/:attId`):
1. The server constructs the target path using `path.resolve(uploadsDir, storageKey)`.
2. The server verifies that the resolved path begins with the absolute path of `uploadsDir`, blocking relative directory traversal attempts (`../../etc/passwd`).
3. The server calls `fs.promises.lstat(resolvedPath)`:
   - If the file is a symbolic link (`stats.isSymbolicLink()`), the server refuses to follow the link, logs a security warning, and returns **HTTP 404 Not Found**.
   - If the file does not exist or has been removed, the server cleanly returns **HTTP 404 Not Found**.

---

### 4. External Antivirus Scanner Status

In accordance with architectural classification standards:
- **Current Status**: **`not_configured`**
- In-process file validation (extension filtering, size limits, magic-byte inspection, path confinement) is fully operational.
- Integration hooks for external malware daemon scanning (e.g., ClamAV, VirusTotal API) are architected as adapter interfaces. In this release candidate, external scanners are not configured, and this status is accurately reported in the system capabilities manifest and admin diagnostics endpoint.
