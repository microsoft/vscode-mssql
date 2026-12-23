/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Input,
    makeStyles,
    mergeClasses,
    Portal,
    useFieldControlProps_unstable,
    useId,
    useMergedRefs,
    usePositioning,
} from "@fluentui/react-components";
import { Add16Regular, ChevronDown16Regular, Search16Regular } from "@fluentui/react-icons";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { HighlightedText, matchesQuery } from "../../../common/highlightedText.component";
import { KeyCode } from "../../../common/keys";
import { locConstants } from "../../../common/locConstants";
import { renderColorSwatch } from "../../../common/searchableDropdown.component";
import { ConnectionDialogContext } from "../connectionDialogStateProvider";
import { useConnectionDialogSelector } from "../connectionDialogSelector";
import {
    buildConnectionGroupRows,
    ConnectionGroupRow,
    findRowByLetter,
} from "../connectionGroupRows";
import { PICKER_ROW_HEIGHT, usePickerPopupStyles } from "./pickerPopup.styles";

/** A shorter list is quicker to read than to search. */
const MAX_GROUPS_WITHOUT_SEARCH = 10;
const INDENT = 20;

const useStyles = makeStyles({
    root: {
        width: "100%",
        minWidth: 0,
    },
    trigger: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
        width: "100%",
        boxSizing: "border-box",
        padding: "0 6px 0 8px",
        fontFamily: "inherit",
        fontSize: "13px",
        textAlign: "left",
        cursor: "pointer",
        color: "var(--vscode-settings-dropdownForeground, var(--vscode-dropdown-foreground))",
        backgroundColor:
            "var(--vscode-settings-dropdownBackground, var(--vscode-dropdown-background))",
        border: "1px solid var(--vscode-settings-dropdownBorder, var(--vscode-input-border, transparent))",
        borderRadius: "2px",
        // index.css sets the border of every dropdown button with !important.
        ":focus": {
            border: "1px solid var(--vscode-focusBorder) !important",
        },
    },
    openTrigger: {
        border: "1px solid var(--vscode-focusBorder) !important",
    },
    triggerText: {
        flexGrow: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap",
    },
    chevron: {
        flexShrink: 0,
    },
    placeholder: {
        color: "var(--vscode-input-placeholderForeground)",
    },
    path: {
        opacity: 0.7,
    },
    search: {
        flexShrink: 0,
        margin: "6px",
    },
    listbox: {
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
    },
    optionContent: {
        display: "flex",
        alignItems: "center",
        gap: "8px",
    },
    optionText: {
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    swatch: {
        display: "flex",
        flexShrink: 0,
        width: "14px",
        height: "14px",
    },
    noColor: {
        boxSizing: "border-box",
        border: "1px solid var(--vscode-descriptionForeground)",
        borderRadius: "2px",
    },
    noMatches: {
        padding: "6px 10px",
        color: "var(--vscode-descriptionForeground)",
    },
    footer: {
        flexShrink: 0,
        padding: "2px 0",
        borderTop:
            "1px solid var(--vscode-editorWidget-border, var(--vscode-contrastBorder, transparent))",
    },
    create: {
        position: "static",
    },
});

/**
 * The connection group field: the groups as a tree, with "Create connection group" always below
 * them. The value is always a group that exists, so there is no free text and nothing to clear.
 */
export const ConnectionGroupPicker = () => {
    const styles = useStyles();
    const popupStyles = usePickerPopupStyles();
    const context = useContext(ConnectionDialogContext)!;
    const options = useConnectionDialogSelector((s) => s.formComponents.groupId?.options);
    const groupId = useConnectionDialogSelector((s) => s.formState.groupId);
    const fieldProps = useFieldControlProps_unstable({}, { supportsLabelFor: true });

    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(-1);

    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const triggerRef = useRef<HTMLButtonElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const popupRef = useRef<HTMLDivElement>(null);
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const searchRef = useRef<HTMLInputElement>(null);
    const listId = useId("connection-group-list-");

    const groups = useMemo(() => buildConnectionGroupRows(options ?? []), [options]);
    const rows = useMemo(
        () => groups.filter((group) => matchesQuery(group.name, query)),
        [groups, query],
    );
    // A connection without a group is in the default one, which is first.
    const selected = groupId ? groups.find((group) => group.id === groupId) : groups[0];
    const hasSearch = groups.length > MAX_GROUPS_WITHOUT_SEARCH;
    /** The create action comes after the last group. */
    const createIndex = rows.length;

    const { targetRef, containerRef } = usePositioning({
        position: "below",
        align: "start",
        offset: 2,
        fallbackPositions: ["above"],
        matchTargetSize: "width",
        autoSize: "height",
    });
    const mergedTriggerRef = useMergedRefs(triggerRef, targetRef);
    const mergedPopupRef = useMergedRefs(popupRef, containerRef);

    useEffect(() => {
        if (isOpen && hasSearch) {
            searchRef.current?.focus({ preventScroll: true });
        }
    }, [isOpen, hasSearch]);

    const open = () => {
        setIsOpen(true);
        setActiveIndex(groups.findIndex((group) => group === selected));
    };
    const close = () => {
        setIsOpen(false);
        setQuery("");
        setActiveIndex(-1);
    };
    const closeAndFocus = () => {
        triggerRef.current?.focus();
        close();
    };
    const pick = (index: number) => {
        closeAndFocus();
        if (index === createIndex) {
            context.openCreateConnectionGroupDialog();
        } else {
            context.formAction({
                propertyName: "groupId",
                isAction: false,
                value: rows[index].id,
            });
        }
    };

    const handleKeyDown = (event: React.KeyboardEvent) => {
        const isInSearch = event.target === searchRef.current;
        switch (event.key) {
            case KeyCode.ArrowDown:
            case KeyCode.ArrowUp:
                event.preventDefault();
                if (!isOpen) {
                    open();
                } else {
                    const step = event.key === KeyCode.ArrowDown ? 1 : -1;
                    setActiveIndex(Math.max(0, Math.min(createIndex, activeIndex + step)));
                }
                return;
            case KeyCode.Enter:
            case " ":
                if (isInSearch && event.key === " ") {
                    return;
                }
                event.preventDefault();
                if (!isOpen) {
                    open();
                } else if (activeIndex >= 0) {
                    pick(activeIndex);
                } else {
                    closeAndFocus();
                }
                return;
            case KeyCode.Escape:
                if (isOpen) {
                    event.preventDefault();
                    event.stopPropagation();
                    closeAndFocus();
                }
                return;
            case KeyCode.Tab:
                if (isOpen) {
                    // From the field, the browser's own Tab goes to the next one.
                    closeAndFocus();
                }
                return;
        }
        const isLetter =
            event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
        if (isLetter && !isInSearch) {
            const match = findRowByLetter(
                groups,
                isOpen ? activeIndex : groups.findIndex((group) => group === selected),
                event.key,
            );
            setIsOpen(true);
            if (match !== undefined) {
                setActiveIndex(match);
            }
        }
    };

    /** React sends blur events of the popup here too, although it renders in a portal. */
    const handleBlur = (event: React.FocusEvent) => {
        const next = event.relatedTarget;
        if (next !== triggerRef.current && !popupRef.current?.contains(next)) {
            close();
        }
    };

    const listProps = {
        "aria-controls": isOpen ? listId : undefined,
        "aria-activedescendant":
            isOpen && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined,
    };

    return (
        <div className={styles.root} onBlur={handleBlur} onKeyDown={handleKeyDown}>
            <button
                {...fieldProps}
                {...listProps}
                ref={mergedTriggerRef}
                type="button"
                role="combobox"
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                className={mergeClasses(styles.trigger, isOpen && styles.openTrigger)}
                onClick={() => (isOpen ? closeAndFocus() : open())}>
                {selected && <GroupColor color={selected.color} />}
                <span
                    className={mergeClasses(styles.triggerText, !selected && styles.placeholder)}
                    title={selected && `${selected.path}${selected.name}`}>
                    {selected ? (
                        <>
                            <span className={styles.path}>{selected.path}</span>
                            {selected.name}
                        </>
                    ) : (
                        locConstants.connectionGroups.selectConnectionGroup
                    )}
                </span>
                <ChevronDown16Regular aria-hidden className={styles.chevron} />
            </button>
            {isOpen && (
                <Portal>
                    <div
                        ref={mergedPopupRef}
                        className={popupStyles.popup}
                        onMouseDown={(event) => {
                            // Keeps the focus where the keyboard works.
                            if (event.target !== searchRef.current) {
                                event.preventDefault();
                            }
                        }}>
                        {hasSearch && (
                            <Input
                                {...listProps}
                                ref={searchRef}
                                size="small"
                                className={styles.search}
                                role="combobox"
                                aria-autocomplete="list"
                                aria-expanded
                                aria-label={locConstants.connectionGroups.searchConnectionGroups}
                                placeholder={locConstants.connectionGroups.searchConnectionGroups}
                                contentBefore={<Search16Regular aria-hidden />}
                                value={query}
                                onChange={(_event, data) => {
                                    setQuery(data.value);
                                    setActiveIndex(data.value.trim() ? 0 : -1);
                                }}
                            />
                        )}
                        {rows.length === 0 && (
                            <div role="status" className={styles.noMatches}>
                                {locConstants.connectionGroups.noMatchingGroups}
                            </div>
                        )}
                        <div
                            id={listId}
                            role="listbox"
                            aria-label={locConstants.connectionGroups.connectionGroup}
                            className={styles.listbox}>
                            {rows.length > 0 && (
                                <GroupOptions
                                    listId={listId}
                                    rows={rows}
                                    query={query}
                                    selectedId={selected?.id}
                                    activeIndex={activeIndex}
                                    onPick={pick}
                                />
                            )}
                            <div role="presentation" className={styles.footer}>
                                <div
                                    id={`${listId}-${createIndex}`}
                                    role="option"
                                    aria-selected={false}
                                    className={mergeClasses(
                                        popupStyles.row,
                                        popupStyles.option,
                                        styles.optionContent,
                                        styles.create,
                                        activeIndex === createIndex && popupStyles.activeOption,
                                    )}
                                    onClick={() => pick(createIndex)}>
                                    <Add16Regular aria-hidden />
                                    {locConstants.connectionGroups.createConnectionGroup}
                                </div>
                            </div>
                        </div>
                    </div>
                </Portal>
            )}
        </div>
    );
};

/** The color of a group. The default group has none, and gets an empty square. */
const GroupColor = ({ color }: { color: string | undefined }) => {
    const styles = useStyles();
    return (
        <span aria-hidden className={mergeClasses(styles.swatch, !color && styles.noColor)}>
            {renderColorSwatch(color)}
        </span>
    );
};

const GroupOptions = ({
    listId,
    rows,
    query,
    selectedId,
    activeIndex,
    onPick,
}: {
    listId: string;
    rows: ConnectionGroupRow[];
    query: string;
    selectedId: string | undefined;
    activeIndex: number;
    onPick: (index: number) => void;
}) => {
    const styles = useStyles();
    const popupStyles = usePickerPopupStyles();
    const isFiltered = !!query.trim();
    // eslint-disable-next-line no-restricted-syntax -- React refs start as null
    const scrollRef = useRef<HTMLDivElement>(null);
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => PICKER_ROW_HEIGHT,
        overscan: 6,
    });

    useEffect(() => {
        if (activeIndex >= 0 && activeIndex < rows.length) {
            virtualizer.scrollToIndex(activeIndex);
        }
    }, [activeIndex, rows, virtualizer]);

    return (
        <div ref={scrollRef} role="presentation" className={popupStyles.list}>
            <div
                role="presentation"
                className={popupStyles.rows}
                style={{ height: `${virtualizer.getTotalSize()}px` }}>
                {virtualizer.getVirtualItems().map((item) => {
                    const row = rows[item.index];
                    const isActive = item.index === activeIndex;
                    const isSelected = row.id === selectedId;
                    const fullName = `${row.path}${row.name}`;
                    return (
                        <div
                            key={item.key}
                            id={`${listId}-${item.index}`}
                            role="option"
                            aria-selected={isSelected}
                            // The indent shows the parent only to the eye.
                            aria-label={fullName}
                            aria-posinset={item.index + 1}
                            aria-setsize={rows.length + 1}
                            title={fullName}
                            className={mergeClasses(
                                popupStyles.row,
                                popupStyles.option,
                                styles.optionContent,
                                isSelected && popupStyles.selectedOption,
                                isActive && popupStyles.activeOption,
                            )}
                            style={{
                                transform: `translateY(${item.start}px)`,
                                // Matches are out of their tree, so they name their parents.
                                paddingLeft: isFiltered ? undefined : 10 + row.depth * INDENT,
                            }}
                            onClick={() => onPick(item.index)}>
                            <GroupColor color={row.color} />
                            <span className={styles.optionText}>
                                {isFiltered && <span className={styles.path}>{row.path}</span>}
                                <HighlightedText
                                    text={row.name}
                                    query={query}
                                    matchClassName={mergeClasses(
                                        popupStyles.match,
                                        isActive && popupStyles.activeMatch,
                                    )}
                                />
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};
