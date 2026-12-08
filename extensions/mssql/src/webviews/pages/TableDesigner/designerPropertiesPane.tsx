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
    Text,
    makeStyles,
} from "@fluentui/react-components";
import { Dismiss16Regular } from "@fluentui/react-icons";
import { memo, useMemo } from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import { renderFieldEditor } from "./designerMainPaneTab";
import { DesignerTable } from "./designerTable";
import { findTopLevelComponent, getModelAtPath, getRowDisplayName } from "./designerUtils";
import {
    PropertiesTarget,
    useTableDesignerActions,
    useTableDesignerUi,
} from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

const useStyles = makeStyles({
    root: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minWidth: 0,
        overflow: "hidden",
        backgroundColor: "var(--vscode-editor-background)",
    },
    header: {
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        padding: "14px 8px 10px 16px",
        flexShrink: 0,
    },
    headerText: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        flex: 1,
        minWidth: 0,
    },
    title: {
        fontSize: "14px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    subtitle: {
        color: "var(--vscode-descriptionForeground)",
    },
    body: {
        flex: 1,
        overflowY: "auto",
        overflowX: "hidden",
        padding: "0 4px 24px 4px",
    },
    sectionHeader: {
        "& .fui-AccordionHeader__button": {
            fontWeight: 600,
            minHeight: "32px",
        },
    },
    group: {
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        padding: "2px 12px 16px 12px",
    },
});

const GENERAL_GROUP = "__general";

interface PropertyGroup {
    id: string;
    title: string;
    properties: designer.DesignerDataPropertyInfo[];
}

function groupProperties(
    itemProperties: designer.DesignerDataPropertyInfo[],
    row: designer.DesignerTableComponentDataItem,
    expandedGroups: string[] | undefined,
): PropertyGroup[] {
    const groups = new Map<string, PropertyGroup>();
    groups.set(GENERAL_GROUP, {
        id: GENERAL_GROUP,
        title: locConstants.common.general,
        properties: [],
    });
    for (const property of itemProperties) {
        if (property.showInPropertiesView === false) {
            continue;
        }
        const model = row[property.propertyName] as { enabled?: boolean } | undefined;
        if (!model || model.enabled === false) {
            continue;
        }
        const id = property.group ?? GENERAL_GROUP;
        if (!groups.has(id)) {
            groups.set(id, { id, title: id, properties: [] });
        }
        groups.get(id)!.properties.push(property);
    }
    const result = [...groups.values()].filter((group) => group.properties.length > 0);
    // Groups the definition expands by default come first.
    const isExpanded = (group: PropertyGroup) =>
        !!expandedGroups?.includes(group.id === GENERAL_GROUP ? group.title : group.id);
    return [...result.filter(isExpanded), ...result.filter((group) => !isExpanded(group))];
}

const PropertiesPaneContent = memo(function PropertiesPaneContent({
    target,
}: {
    target: PropertiesTarget;
}) {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const view = useTableDesignerSlice((state) => state.view);
    const rowPath = useMemo(
        () => [target.tablePropertyName, target.rowIndex],
        [target.tablePropertyName, target.rowIndex],
    );
    const row = useTableDesignerSlice(
        (state) =>
            getModelAtPath(state.model, rowPath) as
                | designer.DesignerTableComponentDataItem
                | undefined,
    );

    const component = findTopLevelComponent(view, target.tablePropertyName);
    const tableProperties = component?.componentProperties as
        | designer.DesignerTableProperties
        | undefined;
    const groups = useMemo(
        () =>
            row && tableProperties
                ? groupProperties(
                      tableProperties.itemProperties ?? [],
                      row,
                      tableProperties.expandedGroups,
                  )
                : [],
        [row, tableProperties],
    );

    if (!component || !tableProperties || !row) {
        return undefined;
    }

    const objectTypeName = tableProperties.objectTypeDisplayName ?? "";
    const rowName = getRowDisplayName(row, component, target.rowIndex);
    const defaultOpen = tableProperties.expandedGroups
        ? groups
              .filter((group) =>
                  tableProperties.expandedGroups!.includes(
                      group.id === GENERAL_GROUP ? group.title : group.id,
                  ),
              )
              .map((group) => group.id)
        : groups.slice(0, 1).map((group) => group.id);

    return (
        <div className={classes.root} data-designer-properties-pane>
            <div className={classes.header}>
                <div className={classes.headerText}>
                    <Text weight="semibold" className={classes.title} title={rowName}>
                        {rowName}
                    </Text>
                    <Text size={200} className={classes.subtitle}>
                        {locConstants.tableDesigner.propertiesPaneTitle(objectTypeName)}
                    </Text>
                </div>
                <Button
                    appearance="subtle"
                    size="small"
                    icon={<Dismiss16Regular />}
                    title={locConstants.tableDesigner.closePropertiesPane}
                    aria-label={locConstants.tableDesigner.closePropertiesPane}
                    onClick={() => actions.closeProperties()}
                />
            </div>
            <div className={classes.body}>
                {/* Keyed by table, so open sections stay open while moving between rows. */}
                <Accordion
                    key={target.tablePropertyName}
                    multiple
                    collapsible
                    defaultOpenItems={defaultOpen}>
                    {groups.map((group) => (
                        <AccordionItem key={group.id} value={group.id}>
                            <AccordionHeader size="small" className={classes.sectionHeader}>
                                {group.title}
                            </AccordionHeader>
                            <AccordionPanel>
                                <div className={classes.group}>
                                    {group.properties.map((property) => {
                                        const path = [...rowPath, property.propertyName];
                                        return property.componentType === "table" ? (
                                            <DesignerTable
                                                key={property.propertyName}
                                                component={property}
                                                path={path}
                                                area="properties"
                                            />
                                        ) : (
                                            renderFieldEditor(
                                                property,
                                                row[property.propertyName],
                                                path,
                                                "properties",
                                            )
                                        );
                                    })}
                                </div>
                            </AccordionPanel>
                        </AccordionItem>
                    ))}
                </Accordion>
            </div>
        </div>
    );
});

export const DesignerPropertiesPane = () => {
    const ui = useTableDesignerUi();
    if (!ui.properties) {
        return undefined;
    }
    return <PropertiesPaneContent target={ui.properties} />;
};
