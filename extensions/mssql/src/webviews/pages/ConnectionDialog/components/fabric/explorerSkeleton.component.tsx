/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { makeStyles, Skeleton, SkeletonItem } from "@fluentui/react-components";
import { CONTROL_HEIGHT } from "../../compactControls.styles";
import { useSqlExplorerStyles } from "./sqlExplorer.styles";

const useStyles = makeStyles({
    leftPane: {
        width: "250px",
        flexShrink: 0,
        borderRight: "1px solid var(--vscode-panel-border)",
        backgroundColor: "var(--vscode-sideBar-background)",
    },
    /** Same box as a small input, so the placeholder does not jump when the control appears. */
    control: {
        width: "100%",
        height: `${CONTROL_HEIGHT}px`,
        borderRadius: "2px",
    },
});

/** A placeholder with the size of a small input or dropdown. */
export const ControlSkeleton = ({ label }: { label: string }) => {
    const styles = useStyles();
    return (
        <Skeleton aria-label={label} aria-busy="true" style={{ flex: 1, minWidth: 0 }}>
            <SkeletonItem className={styles.control} />
        </Skeleton>
    );
};

/** Placeholder rows for a list or grid while it loads. Each cell fills its column. */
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

    return (
        <Skeleton aria-label={label} aria-busy="true">
            {Array.from({ length: count }, (_, row) => (
                <div key={row} className={explorerStyles.skeletonRow}>
                    <SkeletonItem shape="square" size={16} />
                    {Array.from({ length: columns }, (_, column) => (
                        <div key={column} className={explorerStyles.skeletonCell}>
                            <SkeletonItem size={12} />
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
            <div className={explorerStyles.frame}>
                <div className={explorerStyles.toolbar}>
                    {[0, 1].map((i) => (
                        <div key={i} className={explorerStyles.toolbarField}>
                            <ControlSkeleton label={label} />
                        </div>
                    ))}
                </div>
                <div className={explorerStyles.workspaceExplorer}>
                    <div className={styles.leftPane}>
                        <div className={explorerStyles.paneHeader}>
                            <ControlSkeleton label={label} />
                        </div>
                        <SkeletonRows count={8} label={label} />
                    </div>
                    <div className={explorerStyles.workspaceContentList}>
                        <div className={explorerStyles.paneHeader}>
                            <ControlSkeleton label={label} />
                        </div>
                        <SkeletonRows count={8} columns={2} label={label} />
                    </div>
                </div>
            </div>
        </div>
    );
};
