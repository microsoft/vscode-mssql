/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, Divider, makeStyles, mergeClasses, shorthands } from "@fluentui/react-components";
import { Database32Regular, Options16Regular } from "@fluentui/react-icons";
import { useEffect, useRef, useState } from "react";
import { ResizableBox } from "react-resizable";
import { ConnectionsListContainer } from "./connectionsListContainer";
import { ConnectionInfoFormContainer } from "./connectionPageContainer";
import { DialogPageShell } from "../../common/dialogPageShell";
import { ConnectButton } from "./components/connectButton.component";
import { locConstants } from "../../common/locConstants";
import { AdvancedOptionsDrawer } from "./components/advancedOptionsDrawer.component";
import { useConnectionDialogSelector } from "./connectionDialogSelector";

/** Wide enough for the Azure and Fabric browse explorer to sit in the form column. */
const CONNECTION_FORM_WIDTH = 900;

/** Narrower than this, the dialog scrolls sideways instead of squeezing the form. */
const CONNECTION_FORM_MIN_WIDTH = 600;

/**
 * Below this width the connections sidebar collapses, and above it the sidebar opens again, until
 * the user presses its toggle. A media query fires only when the width crosses it.
 */
const NARROW_DIALOG_QUERY = "(max-width: 899px)";

export const useStyles = makeStyles({
    root: {
        flexDirection: "row",
        display: "flex",
        height: "100%",
        width: "100%",
        maxWidth: "100%",
        maxHeight: "100%",
    },
    mainContainer: {
        ...shorthands.flex(1),
        // Lets the form's scroll area shrink below its content, so it scrolls sideways.
        minWidth: 0,
        height: "100%",
    },
    mruContainer: {
        position: "relative",
        height: "100%",
        width: "325px",
        // Border-box, so the padding does not push the footer below the bottom edge.
        boxSizing: "border-box",
        padding: "16px 12px",
        flexShrink: 0,
    },
    collapsedMruContainer: {
        paddingLeft: "4px",
        paddingRight: "4px",
    },
    footerSubtleButton: {
        fontWeight: 400,
    },
    mruPaneHandle: {
        position: "absolute",
        top: "0",
        left: "0",
        width: "10px",
        height: "100%",
        cursor: "ew-resize",
        zIndex: 1,
    },
});

export const ConnectionPage = () => {
    const classes = useStyles();
    const [isAdvancedDrawerOpen, setIsAdvancedDrawerOpen] = useState(false);
    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
        () => window.matchMedia(NARROW_DIALOG_QUERY).matches,
    );
    const userToggledSidebar = useRef(false);

    useEffect(() => {
        const query = window.matchMedia(NARROW_DIALOG_QUERY);
        const onChange = (event: MediaQueryListEvent) => {
            if (!userToggledSidebar.current) {
                setIsSidebarCollapsed(event.matches);
            }
        };
        query.addEventListener("change", onChange);
        return () => query.removeEventListener("change", onChange);
    }, []);
    const [sidebarWidth, setSidebarWidth] = useState(350);

    const isEditingConnection = useConnectionDialogSelector((s) => s.isEditingConnection);
    const editingConnectionDisplayName = useConnectionDialogSelector(
        (s) => s.editingConnectionDisplayName,
    );

    const title =
        isEditingConnection && editingConnectionDisplayName
            ? locConstants.connectionDialog.editDatabaseConnection(editingConnectionDisplayName)
            : locConstants.connectionDialog.connectToDatabase;

    return (
        <div className={classes.root}>
            <div className={classes.mainContainer}>
                <DialogPageShell
                    icon={<Database32Regular />}
                    title={title}
                    footerStart={
                        <Button
                            appearance="subtle"
                            icon={<Options16Regular />}
                            className={classes.footerSubtleButton}
                            onClick={() => {
                                setIsAdvancedDrawerOpen((prev) => !prev);
                            }}>
                            {locConstants.connectionDialog.advancedSettings}
                        </Button>
                    }
                    maxContentWidth={CONNECTION_FORM_WIDTH}
                    minContentWidth={CONNECTION_FORM_MIN_WIDTH}
                    contentAlign="start"
                    footerEnd={<ConnectButton form="connectionForm" />}>
                    <ConnectionInfoFormContainer />
                    <AdvancedOptionsDrawer
                        isAdvancedDrawerOpen={isAdvancedDrawerOpen}
                        setIsAdvancedDrawerOpen={setIsAdvancedDrawerOpen}
                    />
                </DialogPageShell>
            </div>
            <Divider
                style={{
                    width: "5px",
                    height: "100%",
                    flex: 0,
                }}
                vertical
            />
            <ResizableBox
                className={mergeClasses(
                    classes.mruContainer,
                    isSidebarCollapsed && classes.collapsedMruContainer,
                )}
                width={isSidebarCollapsed ? 32 : sidebarWidth}
                height={Infinity}
                maxConstraints={[isSidebarCollapsed ? 32 : 800, Infinity]}
                minConstraints={[isSidebarCollapsed ? 32 : 300, Infinity]}
                resizeHandles={isSidebarCollapsed ? [] : ["w"]}
                onResizeStop={(_event, { size }) => setSidebarWidth(size.width)}
                handle={<div className={classes.mruPaneHandle} />}>
                <ConnectionsListContainer
                    isCollapsed={isSidebarCollapsed}
                    onToggleCollapsed={() => {
                        // From now on the sidebar stays where the user puts it.
                        userToggledSidebar.current = true;
                        setIsSidebarCollapsed((prev) => !prev);
                    }}
                />
            </ResizableBox>
        </div>
    );
};
