/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Link,
    makeStyles,
    mergeClasses,
    useArrowNavigationGroup,
} from "@fluentui/react-components";
import { ErrorCircle16Filled, Info16Regular, Warning16Filled } from "@fluentui/react-icons";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import { describePath, isErrorIssue, sortIssuesBySeverity } from "./designerUtils";
import { useTableDesignerActions } from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

export const ISSUES_TAB_ID = "issues" as const;

const useStyles = makeStyles({
    root: {
        width: "100%",
        height: "100%",
        overflow: "auto",
        backgroundColor: "var(--vscode-editor-background)",
    },
    list: {
        listStyle: "none",
        margin: 0,
        padding: "4px 0",
    },
    item: {
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        padding: "0 8px",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    issueButton: {
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        flex: 1,
        minWidth: 0,
        padding: "4px 0",
        border: "none",
        background: "none",
        color: "var(--vscode-foreground)",
        font: "inherit",
        textAlign: "left",
        cursor: "pointer",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "-1px",
        },
        ":disabled": {
            cursor: "default",
        },
    },
    icon: {
        flexShrink: 0,
        marginTop: "2px",
    },
    error: { color: "var(--vscode-errorForeground)" },
    warning: { color: "var(--vscode-editorWarning-foreground)" },
    information: { color: "var(--vscode-editorInfo-foreground)" },
    text: {
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
    },
    description: {
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
    },
    location: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: "12px",
    },
    link: {
        flexShrink: 0,
        padding: "4px 0",
    },
    empty: {
        padding: "12px",
        color: "var(--vscode-descriptionForeground)",
    },
});

interface IssueItem {
    issue: designer.DesignerIssue;
    location: string;
}

function severityLabel(issue: designer.DesignerIssue): string {
    if (issue.severity === "warning") {
        return locConstants.common.warning;
    }
    if (issue.severity === "information") {
        return locConstants.tableDesigner.information;
    }
    return locConstants.common.error;
}

export const DesignerIssuesList = () => {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const arrowNavigation = useArrowNavigationGroup({ axis: "vertical" });
    const items = useTableDesignerSlice((state) =>
        sortIssuesBySeverity(state.issues ?? []).map(
            (issue): IssueItem => ({
                issue,
                location: describePath(state.view, state.model, issue.propertyPath).join(" › "),
            }),
        ),
    );

    if (items.length === 0) {
        return (
            <div className={classes.root}>
                <div className={classes.empty}>{locConstants.tableDesigner.noIssues}</div>
            </div>
        );
    }

    return (
        <div className={classes.root}>
            <ul className={classes.list} {...arrowNavigation}>
                {items.map(({ issue, location }, index) => {
                    const severityClass = isErrorIssue(issue)
                        ? classes.error
                        : issue.severity === "warning"
                          ? classes.warning
                          : classes.information;
                    const canNavigate = !!issue.propertyPath?.length;
                    return (
                        <li key={index} className={classes.item}>
                            <button
                                type="button"
                                className={classes.issueButton}
                                disabled={!canNavigate}
                                aria-label={`${severityLabel(issue)}: ${issue.description}${location ? ` (${location})` : ""}`}
                                onClick={() =>
                                    issue.propertyPath && actions.navigateToPath(issue.propertyPath)
                                }>
                                <span className={mergeClasses(classes.icon, severityClass)}>
                                    {isErrorIssue(issue) ? (
                                        <ErrorCircle16Filled />
                                    ) : issue.severity === "warning" ? (
                                        <Warning16Filled />
                                    ) : (
                                        <Info16Regular />
                                    )}
                                </span>
                                <span className={classes.text}>
                                    <span className={classes.description}>{issue.description}</span>
                                    {location && (
                                        <span className={classes.location}>{location}</span>
                                    )}
                                </span>
                            </button>
                            {issue.moreInfoLink && (
                                <Link
                                    className={classes.link}
                                    href={issue.moreInfoLink}
                                    target="_blank"
                                    rel="noreferrer">
                                    {locConstants.common.learnMore}
                                </Link>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};
