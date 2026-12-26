/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * OE v2 activation (V2-0/V2-2): registers the preview tree view only when
 * the host-provided private-preview gate is effective, composes the session
 * registry + shared-MetadataStore coordinators, and wires connect/disconnect
 * commands. Once composed, disabling fails closed immediately and subsequent
 * config changes can re-register the view; enabling it for the first time
 * still requires a window reload because MainController does not compose this
 * private-preview module while its activation snapshot is false. All connects
 * go through the data plane — never ConnectionManager (lint + spy enforced).
 */

import * as vscode from "vscode";
import { IInstantiationService } from "extension-toolkit/base";
import { diag } from "../../diagnostics/diagnosticsCore";
import { Perf } from "../../perf/perfTelemetry";
import { MetadataStoreService } from "../../services/metadata/metadataStoreService";
import {
    ProfileSecretSource,
    ProfileTokenSource,
    stableProfileId,
} from "../../services/metadata/profileAuthAdapter";
import { SqlDataPlaneService } from "../../services/sqlDataPlane/sqlDataPlaneService";
import { vscodeFallbackInteraction } from "../../services/sqlDataPlane/vscodeFallbackInteraction";
import type { IConnectionProfile } from "../../models/interfaces";
import type { IConnectionStore } from "../../models/connectionStore";
import { ObjectExplorerV2Provider, OverviewVisibility } from "./objectExplorerV2Provider";
import { OeV2MetadataCoordinator } from "./metadata/oeV2MetadataCoordinator";
import { oeV2Settings } from "./settings";
import {
    ConnectionProfileSource,
    diffProfileConnectionSnapshots,
    OeV2ProfileConnectionSnapshot,
    profileConnectionSnapshot,
    profileConnectionIdentity,
    readProfileTree,
} from "./sessions/oeV2ProfileAdapter";
import { OeV2SessionRegistry } from "./sessions/oeV2SessionRegistry";
import { registerOeV2NativeCommands } from "./commands/oeV2NativeCommands";
import { OeV2Scripts, createOeV2Scripts } from "./commands/oeV2Scripts";
import {
    HandoffConnectionSeam,
    OeV2ClassicHandoffService,
} from "./legacy/oeV2ClassicHandoffService";
import { OE_V2_COMMANDS } from "./commands/oeV2CommandRegistry";
import { ConnectionGroupExpansionStateStore } from "../connectionGroupExpansionStateStore";
import { OeV2DragAndDropController, registerOeV2GroupCommands } from "./commands/oeV2GroupCommands";
import { redirectToClassic } from "./legacy/oeV2LegacyRedirect";
import { ConnectionConfig } from "../../connectionconfig/connectionconfig";
import {
    Common,
    LocalContainers,
    ObjectExplorer,
    ObjectExplorerV2,
} from "../../constants/locConstants";
import { OeV2Node } from "./tree/oeV2Node";
import { OeV2ConnectOptions, OeV2TreeController } from "./tree/oeV2TreeController";

import { ContainerHostAdapter } from "../../docker/containerHostAdapter";
import {
    deleteContainer,
    prepareForDockerContainerCommand,
    stopContainer,
} from "../../docker/dockerUtils";
import { restartSqlServerContainer } from "../../deployment/sqlServerContainer";

export interface OeV2ActivationDeps {
    readonly deployNewDatabase?: () => void;
    readonly instantiationService: IInstantiationService;
    readonly profiles: ConnectionProfileSource &
        ProfileSecretSource &
        Pick<IConnectionStore, "removeProfile">;
    /** Required for Entra profiles, including lazy opens when expanding a node. */
    readonly tokens: ProfileTokenSource;
    /** Classic connection seam for the EXPLICIT legacy handoff door (B20). */
    readonly legacyConnections?: HandoffConnectionSeam;
    /** Shared group storage (B26): the classic ConnectionConfig instance. */
    readonly groupConfig?: () => ConnectionConfig | undefined;
    /** Live private-preview gate: umbrella + SQL Data Plane + OE v2. */
    readonly isEnabled: () => boolean;
    readonly overviewVisibility?: OverviewVisibility;
    /** Saved connection group expansion state, shared with classic Object Explorer. */
    readonly groupExpansionState?: ConnectionGroupExpansionStateStore;
}

export function activateObjectExplorerV2(
    context: vscode.ExtensionContext,
    deps: OeV2ActivationDeps,
): OeV2Scripts {
    let registration: vscode.Disposable | undefined;
    let controller: OeV2TreeController | undefined;
    let registry: OeV2SessionRegistry | undefined;
    let handoff: OeV2ClassicHandoffService | undefined;
    let activeView: vscode.TreeView<OeV2Node> | undefined;
    let statusChannel: vscode.OutputChannel | undefined;

    const removeSavedProfile = async (
        connectionId: string,
        isActive: () => boolean = deps.isEnabled,
        expectedIdentity?: string,
    ): Promise<void> => {
        const profile = (await deps.profiles.readAllConnections(false)).find(
            (candidate) => stableProfileId(candidate as never) === connectionId,
        );
        if (
            profile &&
            isActive() &&
            (expectedIdentity === undefined ||
                profileConnectionIdentity(profile) === expectedIdentity)
        ) {
            // ConnectionStore owns the complete removal contract: settings,
            // MRU history, and any saved credential.
            await deps.profiles.removeProfile(profile as IConnectionProfile, false);
        }
    };
    // DOCK-2/3: the docker host adapter for v2 nodes — activity text on
    // the tree node, toasts, and the container-vanished modal offering
    // saved-profile removal (v1 removeNode parity).
    const containerHost = (
        connectionId: string,
        signal: AbortSignal,
        expectedIdentity?: string,
        engine?: ContainerHostAdapter["containerEngine"],
    ): ContainerHostAdapter => {
        const owner = controller;
        const isActive = () =>
            Boolean(owner) && controller === owner && deps.isEnabled() && !signal.aborted;
        return {
            containerEngine: engine,
            setStatus: (text: string) => {
                if (isActive()) owner?.setContainerActivity(connectionId, text);
            },
            showError: (message: string) => {
                if (isActive()) void vscode.window.showErrorMessage(message);
            },
            onContainerMissing: async () => {
                if (!isActive()) return;
                const selected = (await readProfileTree(deps.profiles)).profiles.find(
                    (p) => p.profileId === connectionId,
                );
                if (!selected || !isActive()) return;
                const identity = expectedIdentity ?? profileConnectionIdentity(selected.stored);
                if (profileConnectionIdentity(selected.stored) !== identity) return;
                const choice = await vscode.window.showInformationMessage(
                    LocalContainers.containerDoesNotExistError,
                    { modal: true },
                    Common.remove,
                );
                if (choice === Common.remove && isActive()) {
                    await removeSavedProfile(connectionId, isActive, identity);
                    if (isActive()) owner?.refresh();
                }
            },
        };
    };

    // Re-read after each asynchronous boundary: the same profile ID may now
    // identify a different server/container. Display-only edits remain safe.
    const matchesContainerProfile = async (
        connectionId: string,
        identity: string,
        owner: OeV2TreeController,
    ): Promise<boolean> => {
        const selected = (await readProfileTree(deps.profiles)).profiles.find(
            (p) => p.profileId === connectionId,
        );
        return (
            deps.isEnabled() &&
            controller === owner &&
            !!selected &&
            profileConnectionIdentity(selected.stored) === identity
        );
    };

    const register = () => {
        if (registration || !deps.isEnabled()) {
            return;
        }
        registry = new OeV2SessionRegistry((params) =>
            SqlDataPlaneService.get().openSessionWithFallback(
                params,
                undefined,
                vscodeFallbackInteraction(),
            ),
        );
        controller = new OeV2TreeController({
            profiles: deps.profiles,
            secrets: deps.profiles,
            tokens: deps.tokens,
            dataPlane: {
                enabled: () => SqlDataPlaneService.get().enabled,
                availabilityState: () => SqlDataPlaneService.get().availability().state,
            },
            sessions: registry,
            containers: {
                restart: async (name, id, signal) => {
                    const selected = (await readProfileTree(deps.profiles)).profiles.find(
                        (p) => p.profileId === id,
                    );
                    if (signal.aborted || selected?.stored.containerName !== name) return undefined;
                    const identity = profileConnectionIdentity(selected.stored);
                    const cancellation = new vscode.CancellationTokenSource();
                    const cancel = () => cancellation.cancel();
                    signal.addEventListener("abort", cancel, { once: true });
                    if (signal.aborted) cancel();
                    try {
                        return await restartSqlServerContainer(
                            name,
                            containerHost(id, signal, identity, selected.stored.containerEngine),
                            undefined,
                            cancellation.token,
                        );
                    } finally {
                        signal.removeEventListener("abort", cancel);
                        cancellation.dispose();
                    }
                },
            },
            coordinatorFactory: (prepared) =>
                new OeV2MetadataCoordinator(MetadataStoreService.get().store(), prepared),
            settings: () => {
                const settings = oeV2Settings();
                return {
                    groupBySchema: settings.groupBySchema,
                    showSystemDatabases: settings.showSystemDatabases,
                };
            },
        });
        const provider = new ObjectExplorerV2Provider(
            controller,
            deps.overviewVisibility,
            deps.groupExpansionState,
        );
        const view = vscode.window.createTreeView("mssql.objectExplorerV2", {
            treeDataProvider: provider,
            showCollapseAll: true,
            // B26 (K5): connections into groups, groups re-parent — same
            // shared storage as classic, v2-only MIME.
            ...(deps.groupConfig
                ? {
                      dragAndDropController: new OeV2DragAndDropController(
                          deps.groupConfig ?? (() => undefined),
                          deps.isEnabled,
                      ),
                  }
                : {}),
        });
        // Legacy commands hand off silently — v1/v2 connections coexisting is
        // the normal state for older features; the Debug Console surfaces both.
        handoff = deps.legacyConnections
            ? new OeV2ClassicHandoffService(deps.legacyConnections)
            : undefined;
        const localRegistry = registry;
        const localController = controller;
        const localHandoff = handoff;
        activeView = view;
        const groupExpansionTracking = deps.groupExpansionState?.trackTreeView(view, (node) =>
            node.path.kind === "connectionGroup" ? node.path.groupId : undefined,
        );
        registration = vscode.Disposable.from(view, provider, {
            dispose: () => {
                groupExpansionTracking?.dispose();
                localController.dispose();
                localRegistry.dispose();
                localHandoff?.dispose();
            },
        });
        diag.emit({
            feature: "objectExplorer",
            kind: "event",
            type: "objectExplorerV2.view.activate",
            fields: { enabled: { raw: true, cls: "diagnostic.metadata" } },
        });
    };

    const unregister = () => {
        registration?.dispose();
        registration = undefined;
        controller = undefined;
        registry = undefined;
        handoff = undefined;
        activeView = undefined;
    };

    if (deps.isEnabled()) {
        register();
    }

    registerOeV2NativeCommands(
        context,
        () => controller,
        // Ctrl+C keybinding parity: fall back to the focused tree selection.
        () => activeView?.selection[0],
        deps.isEnabled,
    );

    // B27: while any connection is opening/closing, tick the tree so the
    // slow-connect elapsed description ("connecting… (12s)") stays live.
    const connectingTicker = setInterval(() => {
        if (registry?.anyConnecting()) {
            void controller?.refreshTransientConnections();
        }
    }, 2000);
    (connectingTicker as { unref?: () => void }).unref?.();
    context.subscriptions.push({ dispose: () => clearInterval(connectingTicker) });

    // PERF_MODE-only browse probe (design 04 §17.4 pattern): connect the
    // single provisioned profile and expand to a rendered Databases list.
    // Throws on any honesty failure so the harness records a real error.
    if (Perf.enabled) {
        context.subscriptions.push(
            vscode.commands.registerCommand("mssql.perf.objectExplorerV2Browse", async () => {
                if (!controller) {
                    throw new Error("OE v2 is not registered (check private-preview settings)");
                }
                const roots = await controller.children();
                const connection = roots.find((node) => node.path.kind === "connection");
                if (!connection?.connectionId) {
                    throw new Error("no saved profile visible in OE v2");
                }
                if (!(await controller.connectProfile(connection.connectionId))) {
                    throw new Error("OE v2 data-plane connect failed");
                }
                const afterConnect = await controller.children();
                const server = afterConnect.find((node) => node.kind === "connectedServer");
                if (!server) {
                    throw new Error("no connected server node after connect");
                }
                const [databasesFolder] = await controller.children(server);
                await controller.refreshNode(databasesFolder); // await catalog
                const databases = (await controller.children(databasesFolder)).filter(
                    (node) => node.kind === "database",
                );
                if (databases.length === 0) {
                    throw new Error("no databases rendered from the server catalog");
                }
                return { databases: databases.length };
            }),
            // B27: server-level aux browse probe — connect, expand Security →
            // Logins, and wait for REAL items from the lazy section (throws
            // on every honesty failure; loading resolves via re-poll).
            vscode.commands.registerCommand(
                "mssql.perf.objectExplorerV2SecurityExpand",
                async () => {
                    if (!controller) {
                        throw new Error("OE v2 is not registered (check private-preview settings)");
                    }
                    const roots = await controller.children();
                    const connection = roots.find((node) => node.path.kind === "connection");
                    if (!connection?.connectionId) {
                        throw new Error("no saved profile visible in OE v2");
                    }
                    if (!(await controller.connectProfile(connection.connectionId))) {
                        throw new Error("OE v2 data-plane connect failed");
                    }
                    const server = (await controller.children()).find(
                        (node) => node.kind === "connectedServer",
                    );
                    if (!server) {
                        throw new Error("no connected server node after connect");
                    }
                    const security = (await controller.children(server)).find(
                        (node) =>
                            node.path.kind === "serverFolder" && node.path.folder === "security",
                    );
                    if (!security) {
                        throw new Error("no Security folder on a server-scoped connection");
                    }
                    const logins = (await controller.children(security)).find(
                        (node) =>
                            node.path.kind === "serverFolder" &&
                            node.path.folder === "security/logins",
                    );
                    if (!logins) {
                        throw new Error("no Logins folder under Security");
                    }
                    const deadline = Date.now() + 15_000;
                    for (;;) {
                        const children = await controller.children(logins);
                        const error = children.find((node) => node.kind === "error");
                        if (error) {
                            throw new Error(`Logins section failed: ${error.label}`);
                        }
                        const items = children.filter((node) => node.kind === "serverObject");
                        if (items.length > 0) {
                            return { logins: items.length };
                        }
                        if (children.some((node) => node.kind === "noItems")) {
                            throw new Error("Logins rendered empty — a real server has logins");
                        }
                        if (Date.now() > deadline) {
                            throw new Error("Logins section did not hydrate within 15s");
                        }
                        await new Promise((resolve) => setTimeout(resolve, 100));
                    }
                },
            ),
        );
    }

    const connectionIdOf = (node: OeV2Node | undefined): string | undefined =>
        node?.connectionId ??
        (node?.path.kind === "connection" ? node.path.connectionId : undefined);

    // B26 (K-cross UX): when exactly ONE new saved profile appears — the New
    // Connection dialog finished, whichever view's button launched it — v2
    // auto-connects it too ("connect them both"). Bulk settings edits (2+
    // new profiles at once) deliberately stay disconnected. Container profiles
    // connect explicitly after the deployment wizard has saved their secret.
    let knownProfiles: OeV2ProfileConnectionSnapshot | undefined;
    const snapshotProfiles = async (): Promise<OeV2ProfileConnectionSnapshot> => {
        const tree = await readProfileTree(deps.profiles);
        return profileConnectionSnapshot(tree);
    };
    let profileReconciliation = snapshotProfiles().then((snapshot) => {
        knownProfiles = snapshot;
    });
    const reconcileProfiles = async () => {
        const tree = await readProfileTree(deps.profiles);
        const current = profileConnectionSnapshot(tree);
        const previous = knownProfiles;
        knownProfiles = current;
        const activeController = controller;
        const activeHandoff = handoff;
        const isCurrent = () => deps.isEnabled() && controller === activeController;
        if (!previous || !activeController || !isCurrent()) {
            return;
        }
        const { added, retired } = diffProfileConnectionSnapshots(previous, current);
        for (const connectionId of retired) {
            await activeHandoff?.close(connectionId);
            if (!isCurrent()) {
                return;
            }
            await activeController.retireProfile(connectionId);
            if (!isCurrent()) {
                return;
            }
        }
        // Invalidate the cached profile tree before connecting additions so
        // findProfile observes the same snapshot that produced this diff.
        activeController.refresh();
        // ConnectionStore publishes settings before persisting the password.
        // Auto-opening a new container here races that write and can poison
        // the wizard's shared connection attempt with an empty password.
        if (
            added.length === 1 &&
            !tree.profiles.find((profile) => profile.profileId === added[0])?.stored.containerName
        ) {
            await activeController.connectProfile(added[0]).catch(() => false);
        }
    };
    const queueProfileReconciliation = () => {
        profileReconciliation = profileReconciliation
            .then(reconcileProfiles, reconcileProfiles)
            .catch(() => controller?.refresh());
    };

    context.subscriptions.push(
        vscode.commands.registerCommand("mssql.objectExplorerV2.deployNewDatabase", () => {
            if (deps.isEnabled()) deps.deployNewDatabase?.();
        }),
        registerOeV2GroupCommands({
            instantiationService: deps.instantiationService,
            groupConfig: deps.groupConfig ?? (() => undefined),
            isEnabled: deps.isEnabled,
            groupExpansionState: deps.groupExpansionState,
            beforeDeleteConnection: async (connectionId) => {
                await handoff?.close(connectionId);
                await controller?.disconnectProfile(connectionId);
            },
        }),
        // B26: view-title New Connection — the SHARED classic dialog; the
        // config watcher's single-new-profile rule connects it in v2.
        vscode.commands.registerCommand("mssql.objectExplorerV2.addConnection", () => {
            if (!deps.isEnabled()) {
                return;
            }
            return vscode.commands.executeCommand("mssql.addObjectExplorer");
        }),
        // v1-parity toolbar toggle: flips the v2 setting; the config watcher
        // below refreshes the tree (mssql.objectExplorer.v2 scope).
        vscode.commands.registerCommand("mssql.objectExplorerV2.enableGroupBySchema", () => {
            if (!deps.isEnabled()) {
                return;
            }
            return vscode.workspace
                .getConfiguration()
                .update("mssql.objectExplorer.v2.groupBySchema", true, true);
        }),
        vscode.commands.registerCommand("mssql.objectExplorerV2.disableGroupBySchema", () => {
            if (!deps.isEnabled()) {
                return;
            }
            return vscode.workspace
                .getConfiguration()
                .update("mssql.objectExplorer.v2.groupBySchema", false, true);
        }),
        vscode.workspace.onDidChangeConfiguration((event) => {
            if (
                event.affectsConfiguration("mssql.enableExperimentalFeatures") ||
                event.affectsConfiguration("mssql.sqlDataPlane.enabled") ||
                event.affectsConfiguration("mssql.objectExplorer.v2.enabled")
            ) {
                if (deps.isEnabled()) {
                    register();
                } else {
                    unregister();
                }
            } else if (
                event.affectsConfiguration("mssql.connections") ||
                event.affectsConfiguration("mssql.connectionGroups") ||
                event.affectsConfiguration("mssql.objectExplorer.v2")
            ) {
                if (event.affectsConfiguration("mssql.connections")) {
                    queueProfileReconciliation();
                } else {
                    controller?.refresh();
                }
            }
        }),
        vscode.commands.registerCommand("mssql.objectExplorerV2.refresh", (node?: OeV2Node) => {
            if (!deps.isEnabled()) {
                return;
            }
            if (node && controller) {
                void controller.refreshNode(node);
            } else {
                controller?.refresh();
            }
        }),
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.connect",
            async (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                const connectionId = connectionIdOf(node);
                if (!connectionId || !controller) {
                    return;
                }
                const connected = await controller.connectProfile(connectionId);
                if (!connected && registry?.stateOf(connectionId) === "failed") {
                    const session = registry?.get(connectionId);
                    void vscode.window.showErrorMessage(
                        ObjectExplorerV2.couldNotConnect(session?.failureReason),
                    );
                }
            },
        ),
        // DOCK-1 internal seam: the deployment wizard's v2 connect adapter
        // opens the just-saved container profile through the data plane.
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.connectProfileById",
            async (connectionId?: string, options?: OeV2ConnectOptions): Promise<boolean> => {
                if (!deps.isEnabled() || !connectionId || !controller) {
                    return false;
                }
                // The caller typically JUST saved the profile: drop the
                // cached tree so findProfile sees it (live perf run caught
                // this race — settings-change events settle asynchronously).
                controller.refresh();
                const connected = await controller.connectProfile(connectionId, options);
                if (!connected) {
                    // Callers (wizard adapter, perf seams) surface THIS text —
                    // a bare false hid the real reason from every consumer.
                    const reason = registry?.get(connectionId)?.failureReason;
                    throw new Error(reason ?? ObjectExplorerV2.containerConnectionFailed);
                }
                return true;
            },
        ),
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.cancelConnect",
            (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                const connectionId = connectionIdOf(node);
                if (connectionId) {
                    controller?.cancelConnect(connectionId);
                }
            },
        ),
        // DOCK-2: container lifecycle with v1 wording and v1 outcomes. Start
        // rides connectProfile — the DOCK-3 pre-flight owns the docker work.
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.startContainer",
            async (node?: OeV2Node) => {
                const connectionId = connectionIdOf(node);
                const containerName = node?.containerName;
                if (!deps.isEnabled() || !connectionId || !containerName || !controller) {
                    return;
                }
                const connected = await controller.connectProfile(connectionId);
                if (!connected && registry?.stateOf(connectionId) === "failed") {
                    void vscode.window.showErrorMessage(
                        ObjectExplorerV2.couldNotConnect(
                            registry?.get(connectionId)?.failureReason,
                        ),
                    );
                }
            },
        ),
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.stopContainer",
            async (node?: OeV2Node) => {
                const connectionId = connectionIdOf(node);
                const containerName = node?.containerName;
                if (!deps.isEnabled() || !connectionId || !containerName || !controller) {
                    return;
                }
                const activeController = controller;
                const selected = (await readProfileTree(deps.profiles)).profiles.find(
                    (p) => p.profileId === connectionId,
                );
                if (selected?.stored.containerName !== containerName) return;
                const identity = profileConnectionIdentity(selected.stored);
                const isCurrent = () =>
                    matchesContainerProfile(connectionId, identity, activeController);
                const operation = activeController.beginContainerOperation(
                    connectionId,
                    LocalContainers.stoppingContainerLoadingLabel,
                    selected.stored,
                );
                if (!operation) return;
                try {
                    if (!(await isCurrent())) return;
                    const prepared = await prepareForDockerContainerCommand(
                        containerName,
                        containerHost(
                            connectionId,
                            new AbortController().signal,
                            identity,
                            selected.stored.containerEngine,
                        ),
                    );
                    if (!prepared.success || !(await isCurrent())) return;
                    activeController.setContainerActivity(
                        connectionId,
                        LocalContainers.stoppingContainerLoadingLabel,
                    );
                    await handoff?.close(connectionId);
                    if (!(await isCurrent())) return;
                    await activeController.disconnectProfile(connectionId);
                    if (!(await isCurrent())) return;
                    const stopped = await stopContainer(
                        containerName,
                        selected.stored.containerEngine,
                    );
                    void vscode.window.showInformationMessage(
                        stopped
                            ? LocalContainers.stoppedContainerSucessfully(containerName)
                            : LocalContainers.failStopContainer(containerName),
                    );
                } finally {
                    activeController.setContainerActivity(connectionId, undefined);
                    operation.dispose();
                }
            },
        ),
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.deleteContainer",
            async (node?: OeV2Node) => {
                const connectionId = connectionIdOf(node);
                const containerName = node?.containerName;
                if (!deps.isEnabled() || !connectionId || !containerName || !controller) {
                    return;
                }
                const activeController = controller;
                const profiles = (await readProfileTree(deps.profiles)).profiles;
                const selected = profiles.find((profile) => profile.profileId === connectionId);
                if (selected?.stored.containerName !== containerName) return;
                const identity = profileConnectionIdentity(selected.stored);
                const isCurrent = () =>
                    matchesContainerProfile(connectionId, identity, activeController);
                const others = profiles.filter(
                    (profile) =>
                        profile.profileId !== connectionId &&
                        profile.stored.containerName === containerName &&
                        (profile.stored.containerEngine ?? "docker") ===
                            (selected.stored.containerEngine ?? "docker"),
                );
                const confirmation =
                    others.length > 0
                        ? await vscode.window.showWarningMessage(
                              LocalContainers.deleteSharedContainerConfirmation(
                                  containerName,
                                  others.map((profile) => profile.displayName),
                              ),
                              { modal: true },
                              Common.delete,
                          )
                        : await vscode.window.showInformationMessage(
                              LocalContainers.deleteContainerConfirmation(containerName),
                              { modal: true },
                              Common.delete,
                          );
                if (
                    confirmation !== Common.delete ||
                    !deps.isEnabled() ||
                    controller !== activeController
                ) {
                    return;
                }
                const operation = activeController.beginContainerOperation(
                    connectionId,
                    LocalContainers.deletingContainerLoadingLabel,
                    selected.stored,
                );
                if (!operation) return;
                try {
                    if (!(await isCurrent())) return;
                    const prepared = await prepareForDockerContainerCommand(
                        containerName,
                        containerHost(
                            connectionId,
                            new AbortController().signal,
                            identity,
                            selected.stored.containerEngine,
                        ),
                    );
                    if (!prepared.success || !(await isCurrent())) return;
                    activeController.setContainerActivity(
                        connectionId,
                        LocalContainers.deletingContainerLoadingLabel,
                    );
                    await handoff?.close(connectionId);
                    if (!(await isCurrent())) return;
                    await activeController.disconnectProfile(connectionId);
                    if (!(await isCurrent())) return;
                    const deleted = await deleteContainer(
                        containerName,
                        selected.stored.containerEngine,
                    );
                    void vscode.window.showInformationMessage(
                        deleted
                            ? LocalContainers.deletedContainerSucessfully(containerName)
                            : LocalContainers.failDeleteContainer(containerName),
                    );
                    if (deleted) {
                        // v1 parity: deleting the container removes the node,
                        // which in v2 means removing the saved profile.
                        await removeSavedProfile(
                            connectionId,
                            () => deps.isEnabled() && controller === activeController,
                            identity,
                        );
                        activeController.refresh();
                    }
                } finally {
                    activeController.setContainerActivity(connectionId, undefined);
                    operation.dispose();
                }
            },
        ),
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.disconnect",
            async (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                const connectionId = connectionIdOf(node);
                if (connectionId) {
                    // Handoff state never outlives the v2 connection (§12.5).
                    await handoff?.close(connectionId);
                    await controller?.disconnectProfile(connectionId);
                }
            },
        ),
        // v1 parity: Remove Connection deletes the saved profile (classic
        // removeNode semantics — same confirmation wording, disconnect first).
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.removeConnection",
            async (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                const connectionId = connectionIdOf(node);
                if (!connectionId || !node) {
                    return;
                }
                const response = await vscode.window.showInformationMessage(
                    ObjectExplorer.NodeDeletionConfirmation(node.label),
                    { modal: true },
                    ObjectExplorer.NodeDeletionConfirmationYes,
                    ObjectExplorer.NodeDeletionConfirmationNo,
                );
                if (response !== ObjectExplorer.NodeDeletionConfirmationYes) {
                    return;
                }
                await handoff?.close(connectionId);
                await controller?.disconnectProfile(connectionId);
                await removeSavedProfile(connectionId);
                controller?.refresh();
            },
        ),
        // v1 parity: Edit Connection on top-level connection nodes opens the
        // shared Connection Dialog pre-filled with the saved profile. Profile
        // lookup mirrors moveToGroup; the v1 handler accepts a bare profile.
        vscode.commands.registerCommand(
            "mssql.objectExplorerV2.editConnection",
            async (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                const connectionId = connectionIdOf(node);
                const config = (deps.groupConfig ?? (() => undefined))();
                if (!connectionId || !config) {
                    return;
                }
                const profile = (await config.getConnections()).find(
                    (candidate) => stableProfileId(candidate as { id?: string }) === connectionId,
                );
                if (!profile) {
                    void vscode.window.showWarningMessage(ObjectExplorerV2.savedConnectionNotFound);
                    return;
                }
                await vscode.commands.executeCommand("mssql.editConnection", profile);
            },
        ),
        // B25 (K4): first-class admin commands through the redirect library —
        // classic registrations/handlers untouched, targeting via oe2:cmd
        // context flags from the command registry.
        ...OE_V2_COMMANDS.filter((def) => def.route === "legacyRedirect").map((def) =>
            vscode.commands.registerCommand(def.id, async (node?: OeV2Node) => {
                if (!deps.isEnabled()) {
                    return;
                }
                if (!node?.connectionId || !controller || !handoff) {
                    return;
                }
                const outcome = await redirectToClassic(def.feature, node, {
                    facts: controller,
                    handoff,
                });
                if (!outcome.ok && outcome.error) {
                    void vscode.window.showErrorMessage(outcome.error);
                }
            }),
        ),
        vscode.commands.registerCommand("mssql.objectExplorerV2.showStatus", async () => {
            if (!deps.isEnabled()) {
                return;
            }
            statusChannel ??= vscode.window.createOutputChannel(ObjectExplorerV2.outputChannelName);
            const channel = statusChannel;
            channel.clear();
            const dataPlane = SqlDataPlaneService.get();
            channel.appendLine(`privatePreview.enabled: ${deps.isEnabled()}`);
            channel.appendLine(`dataPlane.enabled: ${dataPlane.enabled}`);
            channel.appendLine(`dataPlane.availability: ${dataPlane.availability().state}`);
            channel.appendLine(`view registered: ${registration !== undefined}`);
            channel.appendLine(
                `metadataStore: ${JSON.stringify(MetadataStoreService.get().store().status())}`,
            );
            channel.show(true);
        }),
        {
            dispose: () => {
                statusChannel?.dispose();
                statusChannel = undefined;
            },
        },
        vscode.commands.registerCommand("mssql.objectExplorerV2.openClassicObjectExplorer", () => {
            if (!deps.isEnabled()) {
                return;
            }
            return vscode.commands.executeCommand("objectExplorer.focus");
        }),
        { dispose: unregister },
    );
    return createOeV2Scripts(() => controller);
}
