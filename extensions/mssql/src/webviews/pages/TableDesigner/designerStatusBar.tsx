/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, Link, makeStyles } from "@fluentui/react-components";
import { Dismiss12Regular, ErrorCircle16Filled } from "@fluentui/react-icons";
import { locConstants } from "../../common/locConstants";
import { describePath } from "./designerUtils";
import { useTableDesignerActions, useTableDesignerUi } from "./tableDesignerStateProvider";
import { useTableDesignerSelector, useTableDesignerSlice } from "./tableDesignerSelector";

const errorColor = "var(--vscode-errorForeground)";

const useStyles = makeStyles({
    root: {
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        margin: "0 16px 8px 16px",
        padding: "6px 6px 6px 10px",
        borderRadius: "4px",
        borderLeft: `3px solid ${errorColor}`,
        backgroundColor: `color-mix(in srgb, ${errorColor} 10%, transparent)`,
        fontSize: "12px",
        lineHeight: "18px",
        flexShrink: 0,
    },
    icon: {
        flexShrink: 0,
        marginTop: "1px",
        color: errorColor,
    },
    text: {
        flex: 1,
        minWidth: 0,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
    },
    title: {
        fontWeight: 600,
        marginRight: "6px",
    },
    link: {
        flexShrink: 0,
        fontSize: "12px",
    },
    dismiss: {
        minWidth: "20px",
        height: "20px",
        flexShrink: 0,
    },
});

/**
 * Reports an edit that was not applied. Validation issues show on the fields, the grid, and
 * the issue count in the header instead.
 */
export const DesignerStatusBar = () => {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const ui = useTableDesignerUi();
    const editError = useTableDesignerSlice((state) => state.editError);
    const location = useTableDesignerSelector((state) =>
        state.editError
            ? describePath(state.view, state.model, state.editError.path).join(" › ")
            : "",
    );

    if (!editError || ui.dismissedEditErrorId === editError.id) {
        return undefined;
    }

    const title =
        editError.kind === "inputValidation"
            ? location
                ? locConstants.tableDesigner.invalidValueFor(location)
                : locConstants.tableDesigner.invalidValue
            : locConstants.tableDesigner.changeNotApplied;

    return (
        <div className={classes.root} role="alert">
            <ErrorCircle16Filled className={classes.icon} aria-hidden />
            <div className={classes.text}>
                <span className={classes.title}>{title}</span>
                {editError.message}
            </div>
            {editError.path.length > 0 && (
                <Link
                    as="button"
                    className={classes.link}
                    onClick={() => actions.navigateToPath(editError.path)}>
                    {locConstants.tableDesigner.goToProperty}
                </Link>
            )}
            <Button
                className={classes.dismiss}
                appearance="transparent"
                size="small"
                icon={<Dismiss12Regular />}
                title={locConstants.common.dismiss}
                aria-label={locConstants.common.dismiss}
                onClick={() => actions.dismissEditError(editError.id)}
            />
        </div>
    );
};
