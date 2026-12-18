# Automated MSSQL bug reproduction

The [intake workflow](../.github/workflows/repro-intake.yml) assigns open issues with the `Bug`
label or issue type to Copilot cloud agent when opened or given the `Bug` label. The daily
backlog run starts up to three attempts against the current default branch. It selects unlabeled
repro candidates and retries verdicts at least 30 days old, measured from the verdict label
event, not from the issue's last edit. Set the repository Actions variables `REPRO_BATCH_SIZE`
(1–10) and `REPRO_STALE_DAYS` (1–3650) to override these scheduled defaults.

`repro:skip`, `repro:fixed`, `Fixed`, `Security`, and `Area - Security` exclude issues.
Intake also skips issues with a merged PR explicitly linked as a fix, an open linked Copilot PR,
or a pending `repro:requested` label. A merged PR that merely mentions an issue is not a fix.
Close the prior repro PR before retrying. GitHub does not expose a
separate trigger for changing an issue's type; a type-only change on an existing issue is
picked up by the backlog or an on-demand run.

[Agent instructions](../.github/copilot-instructions.md) define the draft PR report. A
`reproduced` PR should contain a smoke test that fails on the bug, not an intentionally
broken test. `not-reproduced` means the intended assertion passed in the reported scenario;
`blocked` means the scenario could not be exercised. Neither warrants a fabricated failing
test. The reporting job only processes a linked Copilot draft with a pending request and a
completed report marker. Because Copilot PRs assigned through a PAT are authored by the token
owner, the job identifies them by the `copilot_work_started` timeline event that only the
Copilot app can record. It uses the Actions token to apply the verdict to the issue and PR,
post an issue comment, and remove `repro:requested`.

The reporting job runs when Copilot comments on a PR and on an hourly sweep of open `copilot/*`
drafts. It reads the report from the PR body or, failing that, from the latest Copilot-authored
PR comment, because Copilot sessions started from a PR comment cannot rewrite the body. It
deliberately doesn't use `pull_request_target`, which GitHub's default Actions policy blocks in
public repositories. GitHub holds runs triggered by Copilot's own comments as **Action
required** until a maintainer approves them; the hourly sweep still publishes verdicts without
approval. The workflow never checks out or runs PR code, so approving the run is optional, not
a security requirement.

The repository's regular PR checks, such as **Verify text normalization**, are held the same
way on Copilot's `copilot/*` branches: GitHub doesn't run workflows triggered by Copilot until
someone with write access selects **Approve and run workflows**. Verdict publishing doesn't
depend on those checks, so you can ignore them on repro drafts. To stop the prompts, disable
**Require approval for workflow runs** under **Settings → Copilot → Cloud agent → Policies**.
That lets unreviewed Copilot code run in workflows that can access secrets, so keep it enabled
upstream.

Repro runs set `E2E_REPRO_SCREENSHOT_DIR`. The shared smoke-test lifecycle then saves
numbered screenshots of every test attempt, including passing attempts and retries. It saves
one after VS Code launches and the spec's setup finishes (or the screen where setup failed),
one after each `reproStep(...)`, and one at the end. When a step fails, its screenshot shows
the screen at that moment. When the agent hits a prerequisite it can't provide, it scripts the
steps up to that point and calls `reproBlocked(page, reason)`. That captures the screen and
marks the test fixme, so a person can pick up from the last screenshot. Set
`ENABLE_ELECTRON_VIDEO_RECORDING=true` too to keep a silent WebM for each attempt, regardless
of outcome. The recorder uses the same Electron screencast approach as the demo recording kit
but runs inside the existing smoke test, without a second UI run, narration, or extra encoders.
Per-test videos include per-test setup after launch; shared setup before the first test is
covered by screenshots instead.

Copilot commits reviewed screenshots and clips to `repro-evidence/issue-<N>/run-<K>/` on its
branch, incrementing `K` for each evidence run. It excludes sensitive media and clips larger
than 10 MiB, and explains missing evidence in the report. The report job reads the folders
as data through the contents API at the PR head. One PR gallery links the clips next to the
numbered screenshots for the same attempt, newest run first and pinned to the commit.
Attempts that failed, timed out or stopped are expanded. A fix built on a `reproduced` PR must
drop the evidence commits before merging.

## Helping a blocked repro

Each screenshot in the gallery has an ID such as `run 1 · <attempt> · step 03`. A maintainer
can reply on the PR with `@copilot`, that ID and what to try, for example
`@copilot at run 1 · <attempt> · step 03, set Encrypt to Optional in the connection dialog`.
Copilot only acts on `@copilot` comments from people with write access. It reruns the steps
with the hint in a new `run-<K>` folder and replies with what it tried, the resulting
screenshots, any available video and a complete report with `Suggestion tried:` filled in.
The report job publishes that reply on the next hourly sweep (or right away when you approve
the `issue_comment` run, or by dispatch with `report_pr`). If the verdict changed, it moves the `repro:*` labels on the
issue and PR, and posts an "Updated repro verdict" comment on the issue. It posts once per
report, so republishing the same reply is a no-op.

## One-time setup

1. Enable GitHub Copilot cloud agent for this repository. The
   [setup workflow](../.github/workflows/copilot-setup-steps.yml) must be on the default branch
   for Copilot to pick it up. Sessions assigned through the API then run on GitHub Actions; when
   starting a session by hand, choose **Actions** as its environment, not the cloud sandbox,
   which does not run the setup workflow.
2. Create the repository **Actions** secret `REPRO_COPILOT_TOKEN`, not an Agents secret. Use
   a fine-grained PAT restricted to `microsoft/vscode-mssql` from an account eligible to assign
   Copilot. Per [GitHub's assignment documentation](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api#using-the-issues-api),
   grant **Metadata: read** and **Actions, Contents, Issues, Pull requests: read and write**.
   Get organization approval if required, and rotate before expiry. `GITHUB_TOKEN` is an
   installation token, not the user token that Copilot assignment requires.
3. Create `repro:requested`, `repro:skip`, `repro:fixed`, `repro:reproduced`,
   `repro:not-reproduced`, and `repro:blocked` in the repository.
4. Keep Copilot's firewall enabled and allow the setup and smoke-test dependencies below.
   Run **Copilot Setup Steps** in Actions to validate the build and a SQL-backed Electron test.
   Then inspect a real Copilot session's setup log to verify connectivity under the agent
   firewall and run `docker ps --filter name=^/sql$` in the session. A standalone setup workflow
   does not verify that Docker processes survive into the session. If the container is absent,
   the agent must run `bash scripts/start-repro-sql.sh` before running smoke tests.
5. Set repository Actions variable `REPRO_ENABLED=true` to turn on intake and reporting.
   Unset it to pause both jobs without disabling Copilot itself.

### Firewall allowlist

In addition to Copilot's built-in hosts, check these against the setup and session logs:

| Purpose                                        | Hosts                                                                                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL Server image                               | `mcr.microsoft.com`, `*.data.mcr.microsoft.com`                                                                                                                                             |
| VS Code test build                             | `update.code.visualstudio.com`, `vscode.download.prss.microsoft.com`                                                                                                                        |
| .NET runtime extension                         | `marketplace.visualstudio.com`, `*.gallery.vsassets.io`, `*.gallerycdn.vsassets.io`                                                                                                         |
| SQL Tools Service release, Node setup fallback | `github.com`, `release-assets.githubusercontent.com`, `nodejs.org`                                                                                                                          |
| Playwright ffmpeg                              | `cdn.playwright.dev`, `playwright.download.prss.microsoft.com`                                                                                                                              |
| npm (including lockfile redirects)             | `registry.npmjs.org`, `ms-feed-2.pkgs.visualstudio.com`, `ms-feed-12.pkgs.visualstudio.com`, `ms-feed-17.pkgs.visualstudio.com`, `ms-feed-25.pkgs.visualstudio.com`, `*.vsblob.vsassets.io` |
| Ubuntu system packages                         | `azure.archive.ubuntu.com`, `packages.microsoft.com`, and other mirrors configured on the runner                                                                                            |

Use the actual redirect host if a firewall rule does not support a wildcard. Keep the
repository lockfiles unchanged; setup uses the existing feeds. The setup workflow rebuilds
`cpu-features` in MSSQL before bundling so `ssh2` can resolve its native binding.

## Run a pilot or recover a request

In **Actions → Bug reproduction → Run workflow**, select `main` and fill in `issue_number`.
The CLI equivalent is:

```bash
gh workflow run repro-intake.yml --ref main -f issue_number=23171
```

For the clipboard pilot (#23171), compare default-grid and Query Studio shortcut and
context-menu copy with `mssql.copyIncludeHeaders` unset/false and true. Check the exact
clipboard text: `value` vs. `COLUMN_NAME\nvalue`. If the reported symptom does not occur,
record `not-reproduced`, note that the reporter used 1.47.0 and it may have been fixed later
or been specific to `betaResultsGrid`, and ask whether `mssql.copyIncludeHeaders` is enabled.
Repeat with an open Entra MFA bug such as #22750 to verify the `blocked` path without supplying
any Entra credentials.

Look in the workflow logs for assignment and follow the linked draft PR to its Copilot
session. Verify the PR body's evidence and the issue's label and comment. To publish without
waiting for the hourly sweep, rerun **Bug reproduction** with `report_pr` set to the draft PR
number instead of `issue_number`. If Copilot fails before
reporting, first confirm the session has ended. Close its draft if present, remove Copilot's
assignment and `repro:requested`, and dispatch the issue again. Draft repro PRs are not
closed automatically; leave the verdict label and comment on the issue when closing one.
