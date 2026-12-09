# SQL Apps: checklist for [specs.md](specs.md)

Date: 2026-12-02. Source: [specs.md](specs.md), [new-app-page.png](new-app-page.png), the Copilot session logs of three builds, and the answers given on 2026-12-02.

Legend: `[ ]` to do, `[x]` done in the working tree (not committed), **Q n** = open question n in section 4.

## 1. Decisions

| Topic                | Decision                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| End of a build       | Every build ends deployed. The page waits for the account and the subscription or workspace.                                                         |
| Azure sign-in        | The build page runs `az login` for the selected account. Fabric uses `rayfin login`. A browser sign-in is acceptable: it does not need to be silent. |
| Cloud Stop/Start     | Container Apps only. App Service Builder and Fabric show the state, with no Stop button.                                                             |
| Screens              | sql-apps generates a list screen and a form screen for each table. The agent writes only the screens and rules that the user asked for.              |
| 5-minute target      | Send → the app runs on this machine. Deploy time is not in the target.                                                                               |
| Schema colors        | Compare the local database with a snapshot that is saved at each deploy. sql-apps must be able to change and drop tables.                            |
| "Runs in" row        | Shown. "Dev container" is disabled with "Coming soon".                                                                                               |
| "Bring your own app" | Not in this round.                                                                                                                                   |

## 2. Build time: what the logs show

Source: Copilot agent session `7606d049` (three builds on 2026-12-01).

| Build            | Stack, model                      | Agent total | Model wait | Tools   |
| ---------------- | --------------------------------- | ----------- | ---------- | ------- |
| shared-equipment | React + DAB, Gemini 4 Neon (high) | 11.4 min    | 9.0 min    | 2.2 min |
| stock-three-2    | Rayfin, GPT-5.6 Sol fast          | 9.5 min     | 4.6 min    | 4.8 min |
| stock-three      | React + DAB, GPT-5.6 Sol fast     | 7.3 min     | 3.0 min    | 4.4 min |

Where the time goes:

1. **Screen code.** In build 1, six model turns wrote about 180,000 characters of files in 6.1 minutes. This is the largest cost. The slow model makes it worse.
2. **File reads at the start.** 15 to 36 `view` calls, 1.7 to 2.3 minutes for each build. The agent reads the instructions, then the template, file by file.
3. **A hook after each tool call.** The Azure plugin for Copilot on this machine starts PowerShell after each tool call for telemetry. 200 calls took 472 s in total (2.4 s each, one at a time). We cannot remove it. Fewer tool calls decrease it.
4. **Checks that we did not ask for.** `npm run build` 2 or 3 times, lint, unit tests, browser tests (on Fabric these stop at the sign-in page: five 10 s timeouts), and documentation searches (43 s).
5. **Progress reports.** 4 to 10 calls, 2 to 5 s each (most of that is the hook).
6. **Set up.** 0.2 min for React + DAB (packages in cache), 1.3 min for Rayfin (`npm install`). The agent starts only after set up.

Defect found: for Rayfin, the page set the build to finished after a **dry run** (5.9 min). The agent worked until 11.0 min.

## 3. Checklist

### 3.1 Build time (target: Send → runs locally in 5 minutes)

- [x] Record the time of each phase (set up, first agent tool call, schema, first healthy run) in `build.json` and in telemetry. Without this the target cannot be measured.
- [x] sql-apps: when the schema is applied, generate a list screen and a form screen for each table (React + DAB).
- [x] sql-apps: generate the typed API client for each table.
- [ ] Do the same for Rayfin, or decide that Rayfin is out of the target (**Q 15**).
- [x] Put the file list and the content that the agent needs in the instructions. Tell the agent not to read the template.
- [x] Shorten the SQL Apps guide in the instructions to the commands that a build uses.
- [x] Tell the agent: no lint, no unit tests, no browser tests, no documentation search, no separate `npm run build`.
- [x] Make `sqlapps run` do the type check, so one call verifies the app.
- [x] Decrease progress reports: `apply_schema` and `run` already write to the run log. Ask for a report only when a new screen starts.
- [x] Start the agent immediately. Install packages while the agent defines the schema.
- [x] Fix: a dry run must not finish the build.
- [x] Finish the build when the checks pass **and** the agent reports done (or is quiet for 3 minutes). Before, the first healthy run finished it while the agent still worked.
- [x] Template: `App.tsx` has navigation (the agent's screens first, then "Tables"); the agent adds screens to `src/screens/index.tsx` only. The description is a JSON string literal (a prompt with `{` or `<` broke the old template).
- [ ] Measure again: 3 prompts × 2 models × 2 stacks. Write the results in this file.
- [x] Decide what the page tells the user when the selected model is slow (**Q 14**). No warning; the page shows the elapsed time. VS Code does not tell extensions which model the chat uses, so the model name can't be shown.

### 3.2 Home page

- [x] Change the icon on the Build app button (**Q 13**). Sparkle (the home page's New app button).

### 3.3 New app page ([new-app-page.png](new-app-page.png))

- [x] Title "What do you want to build?"; prompt box with the agent picker and Send inside it.
- [x] Options panel with three rows of chips (radio groups):
    - App: `React + Vite · DAB`, `Rayfin · Fabric`.
    - Runs in: `This machine · Folder`, `Dev container · Node.js` (disabled, "Coming soon").
    - Deploy to: `App Service Builder · Recommended`, `Container Apps · Free allowance`. For Rayfin: `Fabric` only.
- [x] Remove the "This machine" deploy target, because each build deploys (**Q 16** for apps that have it).
- [x] "Start from an example": four cards that fill the prompt. Write the three new prompts (equipment reservations, expense approvals, event sign-up).
- [x] Show agents that are not installed as disabled, with the reason.
- [x] Keyboard and screen reader support for the chips and the cards.
- [x] Send builds in the same window.

### 3.4 Build page: set up

- [x] Show one step for each prerequisite: Node.js, Docker (running), .NET SDK, DAB CLI, Azure CLI (Azure targets), Rayfin CLI (Fabric). Each shows its version, or why it failed and a Download link. The checks run together in about 1.6 s (React) and 0.2 s (Fabric): the Azure and Rayfin CLIs are found on PATH, because printing their version takes 3 and 7 s.
- [x] Install what can be installed without admin rights: DAB CLI, Rayfin CLI, packages. For the others, show the cause, a link, and Try again (**Q 3**). Node.js, Docker, and the .NET SDK block set up, with one problem for all that failed. The DAB CLI (`dotnet tool install -g`, the version the deploy uses) and the Rayfin CLI (`npm install -g`) install while the agent starts. The Azure CLI never blocks the build; the Deploy phase checks the host's CLI before the panel signs it in.
- [ ] Not tried: installing the DAB and Rayfin CLIs on a machine without them, and the set up on a machine without Docker or .NET.
- [x] Template in the folder, local SQL container, local migrations, CLI launcher, MCP server.

### 3.5 Build page: account panel (shown while the agent builds)

- [x] Panel with Account, Tenant (only if more than one), and Subscription (Azure) or Workspace (Fabric). Save the selection in `build.json`.
- [x] Accounts come from VS Code. One account → select it. "Add account" signs in a new one.
- [x] One subscription or workspace → select it.
- [x] Mark subscriptions where the user cannot create a resource group. Both deploys on 2026-12-01 failed with `AuthorizationFailed` for this cause. (Checked with the subscription's role permissions; a failed check does not block.)
- [x] Azure: new resource group by default; show its name (**Q 15** in section 4 covers an existing group). A redeploy keeps the app's group.
- [x] Azure: region (**Q 4**). Container Apps only: App Service Builder runs in westus2 in preview.
- [x] Fabric: list only workspaces that can hold the app; "New workspace" option (**Q 5**). "The app's own workspace (new)" is the default; workspaces without capacity show as disabled.
- [x] Azure CLI: if `az account show` is not the selected account and tenant, run `az login --tenant`. Do not change the user's default az profile (**Q 6**). SQL Apps' profile is `~/.sqlapps/azure-cli` (engine, MCP server, and CLI all use it). On Windows, the profile turns the Windows account broker off before `az login`, so the sign-in opens the browser account picker. With the broker on, `az login` signed in the Windows work account without asking.
- [x] Rayfin CLI: if `rayfin login status` is not the selected tenant, run `rayfin login --tenant`. `rayfin login` already signs in in the browser, with the account picker always shown (no broker).
- [x] Show the sign-in state of each CLI, the error, and Try again.
- [x] Remember the last selection for the next app.
- [x] The agent continues to build. Only the Deploy phase waits for the panel (**Q 1**).

### 3.6 Build page: Deploy phase

- [x] Add a fourth phase "Deploy" to the phase bar. Show the deploy steps from the run log.
- [x] Decide who starts the deploy: the extension or the agent (**Q 2**). The extension.
- [x] On failure: show the error and the fix, let the user change the subscription or workspace, and try again.
- [x] At deploy, save in `sqlapp.json`: database server, database name, account, tenant. For Fabric, look up the SQL database item one time. The tree then opens the database with no lookup.
- [x] At deploy, save the schema snapshot (see 3.9).
- [x] At deploy, save the Git tree of the folder (used for "changes not online").
- [x] Done summary: add the online link and "Open online".
- [x] Deploy and Redeploy from the app page open this page in deploy mode, with the panel filled in.
- [x] Agent limits in the instructions: schema, DAB permissions, app logic. No install, no containers, no deploy.
- [x] **Found:** a redeploy ("Update online", "Deploy Changes") made a second, empty deployment in a new resource group and left the old one running. Redeploys now update the app where it is: same group, database (with its data), identity, and Builder app or container apps. First deploys record what an update needs; older ones are looked up in their group.
- [x] Tried with the engine against Azure and Fabric (2026-12-02): first deploys (App Service Builder 275 s, Container Apps 341 s, Fabric 36 s) and redeploys that update in place (same resource group, server, URL, and rows). All test resources were deleted afterwards.
- [ ] Not tried through the deploy panel yet: its sign-ins, the subscription permission check, and the deploy with the panel's settings.

### 3.7 App page: Local card

- [x] Link at the top.
- [x] Start/Stop. Start = SQL container + DAB + app. Stop = DAB + app (the container is shared by all apps).
- [x] Database row. Click → the Apps tree shows the database node, expanded. Needs `getParent` in the tree provider. Tree rows now keep their objects across refreshes, so `reveal` finds them.
- [x] Folder path with an action to open it (**Q 10**). Click opens the folder in a new window; the folder icon shows it in the file explorer.
- [x] Fabric apps have no local SQL database. Decide what the database row shows (**Q 7**). The row shows "Development database in Fabric" as text.
- [ ] Fabric: show the development database in the Apps tree, so the row can link to it.

### 3.8 App page: Cloud card

- [x] Link at the top. The card title is Azure or Fabric, with its icon.
- [ ] Online state: Live, Stopped, Starting, Stopping, Deleting, and "The last deploy did not finish" are shown. Scaled to zero and Failed are not.
- [x] Stop/Start for Container Apps only.
- [x] Redeploy when the cloud is behind ("Deploy changes", next to the state).
- [x] Database row (Azure SQL or SQL database in Fabric). Click → tree node.
- [x] "⋯" menu → Delete deployment, with confirmation. Same dialog as the tree; the next deploy starts with a new resource group and a region to pick.
- [x] Not deployed: one Deploy button in the center. React + DAB → menu with two targets. Fabric → one target. Apps made for "This machine" get the same button (**Q 16**).
- [ ] Source of the online state: Azure status for Container Apps and Builder; an HTTP check for Fabric. Container Apps only so far (cached 30 seconds).

### 3.9 App page: schema cards

- [x] sql-apps: change a table (add, change, drop a column) and drop a table through migrations. Today it can only add tables. Sending an existing entity again changes its table: new columns are added (NOT NULL needs `defaultSql`), listed columns change type or NULL, left-out columns stay; `dropColumns` and `dropEntities` (CLI `--drop`) drop. Drops also remove the defaults, checks, foreign keys, and indexes that would block them. Keys, identity columns, and table renames can't change. A request with no table changes writes no migration. Tried against the local SQL container with rows in the tables.
- [x] Warn before a deploy that drops a table or a column online (data loss). A modal before redeploys from the app page and the tree; it lists what is dropped.
- [x] Read the schema from the local database (also finds changes made with raw SQL). When the SQL container runs (15-second limit); otherwise the schema snapshot. Types are compared in one form (`datetime2` = `datetime2(7)`), so the two sources agree.
- [x] Save the schema snapshot at each deploy. `.sqlapps/deployed-schema.json`; removed when the app is deleted online. Older deploys use the migration numbers.
- [x] Card states: same (no mark), added (green), modified (yellow), deleted (red). Add an icon and a text label: color alone is not accessible. VS Code's Git colors, an icon, and Added / Changed / Deleted; deleted cards are dashed and struck through. A legend names the states shown.
- [x] Show which columns changed on a modified card. Changed columns stay in view when a card has more columns than it shows.
- [x] State before the first deploy (**Q 8**). No marks.
- [x] Rayfin: use the entity files as the local schema. Read from `rayfin/data/*.ts`; `dropEntities` deletes the class and updates `schema.ts`.
- [x] Tried against Azure SQL (App Service Builder and Container Apps) and Fabric (2026-12-02). Azure: with rows in the tables, `Name` nvarchar(100) → nvarchar(200), `Stock` added, `Price` and the `Notes` table dropped; the rows stayed. Fabric: a new field added and a deleted entity's table dropped. The page marks were right before the redeploy, and every table read "same" after it.
- [x] **Found:** `rayfin up` refuses a change that loses data unless it gets `--force`. A redeploy that drops data now needs `allowDataLoss` (CLI `--allow-data-loss`; the extension sets it after the user confirms). Without it the engine stops with step `data-loss` and lists what would be dropped, for Azure and Fabric. Fabric gets `--force` only then.

### 3.10 Apps tree

- [x] Local, Azure or Fabric, and Folder rows; Object Explorer tree and menus below the databases.
- [x] Start/Stop on Local; Deploy, Deploy Changes, Open App, Delete on the cloud row; "N changes not online" mark.
- [x] App root: inline icon and context menu "Open App Page" (click already opens it).
- [x] Order as in the spec: Folder, Local, Cloud. Folder: context menu only ("Open in New Window").
- [x] Local children: App node (state, Open: inline and context) and Database node with a database icon, not the container icon.
- [x] Cloud children: SQL database node (from the saved identity) and App node (state; Stop/Start for Container Apps; Delete).
- [x] Decide which row has Start/Stop and Delete (**Q 9**).
- [x] Update the menu test for the new rows.
- [x] Container Apps Stop/Start: `az rest` to the container apps' stop and start. Tried against Azure (2026-12-02): Stop → "stopped" in 14 s, Start → "running" in 19 s, read from Azure's state.

### 3.11 Not in the spec

- [ ] Cancel a build. Cancel a deploy.
- [x] Detect an agent that stopped (no tool call for N minutes, chat closed) and tell the user. After 5 minutes with no tool call and no file change in the app's source folders, the build page says the agent may wait for an answer or have stopped, with "Show <agent>". A closed chat can't be detected: VS Code has no API for it.
- [x] Reload of the window during a build: open the build page again and continue. The window remembers the builds it follows (window state); after a reload it opens their build pages, which continue from the run logs and the build record. Builds older than 6 hours are not opened.
- [ ] Changes after the first build: where the user asks for the next screen (**Q 11**).
- [x] Delete an app completely: folder, local database, online resources (**Q 12**). "Delete App..." on the app row and in the app page's "⋯" menu: one confirmation lists what goes, then the app page shows each part's progress (online, local run, local database, folder to the Recycle Bin) with an overall bar. A part that fails does not stop the others; before the folder goes, the online record (sqlapp.json, rayfin/.env) is copied to ~/.sqlapps/leftovers so Try again can still delete the app online. Try again and Dismiss on the page; parts left are remembered across reloads and announced at start. Fabric apps that only ran locally also get their development backend deleted. Refused while the folder is open in the same window. Tried in VS Code: a refused online part, then the database and folder deleted, Try again, Dismiss.
- [x] Cost notice before the first Azure deploy. Clear message for the limit of 10 free databases in a subscription. The deploy panel says what each host costs. The free-database limit and `AuthorizationFailed` errors get their own message and fix. The exact Azure error text for the limit is a guess (matched loosely); check it when a subscription hits the limit.
- [x] Apps made before these changes: no saved database identity, no deploy snapshot, "This machine" target. The database is looked up (Azure CLI user, Fabric item list); the online schema comes from the migration numbers; "This machine" apps get the Deploy button.
- [ ] Unit tests for each item; one end-to-end check in a spec that already launches VS Code.

### 3.12 One page per app (UX change, 2026-12-03)

The user simplified the UX from a newer mock (screenshots; not the repo's [mocks.html](mocks.html)). This replaces parts of 3.2, 3.4 to 3.8, and the Delete App flow in 3.11.

- [x] No Apps home page. "+" in the Apps view, the palette, and the empty view's link open the New app page. "Open Apps Home" is gone.
- [x] New app page: no Back link; the logo above the title; the send button reads "Build app".
- [x] Build app turns the same editor tab into the app's page: the tab is renamed to the app name. (`WebviewPanelController.releasePanel()` and the `panel` option hand the tab over.)
- [x] One app page for the build and the app. No separate build page, no phase bar, no "What was built" card.
    - Header: icon, name, stack · folder (shows it in the file explorer), Terminal (the agent's terminal or a new one in the folder; Chat for Copilot while it builds), Open in VS Code, ⋯ (Delete App...).
    - This machine card: while building, Set up / Build / Check with a timer each and what runs now; problems with Try again under the step. Then the local address, Open app and Stop (or Start). Footer: Local SQL with its state (Fabric: SQL database in Fabric).
    - Between the cards: Deploys after build / Deploying / Up to date / Not up to date.
    - Online card: Not set up with "Sign in to Azure/Fabric" (one button: the VS Code account if none, then the CLI); Waiting with Account and Subscription or Workspace and Change; Deploying with the step and a timer; Live with the address, Open online, and Stop/Start for Container Apps. Footer: Azure SQL, free / SQL database in Fabric, with its state.
    - Change opens the deploy settings in a popup (the pickers of the old panel).
    - Schema cards: "new" while building; "new", "changed", "removed" against the app online.
    - Activity (collapsed): the agent's steps, then the rules and the checks. "Ready in N minutes · N files · Review changes".
- [x] Changed state: "N changes not online" panel with Update online. Database: new table, new column, now required/optional/type, removed (marked "Deletes data"). App: the files changed since the deploy (new screen, API for new tables, removed). The panel stays while the update runs.
- [x] Delete App is a popup on the app page: Online / On this machine (checked), Project folder (not checked; disabled while open in this window). Choosing the folder chooses the others. Type the app name when data is deleted. "Delete N items". The popup then shows the progress; Try again, Dismiss, Close. The tab closes when the folder went. The tree's Delete on the online row opens it with only Online checked.
- [ ] Tree statuses from the mock (Building, Live, Changes with a colored dot): not done. A tree row's description can't be colored.
- [x] App page polish from the user's run: footer dots line up with their text, long subscription names end in an ellipsis, Change is a real button (not a link that wraps), wider page (1180 px).

### 3.13 New app page and layouts (2026-12-03)

- [x] New app page from the mock: Try chips under the prompt; "Put it on" Azure (App Service Builder or Container Apps) or Fabric (Rayfin app); Advanced (closed) with Build, Deploy, Layout, Accent, and Folder (named from the description; Change picks where it goes; an app outside the apps folder is added to the list). The "Runs in" row is gone.
- [x] Layouts, better than the mock's four: Agent picks, Workspace (list and detail, with related rows), Dashboard (tiles, breakdown, activity per week, needs attention), Board (columns by status, drag to move), Calendar (month by due or start date), Data grid (sort, search, pages, edit in a drawer). Thumbnails follow the accent.
- [x] One layout kit for both stacks (`packages/sql-apps/templates/shared/ui`: `kit/` and the shared `generated/components.tsx`), copied into `app/src` (React + Vite) or `src` (Rayfin) at create. `theme.ts` holds `{ layout, accent }`; every table page can switch List, Grid, Board, Calendar. Light and dark follow the system.
- [x] Rayfin apps get the generated layer React apps have (`src/generated`: runtime over the Rayfin client, schema, api, screens), regenerated after each schema change.
- [x] The agent is told about the kit and `theme.ts`; with Agent picks it picks the layout and sets it.
- [x] Checked: a React app and a Rayfin app created with the CLI type-check (`strict`, `tsc -b`) and build; the React app ran locally with seed data and every layout was captured in dark and light.
- [ ] Not tried: a full agent build with each layout, and a Rayfin app running against Fabric with the kit.
- [ ] The Status column on forms is free text; a drop-down of the known values would be better.
- [ ] **Found in the walkthrough (2026-12-03):** `apply-schema --dry-run` writes the migration and the saved schema (not a dry run).
- [ ] **Found in the walkthrough:** Claude Code started by the build stops at its folder-trust question ("No, exit" preselected); start it with `--permission-mode acceptEdits --allowedTools "Bash(node .sqlapps/sqlapps.cjs:*)"` or similar so it needs no answers.
- [ ] **Found in the walkthrough:** a Rayfin run fails while another app holds port 5173; the build page could name the app on the port and offer to stop it.
- [ ] **Found in the walkthrough:** the schema tool has no cross-column check and no filtered unique index (the agent wrote a migration by hand).
- [ ] **Found in the walkthrough:** the agent picker forgets the last agent; the Fabric deploy panel preselects the last Azure account. Remember them per stack or target.
- [ ] **Found in the walkthrough:** generated tables scroll sideways at normal window widths (Out now hid Due and Check in).
- [x] **Found deleting the walkthrough apps:** starting an app from VS Code left its `.sqlapps/logs` files open in the extension host (the spawn's log handles were never closed), so the folder could not be deleted until VS Code closed. The local run now closes them after the spawn.
- [x] **Found deleting the walkthrough apps:** moving a folder in use to the Recycle Bin opens a Windows "Folder Access Denied" dialog that can sit behind VS Code, so Delete App waited. Delete App now closes terminals opened in the app folder and checks the folder with a rename first; if it is in use, that part fails at once with a clear message. Tried on real Azure and Fabric apps: the online parts, local run, and local database went even when the folder failed; Try again finished it after a restart (with the start-up reminder).
- [ ] Localization, keyboard, screen reader, light, dark and high contrast themes.
- [x] **Found while testing:** the app page said "Running" for every React app while any one ran: apps share port 5173, and the status counted any server on the port. The status now also needs the app's own process (as the Apps tree does).

## 4. Open questions

Each question has a proposed answer. Reply with the number and "ok" or a different answer.

1. **Spec line "if the user doesn't select the agent keeps waiting until its done".** Proposed: the agent does not wait. It builds and checks the app. The Deploy phase waits and shows "Select an account to deploy".
2. **Who starts the deploy?** Proposed: the extension, after the checks pass. The agent gets a failure only when the cause is in the app code.
3. **Prerequisites.** Proposed: install DAB CLI and Rayfin CLI automatically. Docker, Node.js, .NET SDK and Azure CLI: show a link and Try again (they need admin rights or a restart).
4. **Azure region.** Proposed: default `westus2`, with a picker in the panel under "More options".
5. **Fabric workspace.** Proposed: list workspaces on a capacity, plus "New workspace" (Rayfin creates it). Hide "My workspace", because apps there cannot be shared.
6. **`az login` changes the az account for all terminals of the user.** Proposed: SQL Apps uses its own az profile folder (`AZURE_CONFIG_DIR`), and passes `--subscription` to each command. The user's az stays as it is.
7. **Fabric apps, Local card and Local tree row.** A local run uses a Fabric development backend, which has its own SQL database. Proposed: show that database, with the label "Development database in Fabric".
8. **Schema colors before the first deploy.** Proposed: no marks (there is no cloud to compare with).
9. **Tree commands.** Proposed: Start/Stop on the Local → App node and on the Local row; Delete on the cloud row and on the Cloud → App node; Deploy only on the cloud row.
10. **Folder action on the Local card.** Proposed: click opens the folder in a new window; a second icon shows it in the file explorer.
11. **Changes after the first build.** The spec has no entry point. Proposed: a prompt box on the app page ("What do you want to change?") that starts the agent in the same chat with the app's context.
12. **Delete an app completely.** Proposed: context menu "Delete App…" on the app root: deletes online resources (if any), drops the local database, and moves the folder to the recycle bin, after one confirmation that lists all three.
13. **Icon for the Build app button.** Proposed: the sparkle icon (same as the agent picker).
14. **Slow models.** The model is the user's Copilot selection. Proposed: no warning. Show the elapsed time and the model name on the build page.
15. **Existing resource group, and generated screens for Rayfin.** Proposed: new resource group only in this round (Delete depends on the `rg-sqlapps-` name). Generated screens for both stacks.
16. **Apps with the "This machine" target.** Proposed: they keep working. Their cloud card shows Deploy.
