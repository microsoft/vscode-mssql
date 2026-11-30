/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, makeStyles, mergeClasses, Text, tokens } from "@fluentui/react-components";
import {
    Add20Regular,
    CheckmarkCircle16Regular,
    Circle12Filled,
    Cube20Regular,
    Desktop16Regular,
    FolderOpen16Regular,
    Warning16Regular,
} from "@fluentui/react-icons";

import { locConstants } from "../../common/locConstants";
import { useVscodeSelector } from "../../common/useVscodeSelector";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppCard,
    SqlAppsAddExistingAppRequest,
    SqlAppsHomeReducers,
    SqlAppsHomeWebviewState,
    SqlAppsOpenAppRequest,
    SqlAppsShowViewRequest,
    SqlAppStatusKind,
} from "../../../sharedInterfaces/sqlAppsHome";
import { SqlAppsLogo } from "./sqlAppsLogo";

const useStyles = makeStyles({
    root: {
        height: "100%",
        overflowY: "auto",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--vscode-editor-background)",
        color: "var(--vscode-foreground)",
    },
    hero: {
        flex: "1 0 auto",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: tokens.spacingVerticalL,
        padding: `${tokens.spacingVerticalXXXL} ${tokens.spacingHorizontalL}`,
        textAlign: "center",
    },
    title: {
        fontSize: tokens.fontSizeHero800,
        lineHeight: tokens.lineHeightHero800,
        fontWeight: tokens.fontWeightSemibold,
        margin: 0,
    },
    newApp: {
        minWidth: "190px",
        boxShadow: "0 0 0 4px color-mix(in srgb, var(--vscode-button-background) 25%, transparent)",
    },
    addExisting: {
        color: "var(--vscode-descriptionForeground)",
    },
    folderHint: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase200,
    },
    apps: {
        width: "100%",
        maxWidth: "860px",
        margin: "0 auto",
        boxSizing: "border-box",
        padding: `0 ${tokens.spacingHorizontalL} ${tokens.spacingVerticalXXXL}`,
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalS,
    },
    appsHeading: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase300,
        fontWeight: tokens.fontWeightRegular,
        margin: 0,
    },
    grid: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))",
        gap: tokens.spacingHorizontalM,
    },
    card: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalM,
        minHeight: "76px",
        padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
        boxSizing: "border-box",
        borderRadius: tokens.borderRadiusLarge,
        border: "1px solid var(--vscode-widget-border, transparent)",
        backgroundColor: "var(--vscode-sideBar-background, var(--vscode-editorWidget-background))",
        color: "inherit",
        font: "inherit",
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
    cardText: {
        display: "flex",
        flexDirection: "column",
        flex: "1 1 auto",
        minWidth: 0,
    },
    cardName: {
        fontWeight: tokens.fontWeightSemibold,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    cardStack: {
        color: "var(--vscode-descriptionForeground)",
    },
    status: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalXS,
        flexShrink: 0,
        color: "var(--vscode-descriptionForeground)",
    },
    statusOnline: {
        color: "var(--vscode-testing-iconPassed, #73c991)",
    },
    statusRunning: {
        color: "var(--vscode-foreground)",
    },
    statusRunningDot: {
        color: "var(--vscode-testing-iconPassed, #73c991)",
    },
    statusError: {
        color: "var(--vscode-problemsWarningIcon-foreground)",
    },
});

function StatusIcon({ kind }: { kind: SqlAppStatusKind }) {
    const classes = useStyles();
    switch (kind) {
        case "online":
            return <CheckmarkCircle16Regular />;
        case "running":
            return <Circle12Filled className={classes.statusRunningDot} />;
        case "error":
            return <Warning16Regular />;
        default:
            return <Desktop16Regular />;
    }
}

function AppCard({ app, onOpen }: { app: SqlAppCard; onOpen: (dir: string) => void }) {
    const classes = useStyles();
    const statusClass = {
        online: classes.statusOnline,
        running: classes.statusRunning,
        error: classes.statusError,
        local: undefined,
    }[app.statusKind];
    return (
        <button
            type="button"
            className={classes.card}
            title={app.dir}
            aria-label={locConstants.sqlAppsHome.openApp(app.name, app.stackLabel, app.statusLabel)}
            onClick={() => onOpen(app.dir)}>
            <Cube20Regular aria-hidden />
            <span className={classes.cardText}>
                <span className={classes.cardName}>{app.name}</span>
                <span className={classes.cardStack}>{app.stackLabel}</span>
            </span>
            <span className={mergeClasses(classes.status, statusClass)} aria-hidden>
                <StatusIcon kind={app.statusKind} />
                {app.statusLabel}
            </span>
        </button>
    );
}

export const SqlAppsHomePage = () => {
    const classes = useStyles();
    const { extensionRpc } = useVscodeWebview<SqlAppsHomeWebviewState, SqlAppsHomeReducers>();
    const apps = useVscodeSelector<SqlAppsHomeWebviewState, SqlAppsHomeReducers, SqlAppCard[]>(
        (s) => s.apps,
    );
    const appsFolder = useVscodeSelector<SqlAppsHomeWebviewState, SqlAppsHomeReducers, string>(
        (s) => s.appsFolder,
    );
    const loc = locConstants.sqlAppsHome;

    return (
        <div className={classes.root}>
            <section className={classes.hero}>
                <SqlAppsLogo size={88} />
                <h1 className={classes.title}>{loc.title}</h1>
                <Button
                    appearance="primary"
                    size="large"
                    icon={<Add20Regular />}
                    className={classes.newApp}
                    onClick={() =>
                        void extensionRpc.sendRequest(SqlAppsShowViewRequest.type, {
                            view: "newApp",
                        })
                    }>
                    {loc.newApp}
                </Button>
                <Button
                    appearance="transparent"
                    icon={<FolderOpen16Regular />}
                    className={classes.addExisting}
                    onClick={() =>
                        void extensionRpc.sendRequest(SqlAppsAddExistingAppRequest.type, undefined)
                    }>
                    {loc.addExistingApp}
                </Button>
                <Text className={classes.folderHint}>{loc.appsFolder(appsFolder)}</Text>
            </section>
            {apps.length > 0 && (
                <section className={classes.apps} aria-labelledby="sqlapps-your-apps">
                    <h2 id="sqlapps-your-apps" className={classes.appsHeading}>
                        {loc.yourApps}
                    </h2>
                    <div className={classes.grid}>
                        {apps.map((app) => (
                            <AppCard
                                key={app.dir}
                                app={app}
                                onOpen={(dir) =>
                                    void extensionRpc.sendRequest(SqlAppsOpenAppRequest.type, {
                                        dir,
                                    })
                                }
                            />
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
};
