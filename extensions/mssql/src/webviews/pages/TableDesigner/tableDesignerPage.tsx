/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { ErrorDialog } from "../../common/errorDialog";
import { LoadingLog } from "../../common/loadingLog";
import { locConstants } from "../../common/locConstants";
import { DesignerHeader } from "./designerHeader";
import { DesignerMainPane } from "./designerMainPane";
import { DesignerPropertiesPane } from "./designerPropertiesPane";
import { DesignerResultPane } from "./designerResultPane";
import { DesignerStatusBar } from "./designerStatusBar";
import { useTableDesignerActions, useTableDesignerUi } from "./tableDesignerStateProvider";
import { useTableDesignerSelector } from "./tableDesignerSelector";

const useStyles = makeStyles({
    root: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
    },
    loading: {
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        height: "100%",
        width: "100%",
        flexDirection: "column",
    },
    body: {
        flex: 1,
        minHeight: 0,
    },
    verticalHandle: {
        width: "4px",
        marginLeft: "-2px",
        marginRight: "-1px",
        borderLeft: "1px solid var(--vscode-panel-border)",
        zIndex: 1,
        ":hover": {
            backgroundColor: "var(--vscode-focusBorder)",
        },
        "&[data-resize-handle-state='drag']": {
            backgroundColor: "var(--vscode-focusBorder)",
        },
    },
    horizontalHandle: {
        height: "4px",
        marginTop: "-2px",
        marginBottom: "-1px",
        borderTop: "1px solid var(--vscode-panel-border)",
        zIndex: 1,
        ":hover": {
            backgroundColor: "var(--vscode-focusBorder)",
        },
        "&[data-resize-handle-state='drag']": {
            backgroundColor: "var(--vscode-focusBorder)",
        },
    },
});

const DesignerEditor = () => {
    const classes = useStyles();
    const ui = useTableDesignerUi();
    const showProperties = !!ui.properties;

    return (
        <>
            <DesignerHeader />
            <DesignerStatusBar />
            <div className={classes.body}>
                <PanelGroup direction="vertical">
                    <Panel defaultSize={100} minSize={20}>
                        <PanelGroup direction="horizontal">
                            <Panel id="td-main" order={1} defaultSize={68} minSize={25}>
                                <DesignerMainPane />
                            </Panel>
                            {showProperties && (
                                <>
                                    <PanelResizeHandle className={classes.verticalHandle} />
                                    <Panel
                                        id="td-properties"
                                        order={2}
                                        defaultSize={32}
                                        minSize={18}>
                                        <DesignerPropertiesPane />
                                    </Panel>
                                </>
                            )}
                        </PanelGroup>
                    </Panel>
                    <PanelResizeHandle className={classes.horizontalHandle} />
                    <DesignerResultPane />
                </PanelGroup>
            </div>
        </>
    );
};

export const TableDesigner = () => {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const initializeState = useTableDesignerSelector((s) => s?.apiState?.initializeState);
    const initializationError = useTableDesignerSelector((s) => s?.initializationError);
    const loadingMessages = useTableDesignerSelector((s) => s?.loadingMessages);

    return (
        <div className={classes.root}>
            {initializeState === designer.LoadState.Loading && (
                <div className={classes.loading}>
                    <LoadingLog messages={loadingMessages ?? []} minHeight="100%" />
                </div>
            )}
            {initializeState === designer.LoadState.Error && (
                <ErrorDialog
                    open
                    title={locConstants.tableDesigner.errorLoadingDesigner}
                    message={initializationError ?? ""}
                    retryLabel={locConstants.tableDesigner.retry}
                    onRetry={() => actions.initializeTableDesigner()}
                />
            )}
            {initializeState === designer.LoadState.Loaded && <DesignerEditor />}
        </div>
    );
};
