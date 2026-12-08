/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as designer from "../../../sharedInterfaces/tableDesigner";

type ModelNode =
    | designer.DesignerViewModel
    | designer.DesignerTableComponentDataItem
    | designer.DesignerTableProperties
    | designer.InputBoxProperties
    | designer.CheckBoxProperties
    | designer.DropDownProperties
    | boolean
    | undefined;

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" && !!value && Object.getPrototypeOf(value) === Object.prototype
    );
}

/**
 * Returns `next`, but reuses every part of `previous` that is deeply equal to the matching part of
 * `next`. The webview receives a new copy of the whole state on every update; this keeps object
 * identity for the parts that did not change, so memoized components can skip rendering.
 */
export function replaceEqualDeep<T>(previous: unknown, next: T): T {
    if (previous === next) {
        return previous as T;
    }
    if (Array.isArray(previous) && Array.isArray(next)) {
        let isEqual = previous.length === next.length;
        const result = next.map((item, index) => {
            const shared = replaceEqualDeep(previous[index], item);
            if (shared !== previous[index]) {
                isEqual = false;
            }
            return shared;
        });
        return (isEqual ? previous : result) as T;
    }
    if (isPlainObject(previous) && isPlainObject(next)) {
        const nextKeys = Object.keys(next);
        let isEqual = Object.keys(previous).length === nextKeys.length;
        const result: Record<string, unknown> = {};
        for (const key of nextKeys) {
            const shared = replaceEqualDeep(previous[key], next[key]);
            result[key] = shared;
            if (shared !== previous[key] || !Object.prototype.hasOwnProperty.call(previous, key)) {
                isEqual = false;
            }
        }
        return (isEqual ? previous : result) as T;
    }
    return next;
}

export function pathKey(path: designer.DesignerPropertyPath): string {
    return path.join("/");
}

/**
 * Reads the view model node at a property path. Numbers index into the rows of a table.
 */
export function getModelAtPath(
    model: designer.DesignerViewModel | undefined,
    path: designer.DesignerPropertyPath,
): ModelNode {
    let node: unknown = model;
    for (const key of path) {
        if (!node) {
            return undefined;
        }
        node =
            typeof key === "number"
                ? (node as designer.DesignerTableProperties).data?.[key]
                : (node as Record<string, unknown>)[key];
    }
    return node as ModelNode;
}

export function isPathPrefix(
    prefix: designer.DesignerPropertyPath,
    path: designer.DesignerPropertyPath | undefined,
): boolean {
    if (!path || path.length < prefix.length) {
        return false;
    }
    return prefix.every((segment, index) => path[index] === segment);
}

/**
 * Issues whose property path is `path` or is inside `path`.
 */
export function getIssuesUnder(
    issues: designer.DesignerIssue[] | undefined,
    path: designer.DesignerPropertyPath,
): designer.DesignerIssue[] {
    return (issues ?? []).filter((issue) => isPathPrefix(path, issue.propertyPath));
}

export interface IssueCounts {
    errors: number;
    warnings: number;
    information: number;
}

export function countIssues(issues: designer.DesignerIssue[] | undefined): IssueCounts {
    const counts: IssueCounts = { errors: 0, warnings: 0, information: 0 };
    for (const issue of issues ?? []) {
        if (issue.severity === "warning") {
            counts.warnings++;
        } else if (issue.severity === "information") {
            counts.information++;
        } else {
            counts.errors++;
        }
    }
    return counts;
}

export function isErrorIssue(issue: designer.DesignerIssue): boolean {
    return issue.severity !== "warning" && issue.severity !== "information";
}

const severityOrder: Record<string, number> = { error: 0, warning: 1, information: 2 };

export function sortIssuesBySeverity(issues: designer.DesignerIssue[]): designer.DesignerIssue[] {
    return [...issues].sort(
        (a, b) => (severityOrder[a.severity] ?? 0) - (severityOrder[b.severity] ?? 0),
    );
}

/**
 * The tab that shows the top-level property of a path.
 */
export function findTabForPath(
    view: designer.DesignerView | undefined,
    path: designer.DesignerPropertyPath | undefined,
): designer.DesignerTab | undefined {
    if (!view || !path || path.length === 0) {
        return undefined;
    }
    return view.tabs.find((tab) => tab.components.some((c) => c.propertyName === path[0]));
}

export function findTopLevelComponent(
    view: designer.DesignerView | undefined,
    propertyName: string | number | undefined,
): designer.DesignerDataPropertyInfo | undefined {
    for (const tab of view?.tabs ?? []) {
        const component = tab.components.find((c) => c.propertyName === propertyName);
        if (component) {
            return component;
        }
    }
    return undefined;
}

export function getComponentTitle(
    component: designer.DesignerDataPropertyInfo | undefined,
): string | undefined {
    return component?.componentProperties.title ?? component?.componentProperties.ariaLabel;
}

export function getTableItemProperties(
    component: designer.DesignerDataPropertyInfo | undefined,
): designer.DesignerDataPropertyInfo[] {
    return (
        (component?.componentProperties as designer.DesignerTableProperties | undefined)
            ?.itemProperties ?? []
    );
}

/**
 * A short, human-readable name for a table row: its name, or the value of its first
 * column, or its position.
 */
export function getRowDisplayName(
    row: designer.DesignerTableComponentDataItem | undefined,
    component: designer.DesignerDataPropertyInfo | undefined,
    index: number,
): string {
    const named = row?.["name"] as designer.InputBoxProperties | undefined;
    if (named?.value) {
        return named.value;
    }
    const firstColumn = (component?.componentProperties as designer.DesignerTableProperties)
        ?.columns?.[0];
    const first = firstColumn
        ? (row?.[firstColumn] as designer.InputBoxProperties | undefined)
        : undefined;
    if (first && typeof first === "object" && "value" in first && first.value) {
        return first.value;
    }
    return `#${index + 1}`;
}

/**
 * Describes where a property path points, for example ["Columns", "OrderDate", "Name"].
 */
export function describePath(
    view: designer.DesignerView | undefined,
    model: designer.DesignerViewModel | undefined,
    path: designer.DesignerPropertyPath | undefined,
): string[] {
    if (!view || !path || path.length === 0) {
        return [];
    }
    const segments: string[] = [];
    const tab = findTabForPath(view, path);
    let component: designer.DesignerDataPropertyInfo | undefined = findTopLevelComponent(
        view,
        path[0],
    );
    if (tab) {
        segments.push(tab.title);
    }
    if (component?.componentType !== "table") {
        const title = getComponentTitle(component);
        if (title && title !== tab?.title) {
            segments.push(title);
        }
        return segments;
    }

    for (let index = 1; index < path.length; index += 2) {
        const rowIndex = path[index];
        if (typeof rowIndex !== "number") {
            break;
        }
        const row = getModelAtPath(model, path.slice(0, index + 1)) as
            | designer.DesignerTableComponentDataItem
            | undefined;
        segments.push(getRowDisplayName(row, component, rowIndex));
        const propertyName = path[index + 1];
        if (propertyName === undefined) {
            break;
        }
        const property: designer.DesignerDataPropertyInfo | undefined = getTableItemProperties(
            component,
        ).find((p) => p.propertyName === propertyName);
        segments.push(getComponentTitle(property) ?? String(propertyName));
        component = property;
    }
    return segments;
}

const systemSchemas = new Set([
    "db_accessadmin",
    "db_backupoperator",
    "db_datareader",
    "db_datawriter",
    "db_ddladmin",
    "db_denydatareader",
    "db_denydatawriter",
    "db_owner",
    "db_securityadmin",
]);

/**
 * User schemas first, then fixed database role schemas, each sorted by name.
 */
export function sortSchemas(schemas: string[]): string[] {
    const user = schemas.filter((s) => !systemSchemas.has(s)).sort((a, b) => a.localeCompare(b));
    const system = schemas.filter((s) => systemSchemas.has(s)).sort((a, b) => a.localeCompare(b));
    return [...user, ...system];
}

export function isComponentEnabled(
    model: { enabled?: boolean } | undefined,
    definition?: designer.DesignerDataPropertyInfo,
): boolean {
    return model?.enabled !== false && definition?.componentProperties.enabled !== false;
}
