/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Dropdown,
    Field,
    Input,
    makeStyles,
    mergeClasses,
    Option,
    Radio,
    RadioGroup,
} from "@fluentui/react-components";
import { ArrowLeft16Regular, Dismiss16Regular, FolderOpen16Regular } from "@fluentui/react-icons";
import React, { useEffect, useRef, useState } from "react";
import {
    BuildPanelState,
    ProgressStep,
    ReadyCheckRow,
} from "../../../sharedInterfaces/sqlApp/sqlApp";
import core, { DatabaseId, StartMode, Template } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { SegmentedControl } from "../../common/segmentedControl";
import { ProgressStepper } from "./progressStepper";
import {
    borderColor,
    chipBorderColor,
    colors,
    InfoBar,
    monoFont,
    StatusIcon,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";

const useStyles = makeStyles({
    scrim: {
        position: "absolute",
        inset: 0,
        zIndex: 10,
        backgroundColor: "color-mix(in srgb, var(--vscode-editor-background) 55%, transparent)",
    },
    side: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 11,
        width: "420px",
        maxWidth: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--vscode-sideBar-background, var(--vscode-editor-background))",
        borderLeft: `1px solid ${borderColor}`,
        boxShadow: "0 0 8px 2px var(--vscode-widget-shadow, transparent)",
        animationName: {
            from: { transform: "translateX(24px)", opacity: 0 },
            to: { transform: "translateX(0)", opacity: 1 },
        },
        animationDuration: "200ms",
        animationTimingFunction: "ease-out",
        "@media (prefers-reduced-motion: reduce)": {
            animationName: "none",
        },
    },
    page: {
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--vscode-editor-background)",
    },
    pageInner: {
        maxWidth: "640px",
        width: "100%",
        margin: "0 auto",
    },
    header: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        padding: "10px 16px",
        borderBottom: `1px solid ${borderColor}`,
        flexShrink: 0,
    },
    title: {
        margin: 0,
        flex: "1 1 auto",
        minWidth: 0,
        fontSize: "14px",
        lineHeight: "20px",
        fontWeight: 600,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        outline: "none",
    },
    body: {
        flex: "1 1 auto",
        overflowY: "auto",
        padding: "14px 16px 16px",
        display: "flex",
        flexDirection: "column",
        gap: "16px",
    },
    group: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        minWidth: 0,
    },
    label: {
        margin: 0,
        fontSize: "13px",
        fontWeight: 600,
    },
    helper: {
        fontSize: "12px",
        lineHeight: "16px",
        color: colors.muted,
    },
    segment: {
        flexWrap: "wrap",
        alignSelf: "flex-start",
        maxWidth: "100%",
    },
    folderRow: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        minWidth: 0,
    },
    folderPath: {
        flex: "1 1 auto",
        minWidth: 0,
        fontFamily: monoFont,
        fontSize: "12px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        padding: "3px 6px",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
        backgroundColor: "var(--vscode-input-background)",
    },
    groupHead: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
    },
    rows: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    row: {
        display: "grid",
        gridTemplateColumns: "16px minmax(0, 1fr)",
        columnGap: "8px",
        alignItems: "start",
    },
    rowText: {
        paddingTop: "1px",
    },
    fixes: {
        gridColumn: 2,
        display: "flex",
        gap: "6px",
        flexWrap: "wrap",
        marginTop: "4px",
    },
    steps: {
        margin: 0,
        paddingLeft: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
    },
    stackOption: {
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
    },
    tag: {
        fontSize: "11px",
        padding: "0 5px",
        borderRadius: "2px",
        border: `1px solid ${chipBorderColor}`,
        color: colors.muted,
    },
    footer: {
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "10px 16px 12px",
        borderTop: `1px solid ${borderColor}`,
    },
    footerRow: {
        display: "flex",
        alignItems: "center",
        gap: "12px",
        flexWrap: "wrap",
    },
    blocked: {
        fontSize: "12px",
        color: colors.muted,
    },
    idea: {
        fontStyle: "italic",
        overflowWrap: "anywhere",
    },
});

export const BuildPanel: React.FC<{ variant: "side" | "page" }> = ({ variant }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const build = useSqlAppSelector((s) => s.build);
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { action, copy } = useSqlApp();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const panel = useRef<HTMLDivElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const heading = useRef<HTMLHeadingElement>(null);

    // Focus moves into the panel when it opens.
    useEffect(() => {
        heading.current?.focus();
    }, []);

    if (!build) {
        return undefined;
    }
    const target = build.target;
    const item = target.kind === "template" ? core.getItem(catalog, target.templateId) : undefined;
    const name = item?.title ?? (target.kind === "idea" ? target.idea : "");
    const running = build.progress?.status === "running";
    const close = () => {
        if (!running) {
            action("closeBuild", {});
        }
    };

    const promptText = () =>
        item
            ? core.renderAppPrompt(catalog, item, build.options, { form: "short", host: "web" })
                  .text
            : core.renderIdeaPrompt(catalog, target.kind === "idea" ? target.idea : "", {
                  host: "web",
                  database: build.options.database,
              }).text;

    const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === "Escape") {
            e.stopPropagation();
            close();
            return;
        }
        if (e.key === "Tab" && variant === "side" && panel.current) {
            // Keep focus inside the side panel while it is open.
            const focusable = Array.from(
                panel.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
            ).filter((el) => !!el.offsetParent);
            if (focusable.length === 0) {
                return;
            }
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (
                e.shiftKey &&
                (document.activeElement === first || document.activeElement === heading.current)
            ) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }
    };

    const titleText = loc.buildTitle(name);
    const content = (
        <>
            <div className={classes.header}>
                {variant === "page" && (
                    <Button
                        appearance="subtle"
                        size="small"
                        icon={<ArrowLeft16Regular />}
                        disabled={running}
                        onClick={close}>
                        {loc.back}
                    </Button>
                )}
                <h2
                    ref={heading}
                    id="build-title"
                    tabIndex={-1}
                    className={classes.title}
                    title={titleText}>
                    {titleText}
                </h2>
                {variant === "side" && (
                    <Button
                        appearance="subtle"
                        size="small"
                        icon={<Dismiss16Regular />}
                        aria-label={loc.close}
                        disabled={running}
                        onClick={close}
                    />
                )}
            </div>
            {build.progress ? (
                <BuildProgress build={build} />
            ) : (
                <BuildForm
                    build={build}
                    item={item}
                    onCopyInstead={async () => {
                        if (await copy(promptText(), item ? "short" : "idea", item?.id)) {
                            action("closeBuild", {});
                        }
                    }}
                />
            )}
        </>
    );

    if (variant === "page") {
        return (
            <div
                className={classes.page}
                ref={panel}
                role="region"
                aria-labelledby="build-title"
                onKeyDown={onKeyDown}>
                <div
                    className={classes.pageInner}
                    style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                    {content}
                </div>
            </div>
        );
    }
    return (
        <>
            <div className={classes.scrim} onClick={close} aria-hidden />
            <div
                className={classes.side}
                ref={panel}
                role="dialog"
                aria-modal="true"
                aria-labelledby="build-title"
                onKeyDown={onKeyDown}>
                {content}
            </div>
        </>
    );
};

const BuildForm: React.FC<{
    build: BuildPanelState;
    item: Template | undefined;
    onCopyInstead: () => void;
}> = ({ build, item, onCopyInstead }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { action } = useSqlApp();
    const options = build.options;
    const [businessName, setBusinessName] = useState(options.businessName);
    const [folderName, setFolderName] = useState(build.folder.name);
    const sendTimer = useRef<number | undefined>(undefined);

    useEffect(() => setFolderName(build.folder.name), [build.folder.name]);
    useEffect(() => () => window.clearTimeout(sendTimer.current), []);

    const update = (partial: Partial<typeof options>, connectionId?: string) =>
        action("updateBuildOptions", { options: partial, connectionId });

    const sendBusinessName = (value: string) => {
        window.clearTimeout(sendTimer.current);
        if (value !== options.businessName) {
            update({ businessName: core.sanitizeUserText(value, 40) });
        }
    };

    const starter = item?.starter;
    const planned = !!item && core.hasPlannedStarter(item);
    const stacks = item ? core.stackChoices(catalog, item) : [];
    const notes = item ? core.optionNotes(catalog, item, options) : [];
    const databases = catalog.taxonomy.databases;
    const dbHelper = databases.find((d) => d.id === options.database)?.helper;
    const folderRowError = build.readyCheck.some((r) => r.id === "folder" && r.status === "error");
    const blockers =
        build.readyCheck.filter((r) => r.status === "error").length +
        (build.folder.conflict && !folderRowError ? 1 : 0);
    const starterMinutes = item ? core.minutesFor(item, "starter") : undefined;
    const primaryLabel = options.start === "starter" ? loc.createAndRun : loc.createAndBuild;

    return (
        <>
            <div className={classes.body}>
                {build.target.kind === "idea" && (
                    <div className={classes.group}>
                        <span className={classes.idea}>{build.target.idea}</span>
                        <span className={classes.helper}>{loc.ideaHelper}</span>
                    </div>
                )}

                {item && starter && (
                    <div className={classes.group} role="group" aria-labelledby="start-with">
                        <h3 id="start-with" className={classes.label}>
                            {loc.startWith}
                        </h3>
                        <SegmentedControl<StartMode>
                            value={options.start}
                            ariaLabelledBy="start-with"
                            className={classes.segment}
                            options={[
                                {
                                    value: "starter",
                                    label: loc.starterCode,
                                    disabled: planned,
                                    title: planned ? loc.starterComingSoon : undefined,
                                },
                                { value: "generate", label: loc.generate },
                            ]}
                            onValueChange={(start) => update({ start })}
                        />
                        <span className={classes.helper}>
                            {options.start === "starter"
                                ? starterMinutes
                                    ? loc.starterHelper(starterMinutes)
                                    : loc.starterHelperNoTime
                                : loc.generateHelper}
                        </span>
                        {planned && (
                            <span className={classes.helper}>
                                <strong>{loc.starterCode}</strong> {loc.starterComingSoon}
                            </span>
                        )}
                    </div>
                )}

                <div className={classes.group} role="group" aria-labelledby="database-label">
                    <h3 id="database-label" className={classes.label}>
                        {loc.database}
                    </h3>
                    <SegmentedControl<DatabaseId>
                        value={options.database}
                        ariaLabelledBy="database-label"
                        className={classes.segment}
                        options={databases.map((d) => ({
                            value: d.id as DatabaseId,
                            label: d.id === "existing" ? loc.existingShort : d.label,
                        }))}
                        onValueChange={(database) => update({ database })}
                    />
                    {dbHelper && <span className={classes.helper}>{dbHelper}</span>}
                    {options.database === "existing" &&
                        (build.connections.length > 0 ? (
                            <Field label={loc.connection} size="small">
                                <Dropdown
                                    size="small"
                                    placeholder={loc.chooseConnection}
                                    value={
                                        build.connections.find((c) => c.id === build.connectionId)
                                            ?.label ?? ""
                                    }
                                    selectedOptions={build.connectionId ? [build.connectionId] : []}
                                    onOptionSelect={(_, data) => update({}, data.optionValue)}>
                                    {build.connections.map((c) => (
                                        <Option key={c.id} value={c.id} text={c.label}>
                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexDirection: "column",
                                                }}>
                                                <span>{c.label}</span>
                                                <span className={classes.helper}>{c.detail}</span>
                                            </div>
                                        </Option>
                                    ))}
                                </Dropdown>
                            </Field>
                        ) : (
                            <span className={classes.helper}>{loc.noConnections}</span>
                        ))}
                </div>

                <Field label={loc.businessName} size="small">
                    <Input
                        size="small"
                        value={businessName}
                        maxLength={40}
                        onChange={(_, data) => {
                            setBusinessName(data.value);
                            window.clearTimeout(sendTimer.current);
                            sendTimer.current = window.setTimeout(
                                () => sendBusinessName(data.value),
                                400,
                            );
                        }}
                        onBlur={() => sendBusinessName(businessName)}
                    />
                </Field>

                {item && options.start === "generate" && stacks.length > 1 && (
                    <div className={classes.group} role="group" aria-labelledby="stack-label">
                        <h3 id="stack-label" className={classes.label}>
                            {loc.stack}
                        </h3>
                        <RadioGroup
                            value={options.stack}
                            aria-labelledby="stack-label"
                            onChange={(_, data) => update({ stack: data.value })}>
                            {stacks.map((s) => (
                                <Radio
                                    key={s.id}
                                    value={s.id}
                                    label={
                                        <span className={classes.stackOption}>
                                            {s.label}
                                            <span className={classes.tag}>
                                                {s.verified ? loc.verified : loc.notVerified}
                                            </span>
                                        </span>
                                    }
                                />
                            ))}
                        </RadioGroup>
                    </div>
                )}

                <div className={classes.group} role="group" aria-labelledby="folder-label">
                    <h3 id="folder-label" className={classes.label}>
                        {loc.folder}
                    </h3>
                    <div className={classes.folderRow}>
                        <span className={classes.folderPath} title={build.folder.display}>
                            {build.folder.display}
                        </span>
                        <Button
                            size="small"
                            icon={<FolderOpen16Regular />}
                            aria-label={loc.changeFolder}
                            onClick={() => action("chooseFolder", {})}>
                            {loc.change}
                        </Button>
                    </div>
                    {build.folder.conflict && (
                        <>
                            <span
                                className={classes.helper}
                                style={{ color: colors.error }}
                                role="alert">
                                {loc.folderConflict}
                            </span>
                            <Field label={loc.folderName} size="small">
                                <Input
                                    size="small"
                                    value={folderName}
                                    onChange={(_, data) => setFolderName(data.value)}
                                    onBlur={() =>
                                        folderName.trim() &&
                                        folderName !== build.folder.name &&
                                        action("setFolderName", { name: folderName.trim() })
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && folderName.trim()) {
                                            action("setFolderName", { name: folderName.trim() });
                                        }
                                    }}
                                />
                            </Field>
                        </>
                    )}
                </div>

                <div className={classes.group}>
                    <div className={classes.groupHead}>
                        <h3 id="ready-label" className={classes.label}>
                            {loc.readyCheck}
                        </h3>
                        {!build.checking && (
                            <button
                                type="button"
                                className={shared.linkButton}
                                style={{ fontSize: 12 }}
                                onClick={() => action("recheck", {})}>
                                {loc.checkAgain}
                            </button>
                        )}
                    </div>
                    <ul
                        className={classes.rows}
                        aria-labelledby="ready-label"
                        aria-busy={build.checking}>
                        {build.readyCheck.map((row) => (
                            <ReadyRow key={row.id} row={row} />
                        ))}
                    </ul>
                </div>

                {notes.map((n) => (
                    <InfoBar key={n.id} intent={n.kind}>
                        {n.text}
                    </InfoBar>
                ))}

                {build.nextSteps.length > 0 && (
                    <div className={classes.group}>
                        <h3 id="next-label" className={classes.label}>
                            {loc.whatHappensNext}
                        </h3>
                        <ol className={classes.steps} aria-labelledby="next-label">
                            {build.nextSteps.map((s, i) => (
                                <li key={i}>
                                    {s.text}
                                    {s.command && (
                                        <>
                                            {" "}
                                            <code className={shared.code}>{s.command}</code>
                                        </>
                                    )}
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
            </div>
            <div className={classes.footer}>
                <div className={classes.footerRow}>
                    <Button
                        appearance="primary"
                        disabled={blockers > 0 || build.checking}
                        aria-describedby={
                            blockers > 0 || build.checking ? "build-blocked" : undefined
                        }
                        onClick={() => action("startBuild", {})}>
                        {primaryLabel}
                    </Button>
                    <button type="button" className={shared.linkButton} onClick={onCopyInstead}>
                        {loc.copyPromptInstead}
                    </button>
                </div>
                {(blockers > 0 || build.checking) && (
                    <span id="build-blocked" className={classes.blocked}>
                        {blockers > 0 ? loc.fixItems(blockers) : loc.waitForCheck}
                    </span>
                )}
            </div>
        </>
    );
};

/** C21 ready check row: status icon, one line, optional fix actions. */
const ReadyRow: React.FC<{ row: ReadyCheckRow }> = ({ row }) => {
    const classes = useStyles();
    const { action } = useSqlApp();
    return (
        <li className={classes.row}>
            <StatusIcon status={row.status} />
            <span className={classes.rowText}>{row.text}</span>
            {row.fixes.length > 0 && (
                <div className={classes.fixes}>
                    {row.fixes.map((f, i) => (
                        <Button
                            key={f.id}
                            size="small"
                            appearance={
                                f.primary || (i === 0 && row.status === "error")
                                    ? "primary"
                                    : "secondary"
                            }
                            onClick={() => action("runReadyFix", { rowId: row.id, fixId: f.id })}>
                            {f.label}
                        </Button>
                    ))}
                </div>
            )}
        </li>
    );
};

const BuildProgress: React.FC<{ build: BuildPanelState }> = ({ build }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const { action, runTool } = useSqlApp();
    const progress = build.progress!;
    const onAction = (step: ProgressStep, id: "retry" | "showOutput" | "useFreeDatabase") => {
        if (id === "retry") {
            action("retryBuildStep", { stepId: step.id });
        } else if (id === "showOutput") {
            runTool("showOutput");
        } else {
            action("runReadyFix", { rowId: "containerRuntime", fixId: "useFreeDatabase" });
        }
    };
    return (
        <div className={classes.body}>
            <ProgressStepper steps={progress.steps} label={loc.buildProgress} onAction={onAction} />
            <button
                type="button"
                className={mergeClasses(shared.linkButton)}
                style={{ alignSelf: "flex-start", fontSize: 12 }}
                onClick={() => runTool("showOutput")}>
                {loc.showOutput}
            </button>
        </div>
    );
};
