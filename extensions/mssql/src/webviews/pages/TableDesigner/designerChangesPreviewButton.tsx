/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Button, DialogTrigger, Spinner } from "@fluentui/react-components";
import {
    CheckmarkCircleFilled,
    DatabaseArrowUp16Regular,
    ErrorCircleRegular,
} from "@fluentui/react-icons";
import { useState } from "react";

import { LoadState } from "../../../sharedInterfaces/tableDesigner";
import { ErrorMessageDetails } from "../../common/errorMessageDetails";
import { LoadingLog } from "../../common/loadingLog";
import { locConstants } from "../../common/locConstants";
import {
    PublishDialogCenteredContent,
    PublishDialogFrame,
    PublishDialogReport,
} from "../../common/publishDialog";
import { countIssues } from "./designerUtils";
import { usePendingEditCount, useTableDesignerActions } from "./tableDesignerStateProvider";
import { useTableDesignerSelector } from "./tableDesignerSelector";

/**
 * Why publishing is not available now, or undefined when it is.
 */
function getPublishBlockedReason(
    hasUnpublishedChanges: boolean,
    errorCount: number,
    pendingEdits: number,
): string | undefined {
    if (pendingEdits > 0) {
        return locConstants.tableDesigner.waitForChangesToApply;
    }
    if (errorCount === 1) {
        return locConstants.tableDesigner.fixErrorBeforePublishing;
    }
    if (errorCount > 1) {
        return locConstants.tableDesigner.fixErrorsBeforePublishing(errorCount);
    }
    if (!hasUnpublishedChanges) {
        return locConstants.tableDesigner.noChangesToPublish;
    }
    return undefined;
}

export const DesignerChangesPreviewButton = () => {
    const actions = useTableDesignerActions();
    const pendingEdits = usePendingEditCount();
    const apiState = useTableDesignerSelector((s) => s?.apiState);
    const publishingError = useTableDesignerSelector((s) => s?.publishingError);
    const reportProgressMessages = useTableDesignerSelector((s) => s?.reportProgressMessages);
    const publishProgressMessages = useTableDesignerSelector((s) => s?.publishProgressMessages);
    const generatePreviewReportResult = useTableDesignerSelector(
        (s) => s?.generatePreviewReportResult,
    );
    // Warnings and information do not block publishing; only errors do.
    const errorCount = useTableDesignerSelector((s) => countIssues(s?.issues).errors);
    const hasUnpublishedChanges = useTableDesignerSelector((s) => !!s?.hasUnpublishedChanges);
    const [isConfirmationChecked, setIsConfirmationChecked] = useState(false);

    const blockedReason = getPublishBlockedReason(hasUnpublishedChanges, errorCount, pendingEdits);

    const generateScriptIcon = () => {
        switch (apiState?.generateScriptState) {
            case LoadState.Loading:
                return <Spinner size="extra-small" />;
            case LoadState.Error:
                return <ErrorCircleRegular />;
            default:
                return undefined;
        }
    };

    const getDialogCloseButton = () => (
        <DialogTrigger disableButtonEnhancement>
            <Button appearance="secondary" onClick={() => setIsConfirmationChecked(false)}>
                {locConstants.common.close}
            </Button>
        </DialogTrigger>
    );

    const publishingLoadingDialogContent = () => (
        <LoadingLog messages={publishProgressMessages ?? []} minHeight="100%" />
    );

    const publishingErrorDialogContent = () => (
        <ErrorMessageDetails
            title={locConstants.tableDesigner.publishFailed}
            message={publishingError ?? ""}
        />
    );

    const publishingErrorDialogActions = () => (
        <>
            <Button appearance="primary" onClick={() => actions.publishChanges()}>
                {locConstants.tableDesigner.retry}
            </Button>
            <Button
                onClick={() => {
                    setIsConfirmationChecked(false);
                    actions.generatePreviewReport();
                }}>
                {locConstants.tableDesigner.backToPreview}
            </Button>
            {getDialogCloseButton()}
        </>
    );

    const publishingSuccessDialogContent = () => (
        <PublishDialogCenteredContent>
            <CheckmarkCircleFilled
                style={{
                    width: "50px",
                    height: "50px",
                    marginBottom: 8,
                    color: "var(--vscode-testing-iconPassed, var(--vscode-charts-green))",
                }}
            />
            <div>{locConstants.tableDesigner.changesPublishedSuccessfully}</div>
        </PublishDialogCenteredContent>
    );

    const publishingSuccessDialogActions = () => (
        <>
            <DialogTrigger action="close">
                <Button
                    size="medium"
                    appearance="secondary"
                    onClick={() => {
                        setIsConfirmationChecked(false);
                        actions.continueEditing();
                    }}>
                    {locConstants.tableDesigner.continueEditing}
                </Button>
            </DialogTrigger>
            <Button size="medium" appearance="secondary" onClick={actions.closeDesigner}>
                {locConstants.common.close}
            </Button>
        </>
    );

    const previewLoadingDialogContent = () => (
        <LoadingLog messages={reportProgressMessages ?? []} minHeight="100%" />
    );

    const previewLoadingErrorDialogContent = () => (
        <ErrorMessageDetails
            title={locConstants.tableDesigner.errorLoadingPreview}
            message={generatePreviewReportResult?.schemaValidationError ?? ""}
        />
    );

    const previewLoadingErrorDialogActions = () => (
        <>
            <Button appearance="primary" onClick={() => actions.generatePreviewReport()}>
                {locConstants.tableDesigner.retry}
            </Button>
            <DialogTrigger action="close">
                <Button>{locConstants.common.close}</Button>
            </DialogTrigger>
        </>
    );

    const previewLoadedSuccessDialogContent = () => (
        <PublishDialogReport
            markdown={generatePreviewReportResult?.report ?? ""}
            confirmationLabel={locConstants.publishDialog.confirmationText}
            confirmationChecked={isConfirmationChecked}
            onConfirmationChange={setIsConfirmationChecked}
        />
    );

    const previewLoadedSuccessDialogActions = () => (
        <>
            <Button
                disabled={!isConfirmationChecked}
                title={
                    !isConfirmationChecked
                        ? locConstants.tableDesigner.youMustReviewAndAccept
                        : locConstants.publishDialog.publish
                }
                appearance="primary"
                onClick={() => actions.publishChanges()}>
                {locConstants.publishDialog.publish}
            </Button>
            <DialogTrigger action="close">
                <Button
                    icon={generateScriptIcon()}
                    iconPosition="after"
                    disabled={apiState?.previewState !== LoadState.Loaded}
                    appearance="secondary"
                    onClick={actions.generateScript}>
                    {locConstants.publishDialog.openPublishScript}
                </Button>
            </DialogTrigger>
            {getDialogCloseButton()}
        </>
    );

    const getDialogContent = () => {
        if (apiState?.publishState === LoadState.Loading) {
            return publishingLoadingDialogContent();
        }
        if (apiState?.publishState === LoadState.Loaded) {
            return publishingSuccessDialogContent();
        }
        if (apiState?.publishState === LoadState.Error) {
            return publishingErrorDialogContent();
        }
        if (apiState?.previewState === LoadState.Loading) {
            return previewLoadingDialogContent();
        }
        if (apiState?.previewState === LoadState.Error) {
            return previewLoadingErrorDialogContent();
        }
        if (apiState?.previewState === LoadState.Loaded) {
            return previewLoadedSuccessDialogContent();
        }
    };

    const getDialogActions = () => {
        if (apiState?.publishState === LoadState.Loaded) {
            return publishingSuccessDialogActions();
        }
        if (apiState?.publishState === LoadState.Error) {
            return publishingErrorDialogActions();
        }
        if (apiState?.previewState === LoadState.Error) {
            return previewLoadingErrorDialogActions();
        }
        if (apiState?.previewState === LoadState.Loaded) {
            return previewLoadedSuccessDialogActions();
        }
    };

    const label = locConstants.publishDialog.publishChanges;

    return (
        <PublishDialogFrame
            inertTrapFocus
            title={locConstants.publishDialog.publishChanges}
            content={getDialogContent()}
            actions={getDialogActions()}
            trigger={
                <DialogTrigger disableButtonEnhancement>
                    <Button
                        size="small"
                        appearance="primary"
                        icon={<DatabaseArrowUp16Regular />}
                        // Stays focusable when unavailable, so the reason can be read.
                        disabledFocusable={!!blockedReason}
                        title={blockedReason ?? label}
                        onClick={() => {
                            if (!blockedReason) {
                                actions.generatePreviewReport();
                            }
                        }}>
                        {label}
                    </Button>
                </DialogTrigger>
            }
        />
    );
};
