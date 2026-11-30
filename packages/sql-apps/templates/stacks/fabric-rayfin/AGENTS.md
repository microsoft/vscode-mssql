# AGENTS.md

This project ships Rayfin agent context.
Load `.agents/skills/rayfin/SKILL.md` and the `rayfin` MCP server in `.mcp.json` before writing Rayfin code.

Rayfin docs are version-locked to the packages installed in this project.
Prefer the MCP tools `search_docs`, `get_doc`, `list_docs`, and `discover_packages` for examples, API details, and troubleshooting.
If MCP is unavailable, run `rayfin docs ...` from the project root so the CLI reads this project's `node_modules`.
If `rayfin` is not on `PATH`, use `npx -y @microsoft/rayfin-cli docs ...` from the project root.

Use `discover_packages` or `rayfin docs discover <topic>` when installed docs do not cover the task.

## SQL Apps conventions

- Change the data model with `sqlapps_apply_schema` (it writes `rayfin/data/<Entity>.ts` and `schema.ts`), or edit those files directly. Deploy with `sqlapps_deploy --host fabric-rayfin`; `rayfin up` creates or migrates the tables.
- Only the `anonymous` and `authenticated` roles exist. Anonymous access on Fabric also needs a tenant admin setting, so prefer `authenticated`.
- Wrap every `client.data.*` call in `withWake('read' | 'write', () => ...)` from `src/services/wake.ts`. The Fabric database pauses when idle, and `withWake` waits for it instead of failing the first request. Pass `'write'` for create, update, and delete so a write is never sent twice.
- Show a "waking up" message while `onDataWaking` reports `true` (see `src/pages/HomePage.tsx`).
