/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    makeStyles,
    mergeClasses,
    Menu,
    MenuItemRadio,
    MenuList,
    MenuPopover,
    MenuTrigger,
    tokens,
    Tooltip,
} from "@fluentui/react-components";
import {
    ArrowLeft20Regular,
    ArrowUp20Regular,
    ChevronDown12Regular,
    CloudArrowUp16Regular,
    Cube16Regular,
    Database16Regular,
    Desktop16Regular,
} from "@fluentui/react-icons";
import { ReactElement, ReactNode, useEffect, useId, useRef, useState } from "react";

import { locConstants } from "../../common/locConstants";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppAgentId,
    SqlAppAgentOption,
    SqlAppDeployTarget,
    SqlAppsCreateAppRequest,
    SqlAppStackId,
} from "../../../sharedInterfaces/sqlAppsNewApp";
import {
    SqlAppsHomeReducers,
    SqlAppsHomeWebviewState,
    SqlAppsShowViewRequest,
} from "../../../sharedInterfaces/sqlAppsHome";
import { AgentIcon } from "./sqlAppsAgentIcons";
import { AppServiceBuilderIcon, ContainerAppsIcon } from "./sqlAppsHostIcons";

const useStyles = makeStyles({
    root: {
        height: "100%",
        overflowY: "auto",
        boxSizing: "border-box",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
    },
    header: {
        position: "sticky",
        top: 0,
        zIndex: 1,
        padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
        backgroundColor: "var(--vscode-editor-background)",
    },
    column: {
        width: "100%",
        maxWidth: "760px",
        margin: "0 auto",
        boxSizing: "border-box",
        padding: `14vh ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXXXL}`,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalL,
    },
    title: {
        margin: `0 0 ${tokens.spacingVerticalL}`,
        textAlign: "center",
        fontSize: tokens.fontSizeHero800,
        lineHeight: tokens.lineHeightHero800,
        fontWeight: tokens.fontWeightSemibold,
    },
    composer: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
        padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalS}`,
        borderRadius: tokens.borderRadiusXLarge,
        border: "1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent))",
        backgroundColor: "var(--vscode-input-background)",
        ":focus-within": {
            border: "1px solid var(--vscode-focusBorder)",
            boxShadow: "0 0 0 1px var(--vscode-focusBorder)",
        },
    },
    prompt: {
        width: "100%",
        minHeight: "80px",
        maxHeight: "320px",
        boxSizing: "border-box",
        padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalXS}`,
        resize: "none",
        border: "none",
        outline: "none",
        backgroundColor: "transparent",
        color: "var(--vscode-input-foreground)",
        font: "inherit",
        fontSize: tokens.fontSizeBase400,
        lineHeight: tokens.lineHeightBase400,
        "::placeholder": {
            color: "var(--vscode-input-placeholderForeground)",
        },
    },
    toolbar: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
    },
    chip: {
        display: "inline-flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalXS,
        minWidth: 0,
        height: "28px",
        padding: `0 ${tokens.spacingHorizontalS}`,
        borderRadius: tokens.borderRadiusLarge,
        border: "1px solid var(--vscode-widget-border, transparent)",
        backgroundColor: "var(--vscode-editorWidget-background, transparent)",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: tokens.fontSizeBase200,
        whiteSpace: "nowrap",
    },
    chipButton: {
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-toolbar-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    chipInfo: {
        color: "var(--vscode-descriptionForeground)",
    },
    send: {
        marginLeft: "auto",
        minWidth: "36px",
        width: "36px",
        height: "36px",
        borderRadius: tokens.borderRadiusLarge,
    },
    iconDisabled: {
        display: "inline-flex",
        opacity: 0.4,
        filter: "grayscale(1)",
    },
    databaseNote: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalXS,
        // Sit close to the composer it describes, inside the column's gap.
        marginTop: `calc(${tokens.spacingVerticalS} - ${tokens.spacingVerticalL})`,
        padding: `0 ${tokens.spacingHorizontalXS}`,
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase200,
        "& strong": {
            color: "var(--vscode-foreground)",
            fontWeight: tokens.fontWeightSemibold,
        },
    },
    examplesHeading: {
        margin: `${tokens.spacingVerticalL} 0 0`,
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase200,
        fontWeight: tokens.fontWeightRegular,
    },
    examples: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))",
        gap: tokens.spacingHorizontalS,
    },
    example: {
        minHeight: "42px",
        padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
        boxSizing: "border-box",
        borderRadius: tokens.borderRadiusLarge,
        border: "1px solid transparent",
        backgroundColor: "var(--vscode-sideBar-background, var(--vscode-editorWidget-background))",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontWeight: tokens.fontWeightSemibold,
        textAlign: "start",
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    exampleSelected: {
        border: "1px solid var(--vscode-focusBorder)",
        backgroundColor:
            "color-mix(in srgb, var(--vscode-focusBorder) 12%, var(--vscode-editor-background))",
        ":hover": {
            backgroundColor:
                "color-mix(in srgb, var(--vscode-focusBorder) 18%, var(--vscode-editor-background))",
        },
    },
});

type Loc = typeof locConstants.sqlAppsNewApp;

const stackLabel = (loc: Loc, stack: SqlAppStackId) =>
    stack === "react-vite" ? loc.stackReactDab : loc.stackRayfin;

/** The database follows the stack and, for React apps, whether the app is deployed. */
function DatabaseNote({
    loc,
    stack,
    deployTarget,
}: {
    loc: Loc;
    stack: SqlAppStackId;
    deployTarget: SqlAppDeployTarget;
}) {
    const [text, product] =
        stack === "fabric-rayfin"
            ? [loc.databaseFabricSql(loc.fabricSqlDatabase), loc.fabricSqlDatabase]
            : deployTarget === "local"
              ? [loc.databaseLocalOnly, undefined]
              : [loc.databaseLocalThenAzureSql(loc.azureSql), loc.azureSql];
    // Bold the product name where the translated sentence placed it.
    const at = product ? text.indexOf(product) : -1;
    if (!product || at < 0) {
        return <>{text}</>;
    }
    return (
        <span>
            {text.slice(0, at)}
            <strong>{product}</strong>
            {text.slice(at + product.length)}
        </span>
    );
}

const agentLabel = (loc: Loc, agent: SqlAppAgentId) =>
    ({
        copilot: loc.agentCopilot,
        copilotCli: loc.agentCopilotCli,
        claudeCode: loc.agentClaudeCode,
        codex: loc.agentCodex,
    })[agent];

/** React + DAB deploy targets, default first. */
const reactDeployTargets: SqlAppDeployTarget[] = ["app-service-builder", "container-apps", "local"];

const deployTargetLabel = (loc: Loc, target: SqlAppDeployTarget) =>
    ({
        "app-service-builder": loc.deployToAppServiceBuilder,
        "container-apps": loc.deployToContainerApps,
        local: loc.deployToLocalOnly,
        "fabric-rayfin": loc.deployToFabric,
    })[target];

function DeployTargetIcon({ target }: { target: SqlAppDeployTarget }) {
    switch (target) {
        case "app-service-builder":
            return <AppServiceBuilderIcon />;
        case "container-apps":
            return <ContainerAppsIcon />;
        case "local":
            return <Desktop16Regular />;
        default:
            return <CloudArrowUp16Regular />;
    }
}

function examples(loc: Loc) {
    return [
        { id: "stock", title: loc.exampleStockTitle, prompt: loc.exampleStockPrompt },
        {
            id: "reservations",
            title: loc.exampleReservationsTitle,
            prompt: loc.exampleReservationsPrompt,
        },
        { id: "expenses", title: loc.exampleExpensesTitle, prompt: loc.exampleExpensesPrompt },
        { id: "events", title: loc.exampleEventsTitle, prompt: loc.exampleEventsPrompt },
    ];
}

/** A picker chip: icon, current value, and a menu of choices. */
function PickerChip<T extends string>({
    icon,
    label,
    value,
    valueLabel,
    options,
    onChange,
}: {
    icon: ReactNode;
    /** What the chip picks, e.g. "Stack"; read by screen readers. */
    label: string;
    value: T;
    valueLabel: string;
    options: { value: T; label: string; icon?: ReactElement; disabled?: boolean; note?: string }[];
    onChange: (value: T) => void;
}) {
    const classes = useStyles();
    // Brand icons keep their colors, so dim them by hand when the option is disabled.
    const optionIcon = (o: { icon?: ReactElement; disabled?: boolean }) =>
        o.icon && o.disabled ? <span className={classes.iconDisabled}>{o.icon}</span> : o.icon;
    return (
        <Menu
            checkedValues={{ choice: [value] }}
            onCheckedValueChange={(_, data) => onChange(data.checkedItems[0] as T)}>
            <MenuTrigger disableButtonEnhancement>
                <button
                    type="button"
                    className={mergeClasses(classes.chip, classes.chipButton)}
                    aria-label={`${label}: ${valueLabel}`}>
                    {icon}
                    {valueLabel}
                    <ChevronDown12Regular />
                </button>
            </MenuTrigger>
            <MenuPopover>
                <MenuList>
                    {options.map((o) => (
                        <MenuItemRadio
                            key={o.value}
                            name="choice"
                            value={o.value}
                            disabled={o.disabled}
                            icon={optionIcon(o)}
                            secondaryContent={o.note}>
                            {o.label}
                        </MenuItemRadio>
                    ))}
                </MenuList>
            </MenuPopover>
        </Menu>
    );
}

/** A chip that shows a value the user cannot change here. */
function InfoChip({
    icon,
    label,
    value,
    hint,
}: {
    icon: ReactNode;
    label: string;
    value: string;
    hint: string;
}) {
    const classes = useStyles();
    return (
        <Tooltip content={hint} relationship="description">
            <span
                className={mergeClasses(classes.chip, classes.chipInfo)}
                tabIndex={0}
                aria-label={`${label}: ${value}`}>
                {icon}
                {value}
            </span>
        </Tooltip>
    );
}

/** Keeps the picked agent if it is installed, else falls back to the first installed one. */
function pickAgent(current: SqlAppAgentId, agents: SqlAppAgentOption[]): SqlAppAgentId {
    if (agents.some((a) => a.id === current && a.available)) {
        return current;
    }
    return agents.find((a) => a.available)?.id ?? current;
}

export const SqlAppsNewAppPage = () => {
    const classes = useStyles();
    const loc = locConstants.sqlAppsNewApp;
    const { extensionRpc } = useVscodeWebview<SqlAppsHomeWebviewState, SqlAppsHomeReducers>();
    const agents = useVscodeSelector<
        SqlAppsHomeWebviewState,
        SqlAppsHomeReducers,
        SqlAppAgentOption[]
    >((s) => s.agents);
    const detectingAgents = useVscodeSelector<
        SqlAppsHomeWebviewState,
        SqlAppsHomeReducers,
        boolean
    >((s) => s.detectingAgents);

    const [prompt, setPrompt] = useState("");
    const [stack, setStack] = useState<SqlAppStackId>("react-vite");
    const [agent, setAgent] = useState<SqlAppAgentId>("copilot");
    // Kept while switching to Rayfin and back; Rayfin always deploys to Fabric.
    const [reactTarget, setReactTarget] = useState<SqlAppDeployTarget>("app-service-builder");
    const [exampleId, setExampleId] = useState<string | undefined>();
    const promptRef = useRef<HTMLTextAreaElement>(null);
    const titleId = useId();

    useEffect(() => setAgent((current) => pickAgent(current, agents)), [agents]);

    useEffect(() => {
        const frame = requestAnimationFrame(() => promptRef.current?.focus());
        return () => cancelAnimationFrame(frame);
    }, []);

    // Grow with the text, up to the max height in the styles.
    useEffect(() => {
        const el = promptRef.current;
        if (el) {
            el.style.height = "auto";
            el.style.height = `${el.scrollHeight}px`;
        }
    }, [prompt]);

    const canSend = prompt.trim().length > 0;
    const deployTarget: SqlAppDeployTarget = stack === "react-vite" ? reactTarget : "fabric-rayfin";
    const send = () => {
        if (canSend) {
            void extensionRpc.sendRequest(SqlAppsCreateAppRequest.type, {
                prompt: prompt.trim(),
                stack,
                agent,
                deployTarget,
            });
        }
    };

    const goBack = () =>
        void extensionRpc.sendRequest(SqlAppsShowViewRequest.type, { view: "home" });

    return (
        <div className={classes.root}>
            <div className={classes.header}>
                <Button appearance="subtle" icon={<ArrowLeft20Regular />} onClick={goBack}>
                    {loc.back}
                </Button>
            </div>
            <main className={classes.column} aria-labelledby={titleId}>
                <h1 id={titleId} className={classes.title}>
                    {loc.title}
                </h1>
                <div className={classes.composer}>
                    <textarea
                        ref={promptRef}
                        className={classes.prompt}
                        value={prompt}
                        placeholder={loc.promptPlaceholder}
                        aria-label={loc.promptLabel}
                        rows={3}
                        onChange={(e) => {
                            setPrompt(e.target.value);
                            setExampleId(undefined);
                        }}
                        onKeyDown={(e) => {
                            // Enter sends, Shift+Enter adds a line, like a chat box.
                            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                send();
                            }
                        }}
                    />
                    <div className={classes.toolbar}>
                        <PickerChip
                            icon={<Cube16Regular />}
                            label={loc.stackLabel}
                            value={stack}
                            valueLabel={stackLabel(loc, stack)}
                            options={(["react-vite", "fabric-rayfin"] as SqlAppStackId[]).map(
                                (s) => ({ value: s, label: stackLabel(loc, s) }),
                            )}
                            onChange={setStack}
                        />
                        <PickerChip
                            icon={<AgentIcon agent={agent} />}
                            label={loc.agentLabel}
                            value={agent}
                            valueLabel={agentLabel(loc, agent)}
                            options={agents.map((a) => ({
                                value: a.id,
                                label: agentLabel(loc, a.id),
                                icon: <AgentIcon agent={a.id} />,
                                disabled: !a.available,
                                note: a.available
                                    ? undefined
                                    : detectingAgents
                                      ? loc.agentDetecting
                                      : loc.agentNotInstalled,
                            }))}
                            onChange={setAgent}
                        />
                        {stack === "react-vite" ? (
                            <PickerChip
                                icon={<DeployTargetIcon target={reactTarget} />}
                                label={loc.deployToLabel}
                                value={reactTarget}
                                valueLabel={deployTargetLabel(loc, reactTarget)}
                                options={reactDeployTargets.map((t) => ({
                                    value: t,
                                    label: deployTargetLabel(loc, t),
                                    icon: <DeployTargetIcon target={t} />,
                                    note: t === "local" ? loc.deployToLocalOnlyNote : undefined,
                                }))}
                                onChange={setReactTarget}
                            />
                        ) : (
                            <InfoChip
                                icon={<CloudArrowUp16Regular />}
                                label={loc.deployToLabel}
                                value={loc.deployToFabric}
                                hint={loc.deployToFabricHint}
                            />
                        )}
                        <Tooltip content={loc.send} relationship="label">
                            <Button
                                appearance="primary"
                                className={classes.send}
                                icon={<ArrowUp20Regular />}
                                disabled={!canSend}
                                onClick={send}
                            />
                        </Tooltip>
                    </div>
                </div>
                <div className={classes.databaseNote} aria-live="polite">
                    <Database16Regular aria-hidden />
                    <DatabaseNote loc={loc} stack={stack} deployTarget={deployTarget} />
                </div>

                <h2 className={classes.examplesHeading}>{loc.examplesHeading}</h2>
                <div className={classes.examples}>
                    {examples(loc).map((example) => (
                        <button
                            key={example.id}
                            type="button"
                            className={mergeClasses(
                                classes.example,
                                exampleId === example.id && classes.exampleSelected,
                            )}
                            aria-pressed={exampleId === example.id}
                            onClick={() => {
                                setPrompt(example.prompt);
                                setExampleId(example.id);
                                promptRef.current?.focus();
                            }}>
                            {example.title}
                        </button>
                    ))}
                </div>
            </main>
        </div>
    );
};
