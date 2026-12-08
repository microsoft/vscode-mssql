/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Spinner, ToggleButton, makeStyles, mergeClasses } from "@fluentui/react-components";
import {
    ChevronRight12Regular,
    ErrorCircle16Filled,
    Table20Regular,
    Warning16Filled,
} from "@fluentui/react-icons";
import { useEffect, useMemo, useState } from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { CodeDefinitionIcon16Regular } from "../../common/icons/fluentIcons";
import { locConstants } from "../../common/locConstants";
import { DesignerChangesPreviewButton } from "./designerChangesPreviewButton";
import { DesignerDropdown } from "./designerDropdown";
import { DesignerInputBox } from "./designerInputBox";
import { countIssues, sortSchemas } from "./designerUtils";
import {
    usePendingEditCount,
    useTableDesignerActions,
    useTableDesignerUi,
} from "./tableDesignerStateProvider";
import { useTableDesignerSelector, useTableDesignerSlice } from "./tableDesignerSelector";

const PENDING_INDICATOR_DELAY_MS = 300;
const NAME_PATH: designer.DesignerPropertyPath = [designer.TableProperty.Name];
const SCHEMA_PATH: designer.DesignerPropertyPath = [designer.TableProperty.Schema];

const useStyles = makeStyles({
    root: {
        display: "flex",
        alignItems: "center",
        gap: "16px",
        padding: "12px 16px 8px 16px",
        flexWrap: "wrap",
        flexShrink: 0,
    },
    identity: {
        display: "flex",
        alignItems: "center",
        gap: "10px",
        minWidth: 0,
        flex: "1 1 320px",
    },
    icon: {
        flexShrink: 0,
        color: "var(--vscode-descriptionForeground)",
    },
    titleBlock: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
    },
    breadcrumb: {
        display: "flex",
        alignItems: "center",
        minWidth: 0,
        height: "20px",
        fontSize: "12px",
        color: "var(--vscode-descriptionForeground)",
    },
    crumb: {
        display: "flex",
        alignItems: "center",
        minWidth: 0,
    },
    crumbText: {
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    crumbSeparator: {
        flexShrink: 0,
        margin: "0 2px",
        opacity: 0.7,
    },
    nameEditor: {
        display: "flex",
        minWidth: 0,
        // Line the text up with the breadcrumb; the editor has inner padding.
        marginLeft: "-6px",
    },
    actions: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        marginLeft: "auto",
    },
    status: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        color: "var(--vscode-descriptionForeground)",
        fontSize: "12px",
        whiteSpace: "nowrap",
    },
    dirtyDot: {
        width: "6px",
        height: "6px",
        borderRadius: "50%",
        backgroundColor: "var(--vscode-editorWarning-foreground, var(--vscode-foreground))",
    },
    spinner: {
        // Own layer, so the animation does not repaint the rest of the page.
        willChange: "transform",
        contain: "paint",
    },
    pill: {
        display: "flex",
        alignItems: "center",
        gap: "4px",
        height: "24px",
        padding: "0 10px",
        borderRadius: "12px",
        border: "none",
        fontFamily: "inherit",
        fontSize: "12px",
        cursor: "pointer",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    errorPill: {
        color: "var(--vscode-errorForeground)",
        backgroundColor: "color-mix(in srgb, var(--vscode-errorForeground) 14%, transparent)",
        ":hover": {
            backgroundColor: "color-mix(in srgb, var(--vscode-errorForeground) 22%, transparent)",
        },
    },
    warningPill: {
        color: "var(--vscode-editorWarning-foreground)",
        backgroundColor:
            "color-mix(in srgb, var(--vscode-editorWarning-foreground) 14%, transparent)",
        ":hover": {
            backgroundColor:
                "color-mix(in srgb, var(--vscode-editorWarning-foreground) 22%, transparent)",
        },
    },
});

/**
 * Table identity (schema, name, server and database) and the designer's main actions.
 */
export const DesignerHeader = () => {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const ui = useTableDesignerUi();
    const pendingEdits = usePendingEditCount();
    const nameModel = useTableDesignerSlice(
        (state) => state.model?.[designer.TableProperty.Name] as designer.InputBoxProperties,
    );
    const schemaModel = useTableDesignerSlice(
        (state) => state.model?.[designer.TableProperty.Schema] as designer.DropDownProperties,
    );
    const hasUnpublishedChanges = useTableDesignerSelector(
        (state) => !!state.hasUnpublishedChanges,
    );
    const isNewTable = useTableDesignerSelector((state) => !!state.tableInfo?.isNewTable);
    const server = useTableDesignerSelector((state) => state.tableInfo?.server as string);
    const database = useTableDesignerSelector((state) => state.tableInfo?.database as string);
    const locationParts = useMemo(
        () => [server, database].filter((part): part is string => !!part),
        [server, database],
    );
    const location = locationParts.join(" › ");
    const counts = useTableDesignerSlice((state) => countIssues(state.issues));

    const nameTitle = locConstants.tableDesigner.tableName;
    const schemaTitle = locConstants.tableDesigner.schema;
    const nameDefinition = useMemo<designer.DesignerDataPropertyInfo>(
        () => ({
            propertyName: designer.TableProperty.Name,
            componentType: "input",
            componentProperties: { title: nameTitle },
        }),
        [nameTitle],
    );
    const schemaDefinition = useMemo<designer.DesignerDataPropertyInfo>(
        () => ({
            propertyName: designer.TableProperty.Schema,
            componentType: "dropdown",
            componentProperties: { title: schemaTitle },
        }),
        [schemaTitle],
    );

    // A new table starts with a placeholder name; put the cursor there.
    useEffect(() => {
        if (isNewTable) {
            actions.focusPath("main", NAME_PATH);
        }
    }, [actions, isNewTable]);

    // Most edits finish quickly; show progress only for slow ones, to avoid flicker.
    const hasPendingEdits = pendingEdits > 0;
    const [showPending, setShowPending] = useState(false);
    useEffect(() => {
        if (!hasPendingEdits) {
            setShowPending(false);
            return;
        }
        const timer = setTimeout(() => setShowPending(true), PENDING_INDICATOR_DELAY_MS);
        return () => clearTimeout(timer);
    }, [hasPendingEdits]);

    const isDefinitionVisible = ui.isResultPaneVisible && ui.resultTab === "script";

    const issuePill =
        counts.errors > 0
            ? {
                  className: classes.errorPill,
                  icon: <ErrorCircle16Filled />,
                  label:
                      counts.errors === 1
                          ? locConstants.tableDesigner.oneError
                          : locConstants.tableDesigner.errorCount(counts.errors),
                  title:
                      counts.errors === 1
                          ? locConstants.tableDesigner.fixErrorBeforePublishing
                          : locConstants.tableDesigner.fixErrorsBeforePublishing(counts.errors),
              }
            : counts.warnings > 0
              ? {
                    className: classes.warningPill,
                    icon: <Warning16Filled />,
                    label:
                        counts.warnings === 1
                            ? locConstants.tableDesigner.oneWarning
                            : locConstants.tableDesigner.warningCount(counts.warnings),
                    title: locConstants.tableDesigner.showIssues,
                }
              : undefined;

    return (
        <header className={classes.root}>
            <div className={classes.identity}>
                <Table20Regular className={classes.icon} aria-hidden />
                <div className={classes.titleBlock}>
                    {/* server › database › schema, with the schema editable in place */}
                    <nav className={classes.breadcrumb} aria-label={location}>
                        {locationParts.map((part, index) => (
                            <span key={index} className={classes.crumb}>
                                <span className={classes.crumbText}>{part}</span>
                                <ChevronRight12Regular
                                    className={classes.crumbSeparator}
                                    aria-hidden
                                />
                            </span>
                        ))}
                        {schemaModel && (
                            <DesignerDropdown
                                definition={schemaDefinition}
                                model={schemaModel}
                                path={SCHEMA_PATH}
                                area="main"
                                variant="crumb"
                                orderOptions={sortSchemas}
                            />
                        )}
                    </nav>
                    <div className={classes.nameEditor}>
                        {nameModel && (
                            <DesignerInputBox
                                definition={nameDefinition}
                                model={nameModel}
                                path={NAME_PATH}
                                area="main"
                                variant="title"
                            />
                        )}
                    </div>
                </div>
            </div>
            <div className={classes.actions}>
                <span className={classes.status} role="status">
                    {showPending ? (
                        <>
                            <Spinner size="extra-tiny" className={classes.spinner} />
                            {locConstants.tableDesigner.applyingChanges}
                        </>
                    ) : hasUnpublishedChanges ? (
                        <>
                            <span className={classes.dirtyDot} aria-hidden />
                            {locConstants.tableDesigner.unsavedChanges}
                        </>
                    ) : undefined}
                </span>
                {issuePill && (
                    <button
                        type="button"
                        className={mergeClasses(classes.pill, issuePill.className)}
                        title={issuePill.title}
                        onClick={() => actions.showResultPane("issues")}>
                        {issuePill.icon}
                        {issuePill.label}
                    </button>
                )}
                <ToggleButton
                    size="small"
                    appearance="subtle"
                    icon={<CodeDefinitionIcon16Regular />}
                    checked={isDefinitionVisible}
                    title={
                        isDefinitionVisible
                            ? locConstants.schemaDesigner.hideDefinition
                            : locConstants.schemaDesigner.showDefinition
                    }
                    onClick={() => actions.toggleScriptPane()}>
                    {locConstants.schemaDesigner.definition}
                </ToggleButton>
                <DesignerChangesPreviewButton />
            </div>
        </header>
    );
};
