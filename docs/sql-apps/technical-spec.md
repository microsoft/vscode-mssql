# SQL Apps: technical spec

Nov 25, 2026 · @Aasim

## What SQL Apps is

SQL Apps is an agent-first way to create a cloud-ready app on SQL, run it on your machine in seconds, and put it online in under 5 minutes.

- **Agent-first.** The user describes an idea. Their coding agent builds it by calling a small set of SQL Apps tools. The VS Code UI shows what's happening and offers the same actions as buttons.
- **Fast by design.** Everything that can be prepared ahead of time is: boilerplate apps, the database container image, the DAB runtime. The agent only writes what is specific to the idea.
- **Same shape everywhere.** Every app is three parts: a SQL database, a Data API builder (DAB) API in front of it, and a UI. Locally and online, only where those parts run changes.

| Goal                                          | Target                                        |
| --------------------------------------------- | --------------------------------------------- |
| From Create to an app running on this machine | Under 60 seconds, before the agent's own work |
| From Deploy to an app live online             | Under 5 minutes                               |
| From Update online to the change live         | Under 2 minutes                               |

These are targets to design for, not measured numbers.

## How it works

&#91;embedded content: SQL Apps loop · 5 steps, 2 loops back\]

1. **Describe.** The user types an idea in the SQL Apps view, or asks their agent in chat.
2. **Create.** The agent copies a ready boilerplate, then writes the schema and the DAB config together, and a small UI on top.
3. **Run locally.** One tool call starts the local SQL container, DAB and the UI. The app opens on this machine.
4. **Choose.** Keep changing it with the agent (back to step 2), or deploy.
5. **Deploy.** One tool call creates a free Azure SQL database, applies the schema, and puts DAB and the UI on the chosen host with Entra sign-in.
6. **Keep changing.** Later local changes show as "changes not online". Update online applies the database changes without losing data, then the new code.

## Building blocks: what's fixed, what's swappable

Every SQL app has the same three layers. Two never change. The rest can be swapped without touching the others.

| Layer            | Fixed or swappable | Options                                                            |
| ---------------- | ------------------ | ------------------------------------------------------------------ |
| Database         | **Fixed**          | MSSQL: Azure SQL Database container locally, Azure SQL online      |
| API              | **Fixed**          | Data API builder (REST + GraphQL), driven by one `dab-config.json` |
| UI (static only) | Swappable          | React + Vite, Blazor WebAssembly                                   |
| UI look          | Swappable          | A few UI templates (list + form, dashboard, admin table)           |
| Host             | Swappable          | App Service Builder, App Service, Container Apps, Fabric (Rayfin)  |

**Why this split works.** The app code only talks to DAB over HTTP. It never holds a database connection. So:

- **Every UI is static files that run in the browser.** There is no app server to run, secure or pay for; DAB is the only backend. Server frameworks (Next.js, Django, Blazor Server) and Python are out of scope for now.
- Swapping React for Blazor changes one folder (`app/`). The schema and `dab-config.json` stay the same.
- Swapping the host changes one file (the host's deploy recipe). The app code stays the same.
- Every UI calls DAB at the same-origin path `/api`. Locally the dev server forwards `/api` to DAB on port 5000; online the host does. No URLs to configure, no CORS.

**Fixed project layout** (same for every stack, so tools and agents always know where things are):

```
my-app/
  sqlapp.json         # app name, stack, host, links to online copy
  db/migrations/      # forward-only .sql files, numbered
  dab/dab-config.json # entities, roles, auth
  app/                # the swappable UI code
  .devcontainer/      # optional, same services as local run
```

Fabric is the one exception: Rayfin generates its own schema and API from TypeScript models, so it replaces the database and API layers (see Deploy targets).

## Create

### Boilerplates ship with the extension

One boilerplate per stack, bundled in the extension (and mirrored in a public repo so CLI-only agents can use them too). Creating an app is a copy, not a download or an `npm create`.

Each boilerplate already has:

- The fixed layout above, with an empty `db/migrations/` and a starter `dab-config.json`.
- A working static UI shell that calls `/api` and lists any entity it finds.
- Entra sign-in wired up but switched to a local test user when running locally.
- A deploy recipe for each supported host.
- Packages pre-resolved (lockfile committed), so install is a cache hit wherever possible.

The agent never sets up tooling. It only writes what is specific to the idea.

### Schema and DAB config are written together

The agent calls one tool, `sqlapps_apply_schema`, with a single description of each entity. The tool writes both outputs from it, so they can't drift:

| From one entity description             | The tool writes                              |
| --------------------------------------- | -------------------------------------------- |
| Columns, keys, checks, relationships    | A new numbered migration in `db/migrations/` |
| Which entities are exposed, and to whom | The matching entries in `dab-config.json`    |

The tool then applies the migration to the local database and restarts DAB. If either step fails, it rolls both back and returns the error to the agent. The VS Code view shows each table as it lands, marked with its API exposure (as in the mocks).

Defaults: every table gets a primary key; entities are exposed to `authenticated` only; tables the agent marks internal are not exposed at all.

### Minimal UI

The UI is deliberately small: one page per main entity (list + form) and a home screen. Users pick a UI template at create time or let the agent choose. Anything beyond that is the agent's normal coding work in `app/`.

## Run locally

Two ways to run, same three processes, same ports. The tool picks the first one by default.

| Mode               | Database                             | API                   | UI                              | When                              |
| ------------------ | ------------------------------------ | --------------------- | ------------------------------- | --------------------------------- |
| **Host (default)** | Local SQL container (Docker/Podman)  | DAB CLI (`dab start`) | Stack's dev server              | Fastest; Docker already installed |
| **Dev container**  | Same container, as a compose service | DAB container         | Dev server inside the container | Codespaces, or no local .NET/Node |

**Ports:** SQL `1433`, DAB `5000`, UI `5173` (or the next free one, written back to `sqlapp.json`).

**Local test user.** DAB runs with its Simulator auth provider locally, so every request is treated as a signed-in test user and role rules can be tested without Entra. The UI shows a small "Local test user" badge instead of a sign-in button. Switching to Entra happens only on deploy.

**Making it near-instant:**

- The SQL container image is pulled once, on install or first use, not at create time.
- The container keeps running between apps; each app gets its own database inside it.
- DAB starts from the CLI with no build step.
- Migrations are small `.sql` files; applying them takes well under a second each.

**Health:** `sqlapps_run` returns only when the database answers, DAB's `/health` is green and the UI port responds. If anything fails, it returns which part, the last 50 log lines, and a suggested fix.

## Deploy targets, in simple terms

For the three Azure hosts, the question is the same: **where do the UI and DAB run, and how do they reach the free Azure SQL database?** Fabric is different because it brings its own database and API.

| Host                                  | UI runs as                                                 | DAB runs as                                                     | Sign-in                                          | What we upload                                   | Status                                  |
| ------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ | --------------------------------------- |
| **App Service Builder** (recommended) | Static files at `/`                                        | The app's one `web` component, at `/api` (spike to confirm)     | Managed Entra, no app registration; or GitHub    | ZIP with `builder.yaml`, or a linked GitHub repo | Preview: free, dev/test only, West US 2 |
| **App Service**                       | Static files + a tiny server that forwards `/api`          | A second site on the same F1 plan; a sidecar on Basic and above | Built-in Entra auth; DAB checks tokens           | ZIP of the UI + public DAB image + config        | GA                                      |
| **Container Apps**                    | Static files in a small web container that forwards `/api` | A second container app, internal only                           | Built-in Entra auth on the UI; DAB checks tokens | Two images (registry: GHCR by default)           | GA                                      |
| **Fabric (Rayfin)**                   | Static site hosted by Fabric                               | None. Fabric generates its own GraphQL API                      | Fabric SSO (Entra) only                          | `rayfin up` from the project                     | Preview, needs Fabric capacity          |

### The database, on all Azure hosts

- Azure SQL Database **free offer**: 100,000 vCore seconds of serverless compute and 32 GB per database each month, up to 10 free databases per subscription. When the free amount runs out, the default is to pause until next month.
- The deploy tool creates the server with **Entra-only auth** (no SQL passwords), turns on the host's managed identity, and creates a contained database user for that identity.
- DAB connects with `Authentication=Active Directory Managed Identity`. The UI never connects to SQL.
- The schema goes up by running the same `db/migrations/` files, tracked in a small `__sqlapps_migrations` table.

### App Service Builder (recommended)

The fastest path for us: Builder takes a GitHub repo or a ZIP, builds it, and gives back a URL. It is aimed at static sites, web apps, HTTP APIs and frontend-plus-API apps, which is exactly our shape. Each boilerplate ships a Builder manifest that names two components: the UI and DAB.

**Researched (see Open questions 1, 2, 4):** Builder allows one static and one compute component, so DAB takes the compute slot at `/api` and the UI must be static. Its managed Entra sign-in needs no app registration and passes the user in the headers DAB already reads. Still to prove in a 1-day spike: that the start command can launch DAB.

### App Service

The main app is a tiny web server that serves the UI's static files and forwards `/api` to DAB. On Basic and above, DAB is a **sidecar**: an extra container in the same app that starts and scales with it. Containers share `localhost` and only the main one gets outside traffic, so DAB stays private. App Service's built-in auth handles Entra sign-in and passes the user to DAB through headers (DAB's `AppService` provider).

**Researched (see Open question 3):** the sidecar docs don't say whether F1 supports sidecars. On F1 we run DAB as a second site on the same plan instead (as sql-apps does), protected by Entra token checks; sidecars are used on Basic and above.

### Container Apps

Two container apps in one environment: a small web container with public ingress that serves the UI's static files and forwards `/api` to DAB, and DAB with internal-only ingress. DAB uses the official image with our `dab-config.json` added. Images go to GitHub Container Registry by default (no registry cost); Azure Container Registry is an option. Entra sign-in uses Container Apps' built-in auth on the UI, and DAB validates the Entra token itself (`EntraId` provider).

### Fabric (Rayfin)

**Confirmed: Rayfin brings its own backend.** A Fabric app comes with a managed SQL database, generated GraphQL APIs, built-in auth and static hosting. Schema comes from TypeScript classes with decorators, and `rayfin up` applies it. So:

- There is **no DAB** to deploy, and no free Azure SQL database to create.
- A Rayfin app must be created as a Rayfin app from the start (its own boilerplate). A DAB app can't be redeployed to Fabric without being rewritten.
- Sign-in is Fabric SSO (Entra) only after deploy.
- It needs a Fabric capacity and a tenant admin who has turned Fabric Apps on, and only some regions have it.

SQL Apps' job here is thin: scaffold the Rayfin project, run it locally with Docker, and call `rayfin up`.

## Tool calls

Everything SQL Apps does is a tool call. The same tools are exposed three ways, from one implementation:

- **VS Code language model tools**, for Copilot and any agent inside VS Code.
- **An MCP server**, for agents outside VS Code (Claude Code, Codex, others).
- **A CLI, `sqlapps`**, for people, CI and debugging. Every tool is one CLI command with the same flags.

The buttons in the SQL Apps view call these same tools. There is no second code path.

| Tool                    | What it does                                               | Key inputs                   |
| ----------------------- | ---------------------------------------------------------- | ---------------------------- |
| `sqlapps_create`        | Copies a boilerplate, creates the local database           | name, stack, UI template     |
| `sqlapps_apply_schema`  | Writes a migration + DAB entries together, applies locally | entity descriptions          |
| `sqlapps_run`           | Starts SQL, DAB and UI; waits until healthy                | mode (host or dev container) |
| `sqlapps_stop`          | Stops this app's processes                                 | none                         |
| `sqlapps_status`        | Local state, online state, changes not online              | none                         |
| `sqlapps_deploy_plan`   | Lists every resource and change, costs nothing             | host, region                 |
| `sqlapps_deploy`        | Creates or updates everything online                       | host, region, plan id        |
| `sqlapps_update_online` | Applies new migrations, then new code                      | plan id                      |
| `sqlapps_logs`          | Recent logs for one part, local or online                  | part (db, api, ui), where    |
| `sqlapps_delete_online` | Removes everything this app created online                 | confirm                      |

**Rules every tool follows:**

- **Structured output.** JSON with `ok`, `step`, `message`, `fix` and `details`. Agents parse it; the CLI pretty-prints it.
- **Plan before change.** Anything that touches the cloud has a plan step first. The agent shows the plan; the user approves; the tool runs that exact plan id.
- **Safe to re-run.** Running a tool twice gives the same result. A failed deploy can be re-run and picks up where it stopped.
- **Owned resources only.** Every Azure resource is tagged with the app name, so update and delete never touch anything else.

## Speed, debugging, security

### Under 5 minutes to online

The budget below is a target to measure against, not a measurement. The main trick is running the slow steps side by side.

| Step                                      | Target              | Runs alongside |
| ----------------------------------------- | ------------------- | -------------- |
| Check sign-in, subscription, region       | 10 s                |                |
| Create free Azure SQL server + database   | 90 s                | Host + build   |
| Create the host and its managed identity  | 60 s                | SQL + build    |
| Build and upload the code                 | 90 s                | SQL + host     |
| Grant the identity access, run migrations | 20 s                |                |
| Start, health check, return the URL       | 30 s                |                |
| **Total, with overlap**                   | **about 3 minutes** |                |

Updates skip creation entirely: migrations + upload + health check, target under 2 minutes.

### Debuggable by the team and by agents

- **Dry run everywhere.** `--plan` on any cloud tool prints exactly what would change.
- **One log per run.** Each run writes `.sqlapps/runs/<time>.jsonl`: every step, its duration, and its result. Agents read it; people attach it to bugs.
- **Errors say what to do.** Every failure names the step, the part (db, api, ui, host) and a `fix` line the agent can act on.
- **Same commands for humans.** Anything the agent did can be re-run from the terminal with `sqlapps <tool>`.
- **Logs from anywhere.** `sqlapps_logs` pulls the last lines from the local process or the online host, so the agent can see why something is broken without the portal.

### Secure by default

| Hop       | Locally                              | Online                                                                                                  |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| User → UI | Local test user, no sign-in          | **Entra sign-in** (host's built-in auth, or Fabric SSO)                                                 |
| UI → DAB  | Simulator provider                   | **Entra token checked by DAB** (`EntraId`), or the host's signed-in-user header (`AppService` provider) |
| DAB → SQL | SQL login inside the local container | **Managed identity**, Entra-only server, no passwords                                                   |

- Entities are exposed to the `authenticated` role only, unless the user says otherwise.
- DAB is never on a public address on App Service or Container Apps; only the UI is.
- No secrets in the repo. The deploy tool creates the Entra app registration and writes only its IDs to app settings.
- Other sign-in providers (Google, GitHub) and role mapping come later, as advanced options.

## Keep changing after it's online

The user keeps working locally with the agent. SQL Apps tracks what has changed since the last deploy and offers one action: **Update online**.

**How changes are tracked.** `sqlapp.json` records the last deployed migration number and the code commit. `sqlapps_status` compares them with the local project and reports:

- Database changes: new migration files not yet applied online.
- App changes: code commits since the last deploy.

The SQL Apps view shows these as "N changes not online".

**What Update online does, in order:**

1. Plans the change and shows it (which migrations, which code).
2. Applies the new migrations online. Data is kept, because migrations only move forward and never drop and recreate tables.
3. Deploys the new code (UI and `dab-config.json`).
4. Health-checks, then records the new deployed state.

If a step fails, the earlier steps stay done, the app keeps running, and re-running Update online continues from the failed step.

**Risky database changes need a yes.** If a migration drops a column or table, or narrows a type, the plan flags it and the user must approve it explicitly. The agent can't approve it on its own.

**Another machine.** Because the online copy is described in `sqlapp.json` (committed) and tagged in Azure, a user on a new machine can clone the repo, run `sqlapps_status` and see the online copy. They can also restore the project from the online copy (as in the mocks).

## Plan, in order

Each phase ends with something a user can try end to end.

| Phase                     | Ships                                                                                                           | Done when                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **1. Local loop**         | Tools + CLI + MCP server; React + Vite boilerplate; `create`, `apply_schema`, `run`, `status`; local test user  | An agent builds and runs an app locally in under a minute of tool time |
| **2. First deploy**       | Free Azure SQL + managed identity; **App Service Builder** host; Entra sign-in; `deploy_plan`, `deploy`, `logs` | Local to online in under 5 minutes, measured                           |
| **3. Keep changing**      | `update_online`, risky-change approval, restore on another machine                                              | A schema change goes online with data kept                             |
| **4. More hosts**         | App Service, Container Apps (static UI + DAB)                                                                   | Same app deploys to all three Azure hosts unchanged                    |
| **5. Blazor + templates** | Blazor WebAssembly boilerplate; UI templates                                                                    | Swapping the UI changes only `app/`                                    |
| **6. Fabric**             | Rayfin boilerplate; run with Docker; `rayfin up` wrapper                                                        | A Rayfin app goes online from the same view                            |
| **Later**                 | Tests before deploy, other sign-in providers, roles                                                             |                                                                        |

Phase 2 starts with a 1-day Builder spike: DAB as the `web` component, sign-in headers reaching it, and the `/api` path. If DAB can't start there, Phase 2 hosts DAB inside a tiny .NET web project, or ships Container Apps first. Because every UI is static, every UI fits Builder.

## Open questions: what the docs say

Researched Nov 25, 2026. ✅ answered · ⚠️ mostly answered, one thing to prove · ❓ still open.

| #   | Question                                         | Status | Answer in one line                                                                                          |
| --- | ------------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | Can App Service Builder run DAB?                 | ⚠️     | Likely, as Builder's one HTTP backend at `/api`. Prove it with a 1-day spike. UI must be static on Builder. |
| 2   | Builder pricing and limits                       | ✅     | Free in preview, 15 apps per subscription, West US 2 only, no price after preview yet.                      |
| 3   | App Service sidecars on Free (F1)?               | ⚠️     | Docs don't say. Sidestep it: run DAB as a second site on the same F1 plan, like sql-apps does.              |
| 4   | Can every user create an Entra app registration? | ✅     | Allowed by default, but often turned off. Builder's managed sign-in needs no registration.                  |
| 5   | Entra-only leaves out personal accounts          | ⚠️     | Builder also offers GitHub sign-in with no setup. Offer that as the one alternative.                        |
| 6   | Free SQL region lock                             | ✅     | One region per subscription, can't change. Reuse it if set; else use the host's region.                     |
| 7   | Is the local SQL container open to everyone?     | ✅     | Yes. Public preview since Nov 17, 2026, no subscription or signup.                                          |
| 8   | Aligning with microsoft/sql-apps                 | ⚠️     | Version tags are fine, per-app tracking IDs are not. No Builder shape yet; propose one.                     |
| 9   | Does Rayfin run on DAB?                          | ❓     | One third-party blog says yes; Microsoft docs don't name the engine. Doesn't change the plan.               |

### 1. Can App Service Builder run DAB?

- A Builder app has **at most one static output and one public compute output** (the "frontend plus backend" pattern). Only one component can own `/`; others get a path prefix.
- A compute component sets `role: web`, a `platform` (`nodejs`, `python`, `dotnet`, `php`), a custom `build`, and `run` with `port` (default 8080), `start` and `healthCheckPath`.
- **Our shape:** UI as the static component at `/`; DAB as the `web` component at `/api`, `platform: dotnet`. The build restores the DAB .NET tool; `run.start` runs `dab start` on port 8080.
- **Not in the docs, so the spike must prove:** that `start` accepts that command, and whether `/api` is stripped before the request reaches DAB. Setting DAB's REST path to `/api` and GraphQL to `/api/graphql` makes it work either way. Container images aren't listed as supported.
- **Stack impact: none.** Both SQL Apps UIs are static (React + Vite, Blazor WebAssembly), so they take Builder's static slot and DAB takes the compute slot.
- **Database and identity fit:** Builder doesn't create databases, but connecting your own works and managed identity is supported. Our free Azure SQL + managed identity plan holds.
- **Sign-in fits DAB:** Builder verifies visitors and sets `X-MS-CLIENT-PRINCIPAL` headers (stripping any the caller sent). That is what DAB's `AppService` provider reads. Docs don't say whether the sign-in policy also covers the backend component, so the spike checks that too.

### 2. Builder pricing and limits

- Free during preview. Things you create separately (our SQL database) are billed as usual; ours is on the free offer.
- Limits: **15 apps per subscription**, small compute only, 2 replicas per app (30 per subscription).
- **West US 2 only.** No custom domains, no private networking, Key Vault references aren't resolved.
- No price announced for after preview.
- **Decision:** keep Builder as the recommended first deploy (SQL Apps users start in dev/test anyway), keep the "Preview" label, warn at 15 apps, and keep App Service and Container Apps one click away.

### 3. App Service sidecars on Free (F1)

- The sidecar docs don't name pricing tiers. The only limit they list is App Service Environment and national clouds.
- sql-apps' `app-service-f1` profile avoids the question: **one Linux F1 plan with separate web and DAB sites**, no sidecar.
- **Decision:** on F1, use two sites (DAB is public, but every request must carry a valid Entra token). Use a sidecar on Basic and above. The spike also tries one F1 sidecar to settle it.
- F1 has 60 CPU minutes a day: fine for demos; show it in the plan.

### 4. Entra app registrations

- By default, any member can register apps. But the CIS Azure benchmark and CISA's SCuBA baseline both say to turn that off, so many company tenants do.
- **Builder's managed Entra sign-in needs no provider setup**, so the user never creates a registration. This is the strongest reason to keep Builder as the default.
- App Service and Container Apps built-in auth can create the registration automatically, but only if the user is allowed to.
- **Preflight:** check before deploying. If blocked, offer: ask an admin for the Application Developer role, paste an existing client ID, or deploy to Builder instead.

### 5. Personal accounts

- Builder offers **GitHub sign-in** (a managed GitHub app, no setup) next to Entra. Its quick setup isn't offered for personal Microsoft accounts.
- App Service built-in auth supports Entra, Facebook, Google and X.
- **Decision for v1:** Entra by default; GitHub on Builder as the one alternative, since it costs nothing to set up. DAB doesn't change: it reads the same headers either way.

### 6. Free SQL region

- Confirmed: once a subscription picks a region for its free databases, all 10 use it and it can't be changed.
- **Rule:** if the subscription already has free databases, use their region (a cross-region hop is fine for dev/test; the plan says so). Otherwise create the database in the host's region: West US 2 for Builder.
- Warn at 10 free databases and offer paid serverless instead.

### 7. Local SQL container

- The Azure SQL Database container went to **public preview on Nov 17, 2026**: free for local dev and CI, no Azure subscription or credit card.
- Use the public image. sql-apps' starter still pins an image from a preview registry, and its README still says private preview.
- Entra auth is included in the container; some setup needs the command line during preview.

### 8. Aligning with microsoft/sql-apps (0.3.1)

- Three deployment shapes, all marked Experimental: Container Apps + DAB (default), App Service F1 + DAB, Static Web Apps + Functions. **No Builder shape.**
- Attribution rules: tag each resource with `sqlapps-version`, and **no tracking IDs or telemetry** for attribution.
- **So:** a version tag is allowed and is enough to count deployments in aggregate. A per-app ID tag isn't. We change our tag plan to the version tag, or agree an exception with the owners.
- Auth differs: sql-apps has the browser get an Entra token (PKCE) and DAB check it. Our Builder path uses host headers. Proposal: JWT on App Service and Container Apps, headers on Builder.
- **Next:** propose an `app-service-builder` shape to the sql-apps owners, using the spike's results.

### 9. Does Rayfin run on DAB?

- Microsoft's docs say Fabric Apps generate GraphQL APIs but don't name the engine. Rayfin's own site says it generates REST and GraphQL.
- One third-party write-up says the GraphQL API is built with Data API builder. Treat as unconfirmed.
- Doesn't change our plan (no DAB to deploy on Fabric either way). Ask the Fabric Apps team; if yes, we could share schema tooling.

## Sources

- [Fabric Apps overview](https://learn.microsoft.com/en-us/fabric/apps/overview) · [Rayfin SDK overview](https://learn.microsoft.com/en-us/javascript/api/fabric-apps-sdk-javascript/rayfin-overview) · [Rayfin docs](https://rayfin.ai/docs) · [Fabric Apps and Rayfin (third-party, says DAB)](https://beyondtheanalytics.com/blog/microsoft-fabric-apps)
- [App Service Builder overview](https://learn.microsoft.com/en-us/azure/app-service/app-service-builder-overview) · [Feature status](https://builder.appservice.azure.com/docs/resources/feature-status/) · [builder.yaml reference](https://builder.appservice.azure.com/docs/reference/builder-yaml/) · [Deployed-app authentication](https://builder.appservice.azure.com/docs/guides/authentication/) · [Quotas and limits](https://builder.appservice.azure.com/docs/reference/limits) · [Builder getting started (pricing)](https://github.com/microsoft/azure-app-service-builder/blob/main/docs/getting-started.md)
- [App Service sidecars overview](https://learn.microsoft.com/azure/app-service/overview-sidecar) · [Configure sidecars](https://learn.microsoft.com/azure/app-service/configure-sidecar) · [App Service authentication](https://learn.microsoft.com/en-us/azure/app-service/overview-authentication-authorization) · [App Service Entra sign-in](https://learn.microsoft.com/en-us/azure/app-service/configure-authentication-provider-aad)
- [DAB: Entra authentication](https://learn.microsoft.com/en-us/azure/data-api-builder/concept/security/authenticate-entra) · [DAB security overview](https://learn.microsoft.com/en-us/azure/data-api-builder/concept/security/overview) · [DAB with managed identity](https://learn.microsoft.com/en-us/azure/data-api-builder/quickstart/authentication-managed-identity) · [DAB on Container Apps](https://learn.microsoft.com/azure/data-api-builder/tutorial-deploy-container-app-cli)
- [Entra default user permissions](https://learn.microsoft.com/azure/active-directory/users-default-permissions) · [Delegate app registration](https://learn.microsoft.com/mt-mt/azure/active-directory/roles/delegate-app-roles) · [CIS 5.14: users can register applications](https://www.tenable.com/audits/items/CIS_Microsoft_Azure_Foundations_v5.0.0_L1.audit:4890024abaeef777100a28b788d03ddf)
- [Azure SQL free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer) · [Free offer region rule](https://techcommunity.microsoft.com/blog/azuresqlblog/-/4372418) · [Azure SQL Database container public preview](https://mc.merill.net/message/AZ579525) · [Container FAQ](https://microsoft.github.io/azure-sql-dev-hub/container/faq)
- microsoft/sql-apps 0.3.1: [repo](https://github.com/microsoft/sql-apps), `skills/sql-apps/references/deployment-shapes.md` and `deployment.md` (read from a fresh clone)
