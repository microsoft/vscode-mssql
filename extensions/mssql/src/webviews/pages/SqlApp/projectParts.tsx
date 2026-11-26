/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Checkbox,
    makeStyles,
    shorthands,
    mergeClasses,
    Spinner,
    Tooltip,
} from "@fluentui/react-components";
import {
    Chat16Regular,
    CheckmarkCircle16Filled,
    Circle16Regular,
    DatabaseLink20Regular,
    ErrorCircle16Filled,
    Gauge20Regular,
    PlugConnected20Regular,
    TableSimple20Regular,
} from "@fluentui/react-icons";
import React, { useEffect, useRef } from "react";
import { ProjectState, ServiceStatus } from "../../../sharedInterfaces/sqlApp/sqlApp";
import type { Stage } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import {
    borderColor,
    chipBorderColor,
    colors,
    monoFont,
    StatusIcon,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlApp } from "./sqlAppStateProvider";
import { formatDuration, useNow } from "./sqlAppUtils";

const useStyles = makeStyles({
    pill: {
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        minHeight: "24px",
        padding: "2px 10px 2px 8px",
        borderRadius: "12px",
        border: `1px solid ${chipBorderColor}`,
        maxWidth: "100%",
        boxSizing: "border-box",
    },
    pillLabel: {
        fontWeight: 600,
        whiteSpace: "nowrap",
    },
    pillDetail: {
        fontFamily: monoFont,
        fontSize: "12px",
        color: colors.muted,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        minWidth: 0,
    },
    rail: {
        listStyle: "none",
        margin: 0,
        padding: "4px 0",
        display: "flex",
        alignItems: "center",
        gap: 0,
        minWidth: 0,
    },
    railItem: {
        display: "flex",
        alignItems: "center",
        flex: "1 1 auto",
        minWidth: 0,
        ":last-child": {
            flex: "0 0 auto",
        },
    },
    connector: {
        flex: "1 1 auto",
        height: "1px",
        minWidth: "8px",
        margin: "0 6px",
        backgroundColor: borderColor,
    },
    connectorDone: {
        backgroundColor: colors.pass,
    },
    stageButton: {
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        padding: "3px 6px",
        borderRadius: "4px",
        border: "1px solid transparent",
        background: "none",
        color: "var(--vscode-foreground)",
        font: "inherit",
        cursor: "pointer",
        whiteSpace: "nowrap",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    stageSelected: {
        backgroundColor: "var(--vscode-list-inactiveSelectionBackground)",
        ...shorthands.borderColor("var(--vscode-contrastActiveBorder, transparent)"),
    },
    marker: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "18px",
        height: "18px",
        borderRadius: "50%",
        fontSize: "11px",
        fontWeight: 600,
        border: `1px solid ${chipBorderColor}`,
        boxSizing: "border-box",
        flexShrink: 0,
        color: "var(--vscode-foreground)",
    },
    markerDone: {
        border: "none",
        color: colors.pass,
    },
    markerCurrent: {
        backgroundColor: "var(--vscode-button-background)",
        color: "var(--vscode-button-foreground)",
        border: "1px solid var(--vscode-contrastActiveBorder, var(--vscode-button-background))",
    },
    stageLabel: {
        fontSize: "12px",
    },
    stageLabelCurrent: {
        fontWeight: 600,
    },
    checksHead: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
    },
    checkList: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    checkRow: {
        display: "grid",
        gridTemplateColumns: "20px minmax(0, 1fr)",
        columnGap: "6px",
        alignItems: "start",
    },
    checkControl: {
        display: "flex",
        justifyContent: "center",
        paddingTop: "1px",
    },
    checkBox: {
        "& .fui-Checkbox__indicator": {
            margin: 0,
        },
        "& input": {
            width: "20px",
        },
    },
    failure: {
        gridColumn: 2,
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        marginTop: "4px",
        alignItems: "flex-start",
    },
    failureText: {
        fontSize: "12px",
        color: colors.muted,
    },
    summary: {
        display: "flex",
        flexWrap: "wrap",
        gap: "4px 10px",
        fontSize: "12px",
        color: colors.muted,
    },
    tools: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: "2px",
    },
    tool: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        width: "100%",
        padding: "4px 6px",
        borderRadius: "3px",
        border: "none",
        background: "none",
        color: "var(--vscode-textLink-foreground)",
        font: "inherit",
        textAlign: "left",
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "-1px",
        },
    },
    toolIcon: {
        color: "var(--vscode-foreground)",
        display: "inline-flex",
    },
    building: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    buildingHead: {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        flexWrap: "wrap",
    },
    buildingTitle: {
        margin: 0,
        fontSize: "14px",
        fontWeight: 600,
        flex: "1 1 auto",
    },
    elapsed: {
        fontFamily: monoFont,
        fontVariantNumeric: "tabular-nums",
        color: colors.muted,
    },
    briefSteps: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexWrap: "wrap",
        gap: "6px 16px",
    },
    briefStep: {
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        color: colors.muted,
    },
});

const statusLabel = (status: ServiceStatus): string => {
    const loc = locConstants.sqlApp;
    switch (status) {
        case "running":
            return loc.statusRunning;
        case "starting":
            return loc.statusStarting;
        case "stopped":
            return loc.statusStopped;
        case "notBuilt":
            return loc.statusNotBuilt;
        case "error":
            return loc.statusErrorValue;
        default:
            return loc.statusUnknown;
    }
};

/** C20 status pill: always an icon and text, never color alone. */
export const StatusPill: React.FC<{
    kind: "database" | "app";
    status: ServiceStatus;
    detail?: React.ReactNode;
    action?: React.ReactNode;
}> = ({ kind, status, detail, action }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const label = statusLabel(status);
    const icon =
        status === "running" ? (
            <StatusIcon status="pass" label={label} />
        ) : status === "error" ? (
            <StatusIcon status="error" label={label} />
        ) : status === "starting" || status === "unknown" ? (
            <StatusIcon status="checking" label={label} />
        ) : (
            <Circle16Regular aria-hidden style={{ color: colors.muted, flexShrink: 0 }} />
        );
    return (
        <span
            style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
                minWidth: 0,
            }}>
            <span className={classes.pill}>
                {icon}
                <span className={classes.pillLabel}>
                    {kind === "database" ? loc.databasePill(label) : loc.appPill(label)}
                </span>
                {detail && <span className={classes.pillDetail}>{detail}</span>}
            </span>
            {action}
        </span>
    );
};

/** C19 journey rail: six stages, a map not a wizard. */
export const JourneyRail: React.FC<{
    stages: Stage[];
    current: string;
    selected: string;
    narrow: boolean;
    onSelect: (stage: string) => void;
}> = ({ stages, current, selected, narrow, onSelect }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const currentIndex = Math.max(
        0,
        stages.findIndex((s) => s.id === current),
    );
    return (
        <nav aria-label={loc.journey}>
            <ol className={classes.rail}>
                {stages.map((stage, i) => {
                    const done = i < currentIndex;
                    const isCurrent = i === currentIndex;
                    const isSelected = stage.id === selected;
                    const name = done
                        ? loc.stageDone(stage.label)
                        : isCurrent
                          ? loc.stageCurrent(stage.label)
                          : stage.label;
                    const showLabel = !narrow || isCurrent;
                    const button = (
                        <button
                            type="button"
                            className={mergeClasses(
                                classes.stageButton,
                                isSelected && classes.stageSelected,
                            )}
                            aria-current={isCurrent ? "step" : undefined}
                            aria-pressed={isSelected}
                            aria-label={showLabel ? undefined : name}
                            onClick={() => onSelect(stage.id)}>
                            <span
                                className={mergeClasses(
                                    classes.marker,
                                    done && classes.markerDone,
                                    isCurrent && classes.markerCurrent,
                                )}
                                aria-hidden>
                                {done ? <CheckmarkCircle16Filled /> : i + 1}
                            </span>
                            {showLabel && (
                                <span
                                    className={mergeClasses(
                                        classes.stageLabel,
                                        isCurrent && classes.stageLabelCurrent,
                                    )}>
                                    {stage.label}
                                    {(done || isCurrent) && (
                                        <span style={{ position: "absolute", left: -10000 }}>
                                            {name}
                                        </span>
                                    )}
                                </span>
                            )}
                        </button>
                    );
                    return (
                        <li key={stage.id} className={classes.railItem}>
                            {showLabel ? (
                                button
                            ) : (
                                <Tooltip content={stage.label} relationship="description" withArrow>
                                    {button}
                                </Tooltip>
                            )}
                            {i < stages.length - 1 && (
                                <span
                                    className={mergeClasses(
                                        classes.connector,
                                        done && classes.connectorDone,
                                    )}
                                    aria-hidden
                                />
                            )}
                        </li>
                    );
                })}
            </ol>
        </nav>
    );
};

/** C17 Check it works, VS Code: pass, fail, not run; summary, last run, Run checks. */
export const ChecksCard: React.FC<{ checks: ProjectState["checks"]; fallback: string[] }> = ({
    checks,
    fallback,
}) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { action, announce } = useSqlApp();
    const items =
        checks.items.length > 0
            ? checks.items
            : fallback.map((text) => ({ text, status: "notRun" as const, detail: undefined }));
    const passed = items.filter((i) => i.status === "pass").length;
    const anyRun = items.some((i) => i.status !== "notRun");

    let summary: string;
    if (anyRun) {
        summary = loc.checksSummary(passed, items.length);
    } else if (checks.exitCode !== undefined && checks.lastRun) {
        summary =
            checks.exitCode === 0 ? loc.checksPassedExit : loc.checksFailedExit(checks.exitCode);
    } else {
        summary = loc.runChecksToSee;
    }

    // Announce check results when a run finishes.
    const lastRun = useRef(checks.lastRun);
    useEffect(() => {
        if (checks.lastRun && checks.lastRun !== lastRun.current && !checks.running) {
            announce(summary);
        }
        lastRun.current = checks.lastRun;
    }, [checks.lastRun, checks.running]);

    return (
        <section
            className={mergeClasses(shared.card, shared.section)}
            aria-labelledby="checks-title">
            <div className={classes.checksHead}>
                <h2 id="checks-title" className={shared.sectionHeading}>
                    {loc.checkItWorks}
                </h2>
                <Button
                    size="small"
                    appearance="secondary"
                    disabled={checks.running}
                    icon={checks.running ? <Spinner size="extra-tiny" /> : undefined}
                    onClick={() => action("runChecks", {})}>
                    {loc.runChecks}
                </Button>
            </div>
            <div className={classes.summary}>
                <span>{summary}</span>
                {checks.lastRun && (
                    <span>
                        {loc.lastRun(
                            new Date(checks.lastRun).toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                            }),
                        )}
                    </span>
                )}
            </div>
            <ul className={classes.checkList}>
                {items.map((item, index) => (
                    <li key={index} className={classes.checkRow}>
                        <span className={classes.checkControl}>
                            {item.status === "fail" ? (
                                <ErrorCircle16Filled
                                    role="img"
                                    aria-label={loc.checkFailed}
                                    style={{ color: colors.error, marginTop: 1 }}
                                />
                            ) : (
                                <Checkbox
                                    className={classes.checkBox}
                                    checked={item.status === "pass"}
                                    aria-label={loc.markPassed(item.text)}
                                    onChange={(_, data) =>
                                        action("setCheckStatus", {
                                            index,
                                            status: data.checked ? "pass" : "notRun",
                                        })
                                    }
                                />
                            )}
                        </span>
                        <span>{item.text}</span>
                        {item.status === "fail" && (
                            <div className={classes.failure}>
                                {item.detail && (
                                    <span className={classes.failureText}>{item.detail}</span>
                                )}
                                <Button
                                    size="small"
                                    appearance="primary"
                                    onClick={() => action("fixCheckWithCopilot", { index })}>
                                    {loc.fixWithCopilot}
                                </Button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
};

/** Tools: existing extension features for this project. */
export const ToolsCard: React.FC<{ connectionId?: string }> = ({ connectionId }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { runTool } = useSqlApp();
    const tools = [
        {
            id: "schemaDesigner" as const,
            label: loc.schemaDesigner,
            icon: <TableSimple20Regular />,
        },
        {
            id: "performanceDashboard" as const,
            label: loc.performanceDashboard,
            icon: <Gauge20Regular />,
        },
        {
            id: "dataApiBuilder" as const,
            label: loc.dataApiBuilder,
            icon: <PlugConnected20Regular />,
        },
        {
            id: "connections" as const,
            label: loc.openInConnections,
            icon: <DatabaseLink20Regular />,
        },
    ];
    return (
        <section
            className={mergeClasses(shared.card, shared.section)}
            aria-labelledby="tools-title">
            <h2 id="tools-title" className={shared.sectionHeading}>
                {loc.tools}
            </h2>
            <ul className={classes.tools}>
                {tools.map((t) => (
                    <li key={t.id}>
                        <button
                            type="button"
                            className={classes.tool}
                            onClick={() => runTool(t.id, connectionId)}>
                            <span className={classes.toolIcon} aria-hidden>
                                {t.icon}
                            </span>
                            {t.label}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
};

/** V8: "Copilot is building your app" with elapsed time and the brief's five steps. */
export const BuildingCard: React.FC<{ building: NonNullable<ProjectState["building"]> }> = ({
    building,
}) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { action } = useSqlApp();
    const now = useNow(true);
    const elapsed = formatDuration(now - building.startedAt);
    return (
        <section
            className={mergeClasses(shared.card, classes.building)}
            aria-labelledby="building-title">
            <div className={classes.buildingHead}>
                <Spinner size="tiny" />
                <h2 id="building-title" className={classes.buildingTitle}>
                    {loc.buildingTitle}
                </h2>
                <span className={classes.elapsed} role="timer" aria-label={loc.elapsed(elapsed)}>
                    {elapsed}
                </span>
                <Button
                    size="small"
                    icon={<Chat16Regular />}
                    onClick={() => action("showChat", {})}>
                    {loc.showChat}
                </Button>
            </div>
            <span className={shared.muted}>
                {building.usualMinutes
                    ? loc.buildingUsual(building.usualMinutes)
                    : loc.buildingNoEstimate}
            </span>
            <ul className={classes.briefSteps}>
                {loc.buildingSteps.map((s) => (
                    <li key={s} className={classes.briefStep}>
                        <Circle16Regular aria-hidden style={{ width: 12, height: 12 }} />
                        {s}
                    </li>
                ))}
            </ul>
        </section>
    );
};
