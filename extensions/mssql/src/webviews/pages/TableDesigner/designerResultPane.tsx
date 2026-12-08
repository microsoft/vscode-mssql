/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useMemo } from "react";
import {
    InputBoxProperties,
    TableDesignerReducers,
    TableDesignerWebviewState,
} from "../../../sharedInterfaces/tableDesigner";
import { DefinitionPanel } from "../../common/definitionPanel";
import { locConstants } from "../../common/locConstants";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import { DesignerIssuesList, ISSUES_TAB_ID } from "./designerIssuesTab";
import { useTableDesignerActions, useTableDesignerUi } from "./tableDesignerStateProvider";
import { useTableDesignerSelector } from "./tableDesignerSelector";

/**
 * Bottom pane with the table script and the list of issues.
 */
export const DesignerResultPane = () => {
    const actions = useTableDesignerActions();
    const ui = useTableDesignerUi();
    const { themeKind } = useVscodeWebview<TableDesignerWebviewState, TableDesignerReducers>();
    const script = useTableDesignerSelector(
        (state) => (state.model?.["script"] as InputBoxProperties | undefined)?.value ?? "",
    );
    const issueCount = useTableDesignerSelector((state) => state.issues?.length ?? 0);

    const issuesTab = useMemo(
        () => ({
            id: ISSUES_TAB_ID,
            label: locConstants.tableDesigner.issuesTabHeader(issueCount),
            content: <DesignerIssuesList />,
        }),
        [issueCount],
    );
    const customTabs = useMemo(() => [issuesTab], [issuesTab]);

    return (
        <DefinitionPanel
            ref={actions.definitionPaneRef}
            defaultSize={0}
            scriptTab={{
                value: script,
                language: "sql",
                themeKind,
                openInEditor: actions.scriptAsCreate,
                copyToClipboard: actions.copyScriptAsCreateToClipboard,
            }}
            customTabs={customTabs}
            activeTab={ui.resultTab}
            setActiveTab={actions.setResultTab}
            onPanelVisibilityChange={actions.setResultPaneVisible}
        />
    );
};
