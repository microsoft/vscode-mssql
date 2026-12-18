/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from "node:assert/strict";
import test from "node:test";
import { intake, publishVerdict } from "./bug-repro.mjs";

const bot = { login: "Copilot", id: 198982749 };
const issue = (number, ...names) => ({
    number,
    state: "open",
    type: { name: "Bug" },
    labels: names.map((name) => ({ name })),
    assignees: [],
});
const linked = (state, willCloseTarget = state === "MERGED") => ({
    willCloseTarget,
    source: {
        __typename: "PullRequest",
        id: "PR_42",
        state,
        // PRs from a PAT assignment are authored by the token owner.
        author: { login: "maintainer" },
        assignees: { nodes: [{ login: "Copilot" }] },
    },
});
const verdictEvent = (createdAt) => ({ label: { name: "repro:blocked" }, createdAt });
const settings = {
    backlog: true,
    staleBefore: Date.parse("2026-12-01"),
    limit: 1,
    repo: "microsoft/vscode-mssql",
    branch: "main",
};

test("backlog skips pending, opted-out, linked and recently checked bugs before applying the limit", async () => {
    const calls = [];
    await intake(
        {
            async *pages() {
                yield issue(1, "repro:requested");
                yield issue(2, "repro:skip");
                yield issue(3);
                yield issue(4);
                yield issue(5, "repro:blocked");
                yield issue(6, "repro:blocked");
                yield issue(7);
            },
            async *timeline(number) {
                if (number === 3) yield [linked("OPEN")];
                if (number === 4) yield [linked("MERGED")];
                if (number === 5) yield [verdictEvent("2026-12-02")];
                if (number === 6) yield [verdictEvent("2026-11-30"), linked("MERGED", false)];
            },
            async rest(path, method, data) {
                calls.push({ path, method, data });
                return { assignees: [bot] };
            },
        },
        settings,
    );
    assert.deepEqual(
        calls.map(({ path, method }) => [method, path]),
        [
            ["POST", "/issues/6/labels"],
            ["POST", "/issues/6/assignees"],
        ],
    );
    assert.equal(calls[1].data.agent_assignment.base_branch, "main");
    assert.deepEqual(calls[1].data.assignees, ["copilot-swe-agent[bot]"]);
});

test("an assignment GitHub did not accept clears the pending label and fails the run", async () => {
    const calls = [];
    await assert.rejects(
        intake(
            {
                async *timeline() {},
                async rest(path, method) {
                    if (method) calls.push([method, path]);
                    return issue(8);
                },
            },
            { ...settings, issue: 8, backlog: false },
        ),
        /GitHub did not add Copilot/,
    );
    assert.deepEqual(calls.at(-1), ["DELETE", "/issues/8/labels/repro:requested"]);
});

test("a linked Copilot report updates both labels and comments before clearing the request", async () => {
    const calls = [];
    const repo = { full_name: "microsoft/vscode-mssql" };
    const pr = {
        user: { login: "maintainer", id: 1 },
        node_id: "PR_42",
        draft: true,
        state: "open",
        head: { repo },
        base: { repo },
        html_url: "https://github.com/microsoft/vscode-mssql/pull/42",
        body:
            "- **Evidence:** The test requires Entra MFA.\n- **Reporter question:** Can you confirm the authentication mode?\n" +
            "<!-- mssql-repro issue=#11 verdict=blocked -->",
    };
    let session = [
        { event: "copilot_work_started", performed_via_github_app: { slug: "copilot-swe-agent" } },
    ];
    const api = {
        async *pages(path) {
            if (path.startsWith("/issues/42/timeline")) yield* session;
        },
        async *timeline() {
            yield [linked("OPEN")];
        },
        async rest(path, method, data) {
            if (method) calls.push([method, path, data]);
            return path === "/pulls/42" ? pr : issue(11, "repro:requested", "repro:not-reproduced");
        },
    };

    await publishVerdict(api, 42);
    assert.deepEqual(calls.slice(0, 3), [
        ["DELETE", "/issues/11/labels/repro:not-reproduced", undefined],
        ["POST", "/issues/11/labels", { labels: ["repro:blocked"] }],
        ["POST", "/issues/42/labels", { labels: ["repro:blocked"] }],
    ]);
    assert.match(calls[3][2].body, /Entra MFA[\s\S]*confirm the authentication mode/);
    assert.deepEqual(calls.at(-1), ["DELETE", "/issues/11/labels/repro:requested", undefined]);

    calls.length = 0;
    await assert.rejects(publishVerdict({ ...api, async *timeline() {} }, 42), /not linked/);
    assert.deepEqual(calls, []);

    session = [{ event: "copilot_work_started", performed_via_github_app: { slug: "other" } }];
    await publishVerdict(api, 42);
    assert.deepEqual(calls, []);
});

test("a report replied by Copilot without a reporter question is published, and look-alike comments are ignored", async () => {
    const calls = [];
    const repo = { full_name: "microsoft/vscode-mssql" };
    const report = (verdict) =>
        `Evidence: Copied ${verdict}.\n<!-- mssql-repro issue=#11 verdict=${verdict} -->`;
    const api = {
        async *pages(path) {
            if (path.startsWith("/issues/42/timeline")) {
                yield {
                    event: "copilot_work_started",
                    performed_via_github_app: { slug: "copilot-swe-agent" },
                };
            }
            if (path.startsWith("/issues/42/comments")) {
                yield { user: bot, body: report("blocked") };
                yield { user: bot, body: report("not-reproduced") };
                yield { user: { login: "someone", id: 2 }, body: report("reproduced") };
            }
        },
        async *timeline() {
            yield [linked("OPEN")];
        },
        async rest(path, method, data) {
            if (method) calls.push([method, path, data]);
            return path === "/pulls/42"
                ? {
                      number: 42,
                      node_id: "PR_42",
                      draft: true,
                      state: "open",
                      head: { repo },
                      base: { repo },
                      body: "WIP",
                  }
                : issue(11, "repro:requested");
        },
    };

    await publishVerdict(api, 42);
    assert.deepEqual(calls[0], ["POST", "/issues/11/labels", { labels: ["repro:not-reproduced"] }]);
    assert.doesNotMatch(calls[2][2].body, /Reporter question|none/);
});

test("a follow-up Copilot reply after a hint republishes the changed verdict once", async () => {
    const calls = [];
    const repo = { full_name: "microsoft/vscode-mssql" };
    let issueComments = [
        {
            user: { login: "github-actions[bot]" },
            body: "Repro verdict: **blocked**.\n\n<!-- mssql-repro-report pr=42 report=body -->",
        },
    ];
    const api = {
        async *pages(path) {
            if (path.startsWith("/issues/42/timeline")) {
                yield {
                    event: "copilot_work_started",
                    performed_via_github_app: { slug: "copilot-swe-agent" },
                };
            }
            if (path.startsWith("/issues/42/comments")) {
                yield {
                    id: 9,
                    user: bot,
                    body:
                        "Suggestion tried: Set Encrypt to Optional at run 1 step 03.\n" +
                        "Evidence: Connected, then the grid copied the header.\nReporter question: none\n" +
                        "<!-- mssql-repro issue=#11 verdict=reproduced -->",
                };
            }
            if (path.startsWith("/issues/11/comments")) yield* issueComments;
        },
        async *timeline() {
            yield [linked("OPEN")];
        },
        async rest(path, method, data) {
            if (method) calls.push([method, path, data]);
            return path === "/pulls/42"
                ? {
                      number: 42,
                      node_id: "PR_42",
                      draft: true,
                      state: "open",
                      head: { repo },
                      base: { repo },
                      labels: [{ name: "repro:blocked" }],
                      body: "Evidence: Needs Entra.\nReporter question: none\n<!-- mssql-repro issue=#11 verdict=blocked -->",
                  }
                : issue(11, "repro:blocked");
        },
    };

    await publishVerdict(api, 42);
    assert.deepEqual(calls.slice(0, 4), [
        ["DELETE", "/issues/11/labels/repro:blocked", undefined],
        ["DELETE", "/issues/42/labels/repro:blocked", undefined],
        ["POST", "/issues/11/labels", { labels: ["repro:reproduced"] }],
        ["POST", "/issues/42/labels", { labels: ["repro:reproduced"] }],
    ]);
    const { body } = calls[4][2];
    assert.match(body, /^Updated repro verdict: \*\*reproduced\*\*/);
    assert.match(body, /Suggestion tried:\n\n {4}Set Encrypt to Optional/);
    assert.match(body, /report=comment-9 -->$/);
    assert.equal(calls.length, 5);

    calls.length = 0;
    issueComments = [{ user: { login: "github-actions[bot]" }, body }];
    await publishVerdict(api, 42);
    assert.deepEqual(calls, []);
});

test("committed screenshots and videos become one gallery comment pinned to the PR head", async () => {
    const calls = [];
    const repo = { full_name: "microsoft/vscode-mssql" };
    const files = [
        { type: "file", name: "copy-b-attempt-1-02-end-passed.png" },
        { type: "file", name: "copy-a-attempt-1-02-Open-grid-failed.png" },
        { type: "file", name: "copy-a-attempt-1-01-setup-complete.png" },
        { type: "file", name: "copy-a-attempt-1.webm" },
        { type: "file", name: "not-an-attempt.webm" },
        { type: "file", name: "copy-b-attempt-1-01-setup-complete.png" },
        { type: "file", name: "x](https://evil)/.png" },
        { type: "dir", name: "nested.png" },
        { type: "dir", name: "run-2" },
    ];
    let comments = [];
    const api = {
        async *pages(path) {
            if (path.startsWith("/issues/42/timeline")) {
                yield {
                    event: "copilot_work_started",
                    performed_via_github_app: { slug: "copilot-swe-agent" },
                };
            }
            if (path.startsWith("/issues/42/comments")) yield* comments;
        },
        async *timeline() {
            yield [linked("OPEN")];
        },
        async rest(path, method, data) {
            if (method) calls.push([method, path, data]);
            if (path === "/contents/repro-evidence/issue-11?ref=abc1234def") return files;
            if (path === "/contents/repro-evidence/issue-11/run-2?ref=abc1234def") {
                return [
                    { type: "file", name: "copy-a-attempt-1-01-setup-complete.png" },
                    { type: "file", name: "copy-a-attempt-2.webm" },
                ];
            }
            return path === "/pulls/42"
                ? {
                      number: 42,
                      node_id: "PR_42",
                      draft: true,
                      state: "open",
                      head: { repo, sha: "abc1234def" },
                      base: { repo },
                      body: "Evidence: Copied value.\nReporter question: none\n<!-- mssql-repro issue=#11 verdict=reproduced -->",
                  }
                : issue(11, "repro:requested");
        },
    };

    await publishVerdict(api, 42);
    const [method, path, { body }] = calls[0];
    assert.deepEqual([method, path], ["POST", "/issues/42/comments"]);
    const shot = (name) =>
        `https://github.com/microsoft/vscode-mssql/raw/abc1234def/repro-evidence/issue-11/${name}`;
    assert.deepEqual(
        [...body.matchAll(/!\[[^\]]*\]\(([^)]*)\)/g)].map(([, url]) => url),
        [
            shot("run-2/copy-a-attempt-1-01-setup-complete.png"),
            shot("copy-a-attempt-1-01-setup-complete.png"),
            shot("copy-a-attempt-1-02-Open-grid-failed.png"),
            shot("copy-b-attempt-1-01-setup-complete.png"),
            shot("copy-b-attempt-1-02-end-passed.png"),
        ],
    );
    assert.ok(
        body.includes(
            `<details open><summary>copy-a-attempt-1</summary>\n\n` +
                `[Download attempt video (WebM)](${shot("copy-a-attempt-1.webm")})`,
        ),
    );
    assert.ok(body.includes(shot("run-2/copy-a-attempt-2.webm")));
    assert.doesNotMatch(body, /not-an-attempt/);
    assert.match(body, /<details><summary>copy-b-attempt-1<\/summary>/);
    assert.match(body, /\*\*02-Open-grid-failed\*\* \(`run 0 · copy-a-attempt-1 · step 02`\)/);
    assert.match(body, /`run 2 · copy-a-attempt-1 · step 01`/);
    assert.match(body, /reply with `@copilot`/);
    assert.ok(calls.some(([, , data]) => /Screenshots: 5 step\(s\)/.test(data?.body)));
    assert.ok(calls.some(([, , data]) => /Videos: 2 attempt clip\(s\)/.test(data?.body)));

    calls.length = 0;
    comments = [{ id: 7, user: { login: "github-actions[bot]" }, body }];
    await publishVerdict(api, 42);
    assert.deepEqual(calls[0].slice(0, 2), ["PATCH", "/issues/comments/7"]);
});
