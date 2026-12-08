/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Combobox,
    Option,
    makeStyles,
    mergeClasses,
    shorthands,
    useId,
} from "@fluentui/react-components";
import { KeyboardEvent, memo, useEffect, useMemo, useRef, useState } from "react";
import { DesignerEditType, DropDownProperties } from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import {
    DesignerFieldProps,
    DesignerFormRow,
    WithMessageTooltip,
    areFieldPropsEqual,
    editSource,
    useFieldMessage,
    useFieldRegistration,
} from "./designerField";
import { getComponentTitle, isComponentEnabled } from "./designerUtils";
import { useTableDesignerActions } from "./tableDesignerStateProvider";

/** Options rendered at once. Typing narrows longer lists. */
const MAX_RENDERED_OPTIONS = 200;
const inputBorder = "var(--vscode-input-border, var(--vscode-panel-border))";
const errorBorder = "var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground))";

const useStyles = makeStyles({
    form: {
        minWidth: 0,
        width: "100%",
    },
    // The shared webview CSS styles .fui-Combobox, so these rules go through a wrapper
    // to take precedence.
    compact: {
        width: "100%",
        minWidth: 0,
        "& .fui-Combobox": {
            minWidth: 0,
            width: "100%",
            boxSizing: "border-box",
            height: "24px",
            backgroundColor: "transparent",
            ...shorthands.borderColor("transparent"),
        },
        "& .fui-Combobox::after": {
            display: "none",
        },
        "& .fui-Combobox:hover": {
            ...shorthands.borderColor(inputBorder),
            backgroundColor: "var(--vscode-input-background)",
        },
        "& .fui-Combobox:focus-within": {
            backgroundColor: "var(--vscode-input-background)",
        },
        "& .fui-Combobox__input": {
            minWidth: 0,
            width: "100%",
            fontSize: "13px",
            paddingLeft: "6px",
        },
        // The arrow shows on hover and focus only. Grid rows also reveal it on row hover.
        "& .fui-Combobox__expandIcon": {
            opacity: 0,
        },
        "&:hover .fui-Combobox__expandIcon, &:focus-within .fui-Combobox__expandIcon": {
            opacity: 0.8,
        },
    },
    // A small, text-sized editor that sits in a breadcrumb.
    crumb: {
        width: "auto",
        "& .fui-Combobox": {
            width: "auto",
            height: "20px",
            minHeight: "20px",
            paddingRight: "2px",
            borderRadius: "4px",
        },
        "& .fui-Combobox__input": {
            width: "auto",
            minWidth: "24px",
            paddingLeft: "4px",
            fontSize: "12px",
            color: "var(--vscode-descriptionForeground)",
            fieldSizing: "content",
        } as Record<string, string | number>,
        "& .fui-Combobox__expandIcon": {
            fontSize: "12px",
        },
    },
    error: {
        "& .fui-Combobox": {
            ...shorthands.borderColor(errorBorder),
        },
        "& .fui-Combobox:hover": {
            ...shorthands.borderColor(errorBorder),
        },
    },
    listbox: {
        maxHeight: "320px",
    },
});

export interface DesignerDropdownProps extends DesignerFieldProps<DropDownProperties> {
    /** Custom option order. Options are sorted by name when omitted. */
    orderOptions?: (values: string[]) => string[];
}

function sortByName(values: string[]): string[] {
    return [...values].sort((a, b) => a.localeCompare(b));
}

/**
 * Drop-down editor for a property. Typing filters the options. When the property allows any
 * value (for example, a data type such as nvarchar(200)), the typed text is accepted as is.
 */
export const DesignerDropdown = memo(function DesignerDropdown({
    definition,
    model,
    path,
    area,
    variant,
    ariaLabel,
    orderOptions = sortByName,
}: DesignerDropdownProps) {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const message = useFieldMessage(path);
    const register = useFieldRegistration(area, path);
    const controlId = useId("td-dropdown");
    const messageId = `${controlId}-message`;

    const modelValue = model?.value ?? "";
    const isEditable =
        !!model?.isEditable || !!(definition.componentProperties as DropDownProperties).isEditable;
    const enabled = isComponentEnabled(model, definition);
    const title = getComponentTitle(definition) ?? "";
    const invalid = message?.severity === "error";

    const options = useMemo(() => orderOptions(model?.values ?? []), [model?.values, orderOptions]);

    const [text, setText] = useState(modelValue);
    // True while the user has typed text that is not committed. Typed text filters the options,
    // is protected from updates, and is committed on blur. Untouched text always follows the
    // model, because rows are keyed by position and can show a different row after a move.
    const [isFiltering, setIsFilteringState] = useState(false);
    const isFilteringRef = useRef(false);
    const setIsFiltering = (filtering: boolean) => {
        isFilteringRef.current = filtering;
        setIsFilteringState(filtering);
    };
    const [isOpen, setIsOpen] = useState(false);
    const sentValueRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        sentValueRef.current = undefined;
        if (!isFilteringRef.current) {
            setText(modelValue);
        }
    }, [modelValue]);

    const visibleOptions = useMemo(() => {
        const query = isFiltering ? text.trim().toLowerCase() : "";
        const matches = query
            ? options.filter((option) => option.toLowerCase().includes(query))
            : options;
        return {
            items: matches.slice(0, MAX_RENDERED_OPTIONS),
            truncated: matches.length > MAX_RENDERED_OPTIONS,
        };
    }, [options, text, isFiltering]);

    const commit = (next: string) => {
        if (next === modelValue || next === sentValueRef.current) {
            return;
        }
        sentValueRef.current = next;
        void actions.processTableEdit({
            path,
            value: next,
            type: DesignerEditType.Update,
            source: editSource(area),
        });
    };

    /** Accepts typed text when allowed; otherwise restores the current value. */
    const commitTypedText = () => {
        setIsFiltering(false);
        const typed = text.trim();
        const match = options.find((option) => option.toLowerCase() === typed.toLowerCase());
        if (match !== undefined) {
            setText(match);
            commit(match);
        } else if (isEditable && typed) {
            commit(typed);
        } else {
            setText(modelValue);
        }
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Escape" && !isOpen && text !== modelValue) {
            event.stopPropagation();
            setIsFiltering(false);
            setText(modelValue);
            return;
        }
        if (event.key !== "Enter" || !isFilteringRef.current) {
            return;
        }
        // With the list open, Enter selects the highlighted option. When no option starts with
        // the typed text there is nothing highlighted, so take the typed text.
        const typed = text.trim().toLowerCase();
        const hasPrefixMatch = options.some((option) => option.toLowerCase().startsWith(typed));
        const hasExactMatch = options.some((option) => option.toLowerCase() === typed);
        if (!isOpen || !hasPrefixMatch || hasExactMatch) {
            commitTypedText();
        }
    };

    const combobox = (
        <Combobox
            ref={register}
            id={controlId}
            size="small"
            className={variant === "form" ? classes.form : undefined}
            listbox={{ className: classes.listbox }}
            freeform={isEditable}
            value={text}
            selectedOptions={modelValue ? [modelValue] : []}
            disabled={!enabled}
            aria-label={variant === "form" ? undefined : (ariaLabel ?? title)}
            aria-invalid={invalid || undefined}
            aria-describedby={message ? messageId : undefined}
            onChange={(event) => {
                setText(event.target.value);
                setIsFiltering(true);
            }}
            onOpenChange={(_event, data) => setIsOpen(data.open)}
            onOptionSelect={(_event, data) => {
                if (data.optionValue === undefined) {
                    return;
                }
                setIsFiltering(false);
                setText(data.optionValue);
                commit(data.optionValue);
            }}
            onBlur={() => {
                if (isFilteringRef.current) {
                    commitTypedText();
                }
            }}
            onKeyDown={onKeyDown}>
            {visibleOptions.items.map((option) => (
                <Option key={option} value={option}>
                    {option}
                </Option>
            ))}
            {visibleOptions.items.length === 0 && !isEditable && (
                <Option key="__none" value="" disabled text="">
                    {locConstants.tableDesigner.noMatchingOptions}
                </Option>
            )}
            {visibleOptions.truncated && (
                <Option key="__more" value="" disabled text="">
                    {locConstants.tableDesigner.typeToSeeMoreOptions}
                </Option>
            )}
        </Combobox>
    );

    if (variant !== "form") {
        return (
            <WithMessageTooltip message={message} messageId={messageId}>
                <div
                    className={mergeClasses(
                        classes.compact,
                        variant === "crumb" && classes.crumb,
                        invalid && classes.error,
                    )}>
                    {combobox}
                </div>
            </WithMessageTooltip>
        );
    }

    return (
        <DesignerFormRow
            label={title}
            description={definition.description}
            controlId={controlId}
            message={message}
            messageId={messageId}>
            {combobox}
        </DesignerFormRow>
    );
}, areFieldPropsEqual);
