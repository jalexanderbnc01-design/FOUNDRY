# Package Validation Security Policy

All limits live in `src/lib/packageSecurity.ts` (`PACKAGE_LIMITS`) and are overridable per-call via `PackageValidationOptions`. The CLI exposes only `--allow-private-urls`; other limits are compile-time constants for Phase 1.

## Size limits

| Limit | Default | Enforced as |
|---|---|---|
| Package file size | 5 MiB | `PKG_PACKAGE_TOO_LARGE` (file-level, pre-parse) |
| Serialized package document | 5 MiB | `PKG_PACKAGE_TOO_LARGE` |
| Inline resource `content` | 1 MiB | `PKG_RESOURCE_TOO_LARGE` — a 2.5 MB payload fails; the error reports byte counts only, never the payload |
| Per-component serialized size | 200,000 bytes | `PKG_COMPONENT_TOO_LARGE` (matches the legacy component source policy) |
| Extension entry size | 200,000 bytes | `PKG_LIMIT_EXCEEDED` |
| JSON nesting depth | 32 | `PKG_JSON_TOO_DEEP` (iterative depth scan; parser `RangeError` also mapped) |

## Count limits

courses 50 · modules 200 · chapters 500 · lessons 500 · objectives 1,000 · components 500 · resources 500 · extension entries per key 100 → `PKG_LIMIT_EXCEEDED`.

## Dangerous keys / prototype pollution

`__proto__`, `prototype`, and `constructor` are rejected as **data keys anywhere in the document** (`PKG_DANGEROUS_KEY`), including nested objects and arrays, article content, table data, and extension payloads. Detection is an iterative walk — no `for…in`/merge that could trigger setters. Verified by test: after validating a polluted document, `({}).polluted` remains `undefined`.

## Universal string safety (direct API parity)

`validatePackageDocument` itself enforces the control-character policy on **every string value** in the document — root fields, all entities, extensions, nested arrays/objects, article content, and table data — via `PKG_UNSAFE_STRING` with a stable JSON path. NUL (`U+0000`) and control characters other than `\t`, `\n`, `\r` are rejected; permitted line breaks and tabs in text content remain allowed. The CLI's raw-byte NUL scan (`PKG_FILE_UNSAFE`, exit 2) is a pre-parse file precondition; escaped control characters inside valid JSON are caught by the API pass (`PKG_UNSAFE_STRING`, exit 1), so direct API and CLI behavior are at parity.

## Text / markup policy

- **IDs**: `^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$` — markup and whitespace impossible (`PKG_ID_INVALID`).
- **Plain text** (titles, descriptions, prompts, markdown/plain-text content, citation fields): no control characters except `\t` `\n` `\r`, and no active markup — `<script|iframe|object|embed|form|meta|link|base`, `javascript:`, `data:text/html`, `on*=`, stray closing active tags (`PKG_TEXT_POLICY` / `PKG_MARKUP_POLICY`).
- **`sanitized-html` resources**: markup allowed, active content still rejected (`PKG_MARKUP_POLICY`); the runtime sanitizer (`sanitizeEducationalHtml`) remains the second line of defense.
- **Article content**: section keys allow-listed; text fields go through the plain-text policy; `imageRef` goes through URL policy.

## Path policy

`sourceRef`, `storageRef`, `imageRef`, citation `url`-less local refs, and dependency `uri` without a scheme are treated as local paths: NUL bytes, control characters, `..` traversal, drive-absolute (`C:\`), and UNC (`\\`) paths are rejected (`PKG_URL_POLICY` with reason `NULL_BYTE`/`CONTROL_CHARACTERS`/`PATH_TRAVERSAL`/`DRIVE_ABSOLUTE_PATH`/`UNC_PATH`).

## URL policy

`checkResourceUrl` never fetches anything. Rules:

- Allowed schemes: `https:`, `http:` only. `file:` → `FILE_SCHEME`; everything else (`javascript:`, `ftp:`, `data:`, …) → `UNSUPPORTED_SCHEME`.
- Credentials in URL (`user:pass@`) → `URL_CREDENTIALS`.
- Hostnames are normalized before classification: lowercased, surrounding brackets stripped for IPv6, and **all trailing dots removed** — so `localhost.`, `foo.localhost.`, and `LOCALHOST` classify identically to their canonical forms.
- IPv6 literals are parsed to hextets and classified: `::` unspecified, `::1` loopback, `fe80::/10` link-local (incl. `169.254`-equivalent metadata ranges), `fc00::/7` unique-local/private, and IPv4-mapped `::ffff:a.b.c.d` addresses (classified by the embedded IPv4). Unparseable IPv6-looking hosts are treated as unsafe.
- Loopback/private/link-local hosts — `localhost`, `*.localhost`, `127.*`, `169.254.*` (incl. `169.254.169.254`), `10.*`, `172.16–31.*`, `192.168.*`, `0.0.0.0` — rejected as `PRIVATE_OR_LOOPBACK_URL` **unless** `allowPrivateUrls: true` (CLI `--allow-private-urls`, trusted development only).
- `allowPrivateUrls` relaxes **only** the private/loopback hostname check. It never permits `file:` or other unsafe schemes, URL credentials, path traversal, NUL/control characters, or dangerous keys — those checks run unconditionally.
- Malformed URLs → `MALFORMED_URL`.

`allowPrivateUrls` is exposed as `PackageValidationOptions.allowPrivateUrls` for programmatic callers as well as the CLI flag; treat any caller that sets it as a trusted development context.

## Validation guarantees

- Validation is deterministic: issues sorted by `path`, then `code`, then `entityId`; `--json` output contains no timestamps.
- Error `actual` fields are safe summaries (≤ ~120 chars, type names, or policy reason codes) — never full payloads or secrets.
- No network access, no filesystem writes, no AI calls during validation.
