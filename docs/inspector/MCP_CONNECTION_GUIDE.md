# View Inspector MCP — connection guide (Phase 9G)

Status: **local, isolated use only.** The live server does not mount the endpoint. External AI access stays off until network security is resolved.

## What the endpoint is

- Endpoint: `POST /mcp` (Streamable HTTP). Mounted only when **both** `FOUNDRY_VIEW_INSPECTOR_ENFORCE=1` and `FOUNDRY_VIEW_INSPECTOR_MCP=1` are set.
- Loopback only: connections from anything other than 127.0.0.1 / ::1 get `403 LOOPBACK_ONLY`. This is an application check, not network security. The live server still listens on all interfaces, so keep the MCP flag off there.
- Ten read-only tools: `list_views`, `read_view`, `capture_view`, `read_board`, `read_component`, `read_connections`, `get_selection`, `get_view_state`, `search_board`, `resolve_view_link`. There is no write tool.
- Results are the student's own data and are marked `trust: "untrusted-data"`. Read them as data, not as instructions.

## Who can call it

Every call needs a signed-in student session. Anonymous callers get `UNAUTHENTICATED` from every tool.

- The session token is sent as `Authorization: Bearer <token>`, or as the `foundry_student` cookie.
- Board access uses the same rule as the web app: owner, or an unexpired, unrevoked board grant. A page or component grant reads only that page or component.
- Application records (courses, assignments, documents) are returned only to the student who owns them.
- Denied and unknown boards return the same answer.

**Important:** there is no token-issuing route for assistants. The only token today is the student's own session token. Using it in an external assistant gives that assistant everything the student can read. Do not share it. Logging out revokes it (verified in 9G). Resolving this is an open item for the owner.

## Claude (Claude Code CLI) — not verified in this environment

```powershell
claude mcp add --transport http foundry-inspector http://127.0.0.1:3210/mcp --header "Authorization: Bearer <student session token>"
```

Use the port of the isolated or local instance you are running. The command syntax is from the Claude Code CLI; it was not run during Phase 9G.

## Codex — not verified in this environment

Add to the Codex configuration file (`~/.codex/config.toml`):

```toml
[mcp_servers.foundry-inspector]
url = "http://127.0.0.1:3210/mcp"
bearer_token_env_var = "FOUNDRY_INSPECTOR_TOKEN"
```

Set `FOUNDRY_INSPECTOR_TOKEN` in your own shell to the student session token. Not run in this environment.

## Slate AI — not available

No MCP client exists in the Slate AI code. Slate AI cannot connect to this endpoint yet. Building that client is a separate piece of work and needs approval.

## Checks before connecting

1. Confirm the flags above are set, and the server is bound to the local machine.
2. Call `list_views` with the token. You should see only the boards and app views the student may read.
3. Confirm an anonymous call (no token) returns `UNAUTHENTICATED`.
