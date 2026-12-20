## Code Formatting

### Steps to Update Rules

1. Update config files
2. Mass-apply config changes using the CLI method (see table below for usage)
3. Commit changes and send for PR
4. After that PR is merged, add its commit hash to `.git-blame-ignore-revs` so that `git blame` ignores mass-formatting commits and instead focuses on "real" changes

### Config Locations

Code formatting is done with [oxfmt](https://oxc.rs/docs/guide/usage/formatter.html), which produces Prettier-compatible output. All tools read the same config file.

| File                    | Function                                           | How to Use                                                                           |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `.oxfmtrc.json`         | format options and ignored files for every tool    | `npm run format` (write) or `npm run format:check` from the repository root          |
| `.vscode/settings.json` | selects the oxc extension as the default formatter | Install the oxc extension (`oxc.oxc-vscode`), then run the "Format Document" command |
| `scripts/precommit.mjs` | lints and formats the staged files                 | Automatically run when creating a commit                                             |
