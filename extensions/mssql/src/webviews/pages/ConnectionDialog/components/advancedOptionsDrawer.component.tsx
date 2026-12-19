/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Accordion,
    AccordionHeader,
    AccordionItem,
    AccordionPanel,
    Button,
    DrawerBody,
    DrawerFooter,
    DrawerHeader,
    DrawerHeaderTitle,
    OverlayDrawer,
    SearchBox,
    makeStyles,
    mergeClasses,
} from "@fluentui/react-components";
import { Dismiss20Regular } from "@fluentui/react-icons";

import { locConstants } from "../../../common/locConstants";
import { useContext, useState } from "react";
import { MemoFormField } from "../../../common/forms/form.component";
import { ConnectionDialogContext } from "../connectionDialogStateProvider";
import { useConnectionDialogSelector } from "../connectionDialogSelector";
import {
    ConnectionComponentGroup,
    ConnectionDialogContextProps,
    ConnectionDialogFormItemSpec,
    ConnectionDialogFormState,
    IConnectionDialogProfile,
} from "../../../../sharedInterfaces/connectionDialog";
import { useCompactControlStyles } from "../compactControls.styles";

const useStyles = makeStyles({
    header: {
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        paddingBottom: "12px",
        borderBottom: "1px solid var(--vscode-panel-border)",
    },
    title: {
        fontSize: "14px",
        fontWeight: 600,
    },
    search: {
        width: "100%",
        maxWidth: "100%",
    },
    body: {
        paddingTop: "4px",
    },
    section: {
        borderBottom: "1px solid var(--vscode-panel-border)",
        ":last-child": {
            borderBottom: "none",
        },
    },
    sectionHeader: {
        "& .fui-AccordionHeader__button": {
            minHeight: "40px",
            paddingLeft: 0,
            paddingRight: 0,
            fontWeight: 600,
        },
    },
    sectionTitle: {
        flex: 1,
        minWidth: 0,
    },
    sectionCount: {
        fontWeight: 400,
        color: "var(--vscode-descriptionForeground)",
    },
    footer: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        borderTop: "1px solid var(--vscode-panel-border)",
    },
    footerSubtleButton: {
        fontWeight: 400,
    },
    sectionPanel: {
        margin: "0 0 12px 0",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
    },
    emptyMessage: {
        padding: "16px 0",
        color: "var(--vscode-descriptionForeground)",
    },
});

export const AdvancedOptionsDrawer = ({
    isAdvancedDrawerOpen,
    setIsAdvancedDrawerOpen,
}: {
    isAdvancedDrawerOpen: boolean;
    setIsAdvancedDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) => {
    const context = useContext(ConnectionDialogContext);
    const formComponents = useConnectionDialogSelector((s) => s.formComponents);
    const groupedAdvancedOptions = useConnectionDialogSelector(
        (s) => s.connectionComponents.groupedAdvancedOptions,
    );
    const formState = useConnectionDialogSelector((s) => s.formState);
    const [searchSettingsText, setSearchSettingText] = useState<string>("");
    const [userOpenedSections, setUserOpenedSections] = useState<string[]>(["General"]);
    const styles = useStyles();
    const compactStyles = useCompactControlStyles();

    if (context === undefined) {
        return undefined;
    }

    const query = searchSettingsText.trim().toLowerCase();

    function isOptionVisible(option: ConnectionDialogFormItemSpec | undefined) {
        if (!option) {
            return false;
        }
        return (
            !query ||
            option.label.toLowerCase().includes(query) ||
            option.propertyName.toLowerCase().includes(query)
        );
    }

    const visibleGroups = groupedAdvancedOptions.filter((group: ConnectionComponentGroup) =>
        group.options.some((optionName) => isOptionVisible(formComponents[optionName])),
    );

    return (
        <OverlayDrawer
            position="end"
            size="medium"
            open={isAdvancedDrawerOpen}
            onOpenChange={(_, { open }) => setIsAdvancedDrawerOpen(open)}>
            <DrawerHeader className={mergeClasses(styles.header, compactStyles.root)}>
                <DrawerHeaderTitle
                    className={styles.title}
                    action={
                        <Button
                            appearance="subtle"
                            size="small"
                            aria-label={locConstants.common.close}
                            title={locConstants.common.close}
                            icon={<Dismiss20Regular />}
                            onClick={() => setIsAdvancedDrawerOpen(false)}
                        />
                    }>
                    {locConstants.connectionDialog.advancedConnectionSettings}
                </DrawerHeaderTitle>
                <SearchBox
                    className={styles.search}
                    size="small"
                    placeholder={locConstants.connectionDialog.searchSettings}
                    aria-label={locConstants.connectionDialog.searchSettings}
                    onChange={(_e, data) => setSearchSettingText(data.value ?? "")}
                    value={searchSettingsText}
                />
            </DrawerHeader>

            <DrawerBody className={mergeClasses(styles.body, compactStyles.root)}>
                {visibleGroups.length === 0 && (
                    <div className={styles.emptyMessage}>
                        {locConstants.connectionDialog.noMatchingSettings}
                    </div>
                )}
                <Accordion
                    multiple
                    collapsible
                    onToggle={(_e, data) => {
                        // Sections stay open while searching.
                        if (!query) {
                            setUserOpenedSections(data.openItems as string[]);
                        }
                    }}
                    openItems={
                        query ? visibleGroups.map((group) => group.groupName) : userOpenedSections
                    }>
                    {visibleGroups.map((group) => (
                        <AccordionItem
                            value={group.groupName}
                            key={group.groupName}
                            className={styles.section}>
                            <AccordionHeader
                                size="small"
                                expandIconPosition="start"
                                className={styles.sectionHeader}>
                                <span className={styles.sectionTitle}>{group.groupName}</span>
                                <span className={styles.sectionCount}>
                                    {
                                        group.options.filter((optionName) =>
                                            isOptionVisible(formComponents[optionName]),
                                        ).length
                                    }
                                </span>
                            </AccordionHeader>
                            <AccordionPanel className={styles.sectionPanel}>
                                {group.options
                                    .filter((optionName) =>
                                        isOptionVisible(formComponents[optionName]),
                                    )
                                    .map((optionName) => (
                                        <MemoFormField<
                                            IConnectionDialogProfile,
                                            ConnectionDialogFormState,
                                            ConnectionDialogFormItemSpec,
                                            ConnectionDialogContextProps
                                        >
                                            key={optionName}
                                            context={context}
                                            formState={formState}
                                            component={formComponents[optionName]!}
                                            idx={0}
                                        />
                                    ))}
                            </AccordionPanel>
                        </AccordionItem>
                    ))}
                </Accordion>
            </DrawerBody>

            <DrawerFooter className={styles.footer}>
                <Button
                    appearance="subtle"
                    className={styles.footerSubtleButton}
                    onClick={() => context.resetAdvancedOptions()}>
                    {locConstants.connectionDialog.resetToDefaults}
                </Button>
                <Button appearance="primary" onClick={() => setIsAdvancedDrawerOpen(false)}>
                    {locConstants.connectionDialog.done}
                </Button>
            </DrawerFooter>
        </OverlayDrawer>
    );
};
