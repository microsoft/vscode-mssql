/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Dropdown,
    Field,
    makeStyles,
    MessageBar,
    MessageBarBody,
    mergeClasses,
    Option,
    Spinner,
    Text,
    tokens,
} from "@fluentui/react-components";
import { Warning20Regular } from "@fluentui/react-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    AzureSqlDatabaseRequests,
    ContainerEngine,
    ContainerEngineDetectionResults,
    ContainerEnginePrerequisite,
    getContainerEnginePrerequisites,
} from "../../../../sharedInterfaces/azureSqlDatabase";
import {
    DeploymentReducers,
    DeploymentWebviewState,
} from "../../../../sharedInterfaces/deployment";
import { ApiStatus } from "../../../../sharedInterfaces/webview";
import { locConstants } from "../../../common/locConstants";
import { useVscodeWebview } from "../../../common/vscodeWebviewProvider";
import { DeploymentStepCard } from "../deploymentStepCard";
import { ContainerEngineInstallOptions } from "./containerEngineInstallOptions";
import { ContainerDeploymentError } from "./containerDeploymentError";

const useStyles = makeStyles({
    outerDiv: {
        display: "flex",
        flexDirection: "column",
        gap: "24px",
        width: "100%",
    },
    dropdown: {
        maxWidth: "360px",
    },
    detectionStatus: {
        minHeight: "64px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
    },
    optionContent: {
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "16px",
    },
    unavailableOption: {
        color: tokens.colorNeutralForegroundDisabled,
    },
    warning: {
        display: "flex",
        alignItems: "center",
        gap: "4px",
        whiteSpace: "nowrap",
    },
    prerequisiteSection: {
        display: "flex",
        flexDirection: "column",
        gap: "0",
        width: "100%",
    },
    sectionTitle: {
        fontSize: "14px",
        fontWeight: 600,
        paddingBottom: "16px",
    },
    retryButton: {
        alignSelf: "flex-start",
        marginTop: "16px",
    },
});

export function getContainerEngineDisplayName(engine: ContainerEngine): string {
    switch (engine) {
        case ContainerEngine.Docker:
            return locConstants.azureSqlDatabase.docker;
        case ContainerEngine.Podman:
            return locConstants.azureSqlDatabase.podman;
        case ContainerEngine.Containerd:
            return locConstants.azureSqlDatabase.containerd;
        case ContainerEngine.AppleContainer:
            return locConstants.azureSqlDatabase.appleContainer;
        case ContainerEngine.WslContainer:
            return locConstants.azureSqlDatabase.wslContainer;
    }
}

function isContainerEngine(value: string): value is ContainerEngine {
    return Object.values(ContainerEngine).includes(value as ContainerEngine);
}

interface AzureSqlDatabaseContainerEnginePageProps {
    engine?: ContainerEngine;
    onEngineChange: (engine?: ContainerEngine) => void;
    onDetectionComplete: (detectedEngineCount: number) => void;
    onReadyChange: (isReady: boolean) => void;
}

export const AzureSqlDatabaseContainerEnginePage: React.FC<
    AzureSqlDatabaseContainerEnginePageProps
> = ({ engine, onEngineChange, onDetectionComplete, onReadyChange }) => {
    const classes = useStyles();
    const { extensionRpc } = useVscodeWebview<DeploymentWebviewState, DeploymentReducers>();
    const prerequisites = useMemo(
        () => (engine ? getContainerEnginePrerequisites(engine) : []),
        [engine],
    );
    const [detectionResults, setDetectionResults] = useState<ContainerEngineDetectionResults>();
    const [detectionError, setDetectionError] = useState<string>();
    const [detectionAttempt, setDetectionAttempt] = useState(0);
    const [statuses, setStatuses] = useState<
        Partial<Record<ContainerEnginePrerequisite, ApiStatus>>
    >({});
    const [errors, setErrors] = useState<Partial<Record<ContainerEnginePrerequisite, string>>>({});
    const [prerequisiteCheckAttempt, setPrerequisiteCheckAttempt] = useState(0);
    const selectedEngineRef = useRef(engine);
    selectedEngineRef.current = engine;

    useEffect(() => {
        let cancelled = false;
        setDetectionResults(undefined);
        setDetectionError(undefined);
        onReadyChange(false);

        const detectEngines = async () => {
            try {
                const results = await extensionRpc.sendRequest(
                    AzureSqlDatabaseRequests.DetectContainerEngines,
                );
                if (cancelled) {
                    return;
                }

                setDetectionResults(results);
                const currentEngine = selectedEngineRef.current;
                const firstDetectedEngine = Object.values(ContainerEngine).find(
                    (candidate) => results[candidate]?.success,
                );
                const detectedEngineCount = Object.values(results).filter(
                    (result) => result?.success,
                ).length;
                onDetectionComplete(detectedEngineCount);
                onEngineChange(
                    currentEngine && results[currentEngine]?.success
                        ? currentEngine
                        : firstDetectedEngine,
                );
            } catch (error) {
                if (!cancelled) {
                    extensionRpc.log.error("Failed to detect container engines", error);
                    setDetectionError(error instanceof Error ? error.message : String(error));
                }
            }
        };

        void detectEngines();
        return () => {
            cancelled = true;
        };
    }, [detectionAttempt, extensionRpc, onDetectionComplete, onEngineChange, onReadyChange]);

    useEffect(() => {
        if (!engine || !detectionResults?.[engine]?.success) {
            setStatuses({});
            setErrors({});
            onReadyChange(false);
            return;
        }

        let cancelled = false;
        setStatuses({
            [ContainerEnginePrerequisite.Installation]: ApiStatus.Loaded,
        });
        setErrors({});
        onReadyChange(false);

        const runChecks = async () => {
            for (const prerequisite of prerequisites.slice(1)) {
                if (cancelled) {
                    return;
                }

                setStatuses((current) => ({
                    ...current,
                    [prerequisite]: ApiStatus.Loading,
                }));

                try {
                    const result = await extensionRpc.sendRequest(
                        AzureSqlDatabaseRequests.CheckContainerEnginePrerequisite,
                        { engine, prerequisite },
                    );

                    if (cancelled) {
                        return;
                    }

                    setStatuses((current) => ({
                        ...current,
                        [prerequisite]: result.success ? ApiStatus.Loaded : ApiStatus.Error,
                    }));
                    if (!result.success) {
                        setErrors((current) => ({
                            ...current,
                            [prerequisite]: result.error,
                        }));
                        return;
                    }
                } catch (error) {
                    if (cancelled) {
                        return;
                    }

                    setStatuses((current) => ({
                        ...current,
                        [prerequisite]: ApiStatus.Error,
                    }));
                    setErrors((current) => ({
                        ...current,
                        [prerequisite]: error instanceof Error ? error.message : String(error),
                    }));
                    return;
                }
            }

            onReadyChange(true);
        };

        void runChecks();
        return () => {
            cancelled = true;
        };
    }, [
        detectionResults,
        engine,
        extensionRpc,
        onReadyChange,
        prerequisiteCheckAttempt,
        prerequisites,
    ]);

    const engineName = engine ? getContainerEngineDisplayName(engine) : "";
    const supportedEngines = detectionResults
        ? Object.values(ContainerEngine).filter((candidate) => detectionResults[candidate])
        : [];
    const detectedEngineCount = supportedEngines.filter(
        (candidate) => detectionResults?.[candidate]?.success,
    ).length;
    const hasFailedPrerequisite = Object.values(statuses).includes(ApiStatus.Error);
    const getStepTitle = (prerequisite: ContainerEnginePrerequisite) => {
        switch (prerequisite) {
            case ContainerEnginePrerequisite.Installation:
                return locConstants.azureSqlDatabase.checkingIfContainerEngineIsInstalled(
                    engineName,
                );
            case ContainerEnginePrerequisite.Running:
                return locConstants.azureSqlDatabase.checkingIfContainerEngineIsStarted(engineName);
            case ContainerEnginePrerequisite.Configuration:
                return locConstants.azureSqlDatabase.checkingContainerEngineConfiguration(
                    engineName,
                );
        }
    };

    const retryDetectionButton = (
        <Button
            className={classes.retryButton}
            appearance="secondary"
            onClick={() => setDetectionAttempt((attempt) => attempt + 1)}>
            {locConstants.common.retry}
        </Button>
    );

    if (detectionError) {
        return (
            <div className={classes.outerDiv}>
                <MessageBar intent="error">
                    <MessageBarBody>
                        <ContainerDeploymentError
                            message={locConstants.azureSqlDatabase.containerEngineDetectionFailed}
                            fullErrorText={detectionError}
                        />
                    </MessageBarBody>
                </MessageBar>
                {retryDetectionButton}
            </div>
        );
    }

    if (!detectionResults) {
        return (
            <div className={classes.detectionStatus}>
                <Spinner
                    label={locConstants.azureSqlDatabase.detectingContainerEngines}
                    labelPosition="below"
                />
            </div>
        );
    }

    if (detectedEngineCount === 0) {
        return (
            <div className={classes.outerDiv}>
                <ContainerEngineInstallOptions engines={supportedEngines} />
                <div className={classes.prerequisiteSection}>
                    <Text>{locConstants.azureSqlDatabase.containerEngineDetectionRetryHint}</Text>
                    {retryDetectionButton}
                </div>
            </div>
        );
    }

    return (
        <div className={classes.outerDiv}>
            <Field label={locConstants.azureSqlDatabase.enginesDetected(detectedEngineCount)}>
                <Dropdown
                    className={classes.dropdown}
                    value={engineName}
                    selectedOptions={engine ? [engine] : []}
                    placeholder={locConstants.azureSqlDatabase.selectContainerEngine}
                    onOptionSelect={(_event, data) => {
                        if (data.optionValue && isContainerEngine(data.optionValue)) {
                            onEngineChange(data.optionValue);
                        }
                    }}>
                    {supportedEngines.map((option) => {
                        const isDetected = !!detectionResults[option]?.success;
                        const displayName = getContainerEngineDisplayName(option);
                        return (
                            <Option
                                key={option}
                                value={option}
                                text={displayName}
                                disabled={!isDetected}>
                                <div
                                    className={mergeClasses(
                                        classes.optionContent,
                                        !isDetected && classes.unavailableOption,
                                    )}>
                                    <span>{displayName}</span>
                                    {!isDetected && (
                                        <span className={classes.warning}>
                                            <Warning20Regular aria-hidden="true" />
                                            <Text>
                                                {locConstants.azureSqlDatabase.engineNotDetected}
                                            </Text>
                                        </span>
                                    )}
                                </div>
                            </Option>
                        );
                    })}
                </Dropdown>
            </Field>
            {engine && (
                <section className={classes.prerequisiteSection}>
                    <div className={classes.sectionTitle}>
                        {locConstants.azureSqlDatabase.checkingPrerequisites}
                    </div>
                    {prerequisites.map((prerequisite) => (
                        <DeploymentStepCard
                            key={prerequisite}
                            status={statuses[prerequisite] ?? ApiStatus.NotStarted}
                            title={getStepTitle(prerequisite)}>
                            {statuses[prerequisite] === ApiStatus.Error && (
                                <ContainerDeploymentError
                                    message={
                                        prerequisite === ContainerEnginePrerequisite.Running
                                            ? locConstants.azureSqlDatabase.containerEngineNotRunning(
                                                  engineName,
                                              )
                                            : locConstants.azureSqlDatabase.containerEngineCheckFailed(
                                                  engineName,
                                              )
                                    }
                                    fullErrorText={errors[prerequisite]}
                                />
                            )}
                        </DeploymentStepCard>
                    ))}
                    {hasFailedPrerequisite && (
                        <Button
                            className={classes.retryButton}
                            appearance="secondary"
                            onClick={() => setPrerequisiteCheckAttempt((attempt) => attempt + 1)}>
                            {locConstants.common.retry}
                        </Button>
                    )}
                </section>
            )}
        </div>
    );
};
