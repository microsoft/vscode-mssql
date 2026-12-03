/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Link,
    makeStyles,
    Menu,
    MenuButton,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
    mergeClasses,
    Spinner,
    tokens,
    Tooltip,
} from "@fluentui/react-components";
import {
    ArrowUp16Regular,
    Checkmark12Filled,
    ChevronDown12Regular,
    ChevronRight12Regular,
    Cloud16Regular,
    Code16Regular,
    Cube20Regular,
    Delete16Regular,
    Desktop16Regular,
    DismissCircle16Filled,
    Info16Regular,
    MoreHorizontal20Regular,
    Open16Regular,
    Play16Regular,
    Settings16Regular,
    Stop16Regular,
    Warning16Filled,
    WindowConsole20Regular,
} from "@fluentui/react-icons";
import { ReactNode, useId, useState } from "react";

import { locConstants } from "../../common/locConstants";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppBuildReducers,
    SqlAppBuildWebviewState,
    SqlAppCliSignInRequest,
    SqlAppDeployRequest,
    SqlAppLiveLine,
    SqlAppOpenDeleteDialogRequest,
    SqlAppOpenInNewWindowRequest,
    SqlAppOpenLocalRequest,
    SqlAppOpenOnlineRequest,
    SqlAppPendingChange,
    SqlAppPendingChanges,
    SqlAppRetryRequest,
    SqlAppRevealDatabaseRequest,
    SqlAppRevealFolderRequest,
    SqlAppReviewChangesRequest,
    SqlAppRunLocalRequest,
    SqlAppSetOnlineRunningRequest,
    SqlAppShowTerminalRequest,
    SqlAppSignInRequest,
    SqlAppStepState,
    SqlAppStepTime,
    SqlAppStopLocalRequest,
} from "../../../sharedInterfaces/sqlAppBuild";
import { SqlAppDeployTarget } from "../../../sharedInterfaces/sqlAppsNewApp";
import {
    agentName,
    clock,
    colors,
    duration,
    StepIcon,
    TableCards,
    TargetIcon,
    targetName,
    useElapsed,
    WithBold,
} from "./sqlAppBuildCommon";
import { SqlAppDeleteDialogView } from "./sqlAppDeleteDialog";
import { DeploySettingsDialog } from "./sqlAppDeployPanel";

type State = SqlAppBuildWebviewState;
type Rpc = ReturnType<typeof useVscodeWebview<State, SqlAppBuildReducers>>["extensionRpc"];

const tint = (color: string, percent: number) =>
    `color-mix(in srgb, ${color} ${percent}%, transparent)`;

const useStyles = makeStyles({
    root: {
        height: "100%",
        overflowY: "auto",
        boxSizing: "border-box",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
    },
    column: {
        maxWidth: "1180px",
        margin: "0 auto",
        padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXXL} ${tokens.spacingVerticalXXXL}`,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalL,
    },
    // Header
    head: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalM,
        flexWrap: "wrap",
    },
    headIcon: {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "40px",
        height: "40px",
        flexShrink: 0,
        borderRadius: tokens.borderRadiusXLarge,
        border: `1px solid ${colors.border}`,
        backgroundColor: colors.card,
        color: colors.link,
    },
    headText: {
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
    },
    title: {
        margin: 0,
        fontSize: tokens.fontSizeBase500,
        lineHeight: tokens.lineHeightBase500,
        fontWeight: tokens.fontWeightSemibold,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    subtitle: {
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        display: "flex",
        alignItems: "baseline",
        gap: tokens.spacingHorizontalXS,
        minWidth: 0,
    },
    folderLink: {
        fontFamily: colors.mono,
        fontSize: tokens.fontSizeBase200,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    headActions: {
        marginLeft: "auto",
        display: "inline-flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
    },
    // Cards
    cards: {
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) 128px minmax(0, 1fr)",
        alignItems: "stretch",
        "@media (max-width: 620px)": {
            gridTemplateColumns: "1fr",
            rowGap: tokens.spacingVerticalS,
        },
    },
    card: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalM,
        padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
        border: `1px solid ${colors.border}`,
        borderRadius: tokens.borderRadiusXLarge,
        backgroundColor: colors.card,
        minWidth: 0,
    },
    cardLive: {
        border: `1px solid ${tint(colors.passed, 45)}`,
    },
    cardHead: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        minHeight: "24px",
    },
    cardTitle: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        margin: 0,
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightSemibold,
        minWidth: 0,
    },
    cardBody: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
        flexGrow: 1,
    },
    cardFoot: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        minHeight: "20px",
        paddingTop: tokens.spacingVerticalS,
        borderTop: `1px solid ${colors.border}`,
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        lineHeight: "16px",
    },
    footLink: {
        fontSize: "inherit",
        lineHeight: "inherit",
    },
    pill: {
        marginLeft: "auto",
        display: "inline-flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalXS,
        height: "22px",
        padding: `0 ${tokens.spacingHorizontalS}`,
        borderRadius: "999px",
        fontSize: tokens.fontSizeBase200,
        lineHeight: "16px",
        whiteSpace: "nowrap",
        flexShrink: 0,
        backgroundColor: tint("var(--vscode-foreground)", 10),
        color: colors.muted,
    },
    pillBlue: {
        backgroundColor: tint("var(--vscode-focusBorder)", 22),
        color: "var(--vscode-foreground)",
    },
    pillGreen: {
        backgroundColor: tint(colors.passed, 16),
        color: colors.passed,
    },
    pillAmber: {
        backgroundColor: tint(colors.warning, 16),
        color: colors.warning,
    },
    pillRed: {
        backgroundColor: tint(colors.failed, 16),
        color: colors.failed,
    },
    dot: {
        width: "7px",
        height: "7px",
        borderRadius: "50%",
        flexShrink: 0,
        backgroundColor: "currentColor",
        // Centred on the lowercase letters next to it, not on the line box.
        transform: "translateY(1px)",
    },
    dotGreen: { color: colors.passed },
    dotAmber: { color: colors.warning },
    dotGrey: { color: colors.muted },
    // Build steps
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
        gridTemplateColumns: "16px minmax(0, 1fr) auto",
        columnGap: tokens.spacingHorizontalS,
        alignItems: "center",
    },
    stepIcon: {
        display: "inline-flex",
        justifyContent: "center",
    },
    stepLabelNow: {
        fontWeight: tokens.fontWeightSemibold,
    },
    stepLabelLater: {
        color: colors.muted,
    },
    stepTime: {
        color: colors.muted,
        fontFamily: colors.mono,
        fontSize: tokens.fontSizeBase200,
        fontVariantNumeric: "tabular-nums",
    },
    stepDetail: {
        gridColumn: "2 / 4",
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
    problem: {
        gridColumn: "2 / 4",
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: tokens.spacingVerticalXS,
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
    problemText: {
        color: colors.failed,
    },
    muted: {
        color: colors.muted,
    },
    quiet: {
        display: "flex",
        alignItems: "flex-start",
        gap: tokens.spacingHorizontalS,
        padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
        borderRadius: tokens.borderRadiusMedium,
        backgroundColor: tint("var(--vscode-focusBorder)", 8),
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        lineHeight: "16px",
    },
    quietIcon: {
        flexShrink: 0,
        fontSize: "16px",
        color: colors.link,
    },
    // Ready
    bigLink: {
        fontFamily: colors.mono,
        fontSize: tokens.fontSizeBase300,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
        alignSelf: "flex-start",
        maxWidth: "100%",
    },
    bigMuted: {
        color: colors.muted,
    },
    buttons: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        flexWrap: "wrap",
    },
    note: {
        margin: 0,
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
    },
    rows: {
        display: "grid",
        gridTemplateColumns: "88px minmax(0, 1fr)",
        alignItems: "center",
        columnGap: tokens.spacingHorizontalM,
        rowGap: tokens.spacingVerticalS,
        margin: 0,
        fontSize: tokens.fontSizeBase200,
        lineHeight: "16px",
    },
    rowKey: {
        color: colors.muted,
    },
    rowValue: {
        margin: 0,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    busy: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        fontSize: tokens.fontSizeBase200,
    },
    busyTime: {
        marginLeft: "auto",
        color: colors.muted,
        fontFamily: colors.mono,
        fontVariantNumeric: "tabular-nums",
    },
    error: {
        display: "flex",
        alignItems: "flex-start",
        gap: tokens.spacingHorizontalXS,
        color: colors.failed,
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
    // Between the cards
    link: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "2px",
        padding: `0 ${tokens.spacingHorizontalS}`,
        color: colors.muted,
        fontSize: tokens.fontSizeBase100,
        textAlign: "center",
        "@media (max-width: 620px)": {
            display: "none",
        },
    },
    linkLine: {
        display: "flex",
        alignItems: "center",
        width: "100%",
    },
    linkBar: {
        flexGrow: 1,
        height: "1px",
        backgroundColor: "currentColor",
        opacity: 0.6,
    },
    linkHead: {
        width: 0,
        height: 0,
        borderTop: "4px solid transparent",
        borderBottom: "4px solid transparent",
        borderLeft: "6px solid currentColor",
        opacity: 0.8,
    },
    linkGreen: { color: colors.passed },
    linkAmber: { color: colors.warning },
    // Changes not online
    changes: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalM,
        padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
        border: `1px solid ${tint(colors.warning, 55)}`,
        borderRadius: tokens.borderRadiusXLarge,
        backgroundColor: tint(colors.warning, 5),
    },
    changesHead: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        flexWrap: "wrap",
    },
    changesTitle: {
        margin: 0,
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightSemibold,
    },
    pushRight: {
        marginLeft: "auto",
    },
    changeColumns: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: tokens.spacingHorizontalXXL,
    },
    changeColumn: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalXS,
        minWidth: 0,
    },
    changeColumnHead: {
        display: "flex",
        alignItems: "baseline",
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
        paddingBottom: tokens.spacingVerticalXXS,
        borderBottom: `1px solid ${colors.border}`,
    },
    changeList: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalXXS,
        fontSize: tokens.fontSizeBase200,
    },
    changeRow: {
        display: "grid",
        gridTemplateColumns: "12px minmax(0, max-content) minmax(0, 1fr) auto",
        columnGap: tokens.spacingHorizontalS,
        alignItems: "baseline",
    },
    changeMark: {
        fontFamily: colors.mono,
        fontWeight: tokens.fontWeightSemibold,
    },
    changeName: {
        fontFamily: colors.mono,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    changeNote: {
        color: colors.muted,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    added: { color: colors.added },
    modified: { color: colors.modified },
    deleted: { color: colors.deleted },
    deletesData: {
        padding: `0 ${tokens.spacingHorizontalS}`,
        borderRadius: "999px",
        border: `1px solid ${tint(colors.failed, 60)}`,
        color: colors.failed,
        fontSize: tokens.fontSizeBase100,
        whiteSpace: "nowrap",
    },
    // Schema and activity
    section: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
    },
    sectionHead: {
        display: "flex",
        alignItems: "baseline",
        gap: tokens.spacingHorizontalS,
        margin: 0,
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightSemibold,
    },
    sectionCount: {
        color: colors.muted,
        fontWeight: tokens.fontWeightRegular,
        fontSize: tokens.fontSizeBase200,
    },
    activityBar: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        paddingTop: tokens.spacingVerticalS,
        borderTop: `1px solid ${colors.border}`,
        flexWrap: "wrap",
    },
    activityToggle: {
        minWidth: 0,
        paddingLeft: 0,
        color: "var(--vscode-foreground)",
        fontWeight: tokens.fontWeightRegular,
    },
    activitySummary: {
        marginLeft: "auto",
        display: "flex",
        alignItems: "baseline",
        gap: tokens.spacingHorizontalS,
        color: colors.muted,
        fontSize: tokens.fontSizeBase200,
    },
    activity: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalXS,
        fontSize: tokens.fontSizeBase200,
    },
    activityRow: {
        display: "grid",
        gridTemplateColumns: "44px 16px 1fr",
        gap: tokens.spacingHorizontalS,
        alignItems: "baseline",
    },
    activityTime: {
        color: colors.muted,
        fontVariantNumeric: "tabular-nums",
        textAlign: "right",
    },
    activityExtra: {
        display: "grid",
        gridTemplateColumns: "max-content 1fr",
        columnGap: tokens.spacingHorizontalL,
        rowGap: tokens.spacingVerticalXS,
        margin: `${tokens.spacingVerticalS} 0 0`,
        fontSize: tokens.fontSizeBase200,
    },
    passed: {
        color: colors.passed,
    },
});

// ---- Helpers ------------------------------------------------------------------------------------

function shortUrl(url: string): string {
    return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** The stack as the New app page names it. */
function stackTitle(stack: State["stack"]): string {
    const loc = locConstants.sqlAppsNewApp;
    return stack === "fabric-rayfin" ? loc.appRayfinName : loc.appReactName;
}

/** The online card's title: where the app deploys. */
function onlineTitle(state: State): string {
    const host = state.online.deployed
        ? (state.online.host ?? state.deployTarget)
        : state.deployTarget;
    return host === "local" ? locConstants.sqlAppBuild.online : targetName(host);
}

/** Building: Set up, Build, or Check is not finished. A deploy after them is not building. */
function isBuilding(state: State): boolean {
    return state.phase === "setup" || state.phase === "build" || state.phase === "check";
}

type Tone = "grey" | "blue" | "green" | "amber" | "red";

const Pill = ({
    tone,
    busy,
    dot,
    text,
}: {
    tone: Tone;
    busy?: boolean;
    dot?: boolean;
    text: string;
}) => {
    const classes = useStyles();
    return (
        <span
            className={mergeClasses(
                classes.pill,
                tone === "blue" && classes.pillBlue,
                tone === "green" && classes.pillGreen,
                tone === "amber" && classes.pillAmber,
                tone === "red" && classes.pillRed,
            )}>
            {busy && <Spinner size="extra-tiny" />}
            {dot && <span className={classes.dot} aria-hidden />}
            {text}
        </span>
    );
};

const Dot = ({ tone }: { tone: "green" | "amber" | "grey" }) => {
    const classes = useStyles();
    return (
        <span
            className={mergeClasses(
                classes.dot,
                tone === "green" && classes.dotGreen,
                tone === "amber" && classes.dotAmber,
                tone === "grey" && classes.dotGrey,
            )}
            aria-hidden
        />
    );
};

const Busy = ({ text, since }: { text: string; since?: number }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const elapsed = useElapsed(since ?? Date.now(), since !== undefined);
    return (
        <span className={classes.busy} aria-live="polite">
            <Spinner size="extra-tiny" />
            <span>{text}</span>
            {since !== undefined && (
                <span className={classes.busyTime} aria-label={loc.elapsed(clock(elapsed))}>
                    {clock(elapsed)}
                </span>
            )}
        </span>
    );
};

const StepTimer = ({ time, running }: { time: SqlAppStepTime | undefined; running: boolean }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const elapsed = useElapsed(time?.startedAt ?? Date.now(), running && time !== undefined);
    if (!time) {
        return <span />;
    }
    const ms = time.endedAt !== undefined ? time.endedAt - time.startedAt : elapsed;
    return (
        <span className={classes.stepTime} aria-label={loc.elapsed(clock(ms))}>
            {clock(ms)}
        </span>
    );
};

const LiveText = ({ live, agent }: { live: SqlAppLiveLine; agent: string }) => {
    const loc = locConstants.sqlAppBuild;
    switch (live.kind) {
        case "tables": {
            const names = live.names.join(", ");
            const text = live.names.length === 1 ? loc.addedTable(names) : loc.addedTables(names);
            return <WithBold text={text} bold={names} />;
        }
        case "waitingForAgent":
            return <>{loc.waitingForAgent(agent)}</>;
        default:
            return <>{live.text}</>;
    }
};

// ---- This machine -------------------------------------------------------------------------------

interface BuildStepView {
    id: "setup" | "build" | "check";
    label: string;
    state: SqlAppStepState;
    detail?: ReactNode;
}

/** Set up, Build, and Check, with what each is doing now. */
function buildSteps(state: State, agent: string): BuildStepView[] {
    const loc = locConstants.sqlAppBuild;
    const { phase, problem } = state;
    const ownProblem = problem !== undefined && !problem.agentHasIt;
    const runningSetupStep = state.setupSteps.find((s) => s.state === "running");
    const runningCheck = state.checks.find((c) => c.state === "running");
    const checksPassed = state.checks.length > 0 && state.checks.every((c) => c.state === "done");
    const live = state.live ? <LiveText live={state.live} agent={agent} /> : undefined;
    return [
        {
            id: "setup",
            label: loc.phaseSetup,
            state: phase !== "setup" ? "done" : ownProblem ? "failed" : "running",
            detail: phase === "setup" && !ownProblem ? runningSetupStep?.label : undefined,
        },
        {
            id: "build",
            label: loc.phaseBuild,
            state:
                phase === "setup"
                    ? "pending"
                    : phase === "build" || (phase === "check" && !state.agentDone)
                      ? phase === "build" && ownProblem
                          ? "failed"
                          : "running"
                      : "done",
            detail: phase === "build" || (phase === "check" && checksPassed) ? live : undefined,
        },
        {
            id: "check",
            label: loc.phaseCheck,
            state:
                phase === "setup" || phase === "build"
                    ? "pending"
                    : phase === "check"
                      ? checksPassed
                          ? "done"
                          : ownProblem
                            ? "failed"
                            : "running"
                      : "done",
            detail: phase === "check" && !checksPassed ? runningCheck?.label : undefined,
        },
    ];
}

const ProblemView = ({ state, rpc }: { state: State; rpc: Rpc }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const problem = state.problem;
    if (!problem) {
        return undefined;
    }
    return (
        <div className={classes.problem} role="alert">
            <span className={classes.problemText}>{problem.message}</span>
            {problem.fix && <span className={classes.muted}>{problem.fix}</span>}
            {problem.link && <Link href={problem.link}>{loc.getTool}</Link>}
            {problem.agentHasIt ? (
                <span className={classes.muted}>
                    {loc.agentHasTheError(agentName(state.agent))}
                </span>
            ) : (
                <Button size="small" onClick={() => void rpc.sendRequest(SqlAppRetryRequest.type)}>
                    {loc.tryAgain}
                </Button>
            )}
        </div>
    );
};

const LocalCard = ({ state, rpc }: { state: State; rpc: Rpc }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const titleId = useId();
    const { local } = state;
    const agent = agentName(state.agent);
    const building = isBuilding(state);
    const steps = building ? buildSteps(state, agent) : [];
    const failed = steps.some((s) => s.state === "failed");
    const nowStep = steps.find((s) => s.state === "running" || s.state === "failed");

    let pill: ReactNode;
    if (building) {
        pill = failed ? (
            <Pill tone="red" text={loc.statusNeedsAttention} />
        ) : (
            <Pill
                tone="blue"
                busy
                text={
                    nowStep?.id === "setup"
                        ? loc.statusSettingUp
                        : nowStep?.id === "check"
                          ? loc.statusChecking
                          : loc.statusBuilding
                }
            />
        );
    } else if (local.starting || local.stopping) {
        pill = <Pill tone="grey" busy text={local.starting ? loc.starting : loc.stopping} />;
    } else if (local.running) {
        pill = <Pill tone="green" dot text={loc.running} />;
    } else {
        pill = <Pill tone="grey" text={loc.stopped} />;
    }

    // The local SQL container: starting while set up starts it.
    const databaseStep = state.setupSteps.find((s) => s.id === "database");
    const sqlState =
        state.phase !== "setup" || !databaseStep || databaseStep.state === "done"
            ? (local.sqlState ?? (building ? "running" : undefined))
            : databaseStep.state === "failed"
              ? "stopped"
              : "starting";

    return (
        <section className={classes.card} aria-labelledby={titleId}>
            <div className={classes.cardHead}>
                <h2 id={titleId} className={classes.cardTitle}>
                    <Desktop16Regular aria-hidden />
                    {loc.thisMachine}
                </h2>
                {pill}
            </div>
            <div className={classes.cardBody}>
                {building ? (
                    <>
                        <ol className={classes.steps} aria-label={loc.buildStepsLabel}>
                            {steps.map((step) => (
                                <li key={step.id} className={classes.step}>
                                    <span className={classes.stepIcon} aria-hidden>
                                        <StepIcon state={step.state} />
                                    </span>
                                    <span
                                        className={mergeClasses(
                                            step === nowStep && classes.stepLabelNow,
                                            step.state === "pending" && classes.stepLabelLater,
                                        )}>
                                        {step.label}
                                    </span>
                                    <StepTimer
                                        time={
                                            step.state === "pending"
                                                ? undefined
                                                : state.stepTimes[step.id]
                                        }
                                        running={step.state === "running"}
                                    />
                                    {step.detail && step.state === "running" && (
                                        <span className={classes.stepDetail}>{step.detail}</span>
                                    )}
                                    {step === nowStep && step.state === "failed" && (
                                        <ProblemView state={state} rpc={rpc} />
                                    )}
                                </li>
                            ))}
                        </ol>
                        {state.problem?.agentHasIt && <ProblemView state={state} rpc={rpc} />}
                        {state.agentQuiet && state.phase === "build" && !state.problem && (
                            <div className={classes.quiet} role="status">
                                <Info16Regular className={classes.quietIcon} aria-hidden />
                                <span>
                                    {loc.agentQuiet(agent)}{" "}
                                    <Link
                                        onClick={() =>
                                            void rpc.sendRequest(SqlAppShowTerminalRequest.type)
                                        }>
                                        {loc.showAgent(agent)}
                                    </Link>
                                </span>
                            </div>
                        )}
                    </>
                ) : (
                    <>
                        {local.running && local.url ? (
                            <Link
                                className={classes.bigLink}
                                title={local.url}
                                onClick={() => void rpc.sendRequest(SqlAppOpenLocalRequest.type)}>
                                {shortUrl(local.url)}
                            </Link>
                        ) : (
                            <span className={classes.bigMuted}>{loc.notRunning}</span>
                        )}
                        <div className={classes.buttons}>
                            {local.running ? (
                                <>
                                    <Button
                                        appearance="primary"
                                        size="small"
                                        icon={<Open16Regular />}
                                        disabled={!local.url}
                                        onClick={() =>
                                            void rpc.sendRequest(SqlAppOpenLocalRequest.type)
                                        }>
                                        {loc.openApp}
                                    </Button>
                                    <Button
                                        size="small"
                                        icon={<Stop16Regular />}
                                        disabled={local.stopping}
                                        onClick={() =>
                                            void rpc.sendRequest(SqlAppStopLocalRequest.type)
                                        }>
                                        {loc.stop}
                                    </Button>
                                </>
                            ) : (
                                <Button
                                    appearance="primary"
                                    size="small"
                                    icon={<Play16Regular />}
                                    disabled={local.starting}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppRunLocalRequest.type)
                                    }>
                                    {loc.start}
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </div>
            <div className={classes.cardFoot}>
                {state.stack === "fabric-rayfin" ? (
                    <span>{loc.fabricSqlDatabase}</span>
                ) : (
                    <>
                        <Tooltip
                            content={local.databaseName ?? loc.localSql}
                            relationship="description">
                            <Link
                                className={classes.footLink}
                                onClick={() =>
                                    void rpc.sendRequest(SqlAppRevealDatabaseRequest.type, {
                                        kind: "local",
                                    })
                                }>
                                {loc.localSql}
                            </Link>
                        </Tooltip>
                        {sqlState && (
                            <>
                                <Dot
                                    tone={
                                        sqlState === "running"
                                            ? "green"
                                            : sqlState === "starting"
                                              ? "amber"
                                              : "grey"
                                    }
                                />
                                {sqlState === "running"
                                    ? loc.sqlRunning
                                    : sqlState === "starting"
                                      ? loc.sqlStarting
                                      : loc.sqlStopped}
                            </>
                        )}
                    </>
                )}
            </div>
        </section>
    );
};

// ---- Between the cards --------------------------------------------------------------------------

const Connector = ({ state }: { state: State }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const { online } = state;
    let label: string | undefined;
    let tone: "green" | "amber" | undefined;
    if (online.deploying) {
        label = loc.linkDeploying;
    } else if (online.deployed && online.url) {
        const behind = online.pending !== undefined || online.changesNotOnline > 0;
        label = behind ? loc.notUpToDate : loc.upToDate;
        tone = behind ? "amber" : "green";
    } else if (state.deployPanel && isBuilding(state)) {
        label = loc.deploysAfterBuild;
    }
    return (
        <div
            className={mergeClasses(
                classes.link,
                tone === "green" && classes.linkGreen,
                tone === "amber" && classes.linkAmber,
            )}
            aria-hidden={label === undefined}>
            <span>{label}</span>
            <span className={classes.linkLine} aria-hidden>
                <span className={classes.linkBar} />
                <span className={classes.linkHead} />
            </span>
        </div>
    );
};

// ---- Online -------------------------------------------------------------------------------------

/** The Azure hosts a React app can deploy to. */
const AZURE_HOSTS: SqlAppDeployTarget[] = ["app-service-builder", "container-apps"];

type OnlineView =
    | "local"
    | "signIn"
    | "choose"
    | "checking"
    | "signingIn"
    | "waiting"
    | "ready"
    | "deploying"
    | "live";

function onlineView(state: State): OnlineView {
    const { online, deployPanel: panel } = state;
    if (online.deploying) {
        return "deploying";
    }
    if (online.deployed) {
        return "live";
    }
    if (!panel) {
        return "local";
    }
    if (panel.loading === "accounts") {
        return "checking";
    }
    if (!panel.settings.accountId) {
        return panel.accounts.length > 0 ? "choose" : "signIn";
    }
    if (!panel.complete) {
        return panel.loading ? "checking" : "choose";
    }
    switch (panel.cli.state) {
        case "signingIn":
            return "signingIn";
        case "needsSignIn":
        case "failed":
            return "signIn";
        case "ready":
            return isBuilding(state) ? "waiting" : "ready";
        default:
            return "checking";
    }
}

const OnlineCard = ({
    state,
    rpc,
    onChangeSettings,
}: {
    state: State;
    rpc: Rpc;
    onChangeSettings: () => void;
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const titleId = useId();
    const [signingIn, setSigningIn] = useState(false);
    const { online, deployPanel: panel } = state;
    const view = onlineView(state);
    const fabric = (online.host ?? state.deployTarget) === "fabric-rayfin";
    const rayfin = state.stack === "fabric-rayfin";
    const live = view === "live" && online.url !== undefined;
    const settings = panel?.settings;
    const deploy = (host?: SqlAppDeployTarget) =>
        void rpc.sendRequest(SqlAppDeployRequest.type, host ? { host } : undefined);
    const signIn = async () => {
        setSigningIn(true);
        try {
            const done = await rpc.sendRequest(SqlAppSignInRequest.type);
            if (!done) {
                onChangeSettings();
            }
        } finally {
            setSigningIn(false);
        }
    };
    // A deploy step that failed (or the CLI it needs is missing) in the deploy phase.
    const deployProblem = state.phase === "deploy" && !online.deploying ? state.problem : undefined;

    let pill: ReactNode;
    switch (view) {
        case "deploying":
            pill = <Pill tone="blue" busy text={loc.statusDeploying} />;
            break;
        case "live":
            pill = online.busy ? (
                <Pill
                    tone="grey"
                    busy
                    text={online.busy === "starting" ? loc.starting : loc.stopping}
                />
            ) : !online.url ? (
                <Pill tone="red" text={loc.notRunning} />
            ) : online.runState === "stopped" ? (
                <Pill tone="grey" text={loc.stopped} />
            ) : (
                <Pill tone="green" dot text={loc.live} />
            );
            break;
        case "waiting":
            pill = <Pill tone="grey" text={loc.statusWaiting} />;
            break;
        case "ready":
            pill =
                deployProblem || online.deployError ? (
                    <Pill tone="red" text={loc.statusDeployFailed} />
                ) : (
                    <Pill tone="grey" text={loc.statusReadyToDeploy} />
                );
            break;
        case "checking":
        case "signingIn":
            pill = <Pill tone="grey" busy text={loc.statusNotSetUp} />;
            break;
        default:
            pill = <Pill tone="grey" text={loc.statusNotSetUp} />;
    }

    // Long names end in an ellipsis; the tooltip has all of it.
    const row = (key: string, value: string) => (
        <>
            <dt className={classes.rowKey}>{key}</dt>
            <dd className={classes.rowValue} title={value}>
                {value}
            </dd>
        </>
    );
    const settingRows = settings?.accountId && (
        <dl className={classes.rows}>
            {row(loc.deployAccount, settings.accountLabel ?? "")}
            {fabric
                ? row(loc.deployWorkspace, settings.workspaceName ?? loc.deployOwnWorkspace)
                : row(loc.deploySubscription, settings.subscriptionName ?? loc.notChosen)}
            {!fabric &&
                panel &&
                panel.regions.length > 0 &&
                settings.region &&
                row(loc.deployRegion, settings.region)}
        </dl>
    );
    const changeButton = (
        <Button size="small" icon={<Settings16Regular />} onClick={onChangeSettings}>
            {loc.change}
        </Button>
    );

    let body: ReactNode;
    switch (view) {
        case "local":
            body = (
                <>
                    <p className={classes.note}>{loc.localOnlyNote}</p>
                    <div className={classes.buttons}>
                        {rayfin ? (
                            <Button
                                size="small"
                                icon={<TargetIcon target="fabric-rayfin" />}
                                disabled={isBuilding(state)}
                                onClick={() => deploy("fabric-rayfin")}>
                                {loc.deployTo(targetName("fabric-rayfin"))}
                            </Button>
                        ) : (
                            <Menu>
                                <MenuTrigger disableButtonEnhancement>
                                    <MenuButton size="small" disabled={isBuilding(state)}>
                                        {loc.deploy}
                                    </MenuButton>
                                </MenuTrigger>
                                <MenuPopover>
                                    <MenuList>
                                        {AZURE_HOSTS.map((host) => (
                                            <MenuItem
                                                key={host}
                                                icon={<TargetIcon target={host} />}
                                                onClick={() => deploy(host)}>
                                                {targetName(host)}
                                            </MenuItem>
                                        ))}
                                    </MenuList>
                                </MenuPopover>
                            </Menu>
                        )}
                    </div>
                </>
            );
            break;
        case "signIn":
            body = (
                <>
                    <p className={classes.note}>
                        {panel?.cli.state === "failed"
                            ? loc.signInFailed(panel.cli.message ?? "")
                            : isBuilding(state)
                              ? loc.signInWhileBuilding
                              : loc.signInToDeploy}
                    </p>
                    {settingRows}
                    <div className={classes.buttons}>
                        <Button
                            appearance="primary"
                            size="small"
                            icon={signingIn ? <Spinner size="extra-tiny" /> : undefined}
                            disabled={signingIn}
                            onClick={() => void signIn()}>
                            {fabric ? loc.signInFabric : loc.signInAzure}
                        </Button>
                        {settings?.accountId && changeButton}
                    </div>
                </>
            );
            break;
        case "choose":
            body = (
                <>
                    <p className={classes.note}>{loc.chooseWhereToDeploy}</p>
                    {settingRows}
                    <div className={classes.buttons}>
                        <Button appearance="primary" size="small" onClick={onChangeSettings}>
                            {loc.choose}
                        </Button>
                    </div>
                </>
            );
            break;
        case "checking":
            body = <Busy text={loc.checkingSignIn} />;
            break;
        case "signingIn":
            body = (
                <>
                    <Busy text={loc.finishSignInInBrowser} />
                    <div className={classes.buttons}>
                        <Button
                            size="small"
                            onClick={() =>
                                void rpc.sendRequest(SqlAppCliSignInRequest.type, { cancel: true })
                            }>
                            {loc.cancel}
                        </Button>
                    </div>
                </>
            );
            break;
        case "waiting":
            body = (
                <>
                    {settingRows}
                    <div className={classes.buttons}>{changeButton}</div>
                </>
            );
            break;
        case "ready":
            body = (
                <>
                    {settingRows}
                    <div className={classes.buttons}>
                        <Button
                            appearance="primary"
                            size="small"
                            icon={<ArrowUp16Regular />}
                            onClick={() =>
                                deployProblem
                                    ? void rpc.sendRequest(SqlAppRetryRequest.type)
                                    : deploy()
                            }>
                            {deployProblem || online.deployError ? loc.tryAgain : loc.deploy}
                        </Button>
                        {changeButton}
                    </div>
                </>
            );
            break;
        case "deploying":
            body = <Busy text={online.deployStep ?? loc.deploying} since={state.deployStartedAt} />;
            break;
        case "live":
            body = (
                <>
                    {live ? (
                        <Link
                            className={classes.bigLink}
                            title={online.url}
                            onClick={() => void rpc.sendRequest(SqlAppOpenOnlineRequest.type)}>
                            {shortUrl(online.url!)}
                        </Link>
                    ) : (
                        <span className={classes.bigMuted}>{loc.deployDidNotFinish}</span>
                    )}
                    <div className={classes.buttons}>
                        {live ? (
                            <Button
                                size="small"
                                icon={<Open16Regular />}
                                onClick={() => void rpc.sendRequest(SqlAppOpenOnlineRequest.type)}>
                                {loc.openOnline}
                            </Button>
                        ) : (
                            <Button
                                appearance="primary"
                                size="small"
                                icon={<ArrowUp16Regular />}
                                onClick={() => deploy()}>
                                {loc.deployAgain}
                            </Button>
                        )}
                        {live &&
                            online.canStop &&
                            !online.busy &&
                            (online.runState === "stopped" ? (
                                <Button
                                    size="small"
                                    icon={<Play16Regular />}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppSetOnlineRunningRequest.type, {
                                            running: true,
                                        })
                                    }>
                                    {loc.start}
                                </Button>
                            ) : online.runState === "running" ? (
                                <Button
                                    size="small"
                                    icon={<Stop16Regular />}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppSetOnlineRunningRequest.type, {
                                            running: false,
                                        })
                                    }>
                                    {loc.stop}
                                </Button>
                            ) : undefined)}
                    </div>
                </>
            );
            break;
    }

    const error = !online.deploying
        ? (deployProblem ?? (online.deployError ? { ...online.deployError } : undefined))
        : undefined;
    const dbName = fabric ? loc.fabricSqlDatabase : loc.azureSqlFree;
    const dbState = online.deploying
        ? loc.onlineDbDeploying
        : online.deployed && online.databaseName
          ? loc.onlineDbOnline
          : loc.onlineDbCreatedOnDeploy;

    return (
        <section
            className={mergeClasses(classes.card, live && !online.busy && classes.cardLive)}
            aria-labelledby={titleId}>
            <div className={classes.cardHead}>
                <h2 id={titleId} className={classes.cardTitle}>
                    <Cloud16Regular aria-hidden />
                    {onlineTitle(state)}
                </h2>
                {pill}
            </div>
            <div className={classes.cardBody}>
                {body}
                {error && (
                    <div className={classes.error} role="alert">
                        <Warning16Filled aria-hidden />
                        <span>
                            {"fix" in error && error.fix
                                ? `${error.message} ${error.fix}`
                                : error.message}
                            {"link" in error && error.link && (
                                <>
                                    {" "}
                                    <Link href={error.link}>{loc.getTool}</Link>
                                </>
                            )}
                        </span>
                    </div>
                )}
            </div>
            {view !== "local" && (
                <div className={classes.cardFoot}>
                    {online.deployed && online.databaseName ? (
                        <Tooltip
                            content={
                                online.serverName
                                    ? `${online.databaseName} ${loc.onServer(online.serverName.split(".")[0])}`
                                    : online.databaseName
                            }
                            relationship="description">
                            <Link
                                className={classes.footLink}
                                onClick={() =>
                                    void rpc.sendRequest(SqlAppRevealDatabaseRequest.type, {
                                        kind: "cloud",
                                    })
                                }>
                                {dbName}
                            </Link>
                        </Tooltip>
                    ) : (
                        <span>{dbName}</span>
                    )}
                    <Dot tone={online.deployed && online.databaseName ? "green" : "grey"} />
                    {dbState}
                </div>
            )}
        </section>
    );
};

// ---- Changes not online -------------------------------------------------------------------------

const ChangeRows = ({ items }: { items: SqlAppPendingChange[] }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    return (
        <ul className={classes.changeList}>
            {items.map((item) => (
                <li
                    key={`${item.change}-${item.path ?? item.name}`}
                    className={classes.changeRow}
                    title={item.path}>
                    <span
                        className={mergeClasses(classes.changeMark, classes[item.change])}
                        aria-hidden>
                        {item.change === "added" ? "+" : item.change === "deleted" ? "−" : "~"}
                    </span>
                    <span className={classes.changeName}>{item.name}</span>
                    <span className={classes.changeNote}>{item.note ?? ""}</span>
                    {item.deletesData ? (
                        <span className={classes.deletesData}>{loc.deletesData}</span>
                    ) : (
                        <span />
                    )}
                </li>
            ))}
        </ul>
    );
};

const ChangesPanel = ({
    state,
    pending,
    rpc,
}: {
    state: State;
    pending: SqlAppPendingChanges;
    rpc: Rpc;
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const titleId = useId();
    const count = pending.database.length + pending.app.length;
    const deploying = state.online.deploying;
    return (
        <section className={classes.changes} aria-labelledby={titleId}>
            <div className={classes.changesHead}>
                <Dot tone="amber" />
                <h2 id={titleId} className={classes.changesTitle}>
                    {loc.changesNotOnline(count)}
                </h2>
                <span className={classes.note}>{loc.dataKept}</span>
                <Button
                    className={classes.pushRight}
                    appearance="primary"
                    size="small"
                    icon={deploying ? <Spinner size="extra-tiny" /> : <ArrowUp16Regular />}
                    disabled={deploying || state.online.busy !== undefined}
                    onClick={() => void rpc.sendRequest(SqlAppDeployRequest.type)}>
                    {deploying ? loc.updating : loc.updateOnline}
                </Button>
            </div>
            <div className={classes.changeColumns}>
                {pending.database.length > 0 && (
                    <div className={classes.changeColumn}>
                        <div className={classes.changeColumnHead}>{loc.database}</div>
                        <ChangeRows items={pending.database} />
                    </div>
                )}
                {pending.app.length > 0 && (
                    <div className={classes.changeColumn}>
                        <div className={classes.changeColumnHead}>
                            {loc.app}
                            {state.canReviewChanges && (
                                <Link
                                    className={classes.pushRight}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppReviewChangesRequest.type)
                                    }>
                                    {loc.review}
                                </Link>
                            )}
                        </div>
                        <ChangeRows items={pending.app} />
                    </div>
                )}
            </div>
        </section>
    );
};

// ---- Activity -----------------------------------------------------------------------------------

const Activity = ({ state, rpc }: { state: State; rpc: Rpc }) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const [open, setOpen] = useState(false);
    const listId = useId();
    const { summary } = state;
    const rules = summary?.rules ?? [];
    const checks = summary?.checks ?? [];
    if (state.activity.length === 0 && !summary) {
        return undefined;
    }
    return (
        <section className={classes.section} aria-label={loc.activity}>
            <div className={classes.activityBar}>
                <Button
                    appearance="transparent"
                    size="small"
                    className={classes.activityToggle}
                    icon={open ? <ChevronDown12Regular /> : <ChevronRight12Regular />}
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => setOpen((v) => !v)}>
                    {loc.activity}
                    {state.activity.length > 0 && ` · ${loc.activitySteps(state.activity.length)}`}
                </Button>
                {summary && state.phase === "done" && (
                    <span className={classes.activitySummary}>
                        <span>
                            {loc.readyIn(duration(summary.durationMs))}
                            {summary.filesChanged !== undefined &&
                                ` · ${loc.fileCount(summary.filesChanged)}`}
                        </span>
                        {state.canReviewChanges && (
                            <Link
                                onClick={() =>
                                    void rpc.sendRequest(SqlAppReviewChangesRequest.type)
                                }>
                                {loc.reviewChanges}
                            </Link>
                        )}
                    </span>
                )}
            </div>
            {open && (
                <div id={listId}>
                    <ol className={classes.activity}>
                        {state.activity.map((item, i) => (
                            <li key={i} className={classes.activityRow}>
                                <span className={classes.activityTime}>{clock(item.atMs)}</span>
                                {item.ok ? (
                                    <Checkmark12Filled className={classes.passed} />
                                ) : (
                                    <DismissCircle16Filled style={{ color: colors.failed }} />
                                )}
                                <span>{item.text}</span>
                            </li>
                        ))}
                    </ol>
                    {(rules.length > 0 || checks.length > 0) && (
                        <dl className={classes.activityExtra}>
                            {rules.length > 0 && (
                                <>
                                    <dt className={classes.rowKey}>{loc.rowRules}</dt>
                                    <dd className={classes.rowValue}>{rules.join("; ")}</dd>
                                </>
                            )}
                            {checks.length > 0 && (
                                <>
                                    <dt className={classes.rowKey}>{loc.rowChecks}</dt>
                                    <dd className={mergeClasses(classes.rowValue, classes.passed)}>
                                        {checks.join(" · ")}
                                    </dd>
                                </>
                            )}
                        </dl>
                    )}
                </div>
            )}
        </section>
    );
};

// ---- The page -----------------------------------------------------------------------------------

export const SqlAppPage = () => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const { extensionRpc: rpc } = useVscodeWebview<State, SqlAppBuildReducers>();
    const s = useVscodeSelector<State, SqlAppBuildReducers, State>((state) => state);
    const titleId = useId();
    const schemaId = useId();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const building = isBuilding(s);
    const chat = building && s.agent === "copilot";

    const header = (
        <header className={classes.head}>
            <span className={classes.headIcon} aria-hidden>
                <Cube20Regular />
            </span>
            <div className={classes.headText}>
                <h1 id={titleId} className={classes.title}>
                    {s.appName}
                </h1>
                <span className={classes.subtitle}>
                    <span>{stackTitle(s.stack)}</span>
                    {!s.folderGone && (
                        <>
                            <span aria-hidden>·</span>
                            <Tooltip content={loc.showInFileExplorer} relationship="description">
                                <Link
                                    className={classes.folderLink}
                                    title={s.appDir}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppRevealFolderRequest.type)
                                    }>
                                    {s.folderLabel}
                                </Link>
                            </Tooltip>
                        </>
                    )}
                </span>
            </div>
            {!s.folderGone && (
                <span className={classes.headActions}>
                    <Button
                        size="small"
                        icon={<WindowConsole20Regular />}
                        onClick={() => void rpc.sendRequest(SqlAppShowTerminalRequest.type)}>
                        {chat ? loc.chat : loc.terminal}
                    </Button>
                    {!s.openInThisWindow && (
                        <Button
                            size="small"
                            icon={<Code16Regular />}
                            onClick={() => void rpc.sendRequest(SqlAppOpenInNewWindowRequest.type)}>
                            {loc.openInVsCode}
                        </Button>
                    )}
                    <Menu positioning="below-end">
                        <MenuTrigger disableButtonEnhancement>
                            <Tooltip content={loc.moreActions} relationship="label">
                                <Button
                                    size="small"
                                    appearance="subtle"
                                    icon={<MoreHorizontal20Regular />}
                                />
                            </Tooltip>
                        </MenuTrigger>
                        <MenuPopover>
                            <MenuList>
                                <MenuItem
                                    icon={<Delete16Regular />}
                                    // Not while a deploy or an online action runs.
                                    disabled={s.online.deploying || s.online.busy !== undefined}
                                    onClick={() =>
                                        void rpc.sendRequest(SqlAppOpenDeleteDialogRequest.type)
                                    }>
                                    {loc.deleteApp}
                                </MenuItem>
                            </MenuList>
                        </MenuPopover>
                    </Menu>
                </span>
            )}
        </header>
    );

    const deleteDialog = s.deleteDialog && (
        <SqlAppDeleteDialogView appName={s.appName} dialog={s.deleteDialog} deletion={s.deletion} />
    );

    if (s.folderGone) {
        return (
            <div className={classes.root}>
                <main className={classes.column} aria-labelledby={titleId}>
                    {header}
                </main>
                {deleteDialog}
            </div>
        );
    }

    // Shown after the build, and while Update online sends the changes.
    const pending =
        s.phase === "done" || (s.phase === "deploy" && s.online.deployed)
            ? s.online.pending
            : undefined;

    return (
        <div className={classes.root}>
            <main className={classes.column} aria-labelledby={titleId}>
                {header}

                <div className={classes.cards}>
                    <LocalCard state={s} rpc={rpc} />
                    <Connector state={s} />
                    <OnlineCard
                        state={s}
                        rpc={rpc}
                        onChangeSettings={() => setSettingsOpen(true)}
                    />
                </div>

                {pending && <ChangesPanel state={s} pending={pending} rpc={rpc} />}

                <section className={classes.section} aria-labelledby={schemaId}>
                    <h2 id={schemaId} className={classes.sectionHead}>
                        {loc.schemaHeading}
                        {s.tables.length > 0 && (
                            <span className={classes.sectionCount}>
                                {loc.tableCount(s.tables.length)}
                            </span>
                        )}
                    </h2>
                    <TableCards tables={s.tables} emptyText={loc.tablesAppearHere} />
                </section>

                <Activity state={s} rpc={rpc} />
            </main>
            {settingsOpen && s.deployPanel && (
                <DeploySettingsDialog state={s} onClose={() => setSettingsOpen(false)} />
            )}
            {deleteDialog}
        </div>
    );
};
