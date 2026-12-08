/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { CounterBadge, Tab, TabList, makeStyles } from "@fluentui/react-components";
import { Warning12Filled } from "@fluentui/react-icons";
import { useLayoutEffect, useRef } from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import { DesignerMainPaneTab } from "./designerMainPaneTab";
import { findTabForPath, isErrorIssue } from "./designerUtils";
import { useTableDesignerActions, useTableDesignerUi } from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

const useStyles = makeStyles({
    root: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
    },
    tabList: {
        flexShrink: 0,
        padding: "0 8px",
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    tabContent: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
    },
    count: {
        minWidth: "18px",
        padding: "0 6px",
        borderRadius: "9px",
        boxSizing: "border-box",
        textAlign: "center",
        fontSize: "11px",
        lineHeight: "16px",
        color: "var(--vscode-descriptionForeground)",
        backgroundColor: "color-mix(in srgb, var(--vscode-foreground) 10%, transparent)",
    },
    warning: {
        color: "var(--vscode-editorWarning-foreground)",
    },
    panels: {
        flex: 1,
        minHeight: 0,
        overflow: "auto",
        padding: "12px 16px 24px 16px",
        boxSizing: "border-box",
    },
});

interface TabSummary {
    /** Number of items in the tab's list, for tabs that hold a list of objects. */
    count?: number;
    errors: number;
    warnings: number;
}

function summarizeTabs(state: designer.TableDesignerWebviewState): Record<string, TabSummary> {
    const summaries: Record<string, TabSummary> = {};
    for (const tab of state.view?.tabs ?? []) {
        const list = tab.components[0];
        const listProperties = list?.componentProperties as designer.DesignerTableProperties;
        const isObjectList =
            list?.componentType === "table" &&
            listProperties.showItemDetailInPropertiesView !== false;
        const data = isObjectList
            ? (state.model?.[list.propertyName] as designer.DesignerTableProperties | undefined)
                  ?.data
            : undefined;
        summaries[tab.id] = { count: data?.length, errors: 0, warnings: 0 };
    }
    for (const issue of state.issues ?? []) {
        const tab = findTabForPath(state.view, issue.propertyPath);
        if (!tab) {
            continue;
        }
        if (isErrorIssue(issue)) {
            summaries[tab.id].errors++;
        } else if (issue.severity === "warning") {
            summaries[tab.id].warnings++;
        }
    }
    return summaries;
}

export const DesignerMainPane = () => {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const ui = useTableDesignerUi();
    const tabs = useTableDesignerSlice((state) => state.view?.tabs ?? []);
    const summaries = useTableDesignerSlice(summarizeTabs);

    // Tabs render the first time they are opened and then stay mounted, so switching back is
    // instant.
    const visitedTabs = useRef(new Set<string>());
    visitedTabs.current.add(ui.activeTab);

    // All tabs share one scroll container; restore each tab's scroll position when it returns.
    const panelsRef = useRef<HTMLDivElement | null>(undefined as unknown as HTMLDivElement | null);
    const scrollPositions = useRef(new Map<string, number>());
    const shownTab = useRef(ui.activeTab);
    useLayoutEffect(() => {
        if (shownTab.current !== ui.activeTab && panelsRef.current) {
            panelsRef.current.scrollTop = scrollPositions.current.get(ui.activeTab) ?? 0;
            shownTab.current = ui.activeTab;
        }
    }, [ui.activeTab]);

    return (
        <div className={classes.root}>
            <TabList
                className={classes.tabList}
                size="small"
                selectedValue={ui.activeTab}
                onTabSelect={(_event, data) => actions.setActiveTab(String(data.value))}>
                {tabs.map((tab) => {
                    const summary = summaries[tab.id];
                    const issueCount = (summary?.errors ?? 0) + (summary?.warnings ?? 0);
                    const label =
                        issueCount === 0
                            ? tab.title
                            : issueCount === 1
                              ? locConstants.tableDesigner.tabIssue(tab.title, issueCount)
                              : locConstants.tableDesigner.tabIssues(tab.title, issueCount);
                    return (
                        <Tab
                            key={tab.id}
                            value={tab.id}
                            id={`td-tab-${tab.id}`}
                            aria-controls={`td-tabpanel-${tab.id}`}
                            aria-label={label}
                            title={label}>
                            <span className={classes.tabContent}>
                                <span>{tab.title}</span>
                                {summary?.count !== undefined && (
                                    <span className={classes.count}>{summary.count}</span>
                                )}
                                {summary?.errors ? (
                                    <CounterBadge
                                        size="small"
                                        color="danger"
                                        count={summary.errors}
                                    />
                                ) : summary?.warnings ? (
                                    <Warning12Filled className={classes.warning} />
                                ) : undefined}
                            </span>
                        </Tab>
                    );
                })}
            </TabList>
            <div
                ref={panelsRef}
                className={classes.panels}
                data-designer-scroll-container
                onScroll={(event) =>
                    scrollPositions.current.set(shownTab.current, event.currentTarget.scrollTop)
                }>
                {tabs
                    .filter((tab) => visitedTabs.current.has(tab.id))
                    .map((tab) => (
                        <div
                            key={tab.id}
                            id={`td-tabpanel-${tab.id}`}
                            role="tabpanel"
                            aria-labelledby={`td-tab-${tab.id}`}
                            hidden={tab.id !== ui.activeTab}>
                            <DesignerMainPaneTab tab={tab} />
                        </div>
                    ))}
            </div>
        </div>
    );
};
