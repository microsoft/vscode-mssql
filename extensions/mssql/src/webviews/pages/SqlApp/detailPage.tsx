/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    makeStyles,
    mergeClasses,
    Menu,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
    Spinner,
} from "@fluentui/react-components";
import {
    ArrowLeft16Regular,
    ChevronDown16Regular,
    ChevronRight16Regular,
    Code16Regular,
    Open16Regular,
    QuestionCircle24Regular,
} from "@fluentui/react-icons";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import core, {
    SqlFeatureDetail,
    Template,
    TemplateOptions,
} from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { SegmentedControl } from "../../common/segmentedControl";
import { GithubCopilot16Regular } from "../../common/icons/fluentIcons";
import { DataModelDiagram } from "./dataModelDiagram";
import { PromptCard } from "./promptCard";
import { useRouter } from "./sqlAppRoot";
import {
    borderColor,
    colors,
    CopyIconButton,
    CopyTextButton,
    EmptyState,
    FeatureChip,
    InfoBar,
    LevelMeter,
    monoFont,
    PreviewBadge,
    PromptText,
    StatusIcon,
    TemplateBadge,
    Thumbnail,
    useSharedStyles,
    VerifiedText,
} from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";
import { TemplateTile } from "./templateTile";
import { copyablePrompt, roundedWords } from "./sqlAppUtils";

const useStyles = makeStyles({
    page: {
        maxWidth: "1240px",
        margin: "0 auto",
        padding: "12px 24px 32px",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
    },
    pageNarrow: {
        padding: "12px 16px 24px",
    },
    back: {
        alignSelf: "flex-start",
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
    },
    layout: {
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) 300px",
        gap: "24px",
        alignItems: "start",
    },
    single: {
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        minWidth: 0,
    },
    main: {
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        minWidth: 0,
    },
    header: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
    },
    h1: {
        margin: 0,
        fontSize: "20px",
        lineHeight: "28px",
        fontWeight: 600,
        outline: "none",
    },
    tagline: {
        margin: 0,
        fontSize: "14px",
        lineHeight: "20px",
    },
    stackLine: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "4px 12px",
        color: colors.muted,
        fontSize: "12px",
    },
    media: {
        border: `1px solid ${borderColor}`,
        borderRadius: "4px",
        overflow: "hidden",
        maxWidth: "600px",
    },
    screens: {
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "6px",
        padding: "8px 10px",
        fontSize: "12px",
        color: colors.muted,
    },
    features: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "12px",
        alignItems: "start",
    },
    featureCard: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
    },
    featureTitle: {
        margin: 0,
        fontSize: "13px",
        fontWeight: 600,
    },
    disclosure: {
        display: "inline-flex",
        alignItems: "center",
        gap: "2px",
        alignSelf: "flex-start",
    },
    snippet: {
        position: "relative",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
        padding: "8px 36px 8px 10px",
    },
    snippetCopy: {
        position: "absolute",
        top: "4px",
        right: "4px",
    },
    code: {
        margin: 0,
        fontFamily: monoFont,
        fontSize: "12px",
        lineHeight: "18px",
        whiteSpace: "pre-wrap",
    },
    checks: {
        listStyle: "none",
        margin: 0,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        gap: "6px",
    },
    checkItem: {
        display: "flex",
        gap: "8px",
        alignItems: "flex-start",
    },
    promptHead: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
    },
    promptBody: {
        position: "relative",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
        padding: "10px 12px",
    },
    promptFull: {
        maxHeight: "320px",
        overflowY: "auto",
    },
    promptFoot: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "8px",
        fontSize: "12px",
        color: colors.muted,
    },
    cardGrid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "12px",
        alignItems: "start",
    },
    tiles: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
        gap: "16px",
    },
    summary: {
        position: "sticky",
        top: "12px",
        display: "flex",
        flexDirection: "column",
        gap: "12px",
    },
    summaryInline: {
        position: "static",
    },
    summaryActions: {
        display: "flex",
        gap: "6px",
        flexWrap: "wrap",
        alignItems: "center",
    },
    summaryLabel: {
        margin: 0,
        fontSize: "12px",
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.04em",
        color: colors.muted,
    },
    summaryLines: {
        display: "flex",
        flexDirection: "column",
        gap: "2px",
        fontSize: "12px",
        color: colors.muted,
    },
    bottomBar: {
        position: "sticky",
        bottom: 0,
        zIndex: 2,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        padding: "8px 16px",
        backgroundColor: "var(--vscode-editor-background)",
        borderTop: `1px solid ${borderColor}`,
    },
    bottomTitle: {
        fontWeight: 600,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
});

export const DetailPage: React.FC<{ templateId: string; anchor?: "prompt" }> = ({
    templateId,
    anchor,
}) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const baseUri = useSqlAppSelector((s) => s.thumbnailBaseUri);
    const deepLink = useSqlAppSelector((s) => s.deepLink);
    const { layout, action, openExternal, rememberOpener, runTool } = useSqlApp();
    const workspaceAvailable = useSqlAppSelector((s) => s.workspaceAvailable);
    const { navigate } = useRouter();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const heading = useRef<HTMLHeadingElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const promptRef = useRef<HTMLElement>(null);
    const item = core.getItem(catalog, templateId);
    const wide = layout === "wide";

    const linkOptions =
        deepLink?.kind === "template" && deepLink.templateId === templateId
            ? deepLink.options
            : undefined;
    const options = useMemo(
        () => (item ? core.normalizeOptions(catalog, item, linkOptions) : undefined),
        [catalog, item, linkOptions],
    );

    useLayoutEffect(() => {
        if (anchor === "prompt" && promptRef.current) {
            promptRef.current.scrollIntoView({ block: "start" });
            promptRef.current.focus({ preventScroll: true });
        } else {
            heading.current?.focus({ preventScroll: true });
        }
    }, [templateId, anchor]);

    const back = (
        <Button
            appearance="transparent"
            size="small"
            className={classes.back}
            icon={<ArrowLeft16Regular />}
            onClick={() => navigate({ page: "gallery" })}>
            {loc.allTemplates}
        </Button>
    );

    if (!item || !options) {
        return (
            <main className={mergeClasses(classes.page, !wide && classes.pageNarrow)}>
                {back}
                <EmptyState
                    icon={<QuestionCircle24Regular />}
                    text={loc.newerTemplate}
                    actions={
                        <Button
                            size="small"
                            appearance="primary"
                            onClick={() => openExternal("vscode:extension/ms-mssql.mssql")}>
                            {loc.update}
                        </Button>
                    }
                />
            </main>
        );
    }

    const build = () => {
        rememberOpener();
        action("openBuild", {
            target: { kind: "template", templateId: item.id },
            options: linkOptions,
        });
    };

    const badges = core.badges(item);
    const detail = item.detail;
    const makeItYours = core.packForStage(catalog, item, "make-it-yours");
    const secureShip = [
        ...core.packForStage(catalog, item, "secure"),
        ...core.packForStage(catalog, item, "ship"),
    ];
    const related = item.related
        .map((id) => core.getItem(catalog, id))
        .filter((t): t is Template => !!t);

    const summary = <SummaryCard item={item} options={options} onBuild={build} sticky={wide} />;

    return (
        <>
            <main className={mergeClasses(classes.page, !wide && classes.pageNarrow)}>
                {linkOptions && (
                    <InfoBar intent="info" onDismiss={() => action("dismissDeepLink", {})}>
                        {loc.deepLinkInfo}
                    </InfoBar>
                )}
                {back}
                <div className={wide ? classes.layout : classes.single}>
                    <div className={classes.main}>
                        <header className={classes.header}>
                            <h1 ref={heading} tabIndex={-1} className={classes.h1}>
                                {item.title}
                            </h1>
                            <p className={classes.tagline}>{item.tagline}</p>
                            <div className={classes.stackLine}>
                                <span>{item.stack.label}</span>
                                <LevelMeter
                                    label={core.labelOf(catalog, "levels", item.level)}
                                    dots={core.levelDots(catalog, item.level)}
                                />
                            </div>
                            <div className={shared.row}>
                                {item.sqlFeatures.map((f) => (
                                    <FeatureChip key={f}>
                                        {core.labelOf(catalog, "sqlFeatures", f)}
                                    </FeatureChip>
                                ))}
                                {badges.map((b) => (
                                    <TemplateBadge key={b.id} kind={b.id} label={b.label} />
                                ))}
                                {item.verified && (
                                    <VerifiedText
                                        text={core.proofLine(item)?.split(" · ")[0] ?? ""}
                                    />
                                )}
                            </div>
                        </header>

                        {workspaceAvailable && item.id === "task-board" && (
                            <div className={shared.row}>
                                <Button onClick={() => runTool("openWorkspace", item.id)}>
                                    {loc.boardInBrowser}
                                </Button>
                                <span className={shared.muted}>{loc.boardSample}</span>
                            </div>
                        )}

                        {!wide && summary}

                        <div className={classes.media}>
                            <Thumbnail item={item} baseUri={baseUri} />
                            <div className={classes.screens}>
                                <span>{loc.screens}</span>
                                {item.screens.map((s) => (
                                    <FeatureChip key={s}>{s}</FeatureChip>
                                ))}
                            </div>
                        </div>

                        {detail && detail.whatYouGet.length > 0 && (
                            <Section title={loc.whatYouGet} id="what-you-get">
                                <ul className={shared.list}>
                                    {detail.whatYouGet.map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                            </Section>
                        )}

                        {detail && detail.sql.length > 0 && (
                            <Section title={loc.howItUsesSql} id="sql">
                                <div className={classes.features}>
                                    {detail.sql.map((f) => (
                                        <SqlFeatureCard key={f.feature} feature={f} />
                                    ))}
                                </div>
                            </Section>
                        )}

                        {detail && detail.dataModel.entities.length > 0 && (
                            <Section title={loc.dataModel} id="data-model">
                                <DataModelDiagram model={detail.dataModel} />
                            </Section>
                        )}

                        {detail && detail.checks.length > 0 && (
                            <Section title={loc.checkItWorks} id="checks">
                                <ol className={classes.checks}>
                                    {detail.checks.map((c) => (
                                        <li key={c} className={classes.checkItem}>
                                            <StatusIcon status="notRun" />
                                            <span>{c}</span>
                                        </li>
                                    ))}
                                </ol>
                            </Section>
                        )}

                        <PromptBlock item={item} options={options} sectionRef={promptRef} />

                        {makeItYours.length > 0 && (
                            <Section title={loc.makeItYours} id="make-it-yours">
                                <div className={classes.cardGrid}>
                                    {makeItYours.map((p) => (
                                        <PromptCard
                                            key={p.id}
                                            prompt={p}
                                            mode="library"
                                            host="web"
                                        />
                                    ))}
                                </div>
                            </Section>
                        )}

                        {secureShip.length > 0 && (
                            <Section title={loc.secureAndShip} id="secure-and-ship">
                                <div className={classes.cardGrid}>
                                    {secureShip.map((p) => (
                                        <PromptCard
                                            key={p.id}
                                            prompt={p}
                                            mode="library"
                                            host="web"
                                        />
                                    ))}
                                </div>
                            </Section>
                        )}

                        {related.length > 0 && (
                            <Section title={loc.relatedTemplates} id="related">
                                <div className={classes.tiles}>
                                    {related.map((t) => (
                                        <TemplateTile key={t.id} item={t} />
                                    ))}
                                </div>
                            </Section>
                        )}
                    </div>
                    {wide && (
                        <aside aria-label={item.title} style={{ alignSelf: "stretch" }}>
                            {summary}
                        </aside>
                    )}
                </div>
            </main>
            {!wide && (
                <div className={classes.bottomBar}>
                    <span className={classes.bottomTitle}>{item.title}</span>
                    <Button
                        appearance="primary"
                        size="small"
                        icon={<GithubCopilot16Regular />}
                        onClick={build}>
                        {loc.buildWithCopilot}
                    </Button>
                </div>
            )}
        </>
    );
};

const Section: React.FC<{
    title: string;
    id: string;
    children: React.ReactNode;
    sectionRef?: React.Ref<HTMLElement>;
    headExtra?: React.ReactNode;
}> = ({ title, id, children, sectionRef, headExtra }) => {
    const shared = useSharedStyles();
    return (
        <section
            className={shared.section}
            aria-labelledby={`section-${id}`}
            ref={sectionRef}
            tabIndex={sectionRef ? -1 : undefined}
            style={{ outline: "none", scrollMarginTop: 12 }}>
            {headExtra ?? (
                <h2 id={`section-${id}`} className={shared.sectionHeading}>
                    {title}
                </h2>
            )}
            {children}
        </section>
    );
};

/** C28 SQL feature card: name, one sentence, and Show SQL with a copy icon. */
const SqlFeatureCard: React.FC<{ feature: SqlFeatureDetail }> = ({ feature }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const [open, setOpen] = useState(false);
    const id = `sql-${feature.feature}`;
    return (
        <div className={mergeClasses(shared.card, classes.featureCard)}>
            <h3 className={classes.featureTitle}>{feature.title}</h3>
            <span>{feature.text}</span>
            <button
                type="button"
                className={mergeClasses(shared.linkButton, classes.disclosure)}
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={() => setOpen(!open)}>
                {open ? (
                    <ChevronDown16Regular aria-hidden />
                ) : (
                    <ChevronRight16Regular aria-hidden />
                )}
                {open ? loc.hideSql : loc.showSql}
            </button>
            {open && (
                <div className={classes.snippet} id={id}>
                    <pre className={classes.code}>{feature.snippet}</pre>
                    <span className={classes.snippetCopy}>
                        <CopyIconButton
                            kind="command"
                            id={feature.feature}
                            label={loc.copySqlFor(feature.title)}
                            confirmation={loc.sqlCopied}
                            getText={() => feature.snippet}
                        />
                    </span>
                </div>
            )}
        </div>
    );
};

/** C15 prompt block: Short and Full, Copy. What it shows is what Copy copies. */
const PromptBlock: React.FC<{
    item: Template;
    options: TemplateOptions;
    sectionRef: React.Ref<HTMLElement>;
}> = ({ item, options, sectionRef }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { getBrief, openExternal } = useSqlApp();
    const [form, setForm] = useState<"short" | "full">("short");
    const [brief, setBrief] = useState<{ path: string; text?: string; loading: boolean }>();
    const path = core.briefPath(catalog, item);

    useEffect(() => {
        if (form !== "full" || brief?.path === path) {
            return;
        }
        let live = true;
        setBrief({ path, loading: true });
        void getBrief(path).then((text) => {
            if (live) {
                setBrief({ path, text, loading: false });
            }
        });
        return () => {
            live = false;
        };
    }, [form, path]);

    const short = useMemo(
        () => core.renderAppPrompt(catalog, item, options, { form: "short", host: "web" }),
        [catalog, item, options],
    );
    const full = useMemo(
        () =>
            brief?.text
                ? core.renderAppPrompt(catalog, item, options, {
                      form: "full",
                      host: "web",
                      briefText: brief.text,
                  })
                : undefined,
        [catalog, item, options, brief?.text],
    );
    const loading = form === "full" && (!brief || brief.loading);
    const shown = form === "full" && full ? full : short;
    const unavailable = form === "full" && !loading && !full;

    return (
        <Section
            title={loc.prompt}
            id="prompt"
            sectionRef={sectionRef}
            headExtra={
                <div className={classes.promptHead}>
                    <h2
                        id="section-prompt"
                        className={shared.sectionHeading}
                        style={{ flex: "1 1 auto" }}>
                        {loc.prompt}
                    </h2>
                    <SegmentedControl<"short" | "full">
                        value={form}
                        ariaLabel={loc.promptForm}
                        options={[
                            { value: "short", label: loc.short },
                            { value: "full", label: loc.full },
                        ]}
                        onValueChange={setForm}
                    />
                    <CopyTextButton
                        kind={form}
                        id={item.id}
                        appearance="primary"
                        ariaLabel={loc.copyPromptFor(item.title)}
                        disabled={loading}
                        getText={() =>
                            form === "full" && full
                                ? full.text
                                : copyablePrompt(catalog, item, options)
                        }
                    />
                </div>
            }>
            <span className={`${shared.muted} ${shared.small}`}>{loc.promptHelper}</span>
            {unavailable && <InfoBar intent="info">{loc.briefUnavailable}</InfoBar>}
            <div
                className={mergeClasses(classes.promptBody, form === "full" && classes.promptFull)}
                tabIndex={0}
                role="region"
                aria-label={loc.prompt}
                aria-busy={loading}>
                {loading ? (
                    <Spinner size="tiny" label={loc.loadingBrief} labelPosition="after" />
                ) : (
                    <PromptText segments={shown.segments} />
                )}
            </div>
            <div className={classes.promptFoot}>
                <button
                    type="button"
                    className={shared.linkButton}
                    style={{ fontSize: 12 }}
                    onClick={() => openExternal(core.hubUrl(catalog, path))}>
                    {loc.viewAsMarkdown}
                </button>
                {form === "full" && full && <span>{loc.aboutWords(roundedWords(full.text))}</span>}
            </div>
        </Section>
    );
};

/** VS Code summary card: Build with Copilot, Copy prompt, More, You need, time, Verified. */
const SummaryCard: React.FC<{
    item: Template;
    options: TemplateOptions;
    onBuild: () => void;
    sticky: boolean;
}> = ({ item, options, onBuild, sticky }) => {
    const classes = useStyles();
    const shared = useSharedStyles();
    const loc = locConstants.sqlApp;
    const catalog = useSqlAppSelector((s) => s.catalog);
    const { openExternal } = useSqlApp();
    const needs = core.youNeed(catalog, item, options, "vscode");
    const times = core.timeLines(item);
    const verified = core.verifiedLine(catalog, item, "copilot-vscode");

    return (
        <div
            className={mergeClasses(
                shared.card,
                classes.summary,
                !sticky && classes.summaryInline,
            )}>
            <div className={classes.summaryActions}>
                <Button appearance="primary" icon={<GithubCopilot16Regular />} onClick={onBuild}>
                    {loc.buildWithCopilot}
                </Button>
                <CopyTextButton
                    kind="short"
                    id={item.id}
                    size="medium"
                    label={loc.copyPrompt}
                    ariaLabel={loc.copyPromptFor(item.title)}
                    getText={() => copyablePrompt(catalog, item, options)}
                />
                <Menu positioning="below-end">
                    <MenuTrigger disableButtonEnhancement>
                        <Button
                            appearance="subtle"
                            icon={<ChevronDown16Regular />}
                            iconPosition="after">
                            {loc.more}
                        </Button>
                    </MenuTrigger>
                    <MenuPopover>
                        <MenuList>
                            {item.starter && (
                                <MenuItem
                                    icon={<Code16Regular />}
                                    disabled={!core.hasStarter(item)}
                                    secondaryContent={
                                        core.hasStarter(item) ? undefined : loc.comingSoon
                                    }>
                                    {loc.getTheCode}
                                </MenuItem>
                            )}
                            <MenuItem
                                icon={<Open16Regular />}
                                onClick={() => openExternal(core.templatePageUrl(catalog, item))}>
                                {loc.openOnHub}
                            </MenuItem>
                        </MenuList>
                    </MenuPopover>
                </Menu>
            </div>
            {needs.length > 0 && (
                <div className={shared.section} style={{ gap: 4 }}>
                    <h2 className={classes.summaryLabel}>{loc.youNeed}</h2>
                    <ul className={shared.list} style={{ paddingLeft: 18 }}>
                        {needs.map((n) => (
                            <li key={n}>{n}</li>
                        ))}
                    </ul>
                </div>
            )}
            {(times.length > 0 || verified) && (
                <div className={classes.summaryLines}>
                    {times.map((t) => (
                        <span key={t}>{t}</span>
                    ))}
                    {verified && <VerifiedText text={verified} />}
                </div>
            )}
            {!verified && (
                <span>
                    <PreviewBadge />
                </span>
            )}
        </div>
    );
};
