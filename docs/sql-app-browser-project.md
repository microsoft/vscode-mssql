# Work with a SQL app from the browser

The SQL app preview recognizes a Team task board project from the Azure SQL Developer Hub browser workspace. Open the root of a reviewed checkout or an extracted ZIP in VS Code. Use **MS SQL** in the Command Palette and select **Open SQL App Project Page**. The preview setting is `mssql.sqlApp.enabled`. A task board imported this way has a dedicated project page.

## What travels with the project

- **Download project** takes the browser draft, including local source changes. The SQL schema, generated code, sample fixtures, npm lockfiles and verification workflow are ordinary files. Edits to sample rows live only in the browser preview.
- **Project** → **Continue in VS Code** → **Download saved revision** takes the last saved source, including any accepted `BRIEF.md` and agent request records. Newer edits stay in the browser. When offered, include a deployment receipt only if you want the release and workflow IDs on this device.
- Cloning the private repository gives you Git history and the current branch. Compare its actual commit with the revision you reviewed. In a Codespace, check the branch, permissions, machine size, cost and port visibility before starting any tasks.

The extension checks `.azuresql/project.json` and `model/app.json` as bounded data. It ignores commands, connection settings and deployment fields in the older quickstart record for these projects. Local `.azuresql/receipt.json` is optional. Keep it out of Git. The project page reports a simulation or an unverified prior release. A Git comparison uses an already active Git extension in a trusted workspace. A ZIP with no Git history has no checkout comparison. Check the workflow and live environment separately.

## Run after review

Review scripts, dependencies, dev container features, tasks and source. In Restricted Mode the board is read-only. In a trusted workspace each command still needs an explicit confirmation. The task terminal runs with the permissions of the user in that workspace.

1. Use Node 24. Run **Install project packages**, then **Install UI packages**.
2. **Start local preview** uses Vite and sample data. Open the address in the task terminal. Reload resets local rows. Stop the task before starting another.
3. **Run local checks** checks types and tests. **Test SQL and Data API builder** uses .NET 10 and an x86-64 Linux Docker engine. Set `BOARD_CONTAINER_ENGINE=podman` in the task environment to use Podman. Review the SQL Server license before accepting.
4. Newer projects also offer **Start with disposable SQL**. Accept the terms separately in the terminal. Open the URL it prints, keep port 5174 private and approve only your own browser's code from that terminal. Do not forward the database or DAB ports. The sign-in is simulated. Use synthetic data. Save a task, reload it and run the check at `/verify/`. Type `stop` in the terminal before closing the window. If interrupted, use the cleanup instructions printed by the command.

The extension does not deploy an imported board. Commit reviewed changes and compare with GitHub in the browser workspace for the next verification and release. Unsupported changes stay available in the repository. Opening a new browser workspace from the extension sends a template ID and a variant only. That action requires `mssql.sqlApp.workspaceOrigin` in application settings, with a trusted HTTPS origin or a loopback development origin. It does not upload a folder or credentials.

## Cross-repository test

Run the Developer Hub hosted tests with the matching preview branch and select the Playwright test containing `desktop handoff`. The test prints `SQLAPP_BOARD_FIXTURE` for the Chromium export after checking the ZIP against a simulated receipt. Set that variable to the printed absolute directory and run from this repository's root.

```sh
npm run build -- --target mssql
npm test -- --target mssql --grep SQL.app.browser.project --coverage-reporter text-summary
```

The optional test loads the personalized folder, checks the custom field count and simulated receipt, and confirms that Restricted Mode cannot start either development or verification. It never runs exported scripts. Without that environment variable the regular tests use local fixtures only.
