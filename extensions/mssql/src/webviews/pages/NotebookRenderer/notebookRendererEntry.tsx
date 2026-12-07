/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, Root } from "react-dom/client";
import { NotebookGridHost } from "./notebookGridHost";
import { NotebookResultGrid, NotebookResultGridProps } from "./notebookResultGrid";
import { NotebookResultsOutput } from "./notebookResultsOutput";
import { NotebookResultsToolbar } from "./notebookResultsToolbar";
import type {
    NotebookQueryResultOutputData,
    SavedNotebookResultSetOutputData,
} from "../../../sharedInterfaces/notebookQueryResult";
import { locConstants } from "../../common/locConstants";
import "./notebookResults.css";

// VS Code notebook renderer types (inline to avoid adding @types/vscode-notebook-renderer dependency)
interface OutputItem {
    readonly id: string;
    readonly mime: string;
    text(): string;
    json(): any;
    data(): Uint8Array;
}

interface RendererContext {
    readonly workspace: { readonly isTrusted: boolean };
    readonly settings: { readonly lineLimit: number };
    postMessage?: (message: unknown) => void;
    onDidReceiveMessage?: (listener: (message: unknown) => void) => { dispose: () => void };
}

interface RenderOutputInfo {
    renderOutputItem(data: OutputItem, element: HTMLElement): void;
    disposeOutputItem?(id?: string): void;
}

type ActivationFunction = (
    context: RendererContext,
) => RenderOutputInfo | Promise<RenderOutputInfo>;

function isNotebookResultsOutputData(data: unknown): data is NotebookQueryResultOutputData {
    return (
        !!data &&
        typeof data === "object" &&
        (data as { version?: unknown }).version === 1 &&
        Array.isArray((data as { blocks?: unknown }).blocks)
    );
}

function isSavedNotebookResultSetOutputData(
    data: unknown,
): data is SavedNotebookResultSetOutputData {
    if (!data || typeof data !== "object") {
        return false;
    }

    const candidate = data as Partial<NotebookResultGridProps>;
    return (
        Array.isArray(candidate.columnInfo) &&
        Array.isArray(candidate.rows) &&
        typeof candidate.rowCount === "number"
    );
}

interface MountedOutput {
    root: Root;
    element: HTMLElement;
}

// Track React roots per output item for proper cleanup
const mountedOutputs = new Map<string, MountedOutput>();

function unmountOutput(id: string): void {
    const mounted = mountedOutputs.get(id);
    if (mounted) {
        mounted.root.unmount();
        mountedOutputs.delete(id);
    }
}

/**
 * Get the React root for an output item, reusing the existing root when VS Code
 * renders the same output into the same element again.
 *
 * VS Code updates an output in place (same output id, same element) when a cell
 * is re-run and produces the same number of outputs. Reusing the root keeps the
 * previous results on screen until the new ones are committed, instead of
 * clearing the element first.
 */
function getOrCreateRoot(id: string, element: HTMLElement): Root {
    const mounted = mountedOutputs.get(id);
    if (mounted?.element === element) {
        return mounted.root;
    }

    unmountOutput(id);
    element.innerHTML = "";
    const root = createRoot(element);
    mountedOutputs.set(id, { root, element });
    return root;
}

function renderMessage(id: string, element: HTMLElement, message: string): void {
    unmountOutput(id);
    element.textContent = message;
}

export const activate: ActivationFunction = (context: RendererContext) => {
    const postMessage = context.postMessage?.bind(context);
    return {
        renderOutputItem(data: OutputItem, element: HTMLElement) {
            let parsedData: NotebookQueryResultOutputData | SavedNotebookResultSetOutputData;
            try {
                parsedData = data.json();
            } catch {
                renderMessage(
                    data.id,
                    element,
                    locConstants.queryResult.errorFailedToParseQueryResultData,
                );
                return;
            }

            let content: ReactElement;
            if (isNotebookResultsOutputData(parsedData)) {
                content = (
                    <NotebookResultsOutput
                        blocks={parsedData.blocks}
                        copyAsCsvOptions={parsedData.copyAsCsvOptions}
                        postMessage={postMessage}
                    />
                );
            } else if (isSavedNotebookResultSetOutputData(parsedData)) {
                content = (
                    <>
                        <NotebookResultsToolbar
                            columnInfo={parsedData.columnInfo}
                            rows={parsedData.rows}
                            resultSetIndex={0}
                            postMessage={postMessage}
                        />
                        <NotebookResultGrid
                            columnInfo={parsedData.columnInfo}
                            rows={parsedData.rows}
                            rowCount={parsedData.rowCount}
                            addBottomSpacing={parsedData.addBottomSpacing}
                            postMessage={postMessage}
                        />
                    </>
                );
            } else {
                renderMessage(
                    data.id,
                    element,
                    locConstants.queryResult.errorUnrecognizedQueryResultData,
                );
                return;
            }

            const root = getOrCreateRoot(data.id, element);
            // VS Code measures the output element as soon as renderOutputItem returns
            // and reports that height to the notebook. A normal root.render() commits
            // asynchronously, so VS Code would measure an empty element, collapse the
            // output to 0px, and rely on its ResizeObserver to notice the grid later.
            // That observer can miss the change when the final height matches the
            // previous run's height, leaving the results hidden. Render synchronously
            // so the grid is in the DOM before VS Code measures it.
            flushSync(() => root.render(<NotebookGridHost>{content}</NotebookGridHost>));
        },

        disposeOutputItem(id?: string) {
            if (id) {
                unmountOutput(id);
            } else {
                // Dispose all
                for (const { root } of mountedOutputs.values()) {
                    root.unmount();
                }
                mountedOutputs.clear();
            }
        },
    };
};
