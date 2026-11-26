/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, Checkbox, makeStyles, mergeClasses, Spinner } from "@fluentui/react-components";
import { CheckmarkCircle20Filled, Open16Regular } from "@fluentui/react-icons";
import React from "react";
import { ShipStepId, ShipStepState } from "../../../sharedInterfaces/sqlApp/sqlApp";
import core from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import {
    borderColor,
    chipBorderColor,
    colors,
    CopyTextButton,
    PreviewBadge,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";

const useStyles = makeStyles({
    cards: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    card: {
        display: "grid",
        gridTemplateColumns: "28px minmax(0, 1fr) auto",
        columnGap: "12px",
        rowGap: "6px",
        alignItems: "start",
        padding: "12px",
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "4px",
    },
    cardNarrow: {
        gridTemplateColumns: "28px minmax(0, 1fr)",
    },
    disabled: {
        opacity: 0.7,
    },
    number: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "24px",
        height: "24px",
        borderRadius: "50%",
        border: `1px solid ${chipBorderColor}`,
        fontWeight: 600,
        boxSizing: "border-box",
    },
    numberDone: {
        border: "none",
    },
    titleRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
    },
    title: {
        margin: 0,
        fontSize: "13px",
        fontWeight: 600,
    },
    text: {
        margin: "2px 0 0",
        color: colors.muted,
    },
    result: {
        marginTop: "4px",
        display: "inline-flex",
        gap: "6px",
        alignItems: "center",
    },
    actions: {
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: "6px",
    },
    actionsNarrow: {
        gridColumn: 2,
        alignItems: "flex-start",
    },
    actionRow: {
        display: "flex",
        gap: "6px",
        alignItems: "center",
        flexWrap: "wrap",
    },
    reason: {
        fontSize: "12px",
        color: colors.muted,
    },
    live: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        borderLeft: `3px solid ${colors.pass}`,
    },
    liveHead: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
    },
    liveTitle: {
        margin: 0,
        fontSize: "14px",
        fontWeight: 600,
    },
    url: {
        overflowWrap: "anywhere",
    },
});

const PROMPT_FOR: Record<ShipStepId, string> = {
    deployDb: "deploy-db",
    deployApp: "deploy-app",
    passwordless: "go-passwordless",
};

/** V10 Ship stage: three stage cards in order (C23), then V10b success when live. */
export const ShipStage: React.FC<{ ship: ShipStepState[]; liveUrl?: string; narrow: boolean }> = ({
    ship,
    liveUrl,
    narrow,
}) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { action, openExternal } = useSqlApp();
    const defs: { id: ShipStepId; title: string; text: string; reason?: string }[] = [
        { id: "deployDb", title: loc.shipDbTitle, text: loc.shipDbText },
        {
            id: "deployApp",
            title: loc.shipAppTitle,
            text: loc.shipAppText,
            reason: loc.moveDbFirst,
        },
        {
            id: "passwordless",
            title: loc.shipPasswordlessTitle,
            text: loc.shipPasswordlessText,
            reason: loc.deployAppFirst,
        },
    ];

    return (
        <div className={shared.section} style={{ gap: 12 }}>
            {liveUrl && (
                <div className={mergeClasses(shared.card, classes.live)} role="status">
                    <div className={classes.liveHead}>
                        <CheckmarkCircle20Filled style={{ color: colors.pass }} aria-hidden />
                        <h3 className={classes.liveTitle}>{loc.shipLive}</h3>
                    </div>
                    <button
                        type="button"
                        className={mergeClasses(shared.linkButton, classes.url)}
                        onClick={() => openExternal(liveUrl)}>
                        {liveUrl}
                    </button>
                    <div className={classes.actionRow}>
                        <Button
                            size="small"
                            appearance="primary"
                            icon={<Open16Regular />}
                            onClick={() => openExternal(liveUrl)}>
                            {loc.openApp}
                        </Button>
                        <CopyTextButton
                            kind="url"
                            label={loc.copyUrl}
                            confirmation={loc.urlCopied}
                            getText={() => liveUrl}
                        />
                    </div>
                </div>
            )}
            <ol className={classes.cards}>
                {defs.map((def, i) => {
                    const state = ship.find((s) => s.id === def.id) ?? {
                        id: def.id,
                        status: "disabled" as const,
                    };
                    const disabled = state.status === "disabled";
                    const done = state.status === "done";
                    const prompt = core.getPrompt(catalog, PROMPT_FOR[def.id]);
                    return (
                        <li
                            key={def.id}
                            className={mergeClasses(
                                classes.card,
                                narrow && classes.cardNarrow,
                                disabled && classes.disabled,
                            )}
                            aria-labelledby={`ship-${def.id}`}>
                            <span
                                className={mergeClasses(classes.number, done && classes.numberDone)}
                                aria-hidden>
                                {done ? (
                                    <CheckmarkCircle20Filled style={{ color: colors.pass }} />
                                ) : (
                                    i + 1
                                )}
                            </span>
                            <div>
                                <div className={classes.titleRow}>
                                    <h3 id={`ship-${def.id}`} className={classes.title}>
                                        {def.title}
                                    </h3>
                                    {def.id === "deployDb" && <PreviewBadge />}
                                </div>
                                <p className={classes.text}>{def.text}</p>
                                {done && state.result && (
                                    <span className={classes.result}>
                                        <CheckmarkCircle20Filled
                                            style={{ color: colors.pass, width: 16, height: 16 }}
                                            aria-hidden
                                        />
                                        {state.result}
                                    </span>
                                )}
                            </div>
                            <div
                                className={mergeClasses(
                                    classes.actions,
                                    narrow && classes.actionsNarrow,
                                )}>
                                {state.status === "running" ? (
                                    <Spinner
                                        size="tiny"
                                        label={loc.stepRunning}
                                        labelPosition="after"
                                    />
                                ) : (
                                    !done && (
                                        <div className={classes.actionRow}>
                                            <Button
                                                size="small"
                                                appearance="primary"
                                                disabled={disabled}
                                                onClick={() =>
                                                    action("startShipStep", { step: def.id })
                                                }>
                                                {def.id === "deployDb" ? loc.startWizard : loc.run}
                                            </Button>
                                            {def.id !== "deployDb" && prompt && (
                                                <CopyTextButton
                                                    kind="prompt"
                                                    id={prompt.id}
                                                    disabled={disabled}
                                                    ariaLabel={loc.copyPromptFor(def.title)}
                                                    getText={() =>
                                                        core.renderPrompt(
                                                            catalog,
                                                            prompt,
                                                            {},
                                                            { host: "vscode" },
                                                        ).text
                                                    }
                                                />
                                            )}
                                        </div>
                                    )
                                )}
                                {disabled && def.reason && (
                                    <span className={classes.reason}>{def.reason}</span>
                                )}
                                {!disabled && state.status !== "running" && (
                                    <Checkbox
                                        size="medium"
                                        label={loc.markAsDone}
                                        checked={done}
                                        onChange={(_, data) =>
                                            action("markShipStep", {
                                                step: def.id,
                                                done: !!data.checked,
                                            })
                                        }
                                    />
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
};
