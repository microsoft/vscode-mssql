/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import React from "react";
import { Button, makeStyles, mergeClasses } from "@fluentui/react-components";
import { BoardTask, ProjectState } from "../../../sharedInterfaces/sqlApp/sqlApp";
import { locConstants } from "../../common/locConstants";
import { useSharedStyles, PreviewBadge } from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";

const useStyles = makeStyles({
    body: {
        maxWidth: "900px",
        margin: "0 auto",
        padding: "24px",
        display: "flex",
        flexDirection: "column",
        gap: "18px",
        overflowWrap: "anywhere",
    },
    group: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
    title: { fontSize: "22px", fontWeight: 600, margin: 0 },
    detail: { lineHeight: "1.55", margin: 0 },
});

export const BoardProject: React.FC<{ project: ProjectState }> = ({ project }) => {
    const loc = locConstants.sqlApp;
    const shared = useSharedStyles();
    const classes = useStyles();
    const { runTool, action } = useSqlApp();
    const available = useSqlAppSelector((state) => state.workspaceAvailable);
    const board = project.board;
    const refresh = <Button onClick={() => action("refreshStatus", {})}>{loc.boardRefresh}</Button>;
    if (board?.kind !== "ready")
        return (
            <main className={classes.body}>
                <h1 className={classes.title}>{loc.boardTitle}</h1>
                <p role="alert">{loc.boardUnsupported}</p>
                <div>{refresh}</div>
            </main>
        );
    const { receipt, starter } = board;
    const labels: Record<BoardTask, string> = {
        install: loc.boardInstall,
        setup: loc.boardSetup,
        dev: loc.boardDev,
        check: loc.boardChecks,
        sql: loc.boardSql,
        devSql: loc.boardDevSql,
    };
    const task = project.boardTask;
    const running = task?.result === "running";
    const button = (id: BoardTask) => (
        <Button
            appearance={id === "dev" ? "primary" : "secondary"}
            disabled={!project.workspaceTrusted || running}
            onClick={() => action("runBoard", { task: id })}>
            {labels[id]}
        </Button>
    );
    return (
        <main className={classes.body}>
            <header>
                <div className={classes.group}>
                    <h1 className={classes.title}>{loc.boardName(board.business)}</h1>
                    <PreviewBadge />
                </div>
                <p className={shared.muted}>{loc.boardVersion(board.release, board.fields)}</p>
                <div className={classes.group}>
                    <Button onClick={() => runTool("boardGuide")}>{loc.boardGuide}</Button>
                    <Button onClick={() => runTool("boardModel")}>{loc.boardModel}</Button>
                    {refresh}
                </div>
            </header>
            {receipt.kind === "missing" && (
                <section
                    className={mergeClasses(shared.card, shared.section)}
                    aria-labelledby="board-starter">
                    <h2 id="board-starter" className={shared.sectionHeading}>
                        {loc.boardStarterTitle}
                    </h2>
                    <p className={classes.detail}>{loc.boardStarterHint}</p>
                    <div className={classes.group}>
                        <Button disabled={running} onClick={() => action("compareStarter", {})}>
                            {loc.boardCompareStarter}
                        </Button>
                        {starter && (
                            <span role="status">
                                {starter.comparison === "unavailable"
                                    ? loc.boardStarterUnavailable
                                    : starter.comparison === "match"
                                      ? loc.boardStarterMatch(starter.same)
                                      : loc.boardStarterDifference(
                                            starter.changed,
                                            starter.missing,
                                            starter.extra,
                                        )}
                            </span>
                        )}
                    </div>
                    {starter?.comparison === "different" && (
                        <p className={shared.muted}>{loc.boardStarterChanges}</p>
                    )}
                </section>
            )}
            <section
                className={mergeClasses(shared.card, shared.section)}
                aria-labelledby="board-local">
                <h2 id="board-local" className={shared.sectionHeading}>
                    {loc.boardLocal}
                </h2>
                <p className={classes.detail}>{loc.boardIntro}</p>
                {!project.workspaceTrusted && <p role="status">{loc.boardTrust}</p>}
                <div className={classes.group}>
                    {button("install")}
                    {button("setup")}
                    {button("dev")}
                </div>
                <p className={classes.detail}>{loc.boardTests}</p>
                <div className={classes.group}>
                    {button("check")}
                    {button("sql")}
                </div>
                {board.localSqlAvailable && (
                    <>
                        <p className={classes.detail}>{loc.boardDevSqlHint}</p>
                        <div className={classes.group}>{button("devSql")}</div>
                    </>
                )}
                {task && (
                    <div className={classes.group} role="status">
                        <strong>
                            {loc.boardResult(labels[task.task], loc.boardResults[task.result])}
                        </strong>
                        {running && task.task === "devSql" && <span>{loc.boardDevSqlStop}</span>}
                        {running && task.task !== "devSql" && (
                            <Button onClick={() => action("stopBoard", {})}>{loc.boardStop}</Button>
                        )}
                    </div>
                )}
            </section>
            <section
                className={mergeClasses(shared.card, shared.section)}
                aria-labelledby="board-release">
                <h2 id="board-release" className={shared.sectionHeading}>
                    {loc.boardRelease}
                </h2>
                {receipt.kind === "record" ? (
                    <>
                        <strong>
                            {receipt.environment === "simulation"
                                ? loc.boardSimulation
                                : loc.boardReported}
                        </strong>
                        <span>
                            {loc.boardRecord(
                                receipt.sha.slice(0, 12),
                                receipt.runId,
                                new Date(receipt.observedAt).toLocaleString(),
                            )}
                        </span>
                        {receipt.hasPreviousRelease && (
                            <p className={classes.detail}>{loc.boardPreviousRelease}</p>
                        )}
                        <span>{loc.boardComparison[receipt.local]}</span>
                        <p className={classes.detail}>{loc.boardCompareHint}</p>
                        <div className={classes.group}>
                            <Button disabled={running} onClick={() => action("compareBoard", {})}>
                                {loc.boardCompareFiles}
                            </Button>
                            {receipt.comparison && (
                                <span role="status">{loc.boardFileResult[receipt.comparison]}</span>
                            )}
                        </div>
                        {receipt.brief && (
                            <div>
                                <p role="status">{loc.boardBrief[receipt.brief]}</p>
                                <p className={shared.muted}>{loc.boardBriefGuide}</p>
                                {receipt.brief !== "unmatched" && (
                                    <Button onClick={() => runTool("boardBrief")}>
                                        {loc.boardReadBrief}
                                    </Button>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <strong>
                        {receipt.kind === "invalid" ? loc.boardInvalid : loc.boardMissing}
                    </strong>
                )}
                <p className={mergeClasses(classes.detail, shared.muted)}>
                    {loc.boardReceiptGuide}
                </p>
            </section>
            {available && (
                <div className={classes.group}>
                    <Button onClick={() => runTool("openWorkspace", "task-board")}>
                        {loc.boardInBrowser}
                    </Button>
                    <span className={shared.muted}>{loc.boardSample}</span>
                </div>
            )}
        </main>
    );
};
