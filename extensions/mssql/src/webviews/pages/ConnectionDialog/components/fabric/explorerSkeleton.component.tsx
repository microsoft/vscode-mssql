/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles, Skeleton, SkeletonItem } from "@fluentui/react-components";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";

const useStyles = makeStyles({
    headerRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: "12px",
        marginBottom: "8px",
    },
    headerField: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        flex: "1 1 180px",
        maxWidth: "280px",
    },
    leftPane: {
        width: "250px",
        flexShrink: 0,
        borderRight: "1px solid var(--vscode-panel-border)",
    },
    cell: {
        flex: 1,
    },
});

/** Varies the bar widths so the placeholder looks like text, not a grid. */
const widthFor = (index: number) => `${55 + ((index * 23) % 40)}%`;

/** Placeholder rows for a list or grid while it loads. */
export const SkeletonRows = ({
    count,
    columns = 1,
    label,
}: {
    count: number;
    /** Number of text cells after the icon. */
    columns?: number;
    label: string;
}) => {
    const explorerStyles = useSqlExplorerStyles();
    const styles = useStyles();

    return (
        <Skeleton aria-label={label} aria-busy="true">
            {Array.from({ length: count }, (_, row) => (
                <div key={row} className={explorerStyles.skeletonRow}>
                    <SkeletonItem shape="square" size={16} />
                    {Array.from({ length: columns }, (_, column) => (
                        <div key={column} className={styles.cell}>
                            <SkeletonItem size={12} style={{ width: widthFor(row + column) }} />
                        </div>
                    ))}
                </div>
            ))}
        </Skeleton>
    );
};

/** The explorer's shape, shown while accounts load. */
export const SqlExplorerSkeleton = ({ label }: { label: string }) => {
    const explorerStyles = useSqlExplorerStyles();
    const styles = useStyles();

    return (
        <div className={explorerStyles.sqlExplorerWrapper}>
            <Skeleton aria-label={label} aria-busy="true">
                <div className={styles.headerRow}>
                    {[0, 1].map((i) => (
                        <div key={i} className={styles.headerField}>
                            <SkeletonItem size={12} style={{ width: "40%" }} />
                            <SkeletonItem size={24} />
                        </div>
                    ))}
                </div>
            </Skeleton>
            <div className={explorerStyles.workspaceExplorer}>
                <div className={styles.leftPane}>
                    <div className={explorerStyles.paneHeader}>
                        <Skeleton className={styles.cell}>
                            <SkeletonItem size={24} />
                        </Skeleton>
                    </div>
                    <SkeletonRows count={8} label={label} />
                </div>
                <div className={explorerStyles.workspaceContentList}>
                    <div className={explorerStyles.paneHeader}>
                        <Skeleton className={styles.cell}>
                            <SkeletonItem size={24} />
                        </Skeleton>
                    </div>
                    <SkeletonRows count={8} columns={2} label={label} />
                </div>
            </div>
        </div>
    );
};
