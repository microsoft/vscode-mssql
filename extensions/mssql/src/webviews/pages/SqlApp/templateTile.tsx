/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    makeStyles,
    shorthands,
    Menu,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
} from "@fluentui/react-components";
import {
    Code16Regular,
    Copy16Regular,
    Info16Regular,
    MoreHorizontal16Regular,
    Open16Regular,
    TextDescription16Regular,
} from "@fluentui/react-icons";
import React, { useId } from "react";
import core, { Template } from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { useRouter } from "./sqlAppRoot";
import {
    borderColor,
    colors,
    CopyIconButton,
    FeatureChip,
    LevelMeter,
    monoFont,
    PreviewBadge,
    TemplateBadge,
    Thumbnail,
    VerifiedText,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";
import { copyableFullPrompt, copyablePrompt } from "./sqlAppUtils";

const useStyles = makeStyles({
    tile: {
        position: "relative",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "4px",
        overflow: "hidden",
        cursor: "pointer",
        transitionProperty: "background-color, border-color",
        transitionDuration: "100ms",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
            ...shorthands.borderColor(
                "var(--vscode-contrastActiveBorder, var(--vscode-focusBorder))",
            ),
        },
        "@media (prefers-reduced-motion: reduce)": {
            transitionDuration: "0ms",
        },
    },
    corner: {
        position: "absolute",
        left: "8px",
        bottom: "8px",
    },
    body: {
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "10px 12px 12px",
        flex: "1 1 auto",
        minWidth: 0,
    },
    menu: {
        position: "absolute",
        top: "8px",
        right: "8px",
        zIndex: 1,
    },
    titleRow: {
        paddingRight: "28px",
        display: "flex",
        alignItems: "flex-start",
        gap: "4px",
        minWidth: 0,
    },
    title: {
        margin: 0,
        flex: "1 1 auto",
        minWidth: 0,
        fontSize: "14px",
        lineHeight: "20px",
        fontWeight: 600,
    },
    // The title is the tile's link. Its ::after covers the tile, so the whole tile opens the
    // detail page and the focus ring surrounds the whole tile.
    titleLink: {
        background: "none",
        border: "none",
        padding: 0,
        margin: 0,
        font: "inherit",
        color: "var(--vscode-foreground)",
        textAlign: "left",
        cursor: "pointer",
        outline: "none",
        "::after": {
            content: '""',
            position: "absolute",
            inset: 0,
            borderRadius: "4px",
        },
        ":focus-visible::after": {
            outline: "2px solid var(--vscode-focusBorder)",
            outlineOffset: "-2px",
        },
    },
    // Controls sit above the stretched link.
    above: {
        position: "relative",
        zIndex: 1,
    },
    tagline: {
        margin: 0,
        color: "var(--vscode-foreground)",
        display: "-webkit-box",
        WebkitLineClamp: 2,
        WebkitBoxOrient: "vertical",
        overflow: "hidden",
    },
    stack: {
        fontSize: "12px",
        lineHeight: "16px",
        color: colors.muted,
    },
    meta: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px",
        minWidth: 0,
    },
    promptBar: {
        display: "flex",
        alignItems: "stretch",
        marginTop: "auto",
        minHeight: "48px",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        overflow: "hidden",
    },
    promptText: {
        flex: "1 1 auto",
        minWidth: 0,
        background: "none",
        border: "none",
        margin: 0,
        padding: "6px 8px",
        textAlign: "left",
        cursor: "pointer",
        fontFamily: monoFont,
        fontSize: "12px",
        lineHeight: "17px",
        color: "var(--vscode-foreground)",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "-1px",
        },
    },
    promptClamp: {
        display: "-webkit-box",
        WebkitLineClamp: 2,
        WebkitBoxOrient: "vertical",
        overflow: "hidden",
    },
    promptActions: {
        display: "flex",
        alignItems: "center",
        gap: "2px",
        padding: "0 6px",
        flexShrink: 0,
    },
    proof: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        fontSize: "12px",
        lineHeight: "16px",
        color: colors.muted,
        minHeight: "20px",
    },
    proofText: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        minWidth: 0,
    },
    details: {
        background: "none",
        border: "none",
        padding: 0,
        font: "inherit",
        color: "var(--vscode-textLink-foreground)",
        cursor: "pointer",
        ":hover": { textDecoration: "underline" },
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
        },
    },
});

/** True when the template cannot run on the local container on this machine. */
export function cannotRunLocally(item: Template, hostArch: string | undefined): boolean {
    if (item.requires.azure) {
        return true;
    }
    return item.requires.x64Only && !!hostArch && hostArch !== "x64";
}

/** C1 template tile, VS Code variant: Build in the prompt bar, a copy icon beside it. */
export const TemplateTile: React.FC<{ item: Template; headingLevel?: 2 | 3 }> = ({
    item,
    headingLevel = 3,
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const baseUri = useSqlAppSelector((s) => s.thumbnailBaseUri);
    const hostArch = useSqlAppSelector((s) => s.hostArch);
    const { navigate } = useRouter();
    const { action, rememberOpener } = useSqlApp();

    const open = (anchor?: "prompt") => navigate({ page: "detail", templateId: item.id, anchor });
    const build = () => {
        rememberOpener();
        action("openBuild", { target: { kind: "template", templateId: item.id } });
    };

    const features = item.sqlFeatures.map((f) => core.labelOf(catalog, "sqlFeatures", f));
    const shown = features.slice(0, 2);
    const hidden = features.length - shown.length;
    const level = core.labelOf(catalog, "levels", item.level);
    const proof = core.proofLine(item);
    const badges = core.badges(item);
    const starter = badges.find((b) => b.id === "starter");
    const needs = badges.filter((b) => b.id === "ai" || b.id === "azure");
    const titleId = useId();
    const Heading = headingLevel === 2 ? "h2" : "h3";
    const local = !cannotRunLocally(item, hostArch);

    return (
        <article className={classes.tile} aria-labelledby={titleId}>
            <Thumbnail item={item} baseUri={baseUri}>
                {starter && (
                    <span className={classes.corner}>
                        <TemplateBadge kind="starter" label={starter.label} />
                    </span>
                )}
            </Thumbnail>
            <div className={classes.body}>
                <div className={classes.titleRow}>
                    <Heading className={classes.title}>
                        <button
                            type="button"
                            id={titleId}
                            data-tile={item.id}
                            className={classes.titleLink}
                            onClick={() => open()}>
                            {item.title}
                        </button>
                    </Heading>
                </div>
                <p className={classes.tagline}>{item.tagline}</p>
                <div className={classes.stack}>{item.stack.label}</div>
                <div className={classes.meta}>
                    {shown.map((f) => (
                        <FeatureChip key={f}>{f}</FeatureChip>
                    ))}
                    {hidden > 0 && (
                        <FeatureChip title={features.slice(2).join(", ")}>
                            <span aria-hidden>{loc.moreFeatures(hidden)}</span>
                            <span style={{ position: "absolute", left: -10000 }}>
                                {loc.moreFeaturesLabel(hidden)}
                            </span>
                        </FeatureChip>
                    )}
                    <LevelMeter label={level} dots={core.levelDots(catalog, item.level)} />
                    {needs.map((b) => (
                        <TemplateBadge key={b.id} kind={b.id} label={b.label} />
                    ))}
                </div>
                <div className={`${classes.promptBar} ${classes.above}`}>
                    <button
                        type="button"
                        className={classes.promptText}
                        title={item.promptBar}
                        aria-label={loc.openPromptFor(item.title)}
                        onClick={() => open("prompt")}>
                        <span className={classes.promptClamp}>{item.promptBar}</span>
                    </button>
                    <div className={classes.promptActions}>
                        <Button
                            appearance="primary"
                            size="small"
                            aria-label={loc.buildTemplate(item.title)}
                            onClick={build}>
                            {loc.build}
                        </Button>
                        <CopyIconButton
                            kind="short"
                            id={item.id}
                            label={loc.copyPromptFor(item.title)}
                            tooltip={loc.copyPrompt}
                            getText={() => copyablePrompt(catalog, item)}
                        />
                    </div>
                </div>
                <div className={classes.proof}>
                    <span className={classes.proofText}>
                        {!local ? (
                            <>
                                <Info16Regular style={{ color: colors.info }} aria-hidden />
                                {loc.cannotRunLocally}
                            </>
                        ) : proof ? (
                            <VerifiedText text={proof} />
                        ) : (
                            <PreviewBadge />
                        )}
                    </span>
                    <button
                        type="button"
                        className={`${classes.details} ${classes.above}`}
                        tabIndex={-1}
                        aria-hidden
                        onClick={() => open()}>
                        {loc.details}
                    </button>
                </div>
                {/* After the prompt bar in tab order, shown at the top right of the text area. */}
                <div className={classes.menu}>
                    <TileMenu item={item} />
                </div>
            </div>
        </article>
    );
};

/** The tile's three-dot menu. Always visible, never hover-only. */
export const TileMenu: React.FC<{ item: Template }> = ({ item }) => {
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { copy, getBrief, openExternal } = useSqlApp();
    const { navigate } = useRouter();
    return (
        <Menu positioning="below-end">
            <MenuTrigger disableButtonEnhancement>
                <Button
                    appearance="subtle"
                    size="small"
                    icon={<MoreHorizontal16Regular />}
                    aria-label={loc.moreActionsFor(item.title)}
                    title={loc.moreActions}
                />
            </MenuTrigger>
            <MenuPopover>
                <MenuList>
                    <MenuItem
                        icon={<Copy16Regular />}
                        onClick={async () => {
                            const text = await copyableFullPrompt(catalog, item, getBrief);
                            await copy(text ?? copyablePrompt(catalog, item), "full", item.id);
                        }}>
                        {loc.copyFullPrompt}
                    </MenuItem>
                    {item.starter && (
                        <MenuItem
                            icon={<Code16Regular />}
                            disabled={!core.hasStarter(item)}
                            secondaryContent={core.hasStarter(item) ? undefined : loc.comingSoon}>
                            {loc.getTheCode}
                        </MenuItem>
                    )}
                    <MenuItem
                        icon={<Open16Regular />}
                        onClick={() => openExternal(core.templatePageUrl(catalog, item))}>
                        {loc.openOnHub}
                    </MenuItem>
                    <MenuItem
                        icon={<TextDescription16Regular />}
                        onClick={() => navigate({ page: "detail", templateId: item.id })}>
                        {loc.viewDetails}
                    </MenuItem>
                </MenuList>
            </MenuPopover>
        </Menu>
    );
};
