/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import {
    Button,
    Checkbox,
    Combobox,
    Dropdown,
    Field,
    FieldProps,
    InfoLabel,
    Input,
    Label,
    LabelProps,
    Option,
    OptionGroup,
    Spinner,
    Text,
    Textarea,
    Tooltip,
    makeStyles,
    tokens,
} from "@fluentui/react-components";
import {
    CheckmarkCircle16Regular,
    ErrorCircle16Regular,
    Eye16Regular,
    EyeOff16Regular,
    Info16Regular,
    Star16Filled,
    Star16Regular,
} from "@fluentui/react-icons";
import {
    FormContextProps,
    FormItemOptions,
    FormItemSpec,
    FormItemType,
    FormState,
    sortOptionsWithFavorites,
} from "../../../sharedInterfaces/form";
import { ApiStatus } from "../../../sharedInterfaces/webview";
import { memo, useEffect, useState } from "react";
import { FluentOptionIcons, SearchableDropdown } from "../searchableDropdown.component";
import { HighlightedText, matchesQuery } from "../highlightedText.component";
import { locConstants } from "../locConstants";

export const useFormStyles = makeStyles({
    formRoot: {
        display: "flex",
        flexDirection: "column",
        height: "100%",
    },
    formDiv: {
        padding: "10px",
        maxWidth: "650px",
        display: "flex",
        flexDirection: "column",
        "> *": {
            margin: "5px",
        },
    },
    formComponentDiv: {
        "> *": {
            margin: "5px",
        },
    },
    formComponentActionDiv: {
        display: "flex",
        flexDirection: "row",
        "> *": {
            margin: "5px",
        },
    },
    formNavTrayButton: {
        width: "150px",
        alignSelf: "center",
        margin: "0px 10px",
    },
    formNavTray: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "10px 0px",
    },
    formNavTrayRight: {
        display: "flex",
        marginLeft: "auto",
    },
    labelDecoration: {
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
    },
});

export const FormInput = <
    TForm,
    TState extends FormState<TForm, TState, TFormItemSpec>,
    TFormItemSpec extends FormItemSpec<TForm, TState, TFormItemSpec>,
    TContext extends FormContextProps<TForm>,
>({
    context,
    formState: _formState,
    value,
    target,
    type,
    placeholder,
    props,
}: {
    context: TContext;
    formState: TForm;
    value: string;
    target: keyof TForm;
    type: "input" | "password" | "textarea";
    placeholder: string;
    props?: any;
}) => {
    const [formInputValue, setFormInputValue] = useState(value);
    const [showPassword, setShowPassword] = useState(false);

    useEffect(() => {
        setFormInputValue(value);
    }, [value]);

    const handleChange = (data: string) => {
        setFormInputValue(data);
        context?.formAction({
            propertyName: target,
            isAction: false,
            value: data,
            updateValidation: false,
        });
    };

    const handleBlur = () => {
        context?.formAction({
            propertyName: target,
            isAction: false,
            value: formInputValue,
            updateValidation: true,
        });
    };

    return (
        <>
            {type === "input" && (
                <Input
                    value={formInputValue}
                    onChange={(_value, data) => handleChange(data.value)}
                    onBlur={handleBlur}
                    size="small"
                    placeholder={placeholder}
                    {...props}
                />
            )}
            {type === "password" && (
                <Input
                    type={showPassword ? "text" : "password"}
                    value={formInputValue}
                    onChange={(_value, data) => handleChange(data.value)}
                    onBlur={handleBlur}
                    placeholder={placeholder}
                    size="small"
                    contentAfter={
                        <Button
                            onClick={() => setShowPassword(!showPassword)}
                            icon={showPassword ? <Eye16Regular /> : <EyeOff16Regular />}
                            appearance="transparent"
                            size="small"
                            aria-label={
                                showPassword
                                    ? locConstants.common.hidePassword
                                    : locConstants.common.showPassword
                            }
                            title={
                                showPassword
                                    ? locConstants.common.hidePassword
                                    : locConstants.common.showPassword
                            }></Button>
                    }
                    {...props}
                />
            )}
            {type === "textarea" && (
                <Textarea
                    value={formInputValue}
                    size="small"
                    onChange={(_value, data) => handleChange(data.value)}
                    onBlur={handleBlur}
                    {...props}
                />
            )}
        </>
    );
};

const FavoriteDropdownOrder = ({
    favoriteOptionIds,
    componentProps,
    children,
}: {
    favoriteOptionIds: string[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    componentProps?: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    children: (componentProps: any) => React.ReactNode;
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [favoriteOrderIds, setFavoriteOrderIds] = useState(favoriteOptionIds);

    useEffect(() => {
        if (!isOpen) {
            setFavoriteOrderIds(favoriteOptionIds);
        }
    }, [favoriteOptionIds, isOpen]);

    return children({
        ...componentProps,
        favoriteOrderIds,
        onOpenChange: (event: unknown, data: { open: boolean }) => {
            setIsOpen(data.open);
            componentProps?.onOpenChange?.(event, data);
        },
    });
};

export const FormField = <
    TForm,
    TState extends FormState<TForm, TState, TFormItemSpec>,
    TFormItemSpec extends FormItemSpec<TForm, TState, TFormItemSpec>,
    TContext extends FormContextProps<TForm>,
>({
    context,
    formState,
    component,
    idx,
    props,
    componentProps,
    control,
}: {
    context: TContext;
    formState: TForm;
    component: TFormItemSpec;
    idx: number;
    props?: FieldProps;
    /** Replaces the control that the component type would render. Keeps the label and layout. */
    control?: React.ReactNode;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    componentProps?: any; // any because we don't know what the component will be
}) => {
    if (!component) {
        context.log.error("Form component is undefined");
        return undefined;
    }

    const formStyles = useFormStyles();
    const formControl =
        control !== undefined ? (
            control
        ) : component.type === FormItemType.Dropdown &&
          component.favoriteOptionIds !== undefined ? (
            <FavoriteDropdownOrder
                favoriteOptionIds={component.favoriteOptionIds}
                componentProps={componentProps}>
                {(favoriteComponentProps) =>
                    generateFormComponent<TForm, TState, TFormItemSpec, TContext>(
                        context,
                        formState,
                        component,
                        favoriteComponentProps,
                    )
                }
            </FavoriteDropdownOrder>
        ) : (
            generateFormComponent<TForm, TState, TFormItemSpec, TContext>(
                context,
                formState,
                component,
                componentProps,
            )
        );

    return (
        <div
            className={formStyles.formComponentDiv}
            key={idx}
            // Lets a page find and focus a field by its property name.
            data-form-field={String(component.propertyName)}>
            <Field
                validationMessage={component.validation?.validationMessage ?? ""}
                orientation={component.type === FormItemType.Checkbox ? "horizontal" : "vertical"}
                validationState={
                    component.validation
                        ? component.validation.isValid
                            ? "none"
                            : "error"
                        : "none"
                }
                required={component.required}
                // @ts-ignore there's a bug in the typings somewhere, so ignoring this line to avoid angering type-checker
                label={{
                    // The html here shouldn't need to be sanitized, and should be safe
                    // because it's only ever set by forms internal to the extension
                    children: (_: unknown, slotProps: LabelProps) => {
                        const labelContent = (
                            <span
                                dangerouslySetInnerHTML={{
                                    __html: component.label,
                                }}
                            />
                        );
                        const LabelComponent = component.tooltip ? InfoLabel : Label;
                        const tooltipProps = component.tooltip ? { info: component.tooltip } : {};
                        return (
                            <span className={formStyles.labelDecoration}>
                                <LabelComponent {...slotProps} {...tooltipProps}>
                                    {labelContent}
                                </LabelComponent>
                                {component.loadStatus?.status === ApiStatus.Loading && (
                                    <Spinner size="extra-tiny" />
                                )}
                                {component.loadStatus?.status === ApiStatus.Loaded && (
                                    <Tooltip
                                        content={component.loadStatus.message ?? ""}
                                        relationship="label">
                                        <CheckmarkCircle16Regular
                                            style={{
                                                color: tokens.colorPaletteGreenForeground1,
                                            }}
                                        />
                                    </Tooltip>
                                )}
                                {component.loadStatus?.status === ApiStatus.Error && (
                                    <Tooltip
                                        content={component.loadStatus.message ?? ""}
                                        relationship="label">
                                        <ErrorCircle16Regular
                                            style={{
                                                color: tokens.colorPaletteRedForeground1,
                                            }}
                                        />
                                    </Tooltip>
                                )}
                            </span>
                        );
                    },
                }}
                {...props}
                style={{ color: tokens.colorNeutralForeground1 }}>
                {formControl}
            </Field>
            {component?.actionButtons?.length! > 0 && (
                <div className={formStyles.formComponentActionDiv}>
                    {component.actionButtons?.map((actionButton, idx) => {
                        return (
                            <Button
                                key={idx + actionButton.id}
                                style={{ width: "auto", whiteSpace: "nowrap" }}
                                onClick={() =>
                                    context?.formAction({
                                        propertyName: component.propertyName,
                                        isAction: true,
                                        value: actionButton.id,
                                    })
                                }>
                                {actionButton.label}
                            </Button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

function shallowEqualProps(a: object | undefined, b: object | undefined): boolean {
    if (a === b) {
        return true;
    }
    if (!a || !b) {
        return false;
    }
    const aKeys = Object.keys(a);
    return (
        aKeys.length === Object.keys(b).length &&
        aKeys.every((key) =>
            Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
        )
    );
}

/**
 * A FormField that renders again only when its own value, its spec, or its props change.
 * Form controls read only their own property from the form state, so a keystroke in one field
 * does not render the others. Pass stable `componentProps` (for example from useMemo), or the
 * field renders on every parent render as before.
 */
interface MemoFormFieldProps {
    context: unknown;
    formState: Record<PropertyKey, unknown> | undefined;
    component: { propertyName: PropertyKey } | undefined;
    idx: number;
    props?: object;
    componentProps?: object;
    control?: React.ReactNode;
}

export const MemoFormField = memo(
    FormField as unknown as (props: MemoFormFieldProps) => React.ReactNode,
    (prev, next) =>
        prev.component === next.component &&
        prev.context === next.context &&
        prev.idx === next.idx &&
        prev.control === next.control &&
        prev.formState?.[prev.component?.propertyName as PropertyKey] ===
            next.formState?.[next.component?.propertyName as PropertyKey] &&
        shallowEqualProps(prev.props, next.props) &&
        shallowEqualProps(prev.componentProps, next.componentProps),
) as unknown as typeof FormField;

export const FormCombobox = <
    TForm,
    TState extends FormState<TForm, TState, TFormItemSpec>,
    TFormItemSpec extends FormItemSpec<TForm, TState, TFormItemSpec>,
    TContext extends FormContextProps<TForm>,
>({
    context,
    formState,
    component,
    props,
}: {
    context: TContext;
    formState: TForm;
    component: TFormItemSpec;
    props?: any;
}) => {
    const isFreeform = !!(component.freeform || props?.freeform);

    const optionDisplayName =
        component.options?.find((option) => option.value === formState[component.propertyName])
            ?.displayName ?? "";

    const externalValue = isFreeform
        ? ((formState[component.propertyName] as string) ?? "")
        : optionDisplayName;

    const [inputValue, setInputValue] = useState(externalValue);
    const [isOpen, setIsOpen] = useState(false);
    /** What the user typed since the list opened. Opening the list shows every option again. */
    const [query, setQuery] = useState("");

    useEffect(() => {
        setInputValue(externalValue);
    }, [externalValue]);

    const { onChange, onOptionSelect, onOpenChange, ...comboboxProps } = props ?? {};

    return (
        <Combobox
            size="small"
            placeholder={component.placeholder ?? ""}
            value={inputValue}
            selectedOptions={
                optionDisplayName !== "" ? [formState[component.propertyName] as string] : []
            }
            autoComplete={isFreeform ? "off" : "on"}
            freeform={isFreeform}
            // Freeform text is a value of its own, so no option is active until the user moves to
            // one. Otherwise Tab would replace the text with the active option.
            disableAutoFocus={isFreeform}
            {...comboboxProps}
            open={isOpen}
            onOpenChange={(event, data) => {
                setIsOpen(data.open);
                setQuery("");
                onOpenChange?.(event, data);
            }}
            onKeyDownCapture={(event) => {
                // Home and End move the caret in editable text, not the active option.
                if (isFreeform && (event.key === "Home" || event.key === "End")) {
                    event.stopPropagation();
                }
            }}
            onChange={(event) => {
                if (isFreeform) {
                    const newVal = event.target.value;
                    setInputValue(newVal);
                    setQuery(newVal);
                    if (onChange) {
                        onChange(event);
                    } else {
                        context?.formAction({
                            propertyName: component.propertyName,
                            isAction: false,
                            value: newVal,
                        });
                    }
                }
            }}
            onOptionSelect={(event, data) => {
                // Combobox clears the selection when the text stops matching it. onChange has
                // already stored the text, so clearing would erase what the user typed.
                if (isFreeform && data.optionValue === undefined) {
                    return;
                }
                if (onOptionSelect) {
                    onOptionSelect(event, data);
                } else {
                    context?.formAction({
                        propertyName: component.propertyName,
                        isAction: false,
                        value: data.optionValue as string,
                    });
                }
            }}>
            {renderComboboxOptions(component.options, isFreeform, query)}
        </Combobox>
    );
};

function renderComboboxOptions(
    options: FormItemOptions[] | undefined,
    isFreeform: boolean,
    query: string,
) {
    const visibleOptions = isFreeform
        ? options?.filter((option) => matchesQuery(option.displayName, query))
        : options;

    if (!visibleOptions?.length) {
        const typedValue = query.trim();
        return isFreeform && typedValue ? (
            <Option key="typed" value={typedValue} text="">
                {locConstants.common.useTypedValue(typedValue)}
            </Option>
        ) : undefined;
    }

    const renderOption = (option: FormItemOptions) => (
        <Option
            key={option.value}
            value={option.value}
            // Combobox activates the first option whose text starts with the typed text. Empty text
            // turns that off for freeform fields, where typing must not pick an option.
            text={isFreeform ? "" : option.displayName}>
            {isFreeform ? (
                <span>
                    <HighlightedText text={option.displayName} query={query} />
                </span>
            ) : (
                option.displayName
            )}
        </Option>
    );

    // If no options have a group, render as flat list of options
    const isGrouped = visibleOptions.some((o) => o.groupName);
    if (!isGrouped) {
        return visibleOptions.map(renderOption);
    }

    // Group options by groupName and render with OptionGroup
    const groups = new Map<string, FormItemOptions[]>();
    for (const option of visibleOptions) {
        const group = option.groupName ?? "";

        if (!groups.has(group)) {
            groups.set(group, []);
        }

        groups.get(group)!.push(option);
    }

    return Array.from(groups.entries()).map(([groupName, groupOptions]) => (
        <OptionGroup key={groupName} label={groupName}>
            {groupOptions.map(renderOption)}
        </OptionGroup>
    ));
}

export function generateFormComponent<
    TForm,
    TState extends FormState<TForm, TState, TFormItemSpec>,
    TFormItemSpec extends FormItemSpec<TForm, TState, TFormItemSpec>,
    TContext extends FormContextProps<TForm>,
>(context: TContext, formState: TForm, component: TFormItemSpec, props?: any) {
    switch (component.type) {
        case FormItemType.Input:
            return (
                <FormInput<TForm, TState, TFormItemSpec, TContext>
                    context={context}
                    formState={formState}
                    value={(formState[component.propertyName] as string) ?? ""}
                    target={component.propertyName}
                    type="input"
                    placeholder={component.placeholder ?? ""}
                    props={props}
                />
            );
        case FormItemType.TextArea:
            return (
                <FormInput<TForm, TState, TFormItemSpec, TContext>
                    context={context}
                    formState={formState}
                    value={(formState[component.propertyName] as string) ?? ""}
                    target={component.propertyName}
                    type="textarea"
                    placeholder={component.placeholder ?? ""}
                    props={props}
                />
            );
        case FormItemType.Password:
            return (
                <FormInput<TForm, TState, TFormItemSpec, TContext>
                    context={context}
                    formState={formState}
                    value={(formState[component.propertyName] as string) ?? ""}
                    target={component.propertyName}
                    placeholder={component.placeholder ?? ""}
                    type="password"
                    props={props}
                />
            );
        case FormItemType.Dropdown:
            if (component.options === undefined) {
                throw new Error("Dropdown component must have options");
            }
            const {
                favoriteOrderIds,
                ...dropdownProps
            }: {
                favoriteOrderIds?: string[];
                [key: string]: unknown;
            } = props ?? {};
            const sortedFormOptions =
                component.favoriteOptionIds === undefined
                    ? component.options
                    : sortOptionsWithFavorites(
                          component.options,
                          favoriteOrderIds ?? component.favoriteOptionIds,
                      );
            return (
                <Dropdown
                    size="small"
                    placeholder={component.placeholder ?? ""}
                    value={
                        component.options.find(
                            (option) => option.value === formState[component.propertyName],
                        )?.displayName ?? ""
                    }
                    selectedOptions={[formState[component.propertyName] as string]}
                    onOptionSelect={(event, data) => {
                        if (props && props.onOptionSelect) {
                            props.onOptionSelect(event, data);
                        } else {
                            context?.formAction({
                                propertyName: component.propertyName,
                                isAction: false,
                                value: data.optionValue as string,
                            });
                        }
                    }}
                    {...dropdownProps}>
                    {sortedFormOptions.map((option, idx) => {
                        const favoriteId = option.favoriteId ?? option.value;
                        const isFavorite = component.favoriteOptionIds?.includes(favoriteId);
                        return (
                            <Option
                                key={(component.propertyName as string) + idx}
                                value={option.value}
                                text={option.displayName}>
                                <div
                                    style={{
                                        width: "100%",
                                        display: "flex",
                                        flexDirection: "row",
                                        justifyContent: "space-between",
                                        ...(option.color
                                            ? { color: tokens[option.color as keyof typeof tokens] }
                                            : {}),
                                    }}>
                                    {option.displayName}
                                    <span
                                        style={{
                                            display: "flex",
                                            gap: "4px",
                                            marginRight: "12px",
                                        }}>
                                        {option.description && <Text>{option.description}</Text>}
                                        {option.icon && FluentOptionIcons[option.icon]}
                                        {component.favoriteOptionIds !== undefined &&
                                            "toggleFormOptionFavorite" in context && (
                                                <button
                                                    type="button"
                                                    aria-label={
                                                        isFavorite
                                                            ? locConstants.connectionDialog
                                                                  .removeFromFavorites
                                                            : locConstants.connectionDialog
                                                                  .addToFavorites
                                                    }
                                                    aria-pressed={isFavorite}
                                                    title={
                                                        isFavorite
                                                            ? locConstants.connectionDialog
                                                                  .removeFromFavorites
                                                            : locConstants.connectionDialog
                                                                  .addToFavorites
                                                    }
                                                    onMouseDown={(event) => {
                                                        event.preventDefault();
                                                        event.stopPropagation();
                                                    }}
                                                    onClick={(event) => {
                                                        event.preventDefault();
                                                        event.stopPropagation();
                                                        (
                                                            context as TContext & {
                                                                toggleFormOptionFavorite: (
                                                                    propertyName: keyof TForm,
                                                                    favoriteId: string,
                                                                ) => void;
                                                            }
                                                        ).toggleFormOptionFavorite(
                                                            component.propertyName,
                                                            favoriteId,
                                                        );
                                                    }}
                                                    style={{
                                                        display: "flex",
                                                        padding: 0,
                                                        border: 0,
                                                        background: "transparent",
                                                        color: "inherit",
                                                        cursor: "pointer",
                                                    }}>
                                                    {isFavorite ? (
                                                        <Star16Filled />
                                                    ) : (
                                                        <Star16Regular />
                                                    )}
                                                </button>
                                            )}
                                        {option.infoTooltip && (
                                            <span
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    e.preventDefault();
                                                    context?.openInfoLink?.(option);
                                                }}
                                                style={{ display: "flex", alignItems: "center" }}>
                                                <Tooltip
                                                    content={option.infoTooltip}
                                                    relationship="description"
                                                    positioning="after"
                                                    withArrow>
                                                    <button
                                                        type="button"
                                                        aria-label={locConstants.common.learnMore}
                                                        style={{
                                                            background: "none",
                                                            border: "none",
                                                            cursor: "pointer",
                                                            padding: 0,
                                                            minWidth: 0,
                                                            display: "flex",
                                                            alignItems: "center",
                                                            color: "inherit",
                                                        }}>
                                                        <Info16Regular />
                                                    </button>
                                                </Tooltip>
                                            </span>
                                        )}
                                    </span>
                                </div>
                            </Option>
                        );
                    })}
                </Dropdown>
            );
        case FormItemType.Combobox:
            if (component.options === undefined) {
                throw new Error("Combobox component must have options");
            }
            return (
                <FormCombobox<TForm, TState, TFormItemSpec, TContext>
                    context={context}
                    formState={formState}
                    component={component}
                    props={props}
                />
            );
        case FormItemType.SearchableDropdown:
            if (component.options === undefined) {
                throw new Error("Dropdown component must have options");
            }
            const dropdownOptions = component.options.map((opt) => ({
                value: opt.value,
                text: opt.displayName,
                favoriteId: opt.favoriteId,
                color: opt.color,
                description: opt.description,
                icon: opt.icon,
            }));
            const selectedOption = dropdownOptions.find(
                (option) => option.value === formState[component.propertyName],
            );
            return (
                <SearchableDropdown
                    options={dropdownOptions}
                    placeholder={component.placeholder}
                    searchBoxPlaceholder={component.searchBoxPlaceholder}
                    selectedOption={selectedOption}
                    freeform={component.freeform}
                    onSelect={(option) => {
                        if (props && props.onSelect) {
                            props.onSelect(option.value);
                        } else {
                            context?.formAction({
                                propertyName: component.propertyName,
                                isAction: false,
                                value: option.value,
                            });
                        }
                    }}
                    size="small"
                    clearable={true}
                    ariaLabel={component.label}
                    showPlaceholder={true}
                    favoriteOptionIds={component.favoriteOptionIds}
                    onToggleFavorite={
                        component.favoriteOptionIds !== undefined &&
                        "toggleFormOptionFavorite" in context
                            ? (favoriteId) =>
                                  (
                                      context as TContext & {
                                          toggleFormOptionFavorite: (
                                              propertyName: keyof TForm,
                                              favoriteId: string,
                                          ) => void;
                                      }
                                  ).toggleFormOptionFavorite(component.propertyName, favoriteId)
                            : undefined
                    }
                    {...props}
                />
            );
        case FormItemType.Checkbox:
            return (
                <Checkbox
                    size="medium"
                    checked={(formState[component.propertyName] as boolean) ?? false}
                    onChange={(_value, data) =>
                        context?.formAction({
                            propertyName: component.propertyName,
                            isAction: false,
                            value: data.checked,
                        })
                    }
                    {...props}
                />
            );
    }
}
