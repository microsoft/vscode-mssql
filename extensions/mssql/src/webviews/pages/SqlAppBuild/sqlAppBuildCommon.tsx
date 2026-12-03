/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Link,
    makeStyles,
    mergeClasses,
    Spinner,
    tokens,
    Tooltip,
} from "@fluentui/react-components";
import {
    Add12Regular,
    CheckmarkCircle16Filled,
    Circle16Regular,
    CloudArrowUp16Regular,
    Delete12Regular,
    Desktop16Regular,
    DismissCircle16Filled,
    Edit12Regular,
    Table16Regular,
} from "@fluentui/react-icons";
import { ReactNode, useEffect, useState } from "react";

import { locConstants } from "../../common/locConstants";
import {
    SqlAppBuildStep,
    SqlAppSchemaChange,
    SqlAppTable,
    SqlAppTableColumn,
} from "../../../sharedInterfaces/sqlAppBuild";
import {
    SqlAppAgentId,
    SqlAppDeployTarget,
    SqlAppStackId,
} from "../../../sharedInterfaces/sqlAppsNewApp";
import { AppServiceBuilderIcon, ContainerAppsIcon } from "../SqlAppsHome/sqlAppsHostIcons";

export const colors = {
    muted: "var(--vscode-descriptionForeground)",
    passed: "var(--vscode-testing-iconPassed, #73c991)",
    failed: "var(--vscode-errorForeground, #f48771)",
    warning: "var(--vscode-editorWarning-foreground, #cca700)",
    link: "var(--vscode-textLink-foreground)",
    border: "var(--vscode-widget-border, var(--vscode-panel-border, transparent))",
    card: "var(--vscode-editorWidget-background)",
    done: "var(--vscode-progressBar-background, #0e70c0)",
    active: "var(--vscode-charts-yellow, #cca700)",
    track: "var(--vscode-input-background, rgba(128, 128, 128, 0.2))",
    mono: "var(--vscode-editor-font-family, Consolas, monospace)",
    // The colors VS Code gives added, modified, and deleted files.
    added: "var(--vscode-gitDecoration-addedResourceForeground, #81b88b)",
    modified: "var(--vscode-gitDecoration-modifiedResourceForeground, #e2c08d)",
    deleted: "var(--vscode-gitDecoration-deletedResourceForeground, #c74e39)",
};

export function agentName(agent: SqlAppAgentId): string {
    const loc = locConstants.sqlAppsNewApp;
    switch (agent) {
        case "copilotCli":
            return loc.agentCopilotCli;
        case "claudeCode":
            return loc.agentClaudeCode;
        case "codex":
            return loc.agentCodex;
        default:
            return loc.agentCopilot;
    }
}

export function stackName(stack: SqlAppStackId): string {
    const loc = locConstants.sqlAppsNewApp;
    return stack === "fabric-rayfin" ? loc.stackRayfin : loc.stackReactDab;
}

export function targetName(target: SqlAppDeployTarget): string {
    const loc = locConstants.sqlAppsNewApp;
    switch (target) {
        case "container-apps":
            return loc.deployToContainerApps;
        case "fabric-rayfin":
            return loc.deployToFabric;
        case "local":
            return loc.deployToLocalOnly;
        default:
            return loc.deployToAppServiceBuilder;
    }
}

export const TargetIcon = ({ target }: { target: SqlAppDeployTarget }) => {
    switch (target) {
        case "app-service-builder":
            return <AppServiceBuilderIcon />;
        case "container-apps":
            return <ContainerAppsIcon />;
        case "local":
            return <Desktop16Regular />;
        default:
            return <CloudArrowUp16Regular />;
    }
};

/** "4:12" for 252 000 ms. */
export function clock(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/** "9 minutes", or "less than a minute". */
export function duration(ms: number): string {
    const loc = locConstants.sqlAppBuild;
    const minutes = Math.round(ms / 60_000);
    return minutes < 1 ? loc.lessThanAMinute : loc.minutes(minutes);
}

/** Milliseconds since `startedAt`, updated every second while `running`. */
export function useElapsed(startedAt: number, running: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) {
            return undefined;
        }
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [running]);
    return Math.max(0, now - startedAt);
}

/**
 * Shows `text` with `bold` in bold. Translations keep the product or table name, so it is found
 * by position; if it is missing, the text shows without bold.
 */
export const WithBold = ({ text, bold }: { text: string; bold: string }) => {
    const at = bold ? text.indexOf(bold) : -1;
    if (at < 0) {
        return <>{text}</>;
    }
    return (
        <>
            {text.slice(0, at)}
            <strong>{bold}</strong>
            {text.slice(at + bold.length)}
        </>
    );
};

const useStyles = makeStyles({
    steps: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalXS,
        fontSize: tokens.fontSizeBase300,
    },
    step: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        minHeight: "24px",
    },
    stepPending: {
        color: colors.muted,
    },
    stepIcon: {
        display: "inline-flex",
        width: "16px",
        justifyContent: "center",
        flexShrink: 0,
    },
    stepDetail: {
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        minWidth: 0,
    },
    stepLink: {
        fontSize: tokens.fontSizeBase200,
        flexShrink: 0,
    },
    stepTime: {
        marginLeft: "auto",
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        fontVariantNumeric: "tabular-nums",
    },
    tables: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
        gap: tokens.spacingHorizontalS,
    },
    table: {
        border: `1px solid ${colors.border}`,
        borderRadius: tokens.borderRadiusXLarge,
        backgroundColor: colors.card,
        padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
        fontSize: tokens.fontSizeBase200,
        minWidth: 0,
    },
    tableNew: {
        border: "1px solid var(--vscode-focusBorder)",
    },
    tableHead: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalXS,
        marginBottom: tokens.spacingVerticalXS,
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightSemibold,
        minWidth: 0,
    },
    tableName: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    tableTag: {
        marginLeft: "auto",
        fontWeight: tokens.fontWeightRegular,
        fontSize: tokens.fontSizeBase100,
        flexShrink: 0,
    },
    tableTagNew: {
        color: colors.link,
    },
    added: { color: colors.added },
    modified: { color: colors.modified },
    deleted: { color: colors.deleted },
    tableAdded: {
        border: `1px solid color-mix(in srgb, ${colors.added} 60%, transparent)`,
    },
    tableModified: {
        border: `1px solid color-mix(in srgb, ${colors.modified} 60%, transparent)`,
    },
    tableDeleted: { border: `1px dashed ${colors.deleted}` },
    gone: {
        textDecorationLine: "line-through",
        color: colors.muted,
    },
    columnMark: {
        width: "12px",
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
    },
    column: {
        display: "flex",
        gap: tokens.spacingHorizontalXS,
        fontFamily: colors.mono,
        lineHeight: "1.6",
        minWidth: 0,
    },
    columnName: {
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    key: {
        width: "20px",
        flexShrink: 0,
        fontSize: tokens.fontSizeBase100,
        color: "var(--vscode-symbolIcon-keyForeground, #dcdcaa)",
    },
    more: {
        color: colors.muted,
        marginTop: tokens.spacingVerticalXXS,
    },
    emptyTables: {
        border: `1px dashed ${colors.border}`,
        borderRadius: tokens.borderRadiusLarge,
        padding: tokens.spacingVerticalL,
        textAlign: "center",
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
    },
});

export const StepIcon = ({ state }: { state: SqlAppBuildStep["state"] }) => {
    switch (state) {
        case "done":
            return <CheckmarkCircle16Filled style={{ color: colors.passed }} />;
        case "failed":
            return <DismissCircle16Filled style={{ color: colors.failed }} />;
        case "running":
            return <Spinner size="extra-tiny" />;
        default:
            return <Circle16Regular />;
    }
};

/** Set up steps or checks, with a state icon and how long each took. */
export const StepList = ({ steps, label }: { steps: SqlAppBuildStep[]; label: string }) => {
    const classes = useStyles();
    return (
        <ul className={classes.steps} aria-label={label}>
            {steps.map((step) => (
                <li
                    key={step.id}
                    className={mergeClasses(
                        classes.step,
                        step.state === "pending" && classes.stepPending,
                    )}>
                    <span className={classes.stepIcon}>
                        <StepIcon state={step.state} />
                    </span>
                    {step.label}
                    {step.detail && <span className={classes.stepDetail}>{step.detail}</span>}
                    {step.link && step.state === "failed" && (
                        <Link href={step.link} className={classes.stepLink}>
                            {locConstants.sqlAppBuild.getTool}
                        </Link>
                    )}
                    {step.durationMs !== undefined && step.state !== "running" && (
                        <span className={classes.stepTime}>{clock(step.durationMs)}</span>
                    )}
                </li>
            ))}
        </ul>
    );
};

const MAX_COLUMNS = 6;

/** The short tag on a table card that differs from the app online. */
function changeTag(change: SqlAppSchemaChange): string {
    const loc = locConstants.sqlAppBuild;
    return change === "added"
        ? loc.tableNew
        : change === "modified"
          ? loc.tableChangedTag
          : loc.tableRemovedTag;
}

/** The label for a table or column that differs from the app online. */
export function changeLabel(change: SqlAppSchemaChange): string {
    const loc = locConstants.sqlAppBuild;
    return change === "added"
        ? loc.tableAdded
        : change === "modified"
          ? loc.tableChanged
          : loc.tableDeleted;
}

/** An icon and a color for each change; the label says it in words too. */
export const ChangeIcon = ({ change }: { change: SqlAppSchemaChange }) => {
    const classes = useStyles();
    switch (change) {
        case "added":
            return <Add12Regular className={classes.added} aria-hidden />;
        case "modified":
            return <Edit12Regular className={classes.modified} aria-hidden />;
        default:
            return <Delete12Regular className={classes.deleted} aria-hidden />;
    }
};

/** Up to MAX_COLUMNS columns, keeping every changed one in view. */
function visibleColumns(table: SqlAppTable): SqlAppTableColumn[] {
    if (table.columns.length <= MAX_COLUMNS) {
        return table.columns;
    }
    const changed = table.columns.filter((c) => c.change).length;
    let unchangedRoom = Math.max(0, MAX_COLUMNS - changed);
    return table.columns.filter((c) => {
        if (c.change) {
            return true;
        }
        return unchangedRoom-- > 0;
    });
}

export const TableCards = ({ tables, emptyText }: { tables: SqlAppTable[]; emptyText: string }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    if (tables.length === 0) {
        return <div className={classes.emptyTables}>{emptyText}</div>;
    }
    return (
        <div className={classes.tables}>
            {tables.map((table) => {
                const columns = visibleColumns(table);
                const gone = table.change === "deleted";
                return (
                    <section
                        key={`${table.name}-${table.change ?? ""}`}
                        className={mergeClasses(
                            classes.table,
                            table.isNew && classes.tableNew,
                            table.change === "added" && classes.tableAdded,
                            table.change === "modified" && classes.tableModified,
                            gone && classes.tableDeleted,
                        )}
                        aria-label={
                            table.change
                                ? `${table.name}, ${changeLabel(table.change)}`
                                : table.name
                        }>
                        <div className={classes.tableHead}>
                            <Table16Regular aria-hidden />
                            <span className={mergeClasses(classes.tableName, gone && classes.gone)}>
                                {table.name}
                            </span>
                            {table.change ? (
                                <span
                                    className={mergeClasses(
                                        classes.tableTag,
                                        classes[table.change],
                                    )}>
                                    {changeTag(table.change)}
                                </span>
                            ) : (
                                table.isNew && (
                                    <span
                                        className={mergeClasses(
                                            classes.tableTag,
                                            classes.tableTagNew,
                                        )}>
                                        {loc.tableNew}
                                    </span>
                                )
                            )}
                        </div>
                        {columns.map((column) => (
                            <div key={column.name} className={classes.column}>
                                <KeyTag
                                    primaryKey={column.primaryKey}
                                    references={column.references}
                                />
                                <span
                                    className={mergeClasses(
                                        classes.columnName,
                                        (gone || column.change === "deleted") && classes.gone,
                                        column.change === "added" && classes.added,
                                        column.change === "modified" && classes.modified,
                                    )}>
                                    {column.name}
                                </span>
                                {column.change && (
                                    <Tooltip
                                        content={changeLabel(column.change)}
                                        relationship="label">
                                        <span className={classes.columnMark}>
                                            <ChangeIcon change={column.change} />
                                        </span>
                                    </Tooltip>
                                )}
                            </div>
                        ))}
                        {table.columns.length > columns.length && (
                            <div className={classes.more}>
                                +{table.columns.length - columns.length}
                            </div>
                        )}
                    </section>
                );
            })}
        </div>
    );
};

const KeyTag = ({ primaryKey, references }: { primaryKey?: boolean; references?: string }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    let tag: ReactNode;
    if (primaryKey) {
        tag = (
            <Tooltip content={loc.primaryKeyLabel} relationship="label">
                <span>{loc.primaryKey}</span>
            </Tooltip>
        );
    } else if (references) {
        tag = (
            <Tooltip content={loc.foreignKeyLabel(references)} relationship="label">
                <span>{loc.foreignKey}</span>
            </Tooltip>
        );
    }
    return <span className={classes.key}>{tag}</span>;
};
