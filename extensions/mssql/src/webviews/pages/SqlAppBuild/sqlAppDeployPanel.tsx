/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Dialog,
    DialogActions,
    DialogBody,
    DialogContent,
    DialogSurface,
    DialogTitle,
    Dropdown,
    Link,
    makeStyles,
    Option,
    Spinner,
    tokens,
} from "@fluentui/react-components";
import {
    CheckmarkCircle16Filled,
    ErrorCircle16Filled,
    Warning16Filled,
} from "@fluentui/react-icons";
import { useId } from "react";

import { locConstants } from "../../common/locConstants";
import { useVscodeWebview } from "../../common/vscodeWebviewProvider";
import {
    SqlAppAddAccountRequest,
    SqlAppBuildReducers,
    SqlAppBuildWebviewState,
    SqlAppCliSignInRequest,
    SqlAppDeployPanel,
    SqlAppDeploySelectParams,
    SqlAppDeploySelectRequest,
    SqlAppPickOption,
} from "../../../sharedInterfaces/sqlAppBuild";
import { colors, TargetIcon, targetName } from "./sqlAppBuildCommon";

const useStyles = makeStyles({
    surface: {
        maxWidth: "560px",
    },
    body: {
        display: "flex",
        flexDirection: "column",
        gap: tokens.spacingVerticalM,
    },
    head: {
        display: "flex",
        alignItems: "center",
        gap: tokens.spacingHorizontalS,
    },
    note: {
        margin: 0,
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase200,
    },
    grid: {
        display: "grid",
        gridTemplateColumns: "110px minmax(0, 1fr)",
        alignItems: "center",
        gap: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
        "@media (max-width: 560px)": {
            gridTemplateColumns: "1fr",
        },
    },
    label: {
        color: "var(--vscode-descriptionForeground)",
        fontSize: tokens.fontSizeBase300,
    },
    control: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalM,
        minWidth: 0,
    },
    dropdown: {
        minWidth: "240px",
        maxWidth: "100%",
    },
    muted: {
        color: "var(--vscode-descriptionForeground)",
    },
    code: {
        fontFamily: "var(--vscode-editor-font-family)",
        fontSize: tokens.fontSizeBase200,
    },
    cli: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: tokens.spacingHorizontalS,
        paddingTop: tokens.spacingVerticalS,
        borderTop: "1px solid var(--vscode-widget-border, var(--vscode-panel-border, transparent))",
        fontSize: tokens.fontSizeBase300,
    },
    error: {
        display: "flex",
        alignItems: "flex-start",
        gap: tokens.spacingHorizontalXS,
        color: "var(--vscode-errorForeground)",
        fontSize: tokens.fontSizeBase200,
        overflowWrap: "anywhere",
    },
});

type Loc = typeof locConstants.sqlAppBuild;

function optionText(loc: Loc, option: SqlAppPickOption): string {
    switch (option.disabledReason) {
        case "noResourceGroupWrite":
            return loc.deployNoResourceGroupWrite(option.label);
        case "noCapacity":
            return loc.deployNoCapacity(option.label);
        default:
            return option.label;
    }
}

/** A labelled drop-down of options; the value is an option id. */
function Picker({
    id,
    label,
    value,
    options,
    placeholder,
    disabled,
    onSelect,
    extra,
}: {
    id: string;
    label: string;
    value: string | undefined;
    options: SqlAppPickOption[];
    placeholder: string;
    disabled?: boolean;
    onSelect: (value: string) => void;
    extra?: React.ReactNode;
}) {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const selected = options.find((o) => o.id === value);
    return (
        <>
            <label id={`${id}-label`} className={classes.label}>
                {label}
            </label>
            <div className={classes.control}>
                <Dropdown
                    className={classes.dropdown}
                    aria-labelledby={`${id}-label`}
                    value={selected?.label ?? ""}
                    selectedOptions={value !== undefined ? [value] : []}
                    placeholder={placeholder}
                    disabled={disabled}
                    onOptionSelect={(_, data) =>
                        data.optionValue !== undefined && onSelect(data.optionValue)
                    }>
                    {options.map((o) => (
                        <Option key={o.id} value={o.id} disabled={!!o.disabledReason}>
                            {optionText(loc, o)}
                        </Option>
                    ))}
                </Dropdown>
                {extra}
            </div>
        </>
    );
}

/** The command-line sign-in the deploy needs: its state, and Sign in when it is missing. */
function CliLine({
    panel,
    onSignIn,
    onCancel,
}: {
    panel: SqlAppDeployPanel;
    onSignIn: () => void;
    onCancel: () => void;
}) {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const { cli } = panel;
    const tool = cli.tool === "az" ? loc.deployAzureCli : loc.deployRayfinCli;
    switch (cli.state) {
        case "checking":
            return (
                <div className={classes.cli}>
                    <Spinner size="extra-tiny" />
                    {loc.deployCliChecking(tool)}
                </div>
            );
        case "needsSignIn":
            return (
                <div className={classes.cli}>
                    <Warning16Filled style={{ color: colors.warning }} aria-hidden />
                    {loc.deployCliNeedsSignIn(tool)}
                    <Button size="small" appearance="primary" onClick={onSignIn}>
                        {loc.deployCliSignIn}
                    </Button>
                </div>
            );
        case "signingIn":
            return (
                <div className={classes.cli} aria-live="polite">
                    <Spinner size="extra-tiny" />
                    {loc.deployCliSigningIn(tool)}
                    <Button size="small" onClick={onCancel}>
                        {loc.deployCliCancel}
                    </Button>
                </div>
            );
        case "ready":
            return (
                <div className={classes.cli}>
                    <CheckmarkCircle16Filled style={{ color: colors.passed }} aria-hidden />
                    {cli.user ? loc.deployCliReadyAs(tool, cli.user) : loc.deployCliReady(tool)}
                </div>
            );
        case "failed":
            return (
                <div className={classes.cli}>
                    <ErrorCircle16Filled style={{ color: colors.failed }} aria-hidden />
                    <span className={classes.error}>
                        {loc.deployCliFailed(tool, cli.message ?? "")}
                    </span>
                    <Button size="small" onClick={onSignIn}>
                        {loc.deployCliSignIn}
                    </Button>
                </div>
            );
        default:
            return undefined;
    }
}

/**
 * Where the app deploys: the account, tenant, and subscription and region (Azure) or workspace
 * (Fabric), and the deploy's command-line sign-in. "Change" on the online card opens it.
 */
export const DeploySettingsDialog = ({
    state,
    onClose,
}: {
    state: SqlAppBuildWebviewState;
    onClose: () => void;
}) => {
    const classes = useStyles();
    const loc = locConstants.sqlAppBuild;
    const { extensionRpc } = useVscodeWebview<SqlAppBuildWebviewState, SqlAppBuildReducers>();
    const id = useId();
    const panel = state.deployPanel;
    if (!panel) {
        return undefined;
    }
    const fabric = state.deployTarget === "fabric-rayfin";
    const { settings, loading } = panel;
    const select = (field: SqlAppDeploySelectParams["field"]) => (value: string) =>
        void extensionRpc.sendRequest(SqlAppDeploySelectRequest.type, { field, value });
    const ownWorkspace: SqlAppPickOption = { id: "", label: loc.deployOwnWorkspace };

    return (
        <Dialog open modalType="modal" onOpenChange={(_, data) => !data.open && onClose()}>
            <DialogSurface className={classes.surface}>
                <DialogBody>
                    <DialogTitle className={classes.head}>
                        <TargetIcon target={state.deployTarget} />
                        {loc.deployTo(targetName(state.deployTarget))}
                    </DialogTitle>
                    <DialogContent className={classes.body}>
                        <div className={classes.grid}>
                            <Picker
                                id={`${id}-account`}
                                label={loc.deployAccount}
                                value={settings.accountId}
                                options={panel.accounts}
                                placeholder={
                                    loading === "accounts"
                                        ? loc.deployLoading
                                        : loc.deployChooseAccount
                                }
                                disabled={loading === "accounts"}
                                onSelect={select("account")}
                                extra={
                                    <Link
                                        onClick={() =>
                                            void extensionRpc.sendRequest(
                                                SqlAppAddAccountRequest.type,
                                            )
                                        }>
                                        {loc.deployAddAccount}
                                    </Link>
                                }
                            />
                            {panel.tenants.length > 1 && (
                                <Picker
                                    id={`${id}-tenant`}
                                    label={loc.deployTenant}
                                    value={settings.tenantId}
                                    options={panel.tenants}
                                    placeholder={loc.deployChooseTenant}
                                    disabled={loading === "tenants"}
                                    onSelect={select("tenant")}
                                />
                            )}
                            {fabric ? (
                                <Picker
                                    id={`${id}-workspace`}
                                    label={loc.deployWorkspace}
                                    value={settings.workspaceId ?? ""}
                                    options={[ownWorkspace, ...panel.workspaces]}
                                    placeholder={loading === "workspaces" ? loc.deployLoading : ""}
                                    disabled={!settings.tenantId || loading === "workspaces"}
                                    onSelect={select("workspace")}
                                />
                            ) : (
                                <>
                                    <Picker
                                        id={`${id}-subscription`}
                                        label={loc.deploySubscription}
                                        value={settings.subscriptionId}
                                        options={panel.subscriptions}
                                        placeholder={
                                            loading === "subscriptions"
                                                ? loc.deployLoading
                                                : loc.deployChooseSubscription
                                        }
                                        disabled={!settings.tenantId || loading === "subscriptions"}
                                        onSelect={select("subscription")}
                                    />
                                    {settings.resourceGroup && (
                                        <>
                                            <span className={classes.label}>
                                                {loc.deployResourceGroup}
                                            </span>
                                            <span className={classes.control}>
                                                <span className={classes.code}>
                                                    {settings.resourceGroup}
                                                </span>
                                                {!state.online.deployed && (
                                                    <span className={classes.muted}>
                                                        {loc.deployNew}
                                                    </span>
                                                )}
                                            </span>
                                        </>
                                    )}
                                    {panel.regions.length > 0 && (
                                        <Picker
                                            id={`${id}-region`}
                                            label={loc.deployRegion}
                                            value={settings.region}
                                            options={panel.regions.map((r) => ({
                                                id: r,
                                                label: r,
                                            }))}
                                            placeholder=""
                                            onSelect={select("region")}
                                        />
                                    )}
                                </>
                            )}
                        </div>
                        {panel.error && (
                            <div className={classes.error} role="alert">
                                <Warning16Filled aria-hidden />
                                {panel.error}
                            </div>
                        )}
                        <CliLine
                            panel={panel}
                            onSignIn={() =>
                                void extensionRpc.sendRequest(SqlAppCliSignInRequest.type, {})
                            }
                            onCancel={() =>
                                void extensionRpc.sendRequest(SqlAppCliSignInRequest.type, {
                                    cancel: true,
                                })
                            }
                        />
                        {!state.online.deployed && (
                            <p className={classes.note}>
                                {fabric
                                    ? loc.deployCostFabric
                                    : state.deployTarget === "container-apps"
                                      ? loc.deployCostContainerApps
                                      : loc.deployCostBuilder}
                            </p>
                        )}
                    </DialogContent>
                    <DialogActions>
                        <Button appearance="primary" onClick={onClose}>
                            {loc.done}
                        </Button>
                    </DialogActions>
                </DialogBody>
            </DialogSurface>
        </Dialog>
    );
};
