/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { InfoLabel, Tooltip, makeStyles, mergeClasses } from "@fluentui/react-components";
import { ErrorCircle12Filled, Info12Regular, Warning12Filled } from "@fluentui/react-icons";
import { ReactElement, ReactNode, useCallback, useRef } from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { isPathPrefix, pathKey } from "./designerUtils";
import { DesignerArea, useTableDesignerActions } from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

/**
 * form: label and editor on one row, message under the editor.
 * grid: editor only, for table cells. Messages show in a tooltip.
 * title: like grid, in heading type and sized to its text, for the table name.
 * crumb: like grid, in small type and sized to its text, for the schema in the breadcrumb.
 */
export type DesignerFieldVariant = "form" | "grid" | "title" | "crumb";

export interface DesignerFieldProps<TModel> {
    definition: designer.DesignerDataPropertyInfo;
    model: TModel;
    path: designer.DesignerPropertyPath;
    area: DesignerArea;
    variant: DesignerFieldVariant;
    /** Accessible name when no label is shown. Defaults to the property title. */
    ariaLabel?: string;
}

export interface FieldMessage {
    severity: designer.DesignerIssueSeverity;
    text: string;
    /** "edit": the last edit to this property was rejected. "issue": a validation issue. */
    source: "edit" | "issue";
    /** For "edit" messages, identifies the rejected edit. */
    editErrorId?: number;
}

/**
 * Compares field props by value for the path, so a new path array with the same segments does
 * not cause a render.
 */
export function areFieldPropsEqual<T extends { path: designer.DesignerPropertyPath }>(
    previous: Readonly<T>,
    next: Readonly<T>,
): boolean {
    for (const key of Object.keys(next) as (keyof T)[]) {
        if (key === "path") {
            if (pathKey(previous.path) !== pathKey(next.path)) {
                return false;
            }
        } else if (previous[key] !== next[key]) {
            return false;
        }
    }
    return Object.keys(previous).length === Object.keys(next).length;
}

function samePath(a: designer.DesignerPropertyPath, b: designer.DesignerPropertyPath): boolean {
    return a.length === b.length && isPathPrefix(a, b);
}

/**
 * The message to show on the editor for `path`: a rejected edit first, then the most severe issue.
 */
export function useFieldMessage(path: designer.DesignerPropertyPath): FieldMessage | undefined {
    return useTableDesignerSlice((state) => {
        const editError = state.editError;
        if (editError && samePath(editError.path, path)) {
            return {
                severity: "error",
                text: editError.message,
                source: "edit",
                editErrorId: editError.id,
            } as FieldMessage;
        }
        const matching = (state.issues ?? []).filter(
            (issue) => issue.propertyPath && samePath(issue.propertyPath, path),
        );
        if (matching.length === 0) {
            return undefined;
        }
        const severity: designer.DesignerIssueSeverity = matching.some(
            (issue) => issue.severity !== "warning" && issue.severity !== "information",
        )
            ? "error"
            : matching.some((issue) => issue.severity === "warning")
              ? "warning"
              : "information";
        return {
            severity,
            text: matching.map((issue) => issue.description).join("\n"),
            source: "issue",
        } as FieldMessage;
    });
}

/** Registers the editor element so navigation can find and focus it. */
export function useFieldRegistration(
    area: DesignerArea,
    path: designer.DesignerPropertyPath,
): (element: unknown) => void {
    const actions = useTableDesignerActions();
    const pathRef = useRef(path);
    pathRef.current = path;
    const key = pathKey(path);
    // Depends on the path's value (key), not on the array's identity.
    return useCallback(
        (element: unknown) => actions.registerField(area, pathRef.current, element),
        [actions, area, key],
    );
}

export function editSource(area: DesignerArea): designer.DesignerUIArea {
    return area === "properties" ? "PropertiesView" : "TabsView";
}

const useStyles = makeStyles({
    formRow: {
        display: "grid",
        gridTemplateColumns: "minmax(110px, 38%) minmax(0, 1fr)",
        columnGap: "12px",
        alignItems: "start",
        minHeight: "28px",
    },
    formLabel: {
        paddingTop: "5px",
        minWidth: 0,
        overflowWrap: "anywhere",
        color: "var(--vscode-descriptionForeground)",
    },
    formControl: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
    },
    message: {
        display: "flex",
        alignItems: "flex-start",
        gap: "4px",
        fontSize: "12px",
        lineHeight: "16px",
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
    },
    messageIcon: {
        flexShrink: 0,
        marginTop: "2px",
    },
    error: {
        color: "var(--vscode-errorForeground)",
    },
    warning: {
        color: "var(--vscode-editorWarning-foreground)",
    },
    information: {
        color: "var(--vscode-descriptionForeground)",
    },
});

const inputBorder = "var(--vscode-input-border, var(--vscode-panel-border))";
const errorBorder = "var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground))";
const warningBorder =
    "var(--vscode-inputValidation-warningBorder, var(--vscode-editorWarning-foreground))";
const outline = (color: string) => `inset 0 0 0 1px ${color}`;

/**
 * Editors in grid cells look like plain text until hovered or focused. Outlines are drawn with
 * box-shadow because the shared webview CSS removes borders from focused inputs.
 */
export const useCompactEditorStyles = makeStyles({
    editor: {
        width: "100%",
        minWidth: 0,
        boxSizing: "border-box",
        height: "24px",
        padding: "0 6px",
        border: "none",
        borderRadius: "4px",
        backgroundColor: "transparent",
        boxShadow: "none",
        color: "var(--vscode-input-foreground, var(--vscode-foreground))",
        fontFamily: "inherit",
        fontSize: "13px",
        outline: "none",
        ":hover:not(:disabled)": {
            boxShadow: outline(inputBorder),
            backgroundColor: "var(--vscode-input-background)",
        },
        ":focus": {
            boxShadow: outline("var(--vscode-focusBorder)"),
            backgroundColor: "var(--vscode-input-background)",
        },
        ":disabled": {
            color: "var(--vscode-disabledForeground)",
            cursor: "default",
        },
        "::placeholder": {
            color: "var(--vscode-input-placeholderForeground)",
        },
    },
    title: {
        height: "30px",
        minWidth: "120px",
        maxWidth: "100%",
        width: "auto",
        fontSize: "18px",
        fontWeight: 600,
        color: "var(--vscode-foreground)",
    },
    error: {
        boxShadow: outline(errorBorder),
        ":hover:not(:disabled)": {
            boxShadow: outline(errorBorder),
        },
        ":focus": {
            boxShadow: outline(errorBorder),
        },
    },
    warning: {
        boxShadow: outline(warningBorder),
    },
});

export function compactEditorClass(
    classes: ReturnType<typeof useCompactEditorStyles>,
    variant: DesignerFieldVariant,
    message: FieldMessage | undefined,
): string {
    return mergeClasses(
        classes.editor,
        variant === "title" && classes.title,
        message?.severity === "error" && classes.error,
        message?.severity === "warning" && classes.warning,
    );
}

function messageColorClass(
    classes: ReturnType<typeof useStyles>,
    severity: designer.DesignerIssueSeverity,
): string {
    if (severity === "warning") {
        return classes.warning;
    }
    if (severity === "information") {
        return classes.information;
    }
    return classes.error;
}

export function MessageIcon({
    severity,
    className,
}: {
    severity: designer.DesignerIssueSeverity;
    className?: string;
}) {
    if (severity === "warning") {
        return <Warning12Filled className={className} aria-hidden />;
    }
    if (severity === "information") {
        return <Info12Regular className={className} aria-hidden />;
    }
    return <ErrorCircle12Filled className={className} aria-hidden />;
}

export function FieldMessageText({ message, id }: { message: FieldMessage; id?: string }) {
    const classes = useStyles();
    return (
        <div
            id={id}
            className={mergeClasses(classes.message, messageColorClass(classes, message.severity))}
            role={message.severity === "error" ? "alert" : undefined}>
            <MessageIcon severity={message.severity} className={classes.messageIcon} />
            <span>{message.text}</span>
        </div>
    );
}

/**
 * Label, editor, and message for the form variant.
 */
export function DesignerFormRow({
    label,
    description,
    controlId,
    labelId,
    message,
    messageId,
    children,
}: {
    label: string;
    description?: string;
    controlId?: string;
    labelId?: string;
    message?: FieldMessage;
    messageId?: string;
    children: ReactNode;
}) {
    const classes = useStyles();
    return (
        <div className={classes.formRow}>
            <InfoLabel
                className={classes.formLabel}
                size="small"
                htmlFor={controlId}
                id={labelId}
                info={description}>
                {label}
            </InfoLabel>
            <div className={classes.formControl}>
                {children}
                {message && <FieldMessageText message={message} id={messageId} />}
            </div>
        </div>
    );
}

const useHiddenStyles = makeStyles({
    visuallyHidden: {
        position: "absolute",
        width: "1px",
        height: "1px",
        overflow: "hidden",
        clipPath: "inset(50%)",
        whiteSpace: "nowrap",
    },
});

/**
 * Shows the message in a tooltip on hover and focus, for editors without room for text.
 * Screen readers get the same text through `messageId`, which the editor should reference
 * with aria-describedby.
 */
export function WithMessageTooltip({
    message,
    messageId,
    children,
}: {
    message: FieldMessage | undefined;
    messageId: string;
    children: ReactElement;
}) {
    const classes = useHiddenStyles();
    if (!message) {
        return children;
    }
    return (
        <>
            <Tooltip content={message.text} relationship="inaccessible" positioning="below-start">
                {children}
            </Tooltip>
            <span id={messageId} className={classes.visuallyHidden}>
                {message.text}
            </span>
        </>
    );
}
