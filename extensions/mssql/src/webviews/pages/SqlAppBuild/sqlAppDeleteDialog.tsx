/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogBody,
    DialogContent,
    DialogSurface,
    DialogTitle,
    Input,
    makeStyles,
    mergeClasses,
    tokens,
    Tooltip,
} from "@fluentui/react-components";
import {
    CheckmarkCircle20Filled,
    Cloud16Regular,
    Desktop16Regular,
    Folder16Regular,
    Warning20Filled,
} from "@fluentui/react-icons";
import { useId, useState } from "react";

import { locConstants } from "../../common/locConstants";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppBuildReducers,
    SqlAppBuildWebviewState,
    SqlAppDeleteAppRequest,
    SqlAppDeleteDialog,
    SqlAppDeletePart,
    SqlAppDeletePartId,
    SqlAppDeleteStep,
    SqlAppDeletion,
    SqlAppDeletionAction,
    SqlAppDeletionActionRequest,
} from "../../../sharedInterfaces/sqlAppBuild";
import { colors, StepIcon } from "./sqlAppBuildCommon";

const useStyles = makeStyles({
    surface: {
        maxWidth: "520px",
    },
    content: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalM,
    },
    note: {
        margin: 0,
        color: colors.muted,
    },
    parts: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
    },
    part: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
        border: `1px solid ${colors.border}`,
        borderRadius: tokens.borderRadiusLarge,
        backgroundColor: colors.card,
    },
    partOff: {
        opacity: 0.6,
    },
    partIcon: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "28px",
        height: "28px",
        flexShrink: 0,
        borderRadius: tokens.borderRadiusMedium,
        border: `1px solid ${colors.border}`,
        color: colors.muted,
    },
    partText: {
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
    },
    partTitle: {
        fontWeight: tokens.fontWeightSemibold,
    },
    partDetail: {
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
    confirm: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalXS,
    },
    confirmName: {
        fontFamily: colors.mono,
        fontWeight: tokens.fontWeightSemibold,
    },
    danger: {
        backgroundColor: "var(--vscode-statusBarItem-errorBackground, #c72e0f)",
        color: "var(--vscode-statusBarItem-errorForeground, #ffffff)",
        border: "1px solid transparent",
        ":hover": {
            backgroundColor:
                "color-mix(in srgb, var(--vscode-statusBarItem-errorBackground, #c72e0f) 85%, black)",
            color: "var(--vscode-statusBarItem-errorForeground, #ffffff)",
        },
        ":hover:active": {
            backgroundColor:
                "color-mix(in srgb, var(--vscode-statusBarItem-errorBackground, #c72e0f) 75%, black)",
            color: "var(--vscode-statusBarItem-errorForeground, #ffffff)",
        },
        ":disabled": {
            opacity: 0.5,
        },
    },
    progressHead: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
    },
    count: {
        marginLeft: "auto",
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        fontWeight: tokens.fontWeightRegular,
        fontVariantNumeric: "tabular-nums",
    },
    passed: {
        color: colors.passed,
    },
    failed: {
        color: colors.failed,
    },
    track: {
        height: "4px",
        borderRadius: "2px",
        backgroundColor: colors.track,
        overflow: "hidden",
    },
    fill: {
        height: "100%",
        borderRadius: "2px",
        backgroundColor: colors.done,
        transitionProperty: "width",
        transitionDuration: "300ms",
    },
    fillPassed: {
        backgroundColor: colors.passed,
    },
    fillFailed: {
        backgroundColor: colors.failed,
    },
    steps: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
    },
    step: {
        display: "grid",
        gridTemplateColumns: "16px 1fr",
        columnGap: tokens.spacingHorizontalS,
        alignItems: "center",
        minHeight: "24px",
    },
    stepIcon: {
        display: "inline-flex",
        justifyContent: "center",
    },
    stepWaiting: {
        color: colors.muted,
    },
    stepError: {
        gridColumn: "2",
        color: colors.failed,
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
});

/** Shows `name` inside `text` in its own style; translations keep the name as it is. */
const WithName = ({ text, name, className }: { text: string; name: string; className: string }) => {
    const at = text.indexOf(name);
    if (at < 0) {
        return <>{text}</>;
    }
    return (
        <>
            {text.slice(0, at)}
            <span className={className}>{name}</span>
            {text.slice(at + name.length)}
        </>
    );
};

const PartIcon = ({ id }: { id: SqlAppDeletePartId }) => {
    switch (id) {
        case "online":
            return <Cloud16Regular />;
        case "local":
            return <Desktop16Regular />;
        default:
            return <Folder16Regular />;
    }
};

/**
 * Delete App's popup on the app's page. First it offers the parts to delete; the folder holds
 * the record of the others, so choosing it chooses them too. Then it shows each part's progress,
 * and the parts left can be tried again or dismissed.
 */
export const SqlAppDeleteDialogView = ({
    appName,
    dialog,
    deletion,
}: {
    appName: string;
    dialog: SqlAppDeleteDialog;
    deletion: SqlAppDeletion | undefined;
}) => {
    const classes = useStyles();
    const { extensionRpc } = useVscodeWebview<SqlAppBuildWebviewState, SqlAppBuildReducers>();
    const act = (action: SqlAppDeletionAction) =>
        void extensionRpc.sendRequest(SqlAppDeletionActionRequest.type, { action });
    const running = deletion?.running === true;
    return (
        <Dialog
            open
            modalType={running ? "alert" : "modal"}
            onOpenChange={(_, data) => !data.open && !running && act("close")}>
            <DialogSurface className={classes.surface}>
                {deletion ? (
                    <Progress deletion={deletion} act={act} />
                ) : (
                    <Choose
                        appName={appName}
                        parts={dialog.parts}
                        onCancel={() => act("close")}
                        onDelete={(parts) =>
                            void extensionRpc.sendRequest(SqlAppDeleteAppRequest.type, { parts })
                        }
                    />
                )}
            </DialogSurface>
        </Dialog>
    );
};

const Choose = ({
    appName,
    parts,
    onCancel,
    onDelete,
}: {
    appName: string;
    parts: SqlAppDeletePart[];
    onCancel: () => void;
    onDelete: (parts: SqlAppDeletePartId[]) => void;
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const confirmId = useId();
    const [checked, setChecked] = useState(
        () => new Set(parts.filter((p) => p.checked && !p.disabledReason).map((p) => p.id)),
    );
    const [typed, setTyped] = useState("");
    const folder = checked.has("folder");
    // With the folder, every other part goes too.
    const isChecked = (part: SqlAppDeletePart) =>
        !part.disabledReason && (checked.has(part.id) || folder);
    const chosen = parts.filter(isChecked).map((p) => p.id);
    const deletesData = chosen.includes("online") || chosen.includes("local");
    const confirmed = !deletesData || typed.trim() === appName;
    const toggle = (id: SqlAppDeletePartId, on: boolean) =>
        setChecked((current) => {
            const next = new Set(current);
            if (on) {
                next.add(id);
            } else {
                next.delete(id);
            }
            return next;
        });

    return (
        <DialogBody>
            <DialogTitle>{loc.deleteDialogTitle(appName)}</DialogTitle>
            <DialogContent className={classes.content}>
                <p className={classes.note}>{loc.deleteDialogNote}</p>
                <ul className={classes.parts}>
                    {parts.map((part) => {
                        const locked = part.id !== "folder" && folder;
                        const row = (
                            <li
                                key={part.id}
                                className={mergeClasses(
                                    classes.part,
                                    part.disabledReason !== undefined && classes.partOff,
                                )}>
                                <Checkbox
                                    checked={isChecked(part)}
                                    disabled={part.disabledReason !== undefined || locked}
                                    aria-label={part.title}
                                    onChange={(_, data) => toggle(part.id, data.checked === true)}
                                />
                                <span className={classes.partIcon} aria-hidden>
                                    <PartIcon id={part.id} />
                                </span>
                                <span className={classes.partText}>
                                    <span className={classes.partTitle}>{part.title}</span>
                                    <span className={classes.partDetail}>
                                        {part.disabledReason ?? part.detail}
                                    </span>
                                </span>
                            </li>
                        );
                        return locked ? (
                            <Tooltip
                                key={part.id}
                                content={loc.deleteFolderTakesAll}
                                relationship="description">
                                {row}
                            </Tooltip>
                        ) : (
                            row
                        );
                    })}
                </ul>
                {deletesData && (
                    <div className={classes.confirm}>
                        <label htmlFor={confirmId}>
                            {chosen.includes("online")
                                ? loc.deleteConfirmOnline
                                : loc.deleteConfirmLocal}{" "}
                            <WithName
                                text={loc.deleteTypeToConfirm(appName)}
                                name={appName}
                                className={classes.confirmName}
                            />
                        </label>
                        <Input
                            id={confirmId}
                            value={typed}
                            autoComplete="off"
                            spellCheck={false}
                            onChange={(_, data) => setTyped(data.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && confirmed && chosen.length > 0) {
                                    onDelete(chosen);
                                }
                            }}
                        />
                    </div>
                )}
            </DialogContent>
            <DialogActions>
                <Button appearance="secondary" onClick={onCancel}>
                    {loc.cancel}
                </Button>
                <Button
                    className={classes.danger}
                    disabled={chosen.length === 0 || !confirmed}
                    onClick={() => onDelete(chosen)}>
                    {loc.deleteItems(chosen.length)}
                </Button>
            </DialogActions>
        </DialogBody>
    );
};

const stepStateLabel = (step: SqlAppDeleteStep): string => {
    const loc = locConstants.sqlAppBuild;
    return {
        waiting: loc.deleteStepWaiting,
        running: loc.deleteStepRunning,
        done: loc.deleteStepDone,
        failed: loc.deleteStepFailed,
    }[step.state];
};

const Progress = ({
    deletion,
    act,
}: {
    deletion: SqlAppDeletion;
    act: (action: SqlAppDeletionAction) => void;
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const total = deletion.steps.length;
    const finished = deletion.steps.filter((s) => s.state === "done" || s.state === "failed");
    const left = deletion.steps.filter((s) => s.state === "failed").length;
    const failed = !deletion.running && left > 0;
    const deleted = !deletion.running && left === 0;
    const folderGone = deletion.steps.some((s) => s.id === "folder" && s.state === "done");
    const title = deletion.running
        ? loc.deletingApp(deletion.name)
        : failed
          ? loc.notFullyDeleted(deletion.name)
          : loc.deletedApp(deletion.name);
    const percent = total === 0 ? 100 : Math.round((finished.length / total) * 100);

    return (
        <DialogBody>
            <DialogTitle className={classes.progressHead}>
                {deleted ? (
                    <CheckmarkCircle20Filled className={classes.passed} aria-hidden />
                ) : failed ? (
                    <Warning20Filled className={classes.failed} aria-hidden />
                ) : undefined}
                <span aria-live="polite">{title}</span>
                {deletion.running && (
                    <span className={classes.count}>
                        {loc.deletingStep(Math.min(finished.length + 1, total), total)}
                    </span>
                )}
            </DialogTitle>
            <DialogContent className={classes.content}>
                {!deletion.running && (
                    <p className={classes.note}>
                        {failed
                            ? loc.partsLeft(left, total)
                            : folderGone
                              ? loc.deletedAppDetail
                              : loc.deletedPartsDetail}
                    </p>
                )}
                <div
                    className={classes.track}
                    role="progressbar"
                    aria-label={title}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percent}>
                    <div
                        className={mergeClasses(
                            classes.fill,
                            deleted && classes.fillPassed,
                            failed && classes.fillFailed,
                        )}
                        style={{ width: `${percent}%` }}
                    />
                </div>
                <ul className={classes.steps}>
                    {deletion.steps.map((step) => (
                        <li
                            key={step.id}
                            className={classes.step}
                            aria-label={`${step.label}: ${stepStateLabel(step)}`}>
                            <span className={classes.stepIcon} aria-hidden>
                                <StepIcon
                                    state={step.state === "waiting" ? "pending" : step.state}
                                />
                            </span>
                            <span
                                className={
                                    step.state === "waiting" ? classes.stepWaiting : undefined
                                }>
                                {step.label}
                            </span>
                            {step.error && <span className={classes.stepError}>{step.error}</span>}
                        </li>
                    ))}
                </ul>
            </DialogContent>
            {!deletion.running && (
                <DialogActions>
                    {failed && (
                        <>
                            <Tooltip content={loc.dismissDeletionHint} relationship="description">
                                <Button appearance="secondary" onClick={() => act("dismiss")}>
                                    {loc.dismissDeletion}
                                </Button>
                            </Tooltip>
                            <Button appearance="secondary" onClick={() => act("close")}>
                                {loc.closePage}
                            </Button>
                            <Button appearance="primary" onClick={() => act("retry")}>
                                {loc.tryAgain}
                            </Button>
                        </>
                    )}
                    {deleted && (
                        <Button appearance="primary" onClick={() => act("close")}>
                            {loc.closePage}
                        </Button>
                    )}
                </DialogActions>
            )}
        </DialogBody>
    );
};
