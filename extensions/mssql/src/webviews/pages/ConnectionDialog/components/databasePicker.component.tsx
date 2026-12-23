/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Input,
    Link,
    makeStyles,
    mergeClasses,
    Portal,
    Spinner,
    useId,
    useMergedRefs,
    usePositioning,
} from "@fluentui/react-components";
import {
    ArrowClockwise16Regular,
    ChevronDown16Regular,
    ErrorCircle16Regular,
    Warning16Regular,
} from "@fluentui/react-icons";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { DatabaseListErrorReason } from "../../../../sharedInterfaces/connectionDialog";
import { ApiStatus } from "../../../../sharedInterfaces/webview";
import { HighlightedText } from "../../../common/highlightedText.component";
import { KeyCode } from "../../../common/keys";
import { locConstants } from "../../../common/locConstants";
import { ConnectionDialogContext, DatabaseListState } from "../connectionDialogStateProvider";
import { useAnnouncement, useConnectionDialogSelector } from "../connectionDialogSelector";
import { buildDatabaseRows, moveActiveOption } from "../databasePickerRows";

const ROW_HEIGHT = 24;
const MAX_VISIBLE_ROWS = 10;
/** When a load counts as slow, and the list says that the user need not wait for it. */
const SLOW_LOAD_MS = 4000;

const useStyles = makeStyles({
    root: {
        width: "100%",
        minWidth: 0,
    },
    input: {
        width: "100%",
    },
    chevron: {
        cursor: "pointer",
    },
    popup: {
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        overflow: "hidden",
        zIndex: 1000,
        fontSize: "13px",
        color: "var(--vscode-editorWidget-foreground, var(--vscode-foreground))",
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: "1px solid var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent))",
        borderRadius: "4px",
        boxShadow: "0 4px 12px var(--vscode-widget-shadow)",
    },
    list: {
        position: "relative",
        flexShrink: 1,
        minHeight: `${ROW_HEIGHT}px`,
        maxHeight: `${ROW_HEIGHT * MAX_VISIBLE_ROWS}px`,
        overflowY: "auto",
        overflowX: "hidden",
    },
    rows: {
        position: "relative",
        width: "100%",
    },
    row: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: `${ROW_HEIGHT}px`,
        lineHeight: `${ROW_HEIGHT}px`,
        boxSizing: "border-box",
        padding: "0 10px",
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    header: {
        fontSize: "12px",
        color: "var(--vscode-descriptionForeground)",
    },
    /** Shows the group of the first visible row while the list scrolls. */
    stickyHeader: {
        position: "sticky",
        top: 0,
        zIndex: 1,
        marginBottom: `-${ROW_HEIGHT}px`,
        backgroundColor: "var(--vscode-editorWidget-background)",
    },
    option: {
        cursor: "pointer",
        ":hover": {
            backgroundColor: "var(--vscode-list-hoverBackground)",
        },
    },
    selectedOption: {
        backgroundColor: "var(--vscode-list-inactiveSelectionBackground)",
        color: "var(--vscode-list-inactiveSelectionForeground, inherit)",
    },
    activeOption: {
        backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        color: "var(--vscode-list-activeSelectionForeground)",
        outline: "1px solid var(--vscode-contrastActiveBorder, transparent)",
        outlineOffset: "-1px",
        ":hover": {
            backgroundColor: "var(--vscode-list-activeSelectionBackground)",
        },
    },
    match: {
        backgroundColor: "transparent",
        color: "var(--vscode-list-highlightForeground)",
        fontWeight: 600,
    },
    activeMatch: {
        color: "var(--vscode-list-focusHighlightForeground, inherit)",
    },
    loading: {
        padding: "6px 10px",
        color: "var(--vscode-descriptionForeground)",
        overflowWrap: "anywhere",
    },
    footer: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
        height: "28px",
        padding: "0 4px 0 10px",
        fontSize: "12px",
        color: "var(--vscode-descriptionForeground)",
        borderTop:
            "1px solid var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent))",
    },
    refresh: {
        minWidth: 0,
        fontSize: "12px",
        fontWeight: 400,
    },
    message: {
        display: "flex",
        alignItems: "flex-start",
        gap: "6px",
        paddingTop: "6px",
        fontSize: "13px",
        lineHeight: "18px",
    },
    messageIcon: {
        flexShrink: 0,
        marginTop: "1px",
    },
    errorIcon: {
        color: "var(--vscode-errorForeground)",
    },
    warningIcon: {
        color: "var(--vscode-editorWarning-foreground)",
    },
    messageBody: {
        minWidth: 0,
        overflowWrap: "anywhere",
    },
    messageAction: {
        marginLeft: "8px",
        fontSize: "inherit",
        lineHeight: "inherit",
    },
    details: {
        marginTop: "6px",
        padding: "8px 10px",
        fontSize: "12px",
        color: "var(--vscode-descriptionForeground)",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        borderRadius: "3px",
    },
});

function getErrorSummary({ error, server = "", user }: DatabaseListState): string {
    const loc = locConstants.connectionDialog;
    switch (error?.reason) {
        case DatabaseListErrorReason.SignIn:
            return user ? loc.couldNotSignInAs(user) : loc.couldNotSignIn;
        case DatabaseListErrorReason.Certificate:
            return loc.couldNotVerifyCertificate(server);
        case DatabaseListErrorReason.List:
            return loc.couldNotListDatabases(server);
        default:
            return loc.couldNotConnectTo(server);
    }
}

function getPlaceholder(status: ApiStatus): string {
    const loc = locConstants.connectionDialog;
    switch (status) {
        case ApiStatus.NotStarted:
            return loc.enterConnectionInfoFirst;
        case ApiStatus.Error:
            return loc.typeDatabaseName;
        default:
            return loc.defaultDatabase;
    }
}

/**
 * The database field: text the user can edit freely, with the server's databases below it.
 *
 * The text is the value. Only a click, or Enter on an option the user moved to with the arrow keys,
 * replaces it, so a database that is not listed can be typed.
 */
export const DatabasePicker = () => {
    const styles = useStyles();
    const context = useContext(ConnectionDialogContext)!;
    const loc = locConstants.connectionDialog;
    const list = useConnectionDialogSelector((s) => s.databaseList);
    const value = useConnectionDialogSelector((s) => s.formState.database) ?? "";

    const [isOpenRequested, setIsOpenRequested] = useState(false);
    /** What the user typed since the list opened. Opening the list shows every database again. */
    const [query, setQuery] = useState("");
    const [activeOption, setActiveOption] = useState(-1);

    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const inputRef = useRef<HTMLInputElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const popupRef = useRef<HTMLDivElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const refreshRef = useRef<HTMLButtonElement>(null);
    const listId = useId("database-list-");
    const messageId = useId("database-message-");

    const isLoading = list.status === ApiStatus.Loading;
    const isLoaded = list.status === ApiStatus.Loaded;
    // Without a list there is nothing to show, but the user can still type a name.
    const isOpen = isOpenRequested && (isLoading || isLoaded);

    const [isSlow, setIsSlow] = useState(false);
    useEffect(() => {
        setIsSlow(false);
        if (isLoading) {
            const timer = setTimeout(() => setIsSlow(true), SLOW_LOAD_MS);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [isLoading, list]);

    const { rows, options, matchCount } = useMemo(
        () => buildDatabaseRows(list.databases, isLoaded ? query : ""),
        [list.databases, isLoaded, query],
    );
    const countText = query.trim()
        ? loc.filteredDatabaseCount(matchCount, list.databases.length)
        : loc.databaseCount(list.databases.length);
    useAnnouncement(isOpen && isLoaded ? countText : undefined);

    const { targetRef, containerRef } = usePositioning({
        position: "below",
        align: "start",
        offset: 2,
        // Never beside the field: the list would cover the rest of the dialog.
        fallbackPositions: ["above"],
        matchTargetSize: "width",
        autoSize: "height",
    });
    const mergedPopupRef = useMergedRefs(popupRef, containerRef);

    const open = () => {
        setIsOpenRequested(true);
        // Usually loaded or loading already. Catches details that changed without a field event.
        context.loadDatabases();
    };
    const close = () => {
        setIsOpenRequested(false);
        setQuery("");
        setActiveOption(-1);
    };
    const setValue = (database: string) =>
        context.formAction({ propertyName: "database", isAction: false, value: database });
    const pick = (database: string) => {
        setValue(database);
        close();
    };
    const refresh = () => {
        // The button goes away while the list loads.
        inputRef.current?.focus();
        setActiveOption(-1);
        context.loadDatabases(true /* force */);
    };

    const handleKeyDown = (event: React.KeyboardEvent) => {
        switch (event.key) {
            case KeyCode.ArrowDown:
            case KeyCode.ArrowUp: {
                event.preventDefault();
                if (!isOpen) {
                    open();
                    return;
                }
                const next = moveActiveOption(
                    activeOption,
                    event.key === KeyCode.ArrowDown ? 1 : -1,
                    options.length,
                );
                // Past either end is the Refresh button.
                if (next === undefined) {
                    setActiveOption(-1);
                    refreshRef.current?.focus();
                } else {
                    setActiveOption(next);
                }
                return;
            }
            case KeyCode.Enter:
                if (isOpen) {
                    event.preventDefault();
                    if (options[activeOption] !== undefined) {
                        pick(options[activeOption]);
                    } else {
                        close();
                    }
                }
                return;
            case KeyCode.Escape:
                if (isOpen) {
                    event.preventDefault();
                    event.stopPropagation();
                    close();
                }
                return;
        }
    };

    const handleRefreshKeyDown = (event: React.KeyboardEvent) => {
        const isUp = event.key === KeyCode.ArrowUp;
        if (isUp || event.key === KeyCode.ArrowDown) {
            event.preventDefault();
            setActiveOption(isUp ? options.length - 1 : 0);
            inputRef.current?.focus();
        } else if (event.key === KeyCode.Escape) {
            event.preventDefault();
            event.stopPropagation();
            inputRef.current?.focus();
            close();
        }
    };

    /** React sends blur events of the popup here too, although it renders in a portal. */
    const handleBlur = (event: React.FocusEvent) => {
        const next = event.relatedTarget;
        if (next !== inputRef.current && !popupRef.current?.contains(next)) {
            close();
        }
    };

    const isMissing = isLoaded && !!list.missingDatabase && list.missingDatabase === value;
    const hasMessage = list.status === ApiStatus.Error || isMissing;

    return (
        <div className={styles.root} onBlur={handleBlur}>
            <Input
                ref={inputRef}
                size="small"
                className={styles.input}
                value={value}
                placeholder={getPlaceholder(list.status)}
                autoComplete="off"
                spellCheck={false}
                role="combobox"
                aria-autocomplete="list"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={isOpen && isLoaded ? listId : undefined}
                aria-activedescendant={
                    isOpen && activeOption >= 0 ? `${listId}-${activeOption}` : undefined
                }
                aria-describedby={hasMessage ? messageId : undefined}
                aria-busy={isLoading}
                root={{ ref: targetRef }}
                onClick={() => {
                    if (!isOpen) {
                        open();
                    }
                }}
                onChange={(_event, data) => {
                    setValue(data.value);
                    setQuery(data.value);
                    setActiveOption(-1);
                    setIsOpenRequested(true);
                }}
                onKeyDown={handleKeyDown}
                contentAfter={
                    isLoading ? (
                        <Spinner size="extra-tiny" aria-hidden />
                    ) : (
                        <ChevronDown16Regular
                            aria-hidden
                            className={styles.chevron}
                            onMouseDown={(event) => {
                                event.preventDefault();
                                inputRef.current?.focus();
                                if (isOpen) {
                                    close();
                                } else {
                                    open();
                                }
                            }}
                        />
                    )
                }
            />
            {isOpen && (
                <Portal>
                    <div
                        ref={mergedPopupRef}
                        className={styles.popup}
                        // Keeps the focus in the text field.
                        onMouseDown={(event) => event.preventDefault()}>
                        {isLoading ? (
                            <div className={styles.loading} role="status">
                                {isSlow
                                    ? loc.stillConnectingTo(list.server ?? "")
                                    : loc.loadingDatabasesFrom(list.server ?? "")}
                            </div>
                        ) : (
                            <>
                                <DatabaseOptions
                                    listId={listId}
                                    rows={rows}
                                    query={query}
                                    value={value}
                                    activeOption={activeOption}
                                    onPick={pick}
                                />
                                <div className={styles.footer}>
                                    <span>{countText}</span>
                                    <Button
                                        ref={refreshRef}
                                        className={styles.refresh}
                                        appearance="subtle"
                                        size="small"
                                        // Reached with the arrow keys, so that Tab leaves the field.
                                        tabIndex={-1}
                                        icon={<ArrowClockwise16Regular />}
                                        onKeyDown={handleRefreshKeyDown}
                                        onClick={refresh}>
                                        {locConstants.common.refresh}
                                    </Button>
                                </div>
                            </>
                        )}
                    </div>
                </Portal>
            )}
            {list.status === ApiStatus.Error && (
                <DatabaseListErrorMessage
                    // A new error starts with its details hidden.
                    key={list.error?.message}
                    id={messageId}
                    list={list}
                    onRetry={() => {
                        inputRef.current?.focus();
                        context.loadDatabases(true /* force */);
                    }}
                />
            )}
            {isMissing && (
                <div id={messageId} className={styles.message} role="status">
                    <Warning16Regular
                        aria-hidden
                        className={mergeClasses(styles.messageIcon, styles.warningIcon)}
                    />
                    <span className={styles.messageBody}>
                        {list.user
                            ? loc.userCannotSeeDatabase(list.user, value)
                            : loc.loginCannotSeeDatabase(value)}
                    </span>
                </div>
            )}
        </div>
    );
};

const DatabaseOptions = ({
    listId,
    rows,
    query,
    value,
    activeOption,
    onPick,
}: {
    listId: string;
    rows: ReturnType<typeof buildDatabaseRows>["rows"];
    query: string;
    value: string;
    activeOption: number;
    onPick: (database: string) => void;
}) => {
    const styles = useStyles();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const scrollRef = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => ROW_HEIGHT,
        overscan: 6,
        // The sticky header covers the first row.
        scrollPaddingStart: ROW_HEIGHT,
    });

    // Show the selected database when the list opens.
    useEffect(() => {
        const selected = rows.findIndex((row) => row.kind === "option" && row.database === value);
        if (selected >= 0) {
            virtualizer.scrollToIndex(selected, { align: "center" });
        }
    }, []);

    useEffect(() => {
        if (activeOption >= 0) {
            const index = rows.findIndex(
                (row) => row.kind !== "header" && row.optionIndex === activeOption,
            );
            // The first option brings its header back into view.
            virtualizer.scrollToIndex(activeOption === 0 ? 0 : index);
        }
    }, [activeOption, rows, virtualizer]);

    const firstVisibleRow = Math.floor((virtualizer.scrollOffset ?? 0) / ROW_HEIGHT);
    const stickyHeader = rows
        .slice(0, firstVisibleRow + 1)
        .findLast((row) => row.kind === "header");

    return (
        <div
            id={listId}
            ref={scrollRef}
            className={styles.list}
            role="listbox"
            aria-label={locConstants.schemaCompare.database}>
            {stickyHeader && (
                <div
                    aria-hidden
                    className={mergeClasses(styles.row, styles.header, styles.stickyHeader)}>
                    {stickyHeader.label}
                </div>
            )}
            <div
                role="presentation"
                className={styles.rows}
                style={{ height: `${virtualizer.getTotalSize()}px` }}>
                {virtualizer.getVirtualItems().map((item) => {
                    const row = rows[item.index];
                    const position = { transform: `translateY(${item.start}px)` };
                    if (row.kind === "header") {
                        return (
                            <div
                                key={item.key}
                                role="presentation"
                                className={mergeClasses(styles.row, styles.header)}
                                style={position}>
                                {row.label}
                            </div>
                        );
                    }
                    const isActive = row.optionIndex === activeOption;
                    const isSelected = row.kind === "option" && row.database === value;
                    return (
                        <div
                            key={item.key}
                            id={`${listId}-${row.optionIndex}`}
                            role="option"
                            aria-selected={isSelected}
                            className={mergeClasses(
                                styles.row,
                                styles.option,
                                isSelected && styles.selectedOption,
                                isActive && styles.activeOption,
                            )}
                            style={position}
                            title={row.database}
                            onClick={() => onPick(row.database)}>
                            {row.kind === "typed" ? (
                                locConstants.common.useTypedValue(row.database)
                            ) : (
                                <HighlightedText
                                    text={row.database}
                                    query={query}
                                    matchClassName={mergeClasses(
                                        styles.match,
                                        isActive && styles.activeMatch,
                                    )}
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const DatabaseListErrorMessage = ({
    id,
    list,
    onRetry,
}: {
    id: string;
    list: DatabaseListState;
    onRetry: () => void;
}) => {
    const styles = useStyles();
    const loc = locConstants.connectionDialog;
    const [showDetails, setShowDetails] = useState(false);
    const details = list.error?.message;

    return (
        <div className={styles.message}>
            <ErrorCircle16Regular
                aria-hidden
                className={mergeClasses(styles.messageIcon, styles.errorIcon)}
            />
            <div className={styles.messageBody}>
                <span id={id} role="alert">
                    {getErrorSummary(list)}
                </span>
                <Link as="button" className={styles.messageAction} onClick={onRetry}>
                    {locConstants.common.retry}
                </Link>
                {details && (
                    <Link
                        as="button"
                        className={styles.messageAction}
                        aria-expanded={showDetails}
                        onClick={() => setShowDetails(!showDetails)}>
                        {showDetails ? loc.hideErrorDetails : loc.showErrorDetails}
                    </Link>
                )}
                {details && showDetails && <div className={styles.details}>{details}</div>}
            </div>
        </div>
    );
};
