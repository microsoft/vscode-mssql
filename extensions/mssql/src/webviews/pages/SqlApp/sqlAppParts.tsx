/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    ButtonProps,
    makeStyles,
    mergeClasses,
    MessageBar,
    MessageBarActions,
    MessageBarBody,
    Skeleton,
    SkeletonItem,
    Spinner,
    Tooltip,
} from "@fluentui/react-components";
import {
    Checkmark16Regular,
    CheckmarkCircle16Filled,
    Circle16Regular,
    Copy16Regular,
    Dismiss16Regular,
    ErrorCircle16Filled,
    Info16Filled,
    Info16Regular,
    Warning16Filled,
} from "@fluentui/react-icons";
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import type { Segment, Template } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { CopyKind, useSqlApp } from "./sqlAppStateProvider";

// ---------------------------------------------------------------------------------------------
// Theme tokens (spec 5.2). High contrast themes define contrastBorder, so every card, chip and
// input keeps a visible border there.

export const borderColor =
    "var(--vscode-contrastBorder, var(--vscode-widget-border, var(--vscode-editorWidget-border)))";
export const cardBorder = `1px solid ${borderColor}`;
export const chipBorderColor =
    "var(--vscode-contrastBorder, color-mix(in srgb, var(--vscode-foreground) 28%, transparent))";
export const colors = {
    pass: "var(--vscode-testing-iconPassed)",
    warning: "var(--vscode-editorWarning-foreground)",
    error: "var(--vscode-errorForeground)",
    info: "var(--vscode-editorInfo-foreground)",
    muted: "var(--vscode-descriptionForeground)",
};
export const monoFont = "var(--vscode-editor-font-family)";

export const useSharedStyles = makeStyles({
    card: {
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: cardBorder,
        borderRadius: "4px",
        padding: "12px",
        boxSizing: "border-box",
        minWidth: 0,
    },
    sectionHeading: {
        margin: 0,
        fontSize: "14px",
        lineHeight: "20px",
        fontWeight: 600,
        color: "var(--vscode-foreground)",
    },
    section: {
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        minWidth: 0,
    },
    muted: {
        color: colors.muted,
    },
    small: {
        fontSize: "12px",
        lineHeight: "16px",
    },
    row: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
        minWidth: 0,
    },
    code: {
        fontFamily: monoFont,
        fontSize: "12px",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        borderRadius: "3px",
        padding: "1px 4px",
    },
    linkButton: {
        background: "none",
        border: "none",
        padding: 0,
        margin: 0,
        font: "inherit",
        color: "var(--vscode-textLink-foreground)",
        cursor: "pointer",
        textAlign: "left",
        ":hover": {
            textDecoration: "underline",
            color: "var(--vscode-textLink-activeForeground, var(--vscode-textLink-foreground))",
        },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
            borderRadius: "2px",
        },
        ":disabled": {
            color: "var(--vscode-disabledForeground)",
            cursor: "default",
            textDecoration: "none",
        },
    },
    list: {
        margin: 0,
        paddingLeft: "20px",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
    },
    visuallyHidden: {
        position: "absolute",
        width: "1px",
        height: "1px",
        margin: "-1px",
        padding: 0,
        overflow: "hidden",
        clip: "rect(0 0 0 0)",
        whiteSpace: "nowrap",
        border: 0,
    },
});

const usePartStyles = makeStyles({
    chip: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        height: "20px",
        padding: "0 6px",
        borderRadius: "2px",
        border: `1px solid ${chipBorderColor}`,
        fontSize: "12px",
        lineHeight: "18px",
        whiteSpace: "nowrap",
        color: "var(--vscode-foreground)",
        boxSizing: "border-box",
    },
    badgeFilled: {
        display: "inline-flex",
        alignItems: "center",
        height: "18px",
        padding: "0 6px",
        borderRadius: "2px",
        fontSize: "11px",
        fontWeight: 600,
        backgroundColor: "var(--vscode-badge-background)",
        color: "var(--vscode-badge-foreground)",
        border: "1px solid var(--vscode-contrastBorder, transparent)",
        whiteSpace: "nowrap",
    },
    badgeOutline: {
        display: "inline-flex",
        alignItems: "center",
        height: "18px",
        padding: "0 6px",
        borderRadius: "2px",
        fontSize: "11px",
        fontWeight: 600,
        border: `1px solid ${chipBorderColor}`,
        color: "var(--vscode-foreground)",
        whiteSpace: "nowrap",
    },
    iconText: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        fontSize: "12px",
        lineHeight: "16px",
        whiteSpace: "nowrap",
    },
    dots: {
        display: "inline-flex",
        gap: "2px",
        alignItems: "center",
    },
    dot: {
        width: "6px",
        height: "6px",
        borderRadius: "50%",
        border: "1px solid var(--vscode-foreground)",
        boxSizing: "border-box",
    },
    dotFilled: {
        backgroundColor: "var(--vscode-foreground)",
    },
    promptText: {
        margin: 0,
        fontFamily: monoFont,
        fontSize: "12px",
        lineHeight: "18px",
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        color: "var(--vscode-foreground)",
    },
    value: {
        backgroundColor:
            "var(--vscode-editor-findMatchHighlightBackground, var(--vscode-textPreformat-background))",
        outline: "1px dotted var(--vscode-contrastActiveBorder, transparent)",
        borderRadius: "2px",
    },
    thumbFrame: {
        position: "relative",
        aspectRatio: "16 / 10",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        borderBottom: cardBorder,
    },
    thumbImage: {
        display: "block",
        width: "100%",
        height: "100%",
        objectFit: "cover",
    },
    thumbPlaceholder: {
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "40px",
        fontWeight: 600,
        color: colors.muted,
        backgroundColor: "var(--vscode-textCodeBlock-background)",
    },
    empty: {
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: "12px",
        padding: "32px 16px",
        border: `1px dashed ${borderColor}`,
        borderRadius: "4px",
    },
    emptyIcon: {
        fontSize: "28px",
        color: colors.muted,
        display: "flex",
    },
    skeletonCard: {
        border: cardBorder,
        borderRadius: "4px",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
    },
    skeletonBody: {
        padding: "12px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
    },
    infoBar: {
        borderRadius: "2px",
    },
});

/** Skeleton colors a few shades from the editor background, as in the dashboard. */
export const stencilColors = {
    "--colorNeutralStencil1": "var(--vscode-editorWidget-background)",
    "--colorNeutralStencil2": "var(--vscode-list-hoverBackground)",
    "--colorNeutralStencil1Alpha": "var(--vscode-editorWidget-background)",
    "--colorNeutralStencil2Alpha": "var(--vscode-list-hoverBackground)",
} as CSSProperties;

// ---------------------------------------------------------------------------------------------

export const FeatureChip: React.FC<{ children: ReactNode; title?: string }> = ({
    children,
    title,
}) => {
    const classes = usePartStyles();
    return (
        <span className={classes.chip} title={title}>
            {children}
        </span>
    );
};

export type BadgeKind = "starter" | "preview" | "ai" | "azure";

/** C11 badges: Starter code filled, Preview outlined, requirement badges with an info icon. */
export const TemplateBadge: React.FC<{ kind: BadgeKind; label: string }> = ({ kind, label }) => {
    const classes = usePartStyles();
    if (kind === "starter") {
        return <span className={classes.badgeFilled}>{label}</span>;
    }
    if (kind === "preview") {
        return <span className={classes.badgeOutline}>{label}</span>;
    }
    return (
        <span className={classes.iconText}>
            <Info16Regular style={{ color: colors.info }} aria-hidden />
            {label}
        </span>
    );
};

export const PreviewBadge: React.FC = () => {
    const classes = usePartStyles();
    return <span className={classes.badgeOutline}>{locConstants.sqlApp.preview}</span>;
};

/** "Verified Nov 2026 ...": only the icon takes the success color. */
export const VerifiedText: React.FC<{ text: string; className?: string }> = ({
    text,
    className,
}) => {
    const classes = usePartStyles();
    return (
        <span
            className={mergeClasses(classes.iconText, className)}
            style={{ whiteSpace: "normal" }}>
            <Checkmark16Regular style={{ color: colors.pass, flexShrink: 0 }} aria-hidden />
            {text}
        </span>
    );
};

/** Level as text with a one-to-three dot meter. */
export const LevelMeter: React.FC<{ label: string; dots: number }> = ({ label, dots }) => {
    const classes = usePartStyles();
    return (
        <span className={classes.iconText}>
            <span className={classes.dots} aria-hidden>
                {[1, 2, 3].map((n) => (
                    <span
                        key={n}
                        className={mergeClasses(classes.dot, n <= dots && classes.dotFilled)}
                    />
                ))}
            </span>
            {label}
        </span>
    );
};

/** Prompt text with values that came from options or inputs highlighted. */
export const PromptText: React.FC<{
    segments: Segment[];
    className?: string;
    id?: string;
    style?: CSSProperties;
}> = ({ segments, className, id, style }) => {
    const classes = usePartStyles();
    return (
        <pre className={mergeClasses(classes.promptText, className)} id={id} style={style}>
            {segments.map((s, i) =>
                s.value ? (
                    <mark key={i} className={classes.value} style={{ color: "inherit" }}>
                        {s.text}
                    </mark>
                ) : (
                    <span key={i}>{s.text}</span>
                ),
            )}
        </pre>
    );
};

/** Icon button that copies, shows a check for two seconds, and announces through the host. */
export const CopyIconButton: React.FC<{
    getText: () => string | undefined | Promise<string | undefined>;
    kind: CopyKind;
    id?: string;
    label: string;
    tooltip?: string;
    confirmation?: string;
    size?: ButtonProps["size"];
    appearance?: ButtonProps["appearance"];
    disabled?: boolean;
}> = ({
    getText,
    kind,
    id,
    label,
    tooltip,
    confirmation,
    size = "small",
    appearance,
    disabled,
}) => {
    const { copy } = useSqlApp();
    const copied = useCopiedFlag();
    return (
        <Tooltip content={tooltip ?? label} relationship="description" withArrow>
            <Button
                size={size}
                appearance={appearance ?? "subtle"}
                aria-label={label}
                disabled={disabled}
                icon={
                    copied.value ? (
                        <Checkmark16Regular style={{ color: colors.pass }} />
                    ) : (
                        <Copy16Regular />
                    )
                }
                onClick={async () => {
                    const text = await getText();
                    if (text && (await copy(text, kind, id, confirmation))) {
                        copied.flag();
                    }
                }}
            />
        </Tooltip>
    );
};

/** A text button that copies and reads "Copied" for two seconds. */
export const CopyTextButton: React.FC<{
    getText: () => string | undefined | Promise<string | undefined>;
    kind: CopyKind;
    id?: string;
    label?: string;
    ariaLabel?: string;
    confirmation?: string;
    appearance?: ButtonProps["appearance"];
    size?: ButtonProps["size"];
    disabled?: boolean;
    className?: string;
    onCopied?: () => void;
}> = ({
    getText,
    kind,
    id,
    label,
    ariaLabel,
    confirmation,
    appearance = "secondary",
    size = "small",
    disabled,
    className,
    onCopied,
}) => {
    const { copy } = useSqlApp();
    const copied = useCopiedFlag();
    const loc = locConstants.sqlApp;
    return (
        <Button
            size={size}
            appearance={appearance}
            disabled={disabled}
            className={className}
            aria-label={copied.value ? undefined : ariaLabel}
            icon={copied.value ? <Checkmark16Regular /> : <Copy16Regular />}
            onClick={async () => {
                const text = await getText();
                if (text && (await copy(text, kind, id, confirmation))) {
                    copied.flag();
                    onCopied?.();
                }
            }}>
            {copied.value ? loc.copied : (label ?? loc.copy)}
        </Button>
    );
};

export function useCopiedFlag(): { value: boolean; flag: () => void } {
    const [value, setValue] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    return {
        value,
        flag: () => {
            setValue(true);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setValue(false), 2000);
        },
    };
}

export type StatusKind = "checking" | "pass" | "info" | "warning" | "error" | "notRun";

/** Status icon with an accessible name; never color alone. */
export const StatusIcon: React.FC<{ status: StatusKind; label?: string }> = ({ status, label }) => {
    const loc = locConstants.sqlApp;
    const names: Record<StatusKind, string> = {
        checking: loc.statusChecking,
        pass: loc.statusPass,
        info: loc.statusInfo,
        warning: loc.statusWarning,
        error: loc.statusError,
        notRun: loc.checkNotRun,
    };
    const name = label ?? names[status];
    const style: CSSProperties = { flexShrink: 0, display: "inline-flex", width: 16, height: 16 };
    switch (status) {
        case "checking":
            return (
                <span style={style} role="img" aria-label={name}>
                    <Spinner size="extra-tiny" />
                </span>
            );
        case "pass":
            return (
                <CheckmarkCircle16Filled
                    role="img"
                    aria-label={name}
                    style={{ ...style, color: colors.pass }}
                />
            );
        case "info":
            return (
                <Info16Filled
                    role="img"
                    aria-label={name}
                    style={{ ...style, color: colors.info }}
                />
            );
        case "warning":
            return (
                <Warning16Filled
                    role="img"
                    aria-label={name}
                    style={{ ...style, color: colors.warning }}
                />
            );
        case "error":
            return (
                <ErrorCircle16Filled
                    role="img"
                    aria-label={name}
                    style={{ ...style, color: colors.error }}
                />
            );
        default:
            return (
                <Circle16Regular
                    role="img"
                    aria-label={name}
                    style={{ ...style, color: colors.muted }}
                />
            );
    }
};

/** A 16:10 thumbnail. When it fails to load, a neutral placeholder shows the initial. */
export const Thumbnail: React.FC<{
    item: Template;
    baseUri: string;
    className?: string;
    children?: ReactNode;
}> = ({ item, baseUri, className, children }) => {
    const classes = usePartStyles();
    const [failed, setFailed] = useState(!baseUri);
    return (
        <div className={mergeClasses(classes.thumbFrame, className)}>
            {failed ? (
                <div
                    className={classes.thumbPlaceholder}
                    role="img"
                    aria-label={item.thumbnail.alt}>
                    {item.title.charAt(0)}
                </div>
            ) : (
                <img
                    className={classes.thumbImage}
                    src={`${baseUri}/${item.id}.svg`}
                    alt={item.thumbnail.alt}
                    loading="lazy"
                    onError={() => setFailed(true)}
                />
            )}
            {children}
        </div>
    );
};

/** C24 info bar: full width, inline, optional action and dismiss. */
export const InfoBar: React.FC<{
    intent: "info" | "warning" | "error" | "success";
    children: ReactNode;
    actions?: ReactNode;
    onDismiss?: () => void;
    className?: string;
}> = ({ intent, children, actions, onDismiss, className }) => {
    const classes = usePartStyles();
    const loc = locConstants.sqlApp;
    return (
        <MessageBar
            intent={intent}
            className={mergeClasses(classes.infoBar, className)}
            layout="multiline">
            <MessageBarBody>{children}</MessageBarBody>
            {(actions || onDismiss) && (
                <MessageBarActions
                    containerAction={
                        onDismiss ? (
                            <Button
                                appearance="transparent"
                                size="small"
                                aria-label={loc.dismiss}
                                icon={<Dismiss16Regular />}
                                onClick={onDismiss}
                            />
                        ) : undefined
                    }>
                    {actions}
                </MessageBarActions>
            )}
        </MessageBar>
    );
};

/** C26 empty state: an icon, one sentence, one or two actions. */
export const EmptyState: React.FC<{ icon: ReactNode; text: string; actions?: ReactNode }> = ({
    icon,
    text,
    actions,
}) => {
    const classes = usePartStyles();
    return (
        <div className={classes.empty}>
            <span className={classes.emptyIcon} aria-hidden>
                {icon}
            </span>
            <div>{text}</div>
            {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>}
        </div>
    );
};

/** C27 skeleton in the tile's shape: thumbnail block, two text lines, a bar. */
export const TileSkeleton: React.FC = () => {
    const classes = usePartStyles();
    return (
        <Skeleton
            className={classes.skeletonCard}
            aria-label={locConstants.common.loading}
            animation="pulse"
            style={stencilColors}>
            <SkeletonItem
                shape="rectangle"
                style={{ aspectRatio: "16 / 10", height: "auto", borderRadius: 0 }}
            />
            <div className={classes.skeletonBody}>
                <SkeletonItem size={16} style={{ width: "70%" }} />
                <SkeletonItem size={12} style={{ width: "90%" }} />
                <SkeletonItem size={12} style={{ width: "50%" }} />
                <SkeletonItem size={48} style={{ width: "100%" }} />
            </div>
        </Skeleton>
    );
};
