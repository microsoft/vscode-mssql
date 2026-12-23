/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { useContext } from "react";
import { fieldClassNames, makeStyles } from "@fluentui/react-components";
import { ConnectionDialogContext } from "./connectionDialogStateProvider";
import { useConnectionDialogSelector } from "./connectionDialogSelector";
import { DatabasePicker } from "./components/databasePicker.component";
import { MemoFormField } from "../../common/forms/form.component";
import {
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    IConnectionDialogProfile,
} from "../../../sharedInterfaces/connectionDialog";

const PORT_INPUT_WIDTH = "72px"; // Width of the port input box. Narrow since it only holds a port number
const DEFAULT_PORT_PLACEHOLDER = "1433";

/** Constant, so that the memoized port field does not render again on every keystroke. */
const portComponentProps = {
    placeholder: DEFAULT_PORT_PLACEHOLDER,
    style: {
        width: PORT_INPUT_WIDTH,
        minWidth: PORT_INPUT_WIDTH,
    },
};

const useStyles = makeStyles({
    serverPortRow: {
        display: "flex",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: "5px",
    },
    serverField: {
        flexGrow: 1,
        minWidth: 0,
    },
    // Calculate off of fluent's 33% width label column
    serverFieldLabelAlign: {
        gridTemplateColumns: "calc(33% + 40px) 1fr",
    },
    // Keeps the label beside the text field when a message shows below it.
    databaseField: {
        [`& .${fieldClassNames.label}`]: {
            alignSelf: "start",
        },
    },
    portField: {
        flexShrink: 0,
    },
    portFieldLayout: {
        [`& .${fieldClassNames.validationMessage}`]: {
            gridColumnStart: 2,
            width: PORT_INPUT_WIDTH,
        },
    },
});

/** One element for every render, so that the memoized field does not render again. */
const databasePicker = <DatabasePicker />;

export const ConnectionFormPage = () => {
    const styles = useStyles();
    const context = useContext(ConnectionDialogContext);
    const mainOptions = useConnectionDialogSelector((s) => s.connectionComponents.mainOptions);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const formState = useConnectionDialogSelector((s) => s.formState);

    if (context === undefined) {
        return undefined;
    }

    const renderFormField = (
        component: ConnectionDialogFormItemSpec,
        idx: number,
        opts?: {
            fieldClassName?: string;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            componentProps?: any;
            control?: React.ReactNode;
        },
    ) => (
        // Memoized: a keystroke renders only the field it changes.
        <MemoFormField<
            IConnectionDialogProfile,
            ConnectionDialogFormState,
            ConnectionDialogFormItemSpec,
            ConnectionDialogContextProps
        >
            key={idx}
            context={context}
            formState={formState}
            component={component}
            idx={idx}
            props={{ orientation: "horizontal", className: opts?.fieldClassName }}
            componentProps={opts?.componentProps}
            control={opts?.control}
        />
    );

    return (
        <div>
            {mainOptions.map((inputName, idx) => {
                // The port field is rendered inline to the right of the server field.
                if (inputName === "port") {
                    return undefined;
                }

                const component = formComponents[inputName as keyof IConnectionDialogProfile];
                if (component?.hidden !== false) {
                    return undefined;
                }

                if (inputName === "server") {
                    const portComponent = formComponents["port"];
                    if (portComponent?.hidden === false) {
                        return (
                            <div key={idx} className={styles.serverPortRow}>
                                <div className={styles.serverField}>
                                    {renderFormField(component, idx, {
                                        fieldClassName: styles.serverFieldLabelAlign,
                                    })}
                                </div>
                                <div className={styles.portField}>
                                    {renderFormField(portComponent, mainOptions.length, {
                                        fieldClassName: styles.portFieldLayout,
                                        componentProps: portComponentProps,
                                    })}
                                </div>
                            </div>
                        );
                    }
                }

                return renderFormField(
                    component,
                    idx,
                    inputName === "database"
                        ? { control: databasePicker, fieldClassName: styles.databaseField }
                        : undefined,
                );
            })}
        </div>
    );
};
