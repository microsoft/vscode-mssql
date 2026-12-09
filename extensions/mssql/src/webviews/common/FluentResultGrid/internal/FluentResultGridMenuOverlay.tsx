/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    makeStyles,
    Menu,
    MenuItem,
    MenuList,
    MenuPopover,
    MenuTrigger,
    tokens,
    type PositioningImperativeRef,
    type PositioningShorthand,
    type PositioningVirtualElement,
} from "@fluentui/react-components";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
    resolveFluentResultGridCommands,
    toFluentResultGridReactElement,
    type FluentResultGridResolvedCommand,
} from "./fluentResultGridCommandResolution";
import { FluentResultGridResizeDialog } from "./FluentResultGridResizeDialog";
import { FluentResultGridFilterOverlay } from "./FluentResultGridFilterOverlay";
import type {
    FluentResultGridCloseOverlayOptions,
    FluentResultGridOverlayRootProps,
} from "./fluentResultGridProviderTypes";
import type {
    FluentResultGridOverlayState,
    FluentResultGridMenuOverlayState,
} from "./fluentResultGridOverlays";
import {
    FluentResultGridCommandPlacement,
    type FluentResultGridCommandConfiguration,
    type FluentResultGridKeyBindingMap,
} from "../types/fluentResultGridCommands";
import type { FluentResultGridStrings } from "../types/fluentResultGridStrings";
import type { FluentResultGridViewportRect } from "../types/fluentResultGridPrimitives";

const overlayZIndex = 100000;
const copyAsGroupId = "copyAs";

const useStyles = makeStyles({
    menuItem: {
        minHeight: "24px",
        height: "24px",
        padding: "0 8px",
        fontSize: tokens.fontSizeBase200,
        display: "flex",
        alignItems: "center",
        lineHeight: "24px",
    },
});

export interface FluentResultGridOverlayHostProps {
    overlay: FluentResultGridOverlayState;
    closeOverlay: (options?: FluentResultGridCloseOverlayOptions) => void;
    strings: FluentResultGridStrings;
    keyBindings: FluentResultGridKeyBindingMap;
    defaultCommands?: FluentResultGridCommandConfiguration;
    overlayRootProps?: FluentResultGridOverlayRootProps;
    /** Visible area the overlays must stay inside. Defaults to the browser viewport. */
    viewport?: FluentResultGridViewportRect;
}

type FluentResultGridMenuEntry =
    | FluentResultGridResolvedCommand
    | {
          kind: "copyAs";
          commands: FluentResultGridResolvedCommand[];
      };

function createVirtualElement(x: number, y: number): PositioningVirtualElement {
    return {
        getBoundingClientRect: () => new DOMRect(x, y, 0, 0),
    };
}

function isCopyAsCommand(command: FluentResultGridResolvedCommand): boolean {
    return command.command.groupId === copyAsGroupId;
}

function getMenuEntries(
    overlay: FluentResultGridMenuOverlayState,
    commands: FluentResultGridResolvedCommand[],
): FluentResultGridMenuEntry[] {
    if (overlay.placement !== FluentResultGridCommandPlacement.CellContextMenu) {
        return commands;
    }

    const copyAsCommands = commands.filter(isCopyAsCommand);
    if (copyAsCommands.length === 0) {
        return commands;
    }

    const entries: FluentResultGridMenuEntry[] = [];
    let insertedCopyAsGroup = false;

    for (const command of commands) {
        if (!isCopyAsCommand(command)) {
            entries.push(command);
            continue;
        }

        if (!insertedCopyAsGroup) {
            entries.push({
                kind: "copyAs",
                commands: copyAsCommands,
            });
            insertedCopyAsGroup = true;
        }
    }

    return entries;
}

function isCopyAsEntry(
    entry: FluentResultGridMenuEntry,
): entry is Extract<FluentResultGridMenuEntry, { kind: "copyAs" }> {
    return "kind" in entry && entry.kind === "copyAs";
}

function getMenuItemDisabled(
    overlay: FluentResultGridMenuOverlayState,
    command: FluentResultGridResolvedCommand,
): boolean {
    return !overlay.onCommand || command.disabled;
}

function renderCommandMenuItem({
    command,
    closeOverlay,
    overlay,
    className,
}: {
    command: FluentResultGridResolvedCommand;
    closeOverlay: () => void;
    overlay: FluentResultGridMenuOverlayState;
    className: string;
}): ReactNode {
    const icon = toFluentResultGridReactElement(command.command.icon);

    return (
        <MenuItem
            key={command.command.id}
            className={className}
            disabled={getMenuItemDisabled(overlay, command)}
            icon={icon}
            secondaryContent={command.shortcutLabel}
            onClick={() => {
                closeOverlay();
                void overlay.onCommand?.({
                    ...overlay.commandContext,
                    commandId: command.command.id,
                });
            }}>
            {command.display.label}
        </MenuItem>
    );
}

function renderCopyAsMenuItem({
    entry,
    closeOverlay,
    overlay,
    className,
    strings,
    positioning,
}: {
    entry: Extract<FluentResultGridMenuEntry, { kind: "copyAs" }>;
    closeOverlay: () => void;
    overlay: FluentResultGridMenuOverlayState;
    className: string;
    strings: FluentResultGridStrings;
    positioning?: PositioningShorthand;
}): ReactNode {
    const allItemsDisabled = entry.commands.every((command) =>
        getMenuItemDisabled(overlay, command),
    );

    return (
        <Menu key={copyAsGroupId} positioning={positioning}>
            <MenuTrigger disableButtonEnhancement>
                <MenuItem className={className} disabled={allItemsDisabled}>
                    {strings.menus.copyAs}
                </MenuItem>
            </MenuTrigger>
            <MenuPopover>
                <MenuList>
                    {entry.commands.map((command) =>
                        renderCommandMenuItem({
                            command,
                            closeOverlay,
                            overlay,
                            className,
                        }),
                    )}
                </MenuList>
            </MenuPopover>
        </Menu>
    );
}

function FluentResultGridMenuOverlay({
    overlay,
    closeOverlay,
    strings,
    keyBindings,
    defaultCommands,
    overlayRootProps,
    viewport,
}: FluentResultGridOverlayHostProps & { overlay: FluentResultGridMenuOverlayState }) {
    const classes = useStyles();
    const { style: overlayRootStyle, onContextMenu, ...rootProps } = overlayRootProps ?? {};
    const virtualTarget = useMemo(
        () => createVirtualElement(overlay.x, overlay.y),
        [overlay.x, overlay.y],
    );
    // With a host viewport, the overlay root covers exactly the visible area and doubles as the
    // menu boundary, so menus flip and shift to stay on screen even when the document is much
    // larger than what the user can see.
    const [viewportElement, setViewportElement] = useState<HTMLDivElement | null>(null);
    const boundary = viewport ? viewportElement : document.body;
    const positioningRef = useRef<PositioningImperativeRef>(null);
    useEffect(() => {
        positioningRef.current?.updatePosition();
    }, [viewport?.top, viewport?.left, viewport?.right, viewport?.bottom, viewportElement]);
    const rootPosition: CSSProperties = viewport
        ? {
              top: viewport.top,
              left: viewport.left,
              width: Math.max(0, viewport.right - viewport.left),
              height: Math.max(0, viewport.bottom - viewport.top),
          }
        : { inset: 0 };
    const submenuPositioning: PositioningShorthand | undefined = viewport
        ? {
              position: "after",
              align: "top",
              overflowBoundary: boundary,
              flipBoundary: boundary,
              autoSize: "height",
          }
        : undefined;
    const commands = useMemo(
        () =>
            resolveFluentResultGridCommands({
                placement: overlay.placement,
                commandIds: overlay.commandIds,
                defaultCommands,
                gridCommands: overlay.commands,
                commandContext: overlay.commandContext,
                keyBindings,
                strings,
            }),
        [defaultCommands, keyBindings, overlay, strings],
    );
    const entries = useMemo(() => getMenuEntries(overlay, commands), [commands, overlay]);

    if (entries.length === 0) {
        return null;
    }

    return (
        <div
            {...rootProps}
            onContextMenu={(event) => {
                onContextMenu?.(event);
                event.preventDefault();
                event.stopPropagation();
            }}
            ref={setViewportElement}
            style={{
                ...overlayRootStyle,
                position: "fixed",
                ...rootPosition,
                zIndex: overlayZIndex,
            }}>
            <Menu
                open={true}
                positioning={{
                    target: virtualTarget,
                    position: "below",
                    align: "start",
                    offset: 4,
                    overflowBoundary: boundary,
                    flipBoundary: boundary,
                    // In a host viewport, a menu that fits neither below nor above the pointer
                    // slides over it to use the whole viewport, and scrolls only when even that
                    // is too small.
                    autoSize: viewport ? "height" : undefined,
                    shiftToCoverTarget: !!viewport,
                    positioningRef,
                }}
                onOpenChange={(_, data) => {
                    if (!data.open) {
                        closeOverlay();
                    }
                }}>
                <MenuPopover
                    onClick={(event) => event.stopPropagation()}
                    onContextMenu={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                    }}>
                    <MenuList>
                        {entries.map((entry) =>
                            isCopyAsEntry(entry)
                                ? renderCopyAsMenuItem({
                                      entry,
                                      closeOverlay,
                                      overlay,
                                      className: classes.menuItem,
                                      strings,
                                      positioning: submenuPositioning,
                                  })
                                : renderCommandMenuItem({
                                      command: entry,
                                      closeOverlay,
                                      overlay,
                                      className: classes.menuItem,
                                  }),
                        )}
                    </MenuList>
                </MenuPopover>
            </Menu>
        </div>
    );
}

export function FluentResultGridOverlayHost({
    overlay,
    closeOverlay,
    strings,
    keyBindings,
    defaultCommands,
    overlayRootProps,
    viewport,
}: FluentResultGridOverlayHostProps) {
    if (overlay.kind === "menu") {
        return (
            <FluentResultGridMenuOverlay
                overlay={overlay}
                closeOverlay={closeOverlay}
                strings={strings}
                keyBindings={keyBindings}
                defaultCommands={defaultCommands}
                overlayRootProps={overlayRootProps}
                viewport={viewport}
            />
        );
    }

    if (overlay.kind === "resizeDialog") {
        return (
            <FluentResultGridResizeDialog
                overlay={overlay}
                strings={strings}
                closeOverlay={closeOverlay}
                viewport={viewport}
            />
        );
    }

    if (overlay.kind === "filterMenu") {
        return (
            <FluentResultGridFilterOverlay
                overlay={overlay}
                strings={strings}
                closeOverlay={closeOverlay}
                viewport={viewport}
            />
        );
    }

    return null;
}
