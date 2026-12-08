/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Text, makeStyles } from "@fluentui/react-components";
import { memo, useMemo } from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import { DesignerCheckbox } from "./designerCheckbox";
import { DesignerDropdown } from "./designerDropdown";
import { DesignerInputBox } from "./designerInputBox";
import { DesignerTable } from "./designerTable";
import { DesignerArea } from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

const useStyles = makeStyles({
    root: {
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        minWidth: 0,
    },
    form: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        maxWidth: "640px",
    },
    section: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        maxWidth: "640px",
    },
    sectionTitle: {
        margin: 0,
        fontSize: "13px",
    },
});

/**
 * Renders a property editor for a non-table component.
 */
export function renderFieldEditor(
    definition: designer.DesignerDataPropertyInfo,
    model: unknown,
    path: designer.DesignerPropertyPath,
    area: DesignerArea,
) {
    switch (definition.componentType) {
        case "input":
            return (
                <DesignerInputBox
                    key={definition.propertyName}
                    definition={definition}
                    model={model as designer.InputBoxProperties}
                    path={path}
                    area={area}
                    variant="form"
                />
            );
        case "textarea":
            return (
                <DesignerInputBox
                    key={definition.propertyName}
                    definition={definition}
                    model={model as designer.InputBoxProperties}
                    path={path}
                    area={area}
                    variant="form"
                    multiline
                />
            );
        case "dropdown":
            return (
                <DesignerDropdown
                    key={definition.propertyName}
                    definition={definition}
                    model={model as designer.DropDownProperties}
                    path={path}
                    area={area}
                    variant="form"
                />
            );
        case "checkbox":
            return (
                <DesignerCheckbox
                    key={definition.propertyName}
                    definition={definition}
                    model={model as designer.CheckBoxProperties}
                    path={path}
                    area={area}
                    variant="form"
                />
            );
        default:
            return undefined;
    }
}

type Block =
    | { kind: "table"; component: designer.DesignerDataPropertyInfo }
    | {
          kind: "fields";
          group: string | undefined;
          components: designer.DesignerDataPropertyInfo[];
      };

/**
 * Splits a tab into tables and groups of fields, keeping the tab's order. Fields with a group
 * are collected into one section per group.
 */
function toBlocks(components: designer.DesignerDataPropertyInfo[]): Block[] {
    const blocks: Block[] = [];
    const groups = new Map<string | undefined, Extract<Block, { kind: "fields" }>>();
    for (const component of components) {
        if (component.componentType === "table") {
            blocks.push({ kind: "table", component });
            continue;
        }
        let block = groups.get(component.group);
        if (!block) {
            block = { kind: "fields", group: component.group, components: [] };
            groups.set(component.group, block);
            blocks.push(block);
        }
        block.components.push(component);
    }
    return blocks;
}

export interface DesignerMainPaneTabProps {
    tab: designer.DesignerTab;
}

export const DesignerMainPaneTab = memo(function DesignerMainPaneTab({
    tab,
}: DesignerMainPaneTabProps) {
    const classes = useStyles();
    const components = useMemo(
        () => tab.components.filter((c) => c.componentProperties.enabled !== false),
        [tab],
    );
    const blocks = useMemo(() => toBlocks(components), [components]);
    const hasGroups = blocks.some((block) => block.kind === "fields" && block.group);

    const fieldNames = useMemo(
        () => components.filter((c) => c.componentType !== "table").map((c) => c.propertyName),
        [components],
    );
    const fieldModels = useTableDesignerSlice((state) => {
        const models: Record<string, unknown> = {};
        for (const name of fieldNames) {
            models[name] = state.model?.[name];
        }
        return models;
    });

    return (
        <div className={classes.root}>
            {blocks.map((block) => {
                if (block.kind === "table") {
                    return (
                        <DesignerTable
                            key={block.component.propertyName}
                            component={block.component}
                            path={[block.component.propertyName]}
                            area="main"
                        />
                    );
                }
                const editors = block.components
                    .filter((c) => fieldModels[c.propertyName] !== undefined)
                    .map((c) =>
                        renderFieldEditor(c, fieldModels[c.propertyName], [c.propertyName], "main"),
                    );
                if (editors.length === 0) {
                    return undefined;
                }
                if (!hasGroups) {
                    return (
                        <div key="fields" className={classes.form}>
                            {editors}
                        </div>
                    );
                }
                const title = block.group ?? locConstants.common.general;
                return (
                    <section key={title} className={classes.section} aria-label={title}>
                        <Text as="h3" weight="semibold" className={classes.sectionTitle}>
                            {title}
                        </Text>
                        {editors}
                    </section>
                );
            })}
        </div>
    );
});
