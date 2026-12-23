/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";
import { Fragment } from "react";

const useStyles = makeStyles({
    match: {
        backgroundColor: "var(--vscode-editor-findMatchHighlightBackground)",
        color: "inherit",
        borderRadius: "2px",
        "@media (forced-colors: active)": {
            backgroundColor: "Highlight",
            color: "HighlightText",
        },
    },
});

/** Whether `text` contains `query`, ignoring case. An empty query matches everything. */
export function matchesQuery(text: string | undefined, query: string): boolean {
    const q = query.trim().toLowerCase();
    return !q || (text ?? "").toLowerCase().includes(q);
}

/**
 * Renders `text` with every case-insensitive occurrence of `query` highlighted. `matchClassName`
 * replaces the default look of a match.
 */
export const HighlightedText = ({
    text,
    query,
    matchClassName,
}: {
    text: string;
    query: string;
    matchClassName?: string;
}) => {
    const styles = useStyles();
    const q = query.trim().toLowerCase();

    if (!q || !text) {
        return <>{text}</>;
    }

    const lower = text.toLowerCase();
    const parts: React.ReactNode[] = [];
    let start = 0;
    let index = lower.indexOf(q);

    while (index !== -1) {
        if (index > start) {
            parts.push(<Fragment key={`t${start}`}>{text.slice(start, index)}</Fragment>);
        }
        parts.push(
            <mark key={`m${index}`} className={matchClassName ?? styles.match}>
                {text.slice(index, index + q.length)}
            </mark>,
        );
        start = index + q.length;
        index = lower.indexOf(q, start);
    }

    if (start < text.length) {
        parts.push(<Fragment key={`t${start}`}>{text.slice(start)}</Fragment>);
    }

    return <>{parts}</>;
};
