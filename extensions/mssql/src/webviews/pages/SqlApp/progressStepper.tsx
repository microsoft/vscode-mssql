/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, makeStyles, mergeClasses, Spinner } from "@fluentui/react-components";
import {
    CheckmarkCircle16Filled,
    Circle16Regular,
    ErrorCircle16Filled,
} from "@fluentui/react-icons";
import React, { useEffect, useRef } from "react";
import { ProgressStep } from "../../../sharedInterfaces/sqlApp/sqlApp";
import { locConstants } from "../../common/locConstants";
import { colors } from "./sqlAppParts";
import { useSqlApp } from "./sqlAppStateProvider";
import { formatDuration, useNow } from "./sqlAppUtils";

const useStyles = makeStyles({
    list: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
    },
    step: {
        display: "grid",
        gridTemplateColumns: "16px minmax(0, 1fr) auto",
        columnGap: "10px",
        alignItems: "start",
        position: "relative",
        paddingBottom: "14px",
        ":last-child": {
            paddingBottom: 0,
        },
    },
    // The connector between step icons.
    rail: {
        position: "absolute",
        left: "7.5px",
        top: "20px",
        bottom: "2px",
        width: "1px",
        backgroundColor:
            "var(--vscode-contrastBorder, var(--vscode-widget-border, var(--vscode-editorWidget-border)))",
    },
    icon: {
        display: "inline-flex",
        width: "16px",
        height: "18px",
        alignItems: "center",
    },
    label: {
        minWidth: 0,
    },
    pending: {
        color: colors.muted,
    },
    running: {
        fontWeight: 600,
    },
    time: {
        fontSize: "12px",
        color: colors.muted,
        fontVariantNumeric: "tabular-nums",
        whiteSpace: "nowrap",
    },
    error: {
        gridColumn: "2 / 4",
        marginTop: "4px",
        display: "flex",
        flexDirection: "column",
        gap: "6px",
    },
    errorText: {
        color: "var(--vscode-errorForeground)",
    },
    actions: {
        display: "flex",
        gap: "6px",
        flexWrap: "wrap",
    },
});

/** C22 progress stepper: pending, running with elapsed time, done with duration, failed. */
export const ProgressStepper: React.FC<{
    steps: ProgressStep[];
    label: string;
    onAction: (step: ProgressStep, actionId: "retry" | "showOutput" | "useFreeDatabase") => void;
}> = ({ steps, label, onAction }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const { announce } = useSqlApp();
    const running = steps.some((s) => s.status === "running");
    const now = useNow(running);

    // Announce step changes.
    const previous = useRef(new Map(steps.map((s) => [s.id, s.status])));
    useEffect(() => {
        const names = {
            pending: loc.stepPending,
            running: loc.stepRunning,
            done: loc.stepDone,
            failed: loc.stepFailed,
        };
        for (const s of steps) {
            if (previous.current.get(s.id) !== s.status && s.status !== "pending") {
                announce(loc.stepAnnouncement(s.label, names[s.status]));
            }
        }
        previous.current = new Map(steps.map((s) => [s.id, s.status]));
    }, [steps]);

    return (
        <ol className={classes.list} aria-label={label}>
            {steps.map((s, i) => {
                const statusName =
                    s.status === "done"
                        ? loc.stepDone
                        : s.status === "failed"
                          ? loc.stepFailed
                          : s.status === "running"
                            ? loc.stepRunning
                            : loc.stepPending;
                let time: string | undefined;
                if (s.status === "running" && s.startedAt) {
                    time = formatDuration(now - s.startedAt);
                } else if (s.status === "done" && s.startedAt && s.endedAt) {
                    time = formatDuration(s.endedAt - s.startedAt);
                }
                return (
                    <li
                        key={s.id}
                        className={classes.step}
                        aria-current={s.status === "running" ? "step" : undefined}>
                        {i < steps.length - 1 && <span className={classes.rail} aria-hidden />}
                        <span className={classes.icon}>
                            {s.status === "done" ? (
                                <CheckmarkCircle16Filled
                                    role="img"
                                    aria-label={statusName}
                                    style={{ color: colors.pass }}
                                />
                            ) : s.status === "failed" ? (
                                <ErrorCircle16Filled
                                    role="img"
                                    aria-label={statusName}
                                    style={{ color: colors.error }}
                                />
                            ) : s.status === "running" ? (
                                <Spinner size="extra-tiny" aria-label={statusName} />
                            ) : (
                                <Circle16Regular
                                    role="img"
                                    aria-label={statusName}
                                    style={{ color: colors.muted }}
                                />
                            )}
                        </span>
                        <span
                            className={mergeClasses(
                                classes.label,
                                s.status === "pending" && classes.pending,
                                s.status === "running" && classes.running,
                            )}>
                            {s.label}
                        </span>
                        <span
                            className={classes.time}
                            aria-label={
                                time
                                    ? s.status === "running"
                                        ? loc.elapsed(time)
                                        : loc.tookTime(time)
                                    : undefined
                            }>
                            {time}
                        </span>
                        {s.status === "failed" && (
                            <div className={classes.error}>
                                {s.error && <span className={classes.errorText}>{s.error}</span>}
                                {s.actions && s.actions.length > 0 && (
                                    <div className={classes.actions}>
                                        {s.actions.map((a, n) => (
                                            <Button
                                                key={a.id}
                                                size="small"
                                                appearance={n === 0 ? "primary" : "secondary"}
                                                onClick={() => onAction(s, a.id)}>
                                                {a.label}
                                            </Button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </li>
                );
            })}
        </ol>
    );
};
