/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Checkbox, makeStyles, mergeClasses, shorthands, useId } from "@fluentui/react-components";
import { memo, useEffect, useState } from "react";
import { CheckBoxProperties, DesignerEditType } from "../../../sharedInterfaces/tableDesigner";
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

const useStyles = makeStyles({
    compact: {
        display: "flex",
        justifyContent: "center",
        "& .fui-Checkbox__indicator": {
            margin: "4px",
        },
    },
    invalid: {
        "& .fui-Checkbox__indicator": {
            ...shorthands.borderColor(
                "var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground))",
            ),
        },
    },
});

export type DesignerCheckboxProps = DesignerFieldProps<CheckBoxProperties>;

export const DesignerCheckbox = memo(function DesignerCheckbox({
    definition,
    model,
    path,
    area,
    variant,
    ariaLabel,
}: DesignerCheckboxProps) {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const message = useFieldMessage(path);
    const register = useFieldRegistration(area, path);
    const controlId = useId("td-checkbox");
    const messageId = `${controlId}-message`;

    // Shows the new value at once; the extension's response confirms or replaces it.
    const [checked, setChecked] = useState(!!model?.checked);
    useEffect(() => {
        setChecked(!!model?.checked);
    }, [model?.checked]);
    // A rejected edit leaves the model unchanged, so restore the shown value.
    useEffect(() => {
        if (message?.source === "edit") {
            setChecked(!!model?.checked);
        }
    }, [message, model?.checked]);

    const title = getComponentTitle(definition) ?? "";
    const enabled = isComponentEnabled(model, definition);
    const invalid = message?.severity === "error";

    const checkbox = (
        <Checkbox
            ref={register}
            id={controlId}
            className={mergeClasses(invalid && classes.invalid)}
            checked={checked}
            disabled={!enabled}
            aria-label={variant === "form" ? undefined : (ariaLabel ?? title)}
            aria-invalid={invalid || undefined}
            aria-describedby={message ? messageId : undefined}
            onChange={(_event, data) => {
                const next = !!data.checked;
                setChecked(next);
                void actions.processTableEdit({
                    path,
                    value: next,
                    type: DesignerEditType.Update,
                    source: editSource(area),
                });
            }}
        />
    );

    if (variant !== "form") {
        return (
            <div className={classes.compact}>
                <WithMessageTooltip message={message} messageId={messageId}>
                    {checkbox}
                </WithMessageTooltip>
            </div>
        );
    }

    return (
        <DesignerFormRow
            label={title}
            description={definition.description}
            controlId={controlId}
            message={message}
            messageId={messageId}>
            {checkbox}
        </DesignerFormRow>
    );
}, areFieldPropsEqual);
