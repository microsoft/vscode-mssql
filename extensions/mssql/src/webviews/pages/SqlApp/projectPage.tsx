/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    makeStyles,
    shorthands,
    mergeClasses,
    Menu,
    MenuDivider,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
} from "@fluentui/react-components";
import {
    Add12Regular,
    Bug16Regular,
    Checkmark12Regular,
    Delete16Regular,
    Document16Regular,
    DocumentText16Regular,
    MoreHorizontal16Regular,
    Open16Regular,
    Stop16Regular,
    WindowConsole20Regular,
} from "@fluentui/react-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ProgressStep, ProjectState } from "../../../sharedInterfaces/sqlApp/sqlApp";
import core, {
    BuildingBlock,
    Catalog,
    FollowUpPrompt,
    Template,
} from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { ProgressStepper } from "./progressStepper";
import { BuildingCard, ChecksCard, JourneyRail, StatusPill, ToolsCard } from "./projectParts";
import { PromptCard } from "./promptCard";
import { ShipStage } from "./shipStage";
import { BoardProject } from "./boardProject";
import {
    borderColor,
    chipBorderColor,
    colors,
    CopyTextButton,
    FeatureChip,
    InfoBar,
    PromptText,
    useSharedStyles,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";

const useStyles = makeStyles({
    root: {
        height: "100%",
        overflowY: "auto",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
        fontSize: "13px",
        lineHeight: "18px",
    },
    page: {
        maxWidth: "1240px",
        margin: "0 auto",
        padding: "16px 24px 32px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
    },
    pageNarrow: {
        padding: "12px 16px 24px",
    },
    header: {
        display: "flex",
        flexDirection: "column",
        gap: "10px",
        paddingBottom: "12px",
        borderBottom: `1px solid ${borderColor}`,
    },
    headRow: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: "12px",
        flexWrap: "wrap",
    },
    titleBlock: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        minWidth: 0,
    },
    h1: {
        margin: 0,
        fontSize: "20px",
        lineHeight: "28px",
        fontWeight: 600,
    },
    actions: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        flexWrap: "wrap",
    },
    statusRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px 20px",
        alignItems: "center",
    },
    railWrap: {
        borderBottom: `1px solid ${borderColor}`,
        paddingBottom: "8px",
        overflowX: "auto",
    },
    layout: {
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) 320px",
        gap: "20px",
        alignItems: "start",
    },
    single: {
        display: "flex",
        flexDirection: "column",
        gap: "20px",
    },
    main: {
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        minWidth: 0,
    },
    rail: {
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        minWidth: 0,
    },
    cardGrid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "12px",
        alignItems: "start",
    },
    stageHead: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
    },
    intro: {
        margin: 0,
        color: colors.muted,
    },
    nextRow: {
        display: "flex",
        flexWrap: "wrap",
        gap: "4px 12px",
        alignItems: "baseline",
    },
    chips: {
        display: "flex",
        flexWrap: "wrap",
        gap: "6px",
        alignItems: "center",
    },
    capChip: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        height: "24px",
        padding: "0 10px 0 8px",
        borderRadius: "12px",
        border: `1px solid ${chipBorderColor}`,
        background: "none",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: "12px",
        cursor: "pointer",
        ":hover": { backgroundColor: "var(--vscode-list-hoverBackground)" },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    capChipOn: {
        backgroundColor: "var(--vscode-button-background)",
        color: "var(--vscode-button-foreground)",
        ...shorthands.borderColor(
            "var(--vscode-contrastActiveBorder, var(--vscode-button-background))",
        ),
        ":hover": { backgroundColor: "var(--vscode-button-hoverBackground)" },
    },
    blockCard: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    blockHead: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
    },
    blockTitle: {
        margin: 0,
        fontSize: "13px",
        fontWeight: 600,
    },
    preview: {
        maxHeight: "200px",
        overflowY: "auto",
        padding: "8px 10px",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
    },
    setupHead: {
        margin: 0,
        fontSize: "14px",
        fontWeight: 600,
    },
});

/** Prompts for a stage: the template's pack, or every prompt for the stage when the pack has none. */
function promptsForStage(
    catalog: Catalog,
    item: Template | undefined,
    stage: string,
): FollowUpPrompt[] {
    const pack = item ? core.packForStage(catalog, item, stage) : [];
    return pack.length > 0
        ? pack
        : catalog.prompts.filter((p) => p.stage === stage && p.wave === 1);
}

const SHIP_PROMPTS = new Set(["deploy-db", "deploy-app", "go-passwordless"]);

export const ProjectPage: React.FC = () => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const project = useSqlAppSelector((s) => s.project);
    const { layout, action, runTool } = useSqlApp();
    const wide = layout === "wide";
    const narrow = layout === "narrow";

    const item = project ? core.getItem(catalog, project.record.template.id) : undefined;
    const stages = catalog.taxonomy.stages;
    const [view, setView] = useState<string>(project?.currentStage ?? "make-it-yours");
    const [focusId, setFocusId] = useState<string | undefined>(undefined);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const focusRef = useRef<HTMLDivElement>(null);

    // Follow the host's current stage when it changes.
    const lastStage = useRef(project?.currentStage);
    useEffect(() => {
        if (project && project.currentStage !== lastStage.current) {
            lastStage.current = project.currentStage;
            setView(project.currentStage);
        }
    }, [project?.currentStage]);

    // Opening with focusPromptId expands that card and scrolls to it.
    const focusPrompt = (promptId: string) => {
        const prompt = core.getPrompt(catalog, promptId);
        if (!prompt) {
            return;
        }
        setView(prompt.stage);
        setFocusId(promptId);
    };
    useEffect(() => {
        if (project?.focusPromptId) {
            focusPrompt(project.focusPromptId);
            action("clearFocusPrompt", {});
        }
    }, [project?.focusPromptId]);
    useEffect(() => {
        if (focusId && focusRef.current) {
            focusRef.current.scrollIntoView({ block: "center" });
            focusRef.current.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
        }
    }, [focusId, view]);

    if (!project) {
        return <div className={classes.root} />;
    }

    if (project.board) return <BoardProject project={project} />;

    const record = project.record;
    const title = record.template.title;
    const business = record.options.businessName;
    const modeLabel = record.template.mode === "starter" ? loc.starterCode : loc.generate;
    const provenance =
        record.template.mode === "idea"
            ? loc.provenanceIdea
            : business
              ? loc.provenance(business, title, record.template.version, modeLabel)
              : loc.provenanceNoBusiness(title, record.template.version, modeLabel);
    const appRunning = project.app.status === "running";
    const appUrl = project.app.url ?? record.appUrl ?? undefined;
    const notReady = !!project.building || project.app.status === "notBuilt";
    const sent = new Set(record.journey.sent);
    const done = new Set(record.journey.done);
    const dbDetail = [project.database.address, project.database.databaseName]
        .filter(Boolean)
        .join(" · ");
    const setupRunning = !!project.setup && project.setup.steps.some((s) => s.status !== "done");
    const selectedStage = stages.find((s) => s.id === view) ?? stages[0];
    // While Copilot builds, the Build stage shows what comes next: the Make it yours prompts, disabled.
    const viewStage =
        selectedStage.id === "build" && project.building
            ? (stages.find((s) => s.id === "make-it-yours") ?? selectedStage)
            : selectedStage;

    const nextPrompts = (() => {
        const mine = promptsForStage(catalog, item, "make-it-yours");
        const picks: FollowUpPrompt[] = [];
        if (mine[0]) {
            picks.push(mine[0]);
        }
        const second = mine.find((p) => p.id === "add-field") ?? mine[1];
        if (second && !picks.includes(second)) {
            picks.push(second);
        }
        const secure = promptsForStage(catalog, item, "secure")[0];
        if (secure) {
            picks.push(secure);
        }
        return picks.slice(0, 3);
    })();

    // The project panel has no database switch, so a setup step offers only Try again and Show output.
    const setupSteps = (project.setup?.steps ?? []).map((s) => ({
        ...s,
        actions: s.actions?.filter((a) => a.id !== "useFreeDatabase"),
    }));
    const onSetupAction = (step: ProgressStep, id: "retry" | "showOutput" | "useFreeDatabase") => {
        if (id === "retry") {
            action("retrySetupStep", { stepId: step.id });
        } else if (id === "showOutput") {
            runTool("showOutput");
        }
    };

    const renderCards = (prompts: FollowUpPrompt[], disabled: boolean) => (
        <div className={classes.cardGrid}>
            {prompts.map((p) => (
                <PromptCard
                    key={p.id}
                    ref={p.id === focusId ? focusRef : undefined}
                    prompt={p}
                    mode="project"
                    host="vscode"
                    tables={project.tables}
                    sent={sent.has(p.id)}
                    done={done.has(p.id)}
                    disabledReason={disabled ? loc.availableWhenRunning : undefined}
                    highlighted={p.id === focusId}
                    expanded={p.id === focusId ? true : undefined}
                    onExpandedChange={(open) => {
                        if (!open && p.id === focusId) {
                            setFocusId(undefined);
                        }
                    }}
                />
            ))}
        </div>
    );

    const stageContent = () => {
        if (viewStage.id === "ship") {
            const after = catalog.prompts.filter(
                (p) => p.stage === "ship" && !SHIP_PROMPTS.has(p.id),
            );
            return (
                <>
                    <ShipStage ship={project.ship} liveUrl={project.liveUrl} narrow={narrow} />
                    {after.length > 0 && (
                        <div className={shared.section}>
                            <h3 className={shared.sectionHeading} style={{ fontSize: 13 }}>
                                {loc.afterYouShip}
                            </h3>
                            {renderCards(after, notReady)}
                        </div>
                    )}
                </>
            );
        }
        if (viewStage.id === "build") {
            return project.building ? undefined : (
                <div className={shared.row}>
                    <span className={shared.muted}>
                        {record.journey.build === "pending"
                            ? loc.buildNotStarted
                            : loc.builtFromBrief}
                    </span>
                    <button
                        type="button"
                        className={shared.linkButton}
                        onClick={() => runTool("openBrief")}>
                        {loc.openBrief}
                    </button>
                </div>
            );
        }
        const prompts = promptsForStage(catalog, item, viewStage.id);
        const disabled = notReady && viewStage.id !== "setup";
        return (
            <>
                {disabled && <span className={shared.muted}>{loc.availableWhenRunning}</span>}
                {renderCards(prompts, disabled)}
            </>
        );
    };

    const rightRail = (
        <div className={classes.rail}>
            <ChecksCard checks={project.checks} fallback={item?.detail?.checks ?? []} />
            <ToolsCard connectionId={project.database.connectionId} />
        </div>
    );

    return (
        <div className={classes.root}>
            <main className={mergeClasses(classes.page, narrow && classes.pageNarrow)}>
                <header className={classes.header}>
                    <div className={classes.headRow}>
                        <div className={classes.titleBlock}>
                            <h1 className={classes.h1}>{title}</h1>
                            <span className={shared.muted}>{provenance}</span>
                        </div>
                        <div className={classes.actions}>
                            <Button
                                appearance="primary"
                                icon={<Open16Regular />}
                                disabled={!appRunning}
                                onClick={() => action("openApp", {})}>
                                {loc.openApp}
                            </Button>
                            <Button
                                icon={<Bug16Regular />}
                                disabled={notReady}
                                onClick={() => action("runAndDebug", {})}>
                                {loc.runAndDebug}
                            </Button>
                            <Button
                                icon={<Stop16Regular />}
                                disabled={!appRunning}
                                onClick={() => action("stopApp", {})}>
                                {loc.stop}
                            </Button>
                            <Menu positioning="below-end">
                                <MenuTrigger disableButtonEnhancement>
                                    <Button
                                        appearance="subtle"
                                        icon={<MoreHorizontal16Regular />}
                                        aria-label={loc.moreActions}
                                        title={loc.moreActions}
                                    />
                                </MenuTrigger>
                                <MenuPopover>
                                    <MenuList>
                                        <MenuItem
                                            icon={<WindowConsole20Regular />}
                                            onClick={() => runTool("openTerminal")}>
                                            {loc.openTerminal}
                                        </MenuItem>
                                        <MenuItem
                                            icon={<DocumentText16Regular />}
                                            onClick={() => runTool("openBrief")}>
                                            {loc.openBrief}
                                        </MenuItem>
                                        <MenuItem
                                            icon={<Document16Regular />}
                                            onClick={() => runTool("openRecord")}>
                                            {loc.openRecord}
                                        </MenuItem>
                                        <MenuDivider />
                                        <MenuItem
                                            icon={<Delete16Regular />}
                                            onClick={() => runTool("removeProject")}>
                                            {loc.removeProject}
                                        </MenuItem>
                                    </MenuList>
                                </MenuPopover>
                            </Menu>
                        </div>
                    </div>
                    <div className={classes.statusRow}>
                        <StatusPill
                            kind="database"
                            status={project.database.status}
                            detail={dbDetail || undefined}
                            action={
                                project.database.status === "stopped" ||
                                project.database.status === "error" ? (
                                    <Button
                                        size="small"
                                        onClick={() => action("startDatabase", {})}>
                                        {loc.startDatabase}
                                    </Button>
                                ) : undefined
                            }
                        />
                        <StatusPill
                            kind="app"
                            status={project.app.status}
                            detail={
                                appUrl && project.app.status !== "notBuilt" ? (
                                    <button
                                        type="button"
                                        className={shared.linkButton}
                                        style={{ fontFamily: "inherit", fontSize: "inherit" }}
                                        disabled={!appRunning}
                                        onClick={() => action("openApp", {})}>
                                        {appUrl}
                                    </button>
                                ) : undefined
                            }
                        />
                    </div>
                    {project.database.status === "error" && project.database.detail && (
                        <span className={shared.small} style={{ color: colors.error }}>
                            {project.database.detail}
                        </span>
                    )}
                    {project.app.status === "error" && project.app.detail && (
                        <span className={shared.small} style={{ color: colors.error }}>
                            {project.app.detail}
                        </span>
                    )}
                </header>

                <div className={classes.railWrap}>
                    <JourneyRail
                        stages={stages}
                        current={project.currentStage}
                        selected={selectedStage.id}
                        narrow={narrow}
                        onSelect={setView}
                    />
                </div>

                {project.setup && project.setup.steps.length > 0 && setupRunning && (
                    <section
                        className={mergeClasses(shared.card, shared.section)}
                        aria-labelledby="setup-title">
                        <h2 id="setup-title" className={classes.setupHead}>
                            {loc.settingUp}
                        </h2>
                        {!project.workspaceTrusted && (
                            <InfoBar intent="warning">{loc.trustBanner}</InfoBar>
                        )}
                        <ProgressStepper
                            steps={setupSteps}
                            label={loc.settingUp}
                            onAction={onSetupAction}
                        />
                        <button
                            type="button"
                            className={shared.linkButton}
                            style={{ alignSelf: "flex-start", fontSize: 12 }}
                            onClick={() => runTool("showOutput")}>
                            {loc.showOutput}
                        </button>
                    </section>
                )}

                {project.building ? (
                    <BuildingCard building={project.building} />
                ) : (
                    project.showFirstRunBanner &&
                    appRunning && (
                        <InfoBar
                            intent="success"
                            onDismiss={() => action("dismissFirstRunBanner", {})}>
                            <div className={classes.nextRow}>
                                <strong>{loc.firstRun(title)}</strong>
                                {nextPrompts.length > 0 && <span>{loc.nextLabel}</span>}
                                {nextPrompts.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={shared.linkButton}
                                        onClick={() => focusPrompt(p.id)}>
                                        {p.title}
                                    </button>
                                ))}
                            </div>
                        </InfoBar>
                    )
                )}

                <div className={wide ? classes.layout : classes.single}>
                    <div className={classes.main}>
                        <section className={shared.section} aria-labelledby="stage-title">
                            <div className={classes.stageHead}>
                                <h2 id="stage-title" className={shared.sectionHeading}>
                                    {viewStage.label}
                                </h2>
                                <p className={classes.intro}>
                                    {viewStage.id === "ship" ? loc.shipIntro : viewStage.intro}
                                </p>
                            </div>
                            {stageContent()}
                        </section>
                        {viewStage.id !== "ship" && viewStage.id !== "setup" && (
                            <Capabilities item={item} disabled={notReady} />
                        )}
                    </div>
                    {rightRail}
                </div>
            </main>
        </div>
    );
};

/** Add capabilities: building blocks as toggle chips that expand into a card with Run and Copy. */
const Capabilities: React.FC<{ item: Template | undefined; disabled: boolean }> = ({
    item,
    disabled,
}) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { action } = useSqlApp();
    const [open, setOpen] = useState<string | undefined>(undefined);
    const [all, setAll] = useState(false);

    const blocks = useMemo(() => {
        const addons = (item?.addons ?? [])
            .map((id) => core.getBlock(catalog, id))
            .filter((b): b is BuildingBlock => !!b);
        const rest = catalog.blocks.filter((b) => !addons.includes(b));
        return { addons, rest };
    }, [catalog, item]);
    const shown =
        all || blocks.addons.length === 0 ? [...blocks.addons, ...blocks.rest] : blocks.addons;
    const block = open ? core.getBlock(catalog, open) : undefined;
    const rendered = block ? core.renderBlockPrompt(catalog, block, { host: "vscode" }) : undefined;

    return (
        <section className={shared.section} aria-labelledby="capabilities-title">
            <h2 id="capabilities-title" className={shared.sectionHeading}>
                {loc.addCapabilities}
            </h2>
            <div className={classes.chips}>
                {shown.map((b) => {
                    const on = b.id === open;
                    return (
                        <button
                            key={b.id}
                            type="button"
                            className={mergeClasses(classes.capChip, on && classes.capChipOn)}
                            aria-pressed={on}
                            aria-controls={on ? "capability-card" : undefined}
                            onClick={() => setOpen(on ? undefined : b.id)}>
                            {on ? <Checkmark12Regular aria-hidden /> : <Add12Regular aria-hidden />}
                            {b.title}
                        </button>
                    );
                })}
                {blocks.addons.length > 0 && blocks.rest.length > 0 && (
                    <button
                        type="button"
                        className={shared.linkButton}
                        style={{ fontSize: 12 }}
                        onClick={() => setAll(!all)}>
                        {all ? loc.showFewerBlocks : loc.showAllBlocks}
                    </button>
                )}
            </div>
            {block && rendered && (
                <div id="capability-card" className={mergeClasses(shared.card, classes.blockCard)}>
                    <div className={classes.blockHead}>
                        <h3 className={classes.blockTitle}>{block.title}</h3>
                        <FeatureChip>{block.adds}</FeatureChip>
                    </div>
                    <span className={shared.muted}>{block.description}</span>
                    <div
                        className={classes.preview}
                        role="region"
                        aria-label={loc.promptPreview}
                        tabIndex={0}>
                        <PromptText segments={rendered.segments} />
                    </div>
                    <div className={shared.row}>
                        <Button
                            size="small"
                            appearance="primary"
                            disabled={disabled}
                            aria-label={loc.runPromptFor(block.title)}
                            onClick={() => {
                                action("runBlock", { blockId: block.id });
                                setOpen(undefined);
                            }}>
                            {loc.run}
                        </Button>
                        <CopyTextButton
                            kind="block"
                            id={block.id}
                            ariaLabel={loc.copyPromptFor(block.title)}
                            getText={() => rendered.text}
                        />
                        {disabled && (
                            <span className={shared.muted}>{loc.availableWhenRunning}</span>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
};

export type { ProjectState };
