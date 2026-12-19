/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext } from "react";
import { makeStyles } from "@fluentui/react-components";
import { FormField } from "../../../common/forms/form.component";
import {
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    IConnectionDialogProfile,
} from "../../../../sharedInterfaces/connectionDialog";
import { ConnectionDialogContext } from "../connectionDialogStateProvider";
import { useConnectionDialogSelector } from "../connectionDialogSelector";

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
                    <FormField<
                        IConnectionDialogProfile,
                        ConnectionDialogFormState,
                        ConnectionDialogFormItemSpec,
                        ConnectionDialogContextProps
                    >
                        key={field}
                        context={context}
                        formState={formState}
                        // The account picker above the explorer already offers sign-in.
                        component={
                            component.actionButtons
                                ? { ...component, actionButtons: [] }
                                : component
                        }
                        idx={0}
                        props={{ orientation: "horizontal" }}
                        componentProps={disabled.includes(field) ? { disabled: true } : undefined}
                    />
                );
            })}
        </div>
    );
};
