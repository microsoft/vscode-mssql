# sql-apps (Phase 1)

VS Code-independent SQL Apps core engine, swappable provider registries, CLI (`sqlapps`), stdio MCP server, and bundled boilerplates.

## Structure

- `src/providers/` — Swappable contracts and registries for:
    - `StackProvider` (Phase 1: `react-vite`)
    - `DeployTargetProvider` (dry-run recipes & plans: `app-service-builder`, `app-service`, `container-apps`, `fabric-rayfin`)
    - `AgentAdapter` (`vscode-copilot`, `mcp-agent`, `cli`)
- `src/core/` — Phase 1 local loop (`create`, `apply_schema`, `run`, `stop`, `status`, `logs`, dry-run `deploy_plan`, `.sqlapps/runs/*.jsonl` run logger)
- `src/tools/toolDefinitions.ts` — Single source of truth for tool schemas and dispatch
- `src/mcp/mcpServer.ts` — Zero-dependency stdio MCP server (`sqlapps mcp`)
- `src/cli.ts` — `sqlapps` CLI
- `templates/` — Plain-file boilerplates and target deploy recipes

## Commands

```bash
npm run build -- --target sql-apps
npm run lint -- --target sql-apps
npm run test -- --target sql-apps
```
