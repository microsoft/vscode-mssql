/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as designer from "../../../sharedInterfaces/tableDesigner";
import { CoreRPCs } from "../../../sharedInterfaces/webview";
import { DefinitionPanelController } from "../../common/definitionPanel";
import { getCoreRPCs } from "../../common/utils";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import { ReactNode, RefObject, createContext, useContext, useMemo, useRef, useState } from "react";
import { findTabForPath, findTopLevelComponent, getModelAtPath, pathKey } from "./designerUtils";

export type DesignerArea = "main" | "properties";

/** Tabs of the bottom pane. */
export type ResultTab = "script" | "issues";

/**
 * The row whose properties are shown in the properties pane.
 */
export interface PropertiesTarget {
    /** Top-level table property, for example "columns". */
    tablePropertyName: string;
    rowIndex: number;
}

export interface TableDesignerUiState {
    activeTab: string;
    resultTab: ResultTab;
    isResultPaneVisible: boolean;
    properties: PropertiesTarget | undefined;
    /** Selected row index per table, keyed by the table's path key. */
    selectedRows: Record<string, number | undefined>;
    dismissedEditErrorId: number | undefined;
}

/**
 * Commands and UI actions. The object is created once, so components that only use it do not
 * render again when state changes.
 */
export interface TableDesignerActions extends CoreRPCs {
    initializeTableDesigner(): void;
    /**
     * Applies an edit. Resolves after the new state is received, with false when the edit was
     * rejected or failed.
     */
    processTableEdit(edit: designer.DesignerEdit): Promise<boolean>;
    publishChanges(): void;
    generateScript(): void;
    generatePreviewReport(): void;
    scriptAsCreate(): void;
    copyScriptAsCreateToClipboard(): void;
    closeDesigner(): void;
    continueEditing(): void;
    copyPublishErrorToClipboard(): void;

    setActiveTab(tabId: string): void;
    selectRow(tablePath: designer.DesignerPropertyPath, rowIndex: number | undefined): void;
    openProperties(target: PropertiesTarget): void;
    closeProperties(): void;
    /** Keeps selection and the properties pane on the right row after a row is removed or moved. */
    onRowsChanged(
        tablePath: designer.DesignerPropertyPath,
        change: { removed: number } | { from: number; to: number },
    ): void;

    setResultTab(tab: ResultTab): void;
    showResultPane(tab: ResultTab): void;
    toggleScriptPane(): void;
    setResultPaneVisible(visible: boolean): void;
    definitionPaneRef: RefObject<DefinitionPanelController | null>;

    dismissEditError(id: number): void;

    /** Registers the element that edits a property, so navigation can focus it. */
    registerField(area: DesignerArea, path: designer.DesignerPropertyPath, element: unknown): void;
    /**
     * Registers how a virtualized grid brings a row into view, so navigation can reach rows
     * that are not rendered.
     */
    registerRowRevealer(
        tablePropertyName: string,
        reveal: ((rowIndex: number) => void) | undefined,
    ): void;
    /** Shows the property at `path` (tab, row, properties pane) and focuses its editor. */
    navigateToPath(path: designer.DesignerPropertyPath): void;
    /** Focuses the editor for `path` once it is rendered. */
    focusPath(area: DesignerArea, path: designer.DesignerPropertyPath): void;
}

const TableDesignerContext = createContext<TableDesignerActions | undefined>(undefined);
const TableDesignerUiContext = createContext<TableDesignerUiState | undefined>(undefined);
const PendingEditsContext = createContext<number>(0);

export function useTableDesignerActions(): TableDesignerActions {
    const actions = useContext(TableDesignerContext);
    if (!actions) {
        throw new Error("useTableDesignerActions must be used within TableDesignerStateProvider");
    }
    return actions;
}

export function useTableDesignerUi(): TableDesignerUiState {
    const ui = useContext(TableDesignerUiContext);
    if (!ui) {
        throw new Error("useTableDesignerUi must be used within TableDesignerStateProvider");
    }
    return ui;
}

export function usePendingEditCount(): number {
    return useContext(PendingEditsContext);
}

const FOCUS_RETRY_FRAMES = 30;

function fieldKey(area: DesignerArea, path: designer.DesignerPropertyPath): string {
    return `${area}:${pathKey(path)}`;
}

interface TableDesignerProviderProps {
    children: ReactNode;
}

const TableDesignerStateProvider: React.FC<TableDesignerProviderProps> = ({ children }) => {
    const { extensionRpc, getSnapshot } = useVscodeWebview<
        designer.TableDesignerWebviewState,
        designer.TableDesignerReducers
    >();

    const [ui, setUi] = useState<TableDesignerUiState>({
        activeTab: designer.DesignerMainPaneTabs.Columns,
        resultTab: "script",
        // The definition pane starts collapsed; the header toggle opens it.
        isResultPaneVisible: false,
        properties: undefined,
        selectedRows: {},
        dismissedEditErrorId: undefined,
    });
    const [pendingEdits, setPendingEdits] = useState(0);

    const uiRef = useRef(ui);
    uiRef.current = ui;
    const definitionPaneRef = useRef<DefinitionPanelController | null>(
        undefined as unknown as DefinitionPanelController | null,
    );
    const fieldsRef = useRef(new Map<string, HTMLElement>());
    const rowRevealersRef = useRef(new Map<string, (rowIndex: number) => void>());
    const focusRequestRef = useRef(0);

    const actions = useMemo<TableDesignerActions>(() => {
        const getState = () => getSnapshot() ?? {};

        const focusPath = (area: DesignerArea, path: designer.DesignerPropertyPath) => {
            const request = ++focusRequestRef.current;
            const exact = fieldKey(area, path);
            const prefix = `${exact}/`;
            let frames = 0;
            let revealed = false;
            const tryFocus = () => {
                // A row of a large grid may not be rendered yet; scroll it into view first.
                if (!revealed && area === "main" && typeof path[1] === "number") {
                    revealed = true;
                    rowRevealersRef.current.get(String(path[0]))?.(path[1]);
                }
                if (request !== focusRequestRef.current) {
                    return;
                }
                let element = fieldsRef.current.get(exact);
                if (!element) {
                    for (const [key, candidate] of fieldsRef.current) {
                        if (key.startsWith(prefix)) {
                            element = candidate;
                            break;
                        }
                    }
                }
                if (element && element.isConnected) {
                    element.scrollIntoView({ block: "nearest", inline: "nearest" });
                    element.focus();
                    return;
                }
                if (++frames < FOCUS_RETRY_FRAMES) {
                    requestAnimationFrame(tryFocus);
                }
            };
            requestAnimationFrame(tryFocus);
        };

        const showResultPane = (tab: ResultTab) => {
            setUi((current) => ({ ...current, resultTab: tab }));
            definitionPaneRef.current?.openPanel(30);
        };

        return {
            ...getCoreRPCs(extensionRpc),

            initializeTableDesigner: () => {
                void extensionRpc.sendNotification(
                    designer.InitializeTableDesignerNotification.type,
                );
            },
            processTableEdit: async (edit) => {
                setPendingEdits((count) => count + 1);
                try {
                    const result = await extensionRpc.sendRequest(
                        designer.ProcessTableEditRequest.type,
                        { tableChangeInfo: edit },
                    );
                    return !!result?.applied;
                } catch (error) {
                    // The extension reports edit failures through state; this is a transport error.
                    extensionRpc.log.error("Table designer edit request failed", error);
                    return false;
                } finally {
                    setPendingEdits((count) => count - 1);
                }
            },
            publishChanges: () => {
                extensionRpc.action("publishChanges", { table: getState().tableInfo! });
            },
            generateScript: () => {
                extensionRpc.action("generateScript", { table: getState().tableInfo! });
            },
            generatePreviewReport: () => {
                extensionRpc.action("generatePreviewReport", { table: getState().tableInfo! });
            },
            scriptAsCreate: () => {
                const script = (getState().model?.["script"] as designer.InputBoxProperties)?.value;
                void extensionRpc.sendNotification(designer.ScriptAsCreateNotification.type, {
                    script: script ?? "",
                });
            },
            copyScriptAsCreateToClipboard: () => {
                const script = (getState().model?.["script"] as designer.InputBoxProperties)?.value;
                void extensionRpc.sendNotification(
                    designer.CopyScriptAsCreateToClipboardNotification.type,
                    { script: script ?? "" },
                );
            },
            closeDesigner: () => {
                void extensionRpc.sendNotification(designer.CloseDesignerNotification.type);
            },
            continueEditing: () => {
                extensionRpc.action("continueEditing", {});
            },
            copyPublishErrorToClipboard: () => {
                void extensionRpc.sendNotification(
                    designer.CopyPublishErrorToClipboardNotification.type,
                    { error: getState().publishingError ?? "" },
                );
            },

            setActiveTab: (tabId) => {
                setUi((current) =>
                    current.activeTab === tabId ? current : { ...current, activeTab: tabId },
                );
            },
            selectRow: (tablePath, rowIndex) => {
                setUi((current) => {
                    const key = pathKey(tablePath);
                    const followProperties =
                        rowIndex !== undefined &&
                        tablePath.length === 1 &&
                        current.properties?.tablePropertyName === tablePath[0] &&
                        current.properties.rowIndex !== rowIndex;
                    if (current.selectedRows[key] === rowIndex && !followProperties) {
                        return current;
                    }
                    return {
                        ...current,
                        selectedRows: { ...current.selectedRows, [key]: rowIndex },
                        properties: followProperties
                            ? { tablePropertyName: tablePath[0] as string, rowIndex: rowIndex! }
                            : current.properties,
                    };
                });
            },
            openProperties: (target) => {
                setUi((current) => ({
                    ...current,
                    properties: target,
                    selectedRows: {
                        ...current.selectedRows,
                        [target.tablePropertyName]: target.rowIndex,
                    },
                }));
            },
            closeProperties: () => {
                setUi((current) =>
                    current.properties ? { ...current, properties: undefined } : current,
                );
            },
            onRowsChanged: (tablePath, change) => {
                const adjust = (index: number | undefined): number | undefined => {
                    if (index === undefined) {
                        return undefined;
                    }
                    if ("removed" in change) {
                        if (index === change.removed) {
                            return undefined;
                        }
                        return index > change.removed ? index - 1 : index;
                    }
                    if (index === change.from) {
                        return change.to;
                    }
                    if (change.from < index && index <= change.to) {
                        return index - 1;
                    }
                    if (change.to <= index && index < change.from) {
                        return index + 1;
                    }
                    return index;
                };
                setUi((current) => {
                    const key = pathKey(tablePath);
                    let properties = current.properties;
                    if (tablePath.length === 1 && properties?.tablePropertyName === tablePath[0]) {
                        const rowIndex = adjust(properties.rowIndex);
                        properties =
                            rowIndex === undefined ? undefined : { ...properties, rowIndex };
                    }
                    return {
                        ...current,
                        properties,
                        selectedRows: {
                            ...current.selectedRows,
                            [key]: adjust(current.selectedRows[key]),
                        },
                    };
                });
            },

            setResultTab: (tab) => {
                setUi((current) => ({ ...current, resultTab: tab }));
            },
            showResultPane,
            toggleScriptPane: () => {
                const pane = definitionPaneRef.current;
                if (!pane) {
                    return;
                }
                const isScriptVisible = !pane.isCollapsed() && uiRef.current.resultTab === "script";
                if (isScriptVisible) {
                    pane.closePanel();
                } else {
                    showResultPane("script");
                }
            },
            setResultPaneVisible: (visible) => {
                setUi((current) =>
                    current.isResultPaneVisible === visible
                        ? current
                        : { ...current, isResultPaneVisible: visible },
                );
            },
            definitionPaneRef,

            dismissEditError: (id) => {
                setUi((current) => ({ ...current, dismissedEditErrorId: id }));
            },

            registerField: (area, path, element) => {
                const key = fieldKey(area, path);
                if (element instanceof HTMLElement) {
                    fieldsRef.current.set(key, element);
                } else {
                    fieldsRef.current.delete(key);
                }
            },
            registerRowRevealer: (tablePropertyName, reveal) => {
                if (reveal) {
                    rowRevealersRef.current.set(tablePropertyName, reveal);
                } else {
                    rowRevealersRef.current.delete(tablePropertyName);
                }
            },
            focusPath,
            navigateToPath: (path) => {
                const state = getState();
                const tab = findTabForPath(state.view, path);
                const tableName = path[0];
                const component = findTopLevelComponent(state.view, tableName);
                const rowIndex = path[1];
                setUi((current) => ({ ...current, activeTab: tab?.id ?? current.activeTab }));

                if (component?.componentType !== "table" || typeof rowIndex !== "number") {
                    focusPath("main", path);
                    return;
                }
                const tableProperties =
                    component.componentProperties as designer.DesignerTableProperties;
                const rowExists = getModelAtPath(state.model, [tableName, rowIndex]) !== undefined;
                if (!rowExists) {
                    focusPath("main", [tableName]);
                    return;
                }
                // A row-level issue (for example, an index without columns) is usually fixed in
                // the properties pane, so open it and keep focus on the row in the grid.
                const isRowIssue = path.length === 2;
                const shownInGrid =
                    isRowIssue ||
                    (path.length === 3 && !!tableProperties.columns?.includes(String(path[2])));
                const showProperties =
                    (isRowIssue || !shownInGrid) &&
                    tableProperties.showItemDetailInPropertiesView !== false;
                setUi((current) => ({
                    ...current,
                    properties: showProperties
                        ? { tablePropertyName: String(tableName), rowIndex }
                        : current.properties,
                    selectedRows: { ...current.selectedRows, [String(tableName)]: rowIndex },
                }));
                focusPath(shownInGrid ? "main" : "properties", path);
            },
        };
    }, [extensionRpc, getSnapshot]);

    return (
        <TableDesignerContext.Provider value={actions}>
            <TableDesignerUiContext.Provider value={ui}>
                <PendingEditsContext.Provider value={pendingEdits}>
                    {children}
                </PendingEditsContext.Provider>
            </TableDesignerUiContext.Provider>
        </TableDesignerContext.Provider>
    );
};

export { TableDesignerContext, TableDesignerStateProvider };
