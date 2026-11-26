/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles } from "@fluentui/react-components";
import { Search24Regular } from "@fluentui/react-icons";
import React, { useMemo } from "react";
import core from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { PromptCard } from "./promptCard";
import { useGalleryState } from "./sqlAppRoot";
import {
    borderColor,
    colors,
    CopyTextButton,
    EmptyState,
    FeatureChip,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";

const useStyles = makeStyles({
    groups: {
        display: "flex",
        flexDirection: "column",
        gap: "20px",
    },
    groupHead: {
        display: "flex",
        alignItems: "baseline",
        gap: "8px",
    },
    count: {
        color: colors.muted,
        fontSize: "12px",
    },
    rows: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        border: `1px solid ${borderColor}`,
        borderRadius: "4px",
        backgroundColor: "var(--vscode-editorWidget-background)",
    },
    row: {
        display: "flex",
        alignItems: "center",
        gap: "12px",
        padding: "8px 12px",
        borderTop: `1px solid ${borderColor}`,
        ":first-child": {
            borderTop: "none",
        },
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    rowText: {
        flex: "1 1 auto",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        gap: "2px",
    },
    rowTitle: {
        margin: 0,
        fontSize: "13px",
        fontWeight: 600,
    },
    rowDescription: {
        color: colors.muted,
    },
    chipCell: {
        flexShrink: 0,
    },
    intro: {
        margin: 0,
        color: colors.muted,
    },
    grid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
        gap: "12px",
        alignItems: "start",
    },
});

/** Building blocks tab: compact rows grouped as in spec 12.6, each with Copy. */
export const BlocksTab: React.FC = () => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { filters } = useGalleryState();
    const groups = useMemo(() => core.groupedBlocks(catalog, filters.q), [catalog, filters.q]);
    if (groups.length === 0) {
        return <EmptyState icon={<Search24Regular />} text={loc.noBlockResults} />;
    }
    return (
        <div className={classes.groups}>
            {groups.map(({ group, blocks }) => (
                <section
                    key={group.id}
                    className={shared.section}
                    aria-labelledby={`group-${group.id}`}>
                    <div className={classes.groupHead}>
                        <h2 id={`group-${group.id}`} className={shared.sectionHeading}>
                            {group.label}
                        </h2>
                        <span className={classes.count}>{blocks.length}</span>
                    </div>
                    <ul className={classes.rows}>
                        {blocks.map((block) => (
                            <li key={block.id} className={classes.row}>
                                <div className={classes.rowText}>
                                    <h3 className={classes.rowTitle}>{block.title}</h3>
                                    <span className={classes.rowDescription}>
                                        {block.description}
                                    </span>
                                </div>
                                <span className={classes.chipCell}>
                                    <FeatureChip>{block.adds}</FeatureChip>
                                </span>
                                <CopyTextButton
                                    kind="block"
                                    id={block.id}
                                    ariaLabel={loc.copyPromptFor(block.title)}
                                    getText={() =>
                                        core.renderBlockPrompt(catalog, block, { host: "web" }).text
                                    }
                                />
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
};

/** Prompts tab: the prompt library by stage, expandable cards with Copy. */
export const PromptsTab: React.FC = () => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { filters } = useGalleryState();
    const groups = useMemo(() => core.groupedPrompts(catalog, filters.q), [catalog, filters.q]);
    if (groups.every((g) => g.prompts.length === 0)) {
        return <EmptyState icon={<Search24Regular />} text={loc.noPromptResults} />;
    }
    return (
        <div className={classes.groups}>
            {groups
                .filter((g) => g.prompts.length > 0)
                .map(({ stage, prompts }) => (
                    <section
                        key={stage.id}
                        className={shared.section}
                        aria-labelledby={`stage-${stage.id}`}>
                        <div className={classes.groupHead}>
                            <h2 id={`stage-${stage.id}`} className={shared.sectionHeading}>
                                {stage.label}
                            </h2>
                            <span className={classes.count}>{prompts.length}</span>
                        </div>
                        <p className={classes.intro}>{stage.intro}</p>
                        <div className={classes.grid}>
                            {prompts.map((p) => (
                                <PromptCard key={p.id} prompt={p} mode="library" host="web" />
                            ))}
                        </div>
                    </section>
                ))}
        </div>
    );
};
