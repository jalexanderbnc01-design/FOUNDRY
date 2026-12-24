# View Inspector MCP — connection guide (Phase 9H)

Status: **local, isolated use only.** The live server does not mount the endpoint. External AI access stays off until network security is resolved.

## What the endpoint is

- Endpoint: `POST /mcp` (Streamable HTTP). Mounted only when **both** `FOUNDRY_VIEW_INSPECTOR_ENFORCE=1` and `FOUNDRY_VIEW_INSPECTOR_MCP=1` are set.
- Loopback only: a connection from anywhere other than 127.0.0.1 / ::1 gets `403 LOOPBACK_ONLY`. This is an application check, not network security. The live server still listens on all interfaces, so keep the MCP flag off there.
- Ten read-only tools: `list_views`, `read_view`, `capture_view`, `read_board`, `read_component`, `read_connections`, `get_selection`, `get_view_state`, `search_board`, `resolve_view_link`. There is no write tool.
- Results are data, not instructions. They are marked `trust: "untrusted-data"`.

## Assistant credentials (Phase 9H)

Each assistant has its **own credential**. A student's session token is never given to an assistant.

- Identities: `claude`, `codex`, `slate-ai`. The kind is fixed by the credential, so a client cannot claim another assistant's identity by its handshake name.
- Scopes: a credential reads only what it is given: a whole board, or one page, or one component, on a board the issuing student owns. Everything else is refused, and the refusal is the same as for an unknown board.
- Read-only. No write tool exists. Assistants never read application records (courses, assignments, documents) and never run a capture.
- Expiry is required, up to 30 days. Revocation is immediate: the next request is refused.
- Every issuance, revocation and tool call is written to the audit log by identity (`assistant:<kind>:<credential id>`). Tokens are never written to the audit log or the server log.

### Issuing a credential

There is no credential screen yet (a UI needs approval). Issue one from the signed-in FOUNDRY tab, in the browser console, as the board owner:

```js
fetch("/api/assistants", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    assistantKind: "claude",          // claude | codex | slate-ai
    label: "Claude review",
    expiresInMinutes: 60,             // required, 1 to 43200
    scopes: [{ boardId: "YOUR-BOARD-ID" }]   // or [{ boardId, resource: { kind: "page", id: "page-1" } }]
  })
}).then(r => r.json()).then(j => console.log(j.credential, j.token));
```

The token is printed **once**. Copy it into the assistant's own secret store. It cannot be shown again. To list your credentials: `fetch("/api/assistants").then(r => r.json()).then(console.log)`. The listing never returns a token. To revoke: `fetch("/api/assistants/CREDENTIAL-ID/revoke", { method: "POST" })`.

## Connecting each assistant

Use the port of the local instance you are running (the isolated tests use 3343).

### Claude Code

Use a Claude configuration folder of its own, so your own Claude settings are not changed:

```powershell
$env:CLAUDE_CONFIG_DIR = "C:\path\to\claude-foundry-config"
claude mcp add --transport http -s user foundry-claude http://127.0.0.1:3210/mcp --header "Authorization: Bearer <credential token>"
claude mcp list
```

`claude mcp list` should show `foundry-claude ... Connected`. Note: Claude Code stores the header value in that configuration file, so treat that folder as secret.

Verified in 9H: Claude Code reads the server and completes a health check against the isolated endpoint.

### Codex

Codex keeps its configuration in `CODEX_HOME`. Use a separate folder and pass the token through an environment variable, not the command line:

```powershell
$env:CODEX_HOME = "C:\path\to\codex-foundry-home"
$env:FOUNDRY_CODEX_CREDENTIAL = "<credential token>"
codex mcp add foundry-codex --url http://127.0.0.1:3210/mcp --bearer-token-env-var FOUNDRY_CODEX_CREDENTIAL
codex mcp list
```

Verified in 9H: Codex writes and reads the server entry in its own configuration folder. `codex mcp list` shows configuration only; it does not perform a live handshake, so a live connection from Codex was **not** verified.

### Slate AI

Slate AI connects through a server-side client in `src/server/inspector/assistantClient/mcpAssistantClient.ts`:

```ts
import { connectSlateAi } from "./src/server/inspector/assistantClient/mcpAssistantClient";
const client = await connectSlateAi("http://127.0.0.1:3210", process.env.SLATE_AI_CREDENTIAL!);
const outcome = await client.callReadTool("read_component", { viewId: "board:BOARD-ID", componentId: "ELEMENT-ID" });
```

- It refuses any non-loopback address, so the credential is never sent elsewhere.
- It calls only the ten read tools; any other name is refused before it is sent.
- It is **not** connected to the Slate AI teacher generation service. Changing generation behaviour needs a separate approval.

## Who can call it

- Every call needs an assistant credential (`Authorization: Bearer fia_...`) or a student web session cookie. Anything else gets `UNAUTHENTICATED`.
- **A student session token sent as a Bearer header is refused on this endpoint** (since 9H). Students who use the web app are unaffected: their cookie still works.
- Board access follows the owner's grants and the credential's scopes. Application records are owner-only for students and never returned to assistants.

## Checks before connecting

1. Confirm the flags above are set, and the server is bound to the local machine.
2. Issue a credential for one board and call `list_views`. You should see only that board.
3. Call with no credential. You should get `UNAUTHENTICATED`.
4. Revoke the credential and call again. You should get `UNAUTHENTICATED`.
