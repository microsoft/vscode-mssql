/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    SearchBox,
    Text,
    Tooltip,
    makeStyles,
    mergeClasses,
    useArrowNavigationGroup,
} from "@fluentui/react-components";
import {
    Add16Regular,
    ArrowDown16Regular,
    ArrowUp16Regular,
    Delete16Regular,
    ErrorCircle16Filled,
    ReOrderDotsVertical16Regular,
    Settings16Regular,
    Warning16Filled,
} from "@fluentui/react-icons";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
    DragEvent,
    KeyboardEvent,
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import * as designer from "../../../sharedInterfaces/tableDesigner";
import { locConstants } from "../../common/locConstants";
import { DesignerCheckbox } from "./designerCheckbox";
import { DesignerDropdown } from "./designerDropdown";
import { areFieldPropsEqual, editSource } from "./designerField";
import { DesignerInputBox } from "./designerInputBox";
import {
    getComponentTitle,
    getIssuesUnder,
    getModelAtPath,
    getRowDisplayName,
    isErrorIssue,
    pathKey,
} from "./designerUtils";
import {
    DesignerArea,
    useTableDesignerActions,
    useTableDesignerUi,
} from "./tableDesignerStateProvider";
import { useTableDesignerSlice } from "./tableDesignerSelector";

const LEAD_WIDTH_MOVABLE = 40;
const LEAD_WIDTH = 24;
const ACTION_BUTTON_WIDTH = 28;
const DEFAULT_COLUMN_WIDTH = 100;
const NO_ISSUES: designer.DesignerIssue[] = [];
/** Grids with more rows than this render only the rows in view. */
const VIRTUALIZE_AFTER_ROWS = 80;
const ROW_HEIGHT = 31;
const ROW_OVERSCAN = 15;
/** Lists with at least this many rows get a filter box. */
const FILTER_AFTER_ROWS = 15;

const useStyles = makeStyles({
    root: {
        display: "flex",
        flexDirection: "column",
        gap: "4px",
        minWidth: 0,
    },
    // Main-area grids are as wide as their columns, so the toolbar lines up with the grid.
    fitContent: {
        width: "fit-content",
        maxWidth: "100%",
    },
    toolbar: {
        display: "flex",
        alignItems: "center",
        gap: "2px",
        minHeight: "28px",
        flexWrap: "wrap",
    },
    title: {
        marginRight: "8px",
    },
    filter: {
        marginLeft: "auto",
        width: "220px",
        maxWidth: "100%",
    },
    table: {
        borderCollapse: "separate",
        borderSpacing: 0,
        tableLayout: "fixed",
    },
    fullWidth: {
        width: "100%",
    },
    headerCell: {
        position: "sticky",
        top: 0,
        zIndex: 2,
        backgroundColor: "var(--vscode-editor-background)",
        borderBottom: "1px solid var(--vscode-panel-border)",
        padding: "6px 8px",
        textAlign: "left",
        fontWeight: 500,
        fontSize: "12px",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
        color: "var(--vscode-descriptionForeground)",
    },
    centered: {
        textAlign: "center",
    },
    cell: {
        padding: "2px",
        height: "30px",
        boxSizing: "border-box",
        verticalAlign: "middle",
        borderBottom: "1px solid color-mix(in srgb, var(--vscode-panel-border) 45%, transparent)",
    },
    // Row tools (drag handle, actions, drop-down arrows) appear on hover, focus, or selection.
    row: {
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        ":hover .td-row-reveal, :focus-within .td-row-reveal": {
            opacity: 1,
        },
        ":hover .fui-Combobox__expandIcon": {
            opacity: 0.8,
        },
    },
    selectedRow: {
        backgroundColor: "var(--vscode-list-inactiveSelectionBackground)",
        ":hover": {
            backgroundColor: "var(--vscode-list-inactiveSelectionBackground)",
        },
        "& > td:first-child": {
            boxShadow: "inset 2px 0 0 var(--vscode-focusBorder)",
        },
        "& .td-row-reveal": {
            opacity: 1,
        },
    },
    errorRow: {
        "& > td:first-child": {
            boxShadow: "inset 2px 0 0 var(--vscode-errorForeground)",
        },
    },
    dropBefore: {
        "& > td": {
            boxShadow: "inset 0 2px 0 var(--vscode-focusBorder)",
        },
    },
    dropAfter: {
        "& > td": {
            boxShadow: "inset 0 -2px 0 var(--vscode-focusBorder)",
        },
    },
    lead: {
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
        gap: "2px",
        height: "100%",
        color: "var(--vscode-descriptionForeground)",
    },
    statusIcon: {
        display: "flex",
        width: "16px",
        justifyContent: "center",
    },
    errorIcon: {
        color: "var(--vscode-errorForeground)",
    },
    warningIcon: {
        color: "var(--vscode-editorWarning-foreground)",
    },
    dragHandle: {
        display: "flex",
        width: "16px",
        justifyContent: "center",
        cursor: "grab",
        opacity: 0,
    },
    actions: {
        display: "flex",
        justifyContent: "flex-end",
        gap: "2px",
    },
    rowAction: {
        minWidth: "24px",
        opacity: 0,
        ":focus-visible": {
            opacity: 1,
        },
    },
    rowActionActive: {
        opacity: 1,
        color: "var(--vscode-focusBorder)",
    },
    empty: {
        padding: "12px 8px",
        color: "var(--vscode-descriptionForeground)",
    },
    spacer: {
        padding: 0,
        border: "none",
    },
});

interface ColumnInfo {
    name: string;
    definition: designer.DesignerDataPropertyInfo;
}

interface RowCallbacks {
    onSelect: (index: number) => void;
    onOpenProperties: (index: number) => void;
    onRemove: (index: number) => void;
    onMove: (from: number, to: number) => void;
    onDragStart: (index: number) => void;
    onDragOver: (index: number) => void;
    onDrop: () => void;
    onDragEnd: () => void;
}

interface DesignerTableRowProps {
    index: number;
    /** Set when the grid is virtualized, so assistive technology knows the row's position. */
    ariaRowIndex?: number;
    row: designer.DesignerTableComponentDataItem;
    columns: ColumnInfo[];
    tablePath: designer.DesignerPropertyPath;
    area: DesignerArea;
    selected: boolean;
    showingProperties: boolean;
    issues: designer.DesignerIssue[];
    canMove: boolean;
    canRemove: boolean;
    showPropertiesButton: boolean;
    objectTypeName: string;
    dropIndicator: "before" | "after" | undefined;
    callbacks: RowCallbacks;
}

function renderCellEditor(
    column: ColumnInfo,
    model: unknown,
    path: designer.DesignerPropertyPath,
    area: DesignerArea,
) {
    const title = getComponentTitle(column.definition);
    switch (column.definition.componentType) {
        case "input":
        case "textarea":
            return (
                <DesignerInputBox
                    definition={column.definition}
                    model={model as designer.InputBoxProperties}
                    path={path}
                    area={area}
                    variant="grid"
                    ariaLabel={title}
                />
            );
        case "dropdown":
            return (
                <DesignerDropdown
                    definition={column.definition}
                    model={model as designer.DropDownProperties}
                    path={path}
                    area={area}
                    variant="grid"
                    ariaLabel={title}
                />
            );
        case "checkbox":
            return (
                <DesignerCheckbox
                    definition={column.definition}
                    model={model as designer.CheckBoxProperties}
                    path={path}
                    area={area}
                    variant="grid"
                    ariaLabel={title}
                />
            );
        default:
            return undefined;
    }
}

const DesignerTableRow = memo(function DesignerTableRow({
    index,
    ariaRowIndex,
    row,
    columns,
    tablePath,
    area,
    selected,
    showingProperties,
    issues,
    canMove,
    canRemove,
    showPropertiesButton,
    objectTypeName,
    dropIndicator,
    callbacks,
}: DesignerTableRowProps) {
    const classes = useStyles();
    const hasError = issues.some(isErrorIssue);
    const severity = issues.length === 0 ? undefined : hasError ? "error" : "warning";
    const issueText = issues.map((issue) => issue.description).join("\n");

    const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
        if (!canMove || !event.altKey) {
            return;
        }
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            event.stopPropagation();
            // Commit typed text first; it belongs to this row at its current position.
            // Edits apply in order, so the text is saved before the move.
            (document.activeElement as HTMLElement | null)?.blur();
            callbacks.onMove(index, event.key === "ArrowUp" ? index - 1 : index + 1);
        }
    };

    return (
        <tr
            data-designer-row={index}
            aria-rowindex={ariaRowIndex}
            className={mergeClasses(
                classes.row,
                selected && classes.selectedRow,
                hasError && classes.errorRow,
                dropIndicator === "before" && classes.dropBefore,
                dropIndicator === "after" && classes.dropAfter,
            )}
            onFocus={() => callbacks.onSelect(index)}
            onClick={() => callbacks.onSelect(index)}
            onKeyDown={onKeyDown}
            onDragOver={(event: DragEvent) => {
                event.preventDefault();
                callbacks.onDragOver(index);
            }}
            onDrop={(event: DragEvent) => {
                event.preventDefault();
                callbacks.onDrop();
            }}>
            <td className={classes.cell}>
                <div className={classes.lead}>
                    <span className={classes.statusIcon}>
                        {severity && (
                            <Tooltip content={issueText} relationship="label">
                                <span
                                    role="img"
                                    className={
                                        severity === "error"
                                            ? classes.errorIcon
                                            : classes.warningIcon
                                    }>
                                    {severity === "error" ? (
                                        <ErrorCircle16Filled />
                                    ) : (
                                        <Warning16Filled />
                                    )}
                                </span>
                            </Tooltip>
                        )}
                    </span>
                    {canMove && (
                        <span
                            className={mergeClasses("td-row-reveal", classes.dragHandle)}
                            draggable
                            aria-hidden
                            title={locConstants.tableDesigner.dragToReorder}
                            onDragStart={(event: DragEvent) => {
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/plain", String(index));
                                callbacks.onDragStart(index);
                            }}
                            onDragEnd={() => callbacks.onDragEnd()}>
                            <ReOrderDotsVertical16Regular />
                        </span>
                    )}
                </div>
            </td>
            {columns.map((column) => (
                <td key={column.name} className={classes.cell} data-designer-cell={column.name}>
                    {renderCellEditor(
                        column,
                        row[column.name],
                        [...tablePath, index, column.name],
                        area,
                    )}
                </td>
            ))}
            <td className={classes.cell}>
                <div className={classes.actions}>
                    {showPropertiesButton && (
                        <Button
                            className={mergeClasses(
                                "td-row-reveal",
                                classes.rowAction,
                                showingProperties && classes.rowActionActive,
                            )}
                            size="small"
                            appearance="subtle"
                            icon={<Settings16Regular />}
                            aria-pressed={showingProperties}
                            title={locConstants.tableDesigner.propertiesPaneTitle(objectTypeName)}
                            aria-label={locConstants.tableDesigner.propertiesPaneTitle(
                                objectTypeName,
                            )}
                            onClick={(event) => {
                                event.stopPropagation();
                                callbacks.onOpenProperties(index);
                            }}
                        />
                    )}
                    {canRemove && (
                        <Button
                            className={mergeClasses("td-row-reveal", classes.rowAction)}
                            size="small"
                            appearance="subtle"
                            icon={<Delete16Regular />}
                            disabled={row.canBeDeleted === false}
                            title={locConstants.tableDesigner.remove(objectTypeName)}
                            aria-label={locConstants.tableDesigner.remove(objectTypeName)}
                            onClick={(event) => {
                                event.stopPropagation();
                                callbacks.onRemove(index);
                            }}
                        />
                    )}
                </div>
            </td>
        </tr>
    );
});

export interface DesignerTableProps {
    /** Definition of the table property. */
    component: designer.DesignerDataPropertyInfo;
    /** Path of the table property, for example ["columns"] or ["indexes", 0, "columns"]. */
    path: designer.DesignerPropertyPath;
    area: DesignerArea;
}

/**
 * Editable grid for a table property (columns, indexes, foreign keys, and so on).
 */
export const DesignerTable = memo(function DesignerTable({
    component,
    path: pathProp,
    area,
}: DesignerTableProps) {
    const classes = useStyles();
    const actions = useTableDesignerActions();
    const ui = useTableDesignerUi();
    // Arrow keys move between cells; Tab also moves cell by cell, as in a form.
    const arrowNavigation = useArrowNavigationGroup({ axis: "grid", tabbable: true });

    const tableKey = pathKey(pathProp);
    // One array per path value, so rows keep equal props when the parent renders again.
    const path = useMemo(() => pathProp, [tableKey]);
    const definition = component.componentProperties as designer.DesignerTableProperties;
    const tableModel = useTableDesignerSlice(
        (state) =>
            getModelAtPath(state.model, path) as designer.DesignerTableProperties | undefined,
    );
    const tableIssues = useTableDesignerSlice((state) => getIssuesUnder(state.issues, path));
    const rows = tableModel?.data ?? [];

    const canAdd = !!definition.canAddRows && tableModel?.canAddRows !== false;
    const canRemove = !!definition.canRemoveRows && tableModel?.canRemoveRows !== false;
    const canMove = !!definition.canMoveRows && tableModel?.canMoveRows !== false;
    const isTopLevel = area === "main" && path.length === 1;
    const showPropertiesButton = isTopLevel && definition.showItemDetailInPropertiesView !== false;
    const objectTypeName = definition.objectTypeDisplayName ?? "";
    const addLabel = definition.labelForAddNewButton ?? "";

    const columns = useMemo<ColumnInfo[]>(
        () =>
            (definition.columns ?? [])
                .map((name) => ({
                    name,
                    definition: definition.itemProperties?.find((p) => p.propertyName === name)!,
                }))
                .filter((column) => !!column.definition),
        [definition],
    );

    const selectedRow = ui.selectedRows[tableKey];
    const propertiesRow =
        isTopLevel && ui.properties?.tablePropertyName === path[0]
            ? ui.properties.rowIndex
            : undefined;

    const issuesByRow = useMemo(() => {
        const byRow = new Map<number, designer.DesignerIssue[]>();
        for (const issue of tableIssues) {
            const rowIndex = issue.propertyPath?.[path.length];
            if (typeof rowIndex === "number") {
                byRow.set(rowIndex, [...(byRow.get(rowIndex) ?? []), issue]);
            }
        }
        return byRow;
    }, [tableIssues, path.length]);

    // Stable references so memoized rows render only when their own data changes.
    const pathRef = useRef(path);
    pathRef.current = path;
    const rowCountRef = useRef(rows.length);
    rowCountRef.current = rows.length;
    const [drag, setDrag] = useState<{ from: number; over: number } | undefined>(undefined);
    const dragRef = useRef(drag);
    dragRef.current = drag;

    const moveRow = useCallback(
        async (from: number, to: number) => {
            if (from === to || to < 0 || to >= rowCountRef.current) {
                return;
            }
            const tablePath = pathRef.current;
            const applied = await actions.processTableEdit({
                path: [...tablePath, from],
                value: to,
                type: designer.DesignerEditType.Move,
                source: editSource(area),
            });
            if (applied) {
                actions.onRowsChanged(tablePath, { from, to });
                actions.focusPath(area, [...tablePath, to]);
            }
        },
        [actions, area],
    );

    const callbacks = useMemo<RowCallbacks>(
        () => ({
            onSelect: (index) => actions.selectRow(pathRef.current, index),
            onOpenProperties: (index) =>
                actions.openProperties({
                    tablePropertyName: String(pathRef.current[0]),
                    rowIndex: index,
                }),
            onRemove: (index) => {
                const tablePath = pathRef.current;
                void actions
                    .processTableEdit({
                        path: [...tablePath, index],
                        value: undefined,
                        type: designer.DesignerEditType.Remove,
                        source: editSource(area),
                    })
                    .then((applied) => {
                        if (applied) {
                            actions.onRowsChanged(tablePath, { removed: index });
                        }
                    });
            },
            onMove: (from, to) => void moveRow(from, to),
            onDragStart: (index) => setDrag({ from: index, over: index }),
            onDragOver: (index) =>
                setDrag((current) =>
                    current && current.over !== index ? { ...current, over: index } : current,
                ),
            onDrop: () => {
                const current = dragRef.current;
                setDrag(undefined);
                if (current) {
                    void moveRow(current.from, current.over);
                }
            },
            onDragEnd: () => setDrag(undefined),
        }),
        [actions, area, moveRow],
    );

    // Longer lists get a name filter. Rows keep their real index; only the shown set changes.
    const showFilter = isTopLevel && rows.length >= FILTER_AFTER_ROWS;
    const [filterText, setFilterText] = useState("");
    const query = showFilter ? filterText.trim().toLowerCase() : "";
    const isFiltered = query.length > 0;
    const displayIndexes = useMemo(() => {
        const all = rows.map((_row, index) => index);
        return query
            ? all.filter((index) =>
                  getRowDisplayName(rows[index], component, index).toLowerCase().includes(query),
              )
            : all;
    }, [rows, query, component]);
    const displayIndexesRef = useRef(displayIndexes);
    displayIndexesRef.current = displayIndexes;
    // Reordering a filtered list would be confusing, so moves wait until the filter is cleared.
    const canMoveRows = canMove && !isFiltered;

    // Large grids render only the rows in view. The tab panel is the scroll container, and the
    // rows start below the toolbar and header, which scrollMargin accounts for.
    const virtualize = isTopLevel && displayIndexes.length > VIRTUALIZE_AFTER_ROWS;
    const bodyRef = useRef<HTMLTableSectionElement | null>(
        undefined as unknown as HTMLTableSectionElement | null,
    );
    const [scrollMargin, setScrollMargin] = useState(0);
    // The main pane has one scroll container for all tabs.
    const getScrollElement = useCallback(
        () => document.querySelector<HTMLElement>("[data-designer-scroll-container]"),
        [],
    );
    const virtualizer = useVirtualizer({
        count: virtualize ? displayIndexes.length : 0,
        getScrollElement,
        estimateSize: () => ROW_HEIGHT,
        overscan: ROW_OVERSCAN,
        scrollMargin,
        initialRect: { width: 1000, height: 800 },
    });
    useLayoutEffect(() => {
        const body = bodyRef.current;
        const scroller = getScrollElement();
        // Skip while the tab is hidden; nothing has a position then.
        if (!virtualize || !body || !scroller || !body.offsetParent) {
            return;
        }
        const offset =
            body.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top +
            scroller.scrollTop;
        if (Math.abs(offset - scrollMargin) > 1) {
            setScrollMargin(offset);
        }
    });
    // Navigation to a row that is filtered out or not rendered: clear the filter, then scroll.
    const pendingRevealRef = useRef<number | undefined>(undefined);
    const revealRow = useCallback(
        (rowIndex: number) => {
            const position = displayIndexesRef.current.indexOf(rowIndex);
            if (position < 0) {
                pendingRevealRef.current = rowIndex;
                setFilterText("");
                return;
            }
            if (displayIndexesRef.current.length > VIRTUALIZE_AFTER_ROWS) {
                virtualizer.scrollToIndex(position, { align: "auto" });
            }
        },
        [virtualizer],
    );
    useEffect(() => {
        const pending = pendingRevealRef.current;
        if (pending !== undefined && !isFiltered) {
            pendingRevealRef.current = undefined;
            revealRow(pending);
        }
    }, [isFiltered, revealRow]);
    useEffect(() => {
        if (!virtualize && !showFilter) {
            return;
        }
        const tableName = String(path[0]);
        actions.registerRowRevealer(tableName, revealRow);
        return () => actions.registerRowRevealer(tableName, undefined);
    }, [actions, path, virtualize, showFilter, revealRow]);

    const virtualRows = virtualize ? virtualizer.getVirtualItems() : undefined;
    const visibleIndexes = virtualRows
        ? virtualRows.map((item) => displayIndexes[item.index])
        : displayIndexes;
    const spaceBefore = virtualRows?.length ? virtualRows[0].start - scrollMargin : 0;
    const spaceAfter = virtualRows?.length
        ? virtualizer.getTotalSize() - (virtualRows[virtualRows.length - 1].end - scrollMargin)
        : 0;

    const addRow = async () => {
        setFilterText("");
        const tablePath = pathRef.current;
        const newIndex = rowCountRef.current;
        const applied = await actions.processTableEdit({
            path: [...tablePath, newIndex],
            value: undefined,
            type: designer.DesignerEditType.Add,
            source: editSource(area),
        });
        if (applied) {
            actions.selectRow(tablePath, newIndex);
            actions.focusPath(area, [...tablePath, newIndex]);
        }
    };

    const leadWidth = canMove ? LEAD_WIDTH_MOVABLE : LEAD_WIDTH;
    const actionsWidth =
        ((showPropertiesButton ? 1 : 0) + (canRemove ? 1 : 0)) * ACTION_BUTTON_WIDTH + 8;
    const fitToContainer = area === "properties";
    const tableWidth =
        leadWidth +
        actionsWidth +
        columns.reduce(
            (sum, column) =>
                sum + (column.definition.componentProperties.width ?? DEFAULT_COLUMN_WIDTH),
            0,
        );
    const title = area === "main" ? definition.title : undefined;
    const tableLabel = getComponentTitle(component);

    return (
        <div
            className={mergeClasses(classes.root, !fitToContainer && classes.fitContent)}
            data-designer-table={tableKey}>
            {(title || canAdd || canMove || showFilter) && (
                <div className={classes.toolbar}>
                    {title && (
                        <Text weight="semibold" className={classes.title}>
                            {title}
                        </Text>
                    )}
                    {canAdd && (
                        <Button
                            size="small"
                            appearance="subtle"
                            icon={<Add16Regular />}
                            onClick={() => void addRow()}>
                            {addLabel}
                        </Button>
                    )}
                    {canMove && (
                        <>
                            <Button
                                size="small"
                                appearance="subtle"
                                icon={<ArrowUp16Regular />}
                                title={locConstants.tableDesigner.moveUpWithShortcut}
                                aria-label={locConstants.common.moveUp}
                                disabled={
                                    !canMoveRows || selectedRow === undefined || selectedRow <= 0
                                }
                                onClick={() =>
                                    selectedRow !== undefined &&
                                    void moveRow(selectedRow, selectedRow - 1)
                                }
                            />
                            <Button
                                size="small"
                                appearance="subtle"
                                icon={<ArrowDown16Regular />}
                                title={locConstants.tableDesigner.moveDownWithShortcut}
                                aria-label={locConstants.common.moveDown}
                                disabled={
                                    !canMoveRows ||
                                    selectedRow === undefined ||
                                    selectedRow >= rows.length - 1
                                }
                                onClick={() =>
                                    selectedRow !== undefined &&
                                    void moveRow(selectedRow, selectedRow + 1)
                                }
                            />
                        </>
                    )}
                    {showFilter && (
                        <SearchBox
                            className={classes.filter}
                            size="small"
                            placeholder={locConstants.tableDesigner.filterByName}
                            aria-label={locConstants.tableDesigner.filterByName}
                            value={filterText}
                            onChange={(_event, data) => setFilterText(data.value)}
                        />
                    )}
                </div>
            )}
            <table
                {...arrowNavigation}
                className={mergeClasses(classes.table, fitToContainer && classes.fullWidth)}
                style={fitToContainer ? undefined : { width: tableWidth }}
                aria-label={tableLabel}
                aria-rowcount={virtualize ? displayIndexes.length + 1 : undefined}>
                <colgroup>
                    <col style={{ width: leadWidth }} />
                    {columns.map((column) => (
                        <col
                            key={column.name}
                            style={
                                fitToContainer
                                    ? undefined
                                    : {
                                          width:
                                              column.definition.componentProperties.width ??
                                              DEFAULT_COLUMN_WIDTH,
                                      }
                            }
                        />
                    ))}
                    <col style={{ width: actionsWidth }} />
                </colgroup>
                <thead>
                    <tr>
                        <th className={classes.headerCell} />
                        {columns.map((column) => (
                            <th
                                key={column.name}
                                className={mergeClasses(
                                    classes.headerCell,
                                    column.definition.componentType === "checkbox" &&
                                        classes.centered,
                                )}
                                title={column.definition.description}>
                                {getComponentTitle(column.definition) ?? column.name}
                            </th>
                        ))}
                        <th className={classes.headerCell} />
                    </tr>
                </thead>
                <tbody ref={bodyRef}>
                    {displayIndexes.length === 0 && (
                        <tr>
                            <td className={classes.empty} colSpan={columns.length + 2}>
                                {isFiltered
                                    ? locConstants.tableDesigner.noFilterMatches
                                    : canAdd
                                      ? locConstants.tableDesigner.noRows(addLabel)
                                      : undefined}
                            </td>
                        </tr>
                    )}
                    {spaceBefore > 0 && (
                        <tr aria-hidden>
                            <td
                                className={classes.spacer}
                                style={{ height: spaceBefore }}
                                colSpan={columns.length + 2}
                            />
                        </tr>
                    )}
                    {rows.length > 0 &&
                        visibleIndexes.map((index, position) => (
                            <DesignerTableRow
                                key={index}
                                index={index}
                                ariaRowIndex={
                                    virtualize
                                        ? (virtualRows?.[position]?.index ?? position) + 2
                                        : undefined
                                }
                                row={rows[index]}
                                columns={columns}
                                tablePath={path}
                                area={area}
                                selected={selectedRow === index}
                                showingProperties={propertiesRow === index}
                                issues={issuesByRow.get(index) ?? NO_ISSUES}
                                canMove={canMoveRows}
                                canRemove={canRemove}
                                showPropertiesButton={showPropertiesButton}
                                objectTypeName={objectTypeName}
                                dropIndicator={
                                    drag && drag.over === index && drag.from !== index
                                        ? drag.from > index
                                            ? "before"
                                            : "after"
                                        : undefined
                                }
                                callbacks={callbacks}
                            />
                        ))}
                    {spaceAfter > 0 && (
                        <tr aria-hidden>
                            <td
                                className={classes.spacer}
                                style={{ height: spaceAfter }}
                                colSpan={columns.length + 2}
                            />
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}, areFieldPropsEqual);
