/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Input, Textarea, useId } from "@fluentui/react-components";
import { CSSProperties, KeyboardEvent, memo, useEffect, useRef, useState } from "react";
import {
    DesignerEditType,
    InputBoxProperties,
    InputType,
} from "../../../sharedInterfaces/tableDesigner";
import {
    DesignerFieldProps,
    DesignerFormRow,
    WithMessageTooltip,
    areFieldPropsEqual,
    compactEditorClass,
    editSource,
    useCompactEditorStyles,
    useFieldMessage,
    useFieldRegistration,
} from "./designerField";
import { getComponentTitle, isComponentEnabled } from "./designerUtils";
import { useTableDesignerActions } from "./tableDesignerStateProvider";

export interface DesignerInputBoxProps extends DesignerFieldProps<InputBoxProperties> {
    multiline?: boolean;
}

/** The title variant grows with its text, like a heading. */
const sizeToContent = { fieldSizing: "content" } as CSSProperties;

/**
 * Text editor for a property. Keeps what the user types until they leave the editor or press
 * Enter, then sends one edit. Escape restores the current value.
 */
export const DesignerInputBox = memo(function DesignerInputBox({
    definition,
    model,
    path,
    area,
    variant,
    ariaLabel,
    multiline = false,
}: DesignerInputBoxProps) {
    const actions = useTableDesignerActions();
    const fieldMessage = useFieldMessage(path);
    const register = useFieldRegistration(area, path);
    const compactClasses = useCompactEditorStyles();
    const controlId = useId("td-input");
    const messageId = `${controlId}-message`;

    const modelValue = model?.value ?? "";
    const [value, setValue] = useState(modelValue);
    // True while the editor holds text the user typed and has not committed. Only that text is
    // protected from updates and sent on blur. Rows are keyed by position, so after a move or
    // removal the same editor can show a different row; its untouched text must follow.
    const isDirtyRef = useRef(false);
    // The value most recently sent, so Enter followed by blur sends one edit.
    const sentValueRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        sentValueRef.current = undefined;
        if (!isDirtyRef.current) {
            setValue(modelValue);
        }
    }, [modelValue]);

    // A rejected edit stays visible while its value is in the editor. After Escape restores the
    // current value, the message no longer applies.
    const message =
        fieldMessage?.source === "edit" && value === modelValue ? undefined : fieldMessage;

    const title = getComponentTitle(definition) ?? "";
    const enabled = isComponentEnabled(model, definition);
    const inputType =
        (model?.inputType ?? (definition.componentProperties as InputBoxProperties).inputType) ===
        InputType.Number
            ? "number"
            : "text";
    const invalid = message?.severity === "error";

    const onChange = (next: string) => {
        isDirtyRef.current = true;
        setValue(next);
    };

    const commit = () => {
        if (!isDirtyRef.current) {
            return;
        }
        isDirtyRef.current = false;
        if (value === modelValue || value === sentValueRef.current) {
            return;
        }
        sentValueRef.current = value;
        void actions.processTableEdit({
            path,
            value,
            type: DesignerEditType.Update,
            source: editSource(area),
        });
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (event.key === "Escape" && value !== modelValue) {
            event.stopPropagation();
            isDirtyRef.current = false;
            setValue(modelValue);
        } else if (event.key === "Enter" && !multiline) {
            commit();
        }
    };

    if (variant !== "form") {
        return (
            <WithMessageTooltip message={message} messageId={messageId}>
                <input
                    ref={register}
                    className={compactEditorClass(compactClasses, variant, message)}
                    style={variant === "title" ? sizeToContent : undefined}
                    type={inputType}
                    value={value}
                    disabled={!enabled}
                    aria-label={ariaLabel ?? title}
                    aria-invalid={invalid || undefined}
                    aria-describedby={message ? messageId : undefined}
                    spellCheck={false}
                    onChange={(event) => onChange(event.target.value)}
                    onBlur={commit}
                    onKeyDown={onKeyDown}
                />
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
            {multiline ? (
                <Textarea
                    ref={register}
                    id={controlId}
                    size="small"
                    resize="vertical"
                    value={value}
                    disabled={!enabled}
                    aria-invalid={invalid || undefined}
                    aria-describedby={message ? messageId : undefined}
                    onChange={(_event, data) => onChange(data.value)}
                    onBlur={commit}
                    onKeyDown={onKeyDown}
                />
            ) : (
                <Input
                    ref={register}
                    id={controlId}
                    size="small"
                    type={inputType}
                    value={value}
                    disabled={!enabled}
                    aria-invalid={invalid || undefined}
                    aria-describedby={message ? messageId : undefined}
                    spellCheck={false}
                    onChange={(_event, data) => onChange(data.value)}
                    onBlur={commit}
                    onKeyDown={onKeyDown}
                />
            )}
        </DesignerFormRow>
    );
}, areFieldPropsEqual);
