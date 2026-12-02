# FOUNDRY — Slate Edition Integration Record

Imported: 2026-12-02
Source: https://github.com/jalexanderbnc01-design/FOUNDRY (branch `main`)
Imported commit SHA: `098691633bd60809faab9a21f2496702a93c4351`
Local pre-import HEAD: `4fd265204eb1ef308fb884d1a3a2393f780875da` (fast-forwarded, no divergence)

## Editions

| Edition | Where | Branch | Purpose |
|---|---|---|---|
| Student Edition | Google AI Studio / GitHub `main` | `main` | Original student version — preserved untouched |
| Slate Edition | `<FOUNDRY_ROOT>` (this clone) | `slate-edition` | Developed locally inside Slate |

`main` must never receive Slate-host-specific changes. All local development happens on `slate-edition`.

## Slate-edition changes so far

- `d6c615f` — additive `GET /api/health` liveness probe (`{ok, app:"FOUNDRY", edition:"slate", time}`). Used by Slate's host runtime for start/stop/restart/health monitoring. No other behavior change.

## Slate-side integration (outside this repo)

- Window: `foundry-studio` in `Slate/ui/windows/SlateWindowRegistry.js`; factory `Slate/ui/windows/SlateFoundryStudioWindow.js` (sandboxed iframe, single instance, auto-start on open, restart/stop controls).
- Runtime: `Slate/server/services/foundry-host.js` — managed start/stop/restart, 30s health polling, port policy (preferred 3210, health-probe adoption, free-port scan), orphan cleanup on host exit. Routes: `/api/foundry/status|start|stop|restart|health` on the canonical Slate listener.
- Build: production runs use `npm run build` → `node dist/server.cjs` with `PORT` + `NODE_ENV=production`.

## Shared-component compatibility rules

To keep improvements transferable back to the Student Edition:

1. Do not rename FOUNDRY's public internals (`src/services/*`, `src/server/*`, `src/components/*`) for Slate convenience; wrap at the edges instead.
2. Slate-host-specific code lives at the boundary only: the `/api/health` route and any future host-bridge endpoints. Mark each such file/section with a `// SLATE-EDITION:` comment so upstream merges can find and skip them.
3. When syncing from GitHub `main`: `git fetch origin && git merge origin/main` while on `slate-edition`. The additive health route merges cleanly; re-run `npx tsc --noEmit` and `npm run build` afterwards.
4. When contributing an improvement back to the Student Edition: cherry-pick commits that touch only non-`SLATE-EDITION` code, or re-apply the change manually to a clean `main` checkout. Never push `slate-edition` to `main`.
5. Storage: SQLite lives in `FOUNDRY/data/` (gitignored artifacts stay local). Student Edition storage remains whatever Google AI Studio provides; no schema coupling is introduced by this integration.

## Runtime contract with Slate

- Port: `FOUNDRY_PORT` env or 3210 default; never 3000 (Slate host).
- Process: spawned by Slate with cwd = FOUNDRY root; FOUNDRY reads only its own optional `.env` for keys. Slate never injects API keys or OAuth credentials.
- Health: `GET /api/health` must respond `{ok:true}` within 10s of start.
