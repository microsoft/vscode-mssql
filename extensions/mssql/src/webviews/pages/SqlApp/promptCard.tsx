/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Checkbox,
    Dropdown,
    Field,
    Input,
    makeStyles,
    mergeClasses,
    Option,
    Textarea,
} from "@fluentui/react-components";
import {
    CheckmarkCircle16Filled,
    ChevronDown16Regular,
    ChevronRight16Regular,
    Send16Regular,
} from "@fluentui/react-icons";
import React, { forwardRef, useMemo, useRef, useState } from "react";
import { ProjectState, SqlAppPickFileRequest } from "../../../sharedInterfaces/sqlApp/sqlApp";
import core, {
    FollowUpPrompt,
    Host,
    PromptInput,
} from "../../../sharedInterfaces/sqlApp/sqlAppCore";
import { locConstants } from "../../common/locConstants";
import { borderColor, colors, CopyTextButton, PromptText, useSharedStyles } from "./sqlAppParts";
import { useSqlAppSelector } from "./sqlAppSelector";
import { useSqlApp } from "./sqlAppStateProvider";

const useStyles = makeStyles({
    card: {
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        padding: "10px 12px",
        backgroundColor: "var(--vscode-editorWidget-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "4px",
        minWidth: 0,
        boxSizing: "border-box",
        scrollMarginTop: "16px",
    },
    expanded: {
        gridColumn: "1 / -1",
    },
    highlight: {
        outline: "1px solid var(--vscode-focusBorder)",
        outlineOffset: "1px",
    },
    muted: {
        opacity: 0.75,
    },
    head: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        minWidth: 0,
    },
    titleButton: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        minWidth: 0,
        flex: "1 1 auto",
        background: "none",
        border: "none",
        padding: 0,
        margin: 0,
        font: "inherit",
        fontWeight: 600,
        color: "var(--vscode-foreground)",
        textAlign: "left",
        cursor: "pointer",
        ":focus-visible": {
            outline: "1px solid var(--vscode-focusBorder)",
            outlineOffset: "2px",
        },
        ":disabled": {
            cursor: "default",
        },
    },
    chevron: {
        display: "inline-flex",
        color: colors.muted,
        flexShrink: 0,
    },
    description: {
        margin: 0,
        color: colors.muted,
    },
    foot: {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "8px",
        flexWrap: "wrap",
        marginTop: "auto",
    },
    actions: {
        display: "flex",
        alignItems: "center",
        gap: "6px",
        flexWrap: "wrap",
    },
    inputs: {
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
        gap: "8px 12px",
        marginTop: "4px",
    },
    wide: {
        gridColumn: "1 / -1",
    },
    control: {
        minWidth: 0,
        minHeight: "26px",
        alignSelf: "start",
        "& .fui-Dropdown__button": {
            paddingTop: "1px",
            paddingBottom: "1px",
        },
        width: "100%",
        boxSizing: "border-box",
    },
    field: {
        minWidth: 0,
        alignContent: "start",
        alignSelf: "start",
    },
    fileRow: {
        display: "flex",
        gap: "6px",
    },
    preview: {
        maxHeight: "220px",
        overflowY: "auto",
        padding: "8px 10px",
        backgroundColor: "var(--vscode-textCodeBlock-background)",
        border: `1px solid ${borderColor}`,
        borderRadius: "2px",
    },
    reason: {
        fontSize: "12px",
        color: colors.muted,
    },
    stateRow: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        fontSize: "12px",
        color: colors.muted,
    },
});

export interface PromptCardProps {
    prompt: FollowUpPrompt;
    /** library: Copy only. project: Run and Copy, schema-aware inputs, sent and done states. */
    mode: "library" | "project";
    host: Host;
    tables?: ProjectState["tables"];
    sent?: boolean;
    done?: boolean;
    /** When set, Run is disabled and the card says why. */
    disabledReason?: string;
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    highlighted?: boolean;
}

/** C16 prompt card: compact, expanded with inputs and a live preview, sent, done, disabled. */
export const PromptCard = forwardRef<HTMLDivElement, PromptCardProps>(
    (
        {
            prompt,
            mode,
            host,
            tables,
            sent,
            done,
            disabledReason,
            expanded: expandedProp,
            onExpandedChange,
            highlighted,
        },
        ref,
    ) => {
        const classes = useStyles();
        const shared = useSharedStyles();
        const loc = locConstants.sqlApp;
        const catalog = useSqlAppSelector((s) => s.catalog);
        const { action, extensionRpc } = useSqlApp();
        const [values, setValues] = useState<Record<string, string>>({});
        const [localExpanded, setLocalExpanded] = useState(false);
        const [justSent, setJustSent] = useState(false);
        // eslint-disable-next-line no-restricted-syntax -- React refs start as null
        const firstInput = useRef<HTMLElement | null>(null);
        const expanded = expandedProp ?? localExpanded;
        const setExpanded = (next: boolean) => {
            setLocalExpanded(next);
            onExpandedChange?.(next);
        };

        const rendered = useMemo(
            () => core.renderPrompt(catalog, prompt, values, { host }),
            [catalog, prompt, values, host],
        );
        const missing = rendered.missing;
        const hasInputs = prompt.inputs.length > 0;
        const isSent = (sent || justSent) && !done;
        const disabled = !!disabledReason;
        const titleId = `prompt-${prompt.id}`;
        const panelId = `prompt-panel-${prompt.id}`;

        const expandAndFocus = () => {
            setExpanded(true);
            requestAnimationFrame(() => firstInput.current?.focus());
        };

        const run = () => {
            if (missing.length > 0) {
                expandAndFocus();
                return;
            }
            const clean: Record<string, string> = {};
            for (const input of prompt.inputs) {
                clean[input.id] = values[input.id] ?? "";
            }
            action("runPrompt", { promptId: prompt.id, values: clean });
            setJustSent(true);
            setExpanded(false);
        };

        const markDone = (value: boolean) =>
            action("markPrompt", { promptId: prompt.id, done: value });

        // Sent and done cards collapse to one row.
        if (mode === "project" && (isSent || done) && !expanded) {
            return (
                <div
                    ref={ref}
                    className={mergeClasses(
                        classes.card,
                        done && classes.muted,
                        highlighted && classes.highlight,
                    )}
                    aria-labelledby={titleId}
                    role="group">
                    <div className={classes.head}>
                        {done && (
                            <CheckmarkCircle16Filled
                                role="img"
                                aria-label={loc.promptDone}
                                style={{ color: colors.pass, flexShrink: 0 }}
                            />
                        )}
                        <button
                            type="button"
                            id={titleId}
                            className={classes.titleButton}
                            aria-expanded={false}
                            onClick={() => setExpanded(true)}>
                            {prompt.title}
                        </button>
                        {isSent && (
                            <span className={classes.stateRow}>
                                <Send16Regular aria-hidden />
                                {loc.sentToCopilot}
                            </span>
                        )}
                    </div>
                    <Checkbox
                        size="medium"
                        label={loc.markAsDone}
                        checked={!!done}
                        onChange={(_, data) => markDone(!!data.checked)}
                    />
                </div>
            );
        }

        const copyAction = (
            <CopyTextButton
                kind="prompt"
                id={prompt.id}
                appearance={mode === "library" ? "primary" : "secondary"}
                ariaLabel={loc.copyPromptFor(prompt.title)}
                disabled={expanded && missing.length > 0}
                getText={() => {
                    if (missing.length > 0) {
                        expandAndFocus();
                        return undefined;
                    }
                    return rendered.text;
                }}
            />
        );

        return (
            <div
                ref={ref}
                className={mergeClasses(
                    classes.card,
                    expanded && classes.expanded,
                    highlighted && classes.highlight,
                )}
                role="group"
                aria-labelledby={titleId}>
                <div className={classes.head}>
                    <button
                        type="button"
                        id={titleId}
                        className={classes.titleButton}
                        aria-expanded={expanded}
                        aria-controls={expanded ? panelId : undefined}
                        onClick={() => setExpanded(!expanded)}>
                        <span className={classes.chevron} aria-hidden>
                            {expanded ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
                        </span>
                        {prompt.title}
                    </button>
                </div>
                <p className={classes.description}>{prompt.description}</p>
                {expanded && (
                    <div id={panelId} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {hasInputs && (
                            <div className={classes.inputs}>
                                {prompt.inputs.map((input, i) => (
                                    <PromptInputField
                                        key={input.id}
                                        input={input}
                                        mode={mode}
                                        tables={tables}
                                        value={values[input.id] ?? ""}
                                        inputRef={i === 0 ? firstInput : undefined}
                                        onChange={(v) =>
                                            setValues((prev) => ({ ...prev, [input.id]: v }))
                                        }
                                        pickFile={async () =>
                                            extensionRpc.sendRequest(SqlAppPickFileRequest.type, {
                                                filters: { CSV: ["csv"] },
                                            })
                                        }
                                    />
                                ))}
                            </div>
                        )}
                        <div
                            role="region"
                            aria-label={loc.promptPreview}
                            className={classes.preview}
                            tabIndex={0}>
                            <PromptText segments={rendered.segments} />
                        </div>
                    </div>
                )}
                <div className={classes.foot}>
                    <span className={shared.muted} style={{ fontSize: 12 }}>
                        {loc.inputCount(prompt.inputs.length)}
                    </span>
                    <div className={classes.actions}>
                        {mode === "project" && (
                            <Button
                                size="small"
                                appearance="primary"
                                disabled={disabled || (expanded && missing.length > 0)}
                                aria-label={loc.runPromptFor(prompt.title)}
                                title={disabledReason}
                                onClick={run}>
                                {loc.run}
                            </Button>
                        )}
                        {copyAction}
                    </div>
                </div>
                {expanded && missing.length > 0 && (
                    <div className={classes.reason}>
                        {core.missingInputsMessage(
                            prompt,
                            missing,
                            mode === "project" ? "run" : "copy",
                        )}
                    </div>
                )}
                {mode === "project" && isSent && expanded && (
                    <Checkbox
                        size="medium"
                        label={loc.markAsDone}
                        checked={!!done}
                        onChange={(_, data) => markDone(!!data.checked)}
                    />
                )}
            </div>
        );
    },
);
PromptCard.displayName = "PromptCard";

const PromptInputField: React.FC<{
    input: PromptInput;
    mode: "library" | "project";
    tables?: ProjectState["tables"];
    value: string;
    onChange: (value: string) => void;
    pickFile: () => Promise<string | undefined>;
    inputRef?: React.RefObject<HTMLElement | null>;
}> = ({ input, mode, tables, value, onChange, pickFile, inputRef }) => {
    const classes = useStyles();
    const loc = locConstants.sqlApp;
    const setRef = (el: HTMLElement | null) => {
        if (inputRef) {
            inputRef.current = el;
        }
    };

    if (input.type === "table" && mode === "project" && tables && tables.names.length > 0) {
        const hint =
            tables.source === "database"
                ? loc.fromDatabase(tables.databaseName ?? "appdb")
                : tables.source === "template"
                  ? loc.fromTemplate
                  : undefined;
        return (
            <Field
                label={input.label}
                required={input.required}
                hint={hint}
                size="small"
                className={classes.field}>
                <Dropdown
                    className={classes.control}
                    size="small"
                    ref={setRef as React.Ref<HTMLButtonElement>}
                    placeholder={loc.selectTable}
                    value={value}
                    selectedOptions={value ? [value] : []}
                    onOptionSelect={(_, data) => onChange(data.optionValue ?? "")}>
                    {tables.names.map((name) => (
                        <Option key={name} value={name}>
                            {name}
                        </Option>
                    ))}
                </Dropdown>
            </Field>
        );
    }
    if (input.type === "choice" && input.options?.length) {
        return (
            <Field
                label={input.label}
                required={input.required}
                size="small"
                className={classes.field}>
                <Dropdown
                    className={classes.control}
                    size="small"
                    ref={setRef as React.Ref<HTMLButtonElement>}
                    placeholder={loc.selectOption}
                    value={value}
                    selectedOptions={value ? [value] : []}
                    onOptionSelect={(_, data) => onChange(data.optionValue ?? "")}>
                    {input.options.map((o) => (
                        <Option key={o} value={o}>
                            {o}
                        </Option>
                    ))}
                </Dropdown>
            </Field>
        );
    }
    if (input.type === "file" && mode === "project") {
        return (
            <Field
                label={input.label}
                required={input.required}
                size="small"
                className={classes.field}>
                <div className={classes.fileRow}>
                    <Input
                        size="small"
                        readOnly
                        value={value}
                        placeholder={input.example}
                        style={{ flex: "1 1 auto", minWidth: 0 }}
                        input={{ ref: setRef as React.Ref<HTMLInputElement> }}
                    />
                    <Button
                        size="small"
                        onClick={async () => {
                            const picked = await pickFile();
                            if (picked) {
                                onChange(picked);
                            }
                        }}>
                        {loc.chooseFile}
                    </Button>
                </div>
            </Field>
        );
    }
    if (input.type === "longtext") {
        return (
            <Field
                label={input.label}
                required={input.required}
                size="small"
                className={classes.wide}>
                <Textarea
                    size="small"
                    resize="vertical"
                    value={value}
                    maxLength={input.maxLength}
                    placeholder={input.example}
                    textarea={{
                        ref: setRef as React.Ref<HTMLTextAreaElement>,
                        rows: input.id === "error" ? 4 : 2,
                    }}
                    onChange={(_, data) => onChange(data.value)}
                />
            </Field>
        );
    }
    return (
        <Field label={input.label} required={input.required} size="small" className={classes.field}>
            <Input
                className={classes.control}
                size="small"
                value={value}
                maxLength={input.maxLength}
                placeholder={input.example}
                input={{ ref: setRef as React.Ref<HTMLInputElement> }}
                onChange={(_, data) => onChange(data.value)}
            />
        </Field>
    );
};
