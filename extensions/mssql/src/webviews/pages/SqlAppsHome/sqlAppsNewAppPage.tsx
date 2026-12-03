/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Link,
    makeStyles,
    mergeClasses,
    Menu,
    MenuItemRadio,
    MenuList,
    MenuPopover,
    MenuTrigger,
    Spinner,
    tokens,
    Tooltip,
} from "@fluentui/react-components";
import {
    ArrowRight16Regular,
    ChevronDown12Regular,
    ChevronDown16Regular,
    ChevronRight16Regular,
    Folder16Regular,
    Warning16Filled,
} from "@fluentui/react-icons";
import { ReactElement, ReactNode, useEffect, useId, useRef, useState } from "react";

import { locConstants } from "../../common/locConstants";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppAgentId,
    SqlAppAgentOption,
    SqlAppDeployTarget,
    SqlAppLayoutId,
    SqlAppsCreateAppRequest,
    SqlAppsPickFolderRequest,
    SqlAppsSuggestFolderRequest,
    SqlAppStackId,
} from "../../../sharedInterfaces/sqlAppsNewApp";
import {
    SqlAppsNewAppReducers,
    SqlAppsNewAppWebviewState,
} from "../../../sharedInterfaces/sqlAppsHome";
import { AzureIcon20, FabricIcon20 } from "../../common/icons/fluentIcons";
import { AgentIcon } from "./sqlAppsAgentIcons";
import { AppServiceBuilderIcon, ContainerAppsIcon, ReactIcon } from "./sqlAppsHostIcons";
import { SqlAppsLogo } from "./sqlAppsLogo";

const border = "1px solid var(--vscode-widget-border, var(--vscode-input-border, transparent))";

const useStyles = makeStyles({
    root: {
        height: "100%",
        overflowY: "auto",
        boxSizing: "border-box",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
    },
    column: {
        width: "100%",
        maxWidth: "880px",
        margin: "0 auto",
        boxSizing: "border-box",
        padding: `12vh ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXXXL}`,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalL,
    },
    logo: {
        alignSelf: "center",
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
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-toolbar-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "1px",
        },
    },
    send: {
        marginLeft: "auto",
    },
    iconDisabled: {
        display: "inline-flex",
        opacity: 0.4,
        filter: "grayscale(1)",
    },
    options: {
        display: "flex",
        flexDirection: "column",
        borderRadius: tokens.borderRadiusXLarge,
        border,
        padding: `0 ${tokens.spacingHorizontalL}`,
        backgroundColor: "var(--vscode-editorWidget-background, transparent)",
    },
    optionValue: {
        minWidth: 0,
        flex: "1 1 auto",
    },
    tryRow: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
        marginTop: `-${tokens.spacingVerticalXS}`,
    },
    rowLabel: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase300,
        marginRight: tokens.spacingHorizontalXS,
    },
    putRow: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
    },
    advancedToggle: {
        marginLeft: "auto",
    },
    layouts: {
        display: "flex",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
    },
    layout: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: tokens.spacingVerticalXS,
        width: "108px",
        padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXS} ${tokens.spacingVerticalXS}`,
        boxSizing: "border-box",
        borderRadius: tokens.borderRadiusLarge,
        border,
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: tokens.fontSizeBase200,
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-toolbar-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
        },
    },
    layoutChecked: {
        border: "1px solid var(--vscode-focusBorder)",
        backgroundColor:
            "color-mix(in srgb, var(--vscode-focusBorder) 14%, var(--vscode-editor-background))",
        fontWeight: tokens.fontWeightSemibold,
    },
    swatches: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalM,
        height: "32px",
    },
    swatch: {
        width: "22px",
        height: "22px",
        padding: 0,
        borderRadius: "50%",
        border: "2px solid transparent",
        boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.15)",
        cursor: "pointer",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
        },
    },
    swatchChecked: {
        boxShadow: "0 0 0 2px var(--vscode-editor-background), 0 0 0 4px var(--vscode-foreground)",
    },
    folder: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        minWidth: 0,
        minHeight: "32px",
    },
    folderPath: {
        fontFamily: "var(--vscode-editor-font-family)",
        fontSize: tokens.fontSizeBase200,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    optionRow: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalM,
        padding: `${tokens.spacingVerticalS} 0`,
        ":not(:last-child)": {
            borderBottom: border,
        },
        "@media (max-width: 560px)": {
            flexDirection: "column",
            alignItems: "flex-start",
        },
    },
    optionLabel: {
        display: "inline-flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        flexShrink: 0,
        width: "96px",
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightSemibold,
    },
    choices: {
        display: "flex",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
    },
    choice: {
        display: "inline-flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
        height: "32px",
        boxSizing: "border-box",
        padding: `0 ${tokens.spacingHorizontalM}`,
        borderRadius: "999px",
        border,
        backgroundColor: "var(--vscode-editorWidget-background, transparent)",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: tokens.fontSizeBase300,
        whiteSpace: "nowrap",
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-toolbar-hoverBackground)",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
        },
    },
    choiceChecked: {
        border: "1px solid var(--vscode-focusBorder)",
        backgroundColor:
            "color-mix(in srgb, var(--vscode-focusBorder) 14%, var(--vscode-editor-background))",
        fontWeight: tokens.fontWeightSemibold,
        ":hover": {
            backgroundColor:
                "color-mix(in srgb, var(--vscode-focusBorder) 20%, var(--vscode-editor-background))",
        },
    },
    choiceDisabled: {
        opacity: 0.55,
        cursor: "default",
        ":hover": {
            backgroundColor: "var(--vscode-editorWidget-background, transparent)",
        },
    },
    choiceIcon: {
        display: "inline-flex",
        flexShrink: 0,
        fontSize: "16px",
    },
    choiceDetail: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase200,
        fontWeight: tokens.fontWeightRegular,
    },
    choiceDetailChecked: {
        color: "var(--vscode-textLink-foreground)",
    },
    createError: {
        display: "flex",
        alignItems: "flex-start",
        gap: tokens.spacingHorizontalXS,
        padding: `0 ${tokens.spacingHorizontalXS}`,
        color: "var(--vscode-errorForeground)",
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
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
        height: "28px",
        padding: `0 ${tokens.spacingHorizontalM}`,
        boxSizing: "border-box",
        borderRadius: "999px",
        border,
        backgroundColor: "transparent",
        color: "var(--vscode-foreground)",
        font: "inherit",
        fontSize: tokens.fontSizeBase300,
        whiteSpace: "nowrap",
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

const agentLabel = (loc: Loc, agent: SqlAppAgentId) =>
    ({
        copilot: loc.agentCopilot,
        copilotCli: loc.agentCopilotCli,
        claudeCode: loc.agentClaudeCode,
        codex: loc.agentCodex,
    })[agent];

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
    /** What the chip picks, e.g. "Agent"; read by screen readers. */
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
                    className={classes.chip}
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

/** A choice chip: a name and a short detail, e.g. "React + Vite" and "DAB". */
interface Choice<T extends string> {
    value: T;
    icon: ReactElement;
    name: string;
    detail?: string;
    /** The tooltip; for a disabled choice, why it is disabled. */
    hint?: string;
    disabled?: boolean;
}

/** One row of the options panel: a label and a radio group of chips. */
function ChoiceRow<T extends string>({
    icon,
    label,
    value,
    choices,
    onChange,
    bare,
}: {
    icon?: ReactNode;
    label: string;
    value: T;
    choices: Choice<T>[];
    onChange: (value: T) => void;
    /** Only the chips: the caller shows the label. */
    bare?: boolean;
}) {
    const classes = useStyles();
    const labelId = useId();
    const refs = useRef<(HTMLButtonElement | null)[]>([]);
    const labelled = { "aria-label": bare ? label : undefined };
    // Arrow keys move to the next enabled choice and pick it, like radio buttons.
    const move = (from: number, step: 1 | -1) => {
        for (let i = 1; i <= choices.length; i++) {
            const next = (from + step * i + choices.length * 2) % choices.length;
            if (!choices[next].disabled) {
                onChange(choices[next].value);
                refs.current[next]?.focus();
                return;
            }
        }
    };
    const group = (
        <div
            role="radiogroup"
            aria-labelledby={bare ? undefined : labelId}
            {...labelled}
            className={classes.choices}>
            {choices.map((choice, index) => {
                const checked = choice.value === value;
                const chip = (
                    <button
                        ref={(el) => {
                            refs.current[index] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        aria-disabled={choice.disabled || undefined}
                        aria-label={[
                            choice.name,
                            choice.detail,
                            choice.disabled ? choice.hint : undefined,
                        ]
                            .filter(Boolean)
                            .join(", ")}
                        tabIndex={checked ? 0 : -1}
                        className={mergeClasses(
                            classes.choice,
                            checked && classes.choiceChecked,
                            choice.disabled && classes.choiceDisabled,
                        )}
                        onClick={() => !choice.disabled && onChange(choice.value)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                                e.preventDefault();
                                move(index, 1);
                            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                                e.preventDefault();
                                move(index, -1);
                            }
                        }}>
                        <span className={classes.choiceIcon}>{choice.icon}</span>
                        {choice.name}
                        {choice.detail && (
                            <span
                                className={mergeClasses(
                                    classes.choiceDetail,
                                    checked && classes.choiceDetailChecked,
                                )}>
                                {choice.detail}
                            </span>
                        )}
                    </button>
                );
                return choice.hint ? (
                    <Tooltip key={choice.value} content={choice.hint} relationship="description">
                        {chip}
                    </Tooltip>
                ) : (
                    <span key={choice.value}>{chip}</span>
                );
            })}
        </div>
    );
    if (bare) {
        return group;
    }
    return (
        <div className={classes.optionRow}>
            <span id={labelId} className={classes.optionLabel}>
                {icon}
                {label}
            </span>
            {group}
        </div>
    );
}

/** Keeps the picked agent if it is installed, else falls back to the first installed one. */
function pickAgent(current: SqlAppAgentId, agents: SqlAppAgentOption[]): SqlAppAgentId {
    if (agents.some((a) => a.id === current && a.available)) {
        return current;
    }
    return agents.find((a) => a.available)?.id ?? current;
}

/** The layouts, in the order the page shows them. */
const LAYOUTS: SqlAppLayoutId[] = ["auto", "workspace", "dashboard", "board", "calendar", "grid"];

/** Accent colors: blue, teal, purple, orange, gray. */
const ACCENTS = ["#2563eb", "#0d9488", "#7c3aed", "#ea580c", "#52525b"];

function layoutName(loc: Loc, layout: SqlAppLayoutId): { name: string; hint: string } {
    switch (layout) {
        case "workspace":
            return { name: loc.layoutWorkspace, hint: loc.layoutWorkspaceHint };
        case "dashboard":
            return { name: loc.layoutDashboard, hint: loc.layoutDashboardHint };
        case "board":
            return { name: loc.layoutBoard, hint: loc.layoutBoardHint };
        case "calendar":
            return { name: loc.layoutCalendar, hint: loc.layoutCalendarHint };
        case "grid":
            return { name: loc.layoutGrid, hint: loc.layoutGridHint };
        default:
            return { name: loc.layoutAuto, hint: loc.layoutAutoHint };
    }
}

/**
 * A small wireframe of each layout, drawn in the accent color. 96 × 56, decorative: the card's
 * name says what it is.
 */
function LayoutThumb({ layout, accent }: { layout: SqlAppLayoutId; accent: string }) {
    const line = "var(--vscode-descriptionForeground)";
    const faint = "color-mix(in srgb, var(--vscode-descriptionForeground) 35%, transparent)";
    const box = (x: number, y: number, w: number, h: number, fill: string, r = 1.5) => (
        <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />
    );
    let body: ReactNode;
    switch (layout) {
        case "workspace":
            body = (
                <>
                    {box(4, 4, 18, 48, faint)}
                    {box(7, 9, 12, 3, accent)}
                    {box(7, 15, 10, 2, line)}
                    {box(7, 20, 10, 2, line)}
                    {box(26, 4, 28, 48, faint)}
                    {[0, 1, 2, 3].map((i) =>
                        box(29, 8 + i * 11, 22, 7, i === 1 ? accent : line, 1.5),
                    )}
                    {box(58, 4, 34, 48, faint)}
                    {box(62, 9, 18, 4, line)}
                    {box(62, 17, 26, 2, faint)}
                    {box(62, 23, 26, 2, faint)}
                    {box(62, 29, 20, 2, faint)}
                </>
            );
            break;
        case "dashboard":
            body = (
                <>
                    {box(4, 4, 14, 48, faint)}
                    {[0, 1, 2].map((i) => box(22 + i * 24, 4, 21, 13, faint))}
                    {[0, 1, 2].map((i) => box(25 + i * 24, 7, 8, 3, accent))}
                    {box(22, 21, 44, 31, faint)}
                    {[8, 14, 10, 18, 12].map((h, i) => box(26 + i * 8, 48 - h, 5, h, accent, 1))}
                    {box(70, 21, 22, 31, faint)}
                    {[0, 1, 2].map((i) => box(73, 25 + i * 8, 16, 3, line))}
                </>
            );
            break;
        case "board":
            body = (
                <>
                    {box(4, 4, 88, 7, faint)}
                    {box(8, 6, 14, 3, accent)}
                    {[0, 1, 2].map((c) => (
                        <g key={c}>
                            {box(4 + c * 30, 15, 27, 37, faint)}
                            {[0, 1, 2]
                                .slice(0, 3 - c)
                                .map((i) =>
                                    box(
                                        7 + c * 30,
                                        19 + i * 11,
                                        21,
                                        8,
                                        i === 0 && c === 1 ? accent : line,
                                        1.5,
                                    ),
                                )}
                        </g>
                    ))}
                </>
            );
            break;
        case "calendar":
            body = (
                <>
                    {box(4, 4, 88, 7, faint)}
                    {box(8, 6, 14, 3, accent)}
                    {Array.from({ length: 21 }, (_, i) => {
                        const x = 4 + (i % 7) * 12.6;
                        const y = 15 + Math.floor(i / 7) * 12.6;
                        return box(x, y, 11, 11, [3, 9, 17].includes(i) ? accent : faint, 1);
                    })}
                </>
            );
            break;
        case "grid":
            body = (
                <>
                    {box(4, 4, 10, 48, faint)}
                    {box(18, 4, 74, 7, accent)}
                    {[0, 1, 2, 3, 4].map((r) => (
                        <g key={r}>
                            {box(18, 14 + r * 8, 74, 6, r % 2 ? faint : "transparent")}
                            {[0, 1, 2, 3].map((c) => box(20 + c * 18, 16 + r * 8, 12, 2, line, 1))}
                        </g>
                    ))}
                </>
            );
            break;
        default:
            body = (
                <>
                    <rect
                        x={4}
                        y={4}
                        width={88}
                        height={48}
                        rx={4}
                        fill="none"
                        stroke={faint}
                        strokeDasharray="3 3"
                    />
                    <path
                        d="M48 16l3.2 8.8L60 28l-8.8 3.2L48 40l-3.2-8.8L36 28l8.8-3.2z"
                        fill={accent}
                    />
                </>
            );
    }
    return (
        <svg width={96} height={56} viewBox="0 0 96 56" aria-hidden="true">
            {body}
        </svg>
    );
}

function LayoutPicker({
    value,
    accent,
    disabledHint,
    onChange,
}: {
    value: SqlAppLayoutId;
    accent: string;
    /** Set when layouts can't be picked for the stack. */
    disabledHint?: string;
    onChange: (layout: SqlAppLayoutId) => void;
}) {
    const classes = useStyles();
    const loc = locConstants.sqlAppsNewApp;
    return (
        <div role="radiogroup" aria-label={loc.layoutRow} className={classes.layouts}>
            {LAYOUTS.map((layout) => {
                const { name, hint } = layoutName(loc, layout);
                const checked = layout === value;
                return (
                    <Tooltip key={layout} content={disabledHint ?? hint} relationship="description">
                        <button
                            type="button"
                            role="radio"
                            aria-checked={checked}
                            aria-disabled={disabledHint ? true : undefined}
                            className={mergeClasses(
                                classes.layout,
                                checked && classes.layoutChecked,
                                disabledHint !== undefined && classes.choiceDisabled,
                            )}
                            onClick={() => !disabledHint && onChange(layout)}>
                            <LayoutThumb layout={layout} accent={accent} />
                            <span>{name}</span>
                        </button>
                    </Tooltip>
                );
            })}
        </div>
    );
}

function AccentPicker({ value, onChange }: { value: string; onChange: (accent: string) => void }) {
    const classes = useStyles();
    const loc = locConstants.sqlAppsNewApp;
    const names = [
        loc.accentBlue,
        loc.accentTeal,
        loc.accentPurple,
        loc.accentOrange,
        loc.accentGray,
    ];
    return (
        <div role="radiogroup" aria-label={loc.accentRow} className={classes.swatches}>
            {ACCENTS.map((color, i) => (
                <Tooltip key={color} content={names[i]} relationship="label">
                    <button
                        type="button"
                        role="radio"
                        aria-checked={color === value}
                        className={mergeClasses(
                            classes.swatch,
                            color === value && classes.swatchChecked,
                        )}
                        style={{ backgroundColor: color }}
                        onClick={() => onChange(color)}
                    />
                </Tooltip>
            ))}
        </div>
    );
}

/** A labelled row of the Advanced panel. */
function AdvancedRow({ label, children }: { label: string; children: ReactNode }) {
    const classes = useStyles();
    return (
        <div className={classes.optionRow}>
            <span className={classes.optionLabel}>{label}</span>
            <div className={classes.optionValue}>{children}</div>
        </div>
    );
}

export const SqlAppsNewAppPage = () => {
    const classes = useStyles();
    const loc = locConstants.sqlAppsNewApp;
    const { extensionRpc } = useVscodeWebview<SqlAppsNewAppWebviewState, SqlAppsNewAppReducers>();
    const agents = useVscodeSelector<
        SqlAppsNewAppWebviewState,
        SqlAppsNewAppReducers,
        SqlAppAgentOption[]
    >((s) => s.agents);
    const detectingAgents = useVscodeSelector<
        SqlAppsNewAppWebviewState,
        SqlAppsNewAppReducers,
        boolean
    >((s) => s.detectingAgents);

    const [prompt, setPrompt] = useState("");
    const [stack, setStack] = useState<SqlAppStackId>("react-vite");
    const [agent, setAgent] = useState<SqlAppAgentId>("copilot");
    // Kept while switching to Fabric and back; Rayfin apps always deploy to Fabric.
    const [azureHost, setAzureHost] = useState<SqlAppDeployTarget>("app-service-builder");
    const [layout, setLayout] = useState<SqlAppLayoutId>("auto");
    const [accent, setAccent] = useState(ACCENTS[0]);
    const [parentFolder, setParentFolder] = useState<string>();
    const [folder, setFolder] = useState<{ folder: string; label: string }>();
    const [advanced, setAdvanced] = useState(false);
    const [exampleId, setExampleId] = useState<string | undefined>();
    const promptRef = useRef<HTMLTextAreaElement>(null);
    const titleId = useId();
    const advancedId = useId();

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

    // The folder the app goes to follows the description (its name comes from it).
    useEffect(() => {
        let cancelled = false;
        const timer = setTimeout(() => {
            void extensionRpc
                .sendRequest(SqlAppsSuggestFolderRequest.type, { prompt, parentFolder })
                .then((next) => !cancelled && setFolder(next));
        }, 300);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [prompt, parentFolder, extensionRpc]);

    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | undefined>();
    const canSend = prompt.trim().length > 0 && !creating;
    const deployTarget: SqlAppDeployTarget = stack === "react-vite" ? azureHost : "fabric-rayfin";
    const send = async () => {
        if (!canSend) {
            return;
        }
        setCreating(true);
        setCreateError(undefined);
        try {
            // On success this tab becomes the app's page, which shows the build.
            const result = await extensionRpc.sendRequest(SqlAppsCreateAppRequest.type, {
                prompt: prompt.trim(),
                stack,
                agent,
                deployTarget,
                layout,
                accent,
                parentFolder,
            });
            setCreateError(result?.error);
        } catch (err) {
            setCreateError(err instanceof Error ? err.message : String(err));
        } finally {
            setCreating(false);
        }
    };
    const changeFolder = async () => {
        const picked = await extensionRpc.sendRequest(SqlAppsPickFolderRequest.type);
        if (picked) {
            setParentFolder(picked.parentFolder);
        }
    };

    const azure = stack === "react-vite";
    return (
        <div className={classes.root}>
            <main className={classes.column} aria-labelledby={titleId}>
                <SqlAppsLogo size={56} className={classes.logo} />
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
                                void send();
                            }
                        }}
                    />
                    <div className={classes.toolbar}>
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
                        <Button
                            appearance="primary"
                            className={classes.send}
                            icon={
                                creating ? <Spinner size="extra-tiny" /> : <ArrowRight16Regular />
                            }
                            iconPosition="after"
                            disabled={!canSend}
                            onClick={() => void send()}>
                            {creating ? loc.creating : loc.send}
                        </Button>
                    </div>
                </div>
                {createError && (
                    <div className={classes.createError} role="alert">
                        <Warning16Filled aria-hidden />
                        {createError}
                    </div>
                )}

                <div className={classes.tryRow}>
                    <span className={classes.rowLabel}>{loc.tryLabel}</span>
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

                <div className={classes.putRow}>
                    <span className={classes.rowLabel}>{loc.putItOn}</span>
                    <ChoiceRow<SqlAppStackId>
                        label={loc.putItOn}
                        value={stack}
                        bare
                        choices={[
                            {
                                value: "react-vite",
                                icon: <AzureIcon20 />,
                                name: loc.cloudAzure,
                                detail:
                                    azureHost === "container-apps"
                                        ? loc.deployToContainerApps
                                        : loc.deployToAppServiceBuilder,
                                hint: loc.cloudAzureHint,
                            },
                            {
                                value: "fabric-rayfin",
                                icon: <FabricIcon20 />,
                                name: loc.cloudFabric,
                                detail: loc.cloudFabricDetail,
                                hint: loc.cloudFabricHint,
                            },
                        ]}
                        onChange={setStack}
                    />
                    <Button
                        appearance="subtle"
                        className={classes.advancedToggle}
                        icon={advanced ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
                        aria-expanded={advanced}
                        aria-controls={advancedId}
                        onClick={() => setAdvanced((v) => !v)}>
                        {loc.advanced}
                    </Button>
                </div>

                {advanced && (
                    <section id={advancedId} className={classes.options} aria-label={loc.advanced}>
                        <AdvancedRow label={loc.buildRow}>
                            <ChoiceRow<SqlAppStackId>
                                label={loc.buildRow}
                                value={stack}
                                bare
                                choices={
                                    azure
                                        ? [
                                              {
                                                  value: "react-vite",
                                                  icon: <ReactIcon />,
                                                  name: loc.appReactName,
                                                  detail: loc.appReactDetail,
                                                  hint: loc.appReactHint,
                                              },
                                          ]
                                        : [
                                              {
                                                  value: "fabric-rayfin",
                                                  icon: <FabricIcon20 />,
                                                  name: loc.appRayfinName,
                                                  detail: loc.appRayfinDetail,
                                                  hint: loc.appRayfinHint,
                                              },
                                          ]
                                }
                                onChange={setStack}
                            />
                        </AdvancedRow>
                        <AdvancedRow label={loc.deployRow}>
                            <ChoiceRow<SqlAppDeployTarget>
                                label={loc.deployRow}
                                value={deployTarget}
                                bare
                                choices={
                                    azure
                                        ? [
                                              {
                                                  value: "app-service-builder",
                                                  icon: <AppServiceBuilderIcon />,
                                                  name: loc.deployToAppServiceBuilder,
                                                  detail: loc.deployRecommended,
                                              },
                                              {
                                                  value: "container-apps",
                                                  icon: <ContainerAppsIcon />,
                                                  name: loc.deployToContainerApps,
                                                  detail: loc.deployFreeAllowance,
                                              },
                                          ]
                                        : [
                                              {
                                                  value: "fabric-rayfin",
                                                  icon: <FabricIcon20 />,
                                                  name: loc.deployToFabric,
                                              },
                                          ]
                                }
                                onChange={setAzureHost}
                            />
                        </AdvancedRow>
                        <AdvancedRow label={loc.layoutRow}>
                            <LayoutPicker value={layout} accent={accent} onChange={setLayout} />
                        </AdvancedRow>
                        <AdvancedRow label={loc.accentRow}>
                            <AccentPicker value={accent} onChange={setAccent} />
                        </AdvancedRow>
                        <AdvancedRow label={loc.folderRow}>
                            <span className={classes.folder}>
                                <Folder16Regular aria-hidden />
                                <span className={classes.folderPath} title={folder?.folder}>
                                    {folder?.label ?? ""}
                                </span>
                                <Link onClick={() => void changeFolder()}>{loc.changeFolder}</Link>
                            </span>
                        </AdvancedRow>
                    </section>
                )}
            </main>
        </div>
    );
};
