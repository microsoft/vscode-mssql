# Work with a SQL app from the browser

The SQL app preview recognizes a Team task board project from the Azure SQL Developer Hub browser workspace. Open the root of a reviewed checkout or an extracted ZIP in VS Code. Use **MS SQL** in the Command Palette and select **Open SQL App Project Page**. The preview setting is `mssql.sqlApp.enabled`. A task board imported this way has a dedicated project page.

## What travels with the project

- **Download project** takes the browser draft, including local source changes. The SQL schema, generated code, sample fixtures, npm lockfiles and verification workflow are ordinary files. Edits to sample rows live only in the browser preview.
- **Project** → **Continue in VS Code** → **Download saved revision** takes the last saved source, including any accepted `BRIEF.md` and agent request records. Newer edits stay in the browser. When offered, include a deployment receipt only if you want the release and workflow IDs on this device.
- Cloning the private repository gives you Git history and the current branch. Compare its actual commit with the revision you reviewed. In a Codespace, check the branch, permissions, machine size, cost and port visibility before starting any tasks.

The extension checks `.azuresql/project.json` and `model/app.json` as bounded data. It ignores commands, connection settings and deployment fields in the older quickstart record for these projects. Local `.azuresql/receipt.json` is optional. Keep it out of Git. The project page reports a simulation or an unverified prior release. A Git comparison uses an already active Git extension in a trusted workspace. A ZIP with no Git history has no checkout comparison. Check the workflow and live environment separately.

## Keep decimal amounts exact

The browser supports a fixed `decimal(18,2)` field. The generated model uses a string for this amount. For example, keep `"9007199254740993.01"` in the API payload to preserve every digit. A SQL `NULL` represents an empty value. The VS Code importer accepts the managed `decimal` field kind and rejects custom SQL declarations or extra precision and scale properties.

## Open the app from a previous release

The browser keeps a saved project and a deployment receipt separately. A restore can select an earlier app while the private repository still contains the newer files. When those commits differ, open **Project** → **Compare with recorded app** in the browser, connect the same GitHub account and choose **Read recorded commit**. Read the differences before using **Download recorded app**. Opt in to include its receipt for a local comparison.

Keep the two ZIPs in separate, empty folders. The app commit identifies the source to compare. The deployment run can have a different commit after a restore. The receipt alone cannot establish what is currently running or which columns the database has. Before applying any SQL, check the current schema, migration history and reviewed branch. To try an older UI locally, use a disposable database.

## Check the original starter

On the Team task board template page, choose **Browser** and **Starter ZIP and checksum**. Download the original starter and compare the ZIP checksum on that page. Extract to a new empty folder, including dotfiles. Open the SQL app project page in Restricted Mode before installing packages.

If this is a browser project without a receipt, choose **Compare with bundled starter**. The extension checks files on disk against the original starter included with your version of MS SQL. A match means that the supported files matched those bytes at the last check. A locally edited draft, changed line endings or a newer starter can all produce differences. Inspect changes before trusting or running code.

The result shows counts of changed, missing and added files. Supported additions are counted without reading their contents. A link, a dependency folder, an unexpected path or a size limit can prevent comparison. Use a separate fresh extraction if you already installed dependencies. The check runs locally, never starts project tasks and never grants trust. It sends no file names, hashes, counts or source in the comparison telemetry. It cannot verify a deployment. If the folder includes an unreadable receipt, check the receipt separately.

## Compare a saved ZIP

If you included a receipt, first extract the ZIP to an empty folder. Select **Compare extracted files** before installing packages or adding editor settings. This works in Restricted Mode. It reads saved files on demand without running project code. An ordinary draft ZIP without a receipt has no recorded release to compare.

The extension hashes the names, byte lengths and contents of recognized source files using the browser's SHA-256 format. It excludes the local receipt and assumes normal ZIP file modes. It stops for links, other file types, unknown paths, Git metadata, dependency folders, or oversized trees. The limits are 200 source files, 512 KiB per file and 5 MiB in total.

A match describes the last check on disk. Unsaved editor changes are outside this comparison. Save changes and compare again to check a different revision. A mismatch can mean missing files, changed line endings or the wrong receipt. Anyone able to change both files and receipt can produce a match. Verify the commit and digest in a trusted release record before relying on them. The optional comparison event carries only a fixed step and result.

### Compare an agent brief

If the saved project has agent work, **Compare extracted files** also checks whether `BRIEF.md` matches one local request in `.azuresql/requests/`. It checks the request ID in the heading and file name, the repository number in the local receipt, the release and the SHA-256 digest of the brief. A match identifies whether the request allowed a new field or only UI changes. Select **Read agent brief** to inspect its instructions as text. That action opens the fixed local file. It cannot send a prompt or run a task.

The file comparison and brief result are separate. Even with a matching ZIP digest, a missing, malformed, ambiguous or unrelated record can prevent a match. Request records are limited to 32 KiB each. Check the approved revision and provider history in GitHub. Local files alone cannot establish who acted, what ran or whether the proposed scope was respected. Neither the brief nor its identifiers are included in the comparison event.

## Run after review

Review scripts, dependencies, dev container features, tasks and source. In Restricted Mode the board is read-only. In a trusted workspace each command still needs an explicit confirmation. The task terminal runs with the permissions of the user in that workspace.

1. Use Node 24. Run **Install project packages**, then **Install UI packages**.
2. **Start local preview** uses Vite and sample data. Open the address in the task terminal. Reload resets local rows. Stop the task before starting another.
3. **Run local checks** checks types and tests. **Test SQL and Data API builder** uses .NET 10 and an x86-64 Linux Docker engine. Set `BOARD_CONTAINER_ENGINE=podman` in the task environment to use Podman. Review the SQL Server license before accepting.
4. Newer projects also offer **Start with disposable SQL**. Accept the terms separately in the terminal. Open the URL it prints, keep port 5174 private and approve only your own browser's code from that terminal. Do not forward the database or DAB ports. The sign-in is simulated. Use synthetic data. Save a task, reload it and run the check at `/verify/`. Type `stop` in the terminal before closing the window. If interrupted, use the cleanup instructions printed by the command.

The extension does not deploy an imported board. Commit reviewed changes and compare with GitHub in the browser workspace for the next verification and release. Unsupported changes stay available in the repository. Opening a new browser workspace from the extension sends a template ID and a variant only. That action requires `mssql.sqlApp.workspaceOrigin` in application settings, with a trusted HTTPS origin or a loopback development origin. It does not upload a folder or credentials.

## SQL app telemetry

The SQL app uses the extension’s telemetry reporter. Browser sharing settings apply to the browser session only. A development build without a telemetry destination leaves the extension reporter inactive. The extension tests substitute a local recorder.

- `SqlAppOpened` with source `browser` records the request to open a workspace. It cannot establish that the browser loaded, saved a project or deployed.
- `SqlAppBuildStep` with `boardImport` distinguishes a recognized board from an unsupported format. `boardComparison` records whether the extracted files matched, differed or were unavailable for comparison. These outcomes do not establish file safety.
- `boardTask` records the operation, outcome and, when available, elapsed whole seconds. Keep local task results separate from hosted checks.

The event filter in `src/sqlApp/sqlAppTelemetry.ts` selects known fields for each action. IDs must match the bundled catalog or a fixed list of operations. A refreshed catalog can have IDs that are absent from telemetry until the extension ships them. Numbers must be integers within the configured range. These events omit repository and branch names, commit IDs, receipts, folder paths, prompt text, business names, connection details and task output. Reporter errors omit the provider message. Review terminal output before sharing it.

## Cross-repository test

Run the Developer Hub hosted tests with the matching preview branch and select the Playwright test containing `desktop handoff`. The test prints `SQLAPP_BOARD_FIXTURE` for the Chromium export after checking the ZIP against a simulated receipt. Set that variable to the printed absolute directory and run from this repository's root.

```sh
npm run build -- --target mssql
npm test -- --target mssql --grep SQL.app.browser.project --coverage-reporter text-summary
```

Run the Hub's **Browser release to SQL** check from `hosted/docs/validation.md` for the four optional paths below. Set any of them before running the same extension command. The five fixtures use synthetic approvals and work together or separately.

| Variable                   | What the extension checks                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `SQLAPP_AGENT_FIXTURE`     | The Equipment loans name edit, the added field and its reviewed request.                             |
| `SQLAPP_MIGRATION_FIXTURE` | The Northwind Launch update with text, date and decimal columns and its matching deployment receipt. |
| `SQLAPP_UPDATE_FIXTURE`    | The Due soon UI update and the matching request without an added column.                             |
| `SQLAPP_RESTORED_FIXTURE`  | The restored Cedar workshop release with its own matching receipt and no later agent request.        |

Each optional test loads the personalized folder, checks the custom field count, recomputes the digest against the simulated receipt, and confirms that Restricted Mode cannot start either development or verification. It never runs exported scripts. Without those environment variables the regular tests use local fixtures only.

## Exercise the project page in Restricted Mode

After building the extension, run the focused smoke test from `extensions/mssql`. It uses a separate VS Code profile with [Workspace Trust](https://code.visualstudio.com/docs/editing/workspaces/workspace-trust) enabled. The test opens its own copy of a project, creates a synthetic local receipt and compares both changed and restored files. Project tasks must stay disabled. The test does not run the project or connect to SQL or Azure.

```sh
npx playwright test --project=e2e test/e2e/sqlAppBoard.spec.ts
```

To test an installed package, set `BUILT_VSIX_PATH` to the absolute path of a trusted MSSQL VSIX before running the same command. The test installs it in a temporary extensions directory and opens a separate user profile. It leaves the normal VS Code profile alone. With this variable unset, the test uses the development build from this checkout.

By default this checks a small synthetic board with missing starter files. For an exact match, set `SQLAPP_STARTER_FIXTURE` to the root of a newly extracted, checksum-verified **Starter ZIP** from the corresponding Hub revision. Keep the original folder separate from Playwright's output directory. The test checks each expected hash before copying that file and only modifies the disposable copy.
