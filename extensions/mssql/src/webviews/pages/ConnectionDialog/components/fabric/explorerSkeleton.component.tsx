/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Field,
    makeStyles,
    mergeClasses,
    Skeleton,
    SkeletonItem,
} from "@fluentui/react-components";
import { useFormStyles } from "../../../../common/forms/form.component";
import { CONTROL_HEIGHT } from "../../compactControls.styles";
import { DEFAULT_LIST_WIDTH, useSqlExplorerStyles } from "./sqlExplorer.styles";

const useStyles = makeStyles({
    /** Same box as a small input, so the placeholder does not jump when the control appears. */
    control: {
        width: "100%",
        height: `${CONTROL_HEIGHT}px`,
        borderRadius: "2px",
    },
    label: {
        width: "120px",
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
    const formStyles = useFormStyles();

    return (
        <div className={explorerStyles.sqlExplorerWrapper}>
            <div className={formStyles.formComponentDiv}>
                <Field
                    orientation="horizontal"
                    label={
                        <Skeleton aria-label={label} className={styles.label}>
                            <SkeletonItem size={12} />
                        </Skeleton>
                    }>
                    <div className={explorerStyles.pickers}>
                        <div className={explorerStyles.accountPicker}>
                            <ControlSkeleton label={label} />
                        </div>
                        <div className={explorerStyles.tenantPicker}>
                            <ControlSkeleton label={label} />
                        </div>
                    </div>
                </Field>
            </div>
            <div className={explorerStyles.frame}>
                <div className={explorerStyles.listPane} style={{ width: DEFAULT_LIST_WIDTH }}>
                    <div className={explorerStyles.listHeader}>
                        <Skeleton aria-label={label} className={styles.label}>
                            <SkeletonItem size={8} />
                        </Skeleton>
                    </div>
                    <div className={mergeClasses(explorerStyles.listSearch)}>
                        <ControlSkeleton label={label} />
                    </div>
                    <SkeletonRows count={8} label={label} />
                </div>
                <div className={explorerStyles.dragHandle} />
                <div className={explorerStyles.contentPane}>
                    <div className={explorerStyles.contentHeader}>
                        <div className={explorerStyles.contentTitleRow}>
                            <Skeleton aria-label={label} className={styles.label}>
                                <SkeletonItem size={12} />
                            </Skeleton>
                            <div className={explorerStyles.contentSearch}>
                                <ControlSkeleton label={label} />
                            </div>
                        </div>
                    </div>
                    <SkeletonRows count={9} columns={2} label={label} />
                </div>
            </div>
        </div>
    );
};
