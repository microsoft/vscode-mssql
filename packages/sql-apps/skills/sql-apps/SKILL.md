---
name: sql-apps
description: "Build, locally verify, and deploy database-backed web apps with the sqlapps CLI/MCP tools: React + Vite on Azure SQL + Data API builder (App Service Builder or Container Apps), or Rayfin on Microsoft Fabric."
---

# SQL Apps Agent Skill

The tools do all infrastructure work: databases, identities, API, sign-in, hosting, and access. Your job is the schema and the UI. Never provision Azure or Fabric resources by hand.

## Pick a stack and host

| Stack           | Hosts                                   | Data layer                                                                             |
| --------------- | --------------------------------------- | -------------------------------------------------------------------------------------- |
| `react-vite`    | `app-service-builder`, `container-apps` | Free Azure SQL (Entra-only, managed identity) + Data API builder at same-origin `/api` |
| `fabric-rayfin` | `fabric-rayfin`                         | Rayfin data model in `rayfin/data`, Fabric SQL database, Rayfin client                 |

Every deployed app requires Microsoft Entra sign-in. Azure hosts allow only the deployer until you add people with `sqlapps access`. Fabric allows members of the workspace.

## Workflow

1. **Create** from the bundled boilerplate (never `npm create`):
    ```bash
    sqlapps create <app-name> --dir <empty-dir> --stack <react-vite|fabric-rayfin> --json
    ```
2. **Define the schema** from one entities JSON (same format for both stacks):

    ```bash
    sqlapps apply-schema --dir <app-dir> --name <slug> --entities <entities.json> --json
    ```

    - `react-vite`: writes the next `db/migrations/NNNN_*.sql`, updates `dab/dab-config.json`, and applies it to the local SQL container. Use T-SQL types (`int`, `nvarchar(200)`, `decimal(10,2)`, `bit`, `datetime2`, `uniqueidentifier`).
    - `fabric-rayfin`: writes `rayfin/data/<Entity>.ts` and `schema.ts`. Every entity gets a UUID `id`. `unique`, `CHECK`, and foreign keys are dropped with a warning. `anonymous` grants become `authenticated`, because Fabric apps always require sign-in. Read the warnings in the result.
    - Every entity defaults to `authenticated` full CRUD.
    - Change a table by sending its entity again (`react-vite`): new columns are added (a NOT NULL column needs `defaultSql`), listed columns change type or NULL, and columns left out stay. Drop columns with `"dropColumns": ["Col"]` and tables with `--drop Entity,Entity`. Dropping loses the data online at the next deploy. `fabric-rayfin`: send the full entity; its class is rewritten.

3. **Build the UI**:
    - `react-vite` (in `app/`): call data only through `app/src/api.ts` (`listEntity`, `createEntity`, add more helpers there). It retries while the free database wakes up from auto-pause and reports `onApiWaking`. Never use raw `fetch` or connection strings.
    - `fabric-rayfin`: use `client.data.<Entity>` and wrap every call in `withWake('read' | 'write', () => ...)` from `src/services/wake.ts`. Show a message while `onDataWaking` reports `true` (see `src/pages/HomePage.tsx`). Set owner fields from `client.auth.getSession().user.id`.
    - Build what the user asked for: lists, forms, edit/delete, filters, totals. Keep delete and edit controls visible (not hover-only).
    - Make sure the production build passes (`npm run build`).
4. **Run locally** and check it works:

    ```bash
    sqlapps run --dir <app-dir> --json
    sqlapps status --dir <app-dir> --json
    sqlapps logs --dir <app-dir> --part <db|api|ui> --json
    sqlapps stop --dir <app-dir> --json
    ```

    - `react-vite`: local SQL container + DAB (simulated signed-in user) + Vite.
    - `fabric-rayfin`: runs `rayfin dev` (needs `rayfin login`) and the local Vite server on port 5173 (sign-in only accepts that port). The first run creates a Fabric workspace `<app>-<timestamp>` holding the app's backend and database. Local runs and the deployed app share that backend and its data, so test with data you are happy to publish.

5. **Deploy**:

    ```bash
    sqlapps deploy-plan --dir <app-dir> --host <host> --json
    sqlapps deploy --dir <app-dir> --host <host> [--workspace <fabric workspace>] --json
    ```

    - Azure hosts need `az login`. Fabric needs `rayfin login`; it deploys to the workspace `sqlapps run` created (or My workspace if you never ran locally). My workspace cannot be shared, so use the auto-created or another shared workspace when other people must use the app.
    - Fabric `access` and `delete-online` also need `az login --tenant <Fabric tenant>`.
    - Re-run `apply-schema` then `deploy` for schema changes; deploys only apply what is new.
    - A redeploy that drops tables or columns online stops with `step: "data-loss"`. Ask the user, then deploy again with `--allow-data-loss` (`allowDataLoss` over MCP).

6. **Share** (no redeploy):
    ```bash
    sqlapps access list|add|remove [<email|upn|objectId|group:name>] --dir <app-dir> --json
    ```
7. **Delete** everything online for the app (asks for confirmation):
    ```bash
    sqlapps delete-online --dir <app-dir> --confirm --json
    ```

## Report progress

The user watches the build on a page in VS Code. Each time you start a new piece of work, report it in one short, plain sentence:

```bash
sqlapps report-progress --dir <app-dir> --message "Adding the stock list screen" --json
```

When the app is built and `run` is healthy, report once more with `--done`, the screens the app has, and the rules it enforces (items separated by `|`):

```bash
sqlapps report-progress --dir <app-dir> --done --message "The app is ready" --screens "Stock list|Record adjustment" --rules "Stock can't go below zero" --json
```

Over MCP the tool is `sqlapps_report_progress` with the same fields.

## Long tools

`deploy`, `run`, `delete_online`, and `apply_schema` can take minutes. Over MCP, if one is not done within about 25 seconds it returns `step: "job"`, `details.state: "running"`, and a `jobId`. Call `sqlapps_job_status` with that `jobId` until the state is `succeeded` or `failed`; the final result is the same as the tool would have returned. Do not call the tool again while it runs: a second call for the same app returns the running job instead of starting a new one.

## When something fails

Every result has `step`, `message`, `fix`, and `runLogPath`. Follow `fix` first, then read the run log and `sqlapps logs`. Do not work around a failed step by hand-creating resources.
