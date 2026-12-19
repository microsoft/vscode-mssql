/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext } from "react";
import { makeStyles } from "@fluentui/react-components";
import { MemoFormField } from "../../../common/forms/form.component";
import {
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    IConnectionDialogProfile,
} from "../../../../sharedInterfaces/connectionDialog";
import { ConnectionDialogContext } from "../connectionDialogStateProvider";
import { useConnectionDialogSelector } from "../connectionDialogSelector";

const DISABLED_PROPS = { disabled: true };
const FIELD_PROPS = { orientation: "horizontal" } as const;

/** The spec without its action buttons, kept per spec so the memoized field can skip renders. */
const withoutActionButtons = new WeakMap<
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormItemSpec
>();
function stripActionButtons(component: ConnectionDialogFormItemSpec): ConnectionDialogFormItemSpec {
    if (!component.actionButtons) {
        return component;
    }
    let stripped = withoutActionButtons.get(component);
    if (!stripped) {
        stripped = { ...component, actionButtons: [] };
        withoutActionButtons.set(component, stripped);
    }
    return stripped;
}

const useStyles = makeStyles({
    fields: {
        marginTop: "16px",
    },
});

/**
 * The connection fields under the Azure or Fabric explorer, laid out like the main form.
 * Shown once a database is picked.
 */
export const BrowseConnectionFields = ({
    include,
    disabled = [],
}: {
    /** Which main options to show, in form order. */
    include: (field: keyof IConnectionDialogProfile) => boolean;
    /** Fields shown read-only. */
    disabled?: (keyof IConnectionDialogProfile)[];
}) => {
    const styles = useStyles();
    const context = useContext(ConnectionDialogContext);
    const formState = useConnectionDialogSelector((s) => s.formState);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const mainOptions = useConnectionDialogSelector((s) => s.connectionComponents.mainOptions);

    if (!context || !formState.server) {
        return undefined;
    }

    return (
        <div className={styles.fields}>
            {mainOptions.filter(include).map((field) => {
                const component = formComponents[field];
                if (component?.hidden !== false) {
                    return undefined;
                }
                return (
                    <MemoFormField<
                        IConnectionDialogProfile,
                        ConnectionDialogFormState,
                        ConnectionDialogFormItemSpec,
                        ConnectionDialogContextProps
                    >
                        key={field}
                        context={context}
                        formState={formState}
                        // The account picker above the explorer already offers sign-in.
                        component={stripActionButtons(component)}
                        idx={0}
                        props={FIELD_PROPS}
                        componentProps={disabled.includes(field) ? DISABLED_PROPS : undefined}
                    />
                );
            })}
        </div>
    );
};
